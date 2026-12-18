"""Room registry and HTTP routes. Only the host app can create rooms."""

import secrets
import threading
import time
from typing import Literal

from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.gzip import GZipMiddleware

from src.commands import Lineup
from src.multiplayer.lan import GuestServer
from src.multiplayer.room import Room
from src.squads import CATALOG, DATA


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


rooms: dict[str, Room] = {}
lock = threading.RLock()
server = GuestServer()


def share(guest):
    return server.start(guest, cleanup)


def cleanup():
    with lock:
        for code in list(rooms):
            if time.monotonic() - rooms[code].last > 7200:
                rooms.pop(code)
        if not any(room.lan for room in rooms.values()):
            server.stop()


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
