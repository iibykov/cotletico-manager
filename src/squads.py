"""Static player catalogue and per-career squad management."""

import json
from pathlib import Path

from src.profiles import ability, build, skill
from src.team import Team

DATA = Path(__file__).resolve().parents[1] / "data"
GROUPS = json.loads((DATA / "group.json").read_text())
TEAMS = {t.name: t for t in Team.from_json_file(DATA / "players.json", DATA / "flags.json")}
NAMES = {
    "Qatar": "Катар",
    "Ecuador": "Эквадор",
    "Senegal": "Сенегал",
    "Netherlands": "Нидерланды",
    "England": "Англия",
    "Iran": "Иран",
    "USA": "США",
    "Wales": "Уэльс",
    "Argentina": "Аргентина",
    "Saudi_Arabia": "Саудовская Аравия",
    "Mexico": "Мексика",
    "Poland": "Польша",
    "France": "Франция",
    "Australia": "Австралия",
    "Denmark": "Дания",
    "Tunisia": "Тунис",
    "Spain": "Испания",
    "Costa_Rica": "Коста-Рика",
    "Germany": "Германия",
    "Japan": "Япония",
    "Belgium": "Бельгия",
    "Canada": "Канада",
    "Morocco": "Марокко",
    "Croatia": "Хорватия",
    "Brazil": "Бразилия",
    "Serbia": "Сербия",
    "Switzerland": "Швейцария",
    "Cameroon": "Камерун",
    "Portugal": "Португалия",
    "Ghana": "Гана",
    "Uruguay": "Уругвай",
    "South_Korea": "Южная Корея",
}
FORMATIONS = ["4-4-2", "4-3-3", "3-5-2", "4-5-1", "5-3-2", "3-4-3", "5-4-1"]
TACTICS = ["style", "press", "tempo", "passing", "width", "line"]
POSITIONS = {
    "GK": "G",
    **dict.fromkeys("LB CB RB LWB RWB".split(), "D"),
    **dict.fromkeys("CDM LM CM RM CAM".split(), "M"),
    **dict.fromkeys("LW RW ST SS".split(), "F"),
}
LABELS = {
    "C. Ronaldo": "Ronaldo",
    "Neymar": "Neymar",
    "Alisson": "Alisson",
    "Bruno Miguel": "B. Fernandes",
}


def catalogue(team):
    t = TEAMS[team]
    return dict(
        name=NAMES[team],
        rating=round(t.get_rating() / 11, 1),
        flag=t.flag.split("/")[-1],
        players=[
            dict(
                name=f"{p.name} {p.surname}" if p.name != p.surname else p.name,
                short=LABELS.get(p.name, p.surname),
                pos=p.position,
                role=POSITIONS[p.position],
                rating=p.rating,
            )
            for p in t.players
        ],
    )


LEGACY = {t: catalogue(t) for t in TEAMS}
# Index translations by the original spelling, never by mutable lineup position.
RUSSIAN = json.loads((DATA / "names.ru.json").read_text(encoding="utf-8"))
for team, nation in LEGACY.items():
    for player in nation["players"]:
        player["ru"] = RUSSIAN[team][player["name"]]

CATALOG = build(NAMES, TEAMS)


def roster(team, s):
    return (CATALOG if s.get("edition") == 2022 else LEGACY)[team]["players"]


if set(CATALOG) != set(NAMES) or set(CATALOG) != {t for g in GROUPS.values() for t in g}:
    raise ValueError("Group and squad lists disagree")


def slots(formation):
    return "G" + "".join(role * int(n) for role, n in zip("DMF", formation.split("-"), strict=True))


def preferences(formation):
    """Preferred positions for each slot, from the left touchline to the right."""
    d, m, f = map(int, formation.split("-"))
    backs = ["CB"] * 3 if d == 3 else ["LB LWB"] + ["CB"] * (d - 2) + ["RB RWB"]
    middle = {
        3: ["CM CAM", "CDM", "CM CAM"],
        4: ["LM", "CDM", "CM CAM", "RM"],
        5: ["LM", "CM", "CDM", "CM CAM", "RM"],
    }[m]
    forwards = {1: ["ST"], 2: ["LW SS", "ST RW"], 3: ["LW", "ST SS", "RW"]}[f]
    return [pos.split() for pos in ["GK", *backs, *middle, *forwards]]


def fresh(team, edition=2022, positional=False):
    n = len(roster(team, {"edition": edition}))
    s = dict(
        edition=edition,
        morale=65,
        previous=[],
        talk="trust",
        formation="4-4-2",
        tactic=dict.fromkeys(TACTICS, 0),
        xi=[],
        energy=[100.0] * n,
        injury=[0] * n,
        ban=[0] * n,
        yellows=[0] * n,
        captain=None,
        penalty=None,
        setpiece=None,
    )
    if positional:
        s["positional"] = True
    auto(team, s)
    return s


def effective(p, energy, role):
    penalty = 0 if role == p["role"] else (35 if "G" in (role, p["role"]) else 8)
    return (
        (ability(p["skills"], role) if "skills" in p else p["rating"])
        - penalty
        - (100 - energy) * 0.22
    )


def available(s, i):
    return not (s["injury"][i] or s["ban"][i])


def field_players(team, xi, s=None):
    """Both the actual keeper and registered keepers are ineligible for standards."""
    players = roster(team, s) if s is not None else CATALOG[team]["players"]
    return [p for p in xi[1:] if p is not None and players[p]["role"] != "G"]


def assign(team, s):
    players = roster(team, s)
    field = field_players(team, s["xi"], s)
    for key, attribute in [("captain", None), ("penalty", "finish"), ("setpiece", "pass")]:
        pool = s["xi"] if key == "captain" else field
        if s[key] is None or s[key] not in pool:
            s[key] = max(
                (i for i in pool if i is not None),
                key=lambda i: skill(players[i], attribute) if attribute else players[i]["rating"],
            )


def auto(team, s):
    players = roster(team, s)
    pool = [i for i in range(len(players)) if available(s, i)]
    if len(pool) < 11:
        raise ValueError("Недостаточно доступных игроков")
    s["xi"] = []
    lanes = preferences(s["formation"]) if s.get("positional") else [[]] * 11
    for role, preferred in zip(slots(s["formation"]), lanes, strict=True):
        i = max(
            pool,
            key=lambda i: (
                players[i]["role"] == role,
                effective(players[i], s["energy"][i], role) + 8 * (players[i]["pos"] in preferred),
            ),
        )
        s["xi"].append(i)
        pool.remove(i)
    assign(team, s)


def choose(team, s, form, xi, tactic, roles, live=None):
    if (
        form not in FORMATIONS
        or set(tactic) != set(TACTICS)
        or any(v not in (-1, 0, 1) for v in tactic.values())
    ):
        raise ValueError("Неверные настройки тактики")
    ids = [i for i in xi if i is not None]
    if (
        len(xi) != 11
        or len(ids) != len(set(ids))
        or len(ids) != len(set(s["xi"]) - {None})
        or xi[0] is None
        or any(i < 0 or i >= len(s["energy"]) or not available(s, i) for i in ids)
    ):
        raise ValueError("Проверьте состав и доступность игроков")
    if set(roles) != {"captain", "penalty", "setpiece"} or not set(roles.values()) <= set(ids):
        raise ValueError("Назначьте капитана и исполнителей из состава")
    eligible = field_players(team, xi, s)
    if roles["penalty"] not in eligible or roles["setpiece"] not in eligible:
        raise ValueError("Для пенальти и угловых выберите полевого игрока")
    if live:
        side = live["teams"].index(team)
        left = live["out"][side]
        incoming = set(ids) - set(s["xi"])
        outgoing = set(s["xi"]) - set(ids) - {None}
        if incoming.intersection(left) or live["subs"][side] + len(incoming) > 5 + (
            live.get("period", 0) >= 2
        ):
            raise ValueError("Замена невозможна")
        for old, new in zip(sorted(outgoing), sorted(incoming), strict=True):
            left.append(old)
            live["subs"][side] += 1
            live["events"].append(
                dict(
                    minute=live["minute"],
                    added=live.get("added", 0),
                    side=side,
                    kind="sub",
                    player=new,
                    other=old,
                )
            )
            live["used"][side].append(new)
    if live and live.get("field"):
        field = live["field"]
        old = s["xi"]
        points = field["points"][side]
        # Swapping positions changes destinations, not where a player is standing.
        vacant = iter(k for k, id in enumerate(old) if id not in xi or id is None)
        indices = [old.index(id) if id is not None and id in old else next(vacant) for id in xi]
        field["points"][side] = [points[k] for k in indices]
        if live["owner"] == side:
            field["carrier"] = indices.index(field["carrier"])
    s.update(formation=form, xi=xi, tactic=tactic, **roles)
