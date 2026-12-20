// Turns sign text into a structured rule:
//   "NO PARKING (SANITATION BROOM SYMBOL) MONDAY THURSDAY 9AM-10:30AM <-> (SUPERSEDES SP-413C)"
//   -> { category: "STREET_CLEANING", periods: [{ days: [1, 4], startMinute: 540, endMinute: 630 }] }
//
// The main principle: never guess. If any word is left over that we don't
// understand, the whole sign is reported as unparsed. Ignoring an unknown word
// could silently drop a day, and the user would get a ticket.

import type { SignCategory } from "../generated/prisma/enums";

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
];

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const ALWAYS: Period[] = [{ days: ALL_DAYS, startMinute: 0, endMinute: 24 * 60 }];

const TIME = String.raw`(?:NOON|MIDNIGHT|\d{1,2}(?::\d{2})?\s*(?:AM|PM)?)`;
const TIME_RANGE = new RegExp(String.raw`(?<![\w:])(${TIME})\s*(?:-|TO\b\s*-?)\s*(${TIME})(?![\w:])`, "g");

class ParseError extends Error {}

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
  /^(?:STAR \(SYMBOL\) (?:AVO|AUTHORIZED VEHICLES? ONLY)|CROSS \(SYMBOL\) (?:AMBULANCE|AMBULETTE|DOCTOR LICENSE PLATES) ONLY|TAXI HAIL(?:ING)? \(SYMBOL\) TAXI STAND|CAR \(SYMBOL\) CARSHARE PARKING ONLY OTHERS NO STANDING ANYTIME|BUS \(SYMBOL\) (?:NON-)?MTA BUS LAYOVER ONLY)\b/;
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
  const schoolDaysOnly = /\bSCHOOL DAYS\b/.test(rest);
  // School days are weekdays. Any other day next to it makes the days unclear.
  if (schoolDaysOnly) rest = rest.replace(/\bSCHOOL DAYS\b/, " MONDAY-FRIDAY ");
  rest = rest.replace(/\s+/g, " ").trim();

  const always =
    (rest === "ANYTIME" && category !== "STREET_CLEANING") || (rest === "" && bareMeansAlways);
  const periods = always ? ALWAYS : parseSchedule(rest);
  return { category, periods, schoolDaysOnly, commercialOnly, limitMinutes };
}

export function parseSign(description: string): ParseResult {
  let text = description.toUpperCase().trim();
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
