"""Attack progression and decisions on fouls and set pieces."""

from random import Random

from src.match import foul, record
from src.simulation import clamp
from src.simulation.clock import lost_time
from src.simulation.shots import position, reaction, shot


def keeper_forward(m, i, rng):
    """One goal down on the last corner, including the end of extra time."""
    if m["minute"] not in (89, 90, 119, 120) or m["score"][1 - i] - m["score"][i] != 1:
        return False
    if "allowance" in m:
        if m["minute"] not in (90, 120):
            return False
        remaining = m["allowance"] - m["added"] if m["added"] else lost_time(m)
        if remaining >= 2:
            return False
    return rng.random() < (0.25 if m["group"] else 0.80)


def minute(m, squads, lines, rng):
    i = m["owner"]
    s = squads[i]
    tac = s["tactic"]
    other = squads[1 - i]["tactic"]
    _, _, mid, attack = lines[i]
    _, defense, oppmid, _ = lines[1 - i]
    mood = (m["spirit"][i] - m["spirit"][1 - i]) * 0.045
    chemistry = (m["chemistry"][i] - m["chemistry"][1 - i]) * 0.055
    mid += mood + chemistry
    attack += mood + chemistry * 0.5
    weather = m["weather"]["kind"]
    if m["talks"][i] == "push":
        attack += 3
    if m["talks"][1 - i] == "focus":
        defense += 3
    if m["talks"][1 - i] == "push":
        defense -= 2
    if weather == "wind" and tac["passing"] == 1:
        mid -= 5
    if weather == "rain":
        mid -= 2
    m["stats"][i]["possession"] += 1
    phase = m["phase"]
    m["touches"].append([i, *position(m, i, phase)])
    if phase in ("corner", "attack") and Random(m["seed"] ^ 0xACCD).random() < (
        0.0038 if weather == "rain" else 0.0022
    ):
        defenders = [p for p in squads[1 - i]["xi"][1:6] if p is not None]
        if defenders:
            record(m, i, "own", rng.choice(defenders), x=100, y=rng.randint(30, 38))
            reaction(m, i, rng)
            m["owner"], m["phase"] = 1 - i, "build"
            return
    if phase == "corner":
        m["stats"][i]["corners"] += 1
        joined = keeper_forward(m, i, rng)
        if joined:
            record(m, i, "forward", s["xi"][0])
        record(m, i, "corner", s["setpiece"])
        if rng.random() < 0.39:
            shot(m, i, s, lines, rng, corner=True, joined=joined)
    elif rng.random() < 0.215 + 0.04 * other["press"]:
        foul(m, 1 - i, squads[1 - i], rng)
        if phase == "attack" and rng.random() < 0.055:
            record(m, i, "penalty", s["penalty"])
            shot(m, i, s, lines, rng, penalty=True)
        elif phase == "attack" and rng.random() < 0.22:
            record(m, i, "free", s["setpiece"])
            shot(m, i, s, lines, rng, free=True)
        elif rng.random() < 0.5:
            m["phase"] = "attack"
            return
    else:
        direct = tac["passing"]
        progress = (
            0.53
            + 0.009 * (mid - oppmid)
            + 0.048 * tac["tempo"]
            - 0.045 * other["press"]
            - 0.03 * other["line"]
        )
        finish = (
            0.49
            + 0.009 * (attack - defense)
            + 0.05 * (tac["style"] + other["style"])
            + 0.035 * other["line"]
        )
        finish += 0.027 * direct * other["press"] + 0.019 * tac["width"] * (
            int(squads[1 - i]["formation"][0]) - 4
        )
        if phase == "build" and rng.random() < clamp(progress - 0.04 * direct, 0.15, 0.86):
            m["phase"] = "attack"
            return
        if phase == "attack" or rng.random() < 0.30 + 0.1 * direct:
            roll = rng.random()
            if roll < 0.15 + 0.04 * tac["width"]:
                m["phase"] = "corner"
                return
            if roll < clamp(finish + 0.15, 0.23, 0.91):
                shot(m, i, s, lines, rng)
            elif rng.random() < 0.2:
                record(m, i, "offside")
    m["owner"] = 1 - i
    m["phase"] = "build"
