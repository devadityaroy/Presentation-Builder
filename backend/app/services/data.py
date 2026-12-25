import re, io, zipfile, datetime, math
import pandas as pd
import openpyxl
from docx import Document
from docx.table import Table
from pathlib import Path


def num(v):
    try:
        n = float(re.sub(r"[,₹$£€% ]", "", str(v)))
        if math.isfinite(n):
            return n
    except ValueError:
        pass


def blank(v):
    return v is None or str(v).strip() == ""


def period(k):
    return bool(re.search("date|month|year|period|quarter|week", k, re.I))


def kind(k, c):
    v = [x for x in c if not blank(x)]
    t = " ".join(map(str, v[:20]))
    if re.search("[₹$£€]", t + k):
        return "currency"
    if "%" in t + k:
        return "percentage"
    if v and sum(num(x) != None for x in v) > 0.65 * len(v):
        return "number"
    if re.search(r"\d+[-/]\d+[-/]\d+", t):
        return "date"
    return "category" if len(set(map(str, v))) <= 20 else "text"


def normalize(x):
    if isinstance(x, datetime.date):
        return x.isoformat()[:10]
    if isinstance(x, (str, int, float, bool)):
        return x
    return "" if x is None else str(x)


def parse(name, b):
    ext = Path(name).suffix.lower()
    if ext not in (".xlsx", ".xls", ".csv", ".docx", ".pptx", ".potx"):
        raise ValueError("Unsupported file type")
    if ext == ".xls":
        if not b.startswith(bytes.fromhex("D0CF11E0A1B11AE1")):
            raise ValueError("Invalid XLS")
    elif ext == ".csv":
        if b"\0" in b or b.startswith(b"PK"):
            raise ValueError("Invalid CSV")
    else:
        with zipfile.ZipFile(io.BytesIO(b)) as z:
            names = z.namelist()
            main = {".xlsx": "xl/workbook.xml", ".docx": "word/document.xml"}.get(
                ext, "ppt/presentation.xml"
            )
            if (
                main not in names
                or sum(i.file_size for i in z.infolist()) > 100_000_000
                or any(
                    "vbaproject" in n.lower()
                    or "activex/" in n.lower()
                    or "vbadata" in n.lower()
                    for n in names
                )
                or b"macroEnabled" in z.read("[Content_Types].xml")
            ):
                raise ValueError("Unsafe or invalid Office file")
        with zipfile.ZipFile(io.BytesIO(b)) as archive:
            for entry in archive.namelist():
                if entry.endswith(".rels") and re.search(
                    rb"""TargetMode\s*=\s*["']External""", archive.read(entry), re.I
                ):
                    raise ValueError("External links are unsupported")
    if ext in (".pptx", ".potx"):
        return "template", []
    if ext == ".docx":
        blocks = []
        for a in Document(io.BytesIO(b)).iter_inner_content():
            if isinstance(a, Table):
                blocks.append(
                    [
                        "table",
                        "\n".join(
                            " | ".join(c.text for c in row.cells) for row in a.rows
                        ),
                    ]
                )
            else:
                blocks.append(
                    [
                        (
                            "heading"
                            if "Heading" in a.style.name
                            else (
                                "bullet"
                                if "List" in a.style.name
                                or a._p.xpath("./w:pPr/w:numPr")
                                else "paragraph"
                            )
                        ),
                        a.text,
                    ]
                )
        return "word", [(name, ["Block", "Text"], blocks)]
    sheets = {}
    if ext == ".xlsx":
        for ws in openpyxl.load_workbook(io.BytesIO(b), data_only=True):
            if ws.max_row * ws.max_column > 500000:
                raise ValueError("Sheet too large")
            raw = [
                [
                    (
                        str(round(c.value * 100, 6)) + "%"
                        if "%" in (c.number_format or "")
                        and isinstance(c.value, (float, int))
                        and not isinstance(c.value, bool)
                        else normalize(c.value)
                    )
                    for c in row
                ]
                for row in ws.rows
            ]
            for rg in ws.merged_cells.ranges:
                for i, j in rg.cells:
                    if 0 <= i - 1 < len(raw) and 0 <= j - 1 < len(raw[i - 1]):
                        raw[i - 1][j - 1] = raw[rg.min_row - 1][rg.min_col - 1]
            sheets[ws.title] = raw
    elif ext == ".xls":
        sheets = {
            k: v.fillna("").values.tolist()
            for k, v in pd.read_excel(
                io.BytesIO(b), sheet_name=None, header=None
            ).items()
        }
    else:
        import csv

        text = b.decode("utf-8-sig")
        try:
            dialect = csv.Sniffer().sniff(text[:5000], delimiters=",;\t")
        except csv.Error:
            dialect = "excel"
        sheets[name] = list(csv.reader(io.StringIO(text), dialect))
    out = []
    for title, raw in sheets.items():
        width = max(map(len, raw), default=0)
        if width * len(raw) > 500000:
            raise ValueError("Sheet too large")
        raw = [r + [""] * (width - len(r)) for r in raw]

        def header(r):
            return len(
                set(str(x) for x in r if not blank(x) and num(x) == None)
            ) >= min(2, width)

        starts = [next((i for i, r in enumerate(raw) if header(r)), 0)]
        for i in range(starts[0] + 2, len(raw)):
            if (
                all(map(blank, raw[i - 1]))
                and header(raw[i])
                and all(num(x) == None for x in raw[i])
            ):
                starts.append(i)
        for n, i in enumerate(starts):
            if not raw:
                continue
            cols = []
            for j, x in enumerate(raw[i]):
                k = str(x).strip() or f"Column {j+1}"
                while k in cols:
                    k += "_"
                cols.append(k)
            out.append(
                (
                    title + (f" · table {n+1}" if len(starts) > 1 else ""),
                    cols,
                    raw[i + 1 : (starts[n + 1] - 1 if n + 1 < len(starts) else None)],
                )
            )
    if not out:
        raise ValueError("No readable tables")
    return "excel", out


def meta(cols, data):
    return [
        dict(name=k, type=kind(k, [r[j] for r in data]), period=period(k))
        for j, k in enumerate(cols)
    ]


def audit(sheet, cols, data):
    import difflib

    issues = []

    def issue(i, j, msg, fix="Review manually", level="warning", **kw):
        issues.append(
            dict(
                id=len(issues),
                sheet=sheet,
                row=i,
                column=j,
                description=msg,
                severity=level,
                fix=fix,
                **kw,
            )
        )

    df = pd.DataFrame(data, columns=cols)
    for i, dup in enumerate(df.duplicated()):
        if all(map(blank, data[i])):
            issue(i, -1, "Empty row", "Remove row", "info", drop=True)
        elif dup:
            issue(i, -1, "Duplicate row", "Remove row", drop=True)
    for j, k in enumerate(cols):
        c = df[k].tolist()
        if all(map(blank, c)):
            issue(-1, j, "Empty column", "Remove column", "info", drop=True)
            continue
        typ = kind(k, c)
        seen = {}
        nums = pd.Series([num(v) for v in c], dtype=float)
        lo, hi = nums.quantile([0.25, 0.75])
        delta = 1.5 * (hi - lo)
        dates = set()
        for i, x in enumerate(c):
            if blank(x):
                issue(i, j, "Missing value", level="error")
                continue
            v = num(x)
            if v != None:
                if isinstance(x, str) and typ == "number":
                    issue(
                        i,
                        j,
                        "Number stored as text",
                        f"Convert to {v}",
                        "info",
                        value=v,
                    )
                if v <= 0 and not re.search("change|net|profit|delta", k, re.I):
                    issue(i, j, "Check non-positive value")
                if v < lo - delta or v > hi + delta:
                    issue(i, j, "Possible outlier")
                if i and str(data[i][0]).strip().lower() in ("total", "grand total"):
                    total = float(nums.iloc[:i].sum())
                    if abs(total - v) > 0.01:
                        issue(
                            i, j, "Total mismatch", f"Use {total}", "error", value=total
                        )
            elif typ == "date":
                dates.add(re.sub(r"\d+", "D", str(x)))
            else:
                clean = " ".join(str(x).split())
                key = clean.lower()
                match = (
                    difflib.get_close_matches(key, list(seen)[:100], 1, 0.8)
                    if typ == "category" and len(key) > 3
                    else []
                )
                target = seen.get(key, seen[match[0]] if match else clean)
                if target != x:
                    issue(i, j, "Inconsistent text", "Use " + target, value=target)
                seen.setdefault(key, clean)
        if len(dates) > 1:
            issue(-1, j, "Mixed date formats")
    return issues
