import { describe, expect, it } from "vitest";
import { isInSeason } from "./seasons";

const summer = { from: { month: 5, day: 15 }, to: { month: 9, day: 30 } };
const winter = { from: { month: 10, day: 1 }, to: { month: 4, day: 30 } };

describe("isInSeason", () => {
  it("includes both ends", () => {
    expect(isInSeason(summer, "2027-05-14")).toBe(false);
    expect(isInSeason(summer, "2027-05-15")).toBe(true);
    expect(isInSeason(summer, "2027-09-30")).toBe(true);
    expect(isInSeason(summer, "2027-10-01")).toBe(false);
  });

  it("wraps around the new year", () => {
    expect(isInSeason(winter, "2026-12-31")).toBe(true);
    expect(isInSeason(winter, "2027-04-30")).toBe(true);
    expect(isInSeason(winter, "2027-07-04")).toBe(false);
  });
});
