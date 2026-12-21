"""Commands shared by the solo and multiplayer HTTP APIs."""

from pydantic import BaseModel, Field

from src.squads import choose


class Lineup(BaseModel):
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
        if live:
            live.pop("lines", None)
