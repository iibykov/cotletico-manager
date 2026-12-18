import type { Moment } from "../model";

export const REPLAY_DURATION = 3100;
export const mix = (from: number, to: number, f: number) =>
  from + (to - from) * Math.min(1, Math.max(0, f));

// Compute one normalized frame independently of the browser and refresh rate.
export function trajectory(e: Moment, t: number) {
  const x = e.x!,
    y = e.y!,
    own = e.kind === "own",
    set = e.context === "free" || e.context === "penalty",
    corner = e.context === "corner" || e.context === "keeper";

  const dir = (e.minute + (e.player ?? 0)) % 2 ? -1 : 1;
  const shootout = e.kind === "converted" || e.kind === "missed";
  const firstX = set ? x : corner ? 104 : x - 19,
    firstY = set ? y : corner ? (dir > 0 ? 1 : 67) : y + dir * 11;
  const onLine = e.kind === "clearance",
    saved = e.kind === "save";
  const endX = saved
    ? 102.2
    : onLine
      ? 104.6
      : ["wide", "missed"].includes(e.kind)
        ? 108
        : e.kind === "woodwork"
          ? 105
          : 106.4;
  const endY =
    34 +
    dir *
      (["wide", "missed"].includes(e.kind)
        ? 7
        : e.kind === "woodwork"
          ? 3.66
          : saved
            ? 1.6
            : 2.6);
  const pass = Math.min(1, t / 0.49),
    shot = Math.max(0, Math.min(1, (t - 0.52) / 0.29)),
    rebound = Math.max(0, (t - 0.81) / 0.19);
  const bounce = e.kind === "woodwork" || onLine;
  const bx = mix(mix(firstX, x, pass), endX, shot) - (bounce ? rebound * 9 : 0);
  const by =
    mix(mix(firstY, y, pass), endY, shot) + dir * (bounce ? rebound * 4 : 0);
  const high =
    4 * pass * (1 - pass) * (set ? 0 : corner ? 3 : 0.8) +
    4 * shot * (1 - shot) * (set ? 1.8 : 1);
  return {
    x,
    y,
    own,
    set,
    dir,
    shootout,
    firstX,
    firstY,
    onLine,
    saved,
    endX,
    endY,
    pass,
    shot,
    bx,
    by,
    high,
  };
}
