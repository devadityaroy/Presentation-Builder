import os, secrets
from datetime import datetime, timezone
from pathlib import Path
from dotenv import load_dotenv
from sqlalchemy import Column, Integer, String, JSON, ForeignKey, create_engine
from sqlalchemy.orm import declarative_base, Session

load_dotenv()
root = Path(os.getenv("DATA_DIR", ".")).resolve()
uploads = root / "uploads"
exports = root / "exports"
for d in (uploads, exports):
    d.mkdir(parents=True, exist_ok=True)
secret = os.getenv("JWT_SECRET") or secrets.token_urlsafe(48)
engine = create_engine(
    "sqlite:///" + str(root / "auto.db"), connect_args={"check_same_thread": False}
)
Base = declarative_base()


def now():
    return datetime.now(timezone.utc).isoformat()


def stamp():
    return Column(String, default=now)


def ref(table):
    return Column(Integer, ForeignKey(table + ".id"))


class Record:
    id = Column(Integer, primary_key=True)


class User(Record, Base):
    __tablename__ = "users"
    name = Column(String)
    email = Column(String, unique=True)
    password_hash = Column(String)
    role = Column(String, default="user")
    created_at = stamp()


class Project(Record, Base):
    __tablename__ = "projects"
    user_id = ref("users")
    title = Column(String)
    description = Column(String, default="")
    template_id = ref("templates")
    status = Column(String, default="draft")
    created_at = stamp()
    updated_at = stamp()
    settings = Column(JSON, default=dict)


class File(Record, Base):
    __tablename__ = "uploaded_files"
    project_id = ref("projects")
    kind = Column(String)
    original_name = Column(String)
    stored_path = Column(String)
    uploaded_at = stamp()


class Dataset(Record, Base):
    __tablename__ = "datasets"
    project_id = ref("projects")
    sheet_name = Column(String)
    columns_json = Column(JSON)
    rows_json = Column(JSON)
    original = Column(JSON)
    cleaning_report_json = Column(JSON)


class Slide(Record, Base):
    __tablename__ = "slides"
    project_id = ref("projects")
    position = Column(Integer)
    layout = Column(String)
    title = Column(String)
    content_json = Column(JSON)
    animation_json = Column(JSON)


class Template(Record, Base):
    __tablename__ = "templates"
    user_id = ref("users")
    name = Column(String)
    theme_json = Column(JSON)
    file_path = Column(String)


class Version(Record, Base):
    __tablename__ = "project_versions"
    project_id = ref("projects")
    snapshot_json = Column(JSON)
    created_at = stamp()


def db():
    with Session(engine, expire_on_commit=False) as session:
        yield session
