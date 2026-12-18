"""Commands shared by the solo and multiplayer HTTP APIs."""

from pydantic import BaseModel, Field

from src.squads import choose


class Lineup(BaseModel):
    formation: str
    xi: list[int | None] = Field(min_length=11, max_length=11)
    tactic: dict[str, int]
    captain: int
    penalty: int
    setpiece: int

    def apply(self, game, team):
        live = game["live"]
        choose(
            team,
            game["states"][team],
            self.formation,
            self.xi,
            self.tactic,
            dict(captain=self.captain, penalty=self.penalty, setpiece=self.setpiece),
            live,
        )
        if live:
            live.pop("lines", None)
