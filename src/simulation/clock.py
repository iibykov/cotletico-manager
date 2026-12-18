"""Regulation time, added minutes and transitions between periods."""

from src.match import record, shootout

LIMITS = (45, 90, 105, 120)


def lost_time(m):
    period = m["period"]
    start = LIMITS[period - 1] if period else 0
    weights = {"goal": 30, "own": 30, "injury": 65, "sub": 16, "var": 60, "red": 50, "penalty": 35}
    seconds = sum(weights.get(e["kind"], 0) for e in m["events"] if e["minute"] > start)
    return min(7 if period < 2 else 3, 1 + seconds // 60)


def tick(m):
    if m["minute"] == LIMITS[m["period"]]:
        m["added"] += 1
    else:
        m["added"] = 0
        m["minute"] += 1


def finish_minute(m, squads, managed, rng, stop_at_half):
    """Return True only on the final whistle, after any shoot-out."""
    n = m["minute"]
    if n != LIMITS[m["period"]]:
        return False
    if not m["added"]:
        m["allowance"] = lost_time(m)
        record(m, 0, "added", minutes=m["allowance"])
        return False
    if m["added"] < m["allowance"]:
        return False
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
    return False
