import type { Arrival, Spot, Sweep, WeekTime } from "./api";
import { formatWeekTime } from "./format";
import type { SweepDay } from "./plan";

// About 200 feet a minute in a straight line: normal walking speed, minus the
// detours around blocks
const FEET_PER_MINUTE = 200;
export const WALK_OPTIONS = [3, 5, 10, 15]; // Minutes
// A different time is only worth suggesting if it clearly leaves more curb open
const MIN_EXTRA = 0.08; // Of all nearby curb
const MORNING = 6 * 60; // Few people want to wait for a space at 3 AM
export const EARLY_OPTIONS = [15, 30, 45, 60]; // Minutes

export const walkToFeet = (minutes: number) => minutes * FEET_PER_MINUTE;
export const feetToWalk = (feet: number) => Math.max(1, Math.ceil(feet / FEET_PER_MINUTE));

export const getShare = ({ free, paid }: Arrival) => free + paid;

// "45%", "under 1%"
export function formatShare(share: number): string {
  return share > 0 && share < 0.01 ? "under 1%" : `${Math.round(share * 100)}%`;
}

// Street sweeping still to come, soonest first
export function getSweepsAhead(sweeps: Sweep[], day: SweepDay, now: WeekTime): Sweep[] {
  const daysAway = ({ ends }: Sweep) => (ends.day - now.day + 7) % 7;
  return sweeps
    .filter(({ ends }) => day === "week" || ends.day === day)
    .filter(({ ends }) => ends.day !== now.day || ends.minute > now.minute)
    .sort((a, b) => daysAway(a) - daysAway(b) || a.ends.minute - b.ends.minute);
}

// The one that opens the most blocks, by day if possible. Takes them soonest first
export function getBestSweep(sweeps: Sweep[]): Sweep | null {
  const running = sweeps.filter(({ suspendedFor }) => !suspendedFor);
  const daytime = running.filter(({ ends }) => ends.minute >= MORNING);
  const [best] = (daytime.length ? daytime : running).sort((a, b) => b.blockSides - a.blockSides);
  return best ?? null;
}

// The closest arrival time with nearly the most curb open, if it's clearly better
export function getBetterArrival(arrivals: Arrival[], start: WeekTime): Arrival | null {
  const isStart = (arrival: Arrival) =>
    arrival.start.day === start.day && arrival.start.minute === start.minute;
  const current = arrivals.findIndex(isStart);
  if (current < 0) return null;
  const share = getShare(arrivals[current]!);
  const most = Math.max(...arrivals.map(getShare));
  if (most - share < MIN_EXTRA) return null;
  const [best] = arrivals
    .map((arrival, index) => ({ arrival, steps: Math.abs(index - current) }))
    .filter(({ arrival }) => getShare(arrival) - share >= (most - share) * 0.8)
    .sort((a, b) => a.steps - b.steps);
  return best!.arrival;
}

// "No posted restriction until Thu 9 AM", "Meter or time limit, 2h at most"
export function describeSpot({ status, limitMinutes, moveBy }: Spot, start: WeekTime): string {
  const until = moveBy ? ` until ${formatWeekTime(moveBy, start)}` : "";
  if (status === "inactive") return `No posted restriction${until}`;
  return limitMinutes ? `Meter or time limit, ${limitMinutes / 60}h at most` : `Meter${until}`;
}
