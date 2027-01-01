import { expect, it } from "vitest";
import type { Curb, CurbStatus, Rule } from "./api";
import { getVerdict } from "./verdict";

const MONDAY_8AM = { day: 1, minute: 480 };

function rule(fields: Partial<Rule>): Rule {
  return {
    text: "",
    category: "STREET_CLEANING",
    periods: [],
    schoolDaysOnly: false,
    commercialOnly: false,
    limitMinutes: null,
    season: null,
    holidays: false,
    active: false,
    changesAt: { day: 1, minute: 540 },
    applies: fields.active === undefined ? false : fields.active,
    overLimit: false,
    ...fields,
  };
}
function curb(status: CurbStatus, rules: Rule[], confirmed = true): Curb {
  return { street: "", side: "N", from: "", to: "", status, confirmed, rules, line: [] };
}

it("names the strictest restriction and when all of them end", () => {
  const cleaning = rule({ active: true, changesAt: { day: 1, minute: 630 } });
  const standing = rule({ category: "NO_STANDING", active: true, changesAt: { day: 1, minute: 600 } });
  expect(getVerdict(curb("restricted", [cleaning, standing]), MONDAY_8AM)).toMatchObject({
    title: "No standing now",
    details: ["Until 10:30 AM"],
  });
  const always = rule({ category: "NO_PARKING", active: true, changesAt: null });
  expect(getVerdict(curb("restricted", [always, cleaning]), MONDAY_8AM).details).toEqual(["At all times"]);
});

it("warns about the next restriction, across the end of the week", () => {
  const sunday = rule({ category: "NO_STANDING", changesAt: { day: 0, minute: 60 } });
  const thursday = rule({ changesAt: { day: 4, minute: 540 } });
  const friday = { day: 5, minute: 600 };
  expect(getVerdict(curb("inactive", [thursday, sunday]), friday)).toMatchObject({
    title: "No posted restriction right now",
    details: ["Next: no standing, Sun 1 AM"],
  });
});

it("gives the shortest limit at a meter", () => {
  const meter = rule({ category: "METERED", limitMinutes: 120, active: true });
  expect(getVerdict(curb("paid", [meter, rule({})]), MONDAY_8AM)).toMatchObject({
    title: "Pay the meter",
    details: ["2 hour limit", "Next: street cleaning, 9 AM"],
  });
});

it("asks to check the signs whenever the data isn't certain", () => {
  expect(getVerdict(null, MONDAY_8AM).title).toBe("Check the signs here");
  expect(getVerdict(curb("unknown", []), MONDAY_8AM).title).toBe("Check the signs here");
  const unconfirmed = getVerdict(curb("inactive", [rule({})], false), MONDAY_8AM);
  expect(unconfirmed.details.at(-1)).toMatch(/Double-check the signs/);
});

it("answers for a planned stay", () => {
  const plan = { ...MONDAY_8AM, durationMinutes: 240 };
  const cleaning = rule({ applies: true }); // Starts at 9, an hour after arriving
  expect(getVerdict(curb("restricted", [cleaning]), MONDAY_8AM, plan)).toMatchObject({
    title: "Restricted during your stay",
    details: ["Street cleaning starts 9 AM"],
  });
  const meter = rule({ category: "METERED", limitMinutes: 120, active: true, overLimit: true });
  expect(getVerdict(curb("restricted", [meter]), MONDAY_8AM, plan).title).toBe("Over the 2 hour limit");
  expect(getVerdict(curb("inactive", [rule({})]), MONDAY_8AM, plan).title).toBe("No posted restriction then");
});

it("doesn't say just the time for a rule that's a week away", () => {
  const monday11 = { day: 1, minute: 660 };
  expect(getVerdict(curb("inactive", [rule({})]), monday11).details).toEqual([
    "Next: street cleaning, next Mon 9 AM",
  ]);
});
