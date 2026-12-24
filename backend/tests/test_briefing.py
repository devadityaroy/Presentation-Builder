"""Regression checks for wide sheets, constrained planning and editorial fallback."""

from io import BytesIO
import json
from openpyxl import Workbook
from openpyxl.worksheet.table import Table
from openpyxl.utils import get_column_letter
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.services import cloud
from app.services.analysis import offline
from app.services.ingest import ingest
from app.services.inference import LocalError
from app.services.length import requested, allocate, bound


def wide_workbook():
    wb = Workbook()
    ws = wb.active
    ws.title = "Overview"
    ws.append(["Synthetic data for testing"])
    ws = wb.create_sheet("Records")
    ws["A1"] = "Workbook report"
    ws.append([])
    ws.append([])
    ws.append(["District", "Rate", "Share"] + [f"Measure {i}" for i in range(4, 201)])
    for i in range(100):
        ws.append(
            ["East" if i % 2 else "West", 30, 0.3] + [j + i for j in range(4, 201)]
        )
        ws.cell(i + 5, 2).number_format = '0.00"%"'
        ws.cell(i + 5, 3).number_format = "0.00%"
    ws.add_table(
        Table(displayName="RecordsTable", ref="A4:" + get_column_letter(200) + "104")
    )
    dd = wb.create_sheet("Data Dictionary")
    dd.append(["Rate", "Funding"])
    out = BytesIO()
    wb.save(out)
    return out.getvalue()


def test_native_ranges_and_controlled_storyboard():
    corpus = ingest("", [("housing.xlsx", wide_workbook())])
    assert len(corpus["tables"]) == 1
    t = corpus["tables"][0]
    assert t["rows"][0]["values"][1:3] == ["30%", "30.0%"]
    assert "row 5" in corpus["units"][t["rows"][0]["refs"][0] - 1]["location"]
    d = list(offline(corpus))[-1]["result"]
    assert len(d["fieldIndex"]) == 200 and d["recordCount"] == 100
    assert d["fieldIndex"][1]["section"] == "Funding"
    d = bound(d, 15, "Slide 4: Measure 198")
    assert len(d["outline"]) == 15 and "Measure 198" in d["outline"][3]["fields"]
    assert d["outline"][-1]["type"] == "closing"
    assert sum(v["type"] == "chart" for v in d["outline"]) < 10
    assert d["outline"][1]["bullets"]
    assert all(s["refs"] for s in d["outline"])
    assert len({s["origin"] for s in d["outline"]}) == 15


@pytest.mark.parametrize(
    "value,text,expected",
    [
        (None, "Make a 15-slide presentation", 15),
        (None, "Please use fifteen slides", 15),
        (None, "Slide 3: costs", None),
        (8, "Make 15 slides", 8),
        (None, "15 pages", 15),
        (None, "number of slides: 15", 15),
    ],
)
def test_counts(value, text, expected):
    assert requested(value, text) == expected


def test_resize_preserves_a_manual_order_and_does_not_infer(monkeypatch):
    def fail(*a, **kw):
        pytest.fail("Unexpected model call")

    monkeypatch.setattr(cloud, "request", fail)
    slides = [
        dict(
            origin=i,
            title="Topic " + str(i),
            message="Edited text " + str(i),
            type="essay",
            bullets=[],
        )
        for i in [1, 5, 4, 3, 2, 6]
    ]
    slides[3]["pinned"] = True
    with TestClient(app) as c:

        def resize(cur, reserve, n):
            response = c.post(
                "/api/studio/resize",
                headers={"X-Studio": "local"},
                json=dict(slides=cur, reserve=reserve, count=n),
            )
            assert response.status_code == 200
            return response.json()

        small = resize(slides, [], 3)
        assert [s["origin"] for s in small["outline"]] == [1, 3, 6]
        again = resize(small["outline"], small["reserve"], 6)
        assert [s["message"] for s in again["outline"]] == [
            s["message"] for s in slides
        ]
        for n in (0, 151):
            with pytest.raises(ValueError):
                requested(n, "")
        with pytest.raises(ValueError, match="distinct topics"):
            allocate(slides, [], 7)


def test_provider_failure_and_untrusted_edit(monkeypatch):
    def failure(*a):
        raise LocalError("Provider unavailable.")

    monkeypatch.setattr(cloud, "request", failure)
    with TestClient(app) as c:
        r = c.post(
            "/api/studio/create",
            files={"files": ("sample.csv", b"region,budget\nNorth,14\nSouth,15\n")},
            headers={"X-Studio": "local"},
            data={"engine": "nvidia", "text": "Make 2 slides"},
        )
    d = json.loads(r.text.splitlines()[-1])["result"]
    assert d["providerIssue"] == "Provider unavailable." and len(d["outline"]) == 2
    original = d["outline"][0]["message"]
    monkeypatch.setattr(
        cloud,
        "request",
        lambda *a: cloud.Copy(
            slides=[
                cloud.Caption(
                    slide=1, title="Results", message="There are 777777 records."
                )
            ]
        ),
    )
    cloud.polish(d, "nvidia", "")
    assert d["editedCount"] == 0 and d["outline"][0]["message"] == original
