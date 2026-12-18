"""Boundary conditions that can be checked without simulating a whole cup."""

from random import Random

from src.match import kickoff, record
from src.schedule import fixtures
from src.simulation.clock import finish_minute, tick
from src.simulation.shots import expected_goals


def test_added_time_resets_at_the_next_period():
    m = kickoff(fixtures()[0], 42)
    m.update(minute=44, period=0, added=0, talks=["trust", "trust"])
    record(m, 0, "var")
    rng = Random(42)
    for added in (0, 1, 2):
        tick(m)
        assert (m["minute"], m["added"]) == (45, added)
        assert not finish_minute(m, [], m["teams"], rng, True)
    assert m["halftime"] and m["period"] == 1
    assert [e["kind"] for e in m["events"]] == ["var", "added", "half"]
    tick(m)
    assert (m["minute"], m["added"]) == (46, 0)


def test_same_location_different_kinds_of_shot():
    def probability(context):
        return expected_goals(94, 34, context, rating=80, defense=80, keeper=80)

    assert probability("play") == 0.163
    assert probability("corner") == 0.103
    assert probability("free") == 0.07
    assert probability("keeper") == 0.10
    assert probability("penalty") == 0.76
