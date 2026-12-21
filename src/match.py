"""One ledger of match events, including shoot-outs separate from regulation goals."""

from src.profiles import skill
from src.squads import assign, available, choose, effective, field_players, roster, slots


def kickoff(fixture, seed):
    return dict(
        **fixture,
        minute=0,
        events=[],
        stats=[
            dict.fromkeys(
                [
                    "possession",
                    "shots",
                    "onTarget",
                    "xg",
                    "corners",
                    "fouls",
                    "yellow",
                    "red",
                    "fair",
                ],
                0,
            )
            for _ in range(2)
        ],
        score=[0, 0],
        pens=None,
        winner=None,
        seed=seed,
        commentaryKey=seed,
        subs=[0, 0],
        out=[[], []],
        used=[[], []],
        booked=[[], []],
        sent=[[], []],
        hurt=[[], []],
        owner=0,
        phase="build",
    )


def record(m, side, kind, player=None, other=None, **details):
    m["events"].append(
        dict(
            minute=m["minute"],
            added=m.get("added", 0),
            side=side,
            kind=kind,
            player=player,
            other=other,
            **details,
        )
    )
    if kind in ("goal", "own"):
        m["score"][side] += 1


def strength(team, s):
    players = roster(team, s)
    lines = {r: [] for r in "GDMF"}
    for r, i in zip(slots(s["formation"]), s["xi"]):
        if i is not None:
            lines[r].append(effective(players[i], s["energy"][i], r))

    def avg(r, n):
        return sum(lines[r]) / max(1, len(lines[r])) + 3 * (len(lines[r]) - n)

    captain = (players[s["captain"]]["rating"] - 75) * 0.1
    return (avg("G", 1), avg("D", 4) + captain, avg("M", 4) + captain, avg("F", 2) + captain)


def automatic_sub(m, side, s):
    t = m["teams"][side]
    players = roster(t, s)
    bench = [
        i
        for i in range(len(players))
        if available(s, i)
        and i not in s["xi"]
        and i not in m["out"][side]
        and players[i]["role"] != "G"
    ]
    if not bench or m["subs"][side] >= 5 + (m.get("period", 0) >= 2):
        return
    xi = s["xi"][:]
    index = min([j for j in range(1, 11) if xi[j] is not None], key=lambda j: s["energy"][xi[j]])
    role = slots(s["formation"])[index]
    xi[index] = max(bench, key=lambda i: effective(players[i], s["energy"][i], role))
    tmp = dict(s, xi=xi)
    assign(t, tmp)
    choose(
        t,
        s,
        s["formation"],
        xi,
        s["tactic"],
        {k: tmp[k] for k in ("captain", "penalty", "setpiece")},
        m,
    )


def foul(m, side, s, rng, player=None):
    stat = m["stats"][side]
    stat["fouls"] += 1
    if player is None:
        player = rng.choice([p for p in s["xi"][1:] if p is not None])
    draw = rng.random()
    discipline = skill(roster(m["teams"][side], s)[player], "discipline")
    draw *= max(0.65, 1 + (discipline - 75) * 0.012)
    if draw >= 0.164 or len([i for i in s["xi"] if i is not None]) <= 7:
        return
    second = player in m["booked"][side]
    if second and "track" in m and draw > 0.030:
        return
    if draw >= 0.006:
        stat["yellow"] += 1
        if not second:
            m["booked"][side].append(player)
            stat["fair"] += 1
            record(m, side, "yellow", player)
            return
    stat["red"] += 1
    stat["fair"] += 2 if draw >= 0.006 else 4
    m["sent"][side].append(player)
    m["out"][side].append(player)
    s["xi"][s["xi"].index(player)] = None
    assign(m["teams"][side], s)
    record(m, side, "second" if draw >= 0.006 else "red", player)


def shootout(m, squads, rng):
    m["pens"] = [0, 0]
    orders = []
    for t, s in zip(m["teams"], squads):
        ps = roster(t, s)
        field = field_players(t, s["xi"], s)
        orders.append(
            sorted(
                [i for i in s["xi"] if i is not None],
                key=lambda i: (i in field, i == s["penalty"], skill(ps[i], "finish")),
                reverse=True,
            )
        )
    size = min(map(len, orders))
    kicks = [0, 0]
    while True:
        for i in range(2):
            p = orders[i][kicks[i] % size]
            rating = skill(roster(m["teams"][i], squads[i])[p], "finish")
            keeper = skill(
                roster(m["teams"][1 - i], squads[1 - i])[squads[1 - i]["xi"][0]], "reflex"
            )
            goal = rng.random() < 0.76 + (rating - keeper) * 0.004
            record(m, i, "converted" if goal else "missed", p, context="penalty", x=94, y=34)
            m["pens"][i] += int(goal)
            kicks[i] += 1
            if max(kicks) <= 5 and any(
                m["pens"][j] > m["pens"][1 - j] + 5 - kicks[1 - j] for j in (0, 1)
            ):
                return
        if kicks[0] >= 5 and m["pens"][0] != m["pens"][1]:
            return
