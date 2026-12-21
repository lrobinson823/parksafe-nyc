import type { SignRule } from "../generated/prisma/client";
import type { SignCategory } from "../generated/prisma/enums";
import type { Period } from "./parse-sign";
import { getRuleStatus, type Stay, type WeekTime } from "./rule-status";

// A rule as the app shows it
export interface RuleInfo {
  text: string;
  category: SignCategory | null;
  periods: Period[];
  schoolDaysOnly: boolean;
  commercialOnly: boolean;
  limitMinutes: number | null;
  active: boolean | null; // At the start of the stay. null = we couldn't read the sign
  changesAt: WeekTime | null;
  applies: boolean | null; // At any time during the stay
  overLimit: boolean; // The stay is longer than this rule allows
}

// What a set of signs means for a stay. "inactive" is not "you can park here":
// hydrants and temporary rules can still apply.
export type CurbStatus = "restricted" | "paid" | "unknown" | "inactive";

export function toRuleInfo(rule: SignRule, stay: Stay): RuleInfo {
  const periods = rule.periods as unknown as Period[];
  const status = rule.parseError === null ? getRuleStatus(periods, stay) : null;
  return {
    text: rule.description,
    category: rule.category,
    periods,
    schoolDaysOnly: rule.schoolDaysOnly,
    commercialOnly: rule.commercialOnly,
    limitMinutes: rule.limitMinutes,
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
