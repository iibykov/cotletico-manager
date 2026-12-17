"""Run one full tournament without the web application."""

from argparse import ArgumentParser

from src.schedule import tables
from src.squads import CATALOG
from src.tournament import awards, finish, new


def main():
    parser = ArgumentParser()
    parser.add_argument("--seed", type=int, default=2022)
    args = parser.parse_args()
    g = new(None, args.seed)
    finish(g)
    for k, table in tables(g).items():
        print("Group", k, *(f"{r['team']} ({r['points']})" for r in table))
    for m in g["results"][48:]:
        print(m["stage"], *m["teams"], m["score"], m["pens"] or "")
    print("Champion:", g["champion"])
    for r in sorted(awards(g)["ranking"], key=lambda r: -r["goals"])[:5]:
        print(r["team"], CATALOG[r["team"]]["players"][r["id"]]["name"], r["goals"])


if __name__ == "__main__":
    main()
