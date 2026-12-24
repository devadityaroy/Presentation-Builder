from app.services.deck import *
from app.services.data import Document, openpyxl
from app.services.plan import suggest, slide
from PIL import Image, ImageDraw

out = Path("../samples")
out.mkdir(exist_ok=True)
sales = [
    ["Region", "Product", "Sales", "Units"],
    ["North", "Notebook", 32000, 320],
    ["South", "Planner", 41500, 415],
    ["East", "Planner", 27000, 270],
    ["West", "Notebook", 36500, 365],
]
for name, rows, note in [
    (
        "Sales",
        sales,
        "Review regional sales before setting next month’s stock targets.",
    ),
    (
        "Sales-next",
        [["Region", "Product", "Revenue", "Units"]]
        + [[a, b, c + 2000, d + 20] for a, b, c, d in sales[1:]],
        "Map Revenue to Sales.",
    ),
    (
        "College",
        [
            ["Month", "Attendance %", "Pass %", "Placements"],
            ["Jan", 85, 81, 12],
            ["Feb", 89, 88, 21],
            ["Mar", 92, 89, 31],
        ],
        "Discuss attendance and placement support.",
    ),
    (
        "Office",
        [
            ["Section", "Received", "Closed", "Pending"],
            ["Admin", 90, 75, 15],
            ["Records", "120", 98, 22],
            ["Records", "120", 98, 22],
            ["Finance", 72, None, 12],
        ],
        "Check the duplicate records entry and confirm the missing count.",
    ),
]:
    w = openpyxl.Workbook()
    ws = w.active
    ws.title = name
    for row in rows:
        ws.append(row)
    for k in "ABCD":
        ws.column_dimensions[k].width = 20
    ws.freeze_panes = "A2"
    w.save(out / (name + ".xlsx"))
    doc = Document()
    doc.add_heading(name + " review", 1)
    doc.add_paragraph(note)
    doc.add_paragraph("Confirm next steps with the team.", style="List Bullet")
    doc.save(out / (name + ".docx"))
for name, color, font in [
    ("Indigo", "5044CF", "Calibri"),
    ("Forest", "10765D", "Georgia"),
]:
    p = Presentation()
    p.slide_width = 12192000
    m = p.slide_master
    image = Image.new("RGB", (220, 60), "#" + color)
    ImageDraw.Draw(image).text((10, 9), name.upper(), fill="white", font_size=34)
    buf = io.BytesIO()
    image.save(buf, "PNG")
    from pptx.oxml.shapes.picture import CT_Picture

    part, rid = m.part.get_or_add_image_part(buf)
    m.shapes._spTree.append(
        CT_Picture.new_pic(99, name, name, rid, 10900000, 6380000, 1050000, 286364)
    )
    raw = io.BytesIO()
    p.save(raw)
    with zipfile.ZipFile(raw) as z, zipfile.ZipFile(
        out / (name + ".pptx"), "w", 8
    ) as archive:
        for n in z.namelist():
            b = z.read(n)
            if n == "ppt/theme/theme1.xml":
                root = ET.fromstring(b)
                root.find(".//{*}accent1")[0].set("val", color)
                for x in ("major", "minor"):
                    root.find(".//{*}" + x + "Font/{*}latin").set("typeface", font)
                b = ET.tostring(root)
            archive.writestr(n, b)
    b = (out / (name + ".pptx")).read_bytes()
    t = theme(b)
    assert t["images"] and t["major"] == font
d = dict(cols=sales[0], rows=sales[1:], name="Sales breakdown")
a = dict(
    data=[d],
    settings={},
    theme=t,
    slides=[slide("title", "Monthly sales report")] + suggest(d, 0, False, "simple"),
)
b, _ = build(a, b)
(out / "Example.pptx").write_bytes(b)
(out / "Example.pdf").write_bytes(convert(b, "pdf"))
assert len(zipfile.ZipFile(io.BytesIO(convert(b, "zip"))).namelist()) == len(
    a["slides"]
)
