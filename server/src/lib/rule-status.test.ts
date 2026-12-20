import { describe, expect, it } from "vitest";
import type { Period } from "./parse-sign";
import { getRuleStatus, toNextDate, toNycDate, toNycWeekTime, type WeekTime } from "./rule-status";

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
// Street cleaning, Monday and Thursday 9-10:30AM
const cleaning = [{ days: [1, 4], startMinute: 540, endMinute: 630 }];
// 10PM-5AM every night
const overnight = [
  { days: ALL_DAYS, startMinute: 1320, endMinute: 1440 },
  { days: ALL_DAYS, startMinute: 0, endMinute: 300 },
];

const at = (periods: Period[], start: WeekTime) => {
  const { active, changesAt } = getRuleStatus(periods, { start, minutes: 0 });
  return { active, changesAt };
};

describe("getRuleStatus", () => {
  it("is active from the first minute until the last", () => {
    expect(at(cleaning, { day: 1, minute: 539 }).active).toBe(false);
    expect(at(cleaning, { day: 1, minute: 540 })).toEqual({
      active: true,
      changesAt: { day: 1, minute: 630 },
    });
    expect(at(cleaning, { day: 1, minute: 630 })).toEqual({
      active: false,
      changesAt: { day: 4, minute: 540 },
    });
  });

  it("finds the next start in the following week", () => {
    expect(at(cleaning, { day: 6, minute: 0 }).changesAt).toEqual({ day: 1, minute: 540 });
  });

  it("doesn't end an overnight rule at midnight", () => {
    expect(at(overnight, { day: 6, minute: 1380 })).toEqual({
      active: true,
      changesAt: { day: 0, minute: 300 },
    });
  });

  it("never changes for an all-week rule", () => {
    const always = [{ days: ALL_DAYS, startMinute: 0, endMinute: 1440 }];
    expect(at(always, { day: 2, minute: 0 })).toEqual({ active: true, changesAt: null });
  });
});

it("uses NYC time in winter and summer", () => {
  expect(toNycWeekTime(new Date("2026-12-20T03:30:00Z"))).toEqual({ day: 6, minute: 1350 });
  expect(toNycWeekTime(new Date("2026-07-20T04:00:00Z"))).toEqual({ day: 1, minute: 0 });
  expect(toNycDate(new Date("2026-12-20T03:30:00Z"))).toBe("2026-12-19");
});

describe("a planned stay", () => {
  const during = (periods: Period[], day: number, minute: number, minutes: number) => {
    const { applies, longestMinutes } = getRuleStatus(periods, { start: { day, minute }, minutes });
    return [applies, longestMinutes];
  };

  it("catches a rule that starts after you arrive", () => {
    expect(during(cleaning, 1, 480, 60)).toEqual([false, 0]); // Leaves as it starts
    expect(during(cleaning, 1, 480, 61)).toEqual([true, 1]);
    expect(during(cleaning, 1, 480, 600)).toEqual([true, 90]);
  });

  it("counts on over midnight and into the next week", () => {
    expect(during(overnight, 6, 1200, 720)).toEqual([true, 420]);
    expect(during(cleaning, 6, 1200, 2_880)).toEqual([true, 90]);
  });

  it("doesn't add up separate days", () => {
    expect(during(cleaning, 1, 0, 7 * 1_440)).toEqual([true, 90]);
  });
});

it("finds the next date for a day of the week", () => {
  const saturdayEvening = new Date("2026-12-20T03:30:00Z"); // 10:30 PM on the 19th in NYC
  const next = (day: number, minute: number) => toNycDate(toNextDate({ day, minute }, saturdayEvening));
  expect(next(6, 1380)).toBe("2026-12-19");
  expect(next(6, 600)).toBe("2026-12-26");
  expect(next(1, 600)).toBe("2026-12-21");
});
