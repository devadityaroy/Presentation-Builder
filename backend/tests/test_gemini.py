"""Mocked Gemini API and editorial polishing tests (no real API key needed)."""

import json
import os
from pathlib import Path
from io import BytesIO
from openpyxl import Workbook
import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import artwork, cloud
from app.services.analysis import offline
from app.services.ingest import ingest
from app.services.inference import LocalError
from app.services.length import bound
from app.services.narrative import balance

DOWNLOADS = Path.home() / "Downloads"
SOUTHERN = DOWNLOADS / "2026 Property Listings Southern India.xlsx"
WESTERN = DOWNLOADS / "two_property_datasets.xlsx"


def _gemini_response(parts, status_code=200, finish_reason="STOP", block_reason=None):
    if block_reason:
        body = {"promptFeedback": {"blockReason": block_reason}, "candidates": []}
    elif status_code != 200:
        body = {"error": {"message": "secret-should-not-leak"}}
    else:
        body = {
            "candidates": [
                {
                    "finishReason": finish_reason,
                    "content": {"parts": parts},
                }
            ]
        }
    return httpx.Response(
        status_code,
        request=httpx.Request("POST", "https://generativelanguage.googleapis.com/"),
        json=body,
    )


def test_gemini_default_helium_omits_temperature_and_sets_minimal_thinking(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "mock-key")
    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    monkeypatch.delenv("GEMINI_THINKING_LEVEL", raising=False)
    captured = {}

    def fake_post(self, url, headers=None, json=None):
        captured["url"] = url
        captured["headers"] = headers
        captured["payload"] = json
        return _gemini_response(
            [
                {"thought": True, "text": "internal thought"},
                {"text": '{"slides":[{"slide":1,"title":"Helium headline","message":"Verified copy with 50 records."}]}'},
            ]
        )

    monkeypatch.setattr(httpx.Client, "post", fake_post)
    result = cloud.request("gemini", "Polish these slides")
    assert captured["url"].endswith("/v1beta/models/gemini-4-helium:generateContent")
    assert captured["headers"] == {"x-goog-api-key": "mock-key"}
    cfg = captured["payload"]["generationConfig"]
    assert cfg["responseMimeType"] == "application/json"
    assert cfg["responseSchema"]["required"] == ["slides"]
    assert cfg["maxOutputTokens"] == 4096
    assert "temperature" not in cfg
    assert cfg["thinkingConfig"] == {"thinkingLevel": "MINIMAL"}
    assert result.slides[0].title == "Helium headline"


def test_gemini_hydrogen_uses_low_thinking_and_timeout_network_diagnostics(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "secret-mock-key")
    monkeypatch.setenv("GEMINI_MODEL", "gemini-hydrogen")
    monkeypatch.setenv("GEMINI_THINKING_LEVEL", "MINIMAL")
    captured = {}

    def fake_post(self, url, headers=None, json=None):
        captured["payload"] = json
        return _gemini_response(
            [{"text": '{"slides":[{"slide":1,"title":"Ok title","message":"Valid message with 10 rows."}]}'}]
        )

    monkeypatch.setattr(httpx.Client, "post", fake_post)
    cloud.request("gemini", "Polish")
    assert captured["payload"]["generationConfig"]["thinkingConfig"] == {"thinkingLevel": "LOW"}

    monkeypatch.setenv("GEMINI_MODEL", "gemini-helium")
    monkeypatch.delenv("GEMINI_THINKING_LEVEL", raising=False)

    def raise_timeout(self, url, headers=None, json=None):
        raise httpx.ReadTimeout("timed out")

    monkeypatch.setattr(httpx.Client, "post", raise_timeout)
    with pytest.raises(LocalError) as exc_info:
        cloud.request("gemini", "Polish")
    assert "timed out after 60s" in str(exc_info.value)
    assert "gemini-helium" in str(exc_info.value)
    assert "secret-mock-key" not in str(exc_info.value)

    def raise_net(self, url, headers=None, json=None):
        raise httpx.ConnectError("dns failed")

    monkeypatch.setattr(httpx.Client, "post", raise_net)
    with pytest.raises(LocalError, match="Could not reach Gemini"):
        cloud.request("gemini", "Polish")


def test_polish_accepts_financial_sample_decimal_formatting_and_multiple_slides(monkeypatch):
    wb = Workbook()
    ws = wb.active
    ws.append(["Segment", "Year", "Units Sold", "Gross Sales", "Profit"])
    ws.append(["Gov", 2013, 264674, "$28,560,787", "$3,878,464.51"])
    ws.append(["Gov", 2014, 861132, "$99,370,811.5", "$13,015,237.74"])
    from io import BytesIO

    buf = BytesIO()
    wb.save(buf)
    corpus = ingest("", [("Financial Sample.xlsx", buf.getvalue())])
    result = balance(bound(list(offline(corpus))[-1]["result"], None, ""))
    # Verify formatting equivalence ($99,370,811.50 matches $99,370,811.5) and units are enforced.
    assert cloud._numbers_match(
        "Gross Sales stood at $99,370,811.5 in 2014.",
        "In 2014, gross sales reached $99,370,811.50.",
    )
    assert not cloud._numbers_match(
        "Gross Sales stood at $99,370,811.5 in 2014.",
        "In 2014, gross sales reached 99,370,811.50%.",
    )
    assert not cloud._numbers_match(
        "Gross Sales stood at $99,370,811.5 in 2014.",
        "In 2014, gross sales reached $99,370,812.00.",
    )
    # Mock Gemini returning polished copy for slide 1.
    s1 = result["outline"][0]
    monkeypatch.setattr(
        cloud,
        "request",
        lambda *a, **kw: {
            "slides": [
                {
                    "slide": s1["number"],
                    "title": "Financial sample performance summary",
                    "message": s1["message"].replace("Units Sold", "Total units sold"),
                }
            ]
        },
    )
    cloud.polish(result, "gemini", "Executive briefing")
    assert result["editedCount"] == 1
    assert result["outline"][0]["title"] == "Financial sample performance summary"


def test_gemini_model_normalization_and_38_flash_compatibility(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "mock-key")
    monkeypatch.setenv("GEMINI_MODEL", " models/gemini-3.8-flash ")
    captured = {}

    def fake_post(self, url, headers=None, json=None):
        captured["url"] = url
        captured["payload"] = json
        return _gemini_response(
            [{"text": '{"slides":[{"slide":1,"title":"Flash headline","message":"Verified copy with 50 records."}]}'}]
        )

    monkeypatch.setattr(httpx.Client, "post", fake_post)
    cloud.request("gemini", "Polish")
    assert captured["url"].endswith("/v1beta/models/gemini-3.8-flash:generateContent")
    cfg = captured["payload"]["generationConfig"]
    assert "temperature" not in cfg
    assert "thinkingConfig" not in cfg


def test_status_defaults_to_helium_without_exposing_key(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "never-expose-this-key")
    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    with TestClient(app) as client:
        resp = client.get("/api/studio/status", headers={"X-Studio": "local"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["geminiConfigured"] is True
    assert body["geminiModel"] == "gemini-4-helium"
    assert "never-expose-this-key" not in resp.text


def test_gemini_skips_thought_parts_strips_env_and_uses_header(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "  mock-key-value  \n")
    monkeypatch.setenv("GEMINI_MODEL", " gemini-2.5-flash ")
    captured = {}

    def fake_post(self, url, headers=None, json=None):
        captured["url"] = url
        captured["headers"] = headers
        captured["payload"] = json
        content = '```json\n{"slides":[{"slide":1,"title":"Clear headline","message":"Verified copy with 50 records."}]}\n```'
        return _gemini_response(
            [
                {"thought": True, "text": "internal reasoning not valid json {"},
                {"text": content},
            ]
        )

    monkeypatch.setattr(httpx.Client, "post", fake_post)
    result = cloud.request("gemini", "Polish these slides")
    assert "mock-key-value" not in captured["url"]
    assert captured["headers"] == {"x-goog-api-key": "mock-key-value"}
    assert captured["url"].endswith("/models/gemini-2.5-flash:generateContent")
    assert captured["payload"]["generationConfig"]["maxOutputTokens"] >= 4096
    assert result.slides[0].title == "Clear headline"


@pytest.mark.parametrize(
    "status,expected",
    [
        (400, "HTTP 400"),
        (401, "rejected its key"),
        (403, "rejected its key"),
        (404, "not found"),
        (429, "quota"),
    ],
)
def test_gemini_http_errors_hide_key_and_raw_body(monkeypatch, status, expected):
    monkeypatch.setenv("GEMINI_API_KEY", "super-secret-mock-key")
    monkeypatch.setattr(
        httpx.Client,
        "post",
        lambda self, url, headers=None, json=None: _gemini_response([], status_code=status),
    )
    with pytest.raises(LocalError) as exc_info:
        cloud.request("gemini", "test")
    msg = str(exc_info.value)
    assert expected in msg
    assert "super-secret-mock-key" not in msg
    assert "secret-should-not-leak" not in msg


def test_gemini_block_empty_and_truncated_responses(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "mock-key")
    monkeypatch.setattr(
        httpx.Client,
        "post",
        lambda self, url, headers=None, json=None: _gemini_response(
            [], block_reason="SAFETY"
        ),
    )
    with pytest.raises(LocalError, match="blocked"):
        cloud.request("gemini", "test")

    monkeypatch.setattr(
        httpx.Client,
        "post",
        lambda self, url, headers=None, json=None: _gemini_response(
            [{"text": '{"slides":['}], finish_reason="MAX_TOKENS"
        ),
    )
    with pytest.raises(LocalError, match="truncated"):
        cloud.request("gemini", "test")

    monkeypatch.setattr(
        httpx.Client,
        "post",
        lambda self, url, headers=None, json=None: _gemini_response(
            [{"thought": True, "text": "only thinking"}]
        ),
    )
    with pytest.raises(LocalError, match="no usable text"):
        cloud.request("gemini", "test")


def test_gemini_polish_allows_reordering_and_partial_batch_validation(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "mock-key")
    result = {
        "outline": [
            {
                "number": 1,
                "role": "opening",
                "type": "opening",
                "title": "Sales summary",
                "message": "Total sales were 145,000 and South recorded 43,500.",
                "bullets": [],
                "fields": ["sales"],
            },
            {
                "number": 2,
                "role": "body",
                "type": "essay",
                "title": "Bad slide",
                "message": "There are 50 records in this fictional sample.",
                "bullets": [],
                "fields": ["records"],
            },
            {
                "number": 3,
                "role": "closing",
                "type": "closing",
                "title": "Closing note",
                "message": "There are 20 active listings and 30 sold.",
                "bullets": [],
                "fields": ["status"],
            },
        ],
        "arc": {},
        "fieldIndex": [],
    }
    raw = json.dumps(
        {
            "slides": [
                {
                    # Reordered numerals (43,500 before 145,000) should now be accepted.
                    "slide": 1,
                    "title": "South drove strong sales",
                    "message": "South accounted for 43,500 of the 145,000 total sales.",
                },
                {
                    # Overlong headline + drops 'fictional' should NOT break slides 1 and 3.
                    "slide": 2,
                    "title": "A" * 110,
                    "message": "There are 50 records in this sample.",
                },
                {
                    # Invented numeral 999 must be rejected.
                    "slide": 3,
                    "title": "Listing status update",
                    "message": "There are 999 active listings and 30 sold.",
                },
            ]
        }
    )
    monkeypatch.setattr(cloud, "request", lambda *a, **kw: json.loads(raw))
    cloud.polish(result, "gemini", "Executive review")
    assert result["editedCount"] == 1
    assert result["outline"][0]["title"] == "South drove strong sales"
    assert result["outline"][0]["editor"] == "gemini"
    assert result["outline"][0]["originalCopy"]["title"] == "Sales summary"
    assert result["outline"][1]["title"] == "Bad slide"
    assert result["outline"][2]["title"] == "Closing note"


def test_parse_captions_skips_invalid_entries():
    raw = {
        "slides": [
            {"slide": 1, "title": "Valid headline", "message": "This is a valid slide message."},
            {"slide": 2, "title": "X" * 120, "message": "Too long title."},
            "not-a-dict",
        ]
    }
    parsed = cloud._parse_captions(raw)
    assert len(parsed) == 1 and parsed[0].slide == 1


def test_status_exposes_boolean_only_for_gemini(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "never-expose-this-key")
    monkeypatch.setenv("GEMINI_MODEL", "gemini-2.5-flash")
    with TestClient(app) as client:
        resp = client.get("/api/studio/status", headers={"X-Studio": "local"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["geminiConfigured"] is True
    assert body["geminiModel"] == "gemini-2.5-flash"
    assert "never-expose-this-key" not in resp.text


def _has_file(path):
    try:
        return path.is_file()
    except OSError:
        return False


def test_edit_copy_gemini_with_thinking_and_grounding(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "mock-key")
    real_post = httpx.Client.post

    def selective_post(self, url, *args, **kwargs):
        if "generativelanguage.googleapis.com" in str(url):
            return _gemini_response(
                [
                    {"thought": True, "text": "thinking"},
                    {
                        "text": '{"title":"Regional sales","message":"Sales reached 50 units.","bullets":[],"notes":""}'
                    },
                ]
            )
        return real_post(self, url, *args, **kwargs)

    monkeypatch.setattr(httpx.Client, "post", selective_post)
    payload = {
        "copy": {"title": "Sales", "message": "There were 50 units sold.", "bullets": [], "notes": ""},
        "instruction": "Tighten the title",
        "facts": ["There were 50 units sold."],
        "provider": "gemini",
    }
    with TestClient(app) as client:
        resp = client.post("/api/studio/edit-copy", json=payload, headers={"X-Studio": "local"})
    assert resp.status_code == 200
    assert resp.json()["title"] == "Regional sales"


def test_gemini_polish_uses_small_bounded_batches_and_preserves_partial_edits(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "mock-key")

    def make_slides(count):
        return [
            {
                "number": i,
                "role": "opening" if i == 1 else "closing" if i == count else "body",
                "type": "opening" if i == 1 else "closing" if i == count else "essay",
                "title": f"Topic {i}",
                "message": f"Metric {i} reached {i * 10} units.",
                "bullets": [],
                "fields": [f"metric_{i}"],
            }
            for i in range(1, count + 1)
        ]

    result = {"outline": make_slides(18), "arc": {}, "fieldIndex": []}
    calls = []

    def fake_request(provider, prompt, schema=None):
        idx = prompt.rfind('{"audience":')
        payload = json.loads(prompt[idx:].split("\nNow turn")[0])
        batch = payload["slides"]
        calls.append([s["slide"] for s in batch])
        return {
            "slides": [
                {
                    "slide": s["slide"],
                    "title": f"Updated headline {s['slide']}",
                    "message": s["finding"].replace("reached", "totaled"),
                }
                for s in batch
            ]
        }

    monkeypatch.setattr(cloud, "request", fake_request)
    cloud.polish(result, "gemini", "Concise")
    # All 18 slides are edited in request-sized batches, not capped at 15 slides.
    assert calls == [
        [1, 2, 3, 4, 5],
        [6, 7, 8, 9, 10],
        [11, 12, 13, 14, 15],
        [16, 17, 18],
    ]
    assert result["editedCount"] == 18
    assert not result.get("providerIssue")

    # If batch 2 times out, batch 1 edits are still preserved.
    result2 = {
        "outline": make_slides(9),
        "arc": {},
        "fieldIndex": [],
    }
    calls2 = []

    def fake_request_partial(provider, prompt, schema=None):
        idx = prompt.rfind('{"audience":')
        payload = json.loads(prompt[idx:].split("\nNow turn")[0])
        batch = payload["slides"]
        calls2.append([s["slide"] for s in batch])
        if len(calls2) == 2:
            raise LocalError("Gemini timed out after 60s (gemini-helium).")
        return {
            "slides": [
                {
                    "slide": s["slide"],
                    "title": f"Batch one headline {s['slide']}",
                    "message": s["finding"].replace("reached", "totaled"),
                }
                for s in batch
            ]
        }

    monkeypatch.setattr(cloud, "request", fake_request_partial)
    cloud.polish(result2, "gemini", "Concise")
    assert calls2 == [[1, 2, 3, 4, 5], [6, 7, 8, 9]]
    assert result2["editedCount"] == 5
    assert "timed out after 60s" in result2["providerIssue"]
    assert result2["outline"][0]["title"] == "Batch one headline 1"
    assert result2["outline"][5]["title"] == "Topic 6"


def test_gemini_polish_enriches_summary_bullets_and_rejects_ungrounded_bullets(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "mock-key")
    result = {
        "outline": [
            {
                "number": 1,
                "role": "body",
                "type": "essay",
                "title": "Executive summary · Key findings",
                "message": "Units Sold totaled 1,125,806 across 700 records.",
                "bullets": ["Profit totaled $16,893,702.25."],
                "notes": "Units Sold ranges from 200 to 4,492.5 across 700 numeric entries.",
                "fields": ["Units Sold"],
            },
            {
                "number": 2,
                "role": "closing",
                "type": "closing",
                "title": "Summary & key takeaways",
                "message": "Profit totaled $16,893,702.25 across 700 records.",
                "bullets": [],
                "notes": "Discounts totaled $9,205,248.24.",
                "fields": ["Profit"],
            },
        ],
        "arc": {},
        "fieldIndex": [],
    }
    monkeypatch.setattr(
        cloud,
        "request",
        lambda *a, **kw: {
            "slides": [
                {
                    "slide": 1,
                    "title": "Strong volume across transactions",
                    "message": "Total volume reached 1,125,806 units across 700 recorded transactions, establishing a broad commercial baseline.",
                    "bullets": [
                        "Volume: 1,125,806 units across 700 entries (200 to 4,492.5).",
                        "Bottom line: Profit totaled $16,893,702.25.",
                    ],
                    "notes": "Volume spanned 200 to 4,492.5 units across 700 transactions.",
                },
                {
                    "slide": 2,
                    "title": "Profitability and discount discipline",
                    "message": "Net profit reached $16,893,702.25 across 700 transactions, underscoring the impact of pricing discipline.",
                    "bullets": [
                        "Invented target: Grow by 999% next year.",
                    ],
                    "notes": "Profit reached $16,893,702.25 across 700 transactions alongside $9,205,248.24 in discounts.",
                },
            ]
        },
    )
    cloud.polish(result, "gemini", "Leadership meeting")
    assert result["editedCount"] == 2
    assert len(result["outline"][0]["bullets"]) == 2
    assert "Bottom line: Profit totaled $16,893,702.25." in result["outline"][0]["bullets"]
    assert "Volume spanned 200 to 4,492.5 units across 700 transactions." in result["outline"][0]["notes"]
    assert "$9,205,248.24 in discounts" in result["outline"][1]["notes"]
    # Ungrounded bullet with invented 999% is rejected; existing bullets remain intact.
    assert result["outline"][1]["bullets"] == []


@pytest.mark.parametrize("path", [SOUTHERN, WESTERN])
def test_user_property_workbooks_end_to_end_with_mocked_gemini(monkeypatch, path):
    if not _has_file(path):
        pytest.skip(f"Sample workbook not accessible: {path}")
    monkeypatch.setenv("GEMINI_API_KEY", "mock-key")
    real_post = httpx.Client.post

    def fake_gemini(self, url, *args, **kwargs):
        if "generativelanguage.googleapis.com" not in str(url):
            return real_post(self, url, *args, **kwargs)
        body = kwargs.get("json") or {}
        text = body["contents"][0]["parts"][0]["text"]
        # Echo slide 1 title/message with concise editorial polish preserving exact numbers.
        idx = text.rfind('{"audience":')
        payload = json.loads(text[idx:].split("\nNow turn")[0])
        s1 = payload["slides"][0]
        prefix = "2026 " if "2026" in s1["topic"] else ""
        rewritten = {
            "slides": [
                {
                    "slide": s1["slide"],
                    "title": f"{prefix}market overview for listings".capitalize(),
                    "message": s1["finding"].replace("ranged from", "spanned from"),
                }
            ]
        }
        return _gemini_response(
            [
                {"thought": True, "text": "planning headline"},
                {"text": json.dumps(rewritten)},
            ]
        )

    monkeypatch.setattr(httpx.Client, "post", fake_gemini)
    with TestClient(app) as client:
        resp = client.post(
            "/api/studio/create",
            headers={"X-Studio": "local"},
            files={"files": (path.name, path.read_bytes())},
            data={"engine": "gemini", "images": "local", "text": "Executive summary"},
        )
    assert resp.status_code == 200
    result = json.loads(resp.text.splitlines()[-1])["result"]
    assert result["recordCount"] == 50
    assert result["provider"] == "gemini"
    assert result["editedCount"] >= 1
    assert "market overview for listings" in result["outline"][0]["title"].lower()


def test_gemini_retries_transient_errors_and_falls_back_to_configured_model(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "mock-key")
    monkeypatch.setenv("GEMINI_MODEL", "gemini-4-helium")
    monkeypatch.setenv("GEMINI_FALLBACK_MODELS", "gemini-3.5-flash-lite")
    urls = []

    def fake_post(self, url, headers=None, json=None):
        urls.append(url.rsplit("/", 1)[-1])
        if len(urls) < 3:
            return _gemini_response([], status_code=503)
        return _gemini_response(
            [
                {
                    "text": '{"slides":[{"slide":1,"title":"Fallback headline","message":"Verified copy with 50 records."}]}'
                }
            ]
        )

    monkeypatch.setattr(httpx.Client, "post", fake_post)
    result = cloud.request("gemini", "Polish")
    assert result.slides[0].title == "Fallback headline"
    assert urls == [
        "gemini-4-helium:generateContent",
        "gemini-4-helium:generateContent",
        "gemini-3.5-flash-lite:generateContent",
    ]


def test_gemini_image_quota_uses_gemini_designed_vector_fallback(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "mock-key")
    monkeypatch.setattr(
        artwork.httpx.Client,
        "post",
        lambda self, url, headers=None, json=None: artwork.httpx.Response(
            429,
            request=artwork.httpx.Request("POST", url),
            json={"error": {"message": "quota"}},
        ),
    )
    scene = {
        "palette": ["#0b2a33", "#20c9b5", "#f4b860", "#f2efe8"],
        "background": {"top": "#0b2a33", "bottom": "#f2efe8"},
        "glow": {"x": 500, "y": 320, "r": 520, "color": "#f4b860", "strength": 55},
        "shapes": [
            {"kind": "circle", "cx": 500, "cy": 420, "r": 240, "fill": "#20c9b5", "opacity": 90},
            {"kind": "rect", "x": 120, "y": 610, "w": 760, "h": 200, "fill": "#f4b860", "opacity": 65, "rx": 24},
        ],
    }
    monkeypatch.setattr(cloud, "request", lambda *a, **kw: scene)
    picture = artwork.generate("gemini", "a calm library", vector_fallback=True)
    assert isinstance(picture, artwork.Artwork)
    assert picture.mode == "designed"
    assert "429" in picture.fallback
    assert str(picture).startswith("data:image/jpeg;base64,")


def test_gemini_designed_fallback_reports_notice_without_fatal_image_issue(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "mock-key")
    calls = []

    def designed(provider, subject):
        calls.append(subject)
        return artwork.Artwork("data:image/jpeg;base64,stub" + str(len(calls)), "designed", "HTTP 429")

    monkeypatch.setattr(artwork, "generate", designed)
    monkeypatch.setattr(artwork, "image_data", lambda b: b)
    from app.services.analysis import offline
    from app.services.ingest import ingest

    corpus = ingest("", [("Sales.csv", b"Region,Sales,Units\nNorth,20,2\nSouth,30,1\nWest,10,9")])
    result = balance(bound(list(offline(corpus, direction="", meeting=True))[-1]["result"], None, ""))
    # Provide bundled files without reading real JPEGs during this fallback check.
    artwork.illustrate(result, "gemini")
    assert len(calls) >= 2
    assert "imageIssue" not in result
    assert "Gemini-designed vector illustration" in result["artworkNotice"]
    assert "artwork" in result
