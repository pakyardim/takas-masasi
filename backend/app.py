"""Local sync receiver.

The browser extension posts what it reads from Yahoo to this app, which merges it into
data/league.json (and downloads team pictures into data/logos). The web UI is a static
site that loads that file and calculates everything in the browser; this app also serves
it locally so you can look at fresh data before publishing.

Run:  uvicorn backend.app:app --reload
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import history, imported

ROOT = Path(__file__).resolve().parent.parent
app = FastAPI(title="Takas Masası senkron")


# ---------------------------------------------------------------- browser extension import
# The extension posts from a chrome-extension:// page that has host permission for
# 127.0.0.1, so no CORS headers are needed.

@app.get("/api/import/status")
def import_status(league_id: str | None = None):
    return imported.status(league_id)


class ImportReq(BaseModel):
    kind: str
    data: dict


@app.post("/api/import")
def do_import(req: ImportReq):
    try:
        imported.merge_import(req.kind, req.data)
    except (KeyError, ValueError) as e:
        raise HTTPException(400, f"Geçersiz veri: {e}")
    return {"ok": True}


# ---------------------------------------------------------------- old seasons (read once)

@app.get("/api/history/status")
def history_status(league_id: str):
    try:
        return history.status(league_id)
    except ValueError as e:
        raise HTTPException(400, f"Geçersiz istek: {e}")


class HistoryImportReq(BaseModel):
    league_id: str
    kind: str
    data: dict


@app.post("/api/history/import")
def history_import(req: HistoryImportReq):
    try:
        history.merge(req.league_id, req.kind, req.data)
    except (KeyError, ValueError) as e:
        raise HTTPException(400, f"Geçersiz veri: {e}")
    return {"ok": True}


class DebugPage(BaseModel):
    name: str
    html: str


@app.post("/api/history/debug")
def history_debug(req: DebugPage):
    try:
        path = history.save_debug(req.name, req.html)
    except ValueError as e:
        raise HTTPException(400, f"Geçersiz istek: {e}")
    return {"ok": True, "file": str(path.relative_to(imported.DATA_FILE.parent.parent))}


# ---------------------------------------------------------------- league data, as the static site reads it

@app.get("/data/league.json")
def league_file():
    if not imported.DATA_FILE.exists():
        raise HTTPException(404, "Henüz veri yok.")
    return FileResponse(imported.DATA_FILE, media_type="application/json", headers={"Cache-Control": "no-cache"})


@app.get("/data/history/{name}")
def history_file(name: str):
    # only the index and season files (no path tricks)
    if not re.fullmatch(r"(index|managers|\d+)\.json", name):
        raise HTTPException(404, "Dosya yok.")
    path = history.history_dir() / name
    if not path.is_file():
        raise HTTPException(404, "Geçmiş sezon yok.")
    return FileResponse(path, media_type="application/json", headers={"Cache-Control": "no-cache"})


@app.get("/data/logos/{name}")
def logo_file(name: str):
    path = imported.LOGO_DIR / name
    # only plain file names of downloaded pictures (no path tricks)
    if Path(name).name != name or not path.is_file():
        raise HTTPException(404, "Logo yok.")
    return FileResponse(path, headers={"Cache-Control": "public, max-age=604800"})


@app.get("/data/players/{name}")
def photo_file(name: str):
    # the players' pictures and their list; plain file names only (no path tricks)
    path = imported.PHOTO_DIR / name
    if Path(name).name != name or not path.is_file():
        raise HTTPException(404, "Resim yok.")
    cache = "no-cache" if name == "index.json" else "public, max-age=604800"
    return FileResponse(path, headers={"Cache-Control": cache})


MUSIC_TYPES = (".mp3", ".m4a", ".aac", ".ogg", ".wav")


@app.get("/data/music/{name}")
def music_file(name: str):
    # background music of "Paketlenmiş" (data/music, put there by hand); index.json lists the files
    folder = imported.DATA_FILE.parent / "music"
    if name == "index.json":
        files = sorted(f.name for f in folder.iterdir() if f.suffix.lower() in MUSIC_TYPES) if folder.is_dir() else []
        return JSONResponse(files, headers={"Cache-Control": "no-cache"})
    path = folder / name
    if name == "credits.txt" and path.is_file():          # who made the music, shown on the page
        return FileResponse(path, media_type="text/plain; charset=utf-8", headers={"Cache-Control": "no-cache"})
    if Path(name).name != name or path.suffix.lower() not in MUSIC_TYPES or not path.is_file():
        raise HTTPException(404, "Müzik yok.")
    return FileResponse(path, headers={"Cache-Control": "no-cache"})


# ---------------------------------------------------------------- web UI (Vite build in web/dist)
DIST = ROOT / "web" / "dist"
NOT_BUILT = """<!doctype html><meta charset="utf-8"><title>Takas Masası</title>
<body style="font:16px/1.5 system-ui;max-width:560px;margin:60px auto;padding:0 20px">
<h2>Arayüz henüz derlenmemiş</h2>
<p>Bir kez şu komutları çalıştır, sonra bu sayfayı yenile:</p>
<pre style="background:#f5f8fa;padding:12px;border-radius:8px">cd web
npm install
npm run build</pre></body>"""

if (DIST / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")


@app.get("/favicon.svg", include_in_schema=False)
@app.get("/favicon.ico", include_in_schema=False)
def favicon():
    return FileResponse(ROOT / "web" / "public" / "favicon.svg", media_type="image/svg+xml")


# the files "Add to Home Screen" asks for (web/public; the built site has them at its root)
HOME_SCREEN = {"manifest.webmanifest": "application/manifest+json", "apple-touch-icon.png": "image/png", "icon-192.png": "image/png", "icon-512.png": "image/png"}


@app.get("/manifest.webmanifest", include_in_schema=False)
@app.get("/apple-touch-icon.png", include_in_schema=False)
@app.get("/icon-192.png", include_in_schema=False)
@app.get("/icon-512.png", include_in_schema=False)
def home_screen_file(request: Request):
    name = request.url.path.lstrip("/")
    return FileResponse(ROOT / "web" / "public" / name, media_type=HOME_SCREEN[name])


# the site's pages live at /trade, /draft ... (web/src/pages.json; "wrapped" is a flagged page)
PAGES = {p["id"] for p in json.loads((ROOT / "web" / "src" / "pages.json").read_text(encoding="utf-8"))} | {"wrapped"}


@app.get("/")
@app.get("/{page}", include_in_schema=False)
def index(page: str | None = None):
    if page is not None and page.removesuffix(".html") not in PAGES:
        raise HTTPException(404)
    if not (DIST / "index.html").exists():
        return HTMLResponse(NOT_BUILT, status_code=503)
    # never cache the entry page: it points at the current hashed asset files
    return FileResponse(DIST / "index.html", headers={"Cache-Control": "no-cache"})
