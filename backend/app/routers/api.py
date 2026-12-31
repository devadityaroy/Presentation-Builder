import re, time, bcrypt, jwt, copy
from collections import defaultdict
from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile
from fastapi.security import HTTPBearer
from sqlalchemy.exc import IntegrityError
from ..models import *

r = APIRouter(prefix="/api")
D = Depends(db)
hits = defaultdict(list)


def check(ok, msg, status=400):
    if not ok:
        raise HTTPException(status, msg)


def limit(key, count, seconds):
    t = time.time()
    hits[key] = [s for s in hits[key] if t - s < seconds]
    check(len(hits[key]) < count, "Request limit reached. Try again later.", 429)
    hits[key].append(t)


def current(token=Depends(HTTPBearer(auto_error=False)), s: Session = D):
    try:
        u = s.get(
            User,
            int(jwt.decode(token.credentials, secret, algorithms=["HS256"])["sub"]),
        )
    except Exception:
        u = None
    check(u, "Please sign in again.", 401)
    return u


U = Depends(current)


def owned(pid: int, u=U, s: Session = D):
    p = s.query(Project).filter_by(id=pid, user_id=u.id).first()
    check(p, "Project not found.", 404)
    return p


P = Depends(owned)


@r.post("/auth/{mode}")
def auth(mode: str, a: dict, req: Request, s: Session = D):
    limit(req.client.host, 15, 60)
    check(mode in ("register", "login"), "Unknown action.")
    email = str(a.get("email", "") or "").lower().strip()
    raw_password = a.get("password", "")
    check(isinstance(raw_password, str), "Enter a valid email and an 8–72 byte password.")
    password = raw_password.encode()
    check(
        re.fullmatch(r"[^@ ]+@[^@ ]+\.[^@ ]+", email) and 8 <= len(password) <= 72,
        "Enter a valid email and an 8–72 byte password.",
    )
    u = s.query(User).filter_by(email=email).first()
    if mode == "register":
        name = str(a.get("name", "") or "").strip()
        check(not u and name, "Enter a name and an unused email.")
        u = User(
            name=name[:120],
            email=email,
            password_hash=bcrypt.hashpw(password, bcrypt.gensalt()).decode(),
        )
        s.add(u)
        try:
            s.commit()
        except IntegrityError:
            s.rollback()
            raise HTTPException(409, "Email already registered.")
    else:
        check(
            u and bcrypt.checkpw(password, u.password_hash.encode()),
            "Incorrect email or password.",
            401,
        )
    return {
        "token": jwt.encode(
            {"sub": str(u.id), "exp": int(time.time()) + 28800},
            secret,
            algorithm="HS256",
        )
    }


@r.get("/me")
def me(u=U):
    return dict(name=u.name, email=u.email, role=u.role)


def rows(s, model, p):
    return s.query(model).filter_by(project_id=p.id)


def card(p, s):
    return dict(
        id=p.id,
        title=p.title,
        status=p.status,
        updated=p.updated_at,
        count=rows(s, Slide, p).count(),
        style=(p.settings or {}).get("style"),
    )


@r.get("/projects")
def projects(u=U, s: Session = D):
    return [
        card(p, s)
        for p in s.query(Project)
        .filter_by(user_id=u.id)
        .order_by(Project.updated_at.desc())
    ]


def update(p, a, s):
    if "title" in a:
        check(a["title"].strip(), "A title is required.")
        p.title = a["title"].strip()
    if "status" in a:
        check(a["status"] in ("draft", "ready", "exported"), "Invalid status.")
        p.status = a["status"]
    p.updated_at = now()
    s.commit()
    return card(p, s)


@r.post("/projects")
def create(a: dict, u=U, s: Session = D):
    p = Project(user_id=u.id, description=a.get("description", ""))
    s.add(p)
    return update(p, {"title": a.get("title", "")}, s)


path = "/projects/{pid}"


@r.put(path)
def rename(a: dict, p=P, s: Session = D):
    return update(p, a, s)


def state(p, s):
    return {
        **card(p, s),
        "settings": p.settings,
        "slides": [v.content_json for v in rows(s, Slide, p).order_by(Slide.position)],
        "data": [
            dict(
                id=d.id,
                name=d.sheet_name,
                meta=meta(d.columns_json, d.rows_json),
                cols=d.columns_json,
                rows=d.rows_json,
                issues=d.cleaning_report_json,
            )
            for d in rows(s, Dataset, p).order_by(Dataset.id)
        ],
        "files": [
            dict(
                id=f.id,
                name=f.original_name,
                kind=f.kind,
                size=Path(f.stored_path).stat().st_size if Path(f.stored_path).exists() else 0,
            )
            for f in rows(s, File, p)
        ],
        "theme": (s.get(Template, p.template_id).theme_json if p.template_id and s.get(Template, p.template_id) else {}),
    }


@r.get(path)
def get(p=P, s: Session = D):
    return state(p, s)


@r.post(path + "/duplicate")
def duplicate(p=P, s: Session = D):
    q = Project(
        user_id=p.user_id,
        title=p.title + " copy",
        settings=p.settings,
        template_id=p.template_id,
        description=p.description,
    )
    s.add(q)
    s.flush()
    file_map = {}
    for model in (File, Dataset, Slide):
        for item in rows(s, model, p):
            clone = model(
                project_id=q.id,
                **{
                    c.name: getattr(item, c.name)
                    for c in model.__table__.columns
                    if c.name not in ("id", "project_id")
                },
            )
            if model == Dataset:
                clone.original = {
                    **item.original,
                    "file": file_map.get(item.original.get("file")),
                }
            s.add(clone)
            s.flush()
            if model == File:
                file_map[item.id] = clone.id
    s.commit()
    return card(q, s)


@r.delete(path)
def delete(p=P, s: Session = D):
    paths = [f.stored_path for f in rows(s, File, p)]
    for model in (File, Dataset, Slide, Version):
        rows(s, model, p).delete()
    s.delete(p)
    s.commit()
    for name in paths:
        if not s.query(File).filter_by(stored_path=name).first():
            s.query(Template).filter_by(file_path=name).delete()
            Path(name).unlink(missing_ok=True)
    s.commit()
    return {"deleted": True}


from ..services.data import parse, meta
from ..services.data import audit


def analyze(d):
    d.cleaning_report_json = audit(d.sheet_name, d.columns_json, d.rows_json)


def upload(file):
    name = file.filename or ""
    check(name and not re.search(r"[\\/:\x00]|\.\.", name), "Invalid file name.")
    b = file.file.read(20971521)
    check(0 < len(b) <= 20971520, "Choose a nonempty file up to 20 MB.")
    try:
        return name, b, *parse(name, b)
    except Exception as exc:
        raise HTTPException(
            400, "Cannot read file. Check its type, size and contents."
        ) from exc


@r.post(path + "/files")
def add(file: UploadFile, p=P, s: Session = D):
    name, b, kind, tables = upload(file)
    dest = uploads / (secrets.token_hex(16) + Path(name).suffix.lower())
    if kind == "template":
        from ..services.deck import theme
        try:
            theme_json = theme(b)
        except Exception:
            raise HTTPException(400, "Could not read that PowerPoint template.")
        t = Template(
            user_id=p.user_id, name=name, theme_json=theme_json, file_path=str(dest)
        )
        s.add(t)
        s.flush()
        p.template_id = t.id
    f = File(project_id=p.id, original_name=name, kind=kind, stored_path=str(dest))
    s.add(f)
    s.flush()
    for title, cols, data in tables:
        d = Dataset(
            project_id=p.id,
            sheet_name=title,
            columns_json=cols,
            rows_json=data,
            original=dict(file=f.id, cols=cols, rows=data),
        )
        analyze(d)
        s.add(d)
    dest.write_bytes(b)
    update(p, {}, s)
    return state(p, s)


@r.get(path + "/parse")
def preview(p=P, s: Session = D):
    return [
        dict(
            name=d.sheet_name,
            columns=meta(d.columns_json, d.rows_json),
            preview=d.rows_json[:50],
        )
        for d in rows(s, Dataset, p)
    ]


@r.delete(path + "/files/{fid}")
def remove(fid: int, p=P, s: Session = D):
    f = rows(s, File, p).filter_by(id=fid).first()
    check(f, "File not found", 404)
    for d in rows(s, Dataset, p):
        if d.original.get("file") == fid:
            s.delete(d)
    if p.template_id:
        t = s.get(Template, p.template_id)
        if t and t.file_path == f.stored_path:
            Path(t.file_path).unlink(missing_ok=True)
            p.template_id = None
            s.delete(t)
    Path(f.stored_path).unlink(missing_ok=True)
    s.delete(f)
    update(p, {}, s)
    return state(p, s)


@r.post(path + "/health/{did}/{action}")
def health(did: int, action: str, ids: list[int], p=P, s: Session = D):
    check(action in ("scan", "fix", "undo"), "Unknown action.")
    d = rows(s, Dataset, p).filter_by(id=did).first()
    check(d, "Unknown sheet")
    ids = [int(x) for x in (ids or []) if isinstance(x, (int, str)) and str(x).lstrip("-").isdigit()]
    if action == "undo":
        d.rows_json = d.original["rows"]
        d.columns_json = d.original["cols"]
    if action == "fix":
        data = copy.deepcopy(d.rows_json)
        cols = d.columns_json[:]
        rr = set()
        cc = set()
        for issue in d.cleaning_report_json or []:
            if not isinstance(issue, dict) or issue.get("id") not in ids:
                continue
            i = issue.get("row")
            j = issue.get("column")
            if not isinstance(i, int) or not isinstance(j, int):
                continue
            if "value" in issue and 0 <= i < len(data) and 0 <= j < len(data[i]):
                data[i][j] = issue["value"]
            if issue.get("drop"):
                if i < 0 and 0 <= j < len(cols):
                    cc.add(j)
                elif 0 <= i < len(data):
                    rr.add(i)
        check(len(cc) < len(cols), "Keep one column.")
        d.rows_json = [
            [v for j, v in enumerate(row) if j not in cc]
            for i, row in enumerate(data)
            if i not in rr
        ]
        d.columns_json = [v for j, v in enumerate(cols) if j not in cc]
    analyze(d)
    update(p, {}, s)
    return state(p, s)


from ..services.plan import suggest, slide, facts


def generate(d, i, a, u):
    ai = a.get("ai", False)
    try:
        return suggest(d, i, ai, a.get("tone", "simple"))
    except ValueError as e:
        raise HTTPException(422, str(e))


@r.post(path + "/plan")
def plan(a: dict, p=P, s: Session = D):
    data = state(p, s)["data"]
    check(data, "Upload data first.")
    out = [slide("title", p.title)]
    for i, d in enumerate(data):
        out.extend(generate(d, i, a, p.user_id))
    return out


@r.post(path + "/regenerate")
def regen(a: dict, p=P, s: Session = D):
    i = a["d"]
    options = generate(state(p, s)["data"][i], i, a, p.user_id)
    return next(
        (v for v in options if v["y"] == a["y"] and v["type"] == a["type"]), options[0]
    )


def write(p, s, a):
    ds = rows(s, Dataset, p).order_by(Dataset.id).all()
    check(len(ds) == len(a["data"]), "Reload this project before saving.")
    for d, v in zip(ds, a["data"]):
        check(
            v["cols"]
            and len(set(v["cols"])) == len(v["cols"])
            and all(len(row) == len(v["cols"]) for row in v["rows"]),
            "Check column names and row lengths.",
        )
        if d.rows_json != v["rows"] or d.columns_json != v["cols"]:
            d.rows_json = v["rows"]
            d.columns_json = v["cols"]
            analyze(d)
    rows(s, Slide, p).delete()
    for i, v in enumerate(a["slides"]):
        s.add(
            Slide(
                project_id=p.id,
                position=i,
                layout=v["type"],
                title=v["title"],
                content_json=v,
                animation_json=v.get("animation", {}),
            )
        )
    p.settings = a["settings"]
    p.status = (
        "ready"
        if a["slides"]
        and ("corpus" not in p.settings or p.settings.get("quality", {}).get("passed"))
        else "draft"
    )
    p.updated_at = now()
    s.flush()


@r.post(path + "/save")
def save(a: dict, p=P, s: Session = D):
    write(p, s, a)
    snapshot(p, s)
    s.commit()
    return card(p, s)


@r.post(path + "/import")
def import_state(a: dict, p=P, s: Session = D):
    """Restore a portable backup into this project without touching files."""
    slides = a.get("slides")
    check(
        isinstance(slides, list) and len(slides) <= 2000,
        "Backup contains invalid slides.",
    )
    settings = a.get("settings")
    check(isinstance(settings, dict), "Backup has no settings.")
    title = str(a.get("title") or p.title or "Restored deck").strip()[:140]
    check(title, "A title is required.")
    data = a.get("data") or []
    check(isinstance(data, list) and len(data) <= 100, "Backup has too many sheets.")
    sheets = []
    for i, d in enumerate(data):
        check(isinstance(d, dict), "Backup contains an invalid sheet.")
        cols = d.get("cols")
        values = d.get("rows")
        check(
            isinstance(cols, list)
            and 0 < len(cols) <= 200
            and all(isinstance(c, str) for c in cols)
            and len(set(cols)) == len(cols),
            "Backup contains invalid sheet columns.",
        )
        check(
            isinstance(values, list)
            and len(values) <= 250000
            and all(isinstance(row, list) and len(row) == len(cols) for row in values),
            "Backup contains invalid sheet rows.",
        )
        original = d.get("original") if isinstance(d.get("original"), dict) else {}
        issues = d.get("issues") if isinstance(d.get("issues"), list) else []
        sheets.append((str(d.get("name") or f"Sheet {i + 1}")[:100], cols, values, original, issues))
    for v in slides:
        check(isinstance(v, dict), "Backup contains an invalid slide.")
    rows(s, Slide, p).delete()
    rows(s, Dataset, p).delete()
    s.flush()
    for name, cols, values, original, issues in sheets:
        s.add(
            Dataset(
                project_id=p.id,
                sheet_name=name,
                columns_json=cols,
                rows_json=values,
                original={**original, "file": None, "cols": cols, "rows": values},
                cleaning_report_json=issues,
            )
        )
    p.title = title
    p.settings = settings
    if isinstance(a.get("theme"), dict):
        p.theme_json = a.get("theme")
    p.template_id = None
    p.status = (
        "ready"
        if slides
        and ("corpus" not in settings or settings.get("quality", {}).get("passed"))
        else "draft"
    )
    p.updated_at = now()
    s.flush()
    for i, v in enumerate(slides):
        s.add(
            Slide(
                project_id=p.id,
                position=i,
                layout=str(v.get("type", "text"))[:40],
                title=str(v.get("title", ""))[:500],
                content_json=v,
                animation_json=v.get("animation", {}) if isinstance(v.get("animation"), dict) else {},
            )
        )
    s.commit()
    return state(p, s)


from fastapi.responses import Response
from ..services.deck import build, convert
import json


@r.post(path + "/export/{fmt}")
def export(fmt: str, p=P, s: Session = D):
    check(fmt in ("pptx", "pdf", "zip"), "Unknown format.")
    a = state(p, s)
    check(a["slides"], "Add slides first.")
    try:
        b, report = build(
            a,
            (
                Path(s.get(Template, p.template_id).file_path).read_bytes()
                if p.template_id
                else None
            ),
        )
        result = convert(b, fmt)
    except Exception as exc:
        raise HTTPException(
            422,
            "Export failed. Check slide data, layout and LibreOffice installation. "
            + str(exc)[:100],
        )
    snapshot(p, s)
    update(p, {"status": "exported"}, s)
    return Response(
        result,
        media_type="application/octet-stream",
        headers={"X-Report": json.dumps(report)},
    )


def snapshot(p, s):
    a = state(p, s)
    a["template_id"] = p.template_id
    for d in a["data"]:
        d["original"] = s.get(Dataset, d["id"]).original
    s.add(Version(project_id=p.id, snapshot_json=a))


@r.get(path + "/history")
def history(p=P, s: Session = D):
    return [
        dict(id=v.id, date=v.created_at)
        for v in rows(s, Version, p).order_by(Version.id.desc())
    ]


@r.post(path + "/restore/{vid}")
def restore(vid: int, p=P, s: Session = D):
    v = rows(s, Version, p).filter_by(id=vid).first()
    check(v, "Unknown version.")
    a = v.snapshot_json
    snapshot(p, s)
    rows(s, Dataset, p).delete()
    for d in a["data"]:
        s.add(
            Dataset(
                project_id=p.id,
                sheet_name=d["name"],
                columns_json=d["cols"],
                rows_json=d["rows"],
                original=d["original"],
                cleaning_report_json=d["issues"],
            )
        )
    s.flush()
    p.template_id = a.get("template_id") if isinstance(a.get("template_id"), int) else None
    if p.template_id and not s.get(Template, p.template_id):
        p.template_id = None
    write(p, s, a)
    s.commit()
    return state(p, s)


def mapping(old, new):
    return [
        next(
            (
                i
                for i, b in enumerate(new)
                if b["name"].strip().casefold() == a["name"].strip().casefold()
                and a["type"] == b["type"]
            ),
            -1,
        )
        for a in old
    ]


@r.post(path + "/match/{did}")
def match(did: int, file: UploadFile, p=P, s: Session = D):
    name, b, kind, tables = upload(file)
    check(kind == "excel" and tables, "Upload a spreadsheet.")
    d = rows(s, Dataset, p).filter_by(id=did).first()
    check(d, "Unknown dataset")
    return [
        dict(
            name=n,
            cols=c,
            rows=data,
            mapping=mapping(meta(d.columns_json, d.rows_json), meta(c, data)),
        )
        for n, c, data in tables
    ]


@r.post(path + "/refresh/{did}")
def refresh(did: int, a: dict, p=P, s: Session = D):
    before = state(p, s)
    i = next((j for j, d in enumerate(before["data"]) if d["id"] == did), -1)
    check(i >= 0, "Unknown sheet.")
    d = before["data"][i]
    old = facts(d)
    mapping = a.get("mapping")
    cols = a.get("cols")
    rows_in = a.get("rows")
    check(isinstance(mapping, list) and isinstance(cols, list) and isinstance(rows_in, list), "Check mapping.")
    check(
        len(mapping) == len(d["cols"])
        and all(isinstance(j, int) and -1 <= j < len(cols) for j in mapping),
        "Check mapping.",
    )
    check(all(isinstance(r, list) and len(r) == len(cols) for r in rows_in), "Check mapping.")
    snapshot(p, s)
    d["rows"] = [[r[j] if j >= 0 else "" for j in mapping] for r in rows_in]
    new = facts(d)
    ai = any(v.get("ai") for v in before["slides"] if v["d"] == i)
    options = generate(d, i, dict(ai=ai), p.user_id)
    for v in before["slides"]:
        if not isinstance(v, dict) or v.get("d") != i or not v.get("auto") or v.get("message") != v.get("auto"):
            continue
        item = next(
            (b for b in options if b["y"] == v["y"] and b["type"] == v["type"]), None
        )
        msg = item["message"] if item else ""
        v["review"] = msg != v["message"]
        v["message"] = v["auto"] = msg
    if a.get("compare"):
        lines = []
        for k in old.keys() & new.keys():
            stat = "mean" if "%" in k else "total"
            x, y = old[k][stat], new[k][stat]
            delta = f"{(y-x)/abs(x):+.1%}" if x else "no baseline"
            lines.append(f"{k}: {x:g} → {y:g} ({delta})")
        before["slides"].append(
            slide("comparison", "Change since last report", i, bullets=lines)
        )
    write(p, s, before)
    obj = s.get(Dataset, did)
    obj.original = dict(file=None, cols=d["cols"], rows=d["rows"])
    snapshot(p, s)
    s.commit()
    return state(p, s)


from ..services.writing import article, write_ideas


@r.post("/article")
def read_article(a: dict, u=U):
    limit(("article", u.id), 12, 60)
    try:
        return {"text": article(a["url"])}
    except Exception:
        raise HTTPException(
            422,
            "Cannot read this page. Use the final public HTTPS article URL or paste the text.",
        )


@r.post(path + "/write")
def compose(a: dict, p=P):
    try:
        return write_ideas(
            a["text"], a.get("instruction", ""), min(12, max(1, int(a.get("count", 5))))
        )
    except Exception:
        raise HTTPException(
            422,
            "The writing provider did not return a valid draft. Your previous content is unchanged.",
        )
