// Finds curbs worth knowing about across the whole city: ones where a car can stay
// for about a week, and blocks where street cleaning makes it easy to switch sides.
// Both only use curbs where cleaning is the only posted rule.

import { FEET_PER_DEGREE, longitudeScale } from "./geo";
import type { Period } from "./parse-sign";
import type { WeekTime } from "./rule-status";
import { normalizeStreet } from "./street-map";

const DAY = 24 * 60;
const WEEK = 7 * DAY;
const MIN_FEET = 20; // Shorter than this, a car doesn't fit
const MAX_ACROSS_FEET = 110; // From curb to curb. Wider than this isn't an easy swap
const MAX_SWEEPS = 2; // Per side and week. More often isn't an easy swap

export interface Sweep {
  day: number; // 0 = Sunday
  startMinute: number;
  endMinute: number;
}

export interface CleanedCurb {
  borough: string;
  street: string;
  fromStreet: string;
  toStreet: string;
  side: string;
  startFeet: number;
  endFeet: number;
  line: number[]; // longitude, latitude, longitude, latitude...
  sweeps: Sweep[];
}

// While one side is cleaned, the other is open. Then the first side is empty.
export interface Swap {
  side: string; // Where the car usually is
  other: string;
  sweep: Sweep; // Of `side`
  otherUntil: WeekTime; // When the other side is cleaned
  until: WeekTime; // When `side` is cleaned again
}

export interface Find {
  type: "Feature";
  geometry: { type: "MultiLineString"; coordinates: [number, number][][] };
  properties: {
    latitude: number; // A point on the curb
    longitude: number;
    when: string; // "1d4m" = cleaned on Monday from 11 AM and on Thursday from 9 AM (see TIMES)
    sides: { side: string; sweeps: Sweep[] }[];
    swaps: Swap[];
  };
}

// When cleaning starts, as a letter: most of NYC is cleaned from about 8, 9 or 11:30 AM
const TIMES: [beforeMinute: number, letter: string][] = [
  [6 * 60, "n"], // At night
  [9 * 60, "e"], // Early morning
  [11 * 60, "m"], // Morning
  [DAY, "d"], // Late morning: the latest start in NYC is noon
];
const toWhen = ({ day, startMinute }: Sweep) =>
  `${day}${TIMES.find(([before]) => startMinute < before)![1]}`;

const startOf = ({ day, startMinute }: Sweep) => day * DAY + startMinute;
const endOf = ({ day, endMinute }: Sweep) => day * DAY + endMinute;
const toKey = (sweeps: Sweep[]) => sweeps.map((sweep) => `${startOf(sweep)}-${endOf(sweep)}`).join();

// Every cleaning in a week, from Sunday on, without repeats
export function toSweeps(periods: Period[]): Sweep[] {
  const sweeps = periods.flatMap(({ days, startMinute, endMinute }) =>
    days.map((day) => ({ day, startMinute, endMinute })),
  );
  const unique = new Map(sweeps.map((sweep) => [toKey([sweep]), sweep]));
  return [...unique.values()].sort((a, b) => startOf(a) - startOf(b) || endOf(a) - endOf(b));
}

function groupBy<Item>(items: Item[], toGroup: (item: Item) => string): Item[][] {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const key = toGroup(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups.values()];
}

const getFeet = (curbs: CleanedCurb[]) =>
  curbs.reduce((sum, { startFeet, endFeet }) => sum + endFeet - startFeet, 0);

// Connects stretches that follow each other into one line
function toLines(curbs: CleanedCurb[]): [number, number][][] {
  const lines: [number, number][][] = [];
  let lastFeet = -Infinity;
  for (const { startFeet, endFeet, line } of [...curbs].sort((a, b) => a.startFeet - b.startFeet)) {
    const points: [number, number][] = [];
    for (let i = 0; i < line.length; i += 2) {
      points.push([Number(line[i]!.toFixed(6)), Number(line[i + 1]!.toFixed(6))]);
    }
    if (startFeet - lastFeet < 1) lines.at(-1)!.push(...points.slice(1));
    else lines.push(points);
    lastFeet = endFeet;
  }
  return lines;
}

// Takes curbs in groups that each run along one side of one block
function toFind(sides: CleanedCurb[][][], swaps: Swap[]): Find {
  const lines = sides.flat().flatMap(toLines);
  const longest = lines.reduce((a, b) => (b.length > a.length ? b : a));
  const middle = Math.floor((longest.length - 1) / 2);
  const [a, b] = [longest[middle]!, longest[middle + 1] ?? longest[middle]!];
  const firsts = sides.map((blocks) => blocks[0]![0]!);
  const when = new Set(firsts.flatMap(({ sweeps }) => sweeps.map(toWhen)));
  return {
    type: "Feature",
    geometry: { type: "MultiLineString", coordinates: lines },
    properties: {
      latitude: (a[1] + b[1]) / 2,
      longitude: (a[0] + b[0]) / 2,
      when: [...when].sort().join(""),
      sides: firsts.map(({ side, sweeps }) => ({ side, sweeps })),
      swaps,
    },
  };
}

// One schedule on one side of a block
const toSide = ({ borough, street, fromStreet, toStreet, side, sweeps }: CleanedCurb) =>
  [borough, street, fromStreet, toStreet, side, toKey(sweeps)].join("|");

// Cleaned once a week: park right after it, and nothing applies until the next one
export function findWeekLong(curbs: CleanedCurb[]): Find[] {
  const weekly = curbs.filter(({ sweeps }) => sweeps.length === 1);
  return groupBy(weekly, toSide)
    .filter((group) => getFeet(group) >= MIN_FEET)
    .map((group) => toFind([[group]], []));
}

const toWeekTime = (minutes: number): WeekTime => ({
  day: Math.floor((minutes % WEEK) / DAY),
  minute: (minutes % WEEK) % DAY,
});

// One side is cleaned, and the other side later that day or the next day
export function getSwaps(
  a: { side: string; sweeps: Sweep[] },
  b: { side: string; sweeps: Sweep[] },
): Swap[] {
  const overlaps = a.sweeps.some((x) =>
    b.sweeps.some((y) => startOf(x) < endOf(y) && startOf(y) < endOf(x)),
  );
  if (overlaps) return [];
  const getWait = (from: number, sweep: Sweep) => (startOf(sweep) - from + WEEK) % WEEK;
  return [
    [a, b],
    [b, a],
  ].flatMap(([home, other]) =>
    home!.sweeps.flatMap((sweep) => {
      const end = endOf(sweep);
      const otherWait = Math.min(...other!.sweeps.map((next) => getWait(end, next)));
      // The same sweep comes back a week later, less the time it takes
      const homeWait = Math.min(...home!.sweeps.map((next) => getWait(end, next) || WEEK));
      const otherDay = Math.floor((end + otherWait) / DAY);
      if (otherWait >= homeWait || otherDay - sweep.day > 1) return [];
      return [
        {
          side: home!.side,
          other: other!.side,
          sweep,
          otherUntil: toWeekTime(end + otherWait),
          until: toWeekTime(end + homeWait),
        },
      ];
    }),
  );
}

// Whether the middle of a curb is straight across the street from another one
function isAcross(curb: CleanedCurb, other: CleanedCurb): boolean {
  const { line } = curb;
  const middle = Math.floor((line.length / 2 - 1) / 2) * 2;
  const longitude = (line[middle]! + line[middle + 2]!) / 2;
  const latitude = (line[middle + 1]! + line[middle + 3]!) / 2;
  const width = FEET_PER_DEGREE * longitudeScale(latitude);
  const toFeet = (i: number) => [
    (other.line[i]! - longitude) * width,
    (other.line[i + 1]! - latitude) * FEET_PER_DEGREE,
  ];
  for (let i = 0; i + 3 < other.line.length; i += 2) {
    const [x, y] = toFeet(i) as [number, number];
    const [endX, endY] = toFeet(i + 2) as [number, number];
    const [dx, dy] = [endX - x, endY - y];
    const share = -(x * dx + y * dy) / (dx * dx + dy * dy || 1);
    if (share < 0 || share > 1) continue; // Further along the street
    if (Math.hypot(x + share * dx, y + share * dy) <= MAX_ACROSS_FEET) return true;
  }
  return false;
}

// Blocks where the two sides are cleaned back to back. Sides are matched by place, not by
// cross streets: NYC often lists those in another order on the other side, and where a
// street ends at a park, one side has two blocks and the other has one.
export function findSwaps(curbs: CleanedCurb[]): Find[] {
  const streets = groupBy(
    curbs.filter(({ sweeps }) => sweeps.length <= MAX_SWEEPS),
    ({ borough, street }) => `${borough}|${normalizeStreet(street)}`,
  );
  return streets.flatMap((street) => {
    const schedules = groupBy(street, ({ side, sweeps }) => `${side}|${toKey(sweeps)}`);
    return schedules.flatMap((as) =>
      schedules.flatMap((bs) => {
        // Each pair once
        if (!["NS", "EW"].includes(as[0]!.side + bs[0]!.side)) return [];
        const swaps = getSwaps(as[0]!, bs[0]!);
        return swaps.length ? findFacing(as, bs).map((sides) => toFind(sides, swaps)) : [];
      }),
    );
  });
}

// The parts of two sides that face each other, as blocks that belong together
function findFacing(as: CleanedCurb[], bs: CleanedCurb[]): CleanedCurb[][][][] {
  const groups: { a: Set<CleanedCurb>; b: Set<CleanedCurb>; blocks: Set<string> }[] = [];
  for (const a of as) {
    for (const b of bs) {
      if (!isAcross(a, b) && !isAcross(b, a)) continue;
      const blocks = [toSide(a), toSide(b)];
      const touching = groups.filter((group) => blocks.some((block) => group.blocks.has(block)));
      const group = touching[0] ?? { a: new Set(), b: new Set(), blocks: new Set() };
      if (!touching.length) groups.push(group);
      for (const extra of touching.slice(1)) {
        for (const key of ["a", "b"] as const) extra[key].forEach((curb) => group[key].add(curb));
        extra.blocks.forEach((block) => group.blocks.add(block));
        groups.splice(groups.indexOf(extra), 1);
      }
      group.a.add(a);
      group.b.add(b);
      blocks.forEach((block) => group.blocks.add(block));
    }
  }
  return groups
    .map(({ a, b }) => [[...a], [...b]])
    .filter((sides) => sides.every((side) => getFeet(side) >= MIN_FEET))
    .map((sides) => sides.map((side) => groupBy(side, toSide)));
}
