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
from src.multiplayer import archive
from src.multiplayer.lan import GuestServer
from src.multiplayer.room import Room
from src.multiplayer.tunnel import Tunnel
from src.squads import CATALOG, DATA


class CreateRoom(BaseModel):
    team: str
    lan: bool = False
    internet: bool = False
    nickname: str = Field("", max_length=25)


class Move(BaseModel):
    code: str = Field(max_length=60)
    action: Literal[
        "preview",
        "chat",
        "interview",
        "recover",
        "suspend",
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
    nickname: str = Field("", max_length=25)
    number: int = 0
    answer: str = Field("", max_length=15)
    text: str = Field("", max_length=240)
    epoch: int = 0
    lineup: Lineup | None = None
    seen: int = -1


rooms: dict[str, Room] = {}
lock = threading.RLock()
server = GuestServer()
tunnel = Tunnel()


def share(guest):
    return server.start(guest, cleanup)


def cleanup():
    with lock:
        for code in list(rooms):
            if time.monotonic() - rooms[code].last > 7200:
                rooms.pop(code)
        if not any(room.lan for room in rooms.values()):
            server.stop()
        if not any(room.internet for room in rooms.values()):
            tunnel.stop()


def mount(app, catalog, dist):
    router = APIRouter()
    guest = FastAPI(openapi_url=None, docs_url=None, redoc_url=None)
    online = FastAPI(openapi_url=None, docs_url=None, redoc_url=None)
    for endpoint in (guest, online):
        endpoint.add_middleware(GZipMiddleware, minimum_size=4096)

    @online.get("/api/health")
    async def health():
        # No session, credentials or room identifier required for an invitation check.
        return JSONResponse({"guest": True}, headers={"Access-Control-Allow-Origin": "*"})

    @online.middleware("http")
    async def limit(request, call_next):
        if request.method == "POST":
            length = request.headers.get("content-length")
            if length is None:
                # A reverse proxy can forward a small JSON body using chunked encoding.
                size = 0
                chunks = []
                async for chunk in request.stream():
                    size += len(chunk)
                    if size > 16384:
                        return JSONResponse({"detail": "Запрос слишком большой"}, 413)
                    chunks.append(chunk)
                request._body = b"".join(chunks)
            elif not length.isdecimal() or len(length) > 6 or int(length) > 16384:
                return JSONResponse({"detail": "Запрос слишком большой"}, 413)
        response = await call_next(request)
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Frame-Options"] = "DENY"
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    def address(lan, internet, request):
        if internet:
            return tunnel.start(online, cleanup)
        return share(guest) if lan else str(request.base_url).rstrip("/")

    @app.post("/api/host")
    def host(d: CreateRoom, request: Request):
        if d.team not in CATALOG or d.lan and d.internet:
            raise HTTPException(422, "Неизвестная сборная")
        with lock:
            cleanup()
            if len(rooms) >= 20:
                raise HTTPException(409, "Закройте неиспользуемые комнаты")
            try:
                base = address(d.lan, d.internet, request)
            except ValueError as exc:
                raise HTTPException(409, str(exc)) from exc
            code, token = secrets.token_urlsafe(18), secrets.token_urlsafe(24)
            room = Room({token: d.team}, token, d.lan, base + "/#room=" + code)
            room.internet = d.internet
            room.names[d.team] = d.nickname.strip()
            archive.store(code, room)
            rooms[code] = room
            return dict(code=code, token=token, **room.snapshot(token))

    @router.post("/api/room")
    def move(d: Move, request: Request):
        with lock:
            cleanup()
            room = rooms.get(d.code)
            if request.app is app and d.action == "recover" and not room:
                room = archive.load(d.code)
                if not room or d.token != room.host:
                    raise HTTPException(403, "Неверный ключ ведущего")
                if len(rooms) >= 20:
                    raise HTTPException(409, "Слишком много комнат")
                try:
                    base = address(room.lan, room.internet, request)
                except ValueError as exc:
                    raise HTTPException(409, str(exc)) from exc
                room.invite = base + "/#room=" + d.code
                rooms[d.code] = room
            if (
                not room
                or (request.app is guest and not room.lan)
                or (request.app is online and not room.internet)
            ):
                raise HTTPException(404, "Комната закрыта или ссылка устарела")
            if d.action in ("join", "preview"):
                if d.action == "preview":
                    return dict(taken=list(room.members.values()), started=room.mode != "lobby")
                if room.mode != "lobby" or len(room.members) >= 8:
                    raise HTTPException(409, "Набор завершён")
                if d.team not in CATALOG or d.team in room.members.values():
                    raise HTTPException(409, "Сборная недоступна")
                token = secrets.token_urlsafe(24)
                room.last = time.monotonic()
                room.names[d.team] = d.nickname.strip()
                room.members[token] = d.team
                room.rev += 1
                archive.store(d.code, room)
                return dict(token=token, **room.snapshot(token))
            if d.token not in room.members or (request.app is not app and d.token == room.host):
                raise HTTPException(403, "Нужно войти в комнату")
            if d.action == "recover":
                room.last = time.monotonic()
                return dict(token=d.token, code=d.code, **room.snapshot(d.token))
            if d.action in ("close", "suspend") and d.token == room.host:
                if d.action == "suspend":
                    if room.mode == "live":
                        room.phase("paused")
                    archive.store(d.code, room)
                else:
                    archive.delete(d.code)
                rooms.pop(d.code)
                cleanup()
                return {"closed": True}
            prev = room.rev
            room.sync()
            try:
                room.act(d)
            except ValueError as exc:
                raise HTTPException(409, str(exc)) from exc
            if room.rev != prev:
                archive.store(d.code, room)
            if d.action == "poll" and room.rev == d.seen:
                return {"same": True}
            # Finished results change only on transitions to prepare/done.
            partial = d.seen >= 0 and d.epoch == room.epoch
            return JSONResponse(room.snapshot(d.token, partial))

    app.include_router(router)
    for endpoint in (guest, online):
        endpoint.include_router(router)
        endpoint.get("/api/catalog")(catalog)
        for folder in ("flags", "stadiums"):
            endpoint.mount("/" + folder, StaticFiles(directory=DATA / folder))
        if dist.exists():
            endpoint.mount("/", StaticFiles(directory=dist, html=True))
