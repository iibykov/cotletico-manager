"""Successive actions in a fixed world. Team 0 attacks east, team 1 west.

Six decision windows per game minute. A window represents an action, not one
second. The compressed clock skips time between actions (and dead ball waits).
"""

from base64 import b64encode

from src.match import foul, record
from src.simulation import clamp
from src.simulation.combinations import choose_pass, corner_setup, intercept, loose_ball
from src.simulation.possession import keeper_forward
from src.simulation.shape import distance, move, nearest, orient, plan
from src.simulation.shots import reaction, shot
from src.squads import roster

# Wire layout, also in web/src/pitch/filmData.ts. 9 header bytes + 22 triples.
RESET, PASS, MISS, RUN, WON, LOST, SHOT, GOAL, SAVE, FOUL, CROSS, OFFSIDE = range(12)
PENALTY_SETUP, CONVERTED, MISSED, OWN_GOAL, DISALLOWED = range(12, 17)
DEFLECT, RECOVER, EXIT, ERROR = range(17, 21)
NONE = 255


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


def kickoff(m, sides, active):
    points = [
        [
            [orient(i, min(49, ax * 0.74)), 68 - ay if i else ay]
            for ax, ay in plan(s, i == m["owner"])
        ]
        for i, s in enumerate(sides)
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


def change(m, f, i, j, assist=None):
    m["owner"] = i
    f.update(carrier=j, last=assist, receive=None, wall=False, combo="", carries=0)


def strike(m, sides, f, rng, j, x, y, pressure, context="play"):
    i = m["owner"]
    s = sides[i]
    p = s["xi"][j]
    f["points"][i][j] = [orient(i, x), y]
    if context in ("free", "penalty"):
        opp = f["points"][1 - i]
        opp[0] = [orient(i, 104), 34]
        wall = [a for a in range(1, 11) if sides[1 - i]["xi"][a] is not None][:4]
        if context == "free":
            for k, a in enumerate(wall):
                opp[a] = [orient(i, x + 9.2), y + (34 - y) * 0.34 + 1.15 * (k - 1.5)]
        else:
            for side in range(2):
                for a in range(1, 11):
                    if side == i and a == j:
                        continue
                    point = f["points"][side][a]
                    if orient(i, point[0]) > 84:
                        point[:] = [orient(i, 81 + side * 3), 5 + a * 5.5]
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
            combo=f.get("combo", "") if context == "play" else "",
            rushed=bool(m["minute"] >= 76 and m["score"][i] <= m["score"][1 - i]),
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
    if event:
        event["keeper"] = keeper
        event["direction"] = 1 if dest > 34 else -1
    if goal:
        m["owner"] = 1 - i
        f["period"] = -1
    else:
        if kind in ("woodwork", "clearance") or saved and rng.random() < 0.30:
            active = [
                [
                    a
                    for a, pid in enumerate(side["xi"])
                    if a and pid is not None and roster(m["teams"][k], side)[pid]["role"] != "G"
                ]
                for k, side in enumerate(sides)
            ]
            rx, ry = rng.uniform(88, 97), clamp(dest + rng.uniform(-10, 10), 14, 54)
            frame(m, sides, f, DEFLECT, p, keeper, orient(i, rx), ry, 3)
            side, a, winner = loose_ball(f, sides, i, active, rx, ry)
            change(m, f, side, a)
            frame(m, sides, f, RECOVER, winner, NONE, *f["points"][side][a], 1)
            record(m, side, "rebound", winner, frame=len(m["track"]) // 100 - 1)
            f["combo"] = "rebound"
            return
        change(m, f, 1 - i, 0)
        if not saved:
            frame(m, sides, f, RESET, keeper, NONE, *f["points"][1 - i][0])


def sequence(m, sides, rng):
    players = [roster(t, s) for t, s in zip(m["teams"], sides)]
    active = [
        [j for j, p in enumerate(s["xi"]) if j and p is not None and players[i][p]["role"] != "G"]
        for i, s in enumerate(sides)
    ]
    f = m.get("field")
    for _ in range(6):
        if not f or f["period"] != m["period"]:
            f = kickoff(m, sides, active)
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
        traits = players[i][p]["traits"]
        mental = players[o][q]["traits"]
        form = (
            (((m["number"] * 31 + p * 17 + i * 13) % 21 - 10) / 10)
            * (100 - traits["consistency"])
            * 0.12
        )
        bonus += form + (players[i][s["captain"]]["traits"]["leadership"] - 75) * 0.055
        if m["minute"] > 75:
            bonus += (traits["composure"] - 75) * 0.10
        tasked = other.get("marking", {}).get(str(q))
        if tasked and tasked["target"] == p:
            press += 0.75 if tasked["mode"] == "press" else 0.45
        pressure = clamp((10 - d) / 10 + 0.12 * press + 0.13 * (opposition == "press"), 0, 1.3)
        m["stats"][i]["possession"] += 1
        m["touches"].append([i, round(x, 1), round(y, 1)])
        release = points[:]
        limit = max(52.5, x, sorted(orient(i, opp[a][0]) for a in [0, *active[o]])[-2])
        move(m, sides, f, active, players, ball, mark)
        style = players[i][p]["style"]
        # Occasional bad control under pressure, particularly when tired.
        if (
            j
            and x < 46
            and d < 5
            and rng.random()
            < 0.009 + (100 - traits["composure"]) * 0.0004 + (100 - s["energy"][p]) * 0.00022
        ):
            frame(m, sides, f, ERROR, p, q, *opp[mark])
            record(m, i, "mistake", p, rival=q, frame=len(m["track"]) // 100 - 1)
            change(m, f, o, mark)
            f["combo"] = "mistake"
            continue
        if j and x > 82 and distance(ball, opp[0]) < 6 and rng.random() < 0.3:
            frame(m, sides, f, EXIT, p, other["xi"][0], *opp[0])
            record(m, o, "sweep", other["xi"][0], rival=p, frame=len(m["track"]) // 100 - 1)
            change(m, f, o, 0)
            continue
        if (
            j
            and d < 6
            and rng.random() < 0.079 + 0.012 * press + (mental["aggression"] - 67) * 0.001
        ):
            foul(m, o, other, rng, q)
            if other["xi"][mark] is None:
                active[o].remove(mark)
            frame(m, sides, f, FOUL, p, q, *ball)
            if x > 88.5 and abs(y - 34) < 20 and rng.random() < 0.20:
                record(m, i, "penalty", s["penalty"])
                strike(m, sides, f, rng, s["xi"].index(s["penalty"]), 94, 34, 0, "penalty")
                break
            if 74 < x < 89 and abs(y - 34) < 17 and rng.random() < 0.62:
                if s.get("free") == "layoff" or (
                    s.get("free", "auto") == "auto" and x < 78 and abs(y - 34) > 10
                ):
                    taker = s["xi"].index(s["setpiece"])
                    points[taker] = [orient(i, x), y]
                    a = max(
                        (a for a in active[i] if a != taker),
                        key=lambda a: players[i][s["xi"][a]]["skills"]["distance"],
                    )
                    points[a] = [orient(i, x - 2), y + (-6 if y > 34 else 6)]
                    frame(m, sides, f, RESET, s["setpiece"], NONE, *points[taker])
                    frame(m, sides, f, PASS, s["setpiece"], s["xi"][a], *points[a])
                    record(
                        m, i, "layoff", s["setpiece"], s["xi"][a], frame=len(m["track"]) // 100 - 1
                    )
                    change(m, f, i, a, s["setpiece"])
                    f["combo"] = "layoff"
                    continue
                record(m, i, "free", s["setpiece"])
                strike(m, sides, f, rng, s["xi"].index(s["setpiece"]), x, y, 0, "free")
                break
            change(m, f, i, j)
            continue
        if j and x > 76 and d < 7 and rng.random() < 0.15 + 0.04 * tac["width"]:
            m["stats"][i]["corners"] += 1
            joined = keeper_forward(m, i, rng)
            if joined:
                record(m, i, "forward", s["xi"][0])
            routine = s.get("corner", "auto")
            record(m, i, "corner", s["setpiece"], routine=routine)
            taker = s["xi"].index(s["setpiece"])
            pool = corner_setup(points, opp, active, i, taker, y < 34, joined)
            if routine == "short":
                a = pool[0]
                points[a] = [orient(i, 96), 5 if y < 34 else 63]
                frame(m, sides, f, RESET, s["setpiece"], NONE, *points[taker])
                frame(m, sides, f, PASS, s["setpiece"], s["xi"][a], *points[a])
                change(m, f, i, a, s["setpiece"])
                f["combo"] = "short"
                break
            if rng.random() < 0.39:
                h = rng.choices(
                    pool, weights=[players[i][s["xi"][a]]["skills"]["header"] ** 2 for a in pool]
                )[0]
                ty = 34 + (-1 if y < 34 else 1) * (
                    4 if routine == "near" else -5 if routine == "far" else rng.randint(-7, 7)
                )
                tx = rng.randint(93, 100)
                # Select the aerial challenger before the restart to avoid a cross-field jump.
                home = nearest(points, pool, (orient(i, tx), ty))
                points[h], points[home] = points[home], points[h]
                points[h] = [orient(i, tx - 3), ty + 2]
                frame(m, sides, f, RESET, s["setpiece"], NONE, *points[taker])
                strike(m, sides, f, rng, h, tx, ty, 0, "corner")
            else:
                frame(m, sides, f, RESET, s["setpiece"], NONE, *points[taker])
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
            0.124
            + (x - 78) * 0.034
            - abs(y - 34) * 0.018
            + (skill["finish"] - 74 + bonus) * 0.005
            + 0.11 * (f.get("carries", 0) > 0)
            + 0.12 * (style == "target" and f.get("combo") == "cross")
            - 0.09 * (d > 6 and x < 88 and not f.get("carries"))
            + 0.16 * (f.get("combo") == "rebound")
            - 0.11 * (style == "creator")
        )
        if j and x > 77 and rng.random() < clamp(desire, 0.03, 0.92):
            strike(m, sides, f, rng, j, x, y, pressure * 10 - bonus)
            break
        if j and d < 4.2:
            risk = (
                0.215
                + 0.15 * pressure
                + 0.035 * (players[o][q]["style"] == "stopper")
                + (defender["tackle"] - skill["dribble"] - bonus) * 0.005
            )
            if rng.random() < clamp(risk, 0.12, 0.76):
                frame(m, sides, f, LOST, p, q, *opp[mark])
                change(m, f, o, mark)
                continue
            frame(m, sides, f, WON, p, q, *ball)
        dribble = (
            0.295
            + (0.19 if x > 62 else 0)
            + 0.13 * (x > 70 and d > 6 and not f.get("carries"))
            + 0.16 * (style == "dribbler")
            + 0.11 * (style == "runner" and d > 6)
            - 0.16 * (style == "creator")
            - 0.065 * f.get("carries", 0)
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
            speed = (2.1 + skill["speed"] * 0.053) * (s["energy"][p] / 200 + 0.5)
            dy = clamp((34 - y) * 0.34, -5, 5) if x > 63 else rng.uniform(-4, 4)
            if d < 6:
                dy = clamp(dy * 0.45 + (3.4 if y > opp[mark][1] else -3.4), -5, 5)
                speed *= 0.72
            f["carries"] = f.get("carries", 0) + 1
            points[j] = [orient(i, min(101, x + speed)), clamp(y + dy, 2, 66)]
            frame(m, sides, f, RUN, p, NONE, *points[j])
            continue
        dest, combo = choose_pass(
            f, i, j, s, active[i], active[o], release, limit, players[i][p], pressure, rng
        )
        tx, ty = points[dest]
        length = distance(ball, (tx, ty))
        cross = x > 69 and abs(y - 34) > 13 and abs(ty - 34) < 13
        closest = nearest(opp, active[o], (tx, ty))
        # Offside is measured at release, with two opposing players between receiver and goal.
        if orient(i, release[dest][0]) > limit:
            record(m, i, "offside", s["xi"][dest], p)
            frame(m, sides, f, OFFSIDE, p, s["xi"][dest], tx, ty)
            change(m, f, o, closest)
            frame(m, sides, f, RESET, other["xi"][closest], NONE, *opp[closest])
            continue
        risk = (
            0.063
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
            closest = intercept(ball, (tx, ty), active[o], opp)
            frame(m, sides, f, MISS, p, other["xi"][closest], *opp[closest], loft)
            change(m, f, o, closest)
        else:
            frame(m, sides, f, CROSS if cross else PASS, p, s["xi"][dest], tx, ty, loft)
            if (
                combo
                and (combo != "diagonal" or x > 46)
                and m["minute"] - f.get("lastCall", -5) >= 4
            ):
                record(m, i, combo, p, s["xi"][dest], frame=len(m["track"]) // 100 - 1)
                f["lastCall"] = m["minute"]
            change(m, f, i, dest, p)
            f["wall"] = j != 0 and length < 21 and x > 34 and combo != "wall"
            f["combo"] = combo or ("cross" if cross else "")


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
