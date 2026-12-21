import type { Match } from "../model";
export const actions = [
  "Розыгрыш",
  "Пас",
  "Перехват",
  "Ведение",
  "Обводка",
  "Отбор",
  "Удар",
  "Гол",
  "Сейв",
  "Фол",
  "Навес",
  "Офсайд",
  "Серия пенальти",
  "Пенальти · гол",
  "Пенальти · не забит",
  "Автогол",
  "VAR · отменён",
];
export type Point = { id: number; x: number; y: number; side: number };
export type Frame = {
  minute: number;
  added: number;
  side: number;
  kind: number;
  p: number;
  q: number;
  x: number;
  y: number;
  z: number;
  players: Point[];
  index: number;
};
export function frames(m: Match) {
  const bytes = atob(m.track || "");
  const data: Frame[] = [];
  for (let a = 0; a + 75 <= bytes.length; a += 75) {
    const n = (j: number) => bytes.charCodeAt(a + j);
    const players: Point[] = [];
    for (let k = 9; k < 75; k += 3)
      if (n(k) !== 255)
        players.push({
          id: n(k),
          x: n(k + 1) / 2,
          y: n(k + 2) / 2,
          side: +(k >= 42),
        });
    data.push({
      index: data.length,
      minute: n(0),
      added: n(1),
      side: n(2),
      kind: n(3),
      p: n(4),
      q: n(5),
      x: n(6) / 2 - 2,
      y: n(7) / 2,
      z: n(8) / 3,
      players,
    });
  }
  return data;
}
export function sequence(data: Frame[], mode: number, focus?: number) {
  if (focus != null)
    return data.slice(
      Math.max(0, focus - ([13, 14].includes(data[focus]?.kind) ? 1 : 6)),
      focus + 1,
    );
  if (mode === 0) return data;
  const show = new Set<number>();
  for (const f of data) {
    if (
      f.kind >= 12 ||
      (mode === 1 ? [6, 7, 8, 10, 11] : [7, 8]).includes(f.kind)
    )
      for (let i = f.index - (mode === 1 ? 6 : 4); i <= f.index; i++)
        show.add(i);
  }
  return data.filter((f) => show.has(f.index));
}

// The animation clock is compressed. Travel is in metres, with linear
// deceleration on the grass and a ballistic vertical component for lofted balls.
export function ballAt(a: Frame, b: Frame, progress: number) {
  const t = Math.max(0, Math.min(1, progress));
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (b.kind === 3) {
    // Two short touches, keeping the ball within reaching distance.
    const lead =
      Math.min(0.14, 1.1 / Math.max(1, length)) *
      Math.abs(Math.sin(2 * Math.PI * t));
    const pos = Math.min(1, t + lead);
    return { x: a.x + dx * pos, y: a.y + dy * pos, z: 0 };
  }
  const shot = [6, 7, 8, 13, 14, 15, 16].includes(b.kind);
  const fraction = Math.min(1, shot ? t / 0.69 : t);
  const seconds = 2 * Math.sqrt((2 * b.z) / 9.81);
  const time = seconds * fraction;
  const z = 4.905 * time * (seconds - time);
  const drag = b.z > 1 || shot ? 0.04 : Math.min(0.22, length * 0.009);
  const pos = fraction * (1 + drag * (1 - fraction));
  return { x: a.x + dx * pos, y: a.y + dy * pos, z };
}
