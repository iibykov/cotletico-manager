"""Rebuild the pre-kickoff snapshot from local David Cariboo CSVs, without network access."""

import csv
import json
from argparse import ArgumentParser
from collections import Counter
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "data/2022"
START = "2021-11-20"
END = "2022-11-20"
FIELDS = ["minutes_played", "goals", "assists", "yellow_cards", "red_cards"]


def read(path):
    with path.open(encoding="utf-8-sig", newline="") as source:
        yield from csv.DictReader(source)


def snapshot(links, players, values, appearances):
    ids = {str(v): k for k, v in links.items()}
    if len(ids) != len(links):
        raise ValueError("Duplicate market player")
    result = {}
    for p in players:
        if key := ids.get(p["player_id"]):
            result[key] = dict(
                height=int(p["height_in_cm"] or 0) or None,
                foot=p["foot"] or None,
                position=p["sub_position"],
            )
    for row in values:
        key = ids.get(row["player_id"])
        if key and result[key].get("date", "") < row["date"] < END:
            value = int(row["market_value_in_eur"] or 0)
            if value > 0:
                result[key].update(value=value, date=row["date"])
    for row in appearances:
        key = ids.get(row["player_id"])
        if key and START <= row["date"] < END and int(row["minutes_played"] or 0) > 0:
            totals = result[key].setdefault("season", Counter())
            totals.update({k: int(row[k] or 0) for k in FIELDS})
    if result.keys() != links.keys():
        raise ValueError("Missing linked player")
    return result


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    folder = parser.parse_args().directory
    data = snapshot(
        json.loads((DATA / "links.json").read_text()),
        *(read(folder / f"{key}.csv") for key in ["players", "player_valuations", "appearances"]),
    )
    (DATA / "market.json").write_text(json.dumps(data, indent=2, sort_keys=True) + "\n")
