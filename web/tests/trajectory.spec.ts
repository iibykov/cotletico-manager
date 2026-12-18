import { expect, test } from "@playwright/test";
import { trajectory } from "../src/pitch/trajectory";
import type { Moment } from "../src/model";

const goal: Moment = {
  minute: 30,
  side: 0,
  kind: "goal",
  player: 9,
  other: null,
  context: "play",
  x: 92,
  y: 30,
};

test("a replay reaches the recorded shot location before showing the outcome", () => {
  const strike = trajectory(goal, 0.5);
  expect([strike.bx, strike.by, strike.high]).toEqual([goal.x, goal.y, 0]);
  expect(trajectory(goal, 1).bx).toBeGreaterThan(105);
  expect(trajectory({ ...goal, kind: "save" }, 1).bx).toBeLessThan(105);
  const frame = { ...goal, kind: "woodwork" };
  expect(trajectory(frame, 0.81).bx).toBeCloseTo(105);
  expect(trajectory(frame, 1).bx).toBeLessThan(105);
});

test("set pieces start at the kick location and corners start by the flag", () => {
  const penalty = trajectory(
    { ...goal, context: "penalty", kind: "converted", x: 94, y: 34 },
    0,
  );
  expect(penalty.shootout).toBe(true);
  expect([penalty.bx, penalty.by]).toEqual([94, 34]);
  const corner = trajectory({ ...goal, context: "keeper" }, 0);
  expect(corner.bx).toBe(104);
  expect([1, 67]).toContain(corner.by);
});

import { planRuns, movement } from "../src/pitch/movement";
const run: Moment = {
  ...goal,
  receive: [82, 25],
  shape: { backs: 4, line: 0, press: 0 },
};
test("a forward controls the pass, carries it inside, then releases from the recorded location", () => {
  const start = trajectory(run, 0.255),
    mid = trajectory(run, 0.5),
    strike = trajectory(run, 0.73);
  expect([start.bx, start.by]).toEqual(run.receive);
  expect(mid.bx).toBeGreaterThan(start.bx);
  expect(mid.bx).toBeLessThan(strike.bx);
  expect([strike.bx, strike.by]).toEqual([run.x, run.y]);
  for (let i = 26; i <= 73; i++) {
    const f = trajectory(run, i / 100);
    expect(Math.hypot(f.bx - f.runnerX, f.by - f.runnerY)).toBeLessThan(2.4);
  }
  expect(trajectory(run, 1).bx).toBeGreaterThan(105);
});
test("line height, covering runs and players sent off", () => {
  const start = trajectory(run, 0);
  const deep = movement(
    { ...run, shape: { backs: 4, line: -1, press: 0 } },
    start,
    [0, 0],
  );
  const high = movement(
    { ...run, shape: { backs: 4, line: 1, press: 0 } },
    start,
    [0, 0],
  );
  for (let i = 0; i < 4; i++)
    expect(deep.defence[i][0] - high.defence[i][0]).toBeGreaterThan(4);
  const frame = planRuns(run, [1, 2]);
  expect(frame(0).attack).toHaveLength(8);
  expect(frame(0).defence).toHaveLength(8);
  const xs = frame(0.7)
    .defence.slice(0, 4)
    .map(([x]) => x)
    .sort((a, b) => a - b);
  expect(xs[3] - xs[1]).toBeLessThan(4);
  expect(xs[3]).toBeGreaterThan(frame(0).defence[3][0]);
  expect(frame(0.4)).toEqual(frame(0.4));
});
