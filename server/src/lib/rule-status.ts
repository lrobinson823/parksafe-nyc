import type { Period } from "./parse-sign";

const DAY = 24 * 60;
const WEEK = 7 * DAY;

// A moment in the NYC week, as a clock on the wall shows it.
export interface WeekTime {
  day: number; // 0 = Sunday ... 6 = Saturday
  minute: number; // Minutes after midnight
}

export interface RuleStatus {
  active: boolean;
  changesAt: WeekTime | null; // When `active` next flips. null = never
}

const nycClock = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  hour: "numeric",
  minute: "numeric",
  hourCycle: "h23",
});
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function toNycWeekTime(date: Date): WeekTime {
  const parts = Object.fromEntries(
    nycClock.formatToParts(date).map(({ type, value }) => [type, value]),
  );
  return {
    day: WEEKDAYS.indexOf(parts.weekday!),
    minute: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

// "2026-12-19" in NYC, which can differ from the date in UTC
export function toNycDate(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(date);
}

export function getRuleStatus(periods: Period[], now: WeekTime): RuleStatus {
  // Lay every period out on one line of minutes since Sunday midnight
  const spans = periods.flatMap(({ days, startMinute, endMinute }) =>
    days.map((day) => ({ start: day * DAY + startMinute, end: day * DAY + endMinute })),
  );
  const isActiveAt = (time: number) =>
    spans.some(({ start, end }) => start <= time % WEEK && time % WEEK < end);

  const nowInWeek = now.day * DAY + now.minute;
  const active = isActiveAt(nowInWeek);

  // The status can only change where a period starts or ends. Checking the
  // status there skips edges where another period continues (overnight rules).
  const change = spans
    .flatMap(({ start, end }) => [start, end])
    .map((edge) => nowInWeek + ((edge - nowInWeek + WEEK) % WEEK || WEEK))
    .sort((a, b) => a - b)
    .find((time) => isActiveAt(time) !== active);
  if (change === undefined) return { active, changesAt: null };

  const time = change % WEEK;
  return { active, changesAt: { day: Math.floor(time / DAY), minute: time % DAY } };
}
