import { describe, expect, it } from "vitest";
import { parseSign } from "./parse-sign";

const BROOM = "NO PARKING (SANITATION BROOM SYMBOL)";

function rule(days: number[], startMinute: number, endMinute: number) {
  return {
    ok: true,
    rule: {
      category: "STREET_CLEANING",
      periods: [{ days, startMinute, endMinute }],
      schoolDaysOnly: false,
      commercialOnly: false,
      limitMinutes: null,
      season: null,
      holidays: false,
    },
  };
}

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS = [1, 2, 3, 4, 5];
const MON_TO_SAT = [1, 2, 3, 4, 5, 6];
const ALWAYS = [{ days: ALL_DAYS, startMinute: 0, endMinute: 1440 }];

describe("parseSign", () => {
  // Every text here is copied from the real dataset.
  it.each([
    ["two days", `${BROOM} MONDAY THURSDAY 9AM-10:30AM <-> (SUPERSEDES SP-413C)`, rule([1, 4], 540, 630)],
    ["crossing noon", `${BROOM} TUESDAY FRIDAY 11:30AM-1PM --> (SUPERSEDES SP-361CA)`, rule([2, 5], 690, 780)],
    ["ending at noon", `${BROOM} 10:30AM TO NOON FRI <----> (SUPERSEDED BY PS-162B)`, rule([5], 630, 720)],
    ["from midnight", `${BROOM} MOON & STARS (SYMBOLS) MONDAY MIDNIGHT-3AM --> (SUPERSEDES SP-351CA)`, rule([1], 0, 180)],
    ["every day but Sunday", `${BROOM} 7:30AM-8AM EXCEPT SUNDAY <->`, rule([1, 2, 3, 4, 5, 6], 450, 480)],
    ["a range of days", `${BROOM} MONDAY-FRIDAY 7AM-8AM <->`, rule([1, 2, 3, 4, 5], 420, 480)],
    ["AM written once", `${BROOM} 9:30-11AM TUES & FRI W/SINGLE ARROW (SUPERSEDED BY SP-63CA)`, rule([2, 5], 570, 660)],
    ["a misspelled day", `${BROOM} MONDAY WEDNESDAY THURDAY 9:30AM-11AM --> (SUPERSEDES SP-691CA)`, rule([1, 3, 4], 570, 660)],
  ])("reads %s", (_name, text, expected) => {
    expect(parseSign(text)).toEqual(expected);
  });

  it.each([
    ["no days or times", `${BROOM} <-> (SUPERSEDES SP-864C)`],
    ["a garbled time", `${BROOM} SATURDAY 11:30AM-1 M --> (SUPERSEDES SP-409CA)`],
    ["an unknown day, instead of dropping it", `${BROOM} MONDAY THRSDY 9AM-10:30AM <->`],
    ["an unknown extra condition", `${BROOM} MONDAY 9AM-10:30AM SCHOOL DAYS <->`],
    ["no times on a street-cleaning sign", `${BROOM} ANYTIME <->`],
    ["AM written once across noon", `${BROOM} 11-1PM MON <->`],
  ])("refuses %s", (_name, text) => {
    expect(parseSign(text).ok).toBe(false);
  });
});

describe("other kinds of sign", () => {
  it.each([
    ["NO STANDING ANYTIME --> (SUPERSEDES SP-1044BA, SP-10BA, SP-216BA & SP-270BA)", { category: "NO_STANDING", periods: ALWAYS }],
    ["BUS STOP SIGN (BUS & HANDICAP SYMBOLS) NO STANDING W/ SINGLE ARROW", { category: "NO_STANDING", periods: ALWAYS }],
    ["NO STANDING FIRE ZONE --> (SUPERSEDES SP-453BA)", { category: "NO_STANDING", periods: ALWAYS }],
    ["TRUCK (SYMBOL) TRUCK LOADING ONLY --> (SUPERSEDES SP-3BA & SP-83BA)", { category: "LOADING_ONLY", periods: ALWAYS, commercialOnly: true }],
    ["STAR (SYMBOL) AVO POLICE DEPARTMENT <-> (SUPERSEDES PS-31E)", { category: "RESERVED", periods: ALWAYS }],
    ["NO STANDING SCHOOL DAYS 7AM-4PM <-> (SUPERSEDES SP-279C)", { category: "NO_STANDING", schoolDaysOnly: true, periods: [{ days: WEEKDAYS, startMinute: 420, endMinute: 960 }] }],
    ["3 HMP COMMERCIAL VEHICLES ONLY MONDAY-FRIDAY 7AM-6PM <-> (SUPERSEDES PS-17C)", { category: "METERED", commercialOnly: true, limitMinutes: 180, periods: [{ days: WEEKDAYS, startMinute: 420, endMinute: 1080 }] }],
    ["2 HOUR PARKING 8AM-7PM EXCEPT SUNDAY <-> (SUPERSEDES R7-128R)", { category: "TIME_LIMIT", limitMinutes: 120, periods: [{ days: MON_TO_SAT, startMinute: 480, endMinute: 1140 }] }],
    [
      "NO STANDING MONDAY-FRIDAY 7AM-10AM 4PM-7PM <-> (SUPERSEDES SP-1120B)",
      { periods: [{ days: WEEKDAYS, startMinute: 420, endMinute: 600 }, { days: WEEKDAYS, startMinute: 960, endMinute: 1140 }] },
    ],
    [
      "6 HMP MONDAY-FRIDAY 6PM-MIDNIGHT SATURDAY 8AM-MIDNIGHT <-> (SUPERSEDES  PS-198C)",
      { periods: [{ days: WEEKDAYS, startMinute: 1080, endMinute: 1440 }, { days: [6], startMinute: 480, endMinute: 1440 }] },
    ],
    [
      "MOON & STARS (SYMBOLS) NO STANDING 10PM-5AM ALL DAYS <-> (SUPERSEDES SP-330B)",
      { periods: [{ days: ALL_DAYS, startMinute: 1320, endMinute: 1440 }, { days: ALL_DAYS, startMinute: 0, endMinute: 300 }] },
    ],
  ])("reads %s", (text, expected) => {
    expect(parseSign(text)).toMatchObject({ ok: true, rule: expected });
  });

  it.each([
    "LOCAL MTA BUS ROUTE PANEL (TEXT TO BE MODIFIED AS REQUESTED)",
    "PAY-BY-CELL LOCATOR NUMBER",
    "BACK IN ANGLE PARKING ONLY <-> (SUPERSEDES SP-7D)",
  ])("knows %s is not a rule", (text) => {
    expect(parseSign(text)).toEqual({ ok: true, rule: null });
  });

  it.each([
    "NO PARKING STADIUM EVENT <->",
    "2 HMP MONDAY-THURSDAY 8AM-7PM, 4 HMP FRIDAY 8AM-7PM <->",
    "NO STANDING FRIDAY 10PM-6AM <->", // Does the morning mean Friday or Saturday?
    "NO STANDING 11-1PM ALL DAYS <->", // 11AM, not overnight from 11PM
    "STAR (SYMBOL) AVO FARMERS JUNE 1 - NOV 30 <->",
    "Description Not Available",
  ])("refuses %s", (text) => {
    expect(parseSign(text).ok).toBe(false);
  });
});

describe("seasonal signs", () => {
  const summer = { from: { month: 5, day: 15 }, to: { month: 9, day: 30 } };
  const WEEKEND = [0, 6];

  // Every text here is copied from the real dataset.
  it.each([
    [
      "weekends and holidays, all day",
      "NO PARKING MAY 15 - SEPT 30 SATURDAY SUNDAY & HOLIDAYS <-> (SUPERSEDES PS-148G)",
      { periods: [{ days: WEEKEND, startMinute: 0, endMinute: 1440 }], season: summer, holidays: true },
    ],
    [
      "days first, with a typo",
      "NO PARKING SAT SUN HOILDAYS MAY 15 - SEPT 30 <-----> (SUPERSEDED BY PS-148G)",
      { periods: [{ days: WEEKEND, startMinute: 0, endMinute: 1440 }], season: summer, holidays: true },
    ],
    [
      "anytime",
      "NO PARKING ANYTIME MAY 15 - SEPT 30 <-> (SUPERSEDES SP-272C)",
      { periods: ALWAYS, season: summer, holidays: false },
    ],
    [
      "overnight, almost all year",
      "MOON & STARS (SYMBOLS) NO STANDING FEB 1 - DEC 31 ALL DAYS 2PM-6AM <->",
      {
        category: "NO_STANDING",
        periods: [
          { days: ALL_DAYS, startMinute: 840, endMinute: 1440 },
          { days: ALL_DAYS, startMinute: 0, endMinute: 360 },
        ],
        season: { from: { month: 2, day: 1 }, to: { month: 12, day: 31 } },
      },
    ],
    [
      "whole months, with long dashes",
      "NO STANDING JUNE–OCTOBER 11AM–7PM EXCEPT SUNDAY <->",
      {
        category: "NO_STANDING",
        periods: [{ days: MON_TO_SAT, startMinute: 660, endMinute: 1140 }],
        season: { from: { month: 6, day: 1 }, to: { month: 10, day: 31 } },
      },
    ],
  ])("reads %s", (_name, text, expected) => {
    const result = parseSign(text);
    expect(result.ok && result.rule).toMatchObject({ category: "NO_PARKING", ...expected });
  });

  it.each([
    ["two seasons", "2 HMP JUNE-AUG 9AM-MIDNIGHT EXCEPT SUNDAY SEPT-MAY 9AM-7PM EXCEPT SUNDAY <-> (SUPERSEDES SP-458E & PS-162C)"],
    ["a day that doesn't exist", "NO PARKING ANYTIME MAY 15 - SEPT 31"],
    ["one end without a day", "NO PARKING ANYTIME MAY 15 - SEPT"],
  ])("refuses %s", (_name, text) => {
    expect(parseSign(text).ok).toBe(false);
  });

  it("keeps holidays out of signs without a season", () => {
    expect(parseSign("NO PARKING SATURDAY SUNDAY & HOLIDAYS").ok).toBe(false);
  });
});

describe("bus stops, reserved spaces and markers", () => {
  const always = (category: string) => ({ category, periods: ALWAYS });

  // Every text here is copied from the real dataset.
  it.each([
    ["BUS STOP SIGN (BUS & HANDICAP SYMBOLS) (GENERIC PANEL)", always("NO_STANDING")],
    ["DAY - DAY XYY-XYY (FOR BUS STOP ONLY)", always("NO_STANDING")],
    ['"DAY" THRU "DAY" XYY-XYY', always("NO_STANDING")],
    ["NO STANDING W/ SINGLE ARROW ZZZ THRU ZZZ XX:XXYY-XX:XXYY W/ BUS & HANDICAP (SYMBOLS) (TWO ROUTES) (DAYS AND TIMES TO BE SPECIFIED)", always("NO_STANDING")],
    ["NO STANDING W/ SINGLE ARROW W/ (ACCESS-A-RIDE SYMBOL) ACCESS-A-RIDE BUS STOP (REVISED 2/18/2004)", always("NO_STANDING")],
    ["NO STANDING (SINGLE ARROW) HANDICAP EXPRESS BUS W/ 4 ROUTES + (15 X 12 4 ROUTE RIDER - IF NECESSARY) REVISED 3/25/92", always("NO_STANDING")],
    ["NO STANDING <-->/COMMUTER VAN STOP VAN(SYMBOL)/AUTHORIZED COMMUTER VANS ONLY", always("NO_STANDING")],
    ["NO STOPPING <-> (FOR BUS STOP ONLY)", always("NO_STOPPING")],
    ["NO PARKING <-> (FOR BUS STOP ONLY)", always("NO_PARKING")],
    ["NO STANDING ANYTIME EXCEPT AUTHORIZED VEHICLES <-------> (REQUIRES TP&M D/C APPROVAL)", always("NO_STANDING")],
    ["NO STANDING 7AM-7PM MON THRU FRI EXCEPT AUTHORIZED VEHICLES <------>", { category: "NO_STANDING", periods: [{ days: WEEKDAYS, startMinute: 420, endMinute: 1140 }] }],
    ["PRESS (SYMBOL) NYP LICENSE PLATES ONLY --> (SUPERSEDES PS-18EA)", always("RESERVED")],
    ["PRESS (SYMBOL) NYP LICENSE PLATES ONLY MONDAY-FRIDAY 7AM-7PM --> (SUPERSEDES PS-57EA)", { category: "RESERVED", periods: [{ days: WEEKDAYS, startMinute: 420, endMinute: 1140 }] }],
    ["STAR (SYMBOL) NYS ROAD TEST ONLY MONDAY-FRIDAY 8AM-5PM <-> (SUPERSEDES PS-278E)", { category: "RESERVED", periods: [{ days: WEEKDAYS, startMinute: 480, endMinute: 1020 }] }],
    ["TAXI (SYMBOL) TAXI/FHV RELIEF STAND 1 HOUR LIMIT -->", always("RESERVED")],
    ["TAXI (SYMBOL) TAXI RELIEF STAND 1 HOUR LIMIT 7AM-7PM ALL DAYS -->", { category: "RESERVED", periods: [{ days: ALL_DAYS, startMinute: 420, endMinute: 1140 }] }],
    ["FHV (SYMBOL) FOR-HIRE VEHICLES ONLY MONDAY-FRIDAY 4PM-MIDNIGHT <-> (SUPERSEDES SP-563B)", { category: "RESERVED", periods: [{ days: WEEKDAYS, startMinute: 960, endMinute: 1440 }] }],
    ["FHV (SYMBOL) TAXI/FHV PICK-UP/DROP-OFF ONLY <->", always("RESERVED")],
    ["ELECTRIC VEHICLE (SYMBOL) ELECTRIC VEHICLE CHARGING ONLY -->", always("RESERVED")],
    ["CURBSIDE EV CHARGING SIGN W/ INFORMATION", always("RESERVED")],
  ])("reads %s", (text, expected) => {
    const result = parseSign(text);
    expect(result.ok && result.rule).toMatchObject(expected);
  });

  it.each([
    "DIAMOND DELINEATOR (BLANK) MAY BE USED AS SUBSTITUTE OR REPLACMENT FOR W14-2A & W14-2B (REVISED 4/24/2013)",
    "HAZARD MARKER (RIGHT) (SUPERSEDES SW-199R)",
    "CHEVRON HAZARD MARKER (LEFT ARROW)",
    "CARSHARE SIGN (INFORMATION - BLUE LETTERING SIDEWALK FACING) (SUPERSEDED BY SI-2011G)",
    "LIMITED PARKING IS NOT IN EFFECT ABOVE TIMES (TO BE USED ONLY FOR CONFLICTING STREET CLEANING AND FREE LIMITED TIME PARKING REGULATIONS) (SUPERSEDES SP-1D)",
  ])("knows %s is not a rule", (text) => {
    expect(parseSign(text)).toEqual({ ok: true, rule: null });
  });

  it.each([
    "PARKING PERMITTED TUESDAY 8AM-6PM ONLY <-> (SUPERSEDES SP-154D)",
    "NEIGHBORHOOD LOADING ZONE RULES SIGN",
    "FHV (SYMBOL) TAXI/FHV 8AM-10PM ALL DAYS PICK-UP/DROP-OFF ONLY -->",
    "OTHER TIMES (REQUIRES TP&M D/C APPROVAL)",
  ])("still refuses %s", (text) => {
    expect(parseSign(text).ok).toBe(false);
  });
});
