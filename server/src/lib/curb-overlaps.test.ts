import { expect, it } from "vitest";
import { resolveOverlaps, type CurbSide } from "./curb-overlaps";
import { moveFeet } from "./line-map";

const START = { latitude: 40.75, longitude: -73.9 };
// A side whose line runs east between two distances
const side = (from: number, to: number, ruleIds: number[], fields: Partial<CurbSide> = {}): CurbSide => ({
  street: "Queens|MAINST",
  side: "N",
  trust: 2,
  pieces: [
    {
      points: [from, to].map((feet) => ({ feet, point: moveFeet(START, { north: 0, east: 1 }, feet) })),
      ruleIds,
      confirmed: true,
    },
  ],
  ...fields,
});
const summary = (sides: CurbSide[]) =>
  resolveOverlaps(sides).sides.flatMap(({ pieces }) =>
    pieces.map(({ points, ruleIds, confirmed }) => [
      Math.round(points[0]!.feet / 10) * 10,
      Math.round(points.at(-1)!.feet / 10) * 10,
      ruleIds,
      confirmed,
    ]),
  );

it("draws a shared curb once, with the rules of both blocks", () => {
  expect(summary([side(0, 300, [1]), side(200, 400, [2])])).toEqual([
    [0, 200, [1], true],
    [200, 300, [1, 2], false],
    [300, 400, [2], true],
  ]);
});

it("stays sure where both blocks agree", () => {
  expect(summary([side(0, 300, [1]), side(200, 300, [1])]).every((piece) => piece[3])).toBe(true);
});

it("drops the less reliable of two different curbs in one place", () => {
  const good = side(0, 300, [1]);
  const bad = side(0, 300, [2], { side: "S", trust: 1 });
  expect(summary([bad, good])).toEqual([[0, 300, [1], true]]);
  // No telling which one is right: show neither
  expect(resolveOverlaps([good, { ...bad, trust: 2 }])).toEqual({ sides: [], misplacedCount: 2 });
});

it("leaves lines alone that only touch", () => {
  expect(summary([side(0, 200, [1]), side(200, 400, [2])])).toHaveLength(2);
});
