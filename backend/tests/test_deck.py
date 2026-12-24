from app.services.deck import *


def test_themes():
    for i in range(2):
        p = Presentation()
        p.slide_layouts[0].name = "Opening " + str(i)
        b = io.BytesIO()
        p.save(b)
        t = theme(b.getvalue())
        assert t["layouts"][0]["name"] == "Opening " + str(i) and len(t["slots"]) == 12


from app.services.plan import slide


def sample():
    a = slide("bar", "Sales", 0, 0, [1])
    a["animation"] = {"chart": {"type": "fade"}}
    return dict(
        data=[dict(cols=["City", "Sales"], rows=[["Chennai", 44]])],
        slides=[a],
        theme={},
        settings={},
    )


def test_native():
    b, _ = build(sample())
    s = Presentation(io.BytesIO(b)).slides[0]
    assert any(a.has_chart and a.chart.series[0].values[0] == 44 for a in s.shapes)
    assert "<p:timing>" in s._element.xml


def test_narrative_no_spreadsheet():
    a = sample()
    a["data"] = []
    a["slides"] = [
        slide("title", "Title"),
        slide("diagram", "Process", bullets=["First", "Last"]),
    ]
    a["settings"]["style"] = dict(paper="#ffffff", accent="#102345", text="#191919")
    slides = Presentation(io.BytesIO(build(a)[0])).slides
    assert len(slides) == 2 and any(
        s.text == "Last" for s in slides[1].shapes if s.has_text_frame
    )
