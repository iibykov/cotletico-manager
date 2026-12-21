type PlayerName = { name: string; short: string; genitive: string };
export type Player = {
  number?: number;
  birth?: string;
  style?: string;
  traits?: Record<string, number>;
  adjusted?: boolean;
  skills?: Record<string, number>;
  market?: {
    value?: number;
    date?: string;
    height?: number;
    foot?: "left" | "right" | "both";
    season?: {
      minutes_played: number;
      goals: number;
      assists: number;
      yellow_cards: number;
      red_cards: number;
    };
  };
  ru: PlayerName;
  genitive?: string;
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
  preferences: Record<string, string[][]>;
  shapes: Record<string, Record<"attack" | "defend", [number, number][]>>;
  teams: Record<string, Nation>;
  groups: Record<string, string[]>;
  formations: string[];
  stadiums: { name: string; city: string; image_path: string }[];
};
export type Talk = "trust" | "focus" | "push";
export type Weather = { kind: "wind" | "hot" | "rain" | "clear"; temp: number };
export type Fixture = {
  weather?: Weather;
  teams: string[];
  number: number;
  stage: string;
  date: string;
  hour: number;
  group: string | null;
  stadium: number;
};
export type Moment = {
  rival?: number;
  keeper?: number;
  direction?: number;
  routine?: string;
  combo?: string;
  added?: number;
  minutes?: number;
  plan?: string;
  x?: number;
  y?: number;
  xg?: number;
  minute: number;
  frame?: number;
  side: number;
  kind: string;
  player: number | null;
  other: number | null;
  reason?: "foul" | "offside";
  receive?: [number, number];
  shape?: { line: number; press: number; backs: number };
  context?: "free" | "keeper" | "play" | "penalty" | "corner";
};
export type Match = Fixture & {
  track?: string;
  commentaryKey?: number;
  added?: number;
  halftime?: boolean;
  period?: number;
  chemistry?: number[];
  spirit?: number[];
  talks?: Talk[];
  touches?: [number, number, number][];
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
  marking?: Record<number, { target: number; mode: "tight" | "press" }>;
  board?: Partial<
    Record<
      "attack" | "defend",
      { formation: string; points: [number, number][] }
    >
  >;
  corner?: string;
  free?: string;
  orders?: Record<number, string>;
  morale: number;
  previous: number[];
  talk: Talk;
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
export type Game = TournamentState & {
  edition: number;
  id: number;
  rev: number;
  seed: number;
};
export type TournamentState = {
  interviews?: Record<string, string>;
  interviewEdition?: string[];
  engine?: "spatial" | "classic";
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
  | "press"
  | "analysis"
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
  g: TournamentState;
  go: (v: Screen) => void;
  send: (
    action: string,
    extra?: object,
  ) => Promise<TournamentState | undefined>;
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
let current: Catalog;
let legacy: Catalog | undefined;
let original: Catalog;
export async function selectEdition(edition: number, language: Language) {
  if (edition !== 2022) legacy ??= await api<Catalog>("catalog?legacy=true");
  const next = edition === 2022 ? current : legacy!;
  if (next !== original) {
    original = next;
    selectLanguage(language);
  }
}
export type Language = "auto" | "ru" | "original";
export const initialLanguage = (localStorage.getItem("playerNames") ||
  "auto") as Language;
export function selectLanguage(lang: Language) {
  const russian =
    lang === "auto" ? navigator.language.split("-")[0] === "ru" : lang === "ru";
  db = russian
    ? {
        ...original,
        teams: Object.fromEntries(
          Object.entries(original.teams).map(([key, t]) => [
            key,
            { ...t, players: t.players.map((p) => ({ ...p, ...p.ru })) },
          ]),
        ),
      }
    : original;
}
export async function init() {
  original = current = await api<Catalog>("catalog");
  selectLanguage(initialLanguage);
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

export const clock = (e: { minute: number; added?: number }) =>
  e.minute + (e.added ? "+" + e.added : "") + "′";
export function playerName(m: Match, e: Moment) {
  return e.player === null
    ? ""
    : db.teams[m.teams[e.kind === "own" ? 1 - e.side : e.side]].players[
        e.player
      ].short;
}
