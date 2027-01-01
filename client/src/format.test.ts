import { expect, it } from "vitest";
import type { Rule } from "./api";
import {
  formatChange,
  formatDays,
  formatMiles,
  formatPeriods,
  formatRuleTitle,
  formatSeason,
  formatStreet,
} from "./format";

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS = [1, 2, 3, 4, 5];

const MONDAY_8AM = { day: 1, minute: 480 };
const cleaning: Rule = {
  text: "",
  category: "STREET_CLEANING",
  periods: [{ days: [1, 4], startMinute: 540, endMinute: 630 }],
  season: null,
  holidays: false,
  schoolDaysOnly: false,
  commercialOnly: false,
  limitMinutes: null,
  active: false,
  applies: false,
  overLimit: false,
  changesAt: { day: 4, minute: 540 },
};

it("shortens runs of days", () => {
  expect(formatDays([1, 4])).toBe("Mon, Thu");
  expect(formatDays([1, 2, 3, 4, 5, 6])).toBe("Mon–Sat");
  expect(formatDays([1, 2, 4])).toBe("Mon, Tue, Thu");
});

it("describes when a rule applies", () => {
  expect(formatPeriods(cleaning.periods)).toBe("Mon, Thu 9 AM–10:30 AM");
  expect(formatPeriods([{ days: ALL_DAYS, startMinute: 0, endMinute: 1440 }])).toBe("At all times");
  expect(
    formatPeriods([
      { days: WEEKDAYS, startMinute: 420, endMinute: 600 },
      { days: WEEKDAYS, startMinute: 960, endMinute: 1140 },
      { days: [6], startMinute: 480, endMinute: 1440 },
    ]),
  ).toBe("Mon–Fri 7 AM–10 AM, 4 PM–7 PM; Sat 8 AM–midnight");
});

it("joins an overnight rule that was split at midnight", () => {
  expect(
    formatPeriods([
      { days: ALL_DAYS, startMinute: 1320, endMinute: 1440 },
      { days: ALL_DAYS, startMinute: 0, endMinute: 300 },
    ]),
  ).toBe("Every day 10 PM–5 AM");
});

it("says when a rule starts or ends", () => {
  expect(formatChange(cleaning, MONDAY_8AM)).toBe("Starts Thu 9 AM");
  expect(formatChange({ ...cleaning, active: true, changesAt: { day: 1, minute: 630 } }, MONDAY_8AM)).toBe(
    "Until 10:30 AM",
  );
  expect(formatChange({ ...cleaning, active: null, changesAt: null }, MONDAY_8AM)).toBeNull();
});

it("never describes an unreadable sign as a rule", () => {
  expect(formatRuleTitle({ ...cleaning, category: null })).toBe("Check this sign yourself");
});

it("cleans up street names", () => {
  expect(formatStreet("WEST   74 STREET")).toBe("West 74 Street");
});

it("says how far a place is", () => {
  const bedStuy = { latitude: 40.6828, longitude: -73.9185 };
  expect(formatMiles(bedStuy, { latitude: 40.6828, longitude: -73.9185 })).toBe("0.0 mi");
  expect(formatMiles(bedStuy, { latitude: 40.7308, longitude: -73.9973 })).toBe("5.3 mi");
  expect(formatMiles(bedStuy, { latitude: 40.8296, longitude: -73.9262 })).toBe("10 mi");
});

it("says when a seasonal rule applies", () => {
  const season = { from: { month: 5, day: 15 }, to: { month: 9, day: 30 } };
  expect(formatSeason({ season, holidays: false })).toBe("May 15 – Sept 30 only");
  expect(formatSeason({ season, holidays: true })).toBe("May 15 – Sept 30 only, and all day on holidays");
  expect(formatSeason({ season: null, holidays: false })).toBeNull();
});
