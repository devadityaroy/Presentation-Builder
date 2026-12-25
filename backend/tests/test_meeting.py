"""Check the Gemini + bundled artwork path without network access."""

import json

from fastapi.testclient import TestClient

from app.main import app
from app.services import artwork, cloud
from app.services.inference import LocalError


def create(name, source, images="local"):
    with TestClient(app, headers={"X-Studio": "local"}) as client:
        response = client.post(
            "/api/studio/create",
            files={"files": (name, source.encode())},
            data={"engine": "gemini", "images": images},
        )
    response.raise_for_status()
    return json.loads(response.text.splitlines()[-1])["result"]


def test_bundled_meeting_uses_gemini_copy_and_pairs_measures_by_label(monkeypatch):
    def polish(provider, prompt, schema):
        assert provider == "gemini"
        assert "leadership meeting" in prompt
        return {"slides": [dict(
            slide=1, title="Regional sales performance", message="Sales and units by region"
        )]}

    def no_cloud_art(*args):
        raise AssertionError("Bundled artwork must stay local")

    monkeypatch.setattr(cloud, "request", polish)
    monkeypatch.setattr(artwork, "generate", no_cloud_art)
    result = create("Sales.csv", "Region,Sales,Units\nNorth,20,2\nSouth,30,1\nWest,10,9")
    slides = result["outline"]
    assert result["editedCount"] == 1
    assert slides[0]["title"] == "Regional sales performance"
    key = "illustration-leadership"
    assert result["corpus"]["assets"][key].startswith("data:image/jpeg;base64,")
    for slide in (slides[0], slides[-1]):
        assert slide["asset"] == slide["baseline"]["asset"] == key
    table = next(s for s in slides if s["type"] == "table")
    assert table["companion"]["name"] == "Units"
    for row, point in zip(table["matrix"][1:], table["companion"]["points"], strict=True):
        assert (row[0], row[-1]) == (point["label"], point["display"])
        assert point["value"] == {"North": 2, "South": 1, "West": 9}[row[0]]
        assert "refs" not in point


def test_meeting_offline_keeps_markdown_headings_and_action_order(monkeypatch):
    def unavailable(*args):
        raise LocalError("Could not reach Gemini")

    monkeypatch.setattr(cloud, "request", unavailable)
    actions = ["Name owners", "Invite partners", "Plan training", "Run trials", "Review results"]
    result = create(
        "notes.md",
        "# Partner review\nProgress and next steps\n## Rollout\n"
        + "\n".join(actions)
        + "\n## Decision\nApprove the next workshop.",
        images="off",
    )
    assert result["providerIssue"] == "Could not reach Gemini"
    assert result["editedCount"] == 0
    slides = result["outline"]
    assert [s["title"] for s in slides] == [
        "Partner review", "Rollout", "Rollout (2)", "Decision",
    ]
    assert [s["type"] for s in slides] == ["opening", "essay", "essay", "closing"]
    assert [len(s["bullets"]) for s in slides[1:3]] == [2, 1]
    assert [t for s in slides[1:3] for t in [s["message"], *s["bullets"]]] == actions
    assert all(s["refs"] and not s.get("asset") for s in slides)
