"""Reproducible sample of whole tournaments with all sides on automatic selection."""

from argparse import ArgumentParser
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from functools import partial

from src.tournament import finish, new


def sample(seed, engine="spatial"):
    game = new(None, seed, engine)
    finish(game)
    matches = game["results"]
    events = [e for m in matches for e in m["events"]]
    return (
        game["champion"],
        sum(sum(m["score"]) for m in matches),
        sum(s["shots"] for m in matches for s in m["stats"]),
        sum(m["winner"] is None for m in matches),
        sum(bool(m["pens"]) for m in matches),
        sum(e["kind"] == "goal" and e.get("context") == "keeper" for e in events),
        sum(e["kind"] == "var" for e in events),
        sum(e["kind"] == "disallowed" for e in events),
    )


def main():
    parser = ArgumentParser()
    parser.add_argument("--cups", type=int, default=100)
    parser.add_argument("--jobs", type=int, default=2)
    parser.add_argument("--engine", choices=["spatial", "classic"], default="spatial")
    args = parser.parse_args()
    if min(args.cups, args.jobs) < 1:
        parser.error("Use positive values")
    with ProcessPoolExecutor(args.jobs) as pool:
        winners, goals, shots, draws, pens, keepers, reviews, disallowed = zip(
            *pool.map(partial(sample, engine=args.engine), range(args.cups), chunksize=10)
        )
    n = args.cups
    print(f"{n} cups / {n * 64} games")
    print(f"Goals per game: {sum(goals) / (64 * n):.3f}")
    print(f"Shots per game: {sum(shots) / (64 * n):.3f}")
    print(f"Group draws: {sum(draws) / (48 * n):.2%}")
    print(f"Shoot-outs per cup: {sum(pens) / n:.3f}")
    print(f"Keeper goals: {sum(keepers)}")
    print(f"VAR reviews: {sum(reviews)}, goals disallowed: {sum(disallowed)}")
    print(Counter(winners).most_common())


if __name__ == "__main__":
    main()
