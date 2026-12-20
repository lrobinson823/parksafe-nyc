import type { Curb, CurbStatus, Rule, WeekTime } from "./api";
import { formatChange, formatWeekTime } from "./format";
import type { Plan } from "./plan";

// The short answer at the top of the panel. It never says "you can park here":
// temporary signs, hydrants and driveways aren't in the sign data.
export interface Verdict {
  status: CurbStatus;
  title: string;
  details: string[];
}

const DAY = 24 * 60;

// Meters and time limits still let you park, unless only trucks may.
export function isParkable({ category, commercialOnly }: Rule): boolean {
  return (category === "METERED" || category === "TIME_LIMIT") && !commercialOnly;
}

function minutesUntil(time: WeekTime, now: WeekTime): number {
  const minutes = (time.day - now.day) * DAY + time.minute - now.minute;
  return (minutes + 7 * DAY) % (7 * DAY);
}

// Strictest first
const RESTRICTION_TITLES = [
  ["NO_STOPPING", "No stopping"],
  ["NO_STANDING", "No standing"],
  ["NO_PARKING", "No parking"],
  ["STREET_CLEANING", "No parking: street cleaning"],
  ["RESERVED", "Reserved vehicles only"],
  ["LOADING_ONLY", "Loading only"],
] as const;

// "No parking: street cleaning" -> "No parking now: street cleaning"
function addNow(title: string): string {
  return title.includes(":") ? title.replace(":", " now:") : `${title} now`;
}

const NEXT_NAMES: Record<string, string> = {
  STREET_CLEANING: "street cleaning",
  NO_PARKING: "no parking",
  NO_STANDING: "no standing",
  NO_STOPPING: "no stopping",
  METERED: "commercial vehicles only",
  TIME_LIMIT: "commercial vehicles only",
  LOADING_ONLY: "loading only",
  RESERVED: "reserved vehicles only",
};

function describeNext(rules: Rule[], now: WeekTime): string[] {
  const [next] = rules
    .filter((rule) => rule.applies === false && !isParkable(rule) && rule.changesAt)
    .sort((a, b) => minutesUntil(a.changesAt!, now) - minutesUntil(b.changesAt!, now));
  if (!next) return [];
  return [`Next: ${NEXT_NAMES[next.category!]}, ${formatWeekTime(next.changesAt!, now)}`];
}

// `start` is now, or when the plan starts
export function getVerdict(curb: Curb | null, start: WeekTime, plan: Plan | null = null): Verdict {
  if (!curb) {
    return {
      status: "unknown",
      title: "Check the signs here",
      details: ["We can't match this spot to a curb. Try tapping closer to the street."],
    };
  }
  const { status, rules, confirmed } = curb;
  const doubleCheck = confirmed
    ? []
    : ["Double-check the signs: our data for this stretch isn't complete."];

  switch (status) {
    case "restricted": {
      const banned = rules.filter((rule) => rule.applies && !isParkable(rule));
      if (banned.length === 0) {
        // Only a meter or time limit, but the stay is too long for it
        const limits = rules.flatMap((rule) => (rule.overLimit ? rule.limitMinutes! : []));
        const details = ["You'd have to move your car before then."];
        return { status, title: `Over the ${Math.min(...limits) / 60} hour limit`, details };
      }
      const active = banned.filter((rule) => rule.active);
      if (active.length === 0) {
        const [first] = [...banned].sort(
          (a, b) => minutesUntil(a.changesAt!, start) - minutesUntil(b.changesAt!, start),
        );
        const name = NEXT_NAMES[first!.category!]!;
        const when = formatWeekTime(first!.changesAt!, start);
        const details = [`${name.charAt(0).toUpperCase()}${name.slice(1)} starts ${when}`];
        return { status, title: "Restricted during your stay", details };
      }
      const name =
        RESTRICTION_TITLES.find(([category]) => active.some((r) => r.category === category))?.[1] ??
        "Commercial vehicles only";
      const [last] = active
        .filter(({ changesAt }) => changesAt)
        .sort((a, b) => minutesUntil(b.changesAt!, start) - minutesUntil(a.changesAt!, start));
      const isAlways = active.some(({ changesAt }) => !changesAt);
      const until = isAlways ? "At all times" : last && formatChange(last, start);
      return { status, title: plan ? name : addNow(name), details: until ? [until] : [] };
    }
    case "unknown":
      return {
        status,
        title: "Check the signs here",
        details: [
          rules.length === 0
            ? "None of the signs we know of covers this stretch."
            : "There's a sign here that we can't read.",
        ],
      };
    case "paid": {
      const active = rules.filter((rule) => rule.applies && isParkable(rule));
      const limits = active.flatMap(({ limitMinutes }) => limitMinutes ?? []);
      const isMetered = active.some(({ category }) => category === "METERED");
      return {
        status,
        title: isMetered ? "Pay the meter" : "Time limit in effect",
        details: [
          ...(limits.length ? [`${Math.min(...limits) / 60} hour limit`] : []),
          ...describeNext(rules, start),
          ...doubleCheck,
        ],
      };
    }
    case "inactive":
      return {
        status,
        title: plan ? "No posted restriction then" : "No posted restriction right now",
        details: [...describeNext(rules, start), ...doubleCheck],
      };
  }
}
