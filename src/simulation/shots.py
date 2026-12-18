"""Shot selection, expected goals, VAR and reactions to late goals."""

from random import Random

from src.match import record
from src.simulation import clamp
from src.squads import CATALOG, slots


def check_goal(m, i, p, rng, corner):
    # An attacking foul or offside wipes out the attempt as well as the provisional goal.
    if rng.random() >= 0.055:
        return True
    reason = "foul" if corner else "offside"
    record(m, i, "var", p, reason=reason)
    if rng.random() < 0.28:
        record(m, i, "disallowed", p, reason=reason)
        return False
    record(m, i, "confirmed", p, reason=reason)
    return True


def reaction(m, i, rng):
    if (
        m["group"]
        or not (81 <= m["minute"] <= 90 or 111 <= m["minute"] <= 120)
        or m["score"][i] - m["score"][1 - i] != 1
    ):
        return
    if rng.random() < 0.30:
        record(m, 1 - i, rng.choice(["coach", "bench"]))


def position(m, side, phase):
    # Pitch in metres, all attacks normalised left to right. Keep spatial sampling
    # independent of football draws so replay and simulation follow the same path.
    r = Random(m["seed"] ^ 0xA219)
    if phase == "corner":
        return [104, r.choice([1, 67])]
    x = r.uniform(56, 88) if phase == "attack" else r.uniform(20, 62)
    width = m["width"][side]
    y = 34 + r.choice([-1, 1]) * r.uniform(2 + max(0, width) * 12, 26 + width * 6)
    return [round(x, 1), round(y, 1)]


def shot_position(m, side, context):
    spatial = Random(m["seed"] ^ 0x781)
    if context == "penalty":
        return 94, 34
    if context == "free":
        return spatial.randint(75, 87), spatial.randint(22, 46)
    if context in ("corner", "keeper"):
        return spatial.randint(93, 100), spatial.randint(27, 41)
    _, y = position(m, side, "attack")
    return spatial.randint(78, 100), round(34 + (y - 34) * 0.6, 1)


def expected_goals(x, y, context, rating, defense, keeper):
    if context == "penalty":
        return 0.76
    if context == "free":
        return 0.07
    if context == "keeper":
        return 0.10
    quality = (rating - defense) * 0.0018 + (80 - keeper) * 0.001
    danger = 0.193 - (100 - x) * 0.005 - abs(y - 34) * 0.004
    probability = danger + quality - (0.06 if context == "corner" else 0)
    return round(clamp(probability, 0.025, 0.34), 3)


def shot(m, i, s, lines, rng, *, penalty=False, corner=False, joined=False, free=False):
    stat = m["stats"][i]
    players = CATALOG[m["teams"][i]]["players"]
    options = [
        (p, {"D": 1, "M": 3, "F": 8}[r])
        for p, r in zip(s["xi"][1:], slots(s["formation"])[1:])
        if p is not None and players[p]["role"] != "G" and not (corner and p == s["setpiece"])
    ]
    if joined:
        options.append((s["xi"][0], 5))
    p = (
        s["penalty"]
        if penalty
        else s["setpiece"]
        if free
        else rng.choices([p for p, w in options], weights=[w for p, w in options])[0]
    )
    context = (
        "penalty" if penalty else "keeper" if p == s["xi"][0] else "corner" if corner else "play"
    )
    if free:
        context = "free"
    x, y = shot_position(m, i, context)
    keeper, defense, *_ = lines[1 - i]
    xg = expected_goals(x, y, context, players[p]["rating"], defense, keeper)
    location = dict(x=x, y=y, xg=xg)
    draw = rng.random()
    # Cosmetic and review draws use an independent stream, so a change of wording
    # or the addition of a bench reaction cannot influence the next possession.
    detail = Random(m["seed"] ^ 0xC071E7)
    if draw < xg and not penalty and not free and not check_goal(m, i, p, detail, corner):
        return
    m["touches"].append([i, x, y])
    stat["shots"] += 1
    stat["xg"] = round(stat["xg"] + xg, 3)
    if draw < xg:
        stat["onTarget"] += 1
        assist = None
        if not penalty and not free and rng.random() < 0.76:
            assist = s["setpiece"] if corner else rng.choice([j for j, w in options if j != p])
        record(m, i, "goal", p, assist, context=context, **location)
        reaction(m, i, detail)
    elif draw < (0.92 if penalty else 0.35 + xg * 0.35):
        stat["onTarget"] += 1
        kind = "clearance" if not penalty and detail.random() < 0.035 else "save"
        record(m, i, kind, p, context=context, **location)
    else:
        record(
            m, i, "woodwork" if detail.random() < 0.045 else "wide", p, context=context, **location
        )
