import json
from itertools import combinations

import pytest
from fastapi.testclient import TestClient

from src import api
from src.schedule import fixtures, ranking, tables
from src.squads import CATALOG, GROUPS, choose, fresh
from src.tournament import awards, finish, new, play, start


def test_rosters_and_pairs():
    assert sum(len(t["players"]) for t in CATALOG.values()) == 749
    for team in CATALOG:
        assert len(set(fresh(team)["xi"])) == 11
    pairs = [frozenset(m["teams"]) for m in fixtures()]
    assert len(set(pairs)) == len(pairs) == 48
    assert set(pairs) == {
        frozenset(pair) for group in GROUPS.values() for pair in combinations(group, 2)
    }


@pytest.mark.parametrize("seed", [0, 1, 77, 2022, 8888])
def test_full_cup(seed):
    g = new(None, seed)
    finish(g)
    games = g["results"]
    assert len(games) == 64 and {m["number"] for m in games} == set(range(1, 65))
    assert g["champion"] == games[-1]["winner"]
    assert all(m["winner"] for m in games[48:])
    assert set(games[-1]["teams"]).isdisjoint(games[-2]["teams"])
    groups = tables(g)
    assert all(r["played"] == 3 for group in groups.values() for r in group)
    assert set(t for m in games[48:56] for t in m["teams"]) == {
        r["team"] for group in groups.values() for r in group[:2]
    }
    for m in games:
        for i in [0, 1]:
            assert m["score"][i] == sum(e["kind"] == "goal" and e["side"] == i for e in m["events"])
            assert m["score"][i] <= m["stats"][i]["onTarget"] <= m["stats"][i]["shots"]
        if m["pens"]:
            assert m["minute"] == 120 and m["score"][0] == m["score"][1]
            assert m["pens"][0] != m["pens"][1]
    result = awards(g)
    assert len(result["best"]) == 11
    assert sum(r["goals"] for r in result["ranking"]) == sum(sum(m["score"]) for m in games)


def test_playback_reproducible_after_reload():
    g = new("Brazil", 24)
    start(g)
    copy = json.loads(json.dumps(g))
    play(g)
    while not play(copy, 1):
        copy = json.loads(json.dumps(copy))
    assert g == copy


def test_fair_play():
    m = dict(teams=["A", "B"], score=[0, 0], group="X", stats=[{"fair": 4}, {"fair": 1}])
    assert ranking(["A", "B"], [m], 1)[0]["team"] == "B"


def test_no_repeat_substitution():
    g = new("France", 1)
    start(g)
    s = g["states"]["France"]
    roles = {k: s[k] for k in ("captain", "penalty", "setpiece")}
    xi = s["xi"][:]
    index = next(j for j, p in enumerate(xi) if j and p not in roles.values())
    sub = xi[:]
    sub[index] = next(p for p in range(len(s["energy"])) if p not in xi)
    choose("France", s, s["formation"], sub, s["tactic"], roles, g["live"])
    with pytest.raises(ValueError):
        choose("France", s, s["formation"], xi, s["tactic"], roles, g["live"])


def test_autosave(tmp_path, monkeypatch):
    monkeypatch.setattr(api, "DB", tmp_path / "game.sqlite")
    c = TestClient(api.app)
    first = c.post("/api/games", json={"team": "England", "seed": 1}).json()
    path = "/api/games/1"
    assert first["pending"][0]["number"] == 3
    assert c.post(path, json={"action": "start", "rev": 1}).is_success
    assert c.post(path, json={"action": "start", "rev": 1}).status_code == 409
    assert c.post(path, json={"action": "tick", "rev": 2, "steps": 12}).is_success
    assert c.get(path).json()["live"]["minute"] == 12
    assert c.post(path, json={"action": "finish", "rev": 3}).json()["champion"]
    assert c.get("/api/games").json()[0]["played"] == 64
