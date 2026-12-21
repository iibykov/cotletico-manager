"""Positions in metres. The board faces right and depicts a ball near halfway."""

from functools import lru_cache
from math import hypot

from src.simulation import clamp


def orient(side, x):
    return 105 - x if side else x


@lru_cache(maxsize=32)
def anchors(formation, attack):
    """Stagger the midfield, spread the fullbacks and leave cover behind the ball."""
    d, m, f = map(int, formation.split("-"))
    points = [(9, 34)]
    for row, count in enumerate((d, m, f)):
        for k in range(count):
            wide = count > 1 and k in (0, count - 1)
            lane = k / (count - 1) - 0.5 if count > 1 else 0
            if row == 0:
                x = (42 if d != 3 and wide else 32) if attack else (35 if wide else 33)
                width = (54 if attack else 39) if d != 3 else (38 if attack else 29)
            elif row == 1:
                x = (
                    (58 if wide and m >= 4 else 45 if k == (m - 1) // 2 else 53)
                    if attack
                    else (47 if wide else 44)
                )
                width = (54 if attack else 42) if m >= 4 else (36 if attack else 32)
            else:
                x = (
                    (67 if f == 3 and wide else 72 if k == f - 1 or f == 3 else 65)
                    if attack
                    else (53 if f == 3 and wide else 59)
                )
                width = 49 if f == 3 and attack else 36 if f == 3 else 18
            points.append((x, round(34 + lane * width)))
    return tuple(points)


def plan(s, own):
    key = "attack" if own else "defend"
    phase = s.get("board", {}).get(key)
    return phase["points"] if phase else anchors(s["formation"], own)


def distance(a, b):
    return hypot(a[0] - b[0], a[1] - b[1])


def nearest(points, ids, ball):
    return min(ids, key=lambda j: distance(points[j], ball))


def move(m, sides, field, active, players, ball, marker):
    """Resolve all targets from the same release snapshot, before moving either side."""
    bx, by = ball
    owner = m["owner"]
    stops = sorted(orient(owner, field["points"][1 - owner][a][0]) for a in [0, *active[1 - owner]])
    line = max(52.5, stops[-2])
    next_points = []
    for i, s in enumerate(sides):
        own = i == owner
        tac = s["tactic"]
        progress = orient(i, bx)
        depth = progress - 52.5
        shift = (by - 34) * (0.20 if own else 0.43)
        points = field["points"][i]
        opposition = field["points"][1 - i]
        other = sides[1 - i]["xi"]
        coords = points[:]
        next_points.append(coords)
        for j, (ax, ay) in enumerate(plan(s, own)):
            p = s["xi"][j]
            if p is None or own and j == field["carrier"]:
                continue
            u, v = points[j]
            player = players[i][p]
            job = s.get("orders", {}).get(str(p))
            style = player["style"]
            wing = (ay - 34) * (-1 if i else 1)
            if j == 0:
                x = clamp(2 + progress * 0.16, 2, 17)
                # The keeper guards the near post and comes out only on a central break.
                if not own and progress < 20 and abs(by - 34) < 12:
                    x = clamp(progress * 0.57, 1.5, 9)
                y = 34 + clamp((by - 34) * 0.23, -4, 4)
            elif own:
                x = ax + depth * (0.55 if ax < 44 else 0.68) + tac["style"] * 2.7
                y = 34 + wing * (1 + 0.14 * tac["width"]) + shift
                if ax > 60:
                    if progress > 67 and job != "wing":
                        y = 34 + (y - 34) * (0.72 if abs(wing) > 17 else 0.88)
                    x = min(x, line - 1.6)
                if ax > 60 and progress > 49 and abs(y - by) < 21:
                    x += 2.8
                if job == "run" or job in (None, "auto") and style == "runner" and ax > 48:
                    x = min(x + 6, line + 3)
                elif job == "false9":
                    x -= 11
                elif job == "playmaker":
                    x, y = progress - 1, 34 + shift + wing * 0.37
                elif job == "wing":
                    x += 4
                    y = 5 if wing < 0 else 63
                if p == field["last"] and field.get("wall"):
                    x = orient(i, u) + 8
                    y = v + (34 - v) * 0.14
                if job in ("hold", "screen"):
                    x = min(x, progress * 0.6 + 6)
                    if job == "screen":
                        y = 34 + shift
                # One overlapping fullback at a time. The far side stays in cover.
                if 36 <= ax <= 43 and abs(wing) > 19 and job in (None, "auto"):
                    x += 9 if wing * (by - 34) > 0 and progress > 45 else -5
                if ax < 36:
                    x = min(x, 57 + tac["line"] * 4)
            else:
                base = clamp(33 + depth * 0.59 + tac["line"] * 4, 7, 51)
                x = base + (ax - 33) * (0.78 if progress < 31 else 1)
                y = 34 + wing * (0.85 if progress < 30 else 1) + shift
                # Defenders slide together, the covering CB stays deeper.
                if ax < 39:
                    x += clamp((abs(wing) - abs(v - by)) * 0.11, -3, 3)
                if job == "screen":
                    x, y = base + 6, 34 + shift
                task = s.get("marking", {}).get(str(p))
                if task and task["target"] in other:
                    tx, ty = opposition[other.index(task["target"])]
                    if task["mode"] == "tight" or distance((tx, ty), ball) < 16:
                        x = orient(i, tx) - (1.7 if task["mode"] == "tight" else 0.7)
                        y = ty + (34 - ty) * 0.10
                elif (j == marker and distance((u, v), ball) < 18 + 5 * tac["press"]) or (
                    job == "press" and distance((u, v), ball) < 17
                ):
                    x, y = progress - 1.8, by
                if job == "hold":
                    x = min(x, base + 2)
            x = orient(i, clamp(x, 1, 100))
            y = clamp(y, 2, 66)
            # Avoid converging onto the same teammate.
            for k, (a, b) in enumerate(coords):
                if k != j and s["xi"][k] is not None and abs(a - x) < 4 and abs(b - y) < 4:
                    y = clamp(y + (3.5 if y > b or y == b and k < j else -3.5), 1, 67)
            pace = player["skills"]["speed"]
            step = (3.1 + pace * 0.046) * (1 - (100 - s["energy"][p]) * 0.003)
            if not own and j == marker:
                step *= 1 + 0.17 * tac["press"]
            w = min(1, step / max(0.01, hypot(x - u, y - v)))
            coords[j] = [u + w * (x - u), v + w * (y - v)]
    for i in range(2):
        field["points"][i][:] = next_points[i]
