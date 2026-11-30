import json

import pytest

from backend import history, imported

from test_imported import _payloads


@pytest.fixture
def data_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(imported, "DATA_FILE", tmp_path / "league.json")
    return tmp_path


def _old_season(lid="9"):
    base, week = _payloads()
    base = {**base, "league_id": lid, "season": 2024, "playoff_weeks": [2, 3],
            "teams": [{"id": "1", "name": "A", "manager": "Ali"}, {"id": "2", "name": "B"}]}
    week = {**week, "dates": ["2024-10-22"], "days": {"2024-10-22": week["days"]["2026-10-20"]}, "final": True}
    return base, week


def test_old_season_is_stored_apart_and_indexed(data_dir, monkeypatch):
    monkeypatch.setattr(history, "MIN_ROWS", 1)               # the made-up rosters are tiny
    cur, _ = _payloads()
    imported.merge_import("base", cur)                       # running season: league 1
    base, week = _old_season()
    history.merge("9", "base", base)
    history.merge("9", "week", week)
    history.merge("9", "week", {**week, "week": 2, "dates": ["2024-10-29"], "days": {}, "days_skipped": True})
    history.merge("9", "standings", {"rows": [{"team": "2", "rank": 1, "record": [5, 4, 0]}, {"team": "1", "rank": 2}]})

    assert imported.load()["base"]["league_id"] == "1"       # the running season is untouched
    st = history.status("9")
    assert st["has_base"] and st["has_standings"] and st["current_league_id"] == "1"
    assert st["final_weeks"] == [1, 2]                       # a playoff week without days is complete
    stored = json.loads((data_dir / "history" / "9.json").read_text())
    assert stored["yahoo_standings"][0] == {"team": "2", "rank": 1, "record": [5, 4, 0]}

    idx = json.loads((data_dir / "history" / "index.json").read_text())
    assert [s["league_id"] for s in idx["seasons"]] == ["9"]
    e = idx["seasons"][0]
    assert e["season"] == 2024 and e["file"] == "9.json" and e["weeks"] == 2 and e["days"] == 1
    assert e["teams"][0] == {"id": "1", "name": "A", "manager": "Ali"}


def test_old_season_transaction_dates_use_its_years(data_dir):
    base, _ = _old_season()
    history.merge("9", "base", base)
    move = {"player": {"id": "10", "name": "P10"}, "action": "add", "source": "Free Agent"}
    history.merge("9", "transactions", {"rows": [
        {"ts": "Nov 17, 3:47 am", "team": "1", "moves": [move]},
        {"ts": "Jan 5, 1:00 pm", "team": "1", "moves": [move]},
        {"ts": "Feb 2, 2025", "team": "2", "moves": [move]},
    ]})
    dates = sorted(t["date"] for t in json.loads((data_dir / "history" / "9.json").read_text())["transactions"].values())
    assert dates == ["2024-11-17", "2025-01-05", "2025-02-02"]


def test_page_of_another_league_is_refused(data_dir):
    base, _ = _old_season()
    with pytest.raises(ValueError):
        history.merge("8", "base", base)
    with pytest.raises(ValueError):
        history.season_file("../league")


def test_new_league_moves_the_running_season_to_history(data_dir):
    base, week = _payloads()
    imported.merge_import("base", base)
    imported.merge_import("week", week)
    imported.merge_import("base", {**base, "league_id": "2"})   # next season's league

    assert imported.load()["base"]["league_id"] == "2" and imported.status()["dates"] == []
    kept = json.loads((data_dir / "history" / "1.json").read_text())
    assert kept["base"]["league_id"] == "1" and "2026-10-20" in kept["days"]
    idx = json.loads((data_dir / "history" / "index.json").read_text())
    assert idx["seasons"][0]["league_id"] == "1" and idx["seasons"][0]["season"] == 2026


def test_season_of():
    assert imported.season_of({"base": {"season": 2023}}) == 2023
    assert imported.season_of({"base": {"season_view": "AS_2025"}}) == 2025
    assert imported.season_of({"base": {}, "days": {"2025-01-03": {}, "2024-10-22": {}}}) == 2024
    assert imported.season_of({"base": {}}) is None


def test_thin_reads_count_as_missing(data_dir):
    """Pages that came out (nearly) empty are read again; a playoff week stored without days is
    listed so it can be read again if it turns out to be a regular week."""
    base, week = _old_season()
    history.merge("9", "base", base)
    history.merge("9", "week", week)
    history.merge("9", "week", {**week, "week": 2, "dates": ["2024-10-29"], "days": {}, "days_skipped": True})
    history.merge("9", "pool", {"players": {}, "averages": {"10": {"GP": 3}}})
    st = history.status("9")
    assert st["has_base"] is False and st["pool_at"] is None
    assert st["dates"] == [] and st["final_weeks"] == [2] and st["skipped_weeks"] == [2]


def test_link_texts_are_not_stored_as_names(data_dir):
    store = imported.empty()
    imported.put_player(store, "5352", {"id": "5352", "name": "Video Forecast"})
    assert "name" not in store["players"]["5352"]
    imported.put_player(store, "5352", {"id": "5352", "name": "Nikola Jokić"}, keep_old=True)
    assert store["players"]["5352"]["name"] == "Nikola Jokić"
    imported.put_player(store, "5352", {"name": "Video Forecast", "nba_team": "DEN"})
    assert store["players"]["5352"] == {"id": "5352", "name": "Nikola Jokić", "nba_team": "DEN"}
    store["players"]["5638"] = {"id": "5638", "name": "Video Forecast"}     # stored by an older version
    imported.put_player(store, "5638", {"id": "5638", "name": "Jamal Murray"}, keep_old=True)
    assert store["players"]["5638"]["name"] == "Jamal Murray"
