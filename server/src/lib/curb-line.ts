// Finds the real curb beside a street. From the middle of the street we look
// sideways every few feet, and note where NYC's surveyed curb is. That follows
// bends, and shows where the curb ends at a corner.

import type { LatLng } from "./coordinates";
import { distanceFeet } from "./geo";
import { moveFeet, offsetFeet, type LineMap } from "./line-map";
import { getTurn, type BlockPath } from "./street-map";

const STEP_FEET = 8;
const MIN_CURB_FEET = 5; // From the middle of the street
const MAX_CURB_FEET = 100;
const SAME_CURB_FEET = 3; // Sideways difference between two looks at one curb
const MAX_BEND_FEET = 4; // More sideways than this per step is a corner or a bump
const MIN_SEEN_SHARE = 0.4; // See the curb from fewer places than this: don't trust it
const SAME_ROAD_FEET = 2;
const MAX_GAP_FEET = 26; // Wider gaps in the curb are side streets or big driveways
const MIN_PIECE_FEET = 4;
const MAX_OPTIONS = 10;
const CORNER_STEPS = 3; // How many steps a rounded corner can take up
const MAX_CORNER_BEND_FEET = 2.5;
const CORNER_FEET = 20; // Where the curb roughly starts, if we can't see it

export interface CurbPoint {
  feet: number;
  point: LatLng;
  startsNew?: boolean; // No curb between this point and the one before it
}

// A curb, as points at known distances along the block
export interface CurbLine {
  points: CurbPoint[];
  surveyed: boolean; // False = estimated from the street's width
}

function between(from: LatLng, to: LatLng, share: number): LatLng {
  return {
    latitude: from.latitude + share * (to.latitude - from.latitude),
    longitude: from.longitude + share * (to.longitude - from.longitude),
  };
}

// Points along a path, each with the direction that faces the curb
function walk(points: LatLng[], side: string) {
  const starts = [0];
  for (let i = 1; i < points.length; i++) {
    starts.push(starts[i - 1]! + distanceFeet(points[i - 1]!, points[i]!));
  }
  const length = starts.at(-1)!;
  const pointAt = (feet: number): LatLng => {
    const next = Math.max(1, starts.findIndex((start) => start >= feet));
    const from = starts[next - 1]!;
    return between(points[next - 1]!, points[next]!, (feet - from) / (starts[next]! - from || 1));
  };

  const turn = getTurn(points, side);
  const count = Math.max(1, Math.ceil(length / STEP_FEET));
  return Array.from({ length: count + 1 }, (_, i) => {
    const feet = (i / count) * length;
    const ahead = offsetFeet(
      pointAt(Math.max(0, feet - STEP_FEET)),
      pointAt(Math.min(length, feet + STEP_FEET)),
    );
    const size = Math.hypot(ahead.north, ahead.east) || 1;
    const facing = { north: (ahead.east / size) * turn, east: (-ahead.north / size) * turn };
    return { feet, point: pointAt(feet), facing };
  });
}

function closest(values: number[], target: number): number | undefined {
  let best: number | undefined;
  for (const value of values) {
    if (best === undefined || Math.abs(value - target) < Math.abs(best - target)) best = value;
  }
  return best;
}

function median(values: number[]): number {
  return values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
}

function hasCurbAt(look: number[], feet: number): boolean {
  return look.some((hit) => Math.abs(hit - feet) <= SAME_CURB_FEET);
}

// Follows one curb both ways from a step where we see it. Returns how far away
// it is at each step where it's visible.
function followCurb(looks: number[][], start: number, startFeet: number): Map<number, number> {
  const found = new Map<number, number>();
  for (const way of [1, -1]) {
    let last = { step: start, feet: startFeet };
    for (let i = start; i >= 0 && i < looks.length; i += way) {
      const feet = closest(looks[i]!, last.feet);
      const stepsSince = Math.min(3, Math.max(1, Math.abs(i - last.step)));
      if (feet === undefined || Math.abs(feet - last.feet) > MAX_BEND_FEET * stepsSince) continue;
      found.set(i, feet);
      last = { step: i, feet };
    }
  }
  return found;
}

// At its ends a curb bends into the side street. Removes that part.
function trimCorners(found: Map<number, number>): void {
  for (const way of [1, -1]) {
    const inward = [...found.keys()].sort((a, b) => (a - b) * way);
    for (let i = 0; i < CORNER_STEPS && i + CORNER_STEPS < inward.length; i++) {
      const bend = found.get(inward[i]!)! - found.get(inward[i + CORNER_STEPS]!)!;
      if (Math.abs(bend) > MAX_CORNER_BEND_FEET) found.delete(inward[i]!);
    }
  }
}

// The curb on one side (N, S, E, W) of a block
export function findCurbLine(
  block: BlockPath,
  side: string,
  { curbs, roads }: { curbs: LineMap; roads: LineMap },
): CurbLine {
  const steps = walk(block.points, side);
  const expected = block.widthFeet / 2;
  // Nothing past another road can be this road's curb
  const reaches = steps.map(({ point, facing }) =>
    Math.min(
      MAX_CURB_FEET,
      ...roads.look(point, facing, MAX_CURB_FEET).filter((feet) => feet > SAME_ROAD_FEET),
    ),
  );
  const looks = steps.map(({ point, facing }, i) =>
    curbs.look(point, facing, reaches[i]!).filter((feet) => feet >= MIN_CURB_FEET),
  );

  // Looking sideways can also hit a median or the next street. So follow every
  // curb we might be seeing. The right one is visible along most of the block,
  // at about half the street's width.
  const options = [...new Set(looks.flat().map(Math.round))]
    .map((feet) => ({ feet, seenAt: [...steps.keys()].filter((i) => hasCurbAt(looks[i]!, feet)) }))
    .sort((a, b) => b.seenAt.length - a.seenAt.length)
    .slice(0, MAX_OPTIONS);
  const traces = options.map(({ feet, seenAt }) =>
    followCurb(looks, closest(seenAt, steps.length / 2)!, feet),
  );
  const longest = Math.max(0, ...traces.map(({ size }) => size));
  const offBy = (trace: Map<number, number>) => Math.abs(median([...trace.values()]) - expected);
  const [found = new Map<number, number>()] = traces
    .filter(({ size }) => size > 0 && size >= longest * 0.7)
    .sort((a, b) => offBy(a) - offBy(b) || b.size - a.size);

  trimCorners(found);
  if (found.size >= Math.max(2, steps.length * MIN_SEEN_SHARE)) {
    const points = steps.flatMap(({ feet, point, facing }, i) =>
      found.has(i) ? [{ feet, point: moveFeet(point, facing, found.get(i)!) }] : [],
    );
    return { points: markBreaks(points, roads), surveyed: true };
  }
  const corner = Math.min(CORNER_FEET, block.lengthFeet / 4);
  const points = steps
    .filter(({ feet }, i) => feet >= corner && feet <= block.lengthFeet - corner && reaches[i]! > expected)
    .map(({ feet, point, facing }) => ({ feet, point: moveFeet(point, facing, expected) }));
  return { points: markBreaks(points, roads), surveyed: false };
}

// A curb stops at side streets, so the line must too
function markBreaks(points: CurbPoint[], roads: LineMap): CurbPoint[] {
  return points.map((point, i) => {
    const before = points[i - 1];
    if (!before) return point;
    const startsNew =
      point.feet - before.feet > MAX_GAP_FEET || roads.isCrossedBy(before.point, point.point);
    return startsNew ? { ...point, startsNew } : point;
  });
}

// The part of a curb between two distances, in one piece or several. Empty if
// it's all past the corners.
export function cutCurbLine({ points }: CurbLine, startFeet: number, endFeet: number): CurbPoint[][] {
  const pieces: CurbPoint[][] = [];
  for (const point of points) {
    if (point.startsNew || pieces.length === 0) pieces.push([]);
    pieces.at(-1)!.push(point);
  }
  return pieces
    .map((piece) => cutPiece(piece, startFeet, endFeet))
    .filter((piece) => piece.length > 1 && piece.at(-1)!.feet - piece[0]!.feet >= MIN_PIECE_FEET);
}

export function cutPiece(points: CurbPoint[], startFeet: number, endFeet: number): CurbPoint[] {
  const start = Math.max(startFeet, points[0]!.feet);
  const end = Math.min(endFeet, points.at(-1)!.feet);
  if (start >= end) return [];
  const pointAt = (feet: number): CurbPoint => {
    const next = Math.max(1, points.findIndex((point) => point.feet >= feet));
    const from = points[next - 1]!;
    const to = points[next]!;
    return { feet, point: between(from.point, to.point, (feet - from.feet) / (to.feet - from.feet)) };
  };
  const inside = points.filter(({ feet }) => feet > start && feet < end);
  return simplify([pointAt(start), ...inside, pointAt(end)]);
}

// Drops points that are within half a foot of the line without them
function simplify(points: CurbPoint[]): CurbPoint[] {
  const first = points[0]!;
  const last = points.at(-1)!;
  const along = offsetFeet(first.point, last.point);
  const length = Math.hypot(along.north, along.east) || 1;
  let furthest = { index: 0, feet: 0.5 };
  for (let i = 1; i < points.length - 1; i++) {
    const { north, east } = offsetFeet(first.point, points[i]!.point);
    const feet = Math.abs(north * along.east - east * along.north) / length;
    if (feet > furthest.feet) furthest = { index: i, feet };
  }
  if (furthest.index === 0) return [first, last];
  return [
    ...simplify(points.slice(0, furthest.index + 1)),
    ...simplify(points.slice(furthest.index)).slice(1),
  ];
}
