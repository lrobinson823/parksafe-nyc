import { expect, it } from "vitest";
import { findSwaps, findWeekLong, getSwaps, toSweeps, type CleanedCurb } from "./finds";

const sweepsOn = (...days: number[]) => toSweeps([{ days, startMinute: 690, endMinute: 780 }]);
const curb = (fields: Partial<CleanedCurb>): CleanedCurb => ({
  borough: "Manhattan",
  street: "A STREET",
  fromStreet: "1 AVENUE",
  toStreet: "2 AVENUE",
  side: "N",
  startFeet: 0,
  endFeet: 100,
  line: [-74, 40.7, -74.001, 40.7],
  sweeps: sweepsOn(1),
  ...fields,
});

it("finds curbs cleaned once a week", () => {
  const finds = findWeekLong([
    curb({}),
    curb({ startFeet: 100, endFeet: 200, line: [-74.001, 40.7, -74.002, 40.7] }),
    curb({ startFeet: 250, endFeet: 300, line: [-74.003, 40.7, -74.004, 40.7] }),
    curb({ side: "S", sweeps: sweepsOn(1, 4) }),
    curb({ street: "TOO SHORT", endFeet: 10 }),
  ]);
  expect(finds).toHaveLength(1);
  // The first two connect
  expect(finds[0]!.geometry.coordinates.map((line) => line.length)).toEqual([3, 2]);
  expect(finds[0]!.properties).toMatchObject({ when: "1d", sides: [{ side: "N" }], swaps: [] });
});

it("tells when cleaning starts", () => {
  const at = (startMinute: number) =>
    findWeekLong([curb({ sweeps: toSweeps([{ days: [3], startMinute, endMinute: startMinute + 90 }]) })])[0]!
      .properties.when;
  expect([0, 300, 360, 480, 540, 690, 780].map(at)).toEqual(["3n", "3n", "3e", "3e", "3m", "3d", "3d"]);
});

it("explains how to switch sides", () => {
  const monday = { side: "E", sweeps: sweepsOn(1) };
  expect(getSwaps(monday, { side: "W", sweeps: sweepsOn(2) })).toEqual([
    {
      side: "E",
      other: "W",
      sweep: { day: 1, startMinute: 690, endMinute: 780 },
      otherUntil: { day: 2, minute: 690 },
      until: { day: 1, minute: 690 },
    },
  ]);
  // Twice a week each, also across the weekend
  const twice = getSwaps({ side: "E", sweeps: sweepsOn(1, 4) }, { side: "W", sweeps: sweepsOn(2, 5) });
  expect(twice.map(({ side, sweep, until }) => [side, sweep.day, until.day])).toEqual([["E", 1, 4], ["E", 4, 1]]);
  expect(getSwaps({ side: "E", sweeps: sweepsOn(6) }, { side: "W", sweeps: sweepsOn(0) })).toHaveLength(1);
  // Later the same day
  const later = toSweeps([{ days: [1], startMinute: 840, endMinute: 930 }]);
  expect(getSwaps(monday, { side: "W", sweeps: later })).toHaveLength(1);
  // At the same time, or days apart
  expect(getSwaps(monday, { side: "W", sweeps: sweepsOn(1) })).toEqual([]);
  expect(getSwaps(monday, { side: "W", sweeps: sweepsOn(4) })).toEqual([]);
});

it("finds blocks to switch sides on", () => {
  const south = (from: number, to: number) => [-74 - from / 1000, 40.69985, -74 - to / 1000, 40.69985];
  const tuesday = curb({ side: "S", sweeps: sweepsOn(2), line: south(0, 1) });
  expect(findSwaps([curb({}), tuesday])).toMatchObject([
    { properties: { when: "1d2d", sides: [{ side: "N" }, { side: "S" }] } },
  ]);
  // Listed in the other direction
  const reversed = { ...tuesday, fromStreet: "2 AVENUE", toStreet: "1 AVENUE", line: south(1, 0) };
  expect(findSwaps([curb({}), reversed])).toHaveLength(1);
  // A cross street that ends here splits only one side
  const split = [
    { ...tuesday, toStreet: "PARK LANE", line: south(0, 0.5) },
    { ...tuesday, fromStreet: "PARK LANE", line: south(0.5, 1) },
  ];
  const [find, ...others] = findSwaps([curb({}), ...split]);
  expect(others).toEqual([]);
  expect(find!.geometry.coordinates).toHaveLength(3);

  expect(findSwaps([curb({}), { ...tuesday, line: south(2, 3) }])).toEqual([]); // Next block
  expect(findSwaps([curb({}), { ...tuesday, street: "B STREET" }])).toEqual([]);
  expect(findSwaps([curb({}), { ...tuesday, side: "E" }])).toEqual([]); // Not opposite
  expect(findSwaps([curb({}), { ...tuesday, sweeps: sweepsOn(2, 3, 5) }])).toEqual([]);
});
