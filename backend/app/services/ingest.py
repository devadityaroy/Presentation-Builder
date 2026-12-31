"""Build a location-preserving index. Reading finishes before any writing starts."""

import base64, csv, io, re, zipfile, posixpath, math
from pathlib import Path
from decimal import Decimal
from lxml import etree as ET
from PIL import Image, ImageOps
import openpyxl
import pymupdf
import xlrd
from .writing import article


def xml(b):
    return ET.fromstring(b, ET.XMLParser(resolve_entities=False, no_network=True))


def tag(e):
    return ET.QName(e).localname if isinstance(e.tag, str) else ""


def _formula_text(v):
    if hasattr(v, "text") and isinstance(v.text, str):
        return v.text
    return v if isinstance(v, str) else ""


def image_data(b):
    with Image.open(io.BytesIO(b)) as im:
        if im.width * im.height > 50000000:
            raise ValueError("Image exceeds 50 megapixels")
        im = ImageOps.exif_transpose(im)
        im.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
        bg = Image.new("RGB", im.size, "white")
        rgba = im.convert("RGBA")
        bg.paste(rgba, mask=rgba.getchannel("A"))
        out = io.BytesIO()
        bg.save(out, format="JPEG", quality=91)
        return "data:image/jpeg;base64," + base64.b64encode(out.getvalue()).decode()


def chunks(text, limit=850):
    while len(text) > limit:
        cut = max(text.rfind(mark, 0, limit) for mark in ("\n", ". ", " | ", " "))
        cut = cut + 1 if cut > limit // 2 else limit
        yield text[:cut]
        text = text[cut:]
    if text:
        yield text


class Corpus:
    def __init__(self):
        self.units = []
        self.assets = {}
        self.series = []
        self.tables = []
        self.schedules = []
        self.warnings = []
        self.files = []
        self.name = "Brief"
        self.images = {}

    def add(self, place, text, kind="text", asset=None):
        if not str(text).strip() and not asset:
            return []
        ids = []
        for n, part in enumerate(chunks(str(text).strip() or "Image")):
            key = len(self.units) + 1
            self.units.append(
                dict(
                    id=key,
                    file=self.name,
                    location=place + (f" · part {n+1}" if n else ""),
                    kind=kind,
                    text=part,
                    asset=asset,
                )
            )
            ids.append(key)
        return ids

    def picture(self, place, b):
        try:
            src = image_data(b)
        except Exception:
            self.warnings.append(
                f"{self.name} · {place} — image could not be decoded. Supply a PNG or JPEG."
            )
            return
        key = self.images.get(src)
        if not key:
            key = f"I{len(self.assets)+1}"
            self.assets[key] = src
            self.images[src] = key
        self.add(place, "Image", "image", key)

    def table(self, place, rows, start=1, aggregates=()):
        header = None
        points = {}
        table = None
        gap = False

        def finish():
            if table is not None:
                # Trim trailing completely empty columns (header + all rows + totals).
                width = len(table["header"])
                used_width = width
                while used_width > 1:
                    col = used_width - 1
                    has_hdr = bool(table["header"][col])
                    has_val = any(
                        col < len(r["values"]) and r["values"][col]
                        for r in table["rows"]
                    ) or any(
                        col < len(r["values"]) and r["values"][col]
                        for r in table.get("totals", [])
                    )
                    if has_hdr or has_val:
                        break
                    used_width -= 1
                if used_width < width:
                    table["header"] = table["header"][:used_width]
                    for r in table["rows"]:
                        r["values"] = r["values"][:used_width]
                    for r in table.get("totals", []):
                        r["values"] = r["values"][:used_width]
                # Only Excel merged ranges carry labels across rows. Ordinary
                # empty cells are missing values, even in a sparse first column.
            for j, pairs in points.items():
                if len(pairs) < 2 or len(set(p["unit"] for p in pairs)) != 1:
                    continue
                if len(set(p["label"] for p in pairs)) != len(pairs):
                    continue
                if len(pairs) > 12:
                    # Keep all rows in the index. Eligible charts show a labeled interval.
                    groups = [pairs[i : i + 10] for i in range(0, len(pairs), 10)]
                    if len(groups[-1]) == 1:
                        tail = groups.pop()
                        groups[-1].extend(tail)
                else:
                    groups = [pairs]
                for group in groups:
                    self.series.append(
                        dict(
                            id=f"C{len(self.series)+1}",
                            name=header[j],
                            category=header[cat_col],
                            points=group,
                        )
                    )

        cat_col = 0
        for n, r in enumerate(rows, start):
            values = ["" if x is None else str(x).strip() for x in r]
            if n in aggregates and table is not None:
                ids = self.add(f"{place} · row {n}", " | ".join(values), "aggregate")
                table.setdefault("totals", []).append(
                    dict(values=values, refs=ids, row=n)
                )
                continue
            if not any(values):
                gap = True
                continue
            if (
                gap
                and header
                and values != header
                and any(values)
                and all(not re.search(r"\d", v) for v in values if v)
                and (
                    len(values) != len(header)
                    or any(
                        re.search(r"\d", str(x))
                        for x in (table["rows"][-1]["values"] if table["rows"] else [])
                    )
                    or (
                        sum(bool(x) for x in header) == 1
                        and sum(bool(x) for x in values) >= 3
                    )
                )
            ):
                # Reclassify leading single-cell title/subtitle banners above a wide table as metadata.
                is_banner = (
                    table is not None
                    and not table.get("totals")
                    and len(table["rows"]) <= 2
                    and sum(bool(x) for x in header) == 1
                    and all(
                        sum(bool(x) for x in row["values"]) <= 1
                        for row in table["rows"]
                    )
                    and sum(bool(x) for x in values) >= 3
                )
                if is_banner:
                    banner_refs = set(table.get("refs", []))
                    for row in table["rows"]:
                        banner_refs.update(row.get("refs", []))
                    for unit in self.units:
                        if unit["id"] in banner_refs:
                            unit["kind"] = "metadata"
                    self.tables.remove(table)
                else:
                    finish()
                points = {}
                header = None
                cat_col = 0
            gap = False
            sparse_leading = (
                header is not None
                and table is not None
                and not table.get("totals")
                and sum(bool(x) for x in header) < 2
                and all(
                    sum(bool(x) for x in row["values"]) <= 1
                    for row in table["rows"]
                )
            )
            is_head = header is None or (
                (not table["rows"] or sparse_leading)
                and sum(bool(x) for x in header) < 2
                and sum(bool(x) for x in values) > 1
            )
            if is_head:
                if sparse_leading:
                    old_refs = set(table.get("refs", []))
                    for row in table["rows"]:
                        old_refs.update(row.get("refs", []))
                    for unit in self.units:
                        if unit["id"] in old_refs:
                            unit["kind"] = "metadata"
                    if table in self.tables:
                        self.tables.remove(table)
                    points = {}
                header = values
                cat_col = (
                    0
                    if values and values[0]
                    else next((idx for idx, v in enumerate(values) if v), 0)
                )
                table = dict(
                    file=self.name, location=place, header=header, rows=[], headerRow=n
                )
                self.tables.append(table)
            elif values == header:
                self.add(f"{place} · row {n}", " | ".join(values), "repeated header")
                continue
            text = (
                " | ".join(values)
                if is_head
                else " | ".join(
                    f"{header[j] if j<len(header) else j+1}: {x}"
                    for j, x in enumerate(values)
                    if x
                )
            )
            refs = self.add(f"{place} · row {n}", text, "table")
            if is_head:
                table["refs"] = refs
                continue
            if re.fullmatch(
                r"(?:grand\s*total|sub\s*total|total)s?\s*:?", next((v for v in values if v), ""), re.I
            ):
                table.setdefault("totals", []).append(
                    dict(values=values, refs=refs, row=n)
                )
                continue
            table["rows"].append(dict(values=values, refs=refs, row=n))
            if cat_col == 0 and not (values and values[0]):
                alt = next((idx for idx, v in enumerate(values) if v), None)
                if (
                    len(table["rows"]) == 1
                    and alt is not None
                    and alt < len(header)
                    and header[alt]
                ):
                    cat_col = alt
            if cat_col >= len(values) or not values[cat_col]:
                continue
            for j, x in enumerate(values):
                if j == cat_col or j >= len(header) or not header[j] or not x:
                    continue
                m = re.fullmatch(
                    r"([$€£₹]?)([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(%?)", x
                )
                if m and math.isfinite(float(m[2].replace(",", ""))):
                    points.setdefault(j, []).append(
                        dict(
                            label=values[cat_col],
                            value=float(m[2].replace(",", "")),
                            display=x,
                            unit=m[1] + m[3],
                            refs=refs,
                        )
                    )
        finish()

    def read(self, name, b):
        start = len(self.units)
        self.name = name
        ext = Path(name).suffix.lower()
        if ext in (".txt", ".md", ".csv"):
            if b.startswith((b"\xff\xfe", b"\xfe\xff")):
                s = b.decode("utf-16")
            else:
                try:
                    s = b.decode("utf-8-sig")
                except UnicodeDecodeError:
                    s = b.decode("cp1252")
                    self.warnings.append(
                        f"{name} · interpreted as Windows-1252. Confirm text encoding."
                    )
            if ext == ".csv":
                try:
                    dialect = csv.Sniffer().sniff(s[:8192], delimiters=",;\t|")
                except csv.Error:
                    dialect = "excel"
                self.table("CSV", csv.reader(io.StringIO(s), dialect))
            else:
                for i, line in enumerate(s.splitlines(), 1):
                    self.add(f"Line {i}", line)
        elif ext in (".png", ".jpg", ".jpeg", ".webp"):
            self.picture("Original", b)
        elif ext == ".pdf":
            with pymupdf.open(stream=b, filetype="pdf") as doc:
                if doc.needs_pass:
                    raise ValueError("Unlock the PDF first")
                for page in doc:
                    place = f"Page {page.number+1}"
                    text = page.get_text(sort=True)
                    self.add(place, text)
                    for note in page.annots() or []:
                        self.add(place + " · annotation", note.info.get("content", ""))
                    if page.get_image_info() or page.get_drawings() or not text.strip():
                        scale = min(2, 1600 / max(page.rect.width, page.rect.height))
                        self.picture(
                            place + " · page view",
                            page.get_pixmap(
                                matrix=pymupdf.Matrix(scale, scale)
                            ).tobytes("png"),
                        )
        elif ext == ".xls":
            book = xlrd.open_workbook(file_contents=b)
            for sheet in book.sheets():
                def xls_row(i):
                    out = []
                    for j in range(sheet.ncols):
                        ctype = sheet.cell_type(i, j)
                        val = sheet.cell_value(i, j)
                        if ctype == xlrd.XL_CELL_DATE:
                            try:
                                val = (
                                    xlrd.xldate_as_datetime(val, book.datemode)
                                    .isoformat()
                                    .removesuffix("T00:00:00")
                                )
                            except Exception:
                                pass
                        elif ctype == xlrd.XL_CELL_BOOLEAN:
                            val = "TRUE" if val else "FALSE"
                        elif ctype == xlrd.XL_CELL_ERROR:
                            self.warnings.append(
                                f"{name} · {sheet.name} row {i+1} col {j+1} — Excel error excluded from calculations."
                            )
                            val = ""
                        elif ctype in (xlrd.XL_CELL_EMPTY, xlrd.XL_CELL_BLANK):
                            val = ""
                        out.append(val)
                    return out

                self.table(sheet.name, (xls_row(i) for i in range(sheet.nrows)))
            self.warnings.append(
                f"{name} — legacy XLS imports cells only. Convert to XLSX to inspect graphics."
            )
        elif ext in (".xlsx", ".docx", ".pptx", ".potx"):
            with zipfile.ZipFile(io.BytesIO(b)) as z:
                if sum(x.file_size for x in z.infolist()) > 100000000 or any(
                    "vbaproject" in x.lower() for x in z.namelist()
                ):
                    raise ValueError("Oversized or macro-enabled archive")
                if ext == ".xlsx":
                    self.workbook(b)
                self.office(z, ext)
        else:
            raise ValueError(f"Unsupported format {ext}")
        if start == len(self.units):
            raise ValueError("No readable content found")
        self.files.append(dict(name=name, units=len(self.units) - start))

    def workbook(self, b):
        book = openpyxl.load_workbook(io.BytesIO(b), keep_links=False)
        cached = openpyxl.load_workbook(io.BytesIO(b), data_only=True, keep_links=False)
        from openpyxl.utils import range_boundaries

        first_table = len(self.tables)
        has_records = any(
            (s.tables and not re.search(r"dictionary|lookup|notes?|metadata", s.title, re.I))
            or (
                s.max_row >= 10
                and s.max_column >= 3
                and not re.search(
                    r"^(?:overview|data[_\s-]*dictionary|field[_\s-]*dictionary|read[_\s-]*me|legend|dataset[_\s-]*notes?|notes?|metadata|glossary|definitions)$",
                    s.title.strip(),
                    re.I,
                )
            )
            for s in book
        )
        for sheet in book:
            if sheet.max_row * sheet.max_column > 500000:
                # Formatting at the end of a sheet should not create millions of empty cells.
                populated = [
                    c
                    for c in sheet._cells.values()
                    if c.value is not None or getattr(c, "comment", None)
                ]
                if len(populated) > 500000:
                    raise ValueError("Sheet exceeds 500,000 populated cells")
                last_row = max((c.row for c in populated), default=1)
                last_col = max((c.column for c in populated), default=1)
                if last_row * last_col > 2000000:
                    raise ValueError(
                        "The sheet is too sparse. Move separated ranges onto different sheets."
                    )
            else:
                last_row, last_col = sheet.max_row, sheet.max_column

            aggregates = set()
            vertical_merges = {}
            for rg in sheet.merged_cells.ranges:
                if (
                    rg.min_col == rg.max_col
                    and rg.max_row > rg.min_row
                    and rg.max_row - rg.min_row <= 200
                    and rg.max_row <= last_row
                    and rg.min_col <= last_col
                ):
                    anchor = (rg.min_row, rg.min_col)
                    for rr in range(rg.min_row + 1, rg.max_row + 1):
                        vertical_merges[(rr, rg.min_col)] = anchor

            def rows():
                for row in sheet.iter_rows(max_row=last_row, max_col=last_col):
                    out = []
                    # A summary line has only aggregation formulas and optional
                    # summary labels. Keep ordinary formulas in individual records.
                    populated = [c for c in row if c.value is not None]
                    formulas = [c for c in populated if c.data_type == "f"]
                    if (
                        formulas
                        and all(
                            re.match(
                                r"^=\s*(?:sum|counta?|subtotal|average|min|max|aggregate)\s*\(",
                                _formula_text(c.value),
                                re.I,
                            )
                            and re.search(r"\d+\s*:", _formula_text(c.value))
                            for c in formulas
                        )
                        and all(
                            c.data_type == "f"
                            or re.fullmatch(
                                r"(?:grand )?(?:total|sum|count|average|subtotal)s?:?",
                                str(c.value).strip(),
                                re.I,
                            )
                            for c in populated
                        )
                    ):
                        aggregates.add(formulas[0].row)
                    for cell in row:
                        v = cell.value
                        if v is None and (cell.row, cell.column) in vertical_merges:
                            ar, ac = vertical_merges[(cell.row, cell.column)]
                            src_cell = sheet.cell(ar, ac)
                            v = (
                                cached[sheet.title].cell(ar, ac).value
                                if src_cell.data_type == "f"
                                else src_cell.value
                            )
                        where = f"{sheet.title} · {cell.coordinate}"
                        if cell.comment:
                            self.add(where + " · comment", cell.comment.text)
                        if cell.data_type == "f":
                            ftext = _formula_text(v)
                            self.add(where, ftext, "formula")
                            formula = ftext.replace("$", "")
                            v = cached[sheet.title][cell.coordinate].value
                            # Simple same-sheet links can be read even when Excel
                            # did not save a cached result. Never execute formulas.
                            link = (
                                re.fullmatch(r"=([A-Z]{1,3}[1-9]\d*)", formula, re.I)
                                if formula
                                else None
                            )
                            if link:
                                source = sheet[link[1]]
                                if (
                                    source.data_type not in ("f", "e")
                                    and source.value is not None
                                ):
                                    v = source.value
                            total = (
                                re.fullmatch(
                                    r"=SUM\(([A-Z]{1,3})(\d+):\1(\d+)\)", formula, re.I
                                )
                                if formula
                                else None
                            )
                            if (
                                total
                                and cell.row in aggregates
                                and 0 < int(total[2]) <= int(total[3]) < cell.row
                            ):
                                column = openpyxl.utils.column_index_from_string(
                                    total[1]
                                )
                                if column <= last_col:
                                    values = [
                                        cached[sheet.title].cell(n, column).value
                                        for n in range(int(total[2]), int(total[3]) + 1)
                                    ]
                                    actual = sum(
                                        (
                                            Decimal(str(n))
                                            for n in values
                                            if type(n) in (int, float)
                                        ),
                                        Decimal(0),
                                    )
                                    if type(v) in (int, float) and not math.isclose(
                                        float(actual), v, abs_tol=1e-9
                                    ):
                                        self.warnings.append(
                                            f"{where} — saved sum {v} differs from {actual} in the referenced cells. Recalculate the workbook."
                                        )
                            if v is None:
                                self.warnings.append(
                                    where
                                    + " — recalculate and save this formula in Excel."
                                )
                        if cell.data_type == "e" or (
                            cell.data_type == "f"
                            and cached[sheet.title][cell.coordinate].data_type == "e"
                        ):
                            self.warnings.append(
                                f"{where} — Excel error {v} excluded from calculations."
                            )
                            self.add(where, v, "metadata")
                            v = None
                        if isinstance(v, (float, int)) and not isinstance(v, bool):
                            nf = cell.number_format or ""
                            if "%" in nf:
                                # A quoted or escaped % is a suffix, not a multiplier.
                                fmt = re.sub(r'"[^"]*"|\\.', "", nf)
                                v = f"{round(v*100,10) if '%' in fmt else v}%"
                            else:
                                currency = next((x for x in "₹£€$" if x in nf), None)
                                if currency:
                                    v = currency + (
                                        f"{v:.2f}" if ".00" in nf else str(v)
                                    )
                        if hasattr(v, "isoformat"):
                            v = v.isoformat().removesuffix("T00:00:00")
                        out.append(v)
                    yield out

            # Prefer the worksheet's actual table ranges over title and banner rows.
            blocks = [range_boundaries(t.ref) for t in sheet.tables.values()]
            helper = has_records and re.fullmatch(
                r"(overview|data dictionary|field dictionary|read ?me|legend|dataset notes?|notes?|metadata|glossary|definitions)",
                re.sub(r"[_\-]+", " ", sheet.title.strip()),
                re.I,
            )
            if not blocks and not helper:
                from .timetable import read_grids

                data = list(rows())
                if not read_grids(self, sheet, data):
                    # Independent blocks separated by an entirely blank column
                    # must not share a grouping dimension or metric totals.
                    populated = [j for j in range(last_col) if any(
                        row[j] is not None and str(row[j]).strip() for row in data)]
                    blocks = []
                    for j in populated:
                        if not blocks or blocks[-1][1] != j:
                            blocks.append([j, j + 1])
                        else:
                            blocks[-1][1] += 1
                    def has_header(start, stop):
                        first = next((r[start:stop] for r in data if any(
                            x is not None for x in r[start:stop])), [])
                        return len(first) >= 2 and all(isinstance(x, str) and x.strip() for x in first)
                    if len(blocks) > 1 and all(has_header(*block) for block in blocks):
                        for start, stop in blocks:
                            name = f"{sheet.title} · {openpyxl.utils.get_column_letter(start+1)}:{openpyxl.utils.get_column_letter(stop)}"
                            self.table(name, (row[start:stop] for row in data), aggregates=aggregates)
                    else:
                        self.table(sheet.title, data, aggregates=aggregates)
                continue
            data = list(rows())
            if helper:
                for n, row in enumerate(data, 1):
                    self.add(
                        f"{sheet.title} · row {n}",
                        " | ".join(str(x) for x in row if x is not None),
                        "metadata",
                    )
                if "dictionary" in sheet.title.casefold():
                    self.sections = getattr(self, "sections", {})
                    for row in data:
                        if len(row) > 1 and row[0] and row[1]:
                            self.sections.setdefault(self.name, {})[str(row[0])] = str(
                                row[1]
                            )
                continue
            for x, y, last, stop in blocks:
                self.table(
                    sheet.title,
                    [r[x - 1 : last] for r in data[y - 1 : stop]],
                    start=y,
                    aggregates=aggregates,
                )
            for n, row in enumerate(data, 1):
                other = [
                    str(value)
                    for j, value in enumerate(row, 1)
                    if value is not None
                    and not any(
                        x <= j <= last and y <= n <= stop for x, y, last, stop in blocks
                    )
                ]
                if other:
                    self.add(f"{sheet.title} · row {n}", " | ".join(other), "metadata")

        self.resolve_lookups(self.tables[first_table:])

    def resolve_lookups(self, tables):
        # Infer a small codebook only when every candidate code matches a
        # repeated value of one parent field in this same workbook.
        for t in tables:
            keys = [i for i, v in enumerate(t["header"]) if v]
            if (
                len(keys) < 2
                or len(keys) > 8
                or not t["rows"]
                or len(t["rows"]) > 50
                or t.get("totals")
            ):
                continue
            key = keys[0]
            codes = [r["values"][key] for r in t["rows"] if key < len(r["values"])]
            if len(codes) != len(t["rows"]) or "" in codes or len(codes) != len(set(codes)):
                continue
            candidates = []
            for parent in tables:
                if (
                    parent is t
                    or len(parent["rows"]) <= len(codes)
                    or parent.get("lookup")
                ):
                    continue
                for j, field in enumerate(parent["header"]):
                    if not field:
                        continue
                    domain = [
                        r["values"][j] if j < len(r["values"]) else ""
                        for r in parent["rows"]
                    ]
                    values = set(domain)
                    if not set(codes).issubset(values):
                        continue
                    header = t["header"][key]
                    first_data = header in values and header not in codes
                    if not first_data and (
                        len(codes) < 2
                        or header.casefold()
                        not in {field.casefold(), "code", "key", "id"}
                    ):
                        continue
                    code_set = set(codes)
                    if not (first_data and re.search(r"\d", header)) and sum(
                        x in code_set for x in domain
                    ) <= len(codes):
                        continue
                    candidates.append((parent, j, first_data))
            if len(candidates) != 1:
                continue
            parent, j, first_data = candidates[0]
            if first_data:
                t["rows"].insert(
                    0, dict(values=t["header"], refs=t["refs"], row=t["headerRow"])
                )
                t["refs"] = []
                t["header"] = [
                    (
                        parent["header"][j]
                        if i == key
                        else (
                            ("Reference value" if i == keys[-1] else "Description")
                            if i in keys
                            else ""
                        )
                    )
                    for i in range(len(t["header"]))
                ]
            t["lookup"] = dict(
                parent=parent["location"],
                field=parent["header"][j],
                key=key,
                headerless=first_data,
            )

    def office(self, z, ext):
        names = set(z.namelist())

        def links(part):
            folder, base = posixpath.split(part)
            path = f"{folder}/_rels/{base}.rels"
            if path not in names:
                return {}
            return {
                e.get("Id"): posixpath.normpath(
                    posixpath.join(folder, e.get("Target", ""))
                ).lstrip("/")
                for e in xml(z.read(path))
                if e.get("TargetMode") != "External"
            }

        labels = {}
        if ext in (".pptx", ".potx"):
            targets = links("ppt/presentation.xml")
            for i, s in enumerate(
                xml(z.read("ppt/presentation.xml")).findall(".//{*}sldId"), 1
            ):
                part = targets.get(
                    s.get(
                        "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
                    )
                )
                if part:
                    labels[part] = f"Slide {i}"
        if ext == ".docx":
            labels["word/document.xml"] = "Document"
        for part in list(labels):
            for target in links(part).values():
                if "/notesSlides/" in target:
                    labels[target] = labels[part] + " · notes"
                if "/charts/" in target:
                    labels[target] = labels[part] + " · chart"
        for part in sorted(names):
            if re.match(
                r"word/(footnotes|endnotes|header\d+|footer\d+|comments)\.xml|.*/(charts/chart\d+|diagrams/data\d+|comments/comment\d+|slides/slide\d+|notesSlides/notesSlide\d+)\.xml$",
                part,
            ):
                labels.setdefault(part, Path(part).stem)
        media = {}
        for part, label in labels.items():
            if part not in names:
                continue
            root = xml(z.read(part))
            for target in links(part).values():
                if "/media/" in target:
                    media.setdefault(target, []).append(label)
            if "/charts/" in part:
                for i, series in enumerate(root.findall(".//{*}ser"), 1):
                    self.add(
                        f"{label} · series {i}",
                        " | ".join(
                            e.text
                            for e in series.iter()
                            if tag(e) in ("v", "f", "t") and e.text
                        ),
                        "chart",
                    )
            for i, p in enumerate(root.findall(".//{*}p"), 1):
                style = p.find(".//{*}pStyle")
                kind = (
                    next(iter(style.attrib.values()), "paragraph")
                    if style is not None
                    else "paragraph"
                )
                txt = "".join(t.text or "" for t in p.iter() if tag(t) in ("t", "text"))
                if not any(tag(a) == "tbl" for a in p.iterancestors()):
                    self.add(f"{label} · {kind} {i}", txt, kind)
            for i, t in enumerate(root.findall(".//{*}tbl"), 1):
                self.table(
                    f"{label} · table {i}",
                    [
                        [
                            " ".join(x.text or "" for x in c.iter() if tag(x) == "t")
                            for c in row.findall("{*}tc")
                        ]
                        for row in t.findall("{*}tr")
                    ],
                )
            for e in root.iter():
                if tag(e) in ("cNvPr", "docPr"):
                    self.add(label + " · alt text", e.get("descr", ""))
                if tag(e) == "text" and e.text:
                    self.add(label + " · comment", e.text)
        for path in sorted(names):
            if "/media/" in path and not path.endswith("/"):
                self.picture(
                    " / ".join(media.get(path, []) + [Path(path).name]), z.read(path)
                )

    def result(self):
        return dict(
            files=self.files,
            sections=getattr(self, "sections", {}),
            schedules=self.schedules,
            units=self.units,
            assets=self.assets,
            series=self.series,
            warnings=self.warnings,
            tables=[t for t in self.tables if t["rows"]],
        )


def ingest(text, files):
    c = Corpus()
    if text.strip():
        if re.fullmatch(r"https://\S+", text.strip()):
            c.name = text.strip()
            c.add("Article", article(c.name))
        else:
            c.add("Brief", text)
        c.files.append(dict(name=c.name, units=len(c.units)))
    for name, b in files:
        try:
            c.read(name, b)
        except Exception as exc:
            raise ValueError(f"{name}: {str(exc) or 'Unreadable file'}") from exc
    if not c.units:
        raise ValueError("Provide notes or a file.")
    return c.result()
