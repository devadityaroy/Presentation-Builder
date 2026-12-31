"""Reproduce mixed registers with generated data only."""

import base64
from io import BytesIO
import json

from fastapi.testclient import TestClient
from openpyxl import Workbook
from PIL import Image
import pytest

from app.main import app
from app.services import artwork
from app.services.inference import LocalError
from app.services.ingest import ingest


def workbook():
    w = Workbook()
    s = w.active
    s.title = "Invites"
    s.append(
        [
            "Group",
            "Name",
            "Category ",
            "Status",
            "Muhurtham",
            "English Card",
            "Leaf Count",
            "Gift",
            "Gift status",
            "H/O",
            "Visit by",
        ]
    )
    for i in range(1, 61):
        s.append(
            [
                "Start" if i == 1 else None,
                "Guest",
                f"Group {i%3}",
                "Done" if i % 3 == 0 else "Pending",
                None if i == 5 else 1,
                2 if i == 60 else 0,
                "h" if i == 10 else 2,
                f"Gift-{i%3+1}",
                None,
                "In person",
                None if i == 2 else "Team",
            ]
        )
    s["H61"] = "=$H$2"
    s.append([None] * 4 + ["=SUM(E2:E61)", "=SUM(F2:F61)"])
    s.append([None] * 4 + ["=COUNT(E2:E61)", "=COUNT(F2:F61)"])
    t = w.create_sheet("References")
    for i in range(1, 4):
        t.append([None, "Gift-" + str(i), "Label " + str(i), i * 30])
    out = BytesIO()
    w.save(out)
    return out.getvalue()


def test_register_plan_and_fallback(monkeypatch):
    def unavailable(provider, subject):
        assert provider == "gemini"
        assert "Guest" not in subject
        raise LocalError("Image quota reached.")

    monkeypatch.setattr(artwork, "generate", unavailable)
    with TestClient(app) as client:
        response = client.post(
            "/api/studio/create",
            headers={"X-Studio": "local"},
            files={"files": ("unrelated-name.xlsx", workbook())},
            data={
                "text": "This is a sales presentation for a client summarizing this spreadsheet.",
                "count": 43,
                "engine": "gemini",
                "images": "gemini",
            },
        )
    r = json.loads(response.text.splitlines()[-1])["result"]
    assert r["recordCount"] == 60
    assert [(x["rows"], x["excluded"], x["role"]) for x in r["coverage"]] == [
        (60, 2, "records"),
        (3, 0, "reference"),
    ]
    assert r["imageIssue"] == "Image quota reached."
    assert r["corpus"]["assets"][r["outline"][0]["asset"]].startswith(
        "data:image/jpeg;"
    )
    assert r["lengthNotice"] and len(r["outline"]) < 43
    assert "40 pending" in r["outline"][0]["message"]
    assert r["outline"][-1]["type"] == "closing"
    assert all(
        v["title"] and v["message"] and v["refs"] and "sales presentation" not in str(v)
        for v in r["outline"]
    )
    charts = {
        v["chart"]["name"]: v["chart"]["points"] for v in r["outline"] if v["chart"]
    }
    assert [p["value"] for p in charts["Cards"]] == [59, 2]
    assert [p["value"] for p in charts["Entries"]] == [19, 21, 20]
    assert any(v["emphasis"] == "118" for v in r["outline"])
    assert "row 11" in " ".join(r["checks"])
    assert r["corpus"]["tables"][0]["rows"][-1]["values"][7] == "Gift-2"


def test_multiple_unrelated_sheets_and_row_formulas():
    w = Workbook()
    for s in [w.active, w.create_sheet("Other")]:
        s.append(["Region", "Order", "Count", "Total"])
        for i in range(3):
            s.append(["East", i + 1, 2, "=SUM(B2:C2)"])
    buf = BytesIO()
    w.save(buf)
    tables = ingest("", [("test.xlsx", buf.getvalue())])["tables"]
    assert len(tables) == 2
    assert all(len(t["rows"]) == 3 and not t.get("lookup") for t in tables)


@pytest.mark.parametrize("provider", ["gemini", "nvidia"])
def test_provider_image_decode_and_blank_rejection(monkeypatch, provider):
    monkeypatch.setenv(provider.upper() + "_API_KEY", "test-only")
    buf = BytesIO()

    def response(client, url, headers, json):
        data = base64.b64encode(buf.getvalue()).decode()
        if provider == "nvidia":
            assert url.startswith("https://ai.api.nvidia.com/")
            result = {"artifacts": [{"base64": data}]}
        else:
            assert url.startswith("https://generativelanguage.googleapis.com/")
            result = {
                "candidates": [
                    {
                        "content": {
                            "parts": [{"text": "OK"}, {"inlineData": {"data": data}}]
                        }
                    }
                ]
            }
        return artwork.httpx.Response(200, json=result)

    monkeypatch.setattr(artwork.httpx.Client, "post", response)
    im = Image.new("RGB", (256, 256))
    im.save(buf, "PNG")
    # A blank native image falls back to a provider-designed vector illustration.
    from app.services import cloud
    monkeypatch.setattr(
        cloud,
        "request",
        lambda prov, prompt, schema=None: {
            "palette": ["#0b2a33", "#20c9b5", "#f4b860", "#f2efe8"],
            "background": {"top": "#0b2a33", "bottom": "#f2efe8"},
            "glow": {"x": 500, "y": 320, "r": 520, "color": "#f4b860", "strength": 55},
            "shapes": [
                {"kind": "circle", "cx": 500, "cy": 420, "r": 240, "fill": "#20c9b5", "opacity": 90},
                {"kind": "rect", "x": 120, "y": 610, "w": 760, "h": 200, "fill": "#f4b860", "opacity": 65, "rx": 24},
            ],
        },
    )
    pic = artwork.generate(provider, "test", vector_fallback=True)
    assert isinstance(pic, artwork.Artwork)
    assert pic.mode == "designed"
    assert str(pic).startswith("data:image/jpeg;base64,")

    # A non-blank native image is returned directly.
    im.paste("green", (0, 0, 100, 100))
    buf.seek(0)
    im.save(buf, "PNG")
    pic2 = artwork.generate(provider, "test")
    assert str(pic2).startswith("data:image/jpeg;base64,")
    assert getattr(pic2, "mode", None) == "native"


def test_editor_endpoint_requires_local_header():
    with TestClient(app) as client:
        assert (
            client.post(
                "/api/studio/illustration", json=dict(provider="nvidia", subject="test")
            ).status_code
            == 403
        )
