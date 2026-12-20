import { expect, it } from "vitest";
import { formatPlan, formatPlanRange, getDayOptions, getDefaultPlan, getNycNow } from "./plan";

const SATURDAY_11_20PM = { day: 6, minute: 1400 };

it("uses NYC's clock", () => {
  expect(getNycNow(new Date("2026-12-20T04:20:00Z"))).toEqual(SATURDAY_11_20PM);
});

it("starts at the next full hour, also after midnight", () => {
  expect(getDefaultPlan(SATURDAY_11_20PM)).toEqual({ day: 0, minute: 0, durationMinutes: 120 });
  expect(getDayOptions(6).map(({ label }) => label).slice(0, 3)).toEqual(["Today", "Sun", "Mon"]);
});

it("describes a plan", () => {
  const plan = { day: 1, minute: 540, durationMinutes: 120 };
  expect(formatPlan(plan)).toBe("Mon 9 AM, 2h");
  expect(formatPlanRange(plan, SATURDAY_11_20PM)).toBe("Mon 9 AM to 11 AM");
  const overnight = { day: 6, minute: 1200, durationMinutes: 720 };
  expect(formatPlanRange(overnight, SATURDAY_11_20PM)).toBe("next Sat 8 PM to Sun 8 AM");
});
