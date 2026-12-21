import type { WeekTime } from "./api";
import { formatWeekTime } from "./format";

// When someone wants to park. null elsewhere = right now
export interface Plan extends WeekTime {
  durationMinutes: number;
}

// Where to look for street sweeping: one day (0 = Sunday), or the whole week
export type SweepDay = number | "week";

const DAY = 24 * 60;
const WEEK = 7 * DAY;
export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const STAY_OPTIONS = [60, 120, 180, 240, 480, 720, 1440, 2880];

const nycClock = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  hour: "numeric",
  minute: "numeric",
  hourCycle: "h23",
});

// NYC's clock, wherever this device is
export function getNycNow(date = new Date()): WeekTime {
  const parts = Object.fromEntries(
    nycClock.formatToParts(date).map(({ type, value }) => [type, value]),
  );
  return {
    day: DAY_NAMES.indexOf(parts.weekday!),
    minute: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

export function addMinutes({ day, minute }: WeekTime, minutes: number): WeekTime {
  const total = (day * DAY + minute + minutes + WEEK) % WEEK;
  return { day: Math.floor(total / DAY), minute: total % DAY };
}

// Something to start from: the next full hour, for two hours
export function getDefaultPlan(now: WeekTime): Plan {
  return { ...addMinutes(now, 60 - (now.minute % 60)), durationMinutes: 120 };
}

// Today first
export function getDayOptions(today: number): { day: number; label: string }[] {
  return Array.from({ length: 7 }, (_, i) => {
    const day = (today + i) % 7;
    return { day, label: i === 0 ? "Today" : DAY_NAMES[day]! };
  });
}

// "2h", "1 day"
export function formatDuration(minutes: number): string {
  if (minutes < DAY) return `${minutes / 60}h`;
  return minutes === DAY ? "1 day" : `${minutes / DAY} days`;
}

// "Mon 9 AM, 2h"
export function formatPlan(plan: Plan): string {
  return `${DAY_NAMES[plan.day]} ${formatWeekTime(plan)}, ${formatDuration(plan.durationMinutes)}`;
}

export function formatSweepDay(day: SweepDay): string {
  return day === "week" ? "This week" : DAY_NAMES[day]!;
}

// "Mon 9 AM to 11 AM", "next Sat 8 PM to Sun 8 AM"
export function formatPlanRange(plan: Plan, now: WeekTime): string {
  const end = addMinutes(plan, plan.durationMinutes);
  const isNextWeek = plan.day === now.day && plan.minute < now.minute;
  const start = `${isNextWeek ? "next " : ""}${DAY_NAMES[plan.day]} ${formatWeekTime(plan)}`;
  const endDay = end.day === plan.day && plan.durationMinutes < DAY ? "" : `${DAY_NAMES[end.day]} `;
  return `${start} to ${endDay}${formatWeekTime(end)}`;
}
