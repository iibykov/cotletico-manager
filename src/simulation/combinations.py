"""Plan combinations using space at release, passing lanes and actual runs."""

from math import hypot

from src.simulation import clamp
from src.simulation.shape import distance, nearest, orient


def choose_pass(field, i, j, s, active, opponents, release, limit, player, pressure, rng):
    points = field["points"][i]
    opp = field["points"][1 - i]
    ball = points[j]
    x, y = orient(i, ball[0]), ball[1]
    tac = s["tactic"]
    style = player["style"]
    job = s.get("orders", {}).get(str(s["xi"][j]))
    best = -1e9
    for a in active:
        if a == j:
            continue
        tx, ty = points[a]
        gap = orient(i, tx) - x
        length = distance(ball, points[a])
        order = s.get("orders", {}).get(str(s["xi"][a]))
        returning = s["xi"][a] == field["last"] and field.get("wall")
        switch = abs(y - ty) > 31 and (y - 34) * (ty - 34) < 0
        # A player can run beyond the line after the ball has left the passer.
        through = gap > 7 and orient(i, tx) > limit - 3 and orient(i, release[a][0]) <= limit
        cutback = x > 83 and abs(y - 34) > 10 and 75 < orient(i, tx) < x and abs(ty - 34) < 11
        space = 8
        for b in opponents:
            ox, oy = opp[b]
            if abs(ox - tx) < space and abs(oy - ty) < space:
                space = min(space, hypot(ox - tx, oy - ty))
        score = gap * 0.34 - abs(length - 16 - 9 * tac["passing"]) * 0.43 + rng.uniform(0, 18)
        score += min(8, space) * 0.65 + abs(ty - 34) * tac["width"] * 0.26
        score += 6 * (order == "playmaker") + 3 * (order == "run") + 17 * cutback
        score += through * (4 + (player["skills"]["vision"] - 76) * 0.18)
        score += switch * (-2 + pressure * 3 + 5 * (style == "creator" or job == "playmaker"))
        score += returning * (9 + 6 * (job == "false9"))
        if length < 5:
            score -= 8
        if orient(i, release[a][0]) > limit:
            score -= 8
        if score > best:
            best = score
            dest = a
            combo = (
                "wall"
                if returning
                else "cutback"
                if cutback
                else "through"
                if through
                else "diagonal"
                if switch
                else ""
            )
    return dest, combo


def intercept(ball, end, opponents, opp):
    """Choose a defender close to the path, not necessarily the receiver."""
    dx, dy = end[0] - ball[0], end[1] - ball[1]
    sq = max(1, dx * dx + dy * dy)

    def gap(k):
        x, y = opp[k][0] - ball[0], opp[k][1] - ball[1]
        t = clamp((x * dx + y * dy) / sq, 0.23, 1)
        return hypot(x - dx * t, y - dy * t)

    return min(opponents, key=gap)


def corner_setup(points, opp, active, i, taker, near, joined):
    """Arrange runners, markers and rest defence while play is stopped."""
    wing = -1 if near else 1
    points[taker] = [orient(i, 104), 34 + 33 * wing]
    pool = [k for k in active[i] if k != taker]
    if joined:
        pool.append(0)
    for k, j in enumerate(reversed(pool)):
        x, y = [
            (95, 29),
            (96, 39),
            (92, 34),
            (89, 25),
            (89, 42),
            (82, 33),
            (64, 44),
            (58, 27),
            (57, 37),
            (77, 20),
        ][k]
        points[j] = [orient(i, x), y]
    opp[0] = [orient(i, 103), 34 + wing]
    for k, j in enumerate(active[1 - i]):
        x, y = [
            (101, 30),
            (101, 38),
            (98, 34),
            (94, 25),
            (94, 42),
            (93, 31),
            (91, 38),
            (86, 32),
            (78, 45),
            (55, 32),
        ][k]
        opp[j] = [orient(i, x), y]
    return pool


def loose_ball(f, sides, i, active, x, y):
    # The first player able to reach a rebound takes the next touch.
    target = [orient(i, x), y]
    race = []
    for side in (i, 1 - i):
        ids = active[side] if side == i else [0, *active[side]]
        points = f["points"][side]
        j = nearest(points, ids, target)
        race.append((distance(points[j], target), side, j))
    _, side, j = min(race)
    return side, j, sides[side]["xi"][j]
