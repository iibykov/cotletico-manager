"""Serializable tournament state. No live objects or process-local RNG in saves."""

from collections import Counter

from src.coaching import adjust_mood, init_match, prepare, recover_mood
from src.match import kickoff
from src.match_event_generator import advance
from src.schedule import fixtures, playoff
from src.squads import TEAMS, auto, available, fresh, roster


def new(team, seed, engine="spatial"):
    if team is not None and team not in TEAMS:
        raise ValueError("Неизвестная сборная")
    g = dict(
        team=team,
        seed=seed,
        engine=engine,
        states={t: fresh(t, positional=engine == "spatial") for t in TEAMS},
        results=[],
        live=None,
        pending=fixtures(),
        champion=None,
    )
    prepare(g)
    if team:
        seek(g)
    return g


def managers(g):
    return g.get("managers") or ([g["team"]] if g["team"] else [])


def start(g):
    if g["live"] or not g["pending"]:
        raise ValueError("Матч недоступен")
    f = g["pending"].pop(0)
    m = kickoff(f, g["seed"] * 100 + f["number"])
    if g.get("engine") == "spatial" and all(
        g["states"][t].get("edition") == 2022 for t in m["teams"]
    ):
        m.update(track="", engine="spatial")
    for i, t in enumerate(m["teams"]):
        s = g["states"][t]
        if t not in managers(g):
            auto(t, s)
            s["tactic"] = dict.fromkeys(s["tactic"], 0)
        m["used"][i] = s["xi"][:]
    init_match(m, [g["states"][t] for t in m["teams"]])
    adjust_mood(m)
    g["live"] = m


def recover(s, m, i, team):
    s.pop("marking", None)
    for p, val in enumerate(s["energy"]):
        s["energy"][p] = min(100, val + 27)
        s["injury"][p] = max(0, s["injury"][p] - 1)
        s["ban"][p] = max(0, s["ban"][p] - 1)
    for p in m["hurt"][i]:
        s["injury"][p] = 1
    for p in m["booked"][i]:
        s["yellows"][p] += 1
        if s["yellows"][p] == 2:
            s["ban"][p] = 1
            s["yellows"][p] = 0
    for p in m["sent"][i]:
        s["ban"][p] = 1
        s["yellows"][p] = 0
    if m["number"] >= 57:
        s["yellows"] = [0] * len(s["yellows"])
    # Emergency clearance for very small historic rosters, never reinstate a red card first.
    for field in ("injury", "ban"):
        for p in range(len(s[field])):
            if sum(available(s, j) for j in range(len(s[field]))) >= 11:
                break
            s[field][p] = 0
    if None in s["xi"] or any(not available(s, p) for p in s["xi"]):
        auto(team, s)


def play(g, steps=160, stop_at_half=False):
    if not g["live"]:
        start(g)
    m = g["live"]
    if not advance(m, g["states"], managers(g), steps, stop_at_half):
        return False
    for i, t in enumerate(m["teams"]):
        recover(g["states"][t], m, i, t)
        recover_mood(g["states"][t], m, i)
    for k in ("seed", "field", "shape", "lines", "phase", "owner", "booked", "hurt", "sent", "out"):
        m.pop(k, None)
    g["results"].append(m)
    g["live"] = None
    if not g["pending"]:
        g["pending"] = playoff(g)
        prepare(g)
        if not g["pending"]:
            g["champion"] = m["winner"]
    return True


def seek(g):
    """Stop before the manager's next game, or before the final for spectators."""
    while (
        g["pending"]
        and not set(managers(g)).intersection(g["pending"][0]["teams"])
        and g["pending"][0]["number"] != 64
    ):
        play(g)


def finish(g):
    while not g["champion"]:
        play(g)


def awards(g):
    counts = Counter()
    for m in g["results"]:
        for t, ids in zip(m["teams"], m["used"]):
            for p in ids:
                counts[t, p, "played"] += 1
        for e in m["events"]:
            t = m["teams"][e["side"]]
            p = e["player"]
            if e["kind"] == "goal":
                counts[t, p, "goals"] += 1
                if e["other"] is not None:
                    counts[t, e["other"], "assists"] += 1
            elif e["kind"] in ("yellow", "red", "second"):
                counts[t, p, "cards"] += 1
    ranking = []
    for (t, p, k), v in counts.items():
        if k != "played":
            continue
        goals, assists, cards = (counts[t, p, c] for c in ("goals", "assists", "cards"))
        rating = goals * 5 + assists * 3 + v - cards * 2
        ranking.append(
            dict(team=t, id=p, goals=goals, assists=assists, played=v, cards=cards, value=rating)
        )
    ranking.sort(key=lambda r: -r["value"])
    best = []
    for role, n in zip("GDMF", [1, 4, 3, 3]):
        best.extend(
            [
                r
                for r in ranking
                if roster(r["team"], g["states"][r["team"]])[r["id"]]["role"] == role
            ][:n]
        )
    return dict(ranking=ranking, best=best)
