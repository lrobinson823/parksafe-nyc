// Works out which stretch of curb each sign covers.
//
// Signs stand on poles along one side of a block, and arrows say which way a
// rule extends. So the curb between two neighboring poles is described twice:
// by the signs on the first pole pointing forward, and by the signs on the
// second pole pointing back. If both give the same rules, we can trust them.
// If not, the stretch gets the rules of both, and is marked as unconfirmed.

import type { LatLng } from "./coordinates";

export type Compass = "North" | "South" | "East" | "West";

export interface CurbSign {
  ruleId: number; // Signs with the same id post the same rule
  distanceFeet: number; // Along the block, from the first cross street
  position: LatLng | null;
  arrow: "both" | Compass | "unclear";
}

export interface CurbStretch {
  startFeet: number;
  endFeet: number;
  start: LatLng;
  end: LatLng;
  ruleIds: number[];
  confirmed: boolean; // The poles at both ends agree
}

export type CurbResult =
  | { ok: true; stretches: CurbStretch[] }
  | { ok: false; reason: "too few positions" | "positions don't match distances" };

const FEET_PER_DEGREE = 364_567; // Of latitude
const MIN_SPAN_FEET = 25; // Closer poles are too inexact to give a direction
const MAX_STRETCH_ERROR = 0.25; // Positions vs listed distances
const MAX_POSITION_ERROR_FEET = 40; // A pole further off than this is misplaced
const CORNER_FEET = 20; // Roughly where the curb starts after the cross street
const UNKNOWN_END_FEET = 60; // Curb after the last pole, when we don't know the block's length
const MAX_END_FEET = 600; // More than this means the length is probably wrong

interface Pole {
  distanceFeet: number;
  position: LatLng | null;
  signs: CurbSign[];
}
type LocatedPole = Pole & { position: LatLng };

// Which way distances grow along a block, as a step of one foot
export interface Direction {
  north: number;
  east: number;
}

// The arrow in a sign's text, plus the direction NYC lists for one-way arrows.
export function readArrow(description: string, direction: string | null): CurbSign["arrow"] {
  const text = description.toUpperCase();
  if (/<\s*-+\s*>/.test(text)) return "both";
  const isOneWay = /-+>|SINGLE ARROW|\(ARROW\)/.test(text);
  return isOneWay && direction ? (direction as Compass) : "unclear";
}

function average(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function median(values: number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
}

function isLocated(pole: Pole): pole is LocatedPole {
  return pole.position !== null;
}

// How many feet `to` is north and east of `from`
function offsetFeet(from: LatLng, to: LatLng): Direction {
  const eastScale = Math.cos((from.latitude * Math.PI) / 180) * FEET_PER_DEGREE;
  return {
    north: (to.latitude - from.latitude) * FEET_PER_DEGREE,
    east: (to.longitude - from.longitude) * eastScale,
  };
}

function move({ latitude, longitude }: LatLng, direction: Direction, feet: number): LatLng {
  const eastScale = Math.cos((latitude * Math.PI) / 180) * FEET_PER_DEGREE;
  return {
    latitude: latitude + (direction.north * feet) / FEET_PER_DEGREE,
    longitude: longitude + (direction.east * feet) / eastScale,
  };
}

function hasRightLength({ north, east }: Direction): boolean {
  return Math.abs(Math.hypot(north, east) - 1) <= MAX_STRETCH_ERROR;
}

function toPoles(signs: CurbSign[]): Pole[] {
  const byDistance = new Map<number, Pole>();
  for (const sign of signs) {
    const pole = byDistance.get(sign.distanceFeet);
    if (!pole) {
      byDistance.set(sign.distanceFeet, {
        distanceFeet: sign.distanceFeet,
        position: sign.position,
        signs: [sign],
      });
    } else {
      pole.position ??= sign.position;
      pole.signs.push(sign);
    }
  }
  return [...byDistance.values()].sort((a, b) => a.distanceFeet - b.distanceFeet);
}

// The direction that best fits all poles
function fitDirection(poles: LocatedPole[]): Direction {
  const origin = poles[0]!.position;
  const points = poles.map(({ distanceFeet, position }) => ({
    feet: distanceFeet,
    ...offsetFeet(origin, position),
  }));
  const mean = {
    feet: average(points.map(({ feet }) => feet)),
    north: average(points.map(({ north }) => north)),
    east: average(points.map(({ east }) => east)),
  };
  let spread = 0;
  let north = 0;
  let east = 0;
  for (const point of points) {
    const feet = point.feet - mean.feet;
    spread += feet * feet;
    north += feet * (point.north - mean.north);
    east += feet * (point.east - mean.east);
  }
  return { north: north / spread, east: east / spread };
}

// Used when a misplaced pole spoils the fit: compares every pair of poles and
// takes the middle answer, then drops the poles that are far from where that
// puts them.
function dropMisplaced(poles: LocatedPole[]): LocatedPole[] {
  const pairs = poles.flatMap((from, i) =>
    poles.slice(i + 1).flatMap((to) => {
      const feet = to.distanceFeet - from.distanceFeet;
      const offset = offsetFeet(from.position, to.position);
      return feet < MIN_SPAN_FEET ? [] : [{ north: offset.north / feet, east: offset.east / feet }];
    }),
  );
  if (pairs.length === 0) return [];
  const direction = {
    north: median(pairs.map(({ north }) => north)),
    east: median(pairs.map(({ east }) => east)),
  };
  const starts = poles.map(({ position, distanceFeet }) => move(position, direction, -distanceFeet));
  const start = {
    latitude: median(starts.map(({ latitude }) => latitude)),
    longitude: median(starts.map(({ longitude }) => longitude)),
  };
  return poles.filter((_pole, i) => {
    const { north, east } = offsetFeet(start, starts[i]!);
    return Math.hypot(north, east) <= MAX_POSITION_ERROR_FEET;
  });
}

interface Layout {
  located: LocatedPole[]; // Only the poles whose position we trust
  direction: Direction;
}

function getLayout(poles: Pole[]): Layout | null {
  const located = poles.filter(isLocated);
  const isLongEnough = (some: LocatedPole[]) =>
    some.length > 1 && some.at(-1)!.distanceFeet - some[0]!.distanceFeet >= MIN_SPAN_FEET;
  if (!isLongEnough(located)) return null;

  const direction = fitDirection(located);
  if (hasRightLength(direction)) return { located, direction };

  // With two poles there's no telling which one is wrong
  const kept = dropMisplaced(located);
  if (kept.length < 3 || kept.length <= located.length / 2 || !isLongEnough(kept)) return null;
  const newDirection = fitDirection(kept);
  return hasRightLength(newDirection) ? { located: kept, direction: newDirection } : null;
}

// The direction of one side of a block, to help place the opposite side.
export function getDirection(signs: CurbSign[]): Direction | null {
  return getLayout(toPoles(signs))?.direction ?? null;
}

// Does this arrow point toward larger distances (1), smaller (-1) or neither?
function getHeading(arrow: Compass, { north, east }: Direction): 1 | -1 | null {
  const along = { North: north, South: -north, East: east, West: -east }[arrow];
  // An arrow pointing across the street is a data error
  if (Math.abs(along) < 0.15) return null;
  return along > 0 ? 1 : -1;
}

function sameRules(a: Set<number>, b: Set<number>): boolean {
  return a.size === b.size && [...a].every((rule) => b.has(rule));
}

interface BlockHints {
  oppositeDirection?: Direction | null; // From the other side of the street
  blockFeet?: number | null; // From the first cross street to the second
}

// Takes all signs of one side of one block.
export function buildStretches(
  signs: CurbSign[],
  { oppositeDirection, blockFeet }: BlockHints = {},
): CurbResult {
  const poles = toPoles(signs);
  let layout = getLayout(poles);
  if (!layout && oppositeDirection) {
    // One pole is enough to place the block once we know its direction. With
    // several that don't line up, we can't tell which one to believe.
    const located = poles.filter(isLocated);
    const span = (located.at(-1)?.distanceFeet ?? 0) - (located[0]?.distanceFeet ?? 0);
    if (located.length > 0 && span < MIN_SPAN_FEET) {
      layout = { located: [located[0]!], direction: oppositeDirection };
    }
  }
  if (!layout) {
    const hasSpan = poles.filter(isLocated).length > 1;
    return { ok: false, reason: hasSpan ? "positions don't match distances" : "too few positions" };
  }
  const { located, direction } = layout;
  const first = located[0]!;
  const last = located.at(-1)!;

  // Between located poles, follow the poles, so curved streets stay curved.
  // Beyond them, go straight on.
  function positionAt(feet: number): LatLng {
    const after = located.findIndex((pole) => pole.distanceFeet >= feet);
    if (after > 0) {
      const from = located[after - 1]!;
      const to = located[after]!;
      const share = (feet - from.distanceFeet) / (to.distanceFeet - from.distanceFeet);
      return {
        latitude: from.position.latitude + share * (to.position.latitude - from.position.latitude),
        longitude:
          from.position.longitude + share * (to.position.longitude - from.position.longitude),
      };
    }
    const nearest = after === 0 ? first : last;
    return move(nearest.position, direction, feet - nearest.distanceFeet);
  }

  // What each pole says about the curb after it and before it
  const sides = poles.map((pole) => {
    const after = new Set<number>();
    const before = new Set<number>();
    let unclear = false;
    for (const { ruleId, arrow } of pole.signs) {
      const isOneWay = arrow !== "both" && arrow !== "unclear";
      const heading = isOneWay ? getHeading(arrow, direction) : null;
      if (heading !== -1) after.add(ruleId);
      if (heading !== 1) before.add(ruleId);
      if (arrow !== "both" && heading === null) unclear = true;
    }
    return { after, before, unclear };
  });

  // The curb before the first pole, between each pair, and after the last
  const stretches: CurbStretch[] = [];
  function add(startFeet: number, endFeet: number, rules: Set<number>, confirmed: boolean) {
    if (endFeet <= startFeet) return;
    stretches.push({
      startFeet,
      endFeet,
      start: positionAt(startFeet),
      end: positionAt(endFeet),
      ruleIds: [...rules],
      confirmed,
    });
  }

  // Toward a corner there's only one pole, so nothing can confirm it. An empty
  // set there means no sign points that way, which tells us nothing.
  add(CORNER_FEET, poles[0]!.distanceFeet, sides[0]!.before, false);
  for (let i = 1; i < poles.length; i++) {
    const { after, unclear: startUnclear } = sides[i - 1]!;
    const { before, unclear: endUnclear } = sides[i]!;
    const agrees = after.size > 0 && sameRules(after, before) && !startUnclear && !endUnclear;
    add(
      poles[i - 1]!.distanceFeet,
      poles[i]!.distanceFeet,
      new Set([...after, ...before]),
      agrees,
    );
  }
  const end = poles.at(-1)!.distanceFeet;
  const curbEnd = blockFeet ? blockFeet - CORNER_FEET : end + UNKNOWN_END_FEET;
  add(end, Math.min(curbEnd, end + MAX_END_FEET), sides.at(-1)!.after, false);

  // A rule can skip a pole that only holds other signs. If it points forward
  // before the gap and back after it, it covers the gap too.
  const inner = stretches.filter(({ startFeet, endFeet }) => startFeet >= poles[0]!.distanceFeet && endFeet <= end);
  for (const ruleId of new Set(signs.map((sign) => sign.ruleId))) {
    let openSince: number | null = null;
    for (let i = 0; i < poles.length; i++) {
      const { after, before } = sides[i]!;
      const mentions = after.has(ruleId) || before.has(ruleId);
      if (!mentions) continue;
      if (before.has(ruleId) && openSince !== null) {
        for (let gap = openSince; gap < i; gap++) {
          const stretch = inner[gap]!;
          if (!stretch.ruleIds.includes(ruleId)) {
            stretch.ruleIds.push(ruleId);
            stretch.confirmed = false;
          }
        }
      }
      openSince = after.has(ruleId) ? i : null;
    }
  }
  return { ok: true, stretches };
}
