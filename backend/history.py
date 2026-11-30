"""Finished seasons, read once from Yahoo (the extension's "Geçmiş sezonu oku" button).

Each season is one file in the same shape as data/league.json:
    data/history/<league id>.json
and data/history/index.json lists them for the web app:
    {"seasons": [{league_id, season, name, file, teams: [{id, name, manager}], weeks, days, updated}]}

When a new league replaces the running season in data/league.json (next season), the stored
season is moved here instead of being thrown away (see imported.merge_import).
"""
from __future__ import annotations

import json
from pathlib import Path

from . import imported


def history_dir() -> Path:
    return imported.DATA_FILE.parent / "history"


def season_file(league_id: str) -> Path:
    if not str(league_id).isdigit():
        raise ValueError("league id must be a number")
    return history_dir() / f"{league_id}.json"


# A roster or a day's lineup holds at least this many players; fewer means the page was not
# understood (old seasons' pages differ) and it is read again.
MIN_ROWS = 5
MIN_POOL = 50


def status(league_id: str) -> dict:
    """What is stored for an old season, plus the running season's league (it is not read as history).
    Parts that were read but came out (nearly) empty count as missing, so they are read again."""
    path = season_file(league_id)
    out = imported.status(league_id, path=path)
    cur = imported.load()
    out["current_league_id"] = (cur.get("base") or {}).get("league_id")
    out["current_season"] = imported.season_of(cur) if cur.get("base") else None
    store = imported.load(path)
    base = store.get("base")
    if not base or base.get("league_id") != league_id:
        out["skipped_weeks"] = []
        return out
    teams = [t["id"] for t in base.get("teams", [])]
    rosters = base.get("rosters") or {}
    if sum(len(v) for v in rosters.values()) < MIN_ROWS * max(1, len(teams)):
        out["has_base"] = False
    if len(store.get("pool") or {}) < MIN_POOL:
        out["pool_at"] = None
    players = store.get("players", {})
    if any(imported.bad_name(players.get(x["player"], {}).get("name")) for x in store.get("draft") or []):
        out["has_draft"] = False
    good = {d for d, day in store.get("days", {}).items() if all(len(day.get(t) or []) >= MIN_ROWS for t in teams)}
    out["dates"] = sorted(good)
    out["final_weeks"] = sorted(int(w) for w, v in store["weeks"].items()
                                if v.get("final") and v["dates"] and (v.get("days_skipped") or all(d in good for d in v["dates"])))
    # weeks stored without their days (read as playoff weeks); read again if they turn out regular
    out["skipped_weeks"] = sorted(int(w) for w, v in store["weeks"].items() if v.get("days_skipped"))
    return out


def save_debug(name: str, html: str) -> Path:
    """A page the extension could not understand, kept for a look (data/debug/, never published)."""
    import re
    if not re.fullmatch(r"[a-z0-9_-]{1,60}", name):
        raise ValueError("bad name")
    path = imported.DATA_FILE.parent / "debug" / f"{name}.html"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(html[:5_000_000])
    return path


def merge(league_id: str, kind: str, data: dict) -> dict:
    path = season_file(league_id)
    if kind in ("base", "meta") and str(data.get("league_id")) != str(league_id):
        raise ValueError("league id does not match the page")
    store = imported.merge_import(kind, data, path=path, archive_old=False)
    _update_index(store, path)
    return store


def archive(store: dict) -> Path | None:
    """Keep a season that is being replaced in data/league.json. An existing file is not overwritten."""
    lid = str((store.get("base") or {}).get("league_id") or "")
    if not lid.isdigit() or not store.get("weeks"):
        return None
    path = season_file(lid)
    if not path.exists():
        imported.save(store, path)
    _update_index(store, path)
    return path


def _entry(store: dict, path: Path) -> dict:
    base = store["base"]
    return {
        "league_id": str(base["league_id"]), "season": imported.season_of(store), "name": base.get("name"),
        "file": path.name,
        "teams": [{"id": t["id"], "name": t["name"], **({"manager": t["manager"]} if t.get("manager") else {})}
                  for t in base.get("teams", [])],
        "weeks": len(store.get("weeks") or {}), "days": len(store.get("days") or {}),
        "updated": store.get("last_import"),
    }


def _update_index(store: dict, path: Path):
    if not store.get("base"):
        return
    idx_path = history_dir() / "index.json"
    idx = json.loads(idx_path.read_text()) if idx_path.exists() else {"seasons": []}
    e = _entry(store, path)
    seasons = [s for s in idx.get("seasons", []) if s.get("league_id") != e["league_id"]] + [e]
    seasons.sort(key=lambda s: -(s.get("season") or 0))
    imported.save({"seasons": seasons}, idx_path)
