"""Minute transitions. Reuse the same simulation for live play, CLI and fast forward."""

from random import Random

from src.coaching import adjust_mood, coach
from src.match import automatic_sub, foul, record, shootout, strength
from src.squads import CATALOG, slots


def clamp(x, a, b):
    return max(a, min(b, x))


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


def shot(m, i, s, lines, rng, penalty, corner, joined=False, free=False):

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
    keeper, defense, *_ = lines[1 - i]
    quality = (players[p]["rating"] - defense) * 0.0018 + (80 - keeper) * 0.001
    spatial = Random(m["seed"] ^ 0x781)
    x, y = position(m, i, "attack")
    if penalty:
        x, y = 94, 34
    elif free:
        x, y = spatial.randint(75, 87), spatial.randint(22, 46)
    elif corner:
        x, y = spatial.randint(93, 100), spatial.randint(27, 41)
    else:
        x, y = spatial.randint(78, 100), round(34 + (y - 34) * 0.6, 1)
    danger = 0.193 - (100 - x) * 0.005 - abs(y - 34) * 0.004
    xg = (
        0.76
        if penalty
        else 0.07
        if free
        else clamp(danger + quality - (0.06 if corner else 0), 0.025, 0.34)
    )
    if p == s["xi"][0]:
        xg = 0.10
    xg = round(xg, 3)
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
    context = (
        "penalty" if penalty else "keeper" if p == s["xi"][0] else "corner" if corner else "play"
    )
    if free:
        context = "free"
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
            shot(m, i, s, lines, rng, False, True, joined)
    elif rng.random() < 0.215 + 0.04 * other["press"]:
        foul(m, 1 - i, squads[1 - i], rng)
        if phase == "attack" and rng.random() < 0.055:
            record(m, i, "penalty", s["penalty"])
            shot(m, i, s, lines, rng, True, False)
        elif phase == "attack" and rng.random() < 0.22:
            record(m, i, "free", s["setpiece"])
            shot(m, i, s, lines, rng, False, False, free=True)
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
                shot(m, i, s, lines, rng, False, False)
            elif rng.random() < 0.2:
                record(m, i, "offside")
    m["owner"] = 1 - i
    m["phase"] = "build"


LIMITS = (45, 90, 105, 120)


def lost_time(m):
    period = m["period"]
    start = LIMITS[period - 1] if period else 0
    weights = {"goal": 30, "own": 30, "injury": 65, "sub": 16, "var": 60, "red": 50, "penalty": 35}
    seconds = sum(weights.get(e["kind"], 0) for e in m["events"] if e["minute"] > start)
    return min(7 if period < 2 else 3, 1 + seconds // 60)


def advance(m, states, managed, steps=160, stop_at_half=False):
    squads = [states[t] for t in m["teams"]]
    rng = Random(m["seed"])
    m["width"] = [s["tactic"]["width"] for s in squads]
    m["halftime"] = False
    for _ in range(steps):
        limit = LIMITS[m["period"]]
        if m["minute"] == limit:
            m["added"] += 1
        else:
            m["added"] = 0
            m["minute"] += 1
        n = m["minute"]
        for i, s in enumerate(squads):
            if m["teams"][i] not in managed and not m["added"]:
                if n in (15, 35, 46, 55, 65, 70, 75, 80, 85, 91, 100, 106, 112, 117) or (
                    n > 45
                    and m["events"]
                    and m["events"][-1]["kind"] in ("goal", "own")
                    and m["events"][-1]["minute"] == n - 1
                ):
                    plan = coach(m, i, squads)
                    if plan:
                        record(m, i, "plan", plan=plan)
                if n in (58, 66, 74, 81, 104):
                    automatic_sub(m, i, s)
                    m.pop("lines", None)
            drain = 0.325 + 0.052 * s["tactic"]["tempo"] + 0.064 * s["tactic"]["press"]
            drain += 0.058 * (m["weather"]["kind"] == "hot") + 0.035 * (m["talks"][i] == "push")
            for p in s["xi"]:
                if p is not None:
                    s["energy"][p] = max(0, s["energy"][p] - drain)
            if rng.random() < (0.0025 if m["weather"]["kind"] == "rain" else 0.0019):
                p = rng.choice([p for p in s["xi"][1:] if p is not None])
                if p not in m["hurt"][i]:
                    m["hurt"][i].append(p)
                    s["energy"][p] = max(0, s["energy"][p] - 40)
                    record(m, i, "injury", p)
        if n % 5 == 1 or "lines" not in m:
            m["lines"] = [strength(t, s) for t, s in zip(m["teams"], squads)]
        minute(m, squads, m["lines"], rng)
        adjust_mood(m)
        if n == limit and not m["added"]:
            m["allowance"] = lost_time(m)
            record(m, 0, "added", minutes=m["allowance"])
        elif n == limit and m["added"] >= m["allowance"]:
            if n == 45:
                record(m, 0, "half")
                m["halftime"] = stop_at_half
                for i, t in enumerate(m["teams"]):
                    if t not in managed:
                        m["talks"][i] = "push" if m["score"][i] < m["score"][1 - i] else "focus"
            elif n == 90 and not m["group"] and m["score"][0] == m["score"][1]:
                record(m, 0, "extra")
            elif n in (90, 120):
                if n == 120 and m["score"][0] == m["score"][1]:
                    shootout(m, squads, rng)
                scores = m["pens"] or m["score"]
                if scores[0] != scores[1]:
                    m["winner"] = m["teams"][int(scores[0] < scores[1])]
                record(m, 0, "end")
                return True
            else:
                record(m, 0, "switch")
            m["period"] += 1
            m["owner"], m["phase"] = m["period"] % 2, "build"
        m["seed"] = rng.getrandbits(52)
        rng.seed(m["seed"])
        if m["halftime"]:
            return False
    return False
