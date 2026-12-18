import type { Moment } from "../model";

export function replayDuration(e: Moment) {
  return e.receive ? 4700 : 3100;
}
const unit = (f: number) => Math.min(1, Math.max(0, f));
export const mix = (from: number, to: number, f: number) =>
  from + (to - from) * unit(f);
export const smooth = (f: number) => unit(f) ** 2 * (3 - 2 * unit(f));
export type Frame = ReturnType<typeof trajectory>;

// Metres, facing the right goal. No random draws or frame-to-frame integration.
export function trajectory(e: Moment, t: number) {
  const x = e.x!,
    y = e.y!,
    own = e.kind === "own",
    set = e.context === "free" || e.context === "penalty",
    corner = e.context === "corner" || e.context === "keeper";
  const dir = (e.minute + (e.player ?? 0)) % 2 ? -1 : 1;
  const shootout = e.kind === "converted" || e.kind === "missed";
  const carry = e.context === "play" && !!e.receive;
  const [rx, ry] = carry ? e.receive! : [x, y];
  const firstX = set ? x : corner ? 104 : own ? 94 : rx - 17,
    firstY = set
      ? y
      : corner
        ? dir > 0
          ? 1
          : 67
        : own
          ? 34 + dir * 27
          : Math.min(64, Math.max(4, ry + dir * 10));
  const onLine = e.kind === "clearance",
    saved = e.kind === "save";
  const wide = ["wide", "missed"].includes(e.kind);
  const endX = saved
    ? 102.2
    : onLine
      ? 104.6
      : wide
        ? 108
        : e.kind === "woodwork"
          ? 105
          : 106.4;
  const endY =
    34 + dir * (wide ? 7 : e.kind === "woodwork" ? 3.66 : saved ? 1.6 : 2.6);
  const arrival = carry ? 0.255 : 0.5,
    release = carry ? 0.73 : 0.525;
  const pass = unit(t / arrival),
    travel = unit((t - arrival) / (release - arrival));
  const flight = carry
    ? Math.max(0.09, Math.hypot(endX - x, endY - y) / 116)
    : 0.285;
  const shot = unit((t - release) / flight);
  const rebound = unit(
    (t - release - flight) / Math.max(0.025, 1 - release - flight),
  );
  const bounce = e.kind === "woodwork" || onLine;
  // Small pushes ahead of the runner, keeping both recorded contact points exact.
  const stride = travel + 0.045 * Math.sin(travel * 6 * Math.PI);
  const bend = dir * 1.35 * Math.sin(travel * Math.PI) ** 2;
  const ballX = mix(rx, x, stride),
    ballY = mix(ry, y, stride) + bend;
  const bx =
    mix(mix(firstX, ballX, pass), endX, shot) - (bounce ? rebound * 8 : 0);
  const by =
    mix(mix(firstY, ballY, pass), endY, shot) +
    dir * (bounce ? rebound * 4 : 0);
  const high =
    4 * pass * (1 - pass) * (set ? 0 : corner ? 3 : own ? 1.5 : 0.35) +
    4 * shot * (1 - shot) * (set ? 1.6 : 0.85);
  const approach = smooth(pass);
  const runnerX =
    mix(rx - (set ? 5 : 6), rx - 1.6, approach) +
    (x - rx) * travel +
    1.3 * smooth((t - release) / 0.24);
  const runnerY = mix(ry + dir * 3, ry, approach) + (y - ry) * travel + bend;
  const dive = smooth((shot - 0.12) / 0.88);
  const keeperX = mix(
    e.context === "penalty" ? 104.7 : 103.5,
    saved ? 102.2 : 103,
    dive,
  );
  const angle = set ? 34 : 34 + (mix(ry, y, travel) - 34) * 0.13;
  const keeperY = mix(
    angle,
    34 + dir * (saved ? 1.6 : wide ? 2.3 : 1.55),
    dive,
  );
  const passerX = firstX + (corner ? -3 : 5) * t,
    passerY = firstY + (34 - firstY) * t * 0.16;
  return {
    x,
    y,
    rx,
    ry,
    own,
    set,
    corner,
    dir,
    shootout,
    firstX,
    firstY,
    onLine,
    saved,
    endX,
    endY,
    pass,
    travel,
    shot,
    bx,
    by,
    high,
    runnerX,
    runnerY,
    keeperX,
    keeperY,
    passerX,
    passerY,
    t,
    release,
  };
}
