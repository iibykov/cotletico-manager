"""Loopback-only single user API. The browser sends decisions, never game state."""

import json
import os
import secrets
import sqlite3
import time
import zlib
from contextlib import closing, contextmanager
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from src.coaching import TALKS, init_match, prepare, speech
from src.commands import Lineup
from src.press import interview
from src.rooms import mount
from src.schedule import STADIUMS, tables
from src.simulation.shape import anchors
from src.squads import CATALOG, DATA, FORMATIONS, GROUPS, LEGACY, assign, auto, preferences
from src.tournament import awards, finish, new, play, seek, start

DB = Path(os.environ.get("COTLETICO_DB", DATA.parent / "saves.sqlite"))
app = FastAPI(title="Cotletico Manager")
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"])


@contextmanager
def connection():
    with closing(sqlite3.connect(DB, timeout=10)) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS careers (
         id INTEGER PRIMARY KEY, rev INTEGER, updated INTEGER, team TEXT,
         champion TEXT, played INTEGER, state BLOB)""")
        db.row_factory = sqlite3.Row
        yield db


def load(db, id):
    row = db.execute("SELECT rev,state FROM careers WHERE id=?", (id,)).fetchone()
    if not row:
        raise HTTPException(404, "Сохранение не найдено")
    game = json.loads(zlib.decompress(row["state"]))
    # Repair legacy selections in memory only. Completed match records stay intact.
    if not game["champion"]:
        prepare(game)
        if game["live"]:
            init_match(game["live"], [game["states"][t] for t in game["live"]["teams"]])
        for team, squad in game["states"].items():
            assign(team, squad)
    return row["rev"], game


def save(db, id, rev, g):
    blob = zlib.compress(json.dumps(g, separators=(",", ":"), ensure_ascii=False).encode(), 1)
    args = (rev + 1, int(time.time()), g["team"], g["champion"], len(g["results"]), blob)
    if id is None:
        return db.execute("INSERT INTO careers VALUES(NULL,?,?,?,?,?,?)", args).lastrowid
    cur = db.execute(
        "UPDATE careers SET rev=?,updated=?,team=?,champion=?,played=?,state=? WHERE id=? AND rev=?",
        (*args, id, rev),
    )
    if not cur.rowcount:
        raise HTTPException(409, "Игра изменена в другом окне. Обновите страницу.")
    return id


def view(id, rev, g, partial=False):
    result = dict(
        interviews=g.get("interviews", {}),
        interviewEdition=g.get("interviewEdition", []),
        engine=g.get("engine", "classic"),
        edition=next(iter(g["states"].values())).get("edition", 0),
        id=id,
        rev=rev,
        team=g["team"],
        live=g["live"],
        pending=g["pending"],
        squad=g["states"].get(g["team"]),
    )
    if not partial:
        result.update(
            seed=g["seed"],
            results=g["results"],
            champion=g["champion"],
            tables=tables(g),
            **awards(g),
        )
    return result


class Create(BaseModel):
    engine: Literal["spatial", "classic"] = "spatial"
    team: str | None = None
    seed: int | None = Field(None, ge=0, le=2**31 - 1)


class Decision(BaseModel):
    rev: int
    number: int = 0
    answer: str = ""
    talk: str = "trust"
    action: Literal["interview", "talk", "start", "tick", "skip", "finish", "lineup", "auto"]
    steps: int = Field(1, ge=1, le=15)
    lineup: Lineup | None = None


@app.get("/api/catalog")
def catalog(legacy: bool = False):
    return dict(
        preferences={f: preferences(f) for f in FORMATIONS},
        shapes={f: dict(attack=anchors(f, True), defend=anchors(f, False)) for f in FORMATIONS},
        teams=LEGACY if legacy else CATALOG,
        groups=GROUPS,
        formations=FORMATIONS,
        stadiums=STADIUMS,
    )


@app.get("/api/games")
def history():
    with connection() as db:
        return [
            dict(row)
            for row in db.execute(
                "SELECT id,rev,team,champion,played,updated FROM careers ORDER BY updated DESC,id DESC"
            )
        ]


@app.post("/api/games")
def create(data: Create):
    if data.team is not None and data.team not in CATALOG:
        raise HTTPException(422, "Выберите сборную")
    g = new(data.team, data.seed if data.seed is not None else secrets.randbits(30), data.engine)
    if not data.team:
        finish(g)
    with connection() as db:
        return view(save(db, None, 0, g), 1, g)


@app.get("/api/games/{id}")
def resume(id: int):
    with connection() as db:
        return view(id, *load(db, id))


@app.post("/api/games/{id}")
def decide(id: int, d: Decision):
    with connection() as db:
        rev, g = load(db, id)
        if rev != d.rev:
            raise HTTPException(409, "Игра изменена в другом окне. Обновите страницу.")
        if g["champion"] and d.action != "interview":
            raise HTTPException(409, "Турнир завершён")
        team = g["team"]
        if not team:
            raise HTTPException(409, "Нет тренера")
        s = g["states"][team]
        try:
            if d.action == "interview":
                interview(g, team, d.number, d.answer)
            elif d.action == "talk":
                if d.talk not in TALKS or team not in (g["live"] or g["pending"][0])["teams"]:
                    raise ValueError("Установка недоступна")
                if g["live"]:
                    speech(g["live"], g["live"]["teams"].index(team), d.talk)
                    g["live"]["halftime"] = False
                else:
                    s["talk"] = d.talk
            elif d.action == "start":
                start(g)
            elif d.action == "finish":
                finish(g)
            elif d.action in ("tick", "skip"):
                if d.action == "tick" and not g["live"]:
                    raise ValueError("Матч не начался")
                if d.action == "tick" and g["live"]["halftime"]:
                    raise ValueError("Дайте установку на второй тайм")
                if play(
                    g,
                    d.steps if d.action == "tick" else 160,
                    stop_at_half=d.action == "tick" and team in g["live"]["teams"],
                ):
                    seek(g)
            elif d.action == "auto" and not g["live"] and team in g["pending"][0]["teams"]:
                auto(team, s)
            elif (
                d.action == "lineup"
                and d.lineup
                and team in (g["live"] or g["pending"][0])["teams"]
            ):
                d.lineup.apply(g, team)
            else:
                raise ValueError("Действие недоступно")
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        save(db, id, rev, g)
        return view(id, rev + 1, g, partial=bool(g["live"]))


for folder in ("flags", "stadiums"):
    app.mount("/" + folder, StaticFiles(directory=DATA / folder))
dist = Path(os.environ.get("COTLETICO_UI", DATA.parent / "web" / "dist"))
mount(app, catalog, dist)
if dist.exists():
    app.mount("/", StaticFiles(directory=dist, html=True))
