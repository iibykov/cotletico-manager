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
