from pptx import Presentation
from pptx.util import Pt
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE as CT
from pptx.chart.data import CategoryChartData
from pptx.oxml import parse_xml
from lxml import etree as ET
import io, zipfile, base64
from .data import num


def open_template(b):
    stream = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(b)) as z, zipfile.ZipFile(stream, "w", 8) as out:
        for n in z.namelist():
            data = z.read(n)
            if n == "[Content_Types].xml":
                data = data.replace(
                    b"presentationml.template.main", b"presentationml.presentation.main"
                )
            out.writestr(n, data)
    stream.seek(0)
    return Presentation(stream)


def theme(b):
    prs = open_template(b)
    with zipfile.ZipFile(io.BytesIO(b)) as z:
        root = ET.fromstring(
            z.read("ppt/theme/theme1.xml"), parser=ET.XMLParser(resolve_entities=False)
        )
    slots = {
        ET.QName(n).localname: "#" + (n[0].get("lastClr") or n[0].get("val", "000000"))
        for n in root.find(".//{*}clrScheme")
    }

    def font(x):
        return root.find(".//{*}" + x + "Font/{*}latin").get("typeface")

    def describe(layout):
        return dict(
            name=layout.name,
            placeholders=[
                dict(
                    type=str(a.placeholder_format.type),
                    box=[a.left, a.top, a.width, a.height],
                )
                for a in layout.placeholders
            ],
        )

    layouts = [describe(a) for a in prs.slide_layouts]
    master = prs.slide_master
    images = [
        dict(
            name=a.name,
            src="data:"
            + a.image.content_type
            + ";base64,"
            + base64.b64encode(a.image.blob).decode(),
            box=[
                a.left / prs.slide_width,
                a.top / prs.slide_height,
                a.width / prs.slide_width,
                a.height / prs.slide_height,
            ],
        )
        for a in master.shapes
        if hasattr(a, "image") and a.image.content_type in ("image/png", "image/jpeg")
    ]
    mapping = {}
    for (
        t
    ) in "title kpi bar stacked line area pie donut text conclusion comparison table".split():
        want = "Title Slide" if t == "title" else "Title and Content"
        mapping[t] = next(
            (i for i, a in enumerate(layouts) if a["name"].lower() == want.lower()),
            min(t != "title" and 1 or 0, len(layouts) - 1),
        )
    return dict(
        major=font("major"),
        minor=font("minor"),
        slots=slots,
        palette=[slots["accent" + str(i)] for i in range(1, 7)],
        master=describe(master),
        layouts=layouts,
        mapping=mapping,
        images=images,
        background=str(master.background.fill.type),
    )


import tempfile, subprocess, shutil
from pathlib import Path


def timing(slide, targets):
    effects = []
    for shape, a in targets:
        typ = a.get("type", "none")
        if typ not in ("fade", "wipe", "appear"):
            continue
        n = 3 + len(effects) * 3
        delay = max(0, int(1000 * a.get("delay", 0)))
        dur = max(1, int(1000 * a.get("duration", 0.5)))
        target = f'<p:tgtEl><p:spTgt spid="{shape.shape_id}"/></p:tgtEl>'
        effect = (
            ""
            if typ == "appear"
            else f'<p:animEffect transition="in" filter="{typ}"><p:cBhvr><p:cTn id="{n+2}" dur="{dur}"/>{target}</p:cBhvr></p:animEffect>'
        )
        effects.append(
            f'<p:par><p:cTn id="{n}" fill="hold" nodeType="afterEffect"><p:stCondLst><p:cond delay="{delay}"/></p:stCondLst><p:childTnLst><p:set><p:cBhvr><p:cTn id="{n+1}" dur="1" fill="hold"/>{target}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>{effect}</p:childTnLst></p:cTn></p:par>'
        )
    if effects:
        slide._element.append(
            parse_xml(
                f'<p:timing xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>{"".join(effects)}</p:childTnLst></p:cTn></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>'
            )
        )


chart_types = dict(
    bar=CT.COLUMN_CLUSTERED,
    stacked=CT.COLUMN_STACKED,
    line=CT.LINE,
    area=CT.AREA,
    pie=CT.PIE,
    donut=CT.DOUGHNUT,
)


def add_artwork(slide, style, v, box):
    """Use a local library photo in server exports."""
    folder = Path(__file__).resolve().parents[1] / "art"
    aliases = {"glass": "finance", "books": "education", "tech": "technology",
               "lab": "health", "sea": "sky", "peak": "sky", "forest": "field"}
    key = v.get("image") or style.get("image") or "facade"
    library = {item.stem: item for item in folder.glob("*.jpg")}
    source = library.get(aliases.get(key, key), library["facade"])
    x, y, w, h = box
    picture = slide.shapes.add_picture(str(source), x, y, w, h)
    # Fill the mask without stretching the photograph.
    width, height = picture.image.size
    ratio = (width / height) / (w / h)
    if ratio > 1:
        picture.crop_left = picture.crop_right = (1 - 1 / ratio) / 2
    else:
        picture.crop_top = picture.crop_bottom = (1 - ratio) / 2


def build(p, template=None):
    prs = open_template(template) if template else Presentation()
    if not template:
        prs.slide_width = 12192000
        prs.slide_height = 6858000
    for item in list(prs.slides._sldIdLst):
        prs.part.drop_rel(item.rId)
        prs.slides._sldIdLst.remove(item)
    W, H = prs.slide_width, prs.slide_height
    report = [
        "Browser transitions, counters and chart motion use simplified entrances or static content. Check text fit and template placement."
    ]
    cover_types = {"title", "opening", "image"}
    has_cover = any(v["type"] in cover_types for v in p["slides"])
    for n, v in enumerate(p["slides"], 1):
        t = v["type"]
        th = p["theme"]
        style = p["settings"].get("style") or {}
        idx = p["settings"].get(
            t, th.get("mapping", {}).get(t, 0 if t == "title" else 1)
        )
        slide = prs.slides.add_slide(
            prs.slide_layouts[idx if 0 <= idx < len(prs.slide_layouts) else 0]
        )
        targets = []
        if style:
            slide.background.fill.solid()
            slide.background.fill.fore_color.rgb = RGBColor.from_string(
                style["paper"][1:].upper()
            )

        def box(x, y, w, h):
            return tuple(map(int, (x * W, y * H, w * W, h * H)))

        enabled = not p["settings"].get("imagesOff") and not v.get("hideArtwork")
        illustrated = enabled and t in cover_types
        banner = enabled and n == 1 and not has_cover
        if illustrated:
            add_artwork(slide, style, v, box(0.58, 0, 0.42, 1))
        elif banner:
            add_artwork(slide, style, v, box(0.74, 0.04, 0.2, 0.13))

        def label(text, y, h, size, key, shape=None):
            if not text:
                return
            if illustrated or (banner and key == "title"):
                width = 0.47 if illustrated else 0.65
                if shape is not None:
                    shape.text = ""
                shape = slide.shapes.add_textbox(*box(0.06, y, width, h))
                shape.text_frame.word_wrap = True
            elif shape is None:
                shape = slide.shapes.add_textbox(*box(0.06, y, 0.88, h))
                shape.text_frame.word_wrap = True
            shape.text = str(text)
            if not shape.is_placeholder or not template:
                for para in shape.text_frame.paragraphs:
                    para.font.size = Pt(size)
            if style:
                for para in shape.text_frame.paragraphs:
                    para.font.color.rgb = RGBColor.from_string(
                        style["text"][1:].upper()
                    )
                    para.font.name = (
                        "Georgia"
                        if key == "title" and style.get("font") == "serif"
                        else "Calibri"
                    )
            targets.append((shape, v["animation"].get(key, {})))

        title_only = illustrated and not v["bullets"]
        label(v["title"], 0.16 if title_only else 0.04, 0.31 if title_only else 0.14,
              38 if title_only and len(v["title"]) < 38 else 26 if illustrated else 32,
              "title", slide.shapes.title)
        body = next(
            (
                a
                for a in slide.placeholders
                if a.has_text_frame and int(a.placeholder_format.type) in (2, 4, 7)
            ),
            None,
        )
        label(v["message"], 0.5 if title_only else 0.19, 0.33 if title_only else 0.09,
              17 if title_only else 16, "message", body if t == "title" else None)
        d = (
            p["data"][v["d"]]
            if 0 <= v["d"] < len(p["data"])
            else {"cols": [], "rows": []}
        )
        c = d["cols"]
        data = d["rows"][
            int(v.get("start") or 1) - 1 : int(v.get("end") or len(d["rows"]))
        ]
        raw = [
            r for r in data if str(r[0]).strip().lower() not in ("total", "grand total")
        ]
        area = box(0.06, 0.30, 0.88, 0.6)
        if body is not None and body.top and body.top > 0.28 * H:
            area = (body.left, body.top, body.width, body.height)
        if t in chart_types:
            if not raw or not v["y"]:
                raise ValueError(f"Choose rows and a series for slide {n}.")
            cd = CategoryChartData()
            cd.categories = [str(r[v["x"]]) for r in raw]
            fmt = {"currency": '"₹"#,##0.00', "percent": '0.##"%"'}.get(
                v.get("format"), "#,##0.##"
            )
            pie = t in ("pie", "donut")
            if pie and len(v["y"]) > 1:
                report.append(f"Slide {n} uses the first pie series.")
            for j in (v["y"][:1] if pie else v["y"]):
                cd.add_series(c[j], [num(r[j]) or 0 for r in raw], fmt)
            frame = slide.shapes.add_chart(chart_types[t], *area, cd)
            chart = frame.chart
            chart.has_legend = v.get("legend", True)
            chart.plots[0].has_data_labels = v.get("labels", False)
            if not pie:
                chart.value_axis.has_major_gridlines = v.get("grid", True)
                for ax, key in [
                    (chart.category_axis, "axisX"),
                    (chart.value_axis, "axisY"),
                ]:
                    if v.get(key):
                        ax.has_title = True
                        ax.axis_title.text_frame.text = v[key]
            palette = (
                v.get("colors")
                or style.get("palette")
                or th.get("palette")
                or ["#5146db", "#0d9488", "#f59e0b", "#ea5274"]
            )
            for j, series in enumerate(chart.series[0].points if pie else chart.series):
                rgb = RGBColor.from_string(palette[j % len(palette)][1:].upper())
                if t == "line":
                    series.format.line.color.rgb = rgb
                else:
                    series.format.fill.solid()
                    series.format.fill.fore_color.rgb = rgb
            targets.append((frame, v["animation"].get("chart", {})))
        if t == "kpi" and v["y"]:
            val = sum(num(r[v["y"][0]]) or 0 for r in raw)
            if v.get("stat") == "mean" or ("stat" not in v and "mean" in v["message"]):
                val /= max(1, sum(num(r[v["y"][0]]) is not None for r in raw))
            label(f"{val:,.2f}", 0.4, 0.3, 58, "chart")
        if t == "table":
            if len(data) > 7:
                report.append(f"Slide {n} displays the first seven selected rows.")
            grid = [c] + data[:7]
            table = slide.shapes.add_table(len(grid), len(c), *area).table
            for i, row in enumerate(grid):
                for j, x in enumerate(row):
                    table.cell(i, j).text = str(x)
        if t == "diagram" and v["bullets"]:
            from pptx.enum.shapes import MSO_SHAPE

            w = 0.88 / min(4, len(v["bullets"]))
            for j, b in enumerate(v["bullets"][:4]):
                node = slide.shapes.add_shape(
                    MSO_SHAPE.CHEVRON, *box(0.06 + j * w, 0.42, w - 0.006, 0.28)
                )
                node.fill.solid()
                node.fill.fore_color.rgb = RGBColor.from_string(
                    style.get("accent", "#315398")[1:].upper()
                )
                node.text = str(b)
                for para in node.text_frame.paragraphs:
                    para.font.size = Pt(15)
                    para.font.color.rgb = RGBColor.from_string(
                        style.get("paper", "#ffffff")[1:].upper()
                    )
                targets.append((node, v["animation"].get("bullet", {})))
        elif v["bullets"]:
            label(
                "\n".join("• " + x for x in v["bullets"]),
                0.3,
                0.6,
                19,
                "bullet",
                body if t in ("text", "comparison", "conclusion") else None,
            )
        slide.notes_slide.notes_text_frame.text = v["notes"]
        timing(slide, sorted(targets, key=lambda item: item[1].get("order", 0)))
    stream = io.BytesIO()
    prs.save(stream)
    return stream.getvalue(), report


def convert(b, fmt):
    if fmt == "pptx":
        return b
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        src = folder / "report.pptx"
        src.write_bytes(b)
        subprocess.run(
            [
                shutil.which("soffice") or "libreoffice",
                "-env:UserInstallation=" + (folder / "profile").as_uri(),
                "--headless",
                "--convert-to",
                "pdf",
                "--outdir",
                tmp,
                str(src),
            ],
            check=True,
            timeout=90,
            capture_output=True,
        )
        pdf = src.with_suffix(".pdf").read_bytes()
        if fmt == "pdf":
            return pdf
        import fitz

        output = io.BytesIO()
        with fitz.open(stream=pdf, filetype="pdf") as doc, zipfile.ZipFile(
            output, "w"
        ) as z:
            for i, page in enumerate(doc):
                z.writestr(
                    f"Slide-{i+1:02}.png", page.get_pixmap(dpi=144).tobytes("png")
                )
        return output.getvalue()
