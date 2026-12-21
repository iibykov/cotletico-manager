import type { Frame } from "./filmData";

const bound = (x: number, min: number, max: number) =>
  Math.max(min, Math.min(x, max));
// Camera and turf share world coordinates. Rotate the ground, keep numbers upright.
export function camera(view: number, x: number, y: number, goalSide: number) {
  const identity = (u: number, v: number) => [u, v];
  if (view === 0)
    return { project: identity, box: "-4 -4 113 76", transform: undefined };
  if (view === 1) {
    const left = bound(x * 0.76 + 12 - 36, -4, 37);
    const top = bound(y * 0.62 + 13 - 24, -4, 24);
    return {
      project: identity,
      box: [left, top, 72, 48].join(" "),
      transform: undefined,
    };
  }
  const bottom = goalSide ? 105 - x : x;
  return {
    project: (u: number, v: number) => (goalSide ? [v, 105 - u] : [68 - v, u]),
    box: [-2, bound(bottom - 29, -4, 61), 72, 48].join(" "),
    transform: goalSide ? "matrix(0 -1 1 0 0 105)" : "matrix(0 1 -1 0 68 0)",
  };
}

export function runningPosition(
  a: number,
  b: number,
  prev: number,
  next: number,
  t: number,
) {
  // Monotonic cubic tangent at shared frames. Stop smoothly at changes of direction.
  function tangent(u: number, v: number) {
    return u * v <= 0 ? 0 : (2 * u * v) / (u + v);
  }
  const d = b - a;
  return (
    a +
    d * t * t * (3 - 2 * t) +
    t * (1 - t) * ((1 - t) * tangent(a - prev, d) - t * tangent(d, next - b))
  );
}

export function actionDuration(f: Frame, prev: Frame, slow: boolean) {
  if (f.kind === 0 || f.kind === 12) return 465;
  const travel = Math.hypot(f.x - prev.x, f.y - prev.y);
  if ([6, 7, 8, 13, 14, 15, 16].includes(f.kind)) return slow ? 1550 : 615;
  if (f.kind === 3) return 535;
  if (f.kind === 17) return 285;
  return bound(260 + travel * 10, 240, 840);
}
