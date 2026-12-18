"""Private, in-memory cups. The optional LAN listener has no career routes."""

import secrets
import socket
import subprocess
import sys
import threading
import time
from dataclasses import dataclass, field
from ipaddress import ip_address, ip_network
from typing import Literal

import uvicorn
from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.gzip import GZipMiddleware

from src.coaching import TALKS, speech
from src.schedule import tables
from src.squads import CATALOG, DATA, choose
from src.tournament import awards, new, play, seek, start


class Lineup(BaseModel):
    formation: str
    xi: list[int | None] = Field(min_length=11, max_length=11)
    tactic: dict[str, int]
    captain: int
    penalty: int
    setpiece: int


class CreateRoom(BaseModel):
    team: str
    lan: bool = False


class Move(BaseModel):
    code: str = Field(max_length=60)
    action: Literal[
        "preview",
        "join",
        "remove",
        "poll",
        "begin",
        "lineup",
        "ready",
        "pause",
        "skip",
        "close",
        "withdraw",
    ]
    token: str = Field("", max_length=64)
    team: str = ""
    talk: str = "trust"
    epoch: int = 0
    lineup: Lineup | None = None
    seen: int = -1


@dataclass
class Room:
    members: dict[str, str]
    host: str
    lan: bool
    invite: str
    game: dict | None = None
    ready: set[str] = field(default_factory=set)
    skips: set[str] = field(default_factory=set)
    mode: str = "lobby"
    epoch: int = 1
    rev: int = 1
    last: float = field(default_factory=time.monotonic)
    clock: float = 0

    def phase(self, mode):
        self.mode = mode
        self.epoch += 1
        self.ready.clear()
        self.skips.clear()
        self.clock = time.monotonic()

    def actors(self):
        if not self.game or self.game["champion"]:
            return set()
        fixture = self.game["live"] or self.game["pending"][0]
        return set(fixture["teams"]).intersection(self.members.values()) or {
            self.members[self.host]
        }

    def progress(self, steps, fast=False):
        if play(self.game, steps, stop_at_half=not fast):
            seek(self.game)
            self.phase("done" if self.game["champion"] else "prepare")
        elif self.game["live"]["halftime"]:
            self.phase("interval")
        self.rev += 1

    def sync(self):
        self.last = time.monotonic()
        if self.mode == "live":
            ticks = min(160, int((self.last - self.clock) * 4))
            if ticks:
                self.clock += ticks / 4
                self.progress(ticks)

    def act(self, d):
        team = self.members[d.token]
        if d.action == "poll":
            return
        if d.epoch != self.epoch:
            raise ValueError("Этап уже изменился. Дождитесь обновления.")
        if d.action == "ready" and team in self.ready:
            raise ValueError("Вы уже подтвердили готовность")
        if d.action in ("ready", "skip") and team in self.actors():
            if d.talk not in TALKS:
                raise ValueError("Выберите установку")
            g = self.game
            if self.mode == "prepare" and team in g["pending"][0]["teams"]:
                g["states"][team]["talk"] = d.talk
            if self.mode == "interval" and team in g["live"]["teams"]:
                speech(g["live"], g["live"]["teams"].index(team), d.talk)
        if d.action == "begin":
            if d.token != self.host or len(self.members) < 2 or self.mode != "lobby":
                raise ValueError("Для старта нужны ведущий и хотя бы один соперник")
            self.game = new(None, secrets.randbits(30))
            self.game["managers"] = list(self.members.values())
            seek(self.game)
            self.phase("prepare")
        elif d.action == "remove" and d.token == self.host and d.team != team:
            departed = next((k for k, v in self.members.items() if v == d.team), None)
            if not departed:
                raise ValueError("Участник уже вышел")
            del self.members[departed]
            if self.game:
                self.game["managers"].remove(d.team)
                self.phase("paused" if self.mode == "live" else self.mode)
        elif team not in self.actors():
            raise ValueError("Сейчас играет другая сборная")
        elif d.action == "pause" and self.mode == "live":
            self.phase("paused")
        elif d.action == "skip":
            self.ready.discard(team)
            self.skips.add(team)
            if self.skips == self.actors():
                self.progress(160, True)
        elif d.action == "withdraw":
            self.ready.discard(team)
            self.skips.discard(team)
        elif self.mode not in ("prepare", "paused", "interval") or team in self.ready:
            raise ValueError("Дождитесь следующей остановки")
        elif d.action == "lineup" and d.lineup:
            g = self.game
            if team not in (g["live"] or g["pending"][0])["teams"]:
                raise ValueError("Состав недоступен")
            line = d.lineup
            choose(
                team,
                g["states"][team],
                line.formation,
                line.xi,
                line.tactic,
                dict(captain=line.captain, penalty=line.penalty, setpiece=line.setpiece),
                g["live"],
            )
            if g["live"]:
                g["live"].pop("lines", None)
        elif d.action == "ready":
            g = self.game
            self.ready.add(team)
            self.skips.discard(team)
            if self.ready == self.actors():
                if not g["live"]:
                    start(g)
                g["live"]["halftime"] = False
                self.phase("live")
        else:
            raise ValueError("Действие недоступно")
        self.rev += 1

    def snapshot(self, token, partial=False):
        team = self.members[token]
        data = dict(
            team=team,
            players=list(self.members.values()),
            host=token == self.host,
            invite=self.invite,
            actors=sorted(self.actors()),
            ready=sorted(self.ready),
            skips=sorted(self.skips),
            mode=self.mode,
            rev=self.rev,
            epoch=self.epoch,
        )
        g = self.game
        if g:
            # A client receives only its own lineup. Do not send future RNG state.
            live = g["live"]
            if live:
                live = {
                    k: v
                    for k, v in live.items()
                    if k not in ("seed", "lines", "talks", "starting", "width")
                }
            data["game"] = dict(
                team=team,
                squad=g["states"][team],
                live=live,
                pending=g["pending"],
                champion=g["champion"],
            )
            if not partial:
                data["game"].update(results=g["results"], tables=tables(g), **awards(g))
            else:
                data["partial"] = True
        return data


rooms: dict[str, Room] = {}
lock = threading.RLock()
listener = None
address = ""
networks = [ip_network(prefix) for prefix in ("192.168.0.0/16", "10.0.0.0/8", "172.16.0.0/12")]


def local_address():
    options = []
    if sys.platform == "darwin":
        for interface in ("en0", "en1"):
            options.append(
                subprocess.run(
                    ["/usr/sbin/ipconfig", "getifaddr", interface],
                    capture_output=True,
                    text=True,
                    timeout=2,
                ).stdout.strip()
            )
    try:
        options.extend(socket.gethostbyname_ex(socket.gethostname())[2])
    except OSError:
        pass
    for value in options:
        if value and any(ip_address(value) in net for net in networks):
            return value
    raise ValueError(
        "Нет адреса локальной сети. Подключитесь к Wi-Fi или выберите игру на одном компьютере."
    )


def share(guest):
    global listener, address
    if listener and not listener.should_exit:
        return address
    host = local_address()
    sock = socket.socket()
    try:
        sock.bind((host, 0))
        sock.listen()
    except OSError:
        sock.close()
        raise ValueError("Не удалось открыть комнату в локальной сети") from None
    address = f"http://{host}:{sock.getsockname()[1]}"
    listener = uvicorn.Server(
        uvicorn.Config(guest, log_level="warning", access_log=False, lifespan="off")
    )

    def serve(server):
        timer = threading.Event()

        def sweep():
            while not timer.wait(30):
                cleanup()

        threading.Thread(target=sweep, daemon=True).start()
        try:
            server.run(sockets=[sock])
        finally:
            timer.set()
            sock.close()

    threading.Thread(target=serve, args=(listener,), daemon=True).start()
    return address


def cleanup():
    with lock:
        for code in list(rooms):
            if time.monotonic() - rooms[code].last > 7200:
                rooms.pop(code)
        if listener and not any(room.lan for room in rooms.values()):
            listener.should_exit = True


def mount(app, catalog, dist):
    router = APIRouter()
    guest = FastAPI(openapi_url=None, docs_url=None, redoc_url=None)
    guest.add_middleware(GZipMiddleware, minimum_size=4096)

    @app.post("/api/host")
    def host(d: CreateRoom, request: Request):
        if d.team not in CATALOG:
            raise HTTPException(422, "Неизвестная сборная")
        with lock:
            cleanup()
            if len(rooms) >= 20:
                raise HTTPException(409, "Закройте неиспользуемые комнаты")
            try:
                base = share(guest) if d.lan else str(request.base_url).rstrip("/")
            except ValueError as exc:
                raise HTTPException(409, str(exc)) from exc
            code, token = secrets.token_urlsafe(18), secrets.token_urlsafe(24)
            room = Room({token: d.team}, token, d.lan, base + "/#room=" + code)
            rooms[code] = room
            return dict(code=code, token=token, **room.snapshot(token))

    @router.post("/api/room")
    def move(d: Move, request: Request):
        with lock:
            cleanup()
            room = rooms.get(d.code)
            if not room or (request.app is guest and not room.lan):
                raise HTTPException(404, "Комната закрыта или ссылка устарела")
            if d.action in ("join", "preview"):
                if room.mode != "lobby" or len(room.members) >= 8:
                    raise HTTPException(409, "Набор завершён")
                if d.action == "preview":
                    return dict(taken=list(room.members.values()))
                if d.team not in CATALOG or d.team in room.members.values():
                    raise HTTPException(409, "Сборная недоступна")
                token = secrets.token_urlsafe(24)
                room.last = time.monotonic()
                room.members[token] = d.team
                room.rev += 1
                return dict(token=token, **room.snapshot(token))
            if d.token not in room.members:
                raise HTTPException(403, "Нужно войти в комнату")
            if d.action == "close" and d.token == room.host:
                rooms.pop(d.code)
                cleanup()
                return {"closed": True}
            room.sync()
            try:
                room.act(d)
            except ValueError as exc:
                raise HTTPException(409, str(exc)) from exc
            if d.action == "poll" and room.rev == d.seen:
                return {"same": True}
            # Finished results change only on transitions to prepare/done.
            partial = d.seen >= 0 and d.epoch == room.epoch
            return JSONResponse(room.snapshot(d.token, partial))

    app.include_router(router)
    guest.include_router(router)
    guest.get("/api/catalog")(catalog)
    for folder in ("flags", "stadiums"):
        guest.mount("/" + folder, StaticFiles(directory=DATA / folder))
    if dist.exists():
        guest.mount("/", StaticFiles(directory=dist, html=True))
