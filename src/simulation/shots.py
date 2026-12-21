"""Shot selection, expected goals, VAR and reactions to late goals."""

from random import Random

from src.match import record
from src.profiles import skill
from src.simulation import clamp
from src.squads import roster, slots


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
        return round(clamp(0.76 + (rating - keeper) * 0.003, 0.58, 0.90), 3)
    if context == "free":
        return round(clamp(0.07 + (rating - keeper) * 0.0015, 0.025, 0.14), 3)
    if context == "keeper":
        return 0.10
    quality = (rating - defense) * 0.0018 + (80 - keeper) * 0.001
    danger = 0.193 - (100 - x) * 0.005 - abs(y - 34) * 0.004
    probability = danger + quality - (0.06 if context == "corner" else 0)
    return round(clamp(probability, 0.025, 0.34), 3)


def shot(
    m, i, s, lines, rng, *, penalty=False, corner=False, joined=False, free=False, attempt=None
):
    stat = m["stats"][i]
    players = roster(m["teams"][i], s)
    options = [
        (
            p,
            ({"D": 4, "M": 2, "F": 6} if corner else {"D": 1, "M": 3, "F": 8})[r]
            * (skill(players[p], "header" if corner else "finish") / 76) ** 2,
        )
        for p, r in zip(s["xi"][1:], slots(s["formation"])[1:])
        if p is not None and players[p]["role"] != "G" and not (corner and p == s["setpiece"])
    ]
    if joined:
        options.append((s["xi"][0], 5))
    p = (
        attempt["player"]
        if attempt
        else (
            s["penalty"]
            if penalty
            else s["setpiece"]
            if free
            else rng.choices([p for p, w in options], weights=[w for p, w in options])[0]
        )
    )
    context = (
        "penalty" if penalty else "keeper" if p == s["xi"][0] else "corner" if corner else "play"
    )
    if free:
        context = "free"
    x, y = attempt["point"] if attempt else shot_position(m, i, context)
    keeper, defense, *_ = lines[1 - i]
    shooter = players[p]
    shape = m.get("shape", [{}, {}])[1 - i]
    setup = {}
    if attempt:
        if attempt.get("receive"):
            setup["receive"] = attempt["receive"]
        defense += attempt["pressure"]
    elif context == "play":
        motion = Random(m["seed"] ^ 0xBA11)
        pressure = shape.get("press", 0)
        control = (skill(shooter, "dribble") + skill(shooter, "speed")) / 2
        # A first-time finish or a run into space, with the point of contact saved for replay.
        if motion.random() > clamp(
            0.18 + 0.09 * pressure + 0.008 * (defense - control), 0.07, 0.42
        ):
            run = clamp(motion.uniform(5, 10) + 0.08 * (control - defense) - pressure, 3, 12)
            x = round(min(x + run * 0.24, 100), 1)
            y = round(y + (34 - y) * 0.12, 1)
            setup["receive"] = [
                round(x - run, 1),
                round(y + (1 if y >= 34 else -1) * run * motion.uniform(0.25, 0.68), 1),
            ]
    if corner:
        quality = skill(shooter, "header")
    elif free:
        quality = 0.65 * skill(shooter, "distance") + 0.35 * skill(shooter, "pass")
    else:
        quality = skill(shooter, "distance" if x < 87 else "finish")
    if attempt and attempt.get("rushed"):
        quality += (shooter["traits"]["composure"] - 75) * 0.3
    xg = expected_goals(x, y, context, quality, defense, keeper)
    if attempt:
        setup["frame"] = attempt["frame"]
        if attempt.get("combo"):
            setup["combo"] = attempt["combo"]
        if context == "play":
            xg = round(clamp(xg + 0.023, 0.025, 0.36), 3)
    location = dict(x=x, y=y, xg=xg, shape=shape, **setup)
    draw = rng.random()
    # Cosmetic and review draws use an independent stream, so a change of wording
    # or the addition of a bench reaction cannot influence the next possession.
    detail = Random(m["seed"] ^ 0xC071E7)
    if draw < xg and not penalty and not free and not check_goal(m, i, p, detail, corner):
        return
    if "receive" in setup:
        m["touches"].append([i, *setup["receive"]])
    m["touches"].append([i, x, y])
    stat["shots"] += 1
    stat["xg"] = round(stat["xg"] + xg, 3)
    if draw < xg:
        stat["onTarget"] += 1
        assist = None
        if attempt:
            assist = attempt.get("assist")
        elif not penalty and not free and rng.random() < 0.76:
            passers = [j for j, w in options if j != p]
            assist = (
                s["setpiece"]
                if corner
                else rng.choices(
                    passers, weights=[skill(players[j], "vision") ** 3 for j in passers]
                )[0]
            )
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
