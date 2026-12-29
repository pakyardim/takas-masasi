import pytest

from backend import gamelogs


@pytest.fixture(autouse=True)
def no_yahoo(monkeypatch):
    """No test asks Yahoo for a game log: a test that needs one puts its own in place."""
    def blocked(pid, season):
        raise gamelogs.RateLimited()
    monkeypatch.setattr(gamelogs, "fetch_log", blocked)
