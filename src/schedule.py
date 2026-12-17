"""Fixtures and group ranking for Qatar 2022."""

import json
from itertools import groupby
from random import Random

from src.squads import DATA, GROUPS

STADIUMS = json.loads((DATA / "stadiums.json").read_text())
STADIUMS[0]["name"] = "Lusail Stadium"


def fixtures():
    ids = {v["name"].lower(): i for i, v in enumerate(STADIUMS)}
    result = []
    for row in json.loads((DATA / "schedule.json").read_text()):
        day, month, _ = row["Date"].split("-")
        hour = int(row["Time"].split(":")[0]) + 12
        date = f"2022-{11 if month == 'Nov' else 12}-{int(day):02d}"
        result.append(
            dict(
                number=int(row["Match"]),
                teams=[row["Team 1"], row["Team 2"]],
                group=row["Group"],
                stage="Группа " + row["Group"],
                stadium=ids[row["Location"].lower()],
                date=date,
                hour=hour,
            )
        )
    return sorted(result, key=lambda m: (m["date"], m["hour"]))


def rows(teams, games):
    table = {
        t: dict(team=t, played=0, win=0, draw=0, loss=0, gf=0, ga=0, gd=0, points=0, fair=0)
        for t in teams
    }
    for m in games:
        if not m["group"] or not all(t in table for t in m["teams"]):
            continue
        for i, t in enumerate(m["teams"]):
            r = table[t]
            a, b = m["score"][i], m["score"][1 - i]
            r["played"] += 1
            r["gf"] += a
            r["ga"] += b
            r["gd"] += a - b
            r["points"] += 3 if a > b else int(a == b)
            r["win" if a > b else "loss" if a < b else "draw"] += 1
            r["fair"] += m["stats"][i]["fair"]
    return table


def key(r):
    return r["points"], r["gd"], r["gf"]


def ranking(teams, games, seed):
    ordered = sorted(rows(teams, games).values(), key=key, reverse=True)
    result = []
    for _, equal in groupby(ordered, key):
        tied = list(equal)
        if len(tied) > 1 and tied[0]["played"]:
            h2h = rows([r["team"] for r in tied], games)
            Random(seed).shuffle(tied)
            tied.sort(key=lambda r: (*key(h2h[r["team"]]), -r["fair"]), reverse=True)
        result.extend(tied)
    return result


def tables(g):
    return {k: ranking(v, g["results"], g["seed"]) for k, v in GROUPS.items()}


# Match numbers are kept even when calendar time differs from numeric order.
ROUNDS = {
    48: (
        "1/8 финала",
        [
            ("A1", "B2", 3, 4),
            ("C1", "D2", 3, 6),
            ("B1", "A2", 4, 1),
            ("D1", "C2", 4, 3),
            ("E1", "F2", 5, 7),
            ("G1", "H2", 5, 2),
            ("F1", "E2", 6, 5),
            ("H1", "G2", 6, 0),
        ],
    ),
    56: ("1/4 финала", [(49, 50, 9, 0), (53, 54, 9, 5), (51, 52, 10, 1), (55, 56, 10, 3)]),
    60: ("1/2 финала", [(57, 58, 13, 0), (59, 60, 14, 1)]),
    62: ("Финал", [(61, 62, 17, 4), (61, 62, 18, 0)]),
}


def playoff(g):
    n = len(g["results"])
    if n not in ROUNDS:
        return []
    stage, pairs = ROUNDS[n]
    table = tables(g) if n == 48 else {}
    finished = {m["number"]: m for m in g["results"]}

    def team(code, bronze):
        if isinstance(code, str):
            return table[code[0]][int(code[1]) - 1]["team"]
        m = finished[code]
        if bronze:
            return next(t for t in m["teams"] if t != m["winner"])
        return m["winner"]

    games = []
    for j, (a, b, day, stadium) in enumerate(pairs):
        number = n + j + 1
        bronze = number == 63
        games.append(
            dict(
                teams=[team(a, bronze), team(b, bronze)],
                number=number,
                date=f"2022-12-{day:02d}",
                hour=18 if number in (49, 52, 53, 55, 58, 60, 63, 64) else 22,
                stadium=stadium,
                group=None,
                stage="За 3-е место" if bronze else stage,
            )
        )
    return sorted(games, key=lambda m: (m["date"], m["hour"]))
