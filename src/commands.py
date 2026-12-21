"""Commands shared by the solo and multiplayer HTTP APIs."""

from typing import Literal

from pydantic import BaseModel, Field

from src.squads import CATALOG, FORMATIONS, choose


class Shape(BaseModel):
    formation: str
    points: list[tuple[int, int]] = Field(min_length=11, max_length=11)


class Mark(BaseModel):
    target: int
    mode: Literal["tight", "press"]


class Lineup(BaseModel):
    board: dict[Literal["attack", "defend"], Shape] = Field(default_factory=dict)
    marking: dict[int, Mark] = Field(default_factory=dict, max_length=10)
    corner: Literal["auto", "near", "far", "short"] = "auto"
    free: Literal["auto", "direct", "layoff"] = "auto"
    formation: str
    xi: list[int | None] = Field(min_length=11, max_length=11)
    tactic: dict[str, int]
    orders: dict[int, str] = Field(default_factory=dict, max_length=40)
    captain: int
    penalty: int
    setpiece: int

    def apply(self, game, team):
        live = game["live"]
        squad = game["states"][team]
        if any(
            not 0 <= i < len(squad["energy"])
            or job not in ("auto", "hold", "playmaker", "wing", "false9", "run", "press", "screen")
            for i, job in self.orders.items()
        ):
            raise ValueError("Проверьте индивидуальные установки")
        opponent = next(t for t in (live or game["pending"][0])["teams"] if t != team)
        for phase in self.board.values():
            if phase.formation not in FORMATIONS or any(
                not 1 <= x <= 104 or not 1 <= y <= 67 for x, y in phase.points
            ):
                raise ValueError("Проверьте расстановку на доске")
        if any(
            i not in self.xi[1:] or not 0 <= order.target < len(CATALOG[opponent]["players"])
            for i, order in self.marking.items()
        ):
            raise ValueError("Проверьте персональную опеку")
        choose(
            team,
            game["states"][team],
            self.formation,
            self.xi,
            self.tactic,
            dict(captain=self.captain, penalty=self.penalty, setpiece=self.setpiece),
            live,
        )
        squad["orders"] = {str(i): job for i, job in self.orders.items()}
        squad.update(
            board={k: v.model_dump(mode="json") for k, v in self.board.items()},
            marking={str(i): v.model_dump() for i, v in self.marking.items()},
            corner=self.corner,
            free=self.free,
        )
        if live:
            live.pop("lines", None)
