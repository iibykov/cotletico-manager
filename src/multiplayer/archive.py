"""Private on-host snapshots. A room only becomes reachable after host recovery."""

import json
import os
import sqlite3
import time
import zlib
from contextlib import closing, contextmanager
from pathlib import Path

from src.multiplayer.room import Room
from src.squads import DATA

DB = Path(os.environ.get("COTLETICO_DB", DATA.parent / "saves.sqlite")).with_suffix(".rooms.sqlite")


@contextmanager
def connection():
    with closing(sqlite3.connect(DB, timeout=10)) as db, db:
        db.execute(
            "CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY, updated INTEGER, state BLOB)"
        )
        yield db


def store(code, room):
    # Monotonic times only have meaning while this process is running.
    data = {k: v for k, v in vars(room).items() if k not in ("last", "clock", "sent")}
    blob = zlib.compress(json.dumps(data, default=list, separators=(",", ":")).encode(), 1)
    with connection() as db:
        db.execute("INSERT OR REPLACE INTO rooms VALUES(?,?,?)", (code, int(time.time()), blob))


def load(code):
    with connection() as db:
        row = db.execute("SELECT state FROM rooms WHERE code=?", (code,)).fetchone()
    if not row:
        return None
    data = json.loads(zlib.decompress(row[0]))
    for k in ("ready", "skips"):
        data[k] = set(data[k])
    room = Room(**data)
    if room.mode == "live":
        room.phase("paused")
    room.rev += 1
    return room


def delete(code):
    with connection() as db:
        db.execute("DELETE FROM rooms WHERE code=?", (code,))
