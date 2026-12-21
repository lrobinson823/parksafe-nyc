import { expect, it } from "vitest";
import { buildCurb, type BlockRule, type BlockSign } from "./curb-blocks";
import { LineMap } from "./line-map";
import { StreetMap } from "./street-map";

// Main Street runs east from 1st to 2nd Avenue, about 554 feet
const LATITUDE = 40.75;
const WEST_END = { latitude: LATITUDE, longitude: -73.99 };
const EAST_END = { latitude: LATITUDE, longitude: -73.988 };
const up = (point: typeof WEST_END) => ({ ...point, latitude: LATITUDE + 0.001 });
const street = { borough: "Queens", widthFeet: 30 };
const streetMap = new StreetMap([
  { ...street, name: "MAIN ST", points: [WEST_END, EAST_END] },
  { ...street, name: "1 AVE", points: [WEST_END, up(WEST_END)] },
  { ...street, name: "2 AVE", points: [EAST_END, up(EAST_END)] },
]);

const noCurbs = new LineMap([]);

const rules: BlockRule[] = [
  { id: 1, description: "NO PARKING ANYTIME <->", sameAs: "no parking" },
  { id: 2, description: "NO PARKING ANYTIME -->", sameAs: "no parking" },
];
const sign = (distanceFeet: number, fields: Partial<BlockSign> = {}): BlockSign => ({
  ruleId: 1,
  borough: "Queens",
  onStreet: "MAIN STREET",
  fromStreet: "1 AVENUE",
  toStreet: "2 AVENUE",
  sideOfStreet: "N",
  distanceFeet,
  ...fields,
});

it("places signs that all have the same position", () => {
  const stacked = { latitude: LATITUDE, longitude: -73.989 };
  const { records, unplacedSides } = buildCurb([sign(100, stacked), sign(300, stacked)], rules, streetMap, noCurbs);
  expect(unplacedSides).toBe(0);
  expect(records.slice(1).map(({ startFeet }) => startFeet)).toEqual([100, 300]);
  expect(records[0]!.startFeet).toBeCloseTo(20, -1);
  expect(records[2]!.endFeet).toBeGreaterThan(520);
  expect(records[2]!.endFeet).toBeLessThanOrEqual(534);
  // On the north curb, 100 feet and more to the east
  expect(records[1]!.startLatitude).toBeGreaterThan(LATITUDE);
  expect(records[1]!.line.at(-2)).toBeGreaterThan(records[1]!.startLongitude);
});

it("treats two wordings of one rule as the same", () => {
  const signs = [sign(100), sign(300, { ruleId: 2, arrowDirection: "West" })];
  const curb = [WEST_END, EAST_END].map((point) => ({ ...point, latitude: LATITUDE + 0.00004 }));
  const { records } = buildCurb(signs, rules, streetMap, new LineMap([curb]));
  expect(records[1]).toMatchObject({ ruleIds: [1], confirmed: true });

  // Not sure if the curb's position is only an estimate
  expect(buildCurb(signs, rules, streetMap, noCurbs).records[1]).toMatchObject({ confirmed: false });
});

it("follows the signs when the street map puts them somewhere else, if there's a curb", () => {
  // 250 feet north of where Main Street is
  const at = (feet: number) => ({ latitude: LATITUDE + 0.0007, longitude: -73.99 + feet * 0.00000362 });
  const signs = [sign(100, at(100)), sign(300, at(300))];
  const curbMap = new LineMap([[at(0), at(500)]]);
  const { records, sidesOnStreetMap } = buildCurb(signs, rules, streetMap, curbMap);
  expect(sidesOnStreetMap).toBe(0);
  expect(records[1]!.startLatitude).toBeCloseTo(LATITUDE + 0.0007, 6);

  // Without a curb there, the positions are probably wrong
  expect(buildCurb(signs, rules, streetMap, noCurbs)).toMatchObject({ records: [], unplacedSides: 1 });
});

it("reports a side it can't place", () => {
  const { records, unplacedSides } = buildCurb([sign(100, { onStreet: "OTHER STREET" })], rules, streetMap, noCurbs);
  expect(records).toEqual([]);
  expect(unplacedSides).toBe(1);
});

it("drops a side that lands on the opposite curb", () => {
  // The north signs match the street map. The south ones have an unknown cross
  // street, and positions on the north curb.
  const at = (feet: number) => ({ latitude: LATITUDE + 0.00004, longitude: -73.99 + feet * 0.00000362 });
  const north = [sign(100), sign(300)];
  const south = [100, 300].map((feet) => sign(feet, { ...at(feet), sideOfStreet: "S", fromStreet: "1 AV N" }));
  const curbMap = new LineMap([[at(0), at(554)]]);
  const { records, unplacedSides } = buildCurb([...north, ...south], rules, streetMap, curbMap);
  expect(new Set(records.map(({ side }) => side))).toEqual(new Set(["N"]));
  expect(unplacedSides).toBe(1);
});

it("finds the curb of the street that misplaced signs name", () => {
  // Positions in the middle of the road, and a cross street that isn't on the map
  const at = (feet: number) => ({ latitude: LATITUDE, longitude: -73.99 + feet * 0.00000362 });
  const signs = [100, 300].map((feet) => sign(feet, { ...at(feet), fromStreet: "NOWHERE ROAD" }));
  const curb = (offset: number) => [at(0), at(554)].map((point) => ({ ...point, latitude: LATITUDE + offset }));
  const { records, unplacedSides } = buildCurb(signs, rules, streetMap, new LineMap([curb(0.00005), curb(-0.00005)]));
  expect(unplacedSides).toBe(0);
  expect(records[1]).toMatchObject({ startFeet: 100, ruleIds: [1] });
  expect(records[1]!.startLatitude).toBeCloseTo(LATITUDE + 0.00005, 6);
});

it("draws a block once if NYC lists it under two spellings", () => {
  const signs = [100, 300].flatMap((feet) =>
    ["MAINE STREET", "MAINNE STREET"].map((onStreet) => sign(feet, { onStreet })),
  );
  const named = new StreetMap([
    { ...street, name: "MAINE STREET", points: [WEST_END, EAST_END] },
    { ...street, name: "1 AVE", points: [WEST_END, up(WEST_END)] },
    { ...street, name: "2 AVE", points: [EAST_END, up(EAST_END)] },
  ]);
  const { records, unplacedSides } = buildCurb(signs, rules, named, noCurbs);
  expect(unplacedSides).toBe(0);
  expect(records).toHaveLength(3);
});
