import type { Moment } from "../model";
import {
  replayDuration,
  trajectory,
  mix,
  smooth,
  type Frame,
} from "./trajectory";

type Point = [number, number];
const lane = (y: number) => Math.max(3, Math.min(65, y));

// The covering line drops together. Only the nearest defender steps out.
// Every target is a continuous function of time, including on paused replays.
export function movement(e: Moment, f: Frame, missing: number[]) {
  const attack: Point[] = [],
    defence: Point[] = [];
  if (f.shootout) return { attack, defence };
  const { x, y, rx, ry, pass, travel, dir, t, corner, set, own } = f;
  const { line, press, backs } = e.shape ?? { line: 0, press: 0, backs: 4 };
  const penalty = e.context === "penalty",
    free = e.context === "free";
  const run = smooth(t / (f.release + 0.13)),
    advance = 0.36 * smooth(pass) + 0.64 * smooth(travel);
  const activeX = mix(rx, x, travel),
    activeY = mix(ry, y, travel);
  const focusY = mix(f.firstY, activeY, smooth(t / 0.48));
  const shift = (focusY - 34) * 0.38;
  const depth = penalty
    ? 82
    : corner
      ? 96
      : free
        ? Math.min(x + 11, 97)
        : Math.min(
            98.7,
            Math.max(76, activeX + 4.6 - line * 2.7 + advance * 1.8),
          );
  const lineSize = Math.min(backs, 10 - missing[1 - e.side] - Number(own));
  const gap = corner ? 6.6 : 11.2;
  const mark = Math.max(
    0,
    Math.min(
      lineSize - 1,
      Math.round((ry - 34 - (ry - 34) * 0.38) / gap + (lineSize - 1) / 2),
    ),
  );
  for (let i = 0; i < lineSize; i++) {
    const offset = (i - (lineSize - 1) / 2) * gap;
    let dx = depth - Math.abs(offset) * 0.075;
    let dy = 34 + offset + shift;
    if (f.onLine && i === lineSize - 1) {
      dx = mix(99, 104.6, smooth(t / f.release));
      dy = mix(39, f.endY, smooth(t / f.release));
    } else if (free && i < 3) {
      dx = x + 9.3;
      dy = mix(y, 34, 9.3 / (105 - x)) + (i - 1) * 3.7;
    } else if (!penalty && !free && !own && i === mark) {
      const close = smooth((t - 0.05 + press * 0.07) / (f.release * 0.83));
      dx = mix(dx, Math.min(102, activeX + 2.6 - press * 0.75), close);
      dy = mix(dy, activeY + dir * (3.45 - press * 0.45), close);
    } else if (!penalty && !free) {
      dy += (activeY - 34) * 0.08 * run;
      dx += 0.85 * run;
    }
    defence.push([dx, lane(dy)]);
  }
  const rest = 10 - missing[1 - e.side] - Number(own) - lineSize;
  const middle = Math.min(rest, 4);
  for (let i = 0; i < rest; i++) {
    const mid = i < middle;
    const lateral = mid
      ? (i - (middle - 1) / 2) * 13
      : (i - middle - (rest - middle - 1) / 2) * 19;
    const follow = smooth((t - 0.03 * (i % 3)) / 0.86);
    defence.push([
      depth - (mid ? 17 : 36) + (mid ? 4 : 2) * follow - press * 2,
      lane(34 + lateral + shift * (mid ? 0.78 : 0.42)),
    ]);
  }
  // Keeper, covering players, supporting midfield, then diagonal runs at the far post.
  const count = 9 + Number(set || own) - missing[e.side];
  if (e.context !== "keeper") attack.push([12 + 2 * run, 34 + shift * 0.2]);
  const base = penalty ? 82 : corner ? 97 : free ? x - 3 : rx;
  for (let i = 0; attack.length < count; i++) {
    const progress = smooth((t - 0.05 * (i % 3)) / 0.95);
    const side = i % 2 ? 1 : -1;
    let ax = base - 50 + progress * 4,
      ay = 34 + side * 14 + shift * 0.3;
    if (i === 2) {
      ax = base - 42 + progress * 5;
      ay = 34 + shift * 0.3;
    }
    if (i === 3 || i === 4) {
      ax = base - 30 + progress * 8;
      ay = 34 + side * 19 + shift * 0.55;
    }
    if (i === 5) {
      ax = base - 24 + progress * 10;
      ay = 34 - shift * 0.4;
    }
    if (i >= 6) {
      const width = corner ? 11 : 19;
      ax = base - (i === 8 ? 10 : 7) + progress * (corner ? 7 : 12);
      // On a wide carry, the near winger cuts inside as the far winger attacks the far post.
      const channel = (ry - 34) * side > 10 && !set && !corner ? 6 : width;
      ay = 34 + (i === 8 ? 0 : side * (channel - progress * 5)) + shift * 0.25;
    }
    attack.push([Math.min(penalty ? 81 : 101, ax), lane(ay)]);
  }
  return { attack, defence };
}

// Plan off-ball runs at fixed time steps. Track the tactical targets with inertia,
// leaving room for the ball carrier, passer and keeper. Rendering only interpolates.
export function planRuns(e: Moment, missing: number[]) {
  const samples = 90;
  const frames: Point[][] = [];
  let split = 0;
  for (let k = 0; k <= samples; k++) {
    const f = trajectory(e, k / samples);
    const { attack, defence } = movement(e, f, missing);
    split = attack.length;
    const target = attack.concat(defence);
    const fixed: Point[] = [
      [f.runnerX, f.runnerY],
      [f.keeperX, f.keeperY],
    ];
    if (!f.set) fixed.push([f.passerX, f.passerY]);
    const last = frames[k - 1];
    const positions = target.map(([x, y], i): Point =>
      last ? [mix(last[i][0], x, 0.3), mix(last[i][1], y, 0.3)] : [x, y],
    );
    for (let iteration = 0; iteration < 3; iteration++) {
      const all = positions.concat(fixed);
      positions.forEach((p, i) => {
        for (let j = i + 1; j < all.length; j++) {
          const q = all[j],
            dx = p[0] - q[0],
            dy = p[1] - q[1];
          const d = Math.hypot(dx, dy);
          if (d >= 4.5) continue;
          const movable = j < positions.length;
          const push = (4.5 - d) * (movable ? 0.42 : 0.85);
          const sx = d ? (push * dx) / d : push,
            sy = d ? (push * dy) / d : 0;
          p[0] += sx;
          p[1] += sy;
          if (movable) {
            q[0] -= sx;
            q[1] -= sy;
          }
        }
      });
    }
    positions.forEach((p, i) => {
      if (last) {
        const [a, b] = last[i],
          distance = Math.hypot(p[0] - a, p[1] - b);
        const limit = ((replayDuration(e) / 1000) * 8.5) / samples;
        if (distance > limit) {
          p[0] = mix(a, p[0], limit / distance);
          p[1] = mix(b, p[1], limit / distance);
        }
      }
      p[0] = Math.max(2, Math.min(e.context === "penalty" ? 83 : 104.6, p[0]));
      p[1] = lane(p[1]);
    });
    frames.push(positions);
  }
  return (t: number) => {
    const at = mix(0, samples, t),
      index = Math.floor(at),
      next = frames[Math.ceil(at)];
    const pts = frames[index].map(([x, y], i): Point => [
      mix(x, next[i][0], at - index),
      mix(y, next[i][1], at - index),
    ]);
    return { attack: pts.slice(0, split), defence: pts.slice(split) };
  };
}
