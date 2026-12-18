"""Match preparation, tactical responses and persistent team psychology."""

from random import Random

TALKS = ("trust", "focus", "push")


def climate(seed, fixture):
    rng = Random(seed * 1000 + fixture["number"])
    weather = rng.choices(
        ["clear", "wind", "hot", "rain"], [56, 20, 20 if fixture["hour"] <= 18 else 3, 4]
    )[0]
    return dict(kind=weather, temp=rng.randint(30, 34) if weather == "hot" else rng.randint(21, 27))


def prepare(game):
    for fixture in game["pending"]:
        if "weather" not in fixture:
            fixture["weather"] = climate(game["seed"], fixture)
    for squad in game["states"].values():
        squad.setdefault("morale", 65)
        squad.setdefault("previous", [])
        squad.setdefault("talk", "trust")


def cohesion(s):
    if not s["previous"]:
        return 60
    return 40 + 5 * len(set(s["xi"]).intersection(s["previous"]))


def init_match(m, squads):
    m.setdefault("weather", dict(kind="clear", temp=24))
    m.setdefault("starting", [s["xi"][:] for s in squads])
    m.setdefault("chemistry", [cohesion(s) for s in squads])
    m.setdefault("baseMood", [s["morale"] for s in squads])
    m.setdefault("spirit", [s["morale"] for s in squads])
    m.setdefault("talks", [s["talk"] for s in squads])
    m.setdefault("touches", [])
    m.setdefault("added", 0)
    m.setdefault("period", sum(m["minute"] >= n for n in (45, 90, 105)))
    m.setdefault("allowance", 0)
    m.setdefault("halftime", False)


def speech(m, side, choice):
    if choice not in TALKS:
        raise ValueError("Выберите установку")
    if not m.get("halftime"):
        raise ValueError("Разговор доступен в перерыве")
    m["talks"][side] = choice
    m.pop("lines", None)


def adjust_mood(m):
    """Update confidence after play, without persisting game pressure as a player trait."""
    for side in (0, 1):
        diff = m["score"][side] - m["score"][1 - side]
        delta = diff * 8 - m["stats"][side]["red"] * 9
        if m["talks"][side] == "trust":
            delta += 6 if diff < 0 else 3
        m["spirit"][side] = min(99, max(15, m["baseMood"][side] + delta))


def recover_mood(s, m, i):
    win = m["winner"] == m["teams"][i]
    change = 7 if win else -6 if m["winner"] else 0
    s["morale"] = max(25, min(95, s["morale"] + change))
    s["previous"] = [p for p in m["starting"][i] if p is not None]
    s["talk"] = "trust"


def coach(m, i, squads):
    """Return a new game plan and its public explanation when the situation changes."""
    s = squads[i]
    n = m["minute"]
    margin = m["score"][i] - m["score"][1 - i]
    fitness = sum(s["energy"][p] for p in s["xi"] if p is not None) / (11 - s["xi"].count(None))
    if margin < 0 and n >= 52:
        mode = "chase"
        values = (1, 1 if fitness > 50 else 0, 1, 1, 1)
    elif margin > 0 and n >= 68:
        mode = "protect"
        values = (-1, 0, -1, -1, -1)
    elif s["xi"].count(None) > squads[1 - i]["xi"].count(None):
        mode = "compact"
        values = (-1, -1, 0, 1, -1)
    elif squads[1 - i]["tactic"]["press"] == 1:
        mode = "counter"
        values = (0, 0, 1, 1, 0)
    elif fitness < 50 or m["weather"]["kind"] == "hot" and n < 60:
        mode = "rest"
        values = (0, -1, -1, -1, 0)
    elif n >= 75 and not m["group"]:
        mode = "chase"
        values = (1, 1, 1, 1, 1)
    else:
        mode = "balance"
        values = (0, 0, 0, 0, 0)
    keys = ("style", "press", "tempo", "passing", "line")
    if all(s["tactic"][k] == v for k, v in zip(keys, values)):
        return None
    s["tactic"].update(zip(keys, values))
    return mode
