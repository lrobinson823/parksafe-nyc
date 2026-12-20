import { expect, it } from "vitest";
import { distanceFeet } from "./geo";
import { normalizeStreet, pointOnBlock, StreetMap, type Centerline } from "./street-map";

// A tiny city: Main Street runs east and crosses 1st, 2nd and 3rd Avenue, which
// are about 277 feet apart. It stops after 3rd.
const LATITUDE = 40.75;
const corner = (avenue: number) => ({ latitude: LATITUDE, longitude: -73.99 + avenue * 0.001 });
const line = (name: string, points: Centerline["points"]): Centerline => ({
  borough: "Queens",
  name,
  widthFeet: 30,
  points,
});
const avenue = (number: number) =>
  line(`${number} AVE`, [corner(number), { ...corner(number), latitude: LATITUDE + 0.001 }]);

const map = new StreetMap([
  line("MAIN ST", [corner(1), corner(2)]),
  line("MAIN ST", [corner(2), corner(3)]),
  line("MAIN ST", [corner(3), corner(4)]),
  avenue(1),
  avenue(2),
  avenue(3),
]);
const query = { borough: "Queens", onStreet: "MAIN   STREET", minLengthFeet: 0, near: null };

it("matches the two ways NYC writes a street", () => {
  expect(normalizeStreet("WEST   74 STREET")).toBe(normalizeStreet("W 74 ST"));
  expect(normalizeStreet("MCKINLEY AVENUE")).toBe(normalizeStreet("MC KINLEY AVE"));
  expect(normalizeStreet("THIRD AVENUE")).toBe(normalizeStreet("3 AVE"));
});

it("follows the street between two cross streets, in the right direction", () => {
  const block = map.findBlock({ ...query, fromStreet: "3 AVENUE", toStreet: "FIRST AVENUE" })!;
  expect(block.points).toEqual([corner(3), corner(2), corner(1)]);
  expect(block.lengthFeet).toBeCloseTo(distanceFeet(corner(1), corner(3)), 3);
});

it("finds a dead end", () => {
  const near = { latitude: LATITUDE, longitude: corner(3.5).longitude };
  const block = map.findBlock({ ...query, near, fromStreet: "3 AVENUE", toStreet: "DEAD END" });
  expect(block?.points).toEqual([corner(3), corner(4)]);
});

it("refuses unknown streets, far-away signs and blocks that are too short", () => {
  const block = { ...query, fromStreet: "1 AVENUE", toStreet: "2 AVENUE" };
  expect(map.findBlock(block)).not.toBeNull();
  expect(map.findBlock({ ...block, toStreet: "9 AVENUE" })).toBeNull();
  expect(map.findBlock({ ...block, near: { latitude: 40.8, longitude: -73.9 } })).toBeNull();
  expect(map.findBlock({ ...block, minLengthFeet: 500 })).toBeNull();
});

it("puts a sign on the named side, whichever way the block runs", () => {
  const east = map.findBlock({ ...query, fromStreet: "1 AVENUE", toStreet: "2 AVENUE" })!;
  const west = map.findBlock({ ...query, fromStreet: "2 AVENUE", toStreet: "1 AVENUE" })!;
  for (const block of [east, west]) {
    const north = pointOnBlock(block, 100, "N");
    expect(north.latitude).toBeGreaterThan(LATITUDE);
    expect(distanceFeet(north, pointOnBlock(block, 100, "S"))).toBeCloseTo(30, 0);
    expect(distanceFeet(block.points[0]!, { ...north, latitude: LATITUDE })).toBeCloseTo(100, 0);
  }
});

it("stays on one roadway of a divided street", () => {
  // Two roadways 100 feet apart, linked in the middle. The south one is longer.
  const south = (number: number) => ({ ...corner(number), latitude: LATITUDE - 0.0003 });
  const bend = { latitude: LATITUDE - 0.0004, longitude: corner(2.5).longitude };
  const divided = new StreetMap([
    line("MAIN ST", [corner(1), corner(2)]),
    line("MAIN ST", [corner(2), corner(3)]),
    line("MAIN ST", [south(1), south(2)]),
    line("MAIN ST", [south(2), bend, south(3)]),
    line("MAIN ST", [corner(2), south(2)]),
    line("1 AVE", [corner(1), south(1)]),
    line("3 AVE", [corner(3), south(3)]),
  ]);
  const near = { ...south(1.5), latitude: LATITUDE - 0.00035 };
  const block = divided.findBlock({ ...query, near, fromStreet: "1 AVENUE", toStreet: "3 AVENUE" });
  expect(block?.points).toEqual([south(1), south(2), bend, south(3)]);
});

it("puts each side of a divided street on its own roadway", () => {
  const south = (number: number) => ({ ...corner(number), latitude: LATITUDE - 0.0003 });
  const divided = new StreetMap([
    line("MAIN ST", [corner(1), corner(2)]),
    line("MAIN ST", [south(1), south(2)]),
    line("1 AVE", [corner(1), south(1)]),
    line("2 AVE", [corner(2), south(2)]),
  ]);
  const block = { ...query, near: corner(1.5), fromStreet: "1 AVENUE", toStreet: "2 AVENUE" };
  expect(divided.findBlock({ ...block, outerSide: "N" })?.points).toEqual([corner(1), corner(2)]);
  expect(divided.findBlock({ ...block, outerSide: "S" })?.points).toEqual([south(1), south(2)]);
});
