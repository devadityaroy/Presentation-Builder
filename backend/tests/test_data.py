from app.services.data import *


def test_sheets():
    for merged, gap in [(False, False), (True, False), (False, True)]:
        w = openpyxl.Workbook()
        s = w.active
        if merged:
            s.append(["Sales"])
            s.merge_cells("A1:B1")
        s.append(["Region", "Sales"])
        s.append(["East", 5])
        if gap:
            s.append([])
        s.append(["West", 8])
        b = io.BytesIO()
        w.save(b)
        _, cols, data = parse("test.xlsx", b.getvalue())[1][0]
        assert cols == ["Region", "Sales"] and len(data) == 2 + gap


def test_audit():
    a = audit(
        "s",
        ["Area", "Value", "Date", "Empty"],
        [
            [v, x, d, ""]
            for v, x, d in [
                ("North", "1", "2025-01-02"),
                ("north ", 2, "01/03/25"),
                ("West", 2, ""),
                ("West", 2, ""),
                ("East", 0, ""),
                ("South", 3, ""),
                ("Total", 100, ""),
                ("", "", ""),
            ]
        ],
    )
    assert set(i["description"] for i in a) == {
        "Check non-positive value",
        "Duplicate row",
        "Empty column",
        "Empty row",
        "Inconsistent text",
        "Missing value",
        "Mixed date formats",
        "Possible outlier",
        "Number stored as text",
        "Total mismatch",
    }


from app.services.plan import choose


def test_charts():
    assert [choose("Month", 4), choose("Team", 7, True), choose("Team", 3, True)] == [
        "line",
        "bar",
        "pie",
    ]


def test_ai_retry(monkeypatch):
    from app.services.plan import suggest, json
    from app.services.inference import Ollama, httpx

    replies = []

    def post(*a, **kw):
        replies.append(kw)
        n = 999 if len(replies) == 1 else 20
        content = dict(
            deck_title="Overview",
            slides=[
                dict(
                    slide_type="bar",
                    title="Sales",
                    key_message=f"Sales reached {n}.",
                    chart=dict(
                        type="bar",
                        x_column="Team",
                        y_columns=["Sales"],
                        aggregation="none",
                    ),
                    bullets=[],
                    speaker_notes="",
                )
            ],
        )
        return httpx.Response(
            200,
            request=httpx.Request("POST", "http://127.0.0.1:11434/api/chat"),
            json={"message": {"content": json.dumps(content)}},
        )

    monkeypatch.setattr(Ollama, "require", lambda self: None)
    monkeypatch.setattr(httpx.Client, "post", post)
    result = suggest(
        {"cols": ["Team", "Sales"], "rows": [["North", 20]]}, 0, True, "formal"
    )
    assert len(replies) == 2 and result[0]["message"] == "Sales reached 20."
