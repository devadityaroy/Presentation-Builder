"""Local desktop launcher shared by Windows and macOS. Requires Python 3.12."""

import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
import urllib.request
import webbrowser

ROOT = Path(__file__).resolve().parent
API = ROOT / "backend"
UI = ROOT / "frontend"
WIN = sys.platform == "win32"
PYTHON = API / ".venv" / ("Scripts/python.exe" if WIN else "bin/python")
children = []
http = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def reachable(url):
    try:
        with http.open(url, timeout=2) as response:
            return response.status == 200
    except OSError:
        return False


def launch(args, cwd, url):
    if reachable(url):
        return
    proc = subprocess.Popen(args, cwd=cwd)
    children.append(proc)
    for _ in range(120):
        if proc.poll() is not None:
            break
        if reachable(url):
            return
        time.sleep(0.5)
    raise RuntimeError(f"Could not start {args[0]} at {url}")


def install(path, stamp, args):
    key = hashlib.sha256(path.read_bytes()).hexdigest()
    if not stamp.exists() or stamp.read_text() != key:
        subprocess.run(args, cwd=path.parent, check=True)
        stamp.write_text(key)


def main():
    if sys.version_info[:2] != (3, 12):
        raise RuntimeError("Run with Python 3.12.")
    npm = shutil.which("npm.cmd" if WIN else "npm")
    ollama = (
        None if os.getenv("AUTODECK_SKIP_OLLAMA") == "1" else shutil.which("ollama")
    )
    if not npm:
        raise RuntimeError("Install Node.js, then restart this launcher.")
    if not PYTHON.exists():
        subprocess.run([sys.executable, "-m", "venv", str(API / ".venv")], check=True)
    install(
        API / "requirements.txt",
        API / ".venv" / ".dependencies",
        [str(PYTHON), "-m", "pip", "install", "-r", "requirements.txt"],
    )
    install(
        UI / "package-lock.json",
        UI / "node_modules" / ".dependencies",
        [npm, "ci", "--no-audit", "--no-fund"],
    )
    if not (API / ".env").exists():
        shutil.copyfile(API / ".env.example", API / ".env")
    os.environ["OLLAMA_NO_CLOUD"] = "1"
    os.environ["OLLAMA_MAX_LOADED_MODELS"] = "1"
    os.environ["OLLAMA_HOST"] = "127.0.0.1:11434"
    os.environ["OLLAMA_NUM_PARALLEL"] = "1"
    optional = None
    if ollama and not reachable("http://127.0.0.1:11434/api/tags"):
        try:
            optional = subprocess.Popen([ollama, "serve"], cwd=ROOT)
            children.append(optional)
        except (RuntimeError, OSError):
            print("Ollama unavailable. Source analysis remains available.")
    launch(
        [
            str(PYTHON),
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            "8000",
        ],
        API,
        "http://127.0.0.1:8000/api/health",
    )
    url = "http://127.0.0.1:5173/"
    launch(
        [
            shutil.which("node"),
            str(UI / "node_modules/vite/bin/vite.js"),
            "--host",
            "127.0.0.1",
            "--strictPort",
        ],
        UI,
        url,
    )
    print("AutoDeck is running at", url, "  Press Ctrl+C to stop.")
    webbrowser.open(url)
    while children:
        time.sleep(2)
        if optional in children and optional.poll() is not None:
            children.remove(optional)
            print("Ollama stopped. Source analysis remains available.")
        if any(p.poll() is not None for p in children):
            raise RuntimeError("A local service stopped. Check the messages above.")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
    finally:
        for p in reversed(children):
            if p.poll() is None:
                p.terminate()
