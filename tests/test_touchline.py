import pytest
from fastapi.testclient import TestClient

from src import api, rooms
from src.coaching import coach, cohesion
from src.tournament import finish, new, play, start


def test_coaching():
    g = new("Qatar", 2)
    start(g)
    m = g["live"]
    sides = [g["states"][t] for t in m["teams"]]
    home, away = sides
    assert cohesion(home) == 60
    home["previous"] = home["xi"][:]
    assert cohesion(home) == 95
    home["previous"].pop()
    assert cohesion(home) == 90
    m["minute"] = 80
    m["score"] = [1, 0]
    assert coach(m, 1, sides) == "chase"
    assert away["tactic"]["style"] == 1
    m["score"] = [1, 2]
    assert coach(m, 1, sides) == "protect"
    assert away["tactic"]["style"] == -1
    m["score"] = [1, 1]
    home["tactic"]["press"] = 1
    assert coach(m, 1, sides) == "counter"
    assert away["tactic"]["passing"] == 1


def test_fatigue_and_morale():
    def energy(weather, talk):
        g = new("Qatar", 2)
        g["pending"][0]["weather"]["kind"] = weather
        s = g["states"]["Qatar"]
        s["talk"] = talk
        play(g, 10)
        value = s["energy"][s["xi"][0]]
        play(g)
        m = g["results"][0]
        assert s["previous"] == m["starting"][0]
        assert s["morale"] == (72 if m["winner"] == "Qatar" else 59 if m["winner"] else 65)
        return value

    normal = energy("clear", "trust")
    assert energy("hot", "trust") < normal
    assert energy("clear", "push") < normal


def test_pitch_matches_ledger():
    g = new(None, 1)
    finish(g)
    kinds = set()
    for m in g["results"]:
        for side, x, y in m["touches"]:
            assert side in (0, 1) and 0 <= x <= 105 and 0 <= y <= 68
        for side in (0, 1):
            shots = [e for e in m["events"] if e["side"] == side and "xg" in e]
            assert len(shots) == m["stats"][side]["shots"]
            assert sum(e["xg"] for e in shots) == pytest.approx(m["stats"][side]["xg"])
            assert all([side, e["x"], e["y"]] in m["touches"] for e in shots)
        for i, e in enumerate(m["events"]):
            kinds.add(e["kind"])
            if e["kind"] == "own":
                assert e["player"] in m["used"][1 - e["side"]] and "xg" not in e
            if e["kind"] == "free":
                shot = m["events"][i + 1]
                assert shot["context"] == "free" and e["player"] == shot["player"]
            if e["kind"] == "added":
                assert any(
                    f["minute"] == e["minute"] and f["added"] == e["minutes"] for f in m["events"]
                )
    assert {"own", "free", "plan", "added"} <= kinds


def test_halftime_survives_reload(tmp_path, monkeypatch):
    monkeypatch.setattr(api, "DB", tmp_path / "solo.sqlite")
    c = TestClient(api.app)
    c.post("/api/games", json={"team": "Qatar", "seed": 1})
    path = "/api/games/1"

    def move(action, status=200, **extra):
        rev = c.get(path).json()["rev"]
        r = c.post(path, json=dict(action=action, rev=rev, **extra))
        assert r.status_code == status
        return r.json()

    move("talk", talk="focus")
    assert move("start")["live"]["talks"][0] == "focus"
    move("talk", 422, talk="push")
    for _ in range(4):
        move("tick", steps=15)
    half = c.get(path).json()["live"]
    assert half["halftime"] and half["minute"] == 45 and half["added"] > 0
    move("tick", 422)
    move("talk", talk="push")
    after = move("tick")["live"]
    assert after["minute"] == 46 and after["talks"][0] == "push" and not after["added"]
    assert move("skip")["results"][0]["events"][-1]["kind"] == "end"


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setattr(api, "DB", tmp_path / "isolated.sqlite")
    monkeypatch.setattr(rooms, "rooms", {})
    monkeypatch.setattr(rooms.archive, "DB", tmp_path / "rooms.sqlite")
    yield TestClient(api.app)
    rooms.rooms.clear()
    rooms.cleanup()
    assert not api.DB.exists()


def test_shared_tournament(client):
    host = client.post("/api/host", json={"team": "Qatar"}).json()
    code, owner = host["code"], host["token"]
    room = rooms.rooms[code]

    def move(token, action, status=200, **args):
        data = dict(action=action, token=token, epoch=room.epoch, code=code)
        r = client.post("/api/room", json={**data, **args})
        assert r.status_code == status, r.text[:200]
        return r.json()

    move("", "poll", 403)
    move(owner, "begin", 409)
    move("", "join", 409, team="Qatar")
    guest = move("", "join", team="Ecuador")["token"]
    move(guest, "begin", 409)
    move(guest, "close", 409)
    prepare = move(owner, "begin")
    assert "seed" not in prepare["game"]
    move("", "join", 409, team="Brazil")
    move(guest, "ready", 409, epoch=1)
    move(owner, "lineup", lineup=prepare["game"]["squad"])
    assert move(owner, "ready", talk="push")["mode"] == "prepare"
    assert move(guest, "ready", talk="focus")["mode"] == "live"
    assert room.game["live"]["talks"] == ["push", "focus"]
    assert move(owner, "pause")["mode"] == "paused"
    move(owner, "ready")
    move(guest, "ready")
    room.clock -= 30
    half = move(guest, "poll")
    assert half["mode"] == "interval" and "seed" not in half["game"]["live"]
    assert move(owner, "poll", seen=half["rev"]) == {"same": True}
    assert move(owner, "ready", talk="focus")["mode"] == "interval"
    assert move(guest, "ready", talk="push")["mode"] == "live"
    assert room.game["live"]["talks"] == ["focus", "push"]
    assert move(owner, "skip")["mode"] == "live"
    move(guest, "skip")
    tokens = {"Qatar": owner, "Ecuador": guest}
    for _ in range(17):
        if room.mode == "done":
            break
        for t in room.actors():
            move(tokens[t], "skip")
    assert room.mode == "done"
    final = move(owner, "poll")["game"]
    assert len(final["results"]) == 64
    assert final["results"] == move(guest, "poll")["game"]["results"]
    move(owner, "close")
    move(guest, "poll", 404)


def test_lan_routes_are_separate(client, monkeypatch):
    def share(guest):
        nonlocal other
        other = TestClient(guest)
        return "http://testserver"

    other = None
    monkeypatch.setattr(rooms, "share", share)
    local = client.post("/api/host", json={"team": "Brazil"}).json()
    shared = client.post("/api/host", json={"team": "Qatar", "lan": True}).json()
    assert other.get("/api/catalog").is_success
    assert other.get("/api/games").status_code == 404
    assert not other.post("/api/host", json={"team": "England"}).is_success
    join = dict(action="join", team="Ecuador")
    assert other.post("/api/room", json=dict(join, code=local["code"])).status_code == 404
    code = shared["code"]
    player = other.post("/api/room", json=dict(join, code=code)).json()
    assert player["team"] == "Ecuador"
    request = dict(code=code, token=shared["token"], epoch=1, action="remove", team="Ecuador")
    assert client.post("/api/room", json=request).is_success
    poll = dict(code=code, token=player["token"], action="poll")
    assert other.post("/api/room", json=poll).status_code == 403
    rooms.rooms[code].last -= 7300
    rooms.cleanup()
    assert code not in rooms.rooms


def test_partial_room_snapshot_is_private_and_requires_the_same_phase(client):
    host = client.post("/api/host", json={"team": "Qatar"}).json()
    code = host["code"]
    other = client.post("/api/room", json=dict(code=code, action="join", team="Ecuador")).json()

    def move(who, action, state):
        return client.post(
            "/api/room",
            json=dict(
                code=code,
                action=action,
                token=who["token"],
                epoch=state["epoch"],
                seen=state["rev"],
            ),
        ).json()

    prep = move(host, "begin", host)
    ready = move(other, "ready", prep)
    assert ready["partial"] and "results" not in ready["game"]
    assert ready["game"]["team"] == "Ecuador"
    start = move(host, "ready", ready)
    assert "partial" not in start and "results" in start["game"]
    fresh = move(other, "poll", prep)
    assert "partial" not in fresh
    assert not {"seed", "states"} & fresh["game"].keys()
    assert not {"seed", "lines", "talks", "starting", "width"} & fresh["game"]["live"].keys()


def test_external_guest_isolated_chat_suspend_recovery(client, monkeypatch):
    def publish(app, cleanup):
        nonlocal remote
        remote = TestClient(app)
        return "https://example.test"

    remote = None
    monkeypatch.setattr(rooms.tunnel, "start", publish)
    local = client.post("/api/host", json=dict(team="Japan")).json()
    host = client.post("/api/host", json=dict(team="Qatar", internet=True, nickname="Кот")).json()
    code, owner = host["code"], host["token"]
    assert host["invite"] == "https://example.test/#room=" + code
    assert remote.get("/api/health").json() == {"guest": True}
    assert remote.get("/api/games").status_code == 404
    assert remote.get("/api/catalog").status_code == 200
    assert remote.post("/api/host", json=dict(team="Japan")).status_code != 200
    assert (
        remote.post("/api/room", json=dict(action="preview", code=local["code"])).status_code == 404
    )
    assert remote.post("/api/room", content="x" * 17000).status_code == 413

    def send(c, action, token="", status=200, **extra):
        r = c.post("/api/room", json=dict(code=code, token=token, action=action, **extra))
        assert r.status_code == status, r.text[:160]
        if c is remote:
            assert owner not in r.text
        return r.json()

    send(remote, "recover", owner, 403)
    other = send(remote, "join", team="Ecuador", nickname="Тренер")["token"]
    spectator = send(remote, "join", team="Japan")["token"]
    msg = send(remote, "chat", other, text=" ⚽ ")
    assert msg["messages"][0]["text"] == "⚽"
    assert send(client, "poll", owner)["names"]["Ecuador"] == "Тренер"
    prep = send(client, "begin", owner, epoch=host["epoch"])
    send(client, "ready", owner, epoch=prep["epoch"])
    live = send(remote, "ready", other, epoch=prep["epoch"])
    assert live["mode"] == "live"
    rooms.rooms[code].clock -= 2
    seen = send(remote, "poll", spectator)
    assert seen["game"]["live"]["track"] and "field" not in seen["game"]["live"]
    send(remote, "pause", spectator, 409, epoch=live["epoch"])
    rooms.rooms.clear()
    send(remote, "recover", other, 404)
    send(client, "recover", other, 403)
    resumed = send(client, "recover", owner)
    assert resumed["mode"] == "paused" and resumed["messages"] == msg["messages"]
    assert resumed["game"]["live"]["track"].startswith(seen["game"]["live"]["track"])
    assert send(remote, "recover", other)["team"] == "Ecuador"
    assert send(client, "suspend", owner) == {"closed": True}
    send(remote, "poll", other, 404)
    assert send(client, "recover", owner)["mode"] == "paused"
    send(client, "close", owner)
    assert rooms.archive.load(code) is None


def test_configured_https_proxy_uses_only_guest_listener(client, monkeypatch):
    import socket

    import httpx2

    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    monkeypatch.setenv("COTLETICO_GUEST_PORT", str(port))
    monkeypatch.setenv("COTLETICO_PUBLIC_URL", "http://example.test")
    assert client.post("/api/host", json=dict(team="Qatar", internet=True)).status_code == 409
    monkeypatch.setenv("COTLETICO_PUBLIC_URL", "https://example.test/")
    h = client.post("/api/host", json=dict(team="Qatar", internet=True)).json()
    assert h["invite"].startswith("https://example.test/#room=")
    with httpx2.Client(base_url=f"http://127.0.0.1:{port}", trust_env=False) as remote:
        assert remote.get("/api/health").json() == {"guest": True}
        assert remote.get("/api/games").status_code == 404
        assert remote.post("/api/host", json=dict(team="England")).status_code != 200
        other = remote.post(
            "/api/room", json=dict(action="join", code=h["code"], team="Ecuador")
        ).json()
        assert other["team"] == "Ecuador"
        msg = remote.post(
            "/api/room",
            json=dict(action="chat", code=h["code"], token=other["token"], text="Привет!"),
        )
        assert msg.json()["messages"][0]["text"] == "Привет!"
    client.post("/api/room", json=dict(action="close", code=h["code"], token=h["token"]))
    assert not rooms.tunnel.alive()
