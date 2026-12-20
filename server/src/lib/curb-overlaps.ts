// One piece of curb must be one line on the map. NYC's blocks sometimes overlap,
// and some get placed wrong. This finds lines on top of each other, drops the
// misplaced ones, and merges the rest into one line with the rules of both.

import type { LatLng } from "./coordinates";
import { cutPiece, type CurbPoint } from "./curb-line";
import { distanceFeet } from "./geo";
import { offsetFeet, type Vector } from "./line-map";

const SAME_CURB_FEET = 4;
const SAME_DIRECTION = 0.9; // Cosine of the angle between two lines
const STEP_FEET = 5;
const MIN_OVERLAP_FEET = 8;
const CLASH_SHARE = 0.4; // Sharing this much of its length means a side is misplaced
const CELL_FEET = 100;

export interface CurbPiece {
  points: CurbPoint[];
  ruleIds: number[];
  confirmed: boolean;
}

// One side of one block
export interface CurbSide {
  street: string; // With the borough
  side: string;
  trust: number; // Higher = more likely to be in the right place
  pieces: CurbPiece[];
}

interface Segment {
  side: CurbSide;
  piece: CurbPiece;
  from: CurbPoint;
  to: CurbPoint;
  direction: Vector;
}

interface Hit {
  segment: Segment;
  feet: number; // Where on the other piece
}

class SegmentMap {
  private cells = new Map<string, Segment[]>();
  private origin: LatLng = { latitude: 40.7, longitude: -74 };

  private cellOf(point: LatLng): [number, number] {
    const { north, east } = offsetFeet(this.origin, point);
    return [Math.floor(north / CELL_FEET), Math.floor(east / CELL_FEET)];
  }

  add(side: CurbSide, piece: CurbPiece): void {
    for (let i = 1; i < piece.points.length; i++) {
      const from = piece.points[i - 1]!;
      const to = piece.points[i]!;
      const segment = { side, piece, from, to, direction: getDirection(from.point, to.point) };
      const [a, b] = [this.cellOf(from.point), this.cellOf(to.point)];
      for (let row = Math.min(a[0], b[0]) - 1; row <= Math.max(a[0], b[0]) + 1; row++) {
        for (let column = Math.min(a[1], b[1]) - 1; column <= Math.max(a[1], b[1]) + 1; column++) {
          const key = `${row},${column}`;
          const segments = this.cells.get(key);
          if (segments) segments.push(segment);
          else this.cells.set(key, [segment]);
        }
      }
    }
  }

  // Other sides' lines that run along this spot
  find(point: LatLng, direction: Vector, own: CurbSide): Hit[] {
    const hits: Hit[] = [];
    for (const segment of this.cells.get(this.cellOf(point).join(",")) ?? []) {
      if (segment.side === own) continue;
      const turn = segment.direction.north * direction.north + segment.direction.east * direction.east;
      if (Math.abs(turn) < SAME_DIRECTION) continue;
      const offset = offsetFeet(segment.from.point, point);
      const along = offset.north * segment.direction.north + offset.east * segment.direction.east;
      const aside = offset.north * segment.direction.east - offset.east * segment.direction.north;
      const length = distanceFeet(segment.from.point, segment.to.point);
      if (Math.abs(aside) > SAME_CURB_FEET || along < 0 || along > length) continue;
      const share = along / (length || 1);
      hits.push({ segment, feet: segment.from.feet + share * (segment.to.feet - segment.from.feet) });
    }
    return hits;
  }
}

function getDirection(from: LatLng, to: LatLng): Vector {
  const { north, east } = offsetFeet(from, to);
  const length = Math.hypot(north, east) || 1;
  return { north: north / length, east: east / length };
}

// Evenly spread spots on a piece
function* walkPiece({ points }: CurbPiece) {
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1]!;
    const to = points[i]!;
    const direction = getDirection(from.point, to.point);
    const count = Math.max(1, Math.round((to.feet - from.feet) / STEP_FEET));
    for (let step = 0; step < count; step++) {
      const share = (step + 0.5) / count;
      const spanFeet = (to.feet - from.feet) / count;
      yield {
        feet: from.feet + share * (to.feet - from.feet),
        spanFeet,
        direction,
        point: {
          latitude: from.point.latitude + share * (to.point.latitude - from.point.latitude),
          longitude: from.point.longitude + share * (to.point.longitude - from.point.longitude),
        },
      };
    }
  }
}

function getLength(pieces: CurbPiece[]): number {
  return pieces.reduce((sum, { points }) => sum + points.at(-1)!.feet - points[0]!.feet, 0);
}

function findMisplaced(sides: CurbSide[]): Set<CurbSide> {
  const map = new SegmentMap();
  for (const side of sides) for (const piece of side.pieces) map.add(side, piece);

  const misplaced = new Set<CurbSide>();
  for (const side of sides) {
    const shared = new Map<CurbSide, number>(); // Feet in common
    for (const piece of side.pieces) {
      for (const { point, direction, spanFeet } of walkPiece(piece)) {
        const others = new Set(map.find(point, direction, side).map(({ segment }) => segment.side));
        for (const other of others) shared.set(other, (shared.get(other) ?? 0) + spanFeet);
      }
    }
    for (const [other, feet] of shared) {
      const shorter = Math.min(getLength(side.pieces), getLength(other.pieces));
      if (feet < shorter * CLASH_SHARE) continue;
      if (side.trust < other.trust) misplaced.add(side);
      // Equally likely. The same side of the same street can be merged, but two
      // different curbs can't both be here, and there's no telling which one is.
      const isSameCurb = side.street === other.street && side.side === other.side;
      if (side.trust === other.trust && !isSameCurb) misplaced.add(side);
    }
  }
  return misplaced;
}

interface Merge {
  start: number;
  end: number;
  ruleIds: number[];
}

// Returns the sides without misplaced ones, and with every curb drawn once
export function resolveOverlaps<Side extends CurbSide>(
  sides: Side[],
): { sides: Side[]; misplacedCount: number } {
  const misplaced = findMisplaced(sides);
  const kept = sides.filter((side) => !misplaced.has(side));
  const order = [...kept].sort(
    (a, b) => b.trust - a.trust || getLength(b.pieces) - getLength(a.pieces),
  );

  const map = new SegmentMap();
  const merges = new Map<CurbPiece, Merge[]>();
  const results = new Map<CurbSide, CurbPiece[]>();
  for (const side of order) {
    const free = side.pieces.flatMap((piece) => {
      const left: CurbPiece[] = [];
      let freeSince = piece.points[0]!.feet;
      let run: { start: number; on: Map<CurbPiece, { start: number; end: number }> } | null = null;
      const closeRun = (end: number) => {
        if (!run) return;
        // Barely touching, like two lines meeting at a corner, is fine
        if (end - run.start >= MIN_OVERLAP_FEET) {
          left.push({ ...piece, points: cutPiece(piece.points, freeSince, run.start) });
          freeSince = end;
          for (const [other, span] of run.on) {
            merges.set(other, [...(merges.get(other) ?? []), { ...span, ruleIds: piece.ruleIds }]);
          }
        }
        run = null;
      };
      for (const { feet, spanFeet, point, direction } of walkPiece(piece)) {
        const hits = map.find(point, direction, side);
        if (hits.length === 0) {
          closeRun(feet - spanFeet / 2);
          continue;
        }
        run ??= { start: feet - spanFeet / 2, on: new Map() };
        for (const hit of hits) {
          const span = run.on.get(hit.segment.piece) ?? { start: Infinity, end: -Infinity };
          run.on.set(hit.segment.piece, {
            start: Math.min(span.start, hit.feet - STEP_FEET / 2),
            end: Math.max(span.end, hit.feet + STEP_FEET / 2),
          });
        }
      }
      closeRun(piece.points.at(-1)!.feet);
      left.push({ ...piece, points: cutPiece(piece.points, freeSince, piece.points.at(-1)!.feet) });
      return left.filter(
        ({ points }) => points.length > 1 && points.at(-1)!.feet - points[0]!.feet >= MIN_OVERLAP_FEET / 2,
      );
    });
    results.set(side, free);
    for (const piece of free) map.add(side, piece);
  }

  return {
    misplacedCount: misplaced.size,
    sides: kept.map((side) => ({
      ...side,
      pieces: results.get(side)!.flatMap((piece) => addRules(piece, merges.get(piece) ?? [])),
    })),
  };
}

// Splits a piece where another line's rules start and end
function addRules(piece: CurbPiece, merges: Merge[]): CurbPiece[] {
  if (merges.length === 0) return [piece];
  const first = piece.points[0]!.feet;
  const last = piece.points.at(-1)!.feet;
  const cuts = [first];
  for (const cut of merges.flatMap(({ start, end }) => [start, end]).sort((a, b) => a - b)) {
    if (cut - cuts.at(-1)! >= MIN_OVERLAP_FEET && last - cut >= MIN_OVERLAP_FEET) cuts.push(cut);
  }
  cuts.push(last);
  return cuts.slice(1).map((end, i) => {
    const start = cuts[i]!;
    const middle = (start + end) / 2;
    const added = merges.filter((merge) => merge.start <= middle && merge.end >= middle);
    const ruleIds = [...new Set([...piece.ruleIds, ...added.flatMap((merge) => merge.ruleIds)])];
    // Both lines give the same rules: as sure as before
    const agrees = added.every((merge) => new Set(merge.ruleIds).size === ruleIds.length);
    return {
      points: cutPiece(piece.points, start, end),
      ruleIds,
      confirmed: piece.confirmed && agrees && ruleIds.length === piece.ruleIds.length,
    };
  });
}
