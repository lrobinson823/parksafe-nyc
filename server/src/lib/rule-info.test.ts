import { describe, expect, it } from "vitest";
import type { SignRule } from "../generated/prisma/client";
import { combineStatuses, getStayDates, toRuleInfo } from "./rule-info";

const meter = { applies: true, overLimit: false, category: "METERED", commercialOnly: false } as const;
const truckMeter = { ...meter, commercialOnly: true };
const noStanding = { applies: true, overLimit: false, category: "NO_STANDING", commercialOnly: false } as const;
const unreadable = { applies: null, overLimit: false, category: null, commercialOnly: false };
const cleaningLater = { applies: false, overLimit: false, category: "STREET_CLEANING", commercialOnly: false } as const;

it("lets the strictest rule win", () => {
  expect(combineStatuses([meter, unreadable, noStanding])).toBe("restricted");
  expect(combineStatuses([meter, unreadable])).toBe("unknown");
  expect(combineStatuses([meter, cleaningLater])).toBe("paid");
  expect(combineStatuses([truckMeter])).toBe("restricted");
  expect(combineStatuses([cleaningLater])).toBe("inactive");
  expect(combineStatuses([{ ...meter, overLimit: true }])).toBe("restricted");
});

it("never treats missing rules as no restrictions", () => {
  expect(combineStatuses([])).toBe("unknown");
});

describe("seasonal rules", () => {
  // Thursday, December 31, 2026, noon in NYC
  const now = new Date("2026-12-31T17:00:00Z");
  const rule = (season: object | null, holidays = false) =>
    ({
      id: 1,
      description: "NO PARKING MAY 15 - SEPT 30 SATURDAY SUNDAY & HOLIDAYS",
      parseError: null,
      category: "NO_PARKING",
      periods: [{ days: [0, 6], startMinute: 0, endMinute: 1440 }],
      schoolDaysOnly: false,
      commercialOnly: false,
      limitMinutes: null,
      season,
      holidays,
    }) as SignRule;
  const saturday = { start: { day: 6, minute: 600 }, minutes: 60 };
  const friday = { start: { day: 5, minute: 600 }, minutes: 60 };

  it("applies only in season", () => {
    const summer = { from: { month: 5, day: 15 }, to: { month: 9, day: 30 } };
    const winter = { from: { month: 12, day: 1 }, to: { month: 1, day: 31 } };
    expect(toRuleInfo(rule(summer), saturday, now).applies).toBe(false);
    expect(toRuleInfo(rule(winter), saturday, now).applies).toBe(true);
    expect(toRuleInfo(rule(null), saturday, now).applies).toBe(true);
  });

  it("counts if the stay reaches the season", () => {
    // From Thursday Dec 31 into Friday Jan 1
    const fromJanuary = { from: { month: 1, day: 1 }, to: { month: 3, day: 31 } };
    const overnight = { start: { day: 4, minute: 1380 }, minutes: 120 };
    const anytime = { ...rule(fromJanuary), periods: [{ days: [0, 1, 2, 3, 4, 5, 6], startMinute: 0, endMinute: 1440 }] };
    expect(toRuleInfo(anytime, overnight, now).applies).toBe(true);
  });

  it("applies all day on holidays", () => {
    // Friday Jan 1 is New Year's Day
    const allYear = { from: { month: 1, day: 1 }, to: { month: 12, day: 31 } };
    expect(toRuleInfo(rule(allYear, true), friday, now).applies).toBe(true);
    expect(toRuleInfo(rule(allYear, false), friday, now).applies).toBe(false);
  });

  it("lists the dates of a stay", () => {
    expect(getStayDates({ start: { day: 4, minute: 1380 }, minutes: 120 }, now)).toEqual([
      "2026-12-31",
      "2027-01-01",
    ]);
  });
});
