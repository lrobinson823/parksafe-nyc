import { describe, expect, it } from "vitest";
import { getRuleStatus, toNycDate, toNycWeekTime } from "./rule-status";

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
// Street cleaning, Monday and Thursday 9-10:30AM
const cleaning = [{ days: [1, 4], startMinute: 540, endMinute: 630 }];
// 10PM-5AM every night
const overnight = [
  { days: ALL_DAYS, startMinute: 1320, endMinute: 1440 },
  { days: ALL_DAYS, startMinute: 0, endMinute: 300 },
];

describe("getRuleStatus", () => {
  it("is active from the first minute until the last", () => {
    expect(getRuleStatus(cleaning, { day: 1, minute: 539 }).active).toBe(false);
    expect(getRuleStatus(cleaning, { day: 1, minute: 540 })).toEqual({
      active: true,
      changesAt: { day: 1, minute: 630 },
    });
    expect(getRuleStatus(cleaning, { day: 1, minute: 630 })).toEqual({
      active: false,
      changesAt: { day: 4, minute: 540 },
    });
  });

  it("finds the next start in the following week", () => {
    expect(getRuleStatus(cleaning, { day: 6, minute: 0 }).changesAt).toEqual({ day: 1, minute: 540 });
  });

  it("doesn't end an overnight rule at midnight", () => {
    expect(getRuleStatus(overnight, { day: 6, minute: 1380 })).toEqual({
      active: true,
      changesAt: { day: 0, minute: 300 },
    });
  });

  it("never changes for an all-week rule", () => {
    const always = [{ days: ALL_DAYS, startMinute: 0, endMinute: 1440 }];
    expect(getRuleStatus(always, { day: 2, minute: 0 })).toEqual({ active: true, changesAt: null });
  });
});

it("uses NYC time in winter and summer", () => {
  expect(toNycWeekTime(new Date("2026-12-20T03:30:00Z"))).toEqual({ day: 6, minute: 1350 });
  expect(toNycWeekTime(new Date("2026-07-20T04:00:00Z"))).toEqual({ day: 1, minute: 0 });
  expect(toNycDate(new Date("2026-12-20T03:30:00Z"))).toBe("2026-12-19");
});
