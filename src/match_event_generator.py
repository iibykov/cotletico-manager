"""Run the same sequence of minute transitions for live, CLI and fast play."""

from random import Random

from src.coaching import adjust_mood, coach
from src.match import automatic_sub, record, strength
from src.simulation.clock import finish_minute, tick
from src.simulation.possession import keeper_forward, minute
from src.simulation.shots import reaction
from src.simulation.spatial import penalties, sequence
from src.squads import roster

__all__ = ["advance", "keeper_forward", "reaction"]


def update_squads(m, squads, managed, rng):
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
        players = roster(m["teams"][i], s)
        for p in s["xi"]:
            if p is not None:
                s["energy"][p] = max(
                    0,
                    s["energy"][p]
                    - drain
                    * (
                        0.65
                        if p == s["xi"][0]
                        else 1 + (75 - players[p].get("skills", {}).get("stamina", 75)) * 0.009
                    ),
                )
        if rng.random() < (0.0025 if m["weather"]["kind"] == "rain" else 0.0019):
            p = rng.choice([p for p in s["xi"][1:] if p is not None])
            if p not in m["hurt"][i]:
                m["hurt"][i].append(p)
                s["energy"][p] = max(0, s["energy"][p] - 40)
                record(m, i, "injury", p)
    if n % 5 == 1 or "lines" not in m:
        m["lines"] = [strength(t, s) for t, s in zip(m["teams"], squads)]


def advance(m, states, managed, steps=160, stop_at_half=False):
    squads = [states[t] for t in m["teams"]]
    rng = Random(m["seed"])
    m["halftime"] = False
    for _ in range(steps):
        tick(m)
        update_squads(m, squads, managed, rng)
        m["width"] = [s["tactic"]["width"] for s in squads]
        m["shape"] = [
            dict(line=s["tactic"]["line"], press=s["tactic"]["press"], backs=int(s["formation"][0]))
            for s in squads
        ]
        if "track" in m:
            sequence(m, squads, rng)
        else:
            minute(m, squads, m["lines"], rng)
        adjust_mood(m)
        if finish_minute(m, squads, managed, rng, stop_at_half):
            if m["pens"] and "track" in m:
                penalties(m, squads)
            return True
        # Save the next draw before pausing, including at the half-time boundary.
        m["seed"] = rng.getrandbits(52)
        rng.seed(m["seed"])
        if m["halftime"]:
            return False
    return False
