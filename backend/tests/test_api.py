import tempfile, os

os.environ["DATA_DIR"] = tempfile.mkdtemp()
from app.main import app
from fastapi.testclient import TestClient


def login(c, name):
    a = dict(email=name + "@a.co", name=name, password="password123")
    assert c.post("/api/auth/register", json=a).is_success
    c.headers["Authorization"] = (
        "Bearer " + c.post("/api/auth/login", json=a).json()["token"]
    )


def test_private():
    with TestClient(app) as c:
        login(c, "first")
        path = "/api/projects/" + str(
            c.post("/api/projects", json={"title": "Private"}).json()["id"]
        )
        assert c.get(path).is_success and c.post(path + "/duplicate").is_success
        login(c, "second")
        assert c.get(path).status_code == 404 and c.delete(path).status_code == 404
        assert c.get("/api/projects").json() == []


def test_refresh():
    with TestClient(app) as c:
        login(c, "refresh")
        p = "/api/projects/" + str(
            c.post("/api/projects", json={"title": "Report"}).json()["id"]
        )
        a = c.post(
            p + "/files", files={"file": ("first.csv", b"Team,Sales,Cost\nNorth,10,2")}
        ).json()
        a["slides"] = c.post(p + "/plan", json={}).json()
        a["slides"][1]["title"] = "Hand edited"
        assert c.post(p + "/save", json=a).is_success
        did = str(a["data"][0]["id"])
        m = c.post(
            p + "/match/" + did, files={"file": ("new.csv", b"Team,Revenue\nEast,20")}
        ).json()[0]
        assert m["mapping"] == [0, -1, -1]
        b = c.post(
            p + "/refresh/" + did, json={**m, "mapping": [0, 1, -1], "compare": True}
        ).json()
        assert (
            b["slides"][1]["title"] == "Hand edited"
            and b["slides"][1]["review"]
            and b["data"][0]["rows"] == [["East", "20", ""]]
        )
        vid = c.get(p + "/history").json()[-1]["id"]
        assert (
            c.post(p + "/restore/" + str(vid)).json()["data"][0]["rows"][0][1] == "10"
        )


def test_backup_import():
    with TestClient(app) as c:
        login(c, "backup")
        p = "/api/projects/" + str(
            c.post("/api/projects", json={"title": "Draft"}).json()["id"]
        )
        state = {
            "title": "Restored board review",
            "settings": {"engine": "analysis", "style": {"name": "Nordic"}},
            "slides": [
                {"type": "essay", "title": "One", "message": "First message", "bullets": []},
                {"type": "essay", "title": "Two", "message": "Second message", "bullets": ["A"]},
            ],
            "data": [
                {
                    "name": "Sales",
                    "cols": ["City", "Sales"],
                    "rows": [["Chennai", "20"], ["Pune", "45"]],
                    "original": {"file": 99},
                    "issues": [],
                }
            ],
        }
        got = c.post(p + "/import", json=state)
        assert got.is_success
        body = got.json()
        assert body["title"] == "Restored board review"
        assert body["count"] == 2 and body["data"][0]["rows"][1] == ["Pune", "45"]
        assert body["files"] == [] and body["data"][0]["cols"] == ["City", "Sales"]
        assert c.post(p + "/import", json={**state, "slides": [{"no": 1}]}).is_success
        assert c.post(p + "/import", json={**state, "data": [{"cols": ["A"], "rows": [["1", "2"]]}]}).status_code == 400
        assert c.post(p + "/import", json={**state, "slides": "none"}).status_code == 400
        login(c, "other")
        assert c.post(p + "/import", json=state).status_code == 404


def test_files():
    with TestClient(app) as c:
        login(c, "files")
        path = "/api/projects/" + str(
            c.post("/api/projects", json={"title": "Files"}).json()["id"]
        )
        for name in ("x.xlsm", "../x.csv", "x.pptx", "x.docm"):
            assert (
                c.post(path + "/files", files={"file": (name, b"bad")}).status_code
                == 400
            )
        assert c.post(
            path + "/files", files={"file": ("x.csv", b"A,B\na,1")}
        ).is_success
        login(c, "outsider")
        for url in ["/parse", "/history"]:
            assert c.get(path + url).status_code == 404


def test_private_urls():
    from app.services.writing import article
    import pytest

    for url in [
        "http://example.org",
        "https://127.0.0.1",
        "https://[::1]/",
        "https://169.254.169.254",
        "https://192.168.1.10",
    ]:
        with pytest.raises(ValueError):
            article(url)
