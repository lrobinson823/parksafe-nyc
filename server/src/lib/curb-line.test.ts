import { expect, it } from "vitest";
import type { LatLng } from "./coordinates";
import { cutCurbLine, findCurbLine, type CurbLine } from "./curb-line";
import { distanceFeet } from "./geo";
import { LineMap, moveFeet } from "./line-map";
import { feetFromPath } from "./street-map";

// Positions in feet from one spot in Queens
const at = (east: number, north: number): LatLng =>
  moveFeet(moveFeet({ latitude: 40.75, longitude: -73.9 }, { north: 1, east: 0 }, north), { north: 0, east: 1 }, east);
const block = (points: LatLng[], lengthFeet: number) => ({ points, lengthFeet, widthFeet: 40 });
const find = (path: ReturnType<typeof block>, side: string, curbs: LatLng[][], roads: LatLng[][] = []) =>
  findCurbLine(path, side, { curbs: new LineMap(curbs), roads: new LineMap(roads) });
const cut = (line: CurbLine, start: number, end: number) =>
  cutCurbLine(line, start, end).map((piece) => piece.map(({ point }) => point));
const straight = block([at(0, 0), at(400, 0)], 400);

it("uses the surveyed curb, not the listed width, and stops at the corners", () => {
  // The curb is 26 feet out, and turns into the side streets at both ends
  const curb = [at(25, 80), at(25, 40), at(40, 26), at(360, 26), at(375, 40), at(375, 80)];
  const line = find(straight, "N", [curb]);
  expect(line.surveyed).toBe(true);
  const [points = []] = cut(line, 0, 400);
  for (const point of points) expect(feetFromPath(point, curb)).toBeLessThan(1);
  expect(distanceFeet(points[0]!, points.at(-1)!)).toBeGreaterThan(300);
  expect(distanceFeet(points[0]!, points.at(-1)!)).toBeLessThan(350);
});

it("ignores a median and the curb across the street", () => {
  const curbs = [
    [at(0, 7), at(400, 7)],
    [at(0, 22), at(400, 22)],
    [at(0, -22), at(400, -22)],
  ];
  const [[start] = []] = cut(find(straight, "N", curbs), 100, 200);
  expect(distanceFeet(start!, at(100, 22))).toBeLessThan(1);
});

it("stays on one side of a street that curves around", () => {
  // Half a circle: it heads north, then east, then south
  const arc = (radius: number) =>
    Array.from({ length: 37 }, (_, i) => {
      const angle = Math.PI * (1 - i / 36);
      return at(300 * Math.cos(angle) * (radius / 300), radius * Math.sin(angle));
    });
  const street = block(arc(300), Math.PI * 300);
  const outside = arc(320);
  const [points = []] = cut(find(street, "N", [outside, arc(280)]), 0, 942);
  expect(points.length).toBeGreaterThan(5);
  for (const point of points) expect(feetFromPath(point, outside)).toBeLessThan(2);
});

it("estimates the curb from the width when none was surveyed", () => {
  const line = find(straight, "S", []);
  expect(line.surveyed).toBe(false);
  const [[start, end] = []] = cut(line, 100, 200);
  expect(distanceFeet(start!, at(100, -20))).toBeLessThan(1);
  expect(distanceFeet(end!, at(200, -20))).toBeLessThan(1);
});

it("gives nothing for a stretch that lies past the corner", () => {
  expect(cut(find(straight, "N", []), 0, 10)).toEqual([]);
});

it("stops for a side street, and continues after it", () => {
  const curb = [
    [at(0, 20), at(180, 20), at(190, 30)],
    [at(230, 30), at(240, 20), at(400, 20)],
  ];
  const pieces = cut(find(straight, "N", curb, [[at(210, 0), at(210, 200)]]), 0, 400);
  expect(pieces).toHaveLength(2);
  expect(distanceFeet(pieces[0]!.at(-1)!, pieces[1]![0]!)).toBeGreaterThan(40);
});

it("never takes a curb on the far side of another road", () => {
  const farCurb = [at(0, 60), at(400, 60)];
  const line = find(straight, "N", [farCurb], [[at(0, 40), at(400, 40)]]);
  expect(line.surveyed).toBe(false);
});
