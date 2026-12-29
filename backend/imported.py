"""Storage for the data the browser extension reads from Yahoo pages.

The web app loads this file directly and does all calculations in the browser;
this module only merges incoming syncs into it.

Storage: data/league.json (finished seasons: data/history/<league id>.json, same shape; see history.py)
{
  "base":  {league_id, name, scoring_type, categories, teams, my_team, current_week, season,
            playoff_weeks, rosters, players, averages{season,last30,last14,last7}, synced_at},
  "weeks": {"4": {"pairs": [[a,b],...], "dates": [...], "official": {team: totals}}},
  "days":  {"2026-11-10": {team_id: [{player, slot, line}]}},
  "players": {id: {id, name, nba_team, positions, status}},
  "gamelogs": {id: {at, days: {date: line or null}}}      (players dropped mid-week; see gamelogs.py)
}
"""
from __future__ import annotations

import hashlib
import json
import os
import re
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse

import requests

ROOT = Path(__file__).resolve().parent.parent
DATA_FILE = Path(os.environ.get("TAKAS_DATA_FILE") or ROOT / "data" / "league.json")

LOGO_DIR = DATA_FILE.parent / "logos"
LOGO_HOSTS = ("s.yimg.com", "yahoofantasysports-res.cloudinary.com")     # Yahoo's image CDNs only
LOGO_TYPES = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif"}


def _download_logo(url: str) -> tuple[bytes, str] | None:
    """Fetch a team picture from Yahoo's CDN. Returns (bytes, extension) or None."""
    u = urlparse(url)
    if u.scheme != "https" or u.hostname not in LOGO_HOSTS:
        return None
    # uploaded pictures are served at 90px by default; a 192px rendition exists
    candidates = [url.replace("/t_s90sq/", "/t_s192sq/"), url] if "/t_s90sq/" in url else [url]
    for c in candidates:
        try:
            r = requests.get(c, timeout=10, allow_redirects=False)
        except requests.RequestException:
            continue
        ext = LOGO_TYPES.get(r.headers.get("content-type", "").split(";")[0].strip())
        if r.status_code == 200 and ext and 0 < len(r.content) <= 2_000_000:
            return r.content, ext
    return None


def _sync_logos(store: dict, league_id: str, teams: list[dict]):
    """Download team pictures whose URL is new; keep the files next to the data."""
    logos = store.setdefault("logos", {})
    for t in teams:
        url, tid = t.get("logo"), str(t.get("id", ""))
        if not url or not tid.isdigit():
            continue
        cur = logos.get(tid)
        if cur and cur["url"] == url and (LOGO_DIR / cur["file"]).exists():
            continue
        got = _download_logo(url)
        if not got:
            continue
        data, ext = got
        LOGO_DIR.mkdir(parents=True, exist_ok=True)
        name = f"{league_id}_{tid}.{ext}"
        (LOGO_DIR / name).write_bytes(data)
        logos[tid] = {"url": url, "file": name, "v": hashlib.sha1(data).hexdigest()[:8]}


PHOTO_DIR = DATA_FILE.parent / "players"
PHOTO_HEIGHT = 200        # px; the site shows them at most ~120px tall (2x screens)
PHOTO_BATCH = 150         # new pictures per sync, so one sync does not take minutes


def photo_source(url: str | None) -> str | None:
    """The picture to download for a player: Yahoo's resizer URLs ("...--/https://..." or
    "...--~C/<options>/https://...") carry the original at the end (a bigger cutout); only Yahoo's
    CDNs, and no "no photo" silhouettes."""
    if not url:
        return None
    cut = url.rfind("/https://")
    src = url[cut + 1:] if cut > 0 else url
    u = urlparse(src)
    if u.scheme != "https" or u.hostname not in LOGO_HOSTS or re.search(r"silhouette|/default", src, re.I):
        return None
    return src


def _shrink(data: bytes, ext: str) -> tuple[bytes, str]:
    """Down to PHOTO_HEIGHT as WebP (transparency kept) when Pillow is there; else as it came."""
    try:
        from io import BytesIO

        from PIL import Image
    except ImportError:
        return data, ext
    try:
        im = Image.open(BytesIO(data))
        im = im.convert("RGBA")
        im.thumbnail((PHOTO_HEIGHT * 2, PHOTO_HEIGHT))
        out = BytesIO()
        im.save(out, "WEBP", quality=80, method=6)
        return out.getvalue(), "webp"
    except Exception:
        return data, ext


def _download_photo(url: str) -> tuple[bytes, str] | None:
    try:
        r = requests.get(url, timeout=10, allow_redirects=False)
    except requests.RequestException:
        return None
    ext = LOGO_TYPES.get(r.headers.get("content-type", "").split(";")[0].strip())
    if r.status_code != 200 or not ext or not 0 < len(r.content) <= 3_000_000:
        return None
    return _shrink(r.content, ext)


def sync_photos(store: dict, limit: int = PHOTO_BATCH):
    """Download the players' pictures that are new (store["photos"]: id -> {url, file, v}) into
    data/players, shared by every season, and list them in data/players/index.json (id -> file?v)
    for the site. A picture that failed is not tried again until its URL changes."""
    photos = store.get("photos") or {}
    todo = [pid for pid, x in photos.items()
            if x.get("url") and x.get("bad") != x["url"] and not (x.get("file") and (PHOTO_DIR / x["file"]).exists())][:limit]
    if not todo:
        return
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=8) as pool:
        got = dict(zip(todo, pool.map(lambda pid: _download_photo(photos[pid]["url"]), todo)))
    PHOTO_DIR.mkdir(parents=True, exist_ok=True)
    idx_path = PHOTO_DIR / "index.json"
    try:
        idx = json.loads(idx_path.read_text())
    except (OSError, ValueError):
        idx = {}
    for pid, res in got.items():
        if not res:
            photos[pid]["bad"] = photos[pid]["url"]
            continue
        data, ext = res
        for old in PHOTO_DIR.glob(f"{pid}.*"):          # a new picture may come in another format
            old.unlink()
        name = f"{pid}.{ext}"
        (PHOTO_DIR / name).write_bytes(data)
        v = hashlib.sha1(data).hexdigest()[:8]
        photos[pid] = {"url": photos[pid]["url"], "file": name, "v": v}
        idx[pid] = f"{name}?v={v}"
    tmp = idx_path.with_suffix(".tmp")
    tmp.write_text(json.dumps(idx, sort_keys=True))
    tmp.replace(idx_path)


def empty() -> dict:
    return {"base": None, "weeks": {}, "days": {}, "players": {}}


def load(path: Path | None = None) -> dict:
    path = path or DATA_FILE
    if path.exists():
        return json.loads(path.read_text())
    return empty()


def save(store: dict, path: Path | None = None):
    path = path or DATA_FILE
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(store, ensure_ascii=False))
    tmp.replace(path)


def season_of(store: dict) -> int | None:
    """The season's starting year (the 2025-26 season is 2025): from the sync, else from its first day."""
    base = store.get("base") or {}
    if isinstance(base.get("season"), int):
        return base["season"]
    m = re.search(r"(\d{4})$", str(base.get("season_view") or ""))
    if m:
        return int(m.group(1))
    days = sorted(store.get("days") or {})
    if days:
        y, mo = int(days[0][:4]), int(days[0][5:7])
        return y if mo >= 8 else y - 1
    return None


def merge_import(kind: str, data: dict, path: Path | None = None, archive_old: bool = True) -> dict:
    """Merge one posted piece into a league file (default: the running season's).
    archive_old: when a different league's base arrives, keep the stored season in the history."""
    store = load(path)
    if kind == "base":
        old = store.get("base")
        if old and old.get("league_id") != data.get("league_id"):
            if archive_old:
                from . import history          # the running season moves to the history, it is not lost
                history.archive(store)
            store = empty()                    # different league -> start over
        store["base"] = data
        _sync_logos(store, data.get("league_id", ""), data.get("teams", []))
        for pid, p in data["players"].items():
            put_player(store, pid, {k: v for k, v in p.items() if k != "owner"})
    elif kind == "meta":
        # light refresh of league basics (current week etc.) without touching rosters/averages
        if not store.get("base") or store["base"].get("league_id") != data.get("league_id"):
            raise ValueError("no base data for this league yet")
        store["base"].update({k: v for k, v in data.items() if k not in ("rosters", "players", "averages")})
        _sync_logos(store, data.get("league_id", ""), data.get("teams", []))
    elif kind == "draft":
        names = {t["name"]: t["id"] for t in (store.get("base") or {}).get("teams", [])}
        store["draft"] = [{"round": x["round"], "pick": x["pick"], "overall": x["overall"],
                           "player": x["player"]["id"], "team": names.get(x["team_name"]),
                           "team_name": x["team_name"]} for x in data["picks"]]
        for x in data["picks"]:
            put_player(store, x["player"]["id"], x["player"], keep_old=True)
    elif kind == "transactions":
        txs = store.setdefault("transactions", {})
        if data.get("complete"):
            store["tx_complete"] = True
        season = season_of(store)
        for row in data["rows"]:
            key = tx_key(row)
            txs[key] = {"key": key, "ts": row["ts"], "date": _tx_date(row["ts"], season=season), "team": row["team"],
                        "moves": [{"player": m["player"]["id"], "action": m["action"], "source": m.get("source", "")}
                                  for m in row["moves"]]}
            for m in row["moves"]:
                put_player(store, m["player"]["id"], m["player"], keep_old=True)
    elif kind == "pool":
        # league-wide season averages (free agents included); replaces the previous pool
        store["pool"] = data["averages"]
        store["pool_at"] = data.get("synced_at")
        for pid, pl in data["players"].items():
            put_player(store, pid, pl)
    elif kind == "photos":
        # player photos from Yahoo's NBA team lists: {player id: picture URL}; downloaded below
        for pid, url in data["photos"].items():
            src = photo_source(url)
            cur = store.setdefault("photos", {}).get(str(pid))
            if src and (not cur or cur.get("url") != src):
                store["photos"][str(pid)] = {"url": src}
        store["photos_at"] = data.get("synced_at")
    elif kind == "prev_season":
        # last season's per-game averages (roster players and league pool); read once per league
        store["prev_season"] = {"season": data["season"], "averages": data["averages"], "synced_at": data.get("synced_at")}
        for pid, pl in data["players"].items():
            put_player(store, pid, pl)
    elif kind == "schedule":
        # data: {dates: ["11/16", ...], teams: {tid: [{player, slot, games: [bool]}]}}
        dates = [_near_date(d) for d in data["dates"]]
        sched = store.setdefault("schedule", {})          # nba team -> sorted game dates
        lineup = {}
        for tid, rows in data["teams"].items():
            lineup[tid] = [{"player": r["player"]["id"], "slot": r["slot"]} for r in rows]
            for r in rows:
                pid, nba = r["player"]["id"], r["player"].get("nba_team")
                put_player(store, pid, r["player"])
                if nba:
                    keep = [d for d in sched.get(nba, []) if d < dates[0] or d > dates[-1]]
                    sched[nba] = sorted(set(keep) | {d for d, g in zip(dates, r["games"]) if g})
        store["lineup_now"] = lineup
        store["schedule_range"] = [dates[0], dates[-1]]
        store["schedule_at"] = data.get("synced_at")
    elif kind == "standings":
        # Yahoo's standings page as it lists it (old seasons: the final table): [{team, rank, record?}]
        store["yahoo_standings"] = [{"team": str(r["team"]), "rank": int(r["rank"]),
                                     **({"record": r["record"]} if r.get("record") else {})} for r in data["rows"]]
    elif kind == "week":
        w = str(data["week"])
        # final = Yahoo's official totals were read after the week (and its stat corrections) was over
        store["weeks"][w] = {"pairs": data["pairs"], "dates": data["dates"], "official": data.get("official", {}),
                             "final": bool(data.get("final")),
                             # old seasons' playoff weeks: totals only, their days are not read
                             **({"days_skipped": True} if data.get("days_skipped") else {})}
        for d, teams in data["days"].items():
            store["days"][d] = teams
        for pid, p in data["players"].items():
            put_player(store, pid, p)
    else:
        raise ValueError(f"unknown import kind {kind}")
    if kind in ("week", "transactions"):
        # box scores of players dropped during a week ("Hamle Etkisi"), a few per post; whatever
        # goes wrong here must not fail the sync, the next one tries again
        try:
            from . import gamelogs
            gamelogs.fill(store, limit=gamelogs.SYNC_BATCH)
        except Exception:
            pass
    sync_photos(store)
    store["last_import"] = datetime.now(timezone.utc).isoformat()
    save(store, path)
    return store


# Text of links next to a player's name that is not his name (old seasons' pages: "Video Forecast").
_NOT_A_NAME = re.compile(r"^(video|forecast|video forecast|news|notes?|player notes?|-)$", re.I)


def bad_name(name) -> bool:
    return not name or bool(_NOT_A_NAME.match(str(name).strip()))


def put_player(store: dict, pid: str, p: dict, keep_old: bool = False):
    """Merge what a page said about a player. keep_old: stored fields win (pages that show less).
    A name that is not a name is never stored, and a real name replaces one."""
    # the picture's URL is kept apart (store["photos"]), downloaded by sync_photos
    src = photo_source(p.get("image"))
    if src:
        cur = store.setdefault("photos", {}).get(pid)
        if not cur or cur.get("url") != src:
            store["photos"][pid] = {"url": src}
    new = {k: v for k, v in p.items() if k != "image" and not (k == "name" and bad_name(v))}
    old = store["players"].get(pid, {})
    merged = {**new, **old} if keep_old else {**old, **new}
    if bad_name(merged.get("name")) and not bad_name(new.get("name")):
        merged["name"] = new["name"]
    if bad_name(merged.get("name")):
        merged.pop("name", None)
    store["players"][pid] = merged


def tx_key(row: dict) -> str:
    return f'{row["ts"]}|{row["team"]}|' + ",".join(sorted(
        (m["player"]["id"] if isinstance(m["player"], dict) else m["player"]) for m in row["moves"]))


_MONTHS = {m: i + 1 for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split())}


def _tx_date(ts: str, today: date | None = None, season: int | None = None) -> str:
    """'Nov 17, 3:47 am' -> ISO date. Yahoo usually prints no year: with the season known, Aug-Dec
    fall in its first year and Jan-Jul in the next; otherwise take the most recent such date that
    is not in the future. A printed year ('Nov 17, 2025') wins."""
    m = re.match(r"([A-Z][a-z]{2}) (\d{1,2})(?:, (\d{4}))?", ts)
    if not m:
        raise ValueError(f"unknown transaction time {ts!r}")
    mon, day = _MONTHS[m.group(1)], int(m.group(2))
    if m.group(3):
        return date(int(m.group(3)), mon, day).isoformat()
    if season:
        return date(season if mon >= 8 else season + 1, mon, day).isoformat()
    today = today or date.today()
    d = date(today.year, mon, day)
    if d > today + timedelta(days=1):
        d = d.replace(year=today.year - 1)
    return d.isoformat()


def _near_date(md: str, today: date | None = None) -> str:
    """'11/16' -> ISO date in the year that puts it closest to today."""
    today = today or date.today()
    m, d = (int(x) for x in md.split("/"))
    cands = [date(y, m, d) for y in (today.year - 1, today.year, today.year + 1)]
    return min(cands, key=lambda c: abs((c - today).days)).isoformat()


def status(league_id: str | None = None, path: Path | None = None) -> dict:
    """What a league file already holds, so the extension reads only what is missing."""
    store = load(path)
    base = store.get("base")
    stored = base.get("league_id") if base else None
    if not base or (league_id and stored != league_id):
        return {"league_id": None, "stored_league_id": stored, "has_base": False, "dates": [], "weeks": [],
                "final_weeks": [], "synced_at": None, "has_draft": False, "tx_keys": [], "tx_complete": False,
                "pool_at": None, "prev_done": False, "has_standings": False}
    # weeks that never need to be read again: official totals are final and every day is stored
    # (or, for an old season's playoff week, its days are not read at all)
    final = sorted(int(w) for w, v in store["weeks"].items()
                   if v.get("final") and v["dates"] and (v.get("days_skipped") or all(d in store["days"] for d in v["dates"])))
    return {"league_id": base["league_id"], "stored_league_id": stored, "has_base": True, "dates": sorted(store["days"]),
            "weeks": sorted(int(w) for w in store["weeks"]), "final_weeks": final,
            "synced_at": base.get("synced_at"), "has_draft": bool(store.get("draft")),
            "tx_keys": sorted(store.get("transactions", {})), "tx_complete": bool(store.get("tx_complete")),
            "pool_at": store.get("pool_at"), "photos_at": store.get("photos_at"), "prev_done": bool(store.get("prev_season")),
            "has_standings": bool(store.get("yahoo_standings"))}
