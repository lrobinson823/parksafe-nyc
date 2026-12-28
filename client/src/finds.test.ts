import { expect, it } from "vitest";
import { describeFind, formatSweep, toFindFilter } from "./finds";

const monday = { day: 1, startMinute: 690, endMinute: 780 };

it("explains how to stay for a week", () => {
  expect(formatSweep(monday)).toBe("Mon 11:30 AM to 1 PM");
  expect(describeFind({ sides: [{ side: "N", sweeps: [monday] }], swaps: [] })).toEqual([
    "Park after Mon 1 PM, and no posted rule applies until the next Mon 11:30 AM.",
  ]);
});

it("explains how to switch sides", () => {
  const swap = { side: "E", other: "W", sweep: monday, otherUntil: { day: 2, minute: 690 }, until: { day: 1, minute: 690 } };
  expect(describeFind({ sides: [], swaps: [swap] })).toEqual([
    "On the east side? Before Mon 11:30 AM, cross to the west side. It isn't swept until Tue 11:30 AM. " +
      "After 1 PM the east side has just been swept, so cross back and stay until the next Mon 11:30 AM.",
  ]);
});

it("filters by day and by when sweeping starts", () => {
  expect(toFindFilter(null, null)).toBeNull();
  expect(toFindFilter(1, null)).toBe("1");
  expect(toFindFilter(null, "m")).toBe("m");
  expect(toFindFilter(0, "n")).toBe("0n");
});
