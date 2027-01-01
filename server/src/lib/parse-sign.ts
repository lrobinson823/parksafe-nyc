// Turns sign text into a structured rule:
//   "NO PARKING (SANITATION BROOM SYMBOL) MONDAY THURSDAY 9AM-10:30AM <-> (SUPERSEDES SP-413C)"
//   -> { category: "STREET_CLEANING", periods: [{ days: [1, 4], startMinute: 540, endMinute: 630 }] }
//
// The main principle: never guess. If any word is left over that we don't
// understand, the whole sign is reported as unparsed. Ignoring an unknown word
// could silently drop a day, and the user would get a ticket.

import type { SignCategory } from "../generated/prisma/enums";
import type { MonthDay, Season } from "./seasons";

export interface Period {
  days: number[]; // 0 = Sunday ... 6 = Saturday
  startMinute: number; // Minutes after midnight
  endMinute: number; // Exclusive; 1440 = midnight at the end of the day
}

export interface ParsedRule {
  category: SignCategory;
  periods: Period[]; // When the rule applies
  schoolDaysOnly: boolean; // Applies only on the periods' days that are school days
  commercialOnly: boolean; // Only commercial vehicles may use the space
  limitMinutes: number | null; // Longest stay, for meters and time limits
  season: Season | null; // Only part of the year. null = all year
  holidays: boolean; // Also all day on holidays, during the season
}

export type ParseResult =
  | { ok: true; rule: ParsedRule }
  | { ok: true; rule: null } // Understood, but not a parking rule (bus route panels...)
  | { ok: false; error: string };

const DAYS: Record<string, number> = {
  SUN: 0, SUNDAY: 0,
  MON: 1, MONDAY: 1,
  TUE: 2, TUES: 2, TUESDAY: 2,
  WED: 3, WEDNESDAY: 3,
  THU: 4, THUR: 4, THURS: 4, THURSDAY: 4,
  FRI: 5, FRIDAY: 5,
  SAT: 6, SATURDAY: 6,
};

// Typos in NYC's data whose meaning is certain. Anything ambiguous stays out
// of this list and ends up unparsed.
const TYPO_FIXES: [RegExp, string][] = [
  [/\bNP PARKING\b/, "NO PARKING"],
  [/\bSANITATIOJN\b/, "SANITATION"],
  [/\bBR(?:OOMM|ROM)\b/, "BROOM"],
  [/\bTRUCKS LOADING ONLY\b/, "TRUCK LOADING ONLY"],
  [/ THRU /, "-"],
  [/\bSYMB OLS\b/, "SYMBOLS"],
  [/\bTHU RSDAY\b/, "THURSDAY"],
  [/\bTHURDAY\b/, "THURSDAY"],
  [/\bTHURSDA\b/, "THURSDAY"],
  [/\bMODAY\b/, "MONDAY"],
  [/\b(\d{1,2})A M\b/, "$1AM"],
  [/\bHOILDAYS\b/, "HOLIDAYS"],
];

// Text that says nothing about when the rule applies.
const NOISE: RegExp[] = [
  // Catalog history, always at the end: "(SUPERSEDES SP-413C) (SUPERSEDED BY ...)"
  /\(?SUPE(?:R)?SEDE[SD]\b.*$/,
  /\bSEE R7-\w+/,
  /\bDATED \d{1,2}-\d{1,2}-\d{2}\b/,
  /\(DON'T LITTER\)/,
  // Moon and stars: marks an overnight rule, but the times already say that.
  /\bNIGHT REGULATION\b/,
  /(?:W\/ ?)?\(?(?:HALF )?MOON ?[&/] ?STARS? ?\(?SYMBOLS\)/,
  // Arrows: which way along the curb the rule extends. Stored separately.
  /(?:W\/ ?)?\(?SINGLE ARROW\)?/,
  /<-+>|-+>/,
  /\bNO ENGINE IDLING MAX FINE \$\d+/,
  /\(PRIVATE SCHOOL SIGN\)/,
  /\(ARROW\)/,
  // Paperwork notes from the sign catalog
  /\((?:THIS SMO )?REQUIRES (?:TP&M )?D\/C APPROVAL\)/,
  /\(?REVISED \d{1,2}\/\d{1,2}\/\d{2,4}\)?/,
  // Authorized vehicles are exempt, but regular drivers never are
  /\bEXCEPT AUTHORIZED VEHICLES\b/,
];

// Signs that give information but no parking rule. Only texts that are
// certainly harmless belong here: everything else must stay unparsed.
const NOT_A_RULE: RegExp[] = [
  /^PAY-BY-CELL LOCATOR NUMBER/,
  /\bBUS (?:SERVICE |STOP )?(?:ROUTE|DESTINATION) PANEL\b/,
  /^NIGHT SERVICE ONLY (?:ROUTE|DESTINATION) PANEL\b/,
  /\(COMBINATION ROUTE PANEL\)/,
  /\(BOTTOM LOCATION PANEL\)/,
  /^REAL TIME PUBLIC INFORMATION BOX/,
  /^SHARED E-SCOOTER PROGRAM SIGN/,
  /^CARSHARE SIGN \(INFORMATION\)/,
  /^OPEN STREETS \(INFORMATION SIGN\)/,
  /^METERS ARE NOT IN EFFECT ABOVE TIMES/,
  /^NO ENGINE IDLING \(SYMBOL\)/,
  /^ATTENTION DRIVERS \d MINUTE IDLING LAW ENFORCED\b/,
  // How to position the car, not whether it may park
  /^(?:BACK IN )?(?:ANGLE|\d+ DEG(?:REE)?) PARKING ONLY\b/,
  /^PARALLEL PARKING ONLY\b/,
  // Road markers
  /^(?:DIAMOND|YELLOW) DELINEATOR\b/,
  /^(?:CHEVRON )?HAZARD MARKER\b/,
  /^CARSHARE\s+SIGN \(INFORMATION\b/,
  /^WARNING THERE ARE NO TAXI DISPATCHERS\b/,
  // A plate that lifts a time limit during street cleaning. Ignoring it keeps
  // the time limit, the stricter reading.
  /^LIMITED PARKING IS NOT IN EFFECT ABOVE TIMES\b/,
];

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const ALWAYS: Period[] = [{ days: ALL_DAYS, startMinute: 0, endMinute: 24 * 60 }];

const TIME = String.raw`(?:NOON|MIDNIGHT|\d{1,2}(?::\d{2})?\s*(?:AM|PM)?)`;
const TIME_RANGE = new RegExp(String.raw`(?<![\w:])(${TIME})\s*(?:-|TO\b\s*-?)\s*(${TIME})(?![\w:])`, "g");

const MONTHS: Record<string, number> = {
  JAN: 1, JANUARY: 1, FEB: 2, FEBRUARY: 2, MAR: 3, MARCH: 3, APR: 4, APRIL: 4,
  MAY: 5, JUN: 6, JUNE: 6, JUL: 7, JULY: 7, AUG: 8, AUGUST: 8,
  SEP: 9, SEPT: 9, SEPTEMBER: 9, OCT: 10, OCTOBER: 10, NOV: 11, NOVEMBER: 11, DEC: 12, DECEMBER: 12,
};
const DAYS_IN_MONTH = [0, 31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MONTH = `(${Object.keys(MONTHS).join("|")})`;
// A day number, but not the hour in "AUG 9AM-MIDNIGHT"
const MONTH_DAY = String.raw`(?: (\d{1,2})(?![\d:]| ?[AP]M\b))?`;
// "MAY 15 - SEPT 30" or whole months: "APRIL-OCTOBER"
const SEASON = new RegExp(String.raw`\b${MONTH}${MONTH_DAY} ?- ?${MONTH}${MONTH_DAY}\b`, "g");

class ParseError extends Error {}

function toSeason([text, fromMonth, fromDay, toMonth, toDay]: RegExpMatchArray): Season {
  if ((fromDay === undefined) !== (toDay === undefined)) throw new ParseError(`Unclear dates: "${text}"`);
  const toMonthDay = (month: string, day: string | undefined, isEnd: boolean): MonthDay => {
    const number = MONTHS[month]!;
    const last = DAYS_IN_MONTH[number]!;
    const value = day === undefined ? (isEnd ? last : 1) : Number(day);
    if (value < 1 || value > last) throw new ParseError(`Unclear dates: "${text}"`);
    return { month: number, day: value };
  };
  return { from: toMonthDay(fromMonth!, fromDay, false), to: toMonthDay(toMonth!, toDay, true) };
}

// "9:30AM" -> 570. `defaultPeriod` covers "9:30-11AM", where AM is written once.
function toMinutes(time: string, defaultPeriod?: string): number | null {
  if (time === "NOON") return 12 * 60;
  if (time === "MIDNIGHT") return 0;

  const match = /^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/.exec(time);
  const period = match?.[3] ?? defaultPeriod;
  if (!match || !period) return null;

  const hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  if (hour < 1 || hour > 12 || minute > 59) return null;
  return (hour % 12) * 60 + minute + (period === "PM" ? 12 * 60 : 0);
}

// "MONDAY THURSDAY", "TUES & FRI", "MONDAY-FRIDAY", "EXCEPT SUNDAY" or "ALL DAYS"
function parseDays(text: string): number[] | null {
  if (text === "ALL DAYS") return ALL_DAYS;
  const isExcept = /^EXCEPT\b/.test(text);
  const words = text.replace(/^EXCEPT\b/, "").split(/[\s&]+/).filter(Boolean);
  const days = new Set<number>();

  for (const word of words) {
    const [from, to, ...extra] = word.split("-").map((name) => DAYS[name]);
    if (from === undefined || extra.length > 0) return null;
    if (!word.includes("-")) {
      days.add(from);
      continue;
    }
    if (to === undefined || to <= from) return null;
    for (let day = from; day <= to; day++) days.add(day);
  }

  if (days.size === 0) return null;
  return ALL_DAYS.filter((day) => days.has(day) !== isExcept);
}

// One time range on the given days. Overnight ranges become two periods.
function toPeriods(days: number[], range: RegExpMatchArray): Period[] {
  const [rangeText, startText = "", endText = ""] = range;
  const endPeriod = /(AM|PM)$/.exec(endText)?.[1];
  const startMinute = toMinutes(startText, endPeriod);
  // As an end time, midnight means the end of the day, not the start.
  const endMinute = endText === "MIDNIGHT" ? 24 * 60 : toMinutes(endText);
  if (startMinute === null || endMinute === null) {
    throw new ParseError(`Unclear time: "${rangeText}"`);
  }
  if (endMinute > startMinute) return [{ days, startMinute, endMinute }];

  // "10PM-5AM ALL DAYS" is clear. With specific days, the text doesn't say
  // which day the morning part belongs to. And "11-1PM" is 11AM, not 11PM.
  const startIsExplicit = /[A-Z]$/.test(startText);
  if (days.length < 7 || !startIsExplicit || endMinute === startMinute) {
    throw new ParseError(`Ends before it starts: "${rangeText}"`);
  }
  return [
    { days, startMinute, endMinute: 24 * 60 },
    { days, startMinute: 0, endMinute },
  ];
}

// Reads a full schedule. Days come before their times, possibly several times
// ("MONDAY-FRIDAY 7AM-10AM 4PM-7PM SATURDAY 8AM-NOON"), or once at the end
// ("8AM-7PM EXCEPT SUNDAY").
function parseSchedule(text: string): Period[] {
  const ranges = [...text.matchAll(TIME_RANGE)];
  if (ranges.length === 0) throw new ParseError(`No time range: "${text}"`);

  // The text around the ranges: before the first, between each, after the last
  const gaps: string[] = [];
  let position = 0;
  for (const range of ranges) {
    gaps.push(text.slice(position, range.index));
    position = range.index + range[0].length;
  }
  gaps.push(text.slice(position));
  const dayTexts = gaps.map((gap) => gap.replace(/^[\s,&]+|[\s,&]+$/g, ""));

  function readDays(dayText: string): number[] {
    const days = parseDays(dayText);
    if (!days) throw new ParseError(`Unclear days: "${dayText}"`);
    return days;
  }

  if (dayTexts[0] === "") {
    const unexpected = dayTexts.slice(1, -1).find((dayText) => dayText !== "");
    if (unexpected) throw new ParseError(`Unclear which times belong to "${unexpected}"`);
    const days = readDays(dayTexts.at(-1)!);
    return ranges.flatMap((range) => toPeriods(days, range));
  }

  if (dayTexts.at(-1) !== "") throw new ParseError(`Unexpected text: "${dayTexts.at(-1)}"`);
  let days: number[] = [];
  return ranges.flatMap((range, i) => {
    if (dayTexts[i] !== "") days = readDays(dayTexts[i]!);
    return toPeriods(days, range);
  });
}

interface Header {
  pattern: RegExp;
  category: SignCategory;
  // What the sign means with no days or times. Without this, it's unparsed.
  bareMeansAlways?: boolean;
}

// First match wins.
const HEADERS: Header[] = [
  { pattern: /NO PARKING\s*\(SANITATION BROOM SYMBOL\)/, category: "STREET_CLEANING" },
  {
    // Every wording NYC uses for a bus stop
    pattern:
      /^BUS STOP SIGN \(BUS & HANDICAP SYMBOLS\) NO STANDING\b|^NO STANDING\s*\(FOR BUS STOP ONLY\)|^NO STANDING\s*HANDICAP BUS\s*(?:STOP)?\s*\(SYMBOL\).*$/,
    category: "NO_STANDING",
    bareMeansAlways: true,
  },
  {
    // More bus and van stops, including the city's templates whose days and
    // times were never filled in: those are taken as always
    pattern:
      /^BUS STOP SIGN \(BUS & HANDICAP SYMBOLS\) \(GENERIC PANEL\)$|^"?DAY"? ?- ?"?DAY"? XYY-XYY\b.*$|^NO STANDING\b.*\b(?:ACCESS-A-RIDE BUS STOP|HANDICAP EXPRESS BUS|COMMUTER VAN STOP|ZZZ-ZZZ XX:XXYY-XX:XXYY)\b.*$/,
    category: "NO_STANDING",
    bareMeansAlways: true,
  },
  { pattern: /^NO STOPPING\s*\(FOR BUS STOP ONLY\)$/, category: "NO_STOPPING", bareMeansAlways: true },
  { pattern: /^NO PARKING\s*\(FOR BUS STOP ONLY\)$/, category: "NO_PARKING", bareMeansAlways: true },
  {
    pattern: /^NO STANDING (?:FIRE ZONE|HOTEL LOADING ZONE)\b/,
    category: "NO_STANDING",
    bareMeansAlways: true,
  },
  { pattern: /^NO STOPPING\b/, category: "NO_STOPPING" },
  { pattern: /^NO STANDING\b/, category: "NO_STANDING" },
  { pattern: /^NO PARKING\b/, category: "NO_PARKING" },
  { pattern: /^(?<hours>\d{1,2}) HMP\b/, category: "METERED" },
  { pattern: /^(?<hours>\d{1,2}) (?:HOUR PARKING|HP)\b/, category: "TIME_LIMIT" },
  {
    pattern: /^TRUCK\s*\(SYMBOL\) TRUCK LOADING ONLY\b|^NLZ \(SYMBOL\) LOADING ONLY\b/,
    category: "LOADING_ONLY",
    bareMeansAlways: true,
  },
];

// "STAR (SYMBOL) AVO POLICE DEPARTMENT", "CROSS (SYMBOL) AMBULANCE ONLY",
// "TAXI HAILING (SYMBOL) TAXI STAND"... Reserved for someone, so nobody else
// may park. The name can be anything, so it's only checked for words that
// suggest a condition we failed to read.
const RESERVED =
  /^(?:STAR \(SYMBOL\) (?:AVO|AUTHORIZED VEHICLES? ONLY)|CROSS \(SYMBOL\) (?:AMBULANCE|AMBULETTE|DOCTOR LICENSE PLATES) ONLY|TAXI HAIL(?:ING)? \(SYMBOL\) TAXI STAND|CAR \(SYMBOL\) CARSHARE PARKING ONLY OTHERS NO STANDING ANYTIME|BUS \(SYMBOL\) (?:NON-)?MTA BUS LAYOVER ONLY|PRESS \(SYMBOL\) NYP LICENSE PLATES ONLY|STAR \(SYMBOL\) NYS ROAD TEST ONLY|TAXI \(SYMBOL\) TAXI(?:\/FHV)? RELIEF STAND 1 HOUR LIMIT|FHV \(SYMBOL\) (?:FOR-HIRE VEHICLES ONLY|TAXI\/FHV PICK-UP\/DROP-OFF ONLY)|ELECTRIC VEHICLE \(SYMBOL\) ELECTRIC VEHICLE CHARGING ONLY|CURBSIDE EV CHARGING SIGN W\/ (?:INFORMATION|SYMBOLS))(?![\w/])/;
const CONDITION_WORDS =
  /\d|\b(?:EXCEPT|DAYS?|HOLIDAYS?|HOURS?|NOON|MIDNIGHT|AM|PM|ANYTIME|OTHERS?|SUN|MON|TUES?|WED|THU|THURS?|FRI|SAT)\b|\b(?:SUN|MON|TUES|WEDNES|THURS|FRI|SATUR)DAYS?\b|\b(?:JAN|FEB|MAR|APR|MAY|JUNE?|JULY?|AUG|SEPT?|OCT|NOV|DEC)(?:UARY|RUARY|CH|IL|UST|EMBER|TEMBER|OBER)?\b/;
const SCHEDULE_START = new RegExp(
  String.raw`(?:\b(?:${Object.keys(DAYS).join("|")}|SCHOOL DAYS)\b|(?<![\w:])${TIME}\s*(?:-|TO\b)).*$`,
);

function readRule(text: string): ParsedRule {
  let category: SignCategory;
  let rest: string;
  let bareMeansAlways = false;
  let limitMinutes: number | null = null;

  const reserved = RESERVED.exec(text);
  if (reserved) {
    category = "RESERVED";
    bareMeansAlways = true;
    const afterHeader = text.slice(reserved[0].length);
    rest = SCHEDULE_START.exec(afterHeader)?.[0] ?? "";
    const name = afterHeader.slice(0, afterHeader.length - rest.length);
    if (CONDITION_WORDS.test(name)) throw new ParseError(`Unclear condition: "${name.trim()}"`);
  } else {
    const header = HEADERS.find(({ pattern }) => pattern.test(text));
    if (!header) throw new ParseError("Unknown kind of sign");
    category = header.category;
    bareMeansAlways = header.bareMeansAlways ?? false;
    const hours = header.pattern.exec(text)?.groups?.hours;
    if (hours) limitMinutes = Number(hours) * 60;
    rest = text.replace(header.pattern, " ").trim();
  }

  const commercialText = /^COMMERCIAL VEHICLES ONLY(?: OTHERS NO STANDING)?\b/;
  const commercialOnly = category === "LOADING_ONLY" || commercialText.test(rest);
  rest = rest.replace(commercialText, " ");
  // "MAY 15 - SEPT 30": only then. A second season ("JUNE-AUG ... SEPT-MAY")
  // would need a rule for each, so those stay unparsed.
  const seasons = [...rest.matchAll(SEASON)];
  if (seasons.length > 1) throw new ParseError("More than one season");
  const season = seasons[0] ? toSeason(seasons[0]) : null;
  if (seasons[0]) rest = rest.replace(seasons[0][0], " ");
  // "SATURDAY SUNDAY & HOLIDAYS" on seasonal signs: also all day on holidays
  const holidays = season !== null && /(?:^|[\s&])HOLIDAYS\b/.test(rest);
  if (holidays) rest = rest.replace(/&?\s*\bHOLIDAYS\b/, " ");

  const schoolDaysOnly = /\bSCHOOL DAYS\b/.test(rest);
  // School days are weekdays. Any other day next to it makes the days unclear.
  if (schoolDaysOnly) rest = rest.replace(/\bSCHOOL DAYS\b/, " MONDAY-FRIDAY ");
  rest = rest.replace(/\s+/g, " ").trim();

  const always =
    (rest === "ANYTIME" && category !== "STREET_CLEANING") || (rest === "" && bareMeansAlways);
  // Seasonal signs with days but no times mean all day: "SATURDAY SUNDAY"
  const allDayOn = season && !TIME_RANGE.test(rest) ? parseDays(rest) : null;
  TIME_RANGE.lastIndex = 0;
  const periods = always
    ? ALWAYS
    : allDayOn
      ? [{ days: allDayOn, startMinute: 0, endMinute: 24 * 60 }]
      : parseSchedule(rest);
  return { category, periods, schoolDaysOnly, commercialOnly, limitMinutes, season, holidays };
}

export function parseSign(description: string): ParseResult {
  let text = description.toUpperCase().replace(/[–—]/g, "-").trim();
  if (NOT_A_RULE.some((pattern) => pattern.test(text))) return { ok: true, rule: null };

  for (const [typo, fix] of TYPO_FIXES) text = text.replace(typo, fix);
  for (const noise of NOISE) text = text.replace(noise, " ");
  text = text.replace(/\s+/g, " ").trim();

  try {
    return { ok: true, rule: readRule(text) };
  } catch (error) {
    if (error instanceof ParseError) return { ok: false, error: error.message };
    throw error;
  }
}
