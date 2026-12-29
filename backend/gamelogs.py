"""Box scores of players who were dropped in the middle of a week.

The "Hamle Etkisi" page replays every week with the rosters the teams started it with. A player
who is dropped during the week and picked up by nobody is on no roster page after that, so his
games in the rest of that week are not in the league file. They come from Yahoo's public game log
(the one behind the player pages of sports.yahoo.com: no sign-in, same player ids), one request
per player for the whole season.

store["gamelogs"] = {player id: {"at": "2026-12-28", "days": {"2026-12-23": line or None}}}
    days  only the dates the page asks for; None: he did not play that day
    at    the day (US Eastern) his log was read. Yahoo corrects box scores for a day or two, so a
          game read sooner than CORRECTION_DAYS after it was played is read once more later.

Fill what is missing by hand (the running season and every old season):
    .venv/bin/python -m backend.gamelogs
"""
from __future__ import annotations

import sys
import time
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import requests

URL = "https://graphite.sports.yahoo.com/v1/query/shangrila/gameLogBasketball"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"
# Yahoo's names -> the keys of the stored stat lines
STATS = {
    "FIELD_GOALS_MADE": "FGM", "FIELD_GOAL_ATTEMPTS": "FGA", "FREE_THROWS_MADE": "FTM", "FREE_THROW_ATTEMPTS": "FTA",
    "THREE_POINTS_MADE": "3PTM", "THREE_POINT_ATTEMPTS": "3PTA", "POINTS": "PTS", "TOTAL_REBOUNDS": "REB",
    "OFFENSIVE_REBOUNDS": "OREB", "DEFENSIVE_REBOUNDS": "DREB", "ASSISTS": "AST", "STEALS": "ST", "BLOCKS": "BLK",
    "TURNOVERS": "TO",
}
ET = ZoneInfo("America/New_York")
CORRECTION_DAYS = 3
SYNC_BATCH = 25          # requests per posted day during a sync, so one post never takes long
PAUSE = 0.2              # seconds between requests


class RateLimited(Exception):
    """Yahoo's rate limit (HTTP 999 / 429): stop and try again at the next sync."""


def _shift(iso: str, days: int) -> str:
    return (date.fromisoformat(iso) + timedelta(days=days)).isoformat()


def settled_through(now: datetime | None = None) -> str:
    """The last day whose games are surely over: yesterday in US Eastern time, counted from 6 am
    (late games end after midnight)."""
    now = (now or datetime.now(ET)).astimezone(ET)
    return ((now - timedelta(hours=6)).date() - timedelta(days=1)).isoformat()


def needed(store: dict) -> dict[str, set[str]]:
    """player -> the days his line is asked for and no roster page has it.

    Per week and team: everyone on the roster page of the week's first day, plus everyone the team
    dropped on that day or the next (a drop after the first tip-off is undone by the page, and such
    a player is on no page of that week at all). The page decides who really counts; this only has
    to cover it. A day is asked for when the player is on no team's page that day."""
    days = store.get("days") or {}
    dropped: dict[str, list[tuple[str, str]]] = {}            # team -> [(date, player)]
    for tx in (store.get("transactions") or {}).values():
        for m in tx.get("moves", []):
            if m.get("action") == "drop":
                dropped.setdefault(tx["team"], []).append((tx["date"], m["player"]))
    owned = {d: {r["player"] for rows in teams.values() for r in rows} for d, teams in days.items()}
    out: dict[str, set[str]] = {}
    for info in (store.get("weeks") or {}).values():
        dates = info.get("dates") or []
        if not dates or dates[0] not in days:
            continue
        first = dates[0]
        late = {first, _shift(first, 1)}
        for team, rows in days[first].items():
            cands = {r["player"] for r in rows} | {p for d, p in dropped.get(team, []) if d in late}
            for d in dates:
                if d not in days:
                    continue
                for p in cands - owned[d]:
                    out.setdefault(p, set()).add(d)
    return out


def pending(store: dict, now: datetime | None = None) -> dict[str, list[str]]:
    """player -> every settled day asked for, for the players whose log has to be read (again)."""
    through = settled_through(now)
    today = _shift(through, 1)
    logs = store.get("gamelogs") or {}
    out: dict[str, list[str]] = {}
    for pid, dates in needed(store).items():
        dates = sorted(d for d in dates if d <= through)
        got = logs.get(pid) or {}
        have, at = got.get("days") or {}, got.get("at") or ""
        fresh = lambda d: at >= _shift(d, CORRECTION_DAYS) or today < _shift(d, CORRECTION_DAYS)      # noqa: E731
        if any(d not in have or not fresh(d) for d in dates):
            out[pid] = dates
    return out


def _minutes(text) -> float:
    """'25:28' -> 25.47; anything else -> 0."""
    try:
        m, s = str(text).split(":")
        return int(m) + int(s) / 60
    except (ValueError, AttributeError):
        return 0.0


def parse_log(payload: dict) -> dict[str, dict]:
    """Yahoo's game log -> {date: stat line}, only the games he played in. The date is the one in
    the tip-off time (US local time), which is the day Yahoo's fantasy pages count the game on."""
    players = (payload.get("data") or {}).get("players") or []
    out: dict[str, dict] = {}
    for g in (players[0].get("playerGameStats") or []) if players else []:
        day = str((g.get("game") or {}).get("startTime") or "")[:10]
        stats = {s.get("statId"): s.get("value") for s in g.get("stats") or []}
        mins = _minutes(stats.get("MINUTES_PLAYED"))
        if len(day) != 10 or mins <= 0:
            continue
        line = {}
        for theirs, ours in STATS.items():
            try:
                line[ours] = int(stats[theirs])
            except (KeyError, TypeError, ValueError):
                continue
        # the roster pages show whole minutes, and 0 there means he did not play
        line["MIN"] = max(1, round(mins))
        out[day] = line
    return out


def fetch_log(pid: str, season: int) -> dict[str, dict]:
    """One player's regular-season game log: {date: line}."""
    r = requests.get(URL, params={"playerId": f"nba.p.{pid}", "season": season, "seasonPhase": "REGULAR_SEASON"},
                     headers={"User-Agent": UA}, timeout=15)
    if r.status_code in (429, 999):
        raise RateLimited()
    r.raise_for_status()
    return parse_log(r.json())


def fill(store: dict, limit: int | None = None, now: datetime | None = None, pause: float = PAUSE,
         say=None) -> dict:
    """Read the logs that are missing into store["gamelogs"] (the caller saves the store).
    -> {"read": n, "failed": n, "left": n, "rate_limited": bool}"""
    from . import imported

    todo = pending(store, now)
    out = {"read": 0, "failed": 0, "left": len(todo), "rate_limited": False}
    season = imported.season_of(store)
    if not todo or not season:
        return out
    at = _shift(settled_through(now), 1)
    logs = store.setdefault("gamelogs", {})
    for i, pid in enumerate(sorted(todo)):
        if limit is not None and out["read"] + out["failed"] >= limit:
            break
        if i and pause:
            time.sleep(pause)
        try:
            log = fetch_log(pid, season)
        except RateLimited:
            out["rate_limited"] = True
            break
        except (requests.RequestException, ValueError, KeyError, TypeError):
            out["failed"] += 1
            continue
        old = (logs.get(pid) or {}).get("days") or {}
        logs[pid] = {"at": at, "days": {**old, **{d: log.get(d) for d in todo[pid]}}}
        out["read"] += 1
        out["left"] -= 1
        if say:
            say(pid, out)
    return out


def fill_file(path: Path, limit: int | None = None, say=None) -> dict:
    """`fill` on a league file, saved when something was read."""
    from . import imported

    store = imported.load(path)
    if not store.get("base"):
        return {"read": 0, "failed": 0, "left": 0, "rate_limited": False}
    res = fill(store, limit=limit, say=say)
    if res["read"]:
        imported.save(store, path)
    return res


def main() -> int:
    from . import history, imported

    files = [imported.DATA_FILE] + sorted(p for p in history.history_dir().glob("*.json") if p.stem.isdigit())
    code = 0
    for path in files:
        if not path.exists():
            continue
        store = imported.load(path)
        n = len(pending(store)) if store.get("base") else 0
        label = f"{imported.season_of(store) or '?'} sezonu ({path.name})"
        if not n:
            print(f"{label}: eksik yok")
            continue
        print(f"{label}: {n} oyuncunun maçları okunuyor…", flush=True)
        res = fill_file(path)
        print(f"  okunan {res['read']}, okunamayan {res['failed']}, kalan {res['left']}"
              + (" · Yahoo hız sınırı koydu, birkaç dakika sonra yeniden dene" if res["rate_limited"] else ""))
        if res["rate_limited"]:
            return 1
        code = code or (1 if res["failed"] else 0)
    return code


if __name__ == "__main__":
    sys.exit(main())
