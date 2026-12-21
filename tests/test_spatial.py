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
    # Pre-engine saves used the classic lineup selector.
    legacy = new("Qatar", 77, "classic")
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
    assert g["interviewEdition"] == ["1/Qatar"]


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


def test_separate_shapes_and_assignment_are_saved_and_used():
    from src.simulation.shape import anchors, plan

    g = new("Qatar", 83)
    s = g["states"]["Qatar"]
    slot = s["xi"][1]
    opponent = g["states"]["Ecuador"]["xi"][-1]
    coach = Lineup.model_validate(
        dict(
            s,
            board={
                "attack": dict(formation="4-3-3", points=anchors("4-3-3", True)),
                "defend": dict(formation="5-4-1", points=anchors("5-4-1", False)),
            },
            marking={slot: dict(target=opponent, mode="tight")},
        )
    )
    coach.board["attack"].points[1] = (58, 12)
    coach.apply(g, "Qatar")
    assert plan(s, True)[1] == [58, 12]
    assert plan(s, False)[1] == list(anchors("5-4-1", False)[1])
    assert s["marking"][str(slot)]["target"] == opponent
    plain = new("Qatar", 83)
    play(g, 14)
    play(plain, 14)
    assert frames(g["live"])[0][13:15] != frames(plain["live"])[0][13:15]
    resumed = json.loads(json.dumps(g))
    play(g)
    play(resumed)
    assert resumed["results"] == g["results"]
    assert s["board"]["attack"]["points"][1] == [58, 12]
    assert not s.get("marking")


def test_board_rejects_outside_positions_and_nonexistent_opponents():
    from src.simulation.shape import anchors

    g = new("Qatar", 19)
    s = g["states"]["Qatar"]
    coach = Lineup.model_validate(
        dict(s, board={"attack": dict(formation="4-4-2", points=anchors("4-4-2", True))})
    )
    coach.board["attack"].points[1] = (52, 75)
    with pytest.raises(ValueError, match="доске"):
        coach.apply(g, "Qatar")
    coach = Lineup.model_validate(dict(s, marking={s["xi"][2]: dict(target=81, mode="press")}))
    with pytest.raises(ValueError, match="опеку"):
        coach.apply(g, "Qatar")
    assert not s.get("board") and not s.get("marking")


@pytest.mark.parametrize("routine", ["near", "far", "short"])
def test_restart_instructions_match_the_recorded_ball(routine):
    from src.simulation.spatial import CROSS

    g = new("Qatar", 0)
    coach = Lineup.model_validate(g["states"]["Qatar"])
    coach.corner = routine
    coach.free = "layoff"
    coach.apply(g, "Qatar")
    play(g)
    m = g["results"][0]
    film = frames(m)
    deliveries = [
        (a, b)
        for a, b in zip(film, film[1:])
        if a[2] == 0 and a[3] == RESET and a[6] == 212 and b[3] in (CROSS, PASS)
    ]
    assert deliveries
    for start, end in deliveries:
        # The two corner flags have opposite y, y=68 in the middle (half metres).
        if routine == "short":
            assert end[3] == PASS and abs(end[7] - start[7]) <= 10
        else:
            assert end[3] == CROSS
            assert ((start[7] - 68) * (end[7] - 68) > 0) == (routine == "near")
    layoffs = [e for e in m["events"] if e["kind"] == "layoff" and not e["side"]]
    assert layoffs
    for e in layoffs:
        assert film[e["frame"]][3:6] == bytes((PASS, e["player"], e["other"]))


def test_rebounds_keep_the_ball_in_play_and_identify_the_new_carrier():
    from src.simulation.spatial import DEFLECT, RECOVER

    g = new("Qatar", 0)
    g["states"]["Qatar"].update(corner="short", free="layoff")
    play(g)
    m = g["results"][0]
    film = frames(m)
    rebounds = [e for e in m["events"] if e["kind"] == "rebound"]
    assert rebounds
    for e in rebounds:
        k = e["frame"]
        assert film[k - 1][3] == DEFLECT
        assert film[k][2:5] == bytes((e["side"], RECOVER, e["player"]))
        offset = 9 + 33 * e["side"]
        assert e["player"] in film[k][offset : offset + 33 : 3]


def test_natural_fullbacks_and_distinct_player_styles():
    from src.squads import CATALOG

    g = new(None, 10)
    players = CATALOG["Argentina"]["players"]
    xi = g["states"]["Argentina"]["xi"]
    assert [players[i]["pos"] for i in xi[1:5]] == ["LB", "CB", "CB", "RB"]
    assert next(p["style"] for p in players if p["short"] == "Messi") == "dribbler"
    assert (
        next(p["style"] for p in CATALOG["France"]["players"] if p["short"] == "Mbappé") == "runner"
    )
    for p in players:
        assert set(p["traits"]) == {"leadership", "composure", "consistency", "aggression"}
        assert all(1 <= n <= 99 for n in p["traits"].values())
