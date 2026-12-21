from datetime import date

from fastapi.testclient import TestClient

from src import api
from src.profiles import SKILLS, ability
from src.squads import CATALOG, LEGACY, fresh
from src.tournament import new
from tools.import_market import snapshot


def test_snapshot_cutoff():
    player = dict(player_id="77", foot="right", height_in_cm="184", sub_position="Centre-Forward")
    days = ["2022-11-20", "2022-11-19", "2021-11-19", "2021-11-20"]
    values = [dict(player_id="77", date=d, market_value_in_eur=100 + i) for i, d in enumerate(days)]
    apps = [
        dict(
            player_id="77",
            date=d,
            minutes_played=70,
            goals=1,
            assists=0,
            yellow_cards=0,
            red_cards=0,
        )
        for d in days
    ]
    row = snapshot({"id": 77}, [player], values, apps)["id"]
    assert row["value"] == 101
    assert row["season"]["minutes_played"] == 140
    assert row["season"]["goals"] == 2


def test_squad_numbers_profiles_and_market():
    players = [p for team in CATALOG.values() for p in team["players"]]
    assert len({p["id"] for p in players}) == 831
    assert sum("value" in p["market"] for p in players) == 777
    assert sum("season" in p["market"] for p in players) == 554
    for team, nation in CATALOG.items():
        ps = nation["players"]
        assert len({p["number"] for p in ps}) == len(ps) == (25 if team == "Iran" else 26)
        assert sum(p["role"] == "G" for p in ps) >= 3
        for p in ps:
            assert date(1970, 1, 1) < date.fromisoformat(p["birth"]) < date(2006, 1, 1)
            assert p["market"].get("date", "") < "2022-11-20"
            assert set(p["skills"]) == set(SKILLS)
            assert all(1 <= n <= 99 for n in p["skills"].values())
            assert ability(p["skills"], p["role"]) == p["rating"]
    messi = next(p for p in CATALOG["Argentina"]["players"] if p["number"] == 10)
    assert messi["short"] == "Messi" and messi["market"]["value"] == 50000000
    assert messi["skills"]["vision"] > messi["skills"]["tackle"]
    assert "Akram Afif" in {p["name"] for p in CATALOG["Qatar"]["players"]}


def test_legacy_and_current_careers_coexist(tmp_path, monkeypatch):
    monkeypatch.setattr(api, "DB", tmp_path / "careers.sqlite")
    game = new("Qatar", 42)
    for t in game["states"]:
        squad = fresh(t, 0)
        del squad["edition"]
        game["states"][t] = squad
    with api.connection() as conn:
        api.save(conn, None, 0, game)
    client = TestClient(api.app)
    assert client.get("/api/games/1").json()["edition"] == 0
    assert len(client.get("/api/catalog?legacy=true").json()["teams"]["Qatar"]["players"]) == 16
    current = client.post("/api/games", json={"team": "Qatar", "seed": 42}).json()
    assert current["edition"] == 2022 and len(current["squad"]["energy"]) == 26
    result = client.post("/api/games/1", json={"action": "finish", "rev": 1}).json()
    assert len(result["results"]) == 64
    for r in result["ranking"]:
        assert r["id"] < len(LEGACY[r["team"]]["players"])


def test_controlled_runs_and_first_time_finishes():
    from src.tournament import finish

    g = new(None, 7, engine="classic")
    finish(g)
    shots = [e for m in g["results"] for e in m["events"] if e.get("context") == "play"]
    runs = [e for e in shots if "receive" in e]
    assert 0.55 < len(runs) / len(shots) < 0.96
    for e in runs:
        x, y = e["receive"]
        assert x < e["x"] and abs(y - 34) > abs(e["y"] - 34)
        assert 0 < x < 105 and 0 < y < 68
        assert e["shape"]["backs"] in (3, 4, 5)
