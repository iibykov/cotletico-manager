export type Player = {
  name: string;
  short: string;
  pos: string;
  role: string;
  rating: number;
};
export type Nation = {
  name: string;
  flag: string;
  players: Player[];
  rating: number;
};
export type Catalog = {
  teams: Record<string, Nation>;
  groups: Record<string, string[]>;
  formations: string[];
  stadiums: { name: string; city: string; image_path: string }[];
};
export type Fixture = {
  teams: string[];
  number: number;
  stage: string;
  date: string;
  hour: number;
  group: string | null;
  stadium: number;
};
export type Moment = {
  minute: number;
  side: number;
  kind: string;
  player: number | null;
  other: number | null;
};
export type Match = Fixture & {
  minute: number;
  score: number[];
  pens: number[] | null;
  events: Moment[];
  stats: Record<string, number>[];
  subs: number[];
  out: number[][];
  winner: string | null;
};
export type Squad = {
  formation: string;
  xi: (number | null)[];
  energy: number[];
  ban: number[];
  injury: number[];
  yellows: number[];
  tactic: Record<string, number>;
  captain: number;
  penalty: number;
  setpiece: number;
};
export type Result = {
  team: string;
  id: number;
  played: number;
  goals: number;
  assists: number;
  cards: number;
  value: number;
};
export type Row = {
  team: string;
  played: number;
  win: number;
  draw: number;
  loss: number;
  gf: number;
  ga: number;
  gd: number;
  points: number;
};
export type Game = {
  id: number;
  rev: number;
  seed: number;
  team: string;
  champion: string | null;
  squad: Squad;
  results: Match[];
  pending: Fixture[];
  live: Match | null;
  ranking: Result[];
  best: Result[];
  tables: Record<string, Row[]>;
};
export type Save = {
  id: number;
  team: string | null;
  champion: string | null;
  played: number;
  updated: number;
};
export type Screen =
  | "home"
  | "choose"
  | "history"
  | "hub"
  | "squad"
  | "match"
  | "tables"
  | "calendar"
  | "leaders"
  | "bracket";
export type Controls = {
  g: Game;
  go: (v: Screen) => void;
  send: (action: string, extra?: object) => Promise<Game | undefined>;
  open: (m: Match) => void;
  busy: boolean;
};
export let db: Catalog;
export async function api<T>(url: string, body?: object): Promise<T> {
  const res = await fetch(
    "/api/" + url,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const data = await res.json();
  if (!res.ok)
    throw Error(
      typeof data.detail === "string"
        ? data.detail
        : "Не удалось сохранить изменения",
    );
  return data;
}
export async function init() {
  db = await api<Catalog>("catalog");
}
export const name = (t: string) => db.teams[t].name;
export const group = (t: string) =>
  Object.keys(db.groups).find((k) => db.groups[k].includes(t))!;
export const date = (m: Fixture) =>
  new Date(m.date + "T12:00:00").toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
  }) +
  " · " +
  m.hour +
  ":00";
export function expectation(t: string) {
  const n = Object.keys(db.teams)
    .sort((a, b) => db.teams[b].rating - db.teams[a].rating)
    .indexOf(t);
  return n < 4
    ? "Выиграть чемпионат"
    : n < 8
      ? "Выйти в полуфинал"
      : n < 16
        ? "Выйти в четвертьфинал"
        : "Выйти из группы";
}
