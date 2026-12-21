"""The manager may give one public response after each of their games."""


def interview(game, team, number, answer):
    match = next((m for m in reversed(game["results"]) if team in m["teams"]), None)
    if not match or match["number"] != number or answer not in ("credit", "blame", "calm"):
        raise ValueError("Это интервью уже недоступно")
    key = f"{number}/{team}"
    archive = game.setdefault("interviews", {})
    if key in archive:
        raise ValueError("Интервью уже опубликовано")
    archive[key] = answer
    game.setdefault("interviewEdition", []).append(key)
    if not game["champion"]:
        s = game["states"][team]
        s["morale"] = max(25, min(95, s["morale"] + {"credit": 2, "calm": 1, "blame": -2}[answer]))
