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


def test_high_cardinality_additive_groups_keep_top_six_and_other():
    rows = ["Group,Sales"] + [f"G{i},{i}" for i in range(1, 21)]
    result = plan("groups.csv", "\n".join(rows).encode(), images="off")
    chart = next(s["chart"] for s in result["outline"] if s.get("chart"))
    assert [p["label"] for p in chart["points"]] == [
        "G20", "G19", "G18", "G17", "G16", "G15", "Other groups",
    ]
    assert [p["value"] for p in chart["points"]] == [
        20, 19, 18, 17, 16, 15, 105,
    ]
    assert chart["points"][-1]["display"] == "105"
    assert any(
        "Other groups combine the remaining 14 groups" in b
        for s in result["outline"]
        for b in s.get("bullets", [])
    )


def test_identifier_columns_use_distribution_chart_summary_table_and_closing():
    rows = ["Customer,Rating"] + [f"{i},{i % 5}" for i in range(1, 41)]
    result = plan("ratings.csv", "\n".join(rows).encode(), images="off")
    slides = result["outline"]
    chart_slide = next(s for s in slides if s.get("chart"))
    assert chart_slide["title"] == "Distribution of rating"
    assert sum(int(p["display"]) for p in chart_slide["chart"]["points"]) == 40
    summary = next(
        s for s in slides
        if s.get("matrix") and s["matrix"][0] == ["Statistic", "Value"]
    )
    assert summary["matrix"][1:] == [
        ["Records", "40"],
        ["Minimum", "0"],
        ["Average", "2"],
        ["Median", "2"],
        ["Maximum", "4"],
    ]
    closing = slides[-1]
    assert closing["type"] == "closing"
    assert closing["title"] == "Summary & key takeaways"
    assert closing["bullets"]
    assert all(s.get("notes") for s in slides)


def test_long_monthly_series_aggregates_to_year_and_ordered_quarters_keep_16_points():
    monthly = ["Month,Houses Sold"] + [
        f"{year}-{month:02d}-01,{month + (year - 2020) * 12}"
        for year in (2020, 2021, 2022)
        for month in range(1, 13)
    ]
    result = plan("sales.csv", "\n".join(monthly).encode(), images="off")
    by_year = next(s for s in result["outline"] if s.get("chart"))
    assert by_year["title"] == "Houses Sold by year"
    assert by_year["chart"]["category"] == "Year"
    assert [
        (p["label"], p["value"]) for p in by_year["chart"]["points"]
    ] == [("2020", 78), ("2021", 222), ("2022", 366)]
    assert "78 in 2020 and 366 in 2022" in by_year["message"]

    quarterly = ["Quarter,Revenue"] + [f"Q{i},{i * 10}" for i in range(1, 17)]
    result = plan("quarters.csv", "\n".join(quarterly).encode(), images="off")
    chart = next(s["chart"] for s in result["outline"] if s.get("chart"))
    assert chart["category"] == "Quarter"
    assert len(chart["points"]) == 16
    assert any(
        s.get("matrix") and ["Total", "1,360"] in s["matrix"]
        for s in result["outline"]
    )


def test_unordered_periods_and_totals_do_not_use_first_point_as_kpi():
    result = plan("Sales.csv", b"Month,Revenue,Margin %\nMar,60,32\nJan,10,18\nFeb,30,22\nTotal:,100,72")
    assert result["recordCount"] == 3
    assert result["outline"][0]["kpis"] == [
        {"label": "Revenue", "value": "100"},
        {"label": "Avg. Margin", "value": "24%"},
    ]
    assert [x["label"] for x in result["outline"][1]["chart"]["points"]] == ["Jan", "Feb", "Mar"]


def test_product_sales_compare_value_even_when_record_counts_match():
    data = b"Region,Product,Sales\nA,Pens,30\nB,Pads,60\nC,Pens,70\nD,Pads,40"
    result = plan("sales.csv", data)
    product = next(s for s in result["outline"] if s.get("chart") and s["chart"]["category"] == "Product")
    assert product["chart"]["name"] == "Sales"
    assert [p["value"] for p in product["chart"]["points"]] == [100, 100]
    assert "each recorded 100" in product["message"]
    assert "leads" not in product["message"]


def test_separate_blocks_keep_own_labels_and_units():
    workbook = Workbook()
    sheet = workbook.active
    sheet.append(["Region", "Sales", None, "Month", "Orders"])
    sheet.append(["East", 40, None, "Mar", 3])
    sheet.append(["West", 20, None, "Feb", 5])
    data = BytesIO()
    workbook.save(data)
    result = plan("blocks.xlsx", data.getvalue(), images="off")
    assert len(result["coverage"]) == 2
    assert {(x["category"], x["name"]) for x in result["corpus"]["series"]} == {
        ("Region", "Sales"), ("Month", "Orders")
    }


def test_botanical_subject_uses_flowers_instead_of_office_photography():
    result = plan("Orchids.csv", b"Species,Height\nA,7\nB,12")
    from pathlib import Path
    photo = Path(artwork.__file__).resolve().parents[1] / "art" / "flower.jpg"
    cover = result["outline"][0]
    assert result["corpus"]["assets"][cover["asset"]] == artwork.image_data(photo.read_bytes())


def test_photo_provider_failure_uses_photographs_without_vector_call(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-only")
    def unavailable(*args):
        raise artwork.LocalError("No image quota")
    monkeypatch.setattr(artwork, "_native_generate", unavailable)
    monkeypatch.setattr(artwork, "_design_artwork", lambda *_: pytest.fail("Unrequested vector call"))
    result = plan("sales.csv", b"Region,Sales\nA,20\nB,80", images="gemini")
    assert "No image quota" in result["imageIssue"]
    assert result["corpus"]["assets"][result["outline"][0]["asset"]].startswith("data:image/jpeg")


def test_explicit_final_slot_is_not_replaced_by_a_recap():
    result = plan("sales.csv", b"Region,Sales,Units\nA,20,3\nB,80,5",
                  brief="Slide 3: Results by region", count=3)
    assert len(result["outline"]) == 3
    assert result["outline"][-1]["type"] == "table"
    assert result["arc"]["closing"] == result["outline"][-1]["title"]


def test_comparison_joins_by_label_even_if_the_leaders_differ():
    result = plan("orders.csv", b"Region,Product,Sales,Units\nEast,A,100,4\nWest,B,30,6\nNorth,A,60,5\nSouth,B,25,2")
    table = next(v for v in result["outline"] if v["type"] == "table")
    assert table["matrix"][0] == ["Region", "Sales", "Units"]
    assert table["matrix"][1] == ["West", "30", "6"]
    assert table["matrix"][3] == ["East", "100", "4"]
    assert [point["label"] for point in table["companion"]["points"]] == [
        row[0] for row in table["matrix"][1:]
    ]


def test_daily_rates_are_averaged_when_grouping_into_months():
    rows = "".join(f"2025-{month:02d}-{day:02d},{day}%\n" for month in (1, 2) for day in range(1, 16 + month))
    result = plan("rates.csv", ("Date,Conversion %\n" + rows).encode())
    chart = next(v["chart"] for v in result["outline"] if v.get("chart"))
    assert chart["category"] == "Month"
    assert [point["value"] for point in chart["points"]] == [8.5, 9]


@pytest.mark.parametrize("title,fields,expected", [
    ("Task register", ["Status", "Team"], "workplace"),
    ("Sales", ["Hospital", "Revenue"], "health"),
    ("Machine learning", ["Accuracy"], "technology"),
    ("Observations", ["Group", "Index"], "abstract"),
])
def test_photo_subject_uses_topic_evidence(title, fields, expected):
    result = {"outline": [{"title": title}], "fieldIndex": [{"field": f} for f in fields],
              "register": title == "Task register"}
    assert artwork.subject_for(result)[0] == expected


def test_unrecognized_topic_has_real_artwork_and_respects_opt_out():
    data = b"Group,Score\nBlue,7\nRed,3"
    result = plan("Results.csv", data, count=1)
    cover = result["outline"][0]
    assert cover["asset"] == "illustration-template"
    assert cover["baseline"]["asset"] == cover["asset"]
    assert result["corpus"]["assets"][cover["asset"]].startswith("data:image/jpeg;base64,")
    off = plan("Results.csv", data, images="off")
    assert off["imagesOff"] and not any(s.get("asset") for s in off["outline"])
