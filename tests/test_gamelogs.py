from datetime import datetime

from backend import gamelogs, imported

ET = gamelogs.ET
D1, D2, D3 = "2026-11-02", "2026-11-03", "2026-11-04"
LATER = datetime(2026, 11, 20, 12, tzinfo=ET)


def _line(pts):
    return {"PTS": pts, "FGM": 1, "FGA": 2}


def _store():
    """Team 1 drops player 11 for 12 on the second day; team 2 picks 11 up on the third."""
    row = lambda p, slot="PG", pts=None: {"player": p, "slot": slot, "line": _line(pts) if pts else None}
    return {
        "base": {"league_id": "1", "season": 2026, "teams": [{"id": "1", "name": "A"}, {"id": "2", "name": "B"}]},
        "weeks": {"1": {"pairs": [["1", "2"]], "dates": [D1, D2, D3], "official": {}}},
        "days": {
            D1: {"1": [row("10", pts=10), row("11", "C", 8)], "2": [row("20", pts=5)]},
            D2: {"1": [row("10", pts=10), row("12", "C", 9)], "2": [row("20", pts=5)]},
            D3: {"1": [row("10", pts=10), row("12", "C", 9)], "2": [row("20", pts=5), row("11", "BN", 4)]},
        },
        "players": {},
        "transactions": {
            "a": {"key": "a", "ts": "Nov 3, 10:00 am", "date": D2, "team": "1",
                  "moves": [{"player": "12", "action": "add", "source": ""}, {"player": "11", "action": "drop", "source": ""}]},
            # dropped after the first tip-off of the week's first day: on no page of the week at all
            "b": {"key": "b", "ts": "Nov 2, 9:00 pm", "date": D1, "team": "2",
                  "moves": [{"player": "20", "action": "add", "source": ""}, {"player": "21", "action": "drop", "source": ""}]},
        },
    }


def _payload(*games):
    """Yahoo's game log answer: (tip-off time, minutes, points) per game."""
    stats = lambda mins, pts: [{"statId": "MINUTES_PLAYED", "value": mins}, {"statId": "POINTS", "value": None if pts is None else str(pts)},
                               {"statId": "FIELD_GOALS_MADE", "value": "3"}, {"statId": "FIELD_GOAL_ATTEMPTS", "value": "7"},
                               {"statId": "FREE_THROW_PERCENTAGE", "value": None}, {"statId": "STEALS", "value": "1"}]
    return {"data": {"players": [{"displayName": "X", "playerGameStats": [
        {"game": {"startTime": t}, "stats": stats(mins, pts)} for t, mins, pts in games]}]}}


def test_parse_log_keeps_the_games_he_played_in():
    log = gamelogs.parse_log(_payload(("2026-11-03T16:30:00-08:00", "25:28", 12), ("2026-11-05T19:00:00-08:00", "0:20", 0),
                                      ("2026-11-06T17:00:00-08:00", "0:00", 0), ("2026-11-07T17:00:00-08:00", None, None)))
    assert log == {
        "2026-11-03": {"PTS": 12, "FGM": 3, "FGA": 7, "ST": 1, "MIN": 25},
        # a few seconds on the floor is still a game: the pages' "0 minutes" means he did not play
        "2026-11-05": {"PTS": 0, "FGM": 3, "FGA": 7, "ST": 1, "MIN": 1},
    }
    assert gamelogs.parse_log({"data": {"players": []}}) == {}
    assert gamelogs.parse_log({}) == {}


def test_needed_days_are_the_ones_no_roster_page_has():
    need = gamelogs.needed(_store())
    # 11: unowned on the second day (team 2's page has him on the third); 21: dropped late on the first day
    assert need == {"11": {D2}, "21": {D1, D2, D3}}


def test_only_settled_days_are_read():
    at = lambda h: datetime(2026, 11, 4, h, tzinfo=ET)
    assert gamelogs.settled_through(at(5)) == D1          # late games of the 3rd may still be running
    assert gamelogs.settled_through(at(6)) == D2
    assert gamelogs.pending(_store(), now=at(5)) == {"21": [D1]}
    assert gamelogs.pending(_store(), now=at(6)) == {"11": [D2], "21": [D1, D2]}


def test_fill_stores_lines_and_days_without_a_game(monkeypatch):
    asked = []

    def fetch(pid, season):
        asked.append((pid, season))
        return {D2: _line(6)} if pid == "11" else {}
    monkeypatch.setattr(gamelogs, "fetch_log", fetch)
    store = _store()
    res = gamelogs.fill(store, now=LATER, pause=0)
    assert res == {"read": 2, "failed": 0, "left": 0, "rate_limited": False}
    assert asked == [("11", 2026), ("21", 2026)]
    assert store["gamelogs"]["11"] == {"at": "2026-11-20", "days": {D2: _line(6)}}
    assert store["gamelogs"]["21"]["days"] == {D1: None, D2: None, D3: None}
    # everything is there and old enough: nothing is asked again
    assert gamelogs.pending(store, now=LATER) == {}
    assert gamelogs.fill(store, now=LATER, pause=0)["read"] == 0 and len(asked) == 2


def test_a_game_read_too_soon_is_read_once_more(monkeypatch):
    monkeypatch.setattr(gamelogs, "fetch_log", lambda pid, season: {D2: _line(6)})
    store = _store()
    soon = datetime(2026, 11, 4, 12, tzinfo=ET)            # the day after the game: Yahoo may still correct it
    gamelogs.fill(store, now=soon, pause=0)
    assert store["gamelogs"]["11"]["at"] == D3
    assert "11" not in gamelogs.pending(store, now=datetime(2026, 11, 5, 12, tzinfo=ET))
    assert "11" in gamelogs.pending(store, now=datetime(2026, 11, 7, 12, tzinfo=ET))
    monkeypatch.setattr(gamelogs, "fetch_log", lambda pid, season: {D2: _line(7)})
    gamelogs.fill(store, now=datetime(2026, 11, 7, 12, tzinfo=ET), pause=0)
    assert store["gamelogs"]["11"]["days"][D2] == _line(7)
    assert "11" not in gamelogs.pending(store, now=LATER)


def test_fill_stops_at_the_limit_and_at_a_rate_limit(monkeypatch):
    monkeypatch.setattr(gamelogs, "fetch_log", lambda pid, season: {})
    store = _store()
    assert gamelogs.fill(store, limit=1, now=LATER, pause=0) == {"read": 1, "failed": 0, "left": 1, "rate_limited": False}
    assert sorted(store["gamelogs"]) == ["11"]

    def limited(pid, season):
        raise gamelogs.RateLimited()
    monkeypatch.setattr(gamelogs, "fetch_log", limited)
    assert gamelogs.fill(store, now=LATER, pause=0) == {"read": 0, "failed": 0, "left": 1, "rate_limited": True}


def test_a_failed_request_is_skipped_and_tried_again_later(monkeypatch):
    import requests

    def flaky(pid, season):
        if pid == "11":
            raise requests.ConnectionError("down")
        return {}
    monkeypatch.setattr(gamelogs, "fetch_log", flaky)
    store = _store()
    assert gamelogs.fill(store, now=LATER, pause=0) == {"read": 1, "failed": 1, "left": 1, "rate_limited": False}
    assert list(gamelogs.pending(store, now=LATER)) == ["11"]


def test_a_synced_day_reads_the_missing_logs(tmp_path, monkeypatch):
    path = tmp_path / "league.json"
    monkeypatch.setattr(imported, "DATA_FILE", path)
    monkeypatch.setattr(gamelogs, "settled_through", lambda now=None: "2026-11-19")
    monkeypatch.setattr(gamelogs, "fetch_log", lambda pid, season: {D2: _line(6)} if pid == "11" else {})
    store = _store()
    imported.save(store, path)
    week = {"week": 1, "pairs": [["1", "2"]], "dates": [D1, D2, D3], "official": {}, "days": {D3: store["days"][D3]}, "players": {}}
    imported.merge_import("week", week)
    saved = imported.load(path)
    assert saved["gamelogs"]["11"]["days"] == {D2: _line(6)}
    assert gamelogs.fill_file(path) == {"read": 0, "failed": 0, "left": 0, "rate_limited": False}


def test_a_sync_goes_on_when_yahoo_does_not_answer(tmp_path, monkeypatch):
    path = tmp_path / "league.json"
    monkeypatch.setattr(imported, "DATA_FILE", path)
    monkeypatch.setattr(gamelogs, "settled_through", lambda now=None: "2026-11-19")
    store = _store()
    imported.save(store, path)
    week = {"week": 1, "pairs": [["1", "2"]], "dates": [D1, D2, D3], "official": {}, "days": {}, "players": {}}
    imported.merge_import("week", week)                    # the autouse fixture answers "rate limited"
    assert "11" not in (imported.load(path).get("gamelogs") or {})
