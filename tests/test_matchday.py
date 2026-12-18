import re
from random import Random

import pytest

from src.match import kickoff, shootout, strength
from src.match_event_generator import keeper_forward, reaction
from src.schedule import fixtures
from src.simulation.possession import minute as simulate_minute
from src.squads import CATALOG, assign, choose, field_players, fresh
from src.tournament import awards, finish, new, start


def test_names_and_inflection():
    for team in CATALOG.values():
        roster = team["players"]
        assert len({p["ru"]["short"] for p in roster}) == len(roster)
        for p in roster:
            assert p["name"] and p["short"]
            for key in ("name", "short", "genitive"):
                assert re.fullmatch(r"[А-Яа-яёЁ .’\-]+", p["ru"][key])
    assert (
        next(p for p in CATALOG["England"]["players"] if p["number"] == 9)["ru"]["genitive"]
        == "Кейна"
    )
    assert (
        next(p for p in CATALOG["Argentina"]["players"] if p["number"] == 10)["ru"]["genitive"]
        == "Месси"
    )
    assert (
        next(p for p in CATALOG["Argentina"]["players"] if p["number"] == 11)["ru"]["genitive"]
        == "Ди Марии"
    )
    assert (
        next(p for p in CATALOG["Germany"]["players"] if p["number"] == 22)["ru"]["genitive"]
        == "тер Штегена"
    )


def test_standards_and_old_saves():
    for team in CATALOG:
        s = fresh(team)
        eligible = field_players(team, s["xi"])
        for key in ("penalty", "setpiece"):
            assert s[key] in eligible
            s[key] = s["xi"][0]
            roles = {k: s[k] for k in ("captain", "penalty", "setpiece")}
            with pytest.raises(ValueError):
                choose(team, s, s["formation"], s["xi"], s["tactic"], roles)
            assign(team, s)
            assert s[key] in eligible


def test_keeper_may_only_join_when_one_behind_in_last_two_minutes():
    m = kickoff(fixtures()[0], 42)
    for minute in range(1, 121):
        m["minute"] = minute
        for score in ([0, 0], [1, 0], [0, 2], [0, 1]):
            m["score"] = score
            assert keeper_forward(m, 0, Random(1)) == (
                minute in (89, 90, 119, 120) and score == [0, 1]
            )


def test_keeper_equaliser_and_emotions():
    game = new(None, 101)
    finish(game)
    # Isolate the last corner from unrelated changes to the strength of the teams.
    scenario = new(None, 10)
    start(scenario)
    equaliser = scenario["live"]
    sides = [scenario["states"][team] for team in equaliser["teams"]]
    lines = [strength(t, s) for t, s in zip(equaliser["teams"], sides, strict=True)]
    equaliser.update(
        minute=90,
        added=5,
        allowance=5,
        group=None,
        phase="corner",
        owner=0,
        score=[0, 1],
        width=[0, 0],
        seed=333,
    )
    simulate_minute(equaliser, sides, lines, Random(333))
    assert equaliser["score"] == [1, 1]
    events = equaliser["events"]
    index = next(
        i for i, e in enumerate(events) if e.get("context") == "keeper" and e["kind"] == "goal"
    )
    goal = events[index]
    assert (goal["minute"], goal["added"]) == (90, 5)
    assert [e["kind"] for e in events[index - 2 : index]] == ["forward", "corner"]
    assert CATALOG[equaliser["teams"][goal["side"]]]["players"][goal["player"]]["role"] == "G"
    for m in game["results"]:
        for e in m["events"]:
            if e["kind"] in ("penalty", "corner"):
                assert CATALOG[m["teams"][e["side"]]]["players"][e["player"]]["role"] != "G"
    for minute, group, score, expected in [
        (84, None, [1, 0], True),
        (84, "C", [1, 0], False),
        (91, None, [1, 0], False),
        (119, None, [2, 0], False),
    ]:
        m = dict(minute=minute, group=group, score=score, events=[])
        reaction(m, 0, Random(1))
        assert bool(m["events"]) == expected
        if expected:
            assert m["events"][0]["side"] == 1


def test_review_does_not_create_phantom_goals():
    g = new(None, 25)
    finish(g)
    decisions = set()
    for m in g["results"]:
        for j, e in enumerate(m["events"]):
            if e["kind"] == "var":
                result = m["events"][j + 1]
                decisions.add(result["kind"])
                goal = m["events"][j + 2]
                assert (result["kind"] == "confirmed") == (
                    goal["kind"] == "goal" and goal["minute"] == e["minute"]
                )
        for i in [0, 1]:
            moments = [e for e in m["events"] if e["side"] == i]
            assert m["stats"][i]["shots"] == sum(
                e["kind"] in ("goal", "save", "wide", "clearance", "woodwork") for e in moments
            )
    assert decisions == {"confirmed", "disallowed"}
    assert sum(r["goals"] for r in awards(g)["ranking"]) == sum(
        e["kind"] == "goal" for m in g["results"] for e in m["events"]
    )


def test_shootout_uses_keeper_last():
    class SuddenDeath:
        kicks = 0

        def random(self):
            self.kicks += 1
            return float(self.kicks == 22)

    m = kickoff(fixtures()[0], 42)
    squads = [fresh(t) for t in m["teams"]]
    shootout(m, squads, SuddenDeath())
    for i, s in enumerate(squads):
        takers = [e["player"] for e in m["events"] if e["side"] == i]
        assert takers[-1] == s["xi"][0] and len(set(takers)) == 11
