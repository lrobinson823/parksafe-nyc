import type { SignRule } from "../generated/prisma/client";
import type { SignCategory } from "../generated/prisma/enums";
import { getSuspension } from "./cleaning-suspensions";
import type { Period } from "./parse-sign";
import {
  getRuleStatus,
  toNextDate,
  toNycDate,
  type RuleStatus,
  type Stay,
  type WeekTime,
} from "./rule-status";
import { isInSeason, type Season } from "./seasons";

const DAY = 24 * 60;
const OFF: RuleStatus = { active: false, changesAt: null, applies: false, longestMinutes: 0 };

// A rule as the app shows it
export interface RuleInfo {
  text: string;
  category: SignCategory | null;
  periods: Period[];
  schoolDaysOnly: boolean;
  commercialOnly: boolean;
  limitMinutes: number | null;
  season: Season | null; // Only part of the year
  holidays: boolean; // Also all day on holidays, in season
  active: boolean | null; // At the start of the stay. null = we couldn't read the sign
  changesAt: WeekTime | null;
  applies: boolean | null; // At any time during the stay
  overLimit: boolean; // The stay is longer than this rule allows
}

// What a set of signs means for a stay. "inactive" is not "you can park here":
// hydrants and temporary rules can still apply.
export type CurbStatus = "restricted" | "paid" | "unknown" | "inactive";

// The NYC dates a stay touches, like ["2027-07-03", "2027-07-04"]. Plans are a
// time in the week ahead, so the dates are the next ones with those weekdays.
export function getStayDates({ start, minutes }: Stay, now: Date): string[] {
  const first = toNextDate(start, now);
  const count = Math.floor((start.minute + minutes) / DAY) + 1;
  return Array.from({ length: count }, (_, i) =>
    toNycDate(new Date(first.getTime() + i * DAY * 60_000)),
  );
}

// Seasonal rules count if any day of the stay is in season, to be safe. On
// holidays in season, a holidays rule lasts all day.
function getStatus(rule: SignRule, stay: Stay, now: Date): RuleStatus | null {
  if (rule.parseError !== null) return null;
  const periods = rule.periods as unknown as Period[];
  const season = rule.season as unknown as Season | null;
  const dates = getStayDates(stay, now).filter((date) => !season || isInSeason(season, date));
  if (dates.length === 0) return OFF;
  const holidays = rule.holidays ? dates.filter((date) => getSuspension(date) !== null) : [];
  const holidayPeriods = holidays.map((date) => ({
    days: [new Date(`${date}T12:00:00Z`).getUTCDay()],
    startMinute: 0,
    endMinute: DAY,
  }));
  return getRuleStatus([...periods, ...holidayPeriods], stay);
}

export function toRuleInfo(rule: SignRule, stay: Stay, now = new Date()): RuleInfo {
  const periods = rule.periods as unknown as Period[];
  const status = getStatus(rule, stay, now);
  return {
    text: rule.description,
    category: rule.category,
    periods,
    schoolDaysOnly: rule.schoolDaysOnly,
    commercialOnly: rule.commercialOnly,
    limitMinutes: rule.limitMinutes,
    season: rule.season as unknown as Season | null,
    holidays: rule.holidays,
    active: status?.active ?? null,
    changesAt: status?.changesAt ?? null,
    applies: status?.applies ?? null,
    overLimit:
      status !== null && rule.limitMinutes !== null && status.longestMinutes > rule.limitMinutes,
  };
}

// The same for signs that post the same rule, whatever their arrows and wording
export function getRuleKey(rule: SignRule): string {
  return rule.parseError !== null
    ? rule.description.replace(/<-+>|-+>|\(?SUPERSEDE[SD].*$/gi, "").trim()
    : JSON.stringify([
        rule.category,
        rule.periods,
        rule.schoolDaysOnly,
        rule.commercialOnly,
        rule.limitMinutes,
        rule.season,
        rule.holidays,
      ]);
}

type StatusFields = Pick<RuleInfo, "applies" | "overLimit" | "category" | "commercialOnly">;

// Meters and time limits still let you park, unless only trucks may.
export function isParkable({
  category,
  commercialOnly,
}: Pick<RuleInfo, "category" | "commercialOnly">): boolean {
  return (category === "METERED" || category === "TIME_LIMIT") && !commercialOnly;
}

// The strictest rule wins. An unreadable sign beats a meter, because it might
// be a restriction.
export function combineStatuses(rules: StatusFields[]): CurbStatus {
  if (rules.some((rule) => rule.applies && (!isParkable(rule) || rule.overLimit))) return "restricted";
  if (rules.length === 0 || rules.some(({ applies }) => applies === null)) return "unknown";
  return rules.some(({ applies }) => applies) ? "paid" : "inactive";
}
