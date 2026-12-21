"""Successive actions in a fixed world. Team 0 attacks east, team 1 west.

Five decision windows per game minute. A window represents an action, not one
second. The compressed clock skips time between actions (and dead ball waits).
"""

from base64 import b64encode
from math import hypot

from src.match import foul, record
from src.simulation import clamp
from src.simulation.possession import keeper_forward
from src.simulation.shots import reaction, shot
from src.squads import roster, slots

# Wire layout, also in web/src/pitch/filmData.ts. 9 header bytes + 22 triples.
RESET, PASS, MISS, RUN, WON, LOST, SHOT, GOAL, SAVE, FOUL, CROSS, OFFSIDE = range(12)
PENALTY_SETUP, CONVERTED, MISSED, OWN_GOAL, DISALLOWED = range(12, 17)
NONE = 255


def orient(side, x):
    return 105 - x if side else x


def frame(m, sides, field, action, actor, target, x, y, loft=0):
    # A multiple of three bytes means individual base64 blocks concatenate exactly.
    data = bytearray(
        [
            m["minute"],
            m["added"],
            m["owner"],
            action,
            actor,
            target,
            round(2 * x) + 4,
            round(2 * y),
            loft,
        ]
    )
    for s, points in zip(sides, field["points"]):
        for p, (u, v) in zip(s["xi"], points):
            data.extend((NONE if p is None else p, round(u * 2), round(v * 2)))
    m["track"] += b64encode(data).decode()


def zones(s):
    result = []
    for role in "GDMF":
        count = slots(s["formation"]).count(role)
        for k in range(count):
            result.append((role, (k + 0.5) / count - 0.5))
    return result


def distance(a, b):
    return hypot(a[0] - b[0], a[1] - b[1])


def nearest(points, ids, ball):
    return min(ids, key=lambda j: distance(points[j], ball))


def kickoff(m, sides, layouts, active):
    points = [
        [
            [orient(i, {"G": 6, "D": 23, "M": 38, "F": 49}[role]), 34 + lane * 55]
            for role, lane in layout
        ]
        for i, layout in enumerate(layouts)
    ]
    side = m["owner"]
    j = nearest(points[side], active[side], (52, 34))
    for point in points[1 - side]:
        if distance(point, (52.5, 34)) < 9.15:
            point[0] = orient(1 - side, 43)
    points[side][j] = [52.5, 34]
    field = dict(points=points, carrier=j, period=m["period"], last=None, receive=None)
    m["field"] = field
    frame(m, sides, field, RESET, sides[side]["xi"][j], NONE, 52.5, 34)
    return field


def move(m, sides, field, layouts, active, players, ball, marker):
    """Move towards role targets, capped by individual speed and remaining energy."""
    bx, by = ball
    for i, s in enumerate(sides):
        own = m["owner"] == i
        tac = s["tactic"]
        progress = orient(i, bx)
        line = clamp(0.65 * progress + 3 + 4 * tac["line"], 9, 61)
        shift = (by - 34) * 0.37
        for j, (role, lane) in enumerate(layouts[i]):
            p = s["xi"][j]
            if p is None or own and j == field["carrier"]:
                continue
            u, v = field["points"][i][j]
            job = s.get("orders", {}).get(str(p))
            if role == "G":
                x = clamp(progress * 0.18 + 1.5, 2, 17)
                if progress < 18 and not own:
                    x = min(9, progress * 0.55)
                y = 34 + shift * 0.41
            else:
                y = 34 + lane * (54 + 7 * tac["width"] if own else 45) + shift
                if own:
                    x = {
                        "D": progress * 0.58 + 8,
                        "M": progress * 0.69 + 23,
                        "F": progress * 0.55 + 48,
                    }[role]
                    x += tac["style"] * 3
                    if job == "run":
                        x += 8
                    elif job == "false9":
                        x -= 12
                    elif job == "playmaker":
                        x, y = progress + 3, 34 + shift
                    elif job == "wing":
                        x += 6
                        y = 5 if lane < 0 else 63
                    if role == "F" and progress > 65 and job != "wing":
                        y = 34 + (y - 34) * 0.62
                else:
                    x = line + {"D": 0, "M": 14, "F": 29}[role]
                    if j == marker or job == "press" and distance((u, v), ball) < 19:
                        x = progress - 1.6
                        y = by
                    elif role == "D":
                        x -= 1.4 * (1 - abs(lane))
                    if job == "screen":
                        x, y = line + 6, 34 + shift
                if job == "hold":
                    x = min(x, line + 3)
            x = orient(i, clamp(x, 1, 102))
            y = clamp(y, 2, 66)
            pace = players[i][p]["skills"]["speed"]
            step = (6.25 + pace * 0.054) * (1 - (100 - s["energy"][p]) * 0.003)
            if not own and j == marker:
                step *= 1 + 0.17 * tac["press"]
            w = min(1, step / max(0.01, hypot(x - u, y - v)))
            field["points"][i][j] = [u + w * (x - u), v + w * (y - v)]


def change(m, f, i, j, assist=None):
    m["owner"] = i
    f.update(carrier=j, last=assist, receive=None)


def strike(m, sides, f, rng, j, x, y, pressure, context="play"):
    i = m["owner"]
    s = sides[i]
    p = s["xi"][j]
    f["points"][i][j] = [orient(i, x), y]
    if context == "corner":
        frame(m, sides, f, CROSS, s["setpiece"], p, orient(i, x), y, 10)
    elif context != "play":
        frame(m, sides, f, RESET, p, NONE, orient(i, x), y)
    before = len(m["events"])
    assist = f["last"] if context == "play" else s["setpiece"] if context == "corner" else None
    if (
        assist not in s["xi"]
        or assist == p
        or (context == "play" and f["receive"] and distance(f["receive"], (x, y)) > 26)
    ):
        assist = None
    shot(
        m,
        i,
        s,
        m["lines"],
        rng,
        corner=context == "corner",
        penalty=context == "penalty",
        free=context == "free",
        attempt=dict(
            point=[round(x, 1), round(y, 1)],
            player=p,
            pressure=pressure,
            receive=f["receive"] if context == "play" else None,
            assist=assist,
            frame=len(m["track"]) // 100,
        ),
    )
    event = next((e for e in m["events"][before:] if "xg" in e), None)
    kind = event["kind"] if event else "disallowed"
    goal = kind == "goal"
    saved = kind == "save"
    end = 102 if saved else 104.5 if kind == "clearance" else 105 if kind == "woodwork" else 106
    dest = 34 + rng.choice([-1, 1]) * (
        6 if kind == "wide" else 3.66 if kind == "woodwork" else rng.uniform(0.5, 3.3)
    )
    keeper = sides[1 - i]["xi"][0]
    f["points"][1 - i][0] = [orient(i, 102), dest if saved else 34 + (dest - 34) * 0.5]
    outcome = {"goal": GOAL, "save": SAVE, "disallowed": DISALLOWED}.get(kind, SHOT)
    frame(m, sides, f, outcome, p, keeper, orient(i, end), dest, 2)
    if goal:
        m["owner"] = 1 - i
        f["period"] = -1
    else:
        change(m, f, 1 - i, 0)
        if not saved:
            frame(m, sides, f, RESET, keeper, NONE, *f["points"][1 - i][0])


def sequence(m, sides, rng):
    layouts = [zones(s) for s in sides]
    players = [roster(t, s) for t, s in zip(m["teams"], sides)]
    active = [
        [j for j, p in enumerate(s["xi"]) if j and p is not None and players[i][p]["role"] != "G"]
        for i, s in enumerate(sides)
    ]
    f = m.get("field")
    for _ in range(5):
        if not f or f["period"] != m["period"]:
            f = kickoff(m, sides, layouts, active)
        i = m["owner"]
        o = 1 - i
        s = sides[i]
        other = sides[o]
        j = f["carrier"]
        if j and j not in active[i]:
            j = nearest(f["points"][i], active[i], f["points"][i][j])
            change(m, f, i, j)
        p = s["xi"][j]
        skill = players[i][p]["skills"]
        points = f["points"][i]
        opp = f["points"][o]
        ball = points[j]
        x = orient(i, ball[0])
        y = ball[1]
        tac = s["tactic"]
        press = other["tactic"]["press"]
        job = s.get("orders", {}).get(str(p))
        mark = nearest(opp, active[o], ball)
        d = distance(opp[mark], ball)
        q = other["xi"][mark]
        defender = players[o][q]["skills"]
        opposition = other.get("orders", {}).get(str(q))
        mood = (m["spirit"][i] - m["spirit"][o] + m["chemistry"][i] - m["chemistry"][o]) * 0.08
        bonus = (
            mood + 2 * tac["style"] + 3 * (m["talks"][i] == "push") - 3 * (m["talks"][o] == "focus")
        )
        pressure = clamp((10 - d) / 10 + 0.12 * press + 0.13 * (opposition == "press"), 0, 1.3)
        m["stats"][i]["possession"] += 1
        m["touches"].append([i, round(x, 1), round(y, 1)])
        release = points[:]
        limit = max(52.5, x, sorted(orient(i, opp[a][0]) for a in [0, *active[o]])[-2])
        move(m, sides, f, layouts, active, players, ball, mark)
        if j and x > 82 and distance(ball, opp[0]) < 6 and rng.random() < 0.3:
            frame(m, sides, f, LOST, p, other["xi"][0], *opp[0])
            change(m, f, o, 0)
            continue
        if j and d < 6 and rng.random() < 0.097 + 0.012 * press:
            foul(m, o, other, rng, q)
            if other["xi"][mark] is None:
                active[o].remove(mark)
            frame(m, sides, f, FOUL, p, q, *ball)
            if x > 88.5 and abs(y - 34) < 20 and rng.random() < 0.20:
                record(m, i, "penalty", s["penalty"])
                strike(m, sides, f, rng, s["xi"].index(s["penalty"]), 94, 34, 0, "penalty")
                break
            if 74 < x < 89 and abs(y - 34) < 17 and rng.random() < 0.62:
                record(m, i, "free", s["setpiece"])
                strike(m, sides, f, rng, s["xi"].index(s["setpiece"]), x, y, 0, "free")
                break
            f.update(last=None, receive=None)
            continue
        if j and x > 76 and d < 7 and rng.random() < 0.15 + 0.04 * tac["width"]:
            m["stats"][i]["corners"] += 1
            joined = keeper_forward(m, i, rng)
            if joined:
                record(m, i, "forward", s["xi"][0])
            record(m, i, "corner", s["setpiece"])
            taker = s["xi"].index(s["setpiece"])
            points[taker] = [orient(i, 104), 1 if y < 34 else 67]
            frame(m, sides, f, RESET, s["setpiece"], NONE, *points[taker])
            if rng.random() < 0.39:
                pool = [a for a in active[i] if a != taker] + ([0] if joined else [])
                h = rng.choices(
                    pool, weights=[players[i][s["xi"][a]]["skills"]["header"] ** 2 for a in pool]
                )[0]
                strike(m, sides, f, rng, h, rng.randint(93, 100), rng.randint(27, 41), 0, "corner")
            else:
                frame(m, sides, f, MISS, s["setpiece"], other["xi"][0], *opp[0], 10)
                change(m, f, o, 0)
            break
        if (
            j
            and x > 82
            and d < 6
            and rng.random() < (0.004 if m["weather"]["kind"] == "rain" else 0.002)
        ):
            record(m, i, "own", q, x=100, y=34, frame=len(m["track"]) // 100)
            frame(m, sides, f, OWN_GOAL, p, q, orient(i, 106), 34, 1)
            reaction(m, i, rng)
            m["owner"] = o
            f["period"] = -1
            break
        desire = (
            0.19 + (x - 78) * 0.034 - abs(y - 34) * 0.014 + (skill["finish"] - 74 + bonus) * 0.005
        )
        if j and x > 77 and rng.random() < clamp(desire, 0.03, 0.92):
            strike(m, sides, f, rng, j, x, y, pressure * 10 - bonus)
            break
        if j and d < 4.2:
            risk = 0.20 + 0.15 * pressure + (defender["tackle"] - skill["dribble"] - bonus) * 0.005
            if rng.random() < clamp(risk, 0.12, 0.76):
                frame(m, sides, f, LOST, p, q, *opp[mark])
                change(m, f, o, mark)
                continue
            frame(m, sides, f, WON, p, q, *ball)
        dribble = (
            0.295
            + (0.19 if x > 62 else 0)
            + 0.0026 * (skill["dribble"] + skill["speed"] - 150)
            - pressure * 0.11
        )
        if job in ("wing", "run"):
            dribble += 0.23
        if job in ("hold", "playmaker", "false9"):
            dribble -= 0.23
        if j and rng.random() < dribble:
            if not f["receive"]:
                f["receive"] = [round(x, 1), round(y, 1)]
            speed = (5.2 + skill["speed"] * 0.04) * (s["energy"][p] / 200 + 0.5)
            dy = clamp((34 - y) * 0.34, -5, 5) if x > 63 else rng.uniform(-4, 4)
            points[j] = [orient(i, min(101, x + speed)), clamp(y + dy, 2, 66)]
            frame(m, sides, f, RUN, p, NONE, *points[j])
            continue
        best = -1e9
        for a in active[i]:
            if a == j:
                continue
            tx, ty = points[a]
            forward = orient(i, tx) - x
            length = distance(ball, points[a])
            receiving = s.get("orders", {}).get(str(s["xi"][a]))
            score = (
                forward * 0.36 - abs(length - 16 - 9 * tac["passing"]) * 0.45 + rng.uniform(0, 19)
            )
            score += (
                6 * (receiving == "playmaker")
                + 3 * (receiving == "run")
                + abs(ty - 34) * tac["width"] * 0.28
            )
            if s["xi"][a] == f["last"]:
                score += 4 * (job == "false9")
            if orient(i, release[a][0]) > limit:
                score -= 15
            if score > best:
                best = score
                dest = a
        tx, ty = points[dest]
        length = distance(ball, (tx, ty))
        cross = x > 69 and abs(y - 34) > 13 and abs(ty - 34) < 13
        closest = nearest(opp, active[o], (tx, ty))
        # Offside is measured at release, with two opposing players between receiver and goal.
        if orient(i, release[dest][0]) > limit:
            record(m, i, "offside")
            frame(m, sides, f, OFFSIDE, p, s["xi"][dest], tx, ty)
            change(m, f, o, closest)
            frame(m, sides, f, RESET, other["xi"][closest], NONE, *opp[closest])
            continue
        risk = (
            0.058
            + 0.005 * max(0, length - 13)
            + pressure * 0.13
            + 0.11 * cross
            + 0.03 * tac["tempo"]
        )
        risk += 0.035 * (m["weather"]["kind"] == "rain") + 0.08 * (
            length > 24 and m["weather"]["kind"] == "wind"
        )
        risk -= (skill["pass"] * 0.6 + skill["vision"] * 0.4 - 76 + bonus) * 0.0032
        risk += 0.06 * (distance(opp[closest], (tx, ty)) < 4)
        loft = 8 if cross or length > 30 else 1
        if rng.random() < clamp(risk, 0.045, 0.58):
            frame(m, sides, f, MISS, p, other["xi"][closest], *opp[closest], loft)
            change(m, f, o, closest)
        else:
            frame(m, sides, f, CROSS if cross else PASS, p, s["xi"][dest], tx, ty, loft)
            change(m, f, i, dest, p)


def penalties(m, sides):
    """Illustrate the separate shoot-out ledger at one goal, with no new draws."""
    for event in m["events"]:
        if event["kind"] not in ("converted", "missed"):
            continue
        i = event["side"]
        m["owner"] = i
        p = event["player"]
        keeper = sides[1 - i]["xi"][0]
        goal = event["kind"] == "converted"
        points = [[[49 + 7 * k, 24 + 2 * j] for j in range(11)] for k in range(2)]
        points[i][0] = [93, 13]
        points[i][sides[i]["xi"].index(p)] = [93, 34]
        points[1 - i][0] = [104.5, 34]
        field = {"points": points}
        frame(m, sides, field, PENALTY_SETUP, p, keeper, 94, 34)
        event["frame"] = len(m["track"]) // 100
        direction = 1 if (p + event["frame"] // 2) % 2 else -1
        points[1 - i][0] = [104, 34 + (-1.7 if goal else 2.5) * direction]
        frame(
            m,
            sides,
            field,
            CONVERTED if goal else MISSED,
            p,
            keeper,
            106 if goal else 104,
            34 + 2.5 * direction,
            2,
        )
