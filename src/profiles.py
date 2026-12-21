"""Deterministic game estimates for the 2022 squad list. No network or future results."""

import json
from datetime import date
from math import log10
from pathlib import Path
from statistics import mean, median

ROOT = Path(__file__).resolve().parents[1] / "data/2022"
POSITIONS = {
    "Goalkeeper": "GK",
    "Centre-Back": "CB",
    "Left-Back": "LB",
    "Right-Back": "RB",
    "Defensive Midfield": "CDM",
    "Central Midfield": "CM",
    "Attacking Midfield": "CAM",
    "Left Midfield": "LM",
    "Right Midfield": "RM",
    "Left Winger": "LW",
    "Right Winger": "RW",
    "Centre-Forward": "ST",
    "Second Striker": "SS",
}
DEFAULTS = {"GK": "GK", "DF": "CB", "MF": "CM", "FW": "ST"}
# Role priors, in points relative to a player's level. No tracking data in this source.
SKILLS = "pass vision finish distance dribble tackle header discipline reflex strength speed stamina".split()
OFFSETS = {
    "GK": (-19, -24, -53, -52, -41, -47, -34, 5, 1, 1, -26, -28),
    "CB": (-8, -14, -32, -24, -19, 3, 2, -3, -63, 5, -10, -3),
    "LB": (-1, -6, -21, -13, -3, 0, -13, -1, -64, -6, 5, 4),
    "CDM": (1, 0, -19, -6, -4, 2, -5, -4, -65, 0, -6, 4),
    "CM": (3, 3, -10, -3, 0, -7, -13, 0, -65, -5, -4, 4),
    "CAM": (2, 4, -4, 0, 4, -26, -19, 1, -65, -10, 0, -3),
    "LW": (-2, 0, -3, -4, 4, -35, -16, 1, -66, -12, 6, -3),
    "SS": (0, 1, 1, 0, 3, -37, -11, 0, -66, -6, 2, -4),
    "ST": (-9, -7, 4, -3, -2, -39, 0, 0, -66, 1, 0, -5),
}
# Editorial calibration, keyed by tournament squad number (including veterans).
SPECIAL = {
    ("Argentina", 10): (
        93,
        dict(pass_=92, vision=96, dribble=96, finish=94, distance=93, speed=81, stamina=72),
    ),
    ("Argentina", 22): (85, dict(finish=89)),
    ("Argentina", 11): (84, dict(vision=90, dribble=89)),
    ("Argentina", 23): (84, dict(reflex=87)),
    ("Portugal", 7): (88, dict(header=94, finish=92, speed=80, stamina=73)),
    ("Brazil", 10): (91, dict(dribble=95, vision=93, finish=89)),
    ("Brazil", 20): (86, dict(speed=96, dribble=92)),
    ("France", 10): (92, dict(speed=97, dribble=93, finish=94)),
    ("France", 19): (91, dict(finish=93, vision=88)),
    ("France", 9): (82, dict(header=91, strength=89, speed=55)),
    ("Croatia", 10): (88, dict(pass_=93, vision=94, dribble=89)),
    ("Belgium", 7): (91, dict(pass_=96, vision=97, distance=93)),
    ("Belgium", 1): (90, dict(reflex=94)),
    ("England", 9): (90, dict(finish=95, vision=86, speed=72)),
    ("Poland", 9): (91, dict(finish=96, header=91)),
    ("Germany", 1): (89, dict(reflex=90, pass_=81)),
    ("Netherlands", 4): (90, dict(tackle=93, header=92, strength=94)),
    ("Costa_Rica", 1): (85, dict(reflex=91)),
    ("Qatar", 11): (74, dict(dribble=80)),
    ("Qatar", 19): (73, dict(finish=79)),
    ("Saudi_Arabia", 10): (75, dict(dribble=81)),
}
# A weighted average for lineup comparisons and positional suitability.
WEIGHTS = {
    "G": {"reflex": 7, "strength": 1, "pass": 1},
    "D": {"tackle": 5, "header": 2, "strength": 2, "speed": 1, "pass": 1},
    "M": {"pass": 3, "vision": 2, "dribble": 2, "stamina": 2, "tackle": 1, "distance": 1},
    "F": {"finish": 4, "dribble": 2, "speed": 1, "header": 1, "distance": 1, "vision": 1},
}


def ability(skills, role):
    weights = WEIGHTS[role]
    return round(sum(skills[k] * w for k, w in weights.items()) / sum(weights.values()))


def skill(player, key):
    return player["skills"][key] if "skills" in player else player["rating"]


def clamp(x, low, high):
    return max(low, min(high, x))


def estimate(team, p, market, fallback):
    age = (date(2022, 11, 20) - date.fromisoformat(p["birth"])).days / 365.2425
    pos = POSITIONS.get(market.get("position"), DEFAULTS[p["position"]])
    # Some archive profiles have changed position since the World Cup.
    pos = {
        ("Argentina", 10): "RW",
        ("Portugal", 7): "ST",
        ("France", 10): "ST",
        ("Brazil", 10): "CAM",
        ("France", 11): "RW",
        ("Portugal", 23): "CM",
        ("Spain", 6): "CM",
        ("South_Korea", 16): "ST",
        ("Brazil", 11): "RW",
        ("Brazil", 2): "RB",
        ("England", 22): "CM",
        ("Argentina", 16): "CAM",
        ("Argentina", 17): "CAM",
        ("Qatar", 17): "RB",
        ("Qatar", 13): "RB",
        ("Iran", 25): "LB",
    }.get((team, p["number"]), pos)
    role = (
        "G"
        if pos == "GK"
        else "D"
        if pos in ("LB", "RB", "CB")
        else "F"
        if pos in ("ST", "SS", "LW", "RW")
        else "M"
    )
    stats = market.get("season", {})
    minutes = stats.get("minutes_played", 0)

    # Shrink per-90 rates to the role baseline by adding 900 neutral minutes.
    def delta(k, prior):
        return (90 * stats.get(k, 0) - minutes * prior) / (minutes + 900)

    age_bonus = clamp((age - 26) * 0.63, -3, 5)
    value = market.get("value")
    level = 68 + 9 * log10(value / 1e6) + age_bonus if value else fallback
    if value and role == "G":
        level += 3
    if minutes:
        level += clamp((minutes - 1800) / 1200, -1.5, 2)
    level, edits = SPECIAL.get((team, p["number"]), (clamp(level, 60, 86), {}))
    offsets = OFFSETS[{"RB": "LB", "RM": "LW", "LM": "LW", "RW": "LW"}.get(pos, pos)]
    scores = {k: level + v for k, v in zip(SKILLS, offsets, strict=True)}
    height = market.get("height") or 181
    scores["header"] += (height - 181) * 0.52
    scores["strength"] += (height - 181) * 0.39
    scores["speed"] -= max(0, age - 28) * 1.45 + (height - 181) * 0.26
    scores["stamina"] += clamp(minutes / 650, 0, 5) - max(0, age - 30) * 1.35
    scores["discipline"] -= clamp(
        34 * (delta("yellow_cards", 0.15) + 3 * delta("red_cards", 0.008)), -7, 18
    )
    goals = clamp(delta("goals", {"G": 0, "D": 0.04, "M": 0.12, "F": 0.32}[role]) * 18, -6, 8)
    assists = clamp(delta("assists", {"G": 0, "D": 0.06, "M": 0.14, "F": 0.16}[role]) * 20, -5, 7)
    scores["finish"] += goals
    scores["distance"] += goals * 0.55
    scores["vision"] += assists
    scores["pass"] += assists * 0.7
    scores.update({key.rstrip("_"): v for key, v in edits.items()})
    skills = {k: round(clamp(v, 5, 99)) for k, v in scores.items()}
    # Gameplay archetypes and temperament are estimates, not biographical claims.
    style = (
        "keeper"
        if role == "G"
        else "creator"
        if skills["vision"] >= 90 and skills["dribble"] < 94
        else "dribbler"
        if skills["dribble"] >= 93 and skills["speed"] < 92
        else "runner"
        if skills["speed"] >= 87 and role in "MF"
        else "target"
        if role == "F" and skills["header"] >= 82
        else "creator"
        if role == "M" and skills["pass"] >= 80
        else "dribbler"
        if role == "F" and skills["dribble"] >= 80
        else "stopper"
        if role == "D"
        else "balanced"
    )
    traits = dict(
        leadership=round(
            clamp(53 + 1.6 * (age - 20) + minutes / 220 + (0.1 * skills["vision"]), 38, 96)
        ),
        composure=round(clamp(level + age_bonus + (skills["discipline"] - 75) * 0.18, 42, 98)),
        aggression=round(
            clamp(67 + (76 - skills["discipline"]) * 0.9 + (6 if role == "D" else 0), 32, 95)
        ),
        consistency=round(clamp(59 + minutes / 135 + age_bonus, 43, 94)),
    )
    return dict(
        **p,
        style=style,
        traits=traits,
        pos=pos,
        role=role,
        skills=skills,
        rating=ability(skills, role),
        market=market,
        adjusted=bool(edits),
    )


def build(names, teams):
    rosters = json.loads((ROOT / "rosters.json").read_text())
    market = json.loads((ROOT / "market.json").read_text())
    catalog = {}
    for team in teams:
        players = rosters[team]
        # The fallback does not treat an unlisted player as a zero-value player.
        base = median(
            [
                clamp(68 + 9 * log10(market[p["id"]]["value"] / 1e6), 62, 82)
                for p in players
                if "value" in market.get(p["id"], {})
            ]
            or [70]
        )
        roster = [estimate(team, p, market.get(p["id"], {}), base) for p in players]
        catalog[team] = dict(
            name=names[team],
            flag=teams[team].flag.split("/")[-1],
            players=roster,
            rating=round(mean(sorted((p["rating"] for p in roster), reverse=True)[:11]), 1),
        )
    return catalog
