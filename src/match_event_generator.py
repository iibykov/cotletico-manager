"""Minute transitions. Reuse the same simulation for live play, CLI and fast forward."""

from random import Random

from src.match import automatic_sub, foul, record, shootout, strength
from src.squads import CATALOG, slots


def clamp(x, a, b):
    return max(a, min(b, x))


def keeper_forward(m, i, rng):
    """One goal down on the last corner, including the end of extra time."""
    if m["minute"] not in (89, 90, 119, 120) or m["score"][1 - i] - m["score"][i] != 1:
        return False
    return rng.random() < (0.25 if m["group"] else 0.80)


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


def shot(m, i, s, lines, rng, penalty, corner, joined=False):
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
        else rng.choices([p for p, w in options], weights=[w for p, w in options])[0]
    )
    keeper, defense, *_ = lines[1 - i]
    quality = (players[p]["rating"] - defense) * 0.0018 + (80 - keeper) * 0.001
    xg = (
        0.76
        if penalty
        else clamp(rng.uniform(0.028, 0.195) + quality - (0.02 if corner else 0), 0.02, 0.35)
    )
    if p == s["xi"][0]:
        xg = 0.10
    draw = rng.random()
    # Cosmetic and review draws use an independent stream, so a change of wording
    # or the addition of a bench reaction cannot influence the next possession.
    detail = Random(m["seed"] ^ 0xC071E7)
    if draw < xg and not penalty and not check_goal(m, i, p, detail, corner):
        return
    stat["shots"] += 1
    stat["xg"] = round(stat["xg"] + xg, 3)
    context = (
        "penalty" if penalty else "keeper" if p == s["xi"][0] else "corner" if corner else "play"
    )
    if draw < xg:
        stat["onTarget"] += 1
        assist = None
        if not penalty and rng.random() < 0.76:
            assist = s["setpiece"] if corner else rng.choice([j for j, w in options if j != p])
        record(m, i, "goal", p, assist, context=context)
        reaction(m, i, detail)
    elif draw < (0.92 if penalty else 0.35 + xg * 0.35):
        stat["onTarget"] += 1
        kind = "clearance" if not penalty and detail.random() < 0.035 else "save"
        record(m, i, kind, p, context=context)
    else:
        record(m, i, "woodwork" if detail.random() < 0.045 else "wide", p, context=context)


def minute(m, squads, lines, rng):
    i = m["owner"]
    s = squads[i]
    tac = s["tactic"]
    other = squads[1 - i]["tactic"]
    _, _, mid, attack = lines[i]
    _, defense, oppmid, _ = lines[1 - i]
    m["stats"][i]["possession"] += 1
    phase = m["phase"]
    if phase == "corner":
        m["stats"][i]["corners"] += 1
        joined = keeper_forward(m, i, rng)
        if joined:
            record(m, i, "forward", s["xi"][0])
        record(m, i, "corner", s["setpiece"])
        if rng.random() < 0.39:
            shot(m, i, s, lines, rng, False, True, joined)
    elif rng.random() < 0.215 + 0.04 * other["press"]:
        foul(m, 1 - i, squads[1 - i], rng)
        if phase == "attack" and rng.random() < 0.055:
            record(m, i, "penalty", s["penalty"])
            shot(m, i, s, lines, rng, True, False)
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
            0.54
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
                shot(m, i, s, lines, rng, False, False)
            elif rng.random() < 0.2:
                record(m, i, "offside")
    m["owner"] = 1 - i
    m["phase"] = "build"


def advance(m, states, managed, steps=120):
    squads = [states[t] for t in m["teams"]]
    rng = Random(m["seed"])
    for _ in range(steps):
        if m["minute"] % 5 == 0 or "lines" not in m:
            m["lines"] = [strength(t, s) for t, s in zip(m["teams"], squads)]
        m["minute"] += 1
        n = m["minute"]
        for i, s in enumerate(squads):
            if m["teams"][i] != managed and n in (58, 66, 74, 81, 104):
                automatic_sub(m, i, s)
            drain = 0.345 + 0.052 * s["tactic"]["tempo"] + 0.064 * s["tactic"]["press"]
            for p in s["xi"]:
                if p is not None:
                    s["energy"][p] = max(0, s["energy"][p] - drain)
            if rng.random() < 0.0019:
                p = rng.choice([p for p in s["xi"][1:] if p is not None])
                if p not in m["hurt"][i]:
                    m["hurt"][i].append(p)
                    s["energy"][p] = max(0, s["energy"][p] - 40)
                    record(m, i, "injury", p)
        minute(m, squads, m["lines"], rng)
        if n == 45:
            record(m, 0, "half")
        if n == 90 and not m["group"] and m["score"][0] == m["score"][1]:
            record(m, 0, "extra")
        elif n in (90, 120):
            if n == 120 and m["score"][0] == m["score"][1]:
                shootout(m, squads, rng)
            scores = m["pens"] or m["score"]
            if scores[0] != scores[1]:
                m["winner"] = m["teams"][int(scores[0] < scores[1])]
            record(m, 0, "end")
            return True
        # The next minute starts at a reproducible random boundary even after a reload.
        m["seed"] = rng.getrandbits(52)
        rng.seed(m["seed"])
    return False
