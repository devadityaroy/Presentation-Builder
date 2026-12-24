"""End-to-end source planning checks with synthetic data and no paid requests."""

from io import BytesIO
from openpyxl import Workbook
import pytest
from app.routers.studio import finish
from app.services import artwork
from app.services.analysis import offline
from app.services.ingest import ingest


def plan(name, data, brief="", images="local", count=None):
    corpus = ingest("", [(name, data)])
    return list(finish(offline(corpus, direction=brief), count, brief, images=images))[
        -1
    ]["result"]


def example_grid():
    book = Workbook()
    sheet = book.active
    sheet.title = "Faculty"

    def grid(sheet, col, title, entry):
        sheet.cell(1, col, title)
        for i in range(1, 5):
            sheet.cell(2, col + i, i)
        for i in range(1, 4):
            sheet.cell(2 + i, col, i)
        sheet.cell(3, col + 1, entry)

    grid(sheet, 1, "Dr Teacher", "LAB N104")
    grid(sheet, 7, "Dr Second", "Class")
    sheet.merge_cells("B3:C3")
    sheet["D3"] = "Open hour"
    sheet["B4"] = "-"
    sheet["K5"] = "Last period"
    hidden = book.copy_worksheet(sheet)
    hidden.sheet_state = "hidden"
    grid(book.create_sheet("Rooms"), 1, "104", None)
    grid(book["Rooms"], 7, "Programming lab", "Lesson")
    grid(book.create_sheet("Sections"), 1, "Sec A", "Course ND104")
    stream = BytesIO()
    book.save(stream)
    return stream.getvalue()


def test_side_by_side_timetables_cover_last_cell_merged_periods_hidden_duplicate_and_room_codes():
    result = plan("Example.xlsx", example_grid())
    assert result["timetable"]
    assert [s["rows"] for s in result["coverage"]] == [2, 2, 2, 1]
    assert result["coverage"][1]["hidden"]
    slides = result["outline"]
    assert all(s["refs"] and s["title"] and s["message"] for s in slides)
    assert slides[1]["section"] == "Executive summary"
    assert slides[-1]["type"] == "closing"
    assert not any("median" in str(s).lower() for s in slides)
    grid = next(s["matrix"] for s in slides if s.get("heat"))
    assert grid[1:] == [
        ["Day 1", "2", "1", "0", "0", "3"],
        ["Day 2", "0", "0", "0", "0", "0"],
        ["Day 3", "0", "0", "0", "1", "1"],
    ]
    checks = next(s["matrix"] for s in slides if "Room checks" in s.get("fields", []))
    assert checks[1] == ["104", "1", "2", "Course ND104"]
    assert (
        len({result["corpus"]["assets"][s["asset"]] for s in slides if s["asset"]}) == 4
    )


def test_rates_and_totals_have_separate_units_and_shared_table():
    result = plan(
        "College.csv",
        b"Month,Attendance %,Pass %,Placements\nJan,85,81,12\nFeb,89,88,21\nMar,92,89,31",
    )
    slides = result["outline"]
    assert [s["type"] for s in slides] == ["opening", "chart", "table", "closing"]
    assert slides[2]["matrix"][-1] == ["Mar", "92%", "89%", "31"]
    assert "7 percentage points" in slides[1]["message"]
    assert "Placements totaled 64." in slides[-1]["bullets"]
    assert "median" not in str(slides).lower()


@pytest.mark.parametrize(
    "brief,expected",
    [
        ("", "Sales totaled 103."),
        ("Show the median", "Median sales was 2."),
        ("Do not include medians", "Sales totaled 103."),
    ],
)
def test_explicit_statistics_only(brief, expected):
    result = plan(
        "Results.csv", b"Region,Sales,Units\nA,1,2\nB,2,3\nC,100,4", brief, "off"
    )
    assert expected == result["outline"][-1]["message"]
    assert all(not s["asset"] for s in result["outline"])


def test_no_aggregation_across_currency():
    result = plan(
        "Orders.csv", b"Team,Amount,Currency\nA,100,INR\nB,200,USD\nA,400,EUR"
    )
    assert any("mixed units" in issue for issue in result["checks"])
    assert "700" not in str([s["message"] for s in result["outline"]])


def test_provider_uses_distinct_presets_only_and_stops_after_failure(monkeypatch):
    prompts = []

    def mock(provider, prompt):
        prompts.append(prompt)
        if len(prompts) == 2:
            raise artwork.LocalError("Quota reached")
        return "stub-image"

    monkeypatch.setattr(artwork, "generate", mock)
    result = plan("Secret.xlsx", example_grid(), images="gemini")
    assert len(prompts) == len(set(prompts)) == 2
    assert not any(t in str(prompts) for t in ("Dr Teacher", "N104", "Secret"))
    assert result["imageIssue"] == "Quota reached"
    assert len({s["asset"] for s in result["outline"] if s["asset"]}) == 4
