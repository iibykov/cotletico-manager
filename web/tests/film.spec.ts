import { expect, test } from "@playwright/test";
import { ballAt, sequence, type Frame } from "../src/pitch/filmData";

function frame(index: number, kind: number): Frame {
  return {
    index,
    kind,
    minute: 12,
    added: 0,
    x: 10 * index,
    y: 30,
    z: 0,
    p: 1,
    q: 2,
    players: [],
    side: 0,
  };
}
test("a cross rises and falls and a dribble stays within reach", () => {
  const a = frame(1, 0),
    b = { ...frame(2, 10), z: 3 };
  expect(ballAt(a, b, 0)).toEqual({ x: 10, y: 30, z: 0 });
  expect(ballAt(a, b, 0.5).z).toBeCloseTo(3);
  expect(ballAt(a, b, 1)).toEqual({ x: 20, y: 30, z: 0 });
  for (let i = 0; i < 100; i++) {
    const carried = ballAt(a, frame(2, 3), i / 100);
    expect(carried.z).toBe(0);
    expect(Math.abs(carried.x - (10 + i / 10))).toBeLessThanOrEqual(1.11);
  }
});
test("highlights preserve the approach to a shot and keep the shoot-out", () => {
  const match = Array.from({ length: 36 }, (_, i) => frame(i, 1));
  match[8].kind = 6;
  match[20].kind = 7;
  match[34].kind = 12;
  match[35].kind = 14;
  expect(sequence(match, 0)).toHaveLength(36);
  expect(sequence(match, 1)).toContain(match[8]);
  expect(sequence(match, 2)).not.toContain(match[8]);
  expect(sequence(match, 2)).toContain(match[20]);
  expect(sequence(match, 2)).toContain(match[35]);
  expect(sequence(match, 0, 20)).toEqual(match.slice(14, 21));
  expect(sequence(match, 0, 35)).toEqual(match.slice(34, 36));
});

test("the ball loses height and speed on successive bounces", () => {
  const a = frame(0, 8),
    b = { ...frame(1, 17), z: 1 };
  expect(ballAt(a, b, 0.315).z).toBeCloseTo(1);
  expect(ballAt(a, b, 0.63).z).toBeCloseTo(0);
  expect(ballAt(a, b, 0.63).x).toBeCloseTo(7.3);
  expect(ballAt(a, b, 0.815).z).toBeCloseTo(0.32);
  expect(ballAt(a, b, 1).x).toBeCloseTo(10);
});
