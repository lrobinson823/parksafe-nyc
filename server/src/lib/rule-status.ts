import type { Period } from "./parse-sign";

const DAY = 24 * 60;
const WEEK = 7 * DAY;

// A moment in the NYC week, as a clock on the wall shows it.
export interface WeekTime {
  day: number; // 0 = Sunday ... 6 = Saturday
  minute: number; // Minutes after midnight
}

// How long someone wants to park. 0 minutes = just that moment
export interface Stay {
  start: WeekTime;
  minutes: number;
}

export interface RuleStatus {
  active: boolean; // At the start of the stay
  changesAt: WeekTime | null; // When `active` next flips. null = never
  applies: boolean; // At any time during the stay
  longestMinutes: number; // The longest it applies without a break during the stay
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

export function getRuleStatus(periods: Period[], { start, minutes }: Stay): RuleStatus {
  // Lay every period out on one line of minutes since Sunday midnight
  const spans = periods.flatMap(({ days, startMinute, endMinute }) =>
    days.map((day) => ({ start: day * DAY + startMinute, end: day * DAY + endMinute })),
  );
  const isActiveAt = (time: number) =>
    spans.some(({ start, end }) => start <= time % WEEK && time % WEEK < end);

  const from = start.day * DAY + start.minute;
  const active = isActiveAt(from);

  // The status can only change where a period starts or ends. Checking the
  // status there skips edges where another period continues (overnight rules).
  const edges = spans
    .flatMap((span) => [span.start, span.end])
    .map((edge) => from + ((edge - from + WEEK) % WEEK || WEEK))
    .sort((a, b) => a - b);
  const change = edges.find((time) => isActiveAt(time) !== active);

  const until = from + minutes;
  let applies = active;
  let longestMinutes = 0;
  let activeSince = active ? from : null;
  for (const time of [...edges.filter((edge) => edge < until), until]) {
    if (activeSince !== null) longestMinutes = Math.max(longestMinutes, time - activeSince);
    if (time === until) break;
    if (!isActiveAt(time)) activeSince = null;
    else activeSince ??= time;
    applies ||= activeSince !== null;
  }

  const time = change === undefined ? null : change % WEEK;
  return {
    active,
    changesAt: time === null ? null : { day: Math.floor(time / DAY), minute: time % DAY },
    applies,
    longestMinutes,
  };
}

// A date on which that moment of the week comes next
export function toNextDate({ day, minute }: WeekTime, now: Date): Date {
  const today = toNycWeekTime(now);
  const isOver = day === today.day && minute < today.minute;
  const daysAhead = ((day - today.day + 7) % 7) + (isOver ? 7 : 0);
  const date = new Date(`${toNycDate(now)}T17:00:00Z`); // Around noon in NYC
  date.setUTCDate(date.getUTCDate() + daysAhead);
  return date;
}
