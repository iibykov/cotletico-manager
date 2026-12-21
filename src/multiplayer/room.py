"""State transitions for one tournament. Callers serialize all access."""

import secrets
import time
from dataclasses import dataclass, field

from src.coaching import TALKS, speech
from src.press import interview
from src.schedule import tables
from src.tournament import awards, new, play, seek, start


@dataclass
class Room:
    members: dict[str, str]
    host: str
    lan: bool
    invite: str
    internet: bool = False
    names: dict = field(default_factory=dict)
    messages: list = field(default_factory=list)
    sent: dict = field(default_factory=dict)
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

    def _begin(self, token):
        if token != self.host or len(self.members) < 2 or self.mode != "lobby":
            raise ValueError("Для старта нужны ведущий и хотя бы один соперник")
        self.game = new(None, secrets.randbits(30))
        self.game["managers"] = list(self.members.values())
        seek(self.game)
        self.phase("prepare")

    def _remove(self, team):
        departed = next((k for k, v in self.members.items() if v == team), None)
        if not departed:
            raise ValueError("Участник уже вышел")
        del self.members[departed]
        if self.game:
            self.game["managers"].remove(team)
            self.phase("paused" if self.mode == "live" else self.mode)

    def _talk(self, team, talk):
        if talk not in TALKS:
            raise ValueError("Выберите установку")
        g = self.game
        if self.mode == "prepare" and team in g["pending"][0]["teams"]:
            g["states"][team]["talk"] = talk
        if self.mode == "interval" and team in g["live"]["teams"]:
            speech(g["live"], g["live"]["teams"].index(team), talk)

    def _ready(self, team):
        g = self.game
        self.ready.add(team)
        self.skips.discard(team)
        if self.ready == self.actors():
            if not g["live"]:
                start(g)
            g["live"]["halftime"] = False
            self.phase("live")

    def act(self, d):
        team = self.members[d.token]
        if d.action == "interview" and self.game:
            interview(self.game, team, d.number, d.answer)
            self.rev += 1
            return
        if d.action == "chat":
            text = d.text.strip()
            if not text or time.monotonic() - self.sent.get(team, -100) < 0.65:
                raise ValueError("Подождите немного перед отправкой")
            self.sent[team] = time.monotonic()
            self.messages.append(
                dict(
                    team=team,
                    text=text,
                    minute=(self.game and self.game["live"] or {}).get("minute"),
                    id=self.rev,
                )
            )
            self.messages = self.messages[-60:]
            self.rev += 1
            return
        if d.action == "poll":
            return
        if d.epoch != self.epoch:
            raise ValueError("Этап уже изменился. Дождитесь обновления.")
        if d.action == "ready" and team in self.ready:
            raise ValueError("Вы уже подтвердили готовность")
        if d.action in ("ready", "skip") and team in self.actors():
            self._talk(team, d.talk)
        if d.action == "begin":
            self._begin(d.token)
        elif d.action == "remove" and d.token == self.host and d.team != team:
            self._remove(d.team)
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
            d.lineup.apply(g, team)
        elif d.action == "ready":
            self._ready(team)
        else:
            raise ValueError("Действие недоступно")
        self.rev += 1

    def snapshot(self, token, partial=False):
        team = self.members[token]
        data = dict(
            team=team,
            players=list(self.members.values()),
            names=self.names,
            messages=self.messages,
            internet=self.internet,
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
                    if k
                    not in ("seed", "commentaryKey", "lines", "talks", "starting", "width", "field")
                }
            data["game"] = dict(
                interviews=g.get("interviews", {}),
                interviewEdition=g.get("interviewEdition", []),
                engine=g.get("engine", "classic"),
                team=team,
                squad=g["states"][team],
                live=live,
                pending=g["pending"],
                champion=g["champion"],
            )
            if not partial:
                results = [
                    {k: v for k, v in m.items() if k != "commentaryKey"} for m in g["results"]
                ]
                data["game"].update(results=results, tables=tables(g), **awards(g))
            else:
                data["partial"] = True
        return data
