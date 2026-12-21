"""Contract between the match engine, persisted saves and the broadcast."""

import base64
import json

import pytest

from src.commands import Lineup
from src.press import interview
from src.simulation.spatial import GOAL, PASS, RESET, RUN, SAVE, SHOT
from src.tournament import new, play


def frames(match):
    raw = base64.b64decode(match["track"], validate=True)
    assert len(raw) % 75 == 0
    return [raw[a : a + 75] for a in range(0, len(raw), 75)]


def test_match_record_covers_both_teams_and_matches_the_shot_ledger():
    game = new("Qatar", 11)
    play(game)
    m = game["results"][0]
    film = frames(m)
    assert film[0][3] == RESET and film[0][0] == 1
    assert film[-1][0] == 90
    assert {PASS, RUN, SHOT, SAVE}.issubset({f[3] for f in film})
    for f in film:
        minute, added, side, kind, p, q, x, y, z = f[:9]
        assert minute <= 90 and added <= 7 and side in (0, 1)
        assert 2 <= x <= 216 and y <= 136
        for offset in (9, 42):
            players = f[offset : offset + 33]
            ids = [p for p in players[::3] if p != 255]
            assert len(ids) == len(set(ids)) and 7 <= len(ids) <= 11
            assert max(players[1::3]) <= 210 and max(players[2::3]) <= 136
        assert p in f[9 + side * 33 : 42 + side * 33 : 3]
    assert sum(f[3] == GOAL for f in film) == sum(m["score"])
    shots = [e for e in m["events"] if "xg" in e]
    assert len(shots) == sum(x["shots"] for x in m["stats"])
    for event in shots:
        f = film[event["frame"]]
        assert f[0] == event["minute"] and f[2] == event["side"] and f[4] == event["player"]
        assert f[3] == {"goal": GOAL, "save": SAVE}.get(event["kind"], SHOT)


def test_save_between_actions_and_legacy_match():
    game = new("Qatar", 77)
    play(game, 17)
    assert game["live"]["field"]
    continued = json.loads(json.dumps(game))
    play(continued)
    quick = new("Qatar", 77)
    play(quick)
    assert continued["results"] == quick["results"]
    classic = new("Qatar", 77, "classic")
    legacy = new("Qatar", 77)
    del legacy["engine"]
    play(classic)
    play(legacy)
    assert classic["results"] == legacy["results"]
    assert "track" not in legacy["results"][0]


def test_personal_orders_affect_play_and_are_validated():
    g = new("Qatar", 18)
    squad = g["states"]["Qatar"]
    coach = Lineup.model_validate(squad)
    coach.orders = {squad["xi"][-1]: "run"}
    coach.apply(g, "Qatar")
    assert squad["orders"][str(squad["xi"][-1])] == "run"
    coach.orders = {999: "press"}
    with pytest.raises(ValueError):
        coach.apply(g, "Qatar")
    play(g)
    normal = new("Qatar", 18)
    play(normal)
    assert g["results"][0]["track"] != normal["results"][0]["track"]


def test_press_conference_once_per_team_per_match():
    g = new("Qatar", 14)
    play(g)
    before = g["states"]["Qatar"]["morale"]
    interview(g, "Qatar", 1, "credit")
    assert g["states"]["Qatar"]["morale"] == before + 2
    with pytest.raises(ValueError):
        interview(g, "Qatar", 1, "blame")
    with pytest.raises(ValueError):
        interview(g, "England", 1, "credit")
    assert g["interviews"] == {"1/Qatar": "credit"}


def test_shootout_film_separate_from_regulation_goals():
    from random import Random

    from src.match import shootout
    from src.simulation.spatial import CONVERTED, MISSED, PENALTY_SETUP, penalties
    from src.tournament import start

    g = new("Qatar", 9)
    start(g)
    m = g["live"]
    sides = [g["states"][t] for t in m["teams"]]
    m["minute"] = 120
    shootout(m, sides, Random(11))
    penalties(m, sides)
    film = frames(m)
    assert m["score"] == [0, 0]
    assert sum(m["pens"]) == sum(f[3] == CONVERTED for f in film)
    for event in m["events"]:
        if "frame" in event:
            index = event["frame"]
            assert film[index - 1][3] == PENALTY_SETUP
            assert film[index][3] == (CONVERTED if event["kind"] == "converted" else MISSED)
