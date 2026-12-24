from io import BytesIO
from pathlib import Path
import pytest
from openpyxl import Workbook
from docx import Document
from pptx import Presentation
import pymupdf
from app.services.ingest import ingest
from app.services.story import verify, check_frame, Frame, batches, Direction, decorate
from app.services.inference import Ollama
from app.main import app
from fastapi.testclient import TestClient

SAMPLES = Path(__file__).resolve().parents[2] / "samples"


def test_every_sample():
    for path in SAMPLES.glob("*"):
        if not path.is_file() or path.name.startswith("."):
            continue
        corpus = ingest("", [(path.name, path.read_bytes())])
        assert corpus["units"]
        assert all(u["file"] == path.name and u["location"] for u in corpus["units"])


def test_late_page_and_long_brief():
    doc = pymupdf.open()
    for i in range(85):
        doc.new_page().insert_text((30, 80), f"Section {i+1} of report")
    s = "Context. " * 6000 + "Last statement."
    c = ingest(s, [("report.pdf", doc.tobytes())])
    assert c["units"][-1]["location"] == "Page 85"
    assert "Last statement." in "".join(u["text"] for u in c["units"])
    groups = list(batches(c["units"]))
    assert len(groups) > 1 and [u for g in groups for u in g] == c["units"]


def test_notes_and_tables():
    doc = Document()
    doc.add_heading("Site inventory")
    doc.sections[0].footer.paragraphs[0].text = "Values are provisional"
    table = doc.add_table(rows=3, cols=2)
    for row, values in zip(
        table.rows, [["City", "Demand"], ["York", "41"], ["Derby", "33"]]
    ):
        for cell, v in zip(row.cells, values):
            cell.text = v
    word = BytesIO()
    doc.save(word)
    deck = Presentation()
    slide = deck.slides.add_slide(deck.slide_layouts[0])
    slide.shapes.title.text = "Site review"
    slide.notes_slide.notes_text_frame.text = "Recheck the inventory"
    ppt = BytesIO()
    deck.save(ppt)
    c = ingest("", [("source.docx", word.getvalue()), ("source.pptx", ppt.getvalue())])
    assert any("provisional" in u["text"] for u in c["units"])
    assert any(
        "Recheck" in u["text"] and "Slide 1" in u["location"] for u in c["units"]
    )
    assert c["series"][0]["points"][1]["value"] == 33


def test_chart_preserves_missing_percent_and_negative():
    w = Workbook()
    for sheet in [w.active, w.create_sheet("Second")]:
        sheet.append(["Period", "Margin"])
        for k, v in [("A", 0.24), ("B", None), ("C", -0.04)]:
            sheet.append([k, v])
            sheet.cell(sheet.max_row, 2).number_format = "0%"
    b = BytesIO()
    w.save(b)
    c = ingest("", [("values.xlsx", b.getvalue())])
    assert len(c["series"]) == 2
    for series in c["series"]:
        assert [(p["label"], p["value"]) for p in series["points"]] == [
            ("A", 24),
            ("C", -4),
        ]
        assert [p["display"] for p in series["points"]] == ["24.0%", "-4.0%"]
    row = decorate(
        dict(refs=[2], title="Margin", message="Reported values", notes="", bullets=[]),
        Direction(layout="chart", asset="C1", emphasis="", rationale="Compare values"),
        c,
        "body",
    )
    assert row["chart"] == c["series"][0] and 4 in row["refs"]


def test_citations_must_match_exact_source():
    u = {1: {"text": "Reach was 27%."}, 2: {"text": "Reach was 40%."}}
    v = Frame(
        title="Reach",
        message="Reach was 40%.",
        notes="",
        purpose="",
        bridge="",
        bullets=[],
        evidence=[1],
    )
    with pytest.raises(ValueError):
        check_frame(v, {1: {"sources": [1]}}, u)
    with pytest.raises(ValueError):
        check_frame(v, {2: {"sources": [2]}}, u)
    assert check_frame(v, {1: {"sources": [2]}}, u) == [2]
    for text in ["It was 27.", "It was -27%.", 'They said "new highs".']:
        with pytest.raises(ValueError):
            verify(text, u[1]["text"])


def test_reject_bad_files_and_shapes():
    for filename in ["x.txt", "x.docx", "x.pptx", "x.csv", "x.unknown"]:
        with pytest.raises(ValueError):
            ingest("Valid brief", [(filename, b"")])
    with pytest.raises(ValueError):
        Direction(layout="<script>", asset="", emphasis="", rationale="")
    with TestClient(app) as client:
        assert (
            client.post("/api/studio/create", data={"text": "hello"}).status_code == 403
        )


def test_inference_is_loopback(monkeypatch):
    monkeypatch.setenv("AI_URL", "https://example.invalid")
    m = Ollama()
    assert m.client.base_url.host == "127.0.0.1"
    assert not m.client.follow_redirects
    m.close()


def test_spreadsheets_use_all_rows_without_ollama(monkeypatch):
    def blocked(*args, **kwargs):
        raise AssertionError("The spreadsheet pipeline contacted a model")

    monkeypatch.setattr(Ollama, "require", blocked)
    monkeypatch.setattr(Ollama, "ask", blocked)
    with TestClient(app) as client:
        for count in (100, 1000, 10000):
            data = "ID,Group,Revenue,Margin\n" + "".join(
                f"{i},Team {i%4},{i if i<count else 5000000},{i%100}%\n"
                for i in range(1, count + 1)
            )
            resp = client.post(
                "/api/studio/create",
                headers={"X-Studio": "local"},
                files={"files": ("sales.csv", data.encode())},
            )
            assert resp.status_code == 200
            import json

            result = json.loads(resp.text.splitlines()[-1])["result"]
            assert result["recordCount"] == count
            assert result["engine"] == "analysis" and not result["model"]
            assert "5,000,000" in result["outline"][1]["notes"]
            assert len(set(result["outline"][1]["refs"])) == count
            assert (
                sum(len(p["refs"]) for p in result["outline"][1]["chart"]["points"])
                == count
            )


def test_ledger_reconciles_running_balance_and_separate_summary():
    from app.services.analysis import offline

    book = Workbook()
    sheet = book.active
    sheet.title = "Summary"
    for row in [
        ["Metric", "Value"],
        ["Opening Balance", 1000],
        ["Total Income", 425],
        ["Total Expenses", 400],
        ["Closing Balance", 1025],
        ["Net Cash Flow", 25],
        ["Number of Records", 100],
    ]:
        sheet.append(row)
    tx = book.create_sheet("Transactions")
    tx.append(["Transaction ID", "Debit", "Credit", "Running Balance", "Category"])
    net = 1000
    for i in range(100):
        credit = 425 if i == 99 else 0
        debit = 5 if i < 80 else 0
        net += credit - debit
        tx.append([f"R{i}", debit, credit, net, ["Rent", "Food"][i % 2]])

    def analyze():
        out = BytesIO()
        book.save(out)
        return list(offline(ingest("", [("ledger.xlsx", out.getvalue())])))[-1][
            "result"
        ]

    a = analyze()
    assert a["recordCount"] == 100 and not a["checks"]
    assert a["outline"][0]["trace"]["values"][-1] == 1025
    assert a["outline"][1]["emphasis"] == "25.00"
    tx["D55"] = 0
    sheet["B3"] = 500
    b = analyze()
    assert any("row 55" in issue for issue in b["checks"])
    assert any("Total Income" in issue for issue in b["checks"])


def test_no_model_fallback_for_documents(monkeypatch):
    import json
    from app.services.inference import LocalError

    def unavailable(self):
        raise LocalError("Offline")

    monkeypatch.setattr(Ollama, "require", unavailable)
    with TestClient(app) as client:
        resp = client.post(
            "/api/studio/create",
            headers={"X-Studio": "local"},
            data={"text": "Original notes mention 17 visits."},
        )
        final = json.loads(resp.text.splitlines()[-1])["result"]
        assert final["engine"] == "analysis" and final["reason"] == "Offline"
        assert "17 visits" in final["outline"][0]["message"]


def test_blank_rows_and_totals_do_not_change_record_counts():
    from app.services.analysis import offline

    c = ingest("", [("Revenue.csv", b"Site,Count\nNorth,4\n\nSouth,5\nTotal,9\n")])
    r = list(offline(c))[-1]["result"]
    assert r["recordCount"] == 2
    assert {p["value"] for p in r["corpus"]["series"][0]["points"]} == {4, 5}


def test_separate_metric_workbook_never_supplies_an_opening_balance():
    from app.services.analysis import offline

    c = ingest(
        "",
        [
            ("transactions.csv", b"Name,Debit,Credit\nA,1,0\nB,0,2\n"),
            ("independent.csv", b"Metric,Value\nOpening Balance,800\nFee,45\n"),
        ],
    )
    r = list(offline(c))[-1]["result"]
    assert r["recordCount"] == 4
    assert any("800" in v["notes"] for v in r["outline"])
    assert not any("801" in v["message"] for v in r["outline"])


def test_edit_copy_cannot_change_metrics_or_return_code(monkeypatch):
    from app.routers.studio import EditedCopy
    from pydantic import ValidationError

    copy = dict(title="Sales", message="Sales rose 5%.", bullets=[], notes="")
    with pytest.raises(ValidationError):
        EditedCopy(**copy, html="<div>untrusted</div>")
    monkeypatch.setattr(Ollama, "require", lambda self: None)

    def validate(self, schema, task, payload, check):
        with pytest.raises(ValueError):
            check(schema(**{**copy, "message": "Sales rose 50%."}))
        result = schema(**{**copy, "title": "Sales rose 5%"})
        check(result)
        return result

    monkeypatch.setattr(Ollama, "ask", validate)
    with TestClient(app) as client:
        body = dict(copy=copy, instruction="Shorten the title", facts=[copy["message"]])
        assert client.post("/api/studio/edit-copy", json=body).status_code == 403
        r = client.post(
            "/api/studio/edit-copy", json=body, headers={"X-Studio": "local"}
        )
        assert r.status_code == 200
        assert r.json()["title"] == "Sales rose 5%"
