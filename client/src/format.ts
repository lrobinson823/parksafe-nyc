import type { Period, Point, Rule, Season, WeekTime } from "./api";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const END_OF_DAY = 24 * 60;

// 570 -> "9:30 AM"
export function formatMinute(minute: number): string {
  if (minute === 0 || minute === END_OF_DAY) return "midnight";
  if (minute === 12 * 60) return "noon";
  const hour = Math.floor(minute / 60);
  const rest = minute % 60;
  const clock = `${hour % 12 || 12}${rest ? `:${String(rest).padStart(2, "0")}` : ""}`;
  return `${clock} ${hour < 12 ? "AM" : "PM"}`;
}

// [1, 2, 3, 4, 5] -> "Mon–Fri", [1, 4] -> "Mon, Thu"
export function formatDays(days: number[]): string {
  if (days.length === 7) return "Every day";
  const first = days[0]!;
  const last = days.at(-1)!;
  const isRun = days.length > 2 && last - first === days.length - 1;
  return isRun
    ? `${DAY_NAMES[first]}–${DAY_NAMES[last]}`
    : days.map((day) => DAY_NAMES[day]).join(", ");
}

// "Mon–Fri 7 AM–10 AM, 4 PM–7 PM"
export function formatPeriods(periods: Period[]): string {
  // The API splits overnight rules at midnight. Join them again: "10 PM–5 AM"
  const evening = periods.find((p) => p.endMinute === END_OF_DAY && p.startMinute > 0);
  const morning = periods.find((p) => p.startMinute === 0 && p.endMinute < END_OF_DAY);
  const isOvernight = evening?.days.length === 7 && morning?.days.length === 7;
  const joined = isOvernight
    ? [
        ...periods.filter((p) => p !== evening && p !== morning),
        { ...evening, endMinute: morning.endMinute },
      ]
    : periods;

  const byDays = new Map<string, string[]>();
  for (const { days, startMinute, endMinute } of joined) {
    const allDay = startMinute === 0 && endMinute === END_OF_DAY;
    const times = allDay ? "all day" : `${formatMinute(startMinute)}–${formatMinute(endMinute)}`;
    byDays.set(formatDays(days), [...(byDays.get(formatDays(days)) ?? []), times]);
  }
  const groups = [...byDays].map(([days, times]) => `${days} ${times.join(", ")}`);
  return groups.join("; ").replace("Every day all day", "At all times");
}

const CATEGORY_LABELS = {
  STREET_CLEANING: "No parking: street cleaning",
  NO_PARKING: "No parking",
  NO_STANDING: "No standing",
  NO_STOPPING: "No stopping",
  METERED: "Metered parking",
  TIME_LIMIT: "Time-limited parking",
  LOADING_ONLY: "Loading only",
  RESERVED: "Reserved vehicles only",
};

export function formatRuleTitle(rule: Rule): string {
  if (!rule.category) return "Check this sign yourself";
  const label = CATEGORY_LABELS[rule.category];
  const extras = [
    rule.commercialOnly && rule.category !== "LOADING_ONLY" && "commercial vehicles only",
    rule.limitMinutes && `${rule.limitMinutes / 60} hour limit`,
  ].filter(Boolean);
  return [label, ...extras].join(", ");
}

// "Thu 9 AM", or just "9 AM" when that's still to come today. "next Mon 9 AM" if
// it's Monday and already later. Without `now`, only the time.
export function formatWeekTime({ day, minute }: WeekTime, now?: WeekTime): string {
  if (!now) return formatMinute(minute);
  // "Tue midnight" could be read as the end of Tuesday
  if (minute === 0 && day === (now.day + 1) % 7) return "midnight";
  if (day !== now.day) return `${DAY_NAMES[day]} ${formatMinute(minute)}`;
  return `${minute > now.minute ? "" : `next ${DAY_NAMES[day]} `}${formatMinute(minute)}`;
}

// "Until 10:30 AM", "Starts Thu 9 AM"
export function formatChange(rule: Rule, now: WeekTime): string | null {
  if (!rule.changesAt || rule.active === null) return null;
  return `${rule.active ? "Until" : "Starts"} ${formatWeekTime(rule.changesAt, now)}`;
}

// "WEST   74 STREET" -> "West 74 Street"
export function formatStreet(name: string): string {
  return name
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(^|[\s/-])([a-z])/g, (_match, before: string, letter: string) => before + letter.toUpperCase());
}

// "pay by cell zone" from "payByCellZone"
export function formatFieldName(key: string): string {
  const words = key.replace(/([a-z])([A-Z0-9])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function formatFieldValue(value: unknown): string | null {
  if (Array.isArray(value)) return value.length ? value.join(", ") : null;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (value === null || value === undefined || value === "" || value === 0) return null;
  return String(value).trim();
}

const MILES_PER_DEGREE = 69; // Of latitude

// "0.3 mi", "12 mi": how far from the middle of the map
export function formatMiles(from: Point, to: Point): string {
  const scale = Math.cos((from.latitude * Math.PI) / 180);
  const miles =
    MILES_PER_DEGREE *
    Math.hypot(to.latitude - from.latitude, (to.longitude - from.longitude) * scale);
  return `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} mi`;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "June", "July", "Aug", "Sept", "Oct", "Nov", "Dec"];

// "May 15 – Sept 30 only, and all day on holidays"
export function formatSeason({ season, holidays }: Pick<Rule, "season" | "holidays">): string | null {
  if (!season) return null;
  const { from, to } = season;
  const text = `${MONTH_NAMES[from.month - 1]} ${from.day} – ${MONTH_NAMES[to.month - 1]} ${to.day} only`;
  return holidays ? `${text}, and all day on holidays` : text;
}
