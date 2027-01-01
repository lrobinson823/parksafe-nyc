import { expect, it } from "vitest";
import type { RuleInfo } from "./rule-info";
import { getRuleStatus, type Stay } from "./rule-status";
import { compareArrivals, findSpots, findSweeps, getUsableFeet, keepJustCleaned, type NearbyCurb } from "./spots";

// Rule 1: street cleaning on Monday, 9 to 10:30 AM. Rule 2: a 2 hour meter, Monday 8 AM to 7 PM
const RULES = [
  { id: 1, category: "STREET_CLEANING", limitMinutes: null, periods: [{ days: [1], startMinute: 540, endMinute: 630 }] },
  { id: 2, category: "METERED", limitMinutes: 120, periods: [{ days: [1], startMinute: 480, endMinute: 1140 }] },
] as const;
const getRules = (stay: Stay) =>
  new Map(
    RULES.map(({ id, category, limitMinutes, periods }) => {
      const status = getRuleStatus(periods.map((p) => ({ ...p, days: [...p.days] })), stay);
      const overLimit = limitMinutes !== null && status.longestMinutes > limitMinutes;
      return [id, { ...status, category, limitMinutes, overLimit, commercialOnly: false, schoolDaysOnly: false, season: null, holidays: false, text: "", periods: periods.map((p) => ({ ...p, days: [...p.days] })) } satisfies RuleInfo];
    }),
  );
const curb = (fields: Partial<NearbyCurb>): NearbyCurb => ({
  street: "A STREET",
  side: "N",
  from: "1 AVENUE",
  to: "2 AVENUE",
  ruleIds: [1],
  lengthFeet: 100,
  hydrants: 0,
  walkFeet: 300,
  point: { latitude: 40.7, longitude: -74 },
  ...fields,
});
const monday = (minute: number, minutes: number): Stay => ({ start: { day: 1, minute }, minutes });

it("keeps the space around hydrants free", () => {
  expect(getUsableFeet(curb({}))).toBe(100);
  expect(getUsableFeet(curb({ hydrants: 1 }))).toBe(70);
  expect(getUsableFeet(curb({ lengthFeet: 45, hydrants: 1 }))).toBe(0);
});

it("lists the nearest curbs that work for the whole stay", () => {
  const curbs = [
    curb({ street: "FAR", ruleIds: [2], walkFeet: 900 }),
    curb({ street: "NEAR", walkFeet: 100 }),
    curb({ street: "NEAR", walkFeet: 200 }),
    curb({ street: "UNKNOWN", ruleIds: [] }),
  ];
  // Cleaning starts an hour after arriving
  expect(findSpots(curbs, monday(480, 120), getRules).map(({ street }) => street)).toEqual(["FAR"]);
  expect(findSpots(curbs, monday(630, 120), getRules)).toMatchObject([
    { street: "NEAR", status: "inactive", walkFeet: 100, moveBy: { day: 1, minute: 540 } },
    { street: "FAR", status: "paid", limitMinutes: 120, moveBy: null },
  ]);
  // Longer than the meter allows
  expect(findSpots(curbs, monday(630, 180), getRules).map(({ street }) => street)).toEqual(["NEAR"]);
});

it("shows when space opens up", () => {
  const arrivals = compareArrivals([curb({}), curb({ ruleIds: [2] })], monday(540, 60), getRules);
  const at = (minute: number) => arrivals.find(({ start }) => start.minute === minute);
  expect(arrivals).toHaveLength(13);
  expect(at(480)).toMatchObject({ free: 0.5, paid: 0.5 }); // Gone by 9
  expect(at(540)).toMatchObject({ free: 0, paid: 0.5 });
  expect(at(630)).toMatchObject({ free: 0.5, paid: 0.5 });
});

it("finds when street cleaning ends", () => {
  const curbs = [
    curb({}),
    curb({ from: "2 AVENUE", to: "3 AVENUE" }),
    curb({ street: "ALSO METERED", ruleIds: [1, 2] }),
    curb({ street: "NO CLEANING", ruleIds: [2] }),
  ];
  const ends = { day: 1, minute: 630 };
  expect(findSweeps(curbs, 60, getRules)).toEqual([{ ends, blockSides: 3 }]);
  // Longer than the meter allows
  expect(findSweeps(curbs, 180, getRules)).toEqual([{ ends, blockSides: 2 }]);
  // Until it's cleaned again a week later
  expect(findSweeps(curbs, 7 * 1440, getRules)).toEqual([]);
  expect(keepJustCleaned(curbs, ends, getRules)).toHaveLength(3);
  expect(keepJustCleaned(curbs, { day: 2, minute: 630 }, getRules)).toEqual([]);
});
