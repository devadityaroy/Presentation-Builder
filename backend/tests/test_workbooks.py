"""Generalized Excel workbook ingestion and analysis regression tests."""

from datetime import datetime
from io import BytesIO
from pathlib import Path
from openpyxl import Workbook
from openpyxl.worksheet.formula import ArrayFormula
import pytest

from app.services.analysis import offline
from app.services.ingest import ingest
from app.services.length import bound
from app.services.narrative import balance

DOWNLOADS = Path.home() / "Downloads"
SOUTHERN = DOWNLOADS / "2026 Property Listings Southern India.xlsx"
WESTERN = DOWNLOADS / "two_property_datasets.xlsx"


def _save(wb):
    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


def test_array_formula_and_data_dictionary_underscore():
    wb = Workbook()
    ws = wb.active
    ws.title = "Records"
    ws.append(["Name", "Score", "Band"])
    ws.append(["Alice", 92, ArrayFormula("C2", '=IF(B2>=90,"High","Low")')])
    ws.append(["Bob", 60, ArrayFormula("C3", '=IF(B3>=90,"High","Low")')])
    # Add a dictionary sheet using underscore naming.
    dd = wb.create_sheet("DATA_DICTIONARY")
    dd.append(["Field", "Section"])
    dd.append(["Score", "Performance"])
    # Native Excel table triggers helper-sheet indexing.
    from openpyxl.worksheet.table import Table

    ws.add_table(Table(displayName="RecTable", ref="A1:C3"))
    corpus = ingest("", [("modern.xlsx", _save(wb))])
    assert len(corpus["tables"]) == 1
    assert corpus["tables"][0]["location"] == "Records"
    assert corpus["sections"]["modern.xlsx"]["Score"] == "Performance"


def test_merged_banner_becomes_metadata_and_vertical_merges_propagate():
    wb = Workbook()
    ws = wb.active
    ws.title = "Sales"
    ws.append(["2026 Regional Sales Report"])
    ws.merge_cells("A1:E1")
    ws.append(["Synthetic sample data | 4 records"])
    ws.merge_cells("A2:E2")
    ws.append([])
    ws.append(["Region", "City", "Units", "Revenue", None])
    ws.append(["South", "Kochi", 10, 1000, None])
    ws.append([None, "Chennai", 20, 2000, None])
    ws.append(["West", "Pune", 15, 1500, None])
    ws.append([None, "Mumbai", 25, 2500, None])
    ws.merge_cells("A5:A6")
    ws.merge_cells("A7:A8")
    corpus = ingest("", [("regional.xlsx", _save(wb))])
    assert len(corpus["tables"]) == 1
    table = corpus["tables"][0]
    assert table["headerRow"] == 4
    # Trailing blank column E is trimmed cleanly.
    assert table["header"] == ["Region", "City", "Units", "Revenue"]
    assert len(table["rows"]) == 4
    # Vertical merges propagated down to blank cells.
    assert [r["values"][0] for r in table["rows"]] == ["South", "South", "West", "West"]
    # Title banner disclosure preserved in metadata units.
    meta = [u["text"] for u in corpus["units"] if u["kind"] == "metadata"]
    assert any("Synthetic sample data" in t for t in meta)
    res = balance(bound(list(offline(corpus))[-1]["result"], None, ""))
    assert res["recordCount"] == 4


def test_leading_blank_column_still_builds_series():
    wb = Workbook()
    ws = wb.active
    ws.append([None, "City", "Units"])
    ws.append([None, "Kochi", 12])
    ws.append([None, "Pune", 18])
    corpus = ingest("", [("offset.xlsx", _save(wb))])
    assert len(corpus["series"]) == 1
    assert corpus["series"][0]["category"] == "City"
    assert [(p["label"], p["value"]) for p in corpus["series"][0]["points"]] == [
        ("Kochi", 12),
        ("Pune", 18),
    ]


def test_boolean_cells_not_formatted_as_percentages():
    wb = Workbook()
    ws = wb.active
    ws.append(["Item", "Active"])
    ws.append(["A", True])
    ws.append(["B", False])
    ws["B2"].number_format = "0%"
    ws["B3"].number_format = "0%"
    corpus = ingest("", [("bools.xlsx", _save(wb))])
    vals = [r["values"][1] for r in corpus["tables"][0]["rows"]]
    assert vals == ["True", "False"]


def test_large_cleaned_sheet_not_misclassified_as_lookup():
    wb = Workbook()
    raw = wb.active
    raw.title = "RAW_DATA"
    raw.append(["EmpID", "Department", "Salary"])
    for i in range(120):
        raw.append([f"E{i:03d}", "Eng" if i % 2 else "Sales", 50000 + i * 100])
    clean = wb.create_sheet("WORKING_DATA")
    clean.append(["EmpID", "Department", "Salary"])
    for i in range(60):
        clean.append([f"E{i:03d}", "Eng" if i % 2 else "Sales", 50000 + i * 100])
    corpus = ingest("", [("hr.xlsx", _save(wb))])
    assert len(corpus["tables"]) == 2
    assert all(not t.get("lookup") for t in corpus["tables"])


def test_discount_rate_not_summed_while_currency_discounts_are_summed():
    rate_csv = b"Region,Discount,Sales\nNorth,0.2,100\nSouth,0.5,200\n"
    res_rate = list(offline(ingest("", [("rate.csv", rate_csv)])))[-1]["result"]
    all_text_rate = " ".join(s["message"] + " " + s["title"] for s in res_rate["outline"])
    assert "0.7" not in all_text_rate

    usd_csv = b"Region,Discounts,Sales\nNorth,$10,$100\nSouth,$20,$200\n"
    res_usd = list(offline(ingest("", [("usd.csv", usd_csv)])))[-1]["result"]
    all_text_usd = " ".join(s["message"] + " " + s["title"] for s in res_usd["outline"])
    assert "$30" in all_text_usd


def _has_file(path):
    try:
        return path.is_file()
    except OSError:
        return False


@pytest.mark.parametrize("path", [SOUTHERN, WESTERN])
def test_provided_property_workbooks_clean_records_and_reserve(path):
    if not _has_file(path):
        pytest.skip(f"Sample workbook not accessible: {path}")
    corpus = ingest("", [(path.name, path.read_bytes())])
    assert len(corpus["tables"]) == 1
    assert len(corpus["tables"][0]["header"]) == 20
    assert len(corpus["tables"][0]["rows"]) == 50
    res = balance(bound(list(offline(corpus))[-1]["result"], None, ""))
    assert res["recordCount"] == 50
    assert res["reserve"], "Expected categorical distribution slides in reserve"
    assert not any("1 distinct values" in s["message"] for s in res["outline"])
    assert any("Synthetic sample data" in u["text"] for u in corpus["units"] if u["kind"] == "metadata")


def test_sparse_title_rows_above_wide_table_stay_metadata():
    wb = Workbook()
    ws = wb.active
    ws.title = "Budget"
    ws.append(["Annual Budget Data"])
    ws.append(["Prepared By: Analyst"])
    ws.append(["Confidential"])
    ws.append(["Category", "Subcategory", "Jan, 2016", "Feb, 2016"])
    ws.append(["Accessories", "Racks", 100, 200])
    ws.append(["Clothing", "Shirts", 300, 400])
    corpus = ingest("", [("budget.xlsx", _save(wb))])
    assert len(corpus["tables"]) == 1
    table = corpus["tables"][0]
    assert table["headerRow"] == 4
    assert table["header"] == ["Category", "Subcategory", "Jan, 2016", "Feb, 2016"]
    assert len(table["rows"]) == 2
    metadata = "\n".join(
        u["text"] for u in corpus["units"] if u["kind"] == "metadata"
    )
    assert "Annual Budget Data" in metadata
    assert "Prepared By: Analyst" in metadata
    assert "Confidential" in metadata
    result = balance(bound(list(offline(corpus))[-1]["result"], None, ""))
    assert result["recordCount"] == 2
    assert any("Accessories" in s["message"] for s in result["outline"])
