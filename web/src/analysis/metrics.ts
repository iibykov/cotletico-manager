import { db, type Match } from "../model";
import { frames, type Frame } from "../pitch/filmData";
export function playerStats(side: number, id: number) {
  return {
    side,
    id,
    played: 0,
    x: 0,
    y: 0,
    passes: 0,
    ok: 0,
    won: 0,
    duels: 0,
    goals: 0,
    assists: 0,
    shots: 0,
    saves: 0,
    penalty: 0,
    rating: 6.0,
    heat: [] as [number, number, number][],
  };
}
export type Stats = ReturnType<typeof playerStats>;
export function totalRating(s: Stats) {
  return Math.max(
    1,
    Math.min(
      10,
      6.1 +
        s.goals * 1.12 +
        s.assists * 0.69 +
        s.saves * 0.29 +
        0.08 * (2 * s.won - s.duels) +
        0.027 * (s.ok - 0.72 * s.passes) +
        0.035 * s.shots -
        s.penalty,
    ),
  );
}
export function attackX(side: number, x: number) {
  return side ? 105 - x : x;
}
const cache = new WeakMap<Match, ReturnType<typeof calculate>>();
export function analyse(m: Match) {
  if (!cache.has(m)) cache.set(m, calculate(m));
  return cache.get(m)!;
}
function calculate(m: Match) {
  const players = [new Map<number, Stats>(), new Map<number, Stats>()];
  function get(side: number, id: number) {
    if (!players[side].has(id)) players[side].set(id, playerStats(side, id));
    return players[side].get(id)!;
  }
  const passes: { f: Frame; x: number; y: number }[] = [];
  const pressing = [
    { attempts: 0, won: 0 },
    { attempts: 0, won: 0 },
  ];
  const threat = Array.from(
    { length: Math.max(1, Math.ceil(m.minute / 5)) },
    () => [0, 0],
  );
  const data = frames(m);
  for (const f of data) {
    const { side, p, q, kind } = f;
    if (kind >= 12 && kind <= 14) continue;
    const actor = get(side, p);
    for (const a of f.players) {
      const s = get(a.side, a.id);
      const x = attackX(a.side, a.x);
      s.played++;
      s.x += x;
      s.y += a.y;
      if (f.index % 4 === 0) s.heat.push([a.side, x, a.y]);
    }
    const pos = f.players.find((a) => a.side === side && a.id === p);
    const x = attackX(side, pos?.x ?? f.x);
    const danger = threat[Math.floor((f.minute - 1) / 5)];
    danger[side] +=
      Math.max(0, (x - 50) / 45) + (kind >= 6 && kind <= 8 ? 3 : 0);
    if ([1, 2, 10, 11].includes(kind) && pos) {
      actor.passes++;
      if (kind === 1 || kind === 10) actor.ok++;
      passes.push({ f, x, y: pos.y });
    }
    if ([4, 5, 19, 20].includes(kind)) {
      const defender = get(1 - side, q);
      actor.duels++;
      defender.duels++;
      if (kind === 4) actor.won++;
      else defender.won++;
    }
    if (kind === 8) get(1 - side, q).saves++;
    if (x <= 42 && [2, 4, 5, 9, 20].includes(kind)) {
      pressing[1 - side].attempts++;
      if (kind === 2 || kind === 5 || kind === 20) pressing[1 - side].won++;
    }
  }
  for (const e of m.events) {
    if (e.player == null) continue;
    const a = get(e.kind === "own" ? 1 - e.side : e.side, e.player);
    if (e.xg != null) a.shots++;
    if (e.kind === "goal") {
      a.goals++;
      if (e.other != null) get(e.side, e.other).assists++;
    }
    if (e.kind === "yellow") a.penalty += 0.27;
    if (["red", "second", "own"].includes(e.kind)) a.penalty += 1.3;
  }
  const list = players.flatMap((byId) => Array.from(byId.values()));
  for (const a of list) {
    if (a.played) {
      a.x /= a.played;
      a.y /= a.played;
    }
    if (db.teams[m.teams[a.side]].players[a.id].role === "G")
      a.penalty += m.score[1 - a.side] * 0.33;
    a.rating = totalRating(a);
  }
  return { list, pressing, passes, threat };
}
export function rounds(results: Match[]) {
  const counts: Record<string, number> = {},
    groups: Record<string, Match[]> = {};
  for (const m of results) {
    if (m.group) counts[m.group] = (counts[m.group] || 0) + 1;
    const key = m.group ? "Тур " + Math.ceil(counts[m.group] / 2) : m.stage;
    (groups[key] ??= []).push(m);
  }
  return groups;
}
export function eleven(matches: Match[]) {
  const all = matches
    .flatMap((m) =>
      analyse(m).list.map((a) => ({ ...a, team: m.teams[a.side] })),
    )
    .sort((a, b) => b.rating - a.rating);
  const unique = all.filter(
    (x, i) => all.findIndex((y) => y.id === x.id && y.team === x.team) === i,
  );
  return ["G", "D", "M", "F"].flatMap((role, i) =>
    unique
      .filter((a) => db.teams[a.team].players[a.id].role === role)
      .slice(0, [1, 4, 3, 3][i]),
  );
}
