// Finds curbs around a destination where a stay fits, and what other arrival
// times would give. It knows the rules, not which spaces are taken.

import type { LatLng } from "./coordinates";
import type { CurbStatus, RuleInfo } from "./rule-info";
import { combineStatuses, isParkable } from "./rule-info";
import type { Stay, WeekTime } from "./rule-status";

const DAY = 24 * 60;
const WEEK = 7 * DAY;
const MIN_FEET = 20; // Shorter than this, a car doesn't fit
const HYDRANT_FEET = 30; // 15 feet on both sides
const MAX_SPOTS = 20;
// Other arrival times to compare, around the planned one
const STEP_MINUTES = 30;
const STEPS_BEFORE = 4;
const STEPS_AFTER = 8;

export interface NearbyCurb {
  street: string;
  side: string;
  from: string;
  to: string;
  ruleIds: number[];
  lengthFeet: number;
  hydrants: number;
  walkFeet: number; // From the curb to the destination, in a straight line
  point: LatLng; // Its middle
}

export interface Spot {
  street: string;
  side: string;
  from: string;
  to: string;
  status: "inactive" | "paid";
  walkFeet: number;
  limitMinutes: number | null;
  moveBy: WeekTime | null; // When the next restriction starts. null = never
  point: LatLng;
}

// How much of the nearby curb the rules leave open to a stay, from 0 to 1
export interface Arrival {
  start: WeekTime;
  free: number; // No posted restriction
  paid: number; // Meter or time limit
}

// Street cleaning ends, so whole blocks open up at once
export interface Sweep {
  ends: WeekTime;
  blockSides: number; // Where the stay fits after it
}

export type GetRules = (stay: Stay) => Map<number, RuleInfo>;

export function shift({ day, minute }: WeekTime, minutes: number): WeekTime {
  const total = (day * DAY + minute + minutes + WEEK) % WEEK;
  return { day: Math.floor(total / DAY), minute: total % DAY };
}

function minutesBetween(from: WeekTime, to: WeekTime): number {
  return ((to.day - from.day) * DAY + to.minute - from.minute + WEEK) % WEEK || WEEK;
}

// The curb without the space around hydrants. 0 = too short to park
export function getUsableFeet({ lengthFeet, hydrants }: NearbyCurb): number {
  const feet = lengthFeet - hydrants * HYDRANT_FEET;
  return feet < MIN_FEET ? 0 : feet;
}

// The first moment after arriving that a restriction starts
function getMoveBy(rules: RuleInfo[], start: WeekTime): WeekTime | null {
  const [first] = rules
    .filter((rule) => !isParkable(rule) && rule.changesAt)
    .map((rule) => rule.changesAt!)
    .sort((a, b) => minutesBetween(start, a) - minutesBetween(start, b));
  return first ?? null;
}

// One row per side of a block, nearest first
function listSpots(curbs: NearbyCurb[], stay: Stay, getRules: GetRules): Spot[] {
  const rulesById = getRules(stay);
  const spots = new Map<string, Spot>();
  for (const curb of [...curbs].sort((a, b) => a.walkFeet - b.walkFeet)) {
    const rules = curb.ruleIds.map((id) => rulesById.get(id)!);
    const status: CurbStatus = combineStatuses(rules);
    if (getUsableFeet(curb) === 0 || (status !== "inactive" && status !== "paid")) continue;

    const limits = rules.flatMap((rule) => (rule.applies && rule.limitMinutes) || []);
    const limitMinutes = limits.length ? Math.min(...limits) : null;
    const moveBy = getMoveBy(rules, stay.start);
    // Stretches with different deadlines stay apart, so no row promises too much
    const key = [curb.street, curb.side, curb.from, curb.to, status, limitMinutes, JSON.stringify(moveBy)];
    if (spots.has(key.join("|"))) continue;
    const { street, side, from, to, walkFeet, point } = curb;
    spots.set(key.join("|"), {
      street, side, from, to, status, walkFeet, limitMinutes, moveBy, point,
    });
  }
  return [...spots.values()];
}

export function findSpots(curbs: NearbyCurb[], stay: Stay, getRules: GetRules): Spot[] {
  return listSpots(curbs, stay, getRules).slice(0, MAX_SPOTS);
}

function compareTimes(
  curbs: NearbyCurb[],
  starts: WeekTime[],
  stay: Stay,
  getRules: GetRules,
): Arrival[] {
  // Many curbs share the same rules, so each set is only checked once
  const groups = new Map<string, { ruleIds: number[]; feet: number }>();
  for (const curb of curbs) {
    const key = curb.ruleIds.join();
    const group = groups.get(key) ?? { ruleIds: curb.ruleIds, feet: 0 };
    group.feet += getUsableFeet(curb);
    groups.set(key, group);
  }
  const allFeet = [...groups.values()].reduce((sum, { feet }) => sum + feet, 0) || 1;
  const toShare = (feet: number) => Math.round((feet / allFeet) * 1_000) / 1_000;

  return starts.map((start) => {
    const rulesById = getRules({ ...stay, start });
    const feet = { inactive: 0, paid: 0, restricted: 0, unknown: 0 };
    for (const group of groups.values()) {
      feet[combineStatuses(group.ruleIds.map((id) => rulesById.get(id)!))] += group.feet;
    }
    return { start, free: toShare(feet.inactive), paid: toShare(feet.paid) };
  });
}

// The same stay, a bit earlier or later
export function compareArrivals(curbs: NearbyCurb[], stay: Stay, getRules: GetRules): Arrival[] {
  const starts = Array.from({ length: STEPS_BEFORE + 1 + STEPS_AFTER }, (_, i) =>
    shift(stay.start, (i - STEPS_BEFORE) * STEP_MINUTES),
  );
  return compareTimes(curbs, starts, stay, getRules);
}

function endsCleaningAt({ category, periods }: RuleInfo, time: WeekTime): boolean {
  return (
    category === "STREET_CLEANING" &&
    periods.some(({ days, endMinute }) =>
      days.some((day) => {
        const end = shift({ day, minute: 0 }, endMinute);
        return end.day === time.day && end.minute === time.minute;
      }),
    )
  );
}

// The curbs that street cleaning has just emptied at that time
export function keepJustCleaned(curbs: NearbyCurb[], time: WeekTime, getRules: GetRules): NearbyCurb[] {
  const rulesById = getRules({ start: time, minutes: 0 });
  return curbs.filter(({ ruleIds }) => ruleIds.some((id) => endsCleaningAt(rulesById.get(id)!, time)));
}

// Every moment of the week that street cleaning ends nearby and the stay fits after it
export function findSweeps(curbs: NearbyCurb[], minutes: number, getRules: GetRules): Sweep[] {
  const ends = new Map<string, WeekTime>();
  for (const { category, periods } of getRules({ start: { day: 0, minute: 0 }, minutes: 0 }).values()) {
    if (category !== "STREET_CLEANING") continue;
    for (const { days, endMinute } of periods) {
      for (const day of days) {
        const end = shift({ day, minute: 0 }, endMinute);
        ends.set(`${end.day}-${end.minute}`, end);
      }
    }
  }
  return [...ends.values()].flatMap((time) => {
    const spots = listSpots(keepJustCleaned(curbs, time, getRules), { start: time, minutes }, getRules);
    const sides = new Set(spots.map(({ street, side, from, to }) => [street, side, from, to].join("|")));
    return sides.size ? [{ ends: time, blockSides: sides.size }] : [];
  });
}
