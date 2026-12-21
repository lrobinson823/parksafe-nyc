// Runs curb.ts over every block in the city.

import type { LatLng } from "./coordinates";
import { resolveOverlaps, type CurbSide } from "./curb-overlaps";
import { distanceFeet } from "./geo";
import { moveFeet, type LineMap } from "./line-map";
import {
  buildStretches,
  getDirection,
  readArrow,
  type CurbResult,
  type CurbSign,
  type CurbStretch,
  type Direction,
} from "./curb";
import { cutCurbLine, findCurbLine, type CurbLine } from "./curb-line";
import {
  getTurn,
  pointOnBlock,
  type BlockPath,
  type PlacedFeet,
  type StreetMap,
} from "./street-map";

// Usually 18 feet. Much more means we matched the wrong block.
const MAX_TYPICAL_ERROR_FEET = 60;
const CLOSE_FEET = 25; // Signs this close to where the map puts them confirm it
const MAX_CURB_AFTER_LAST_SIGN = 700; // More means it's probably the wrong block
const ROADWAY = /^([NSEW]) (?:S\/R|RDWY)$/; // One side's service road or roadway
// Signs on a median or in a parking area, which we can't tell apart from the curb
const NOT_ON_A_CURB = /MALL|PRK AREA/;
// Used to look for the curb from signs on a street we can't find on the map
const USUAL_HALF_STREET_FEET = 18;

export interface BlockSign {
  ruleId: number;
  borough: string;
  onStreet: string;
  onStreetSuffix?: string | undefined;
  fromStreet: string;
  toStreet: string;
  sideOfStreet: string;
  distanceFeet: number;
  arrowDirection?: string | undefined;
  latitude?: number | undefined;
  longitude?: number | undefined;
}

export interface BlockRule {
  id: number;
  description: string;
  sameAs: string; // Texts that post the same rule have the same value
}

export interface CurbRecord {
  borough: string;
  street: string;
  fromStreet: string;
  toStreet: string;
  side: string;
  startFeet: number; // From the first cross street
  endFeet: number;
  ruleIds: number[];
  confirmed: boolean;
  startLatitude: number; // Same as the line's first point
  startLongitude: number;
  line: number[]; // longitude, latitude, longitude, latitude...
}

function groupBy<Item>(items: Item[], getKey: (item: Item) => string): Map<string, Item[]> {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const group = groups.get(getKey(item));
    if (group) group.push(item);
    else groups.set(getKey(item), [item]);
  }
  return groups;
}

// NYC lists some blocks from A to B on one side and from B to A on the other.
function isReversed(sign: BlockSign): boolean {
  return sign.fromStreet > sign.toStreet;
}

export function buildCurb(signs: BlockSign[], rules: BlockRule[], streetMap: StreetMap, curbMap: LineMap) {
  // Signs that say the same get one id, even if their texts differ in arrows
  const firstIds = new Map<string, number>();
  const rulesById = new Map<number, { ruleId: number; description: string }>();
  for (const { id, description, sameAs } of rules) {
    const ruleId = firstIds.get(sameAs) ?? id;
    firstIds.set(sameAs, ruleId);
    rulesById.set(id, { ruleId, description });
  }
  const toCurbSign = (sign: BlockSign): CurbSign => {
    const { ruleId, description } = rulesById.get(sign.ruleId)!;
    const { latitude, longitude, distanceFeet, arrowDirection } = sign;
    return {
      ruleId,
      distanceFeet,
      position: latitude !== undefined && longitude !== undefined ? { latitude, longitude } : null,
      arrow: readArrow(description, arrowDirection ?? null),
    };
  };

  const lines = { curbs: curbMap, roads: streetMap.roads };
  const placedSides: (CurbSide & { sign: BlockSign })[] = [];
  let sideCount = 0;
  let unplacedSides = 0;
  let sidesOnStreetMap = 0;
  let sidesOnSurveyedCurb = 0;

  // Where some signs name a roadway ("W S/R" is the west service road), the rest
  // are on the main one. Elsewhere, "east side" means the far east curb.
  const blockName = ({ borough, onStreet, fromStreet, toStreet }: BlockSign) =>
    [borough, onStreet, ...[fromStreet, toStreet].sort()].join("|");
  const namesRoadways = new Set(
    signs.filter((sign) => ROADWAY.test(sign.onStreetSuffix ?? "")).map(blockName),
  );
  const getOuterSide = (sign: BlockSign): string | null => {
    if (sign.onStreetSuffix) return ROADWAY.exec(sign.onStreetSuffix)?.[1] ?? null;
    return namesRoadways.has(blockName(sign)) ? null : sign.sideOfStreet;
  };

  const blocks = groupBy(signs, (sign) =>
    [
      sign.borough,
      sign.onStreet,
      sign.onStreetSuffix ?? "",
      ...[sign.fromStreet, sign.toStreet].sort(),
    ].join("|"),
  );
  for (const block of blocks.values()) {
    const sides = [...groupBy(block, (sign) => `${sign.sideOfStreet}|${sign.fromStreet}`).values()].map(
      (sideSigns) => {
        const curbSigns = sideSigns.map(toCurbSign);
        return { sign: sideSigns[0]!, curbSigns, direction: getDirection(curbSigns) };
      },
    );
    for (const side of sides) {
      sideCount++;
      const { sign, curbSigns } = side;
      if (NOT_ON_A_CURB.test(sign.onStreetSuffix ?? "")) {
        unplacedSides++;
        continue;
      }
      const opposite = sides.find((other) => other !== side && other.direction);
      const near: LatLng | null = curbSigns.find(({ position }) => position)?.position ?? null;
      const lastSignFeet = Math.max(...curbSigns.map(({ distanceFeet }) => distanceFeet));
      const located = curbSigns
        .flatMap(({ distanceFeet: feet, position }) => (position ? [{ feet, point: position }] : []))
        .sort((a, b) => a.feet - b.feet);
      const query = { ...sign, outerSide: getOuterSide(sign), minLengthFeet: lastSignFeet, near };
      const namedPath = streetMap.findBlock(query);
      // Without a second corner: from the first one, if a sign's position agrees
      const path = namedPath ?? (side.direction ? null : streetMap.findBlockFromCorner(query, located));

      // Best: measure along the street map. NYC's positions for single signs
      // are often a little off, which would draw crooked curbs.
      let result: CurbResult | null = null;
      let curbLine: CurbLine | null = null;
      let trust = 0;
      const errorFeet = path && getTypicalError(path, sign.sideOfStreet, side);
      if (path && (errorFeet === null || errorFeet <= MAX_TYPICAL_ERROR_FEET)) {
        const placed = curbSigns.map((curbSign) => ({
          ...curbSign,
          position: pointOnBlock(path, curbSign.distanceFeet, sign.sideOfStreet),
        }));
        result = buildStretches(placed, {
          blockFeet: path.lengthFeet,
          oppositeDirection: alongPath(path.points),
        });
        if (result.ok) {
          sidesOnStreetMap++;
          curbLine = findCurbLine(path, sign.sideOfStreet, lines);
          trust = 2;
          if (errorFeet !== null && errorFeet <= CLOSE_FEET) trust++;
          if (path.lengthFeet - lastSignFeet > MAX_CURB_AFTER_LAST_SIGN) trust--;
          if (!curbLine.surveyed) trust--;
          if (!namedPath) trust = Math.min(trust, 1);
        }
      }
      // Then: NYC's own positions.
      if (!result?.ok && side.direction) result = buildStretches(curbSigns);
      // Last: one sign plus the direction of the other side.
      if (!result?.ok && opposite?.direction) {
        const flip = isReversed(opposite.sign) === isReversed(sign) ? 1 : -1;
        const { north, east } = opposite.direction;
        const oppositeDirection = { north: north * flip, east: east * flip };
        result = buildStretches(curbSigns, { oppositeDirection });
      }
      if (!result?.ok) {
        unplacedSides++;
        continue;
      }
      let isSure = true;
      if (!curbLine) {
        const nearSigns = findCurbNearSigns(result.stretches, sign.sideOfStreet, lines);
        // Some signs are drawn on the sidewalk, in the road or across the street.
        // So rather look from the middle of the street they name.
        if (side.direction && !isOpposite(path, side.direction)) {
          curbLine = findCurbOfStreet(result.stretches, sign, located, streetMap, lines);
        }
        // The corners say it's elsewhere on this street, and so may the curb
        isSure = !path || nearSigns !== null;
        curbLine ??= nearSigns;
      }
      if (!curbLine) {
        unplacedSides++;
        continue;
      }
      if (curbLine.surveyed) sidesOnSurveyedCurb++;
      const line = curbLine;
      placedSides.push({
        sign,
        street: streetMap.getKey(sign.borough, sign.onStreet),
        side: sign.sideOfStreet,
        trust,
        pieces: result.stretches.flatMap(({ startFeet, endFeet, ruleIds, confirmed }) =>
          cutCurbLine(line, startFeet, endFeet).map((points) => ({
            points,
            ruleIds,
            confirmed: confirmed && line.surveyed && isSure, // An estimated place isn't sure either
          })),
        ),
      });
    }
  }

  const resolved = resolveOverlaps(placedSides);
  unplacedSides += resolved.misplacedCount;
  const records = resolved.sides.flatMap(({ sign, pieces }) =>
    pieces.map(({ points, ruleIds, confirmed }): CurbRecord => ({
      borough: sign.borough,
      street: sign.onStreet,
      fromStreet: sign.fromStreet,
      toStreet: sign.toStreet,
      side: sign.sideOfStreet,
      startFeet: points[0]!.feet,
      endFeet: points.at(-1)!.feet,
      ruleIds,
      confirmed,
      startLatitude: points[0]!.point.latitude,
      startLongitude: points[0]!.point.longitude,
      line: points.flatMap(({ point }) => [point.longitude, point.latitude]),
    })),
  );
  return { records, sideCount, sidesOnStreetMap, sidesOnSurveyedCurb, unplacedSides };
}

// For a block placed by its signs: look for the curb from where the middle of
// the street should be. null = there's none, so the positions must be wrong.
function findCurbNearSigns(
  stretches: CurbStretch[],
  side: string,
  lines: { curbs: LineMap; roads: LineMap },
): CurbLine | null {
  const ordered = [...stretches].sort((a, b) => a.startFeet - b.startFeet);
  const first = ordered[0]!;
  const spots = [
    { feet: first.startFeet, point: first.start },
    ...ordered.map(({ endFeet, end }) => ({ feet: endFeet, point: end })),
  ];
  const { north, east } = alongPath(spots.map(({ point }) => point));
  const turn = getTurn(spots.map(({ point }) => point), side) * -USUAL_HALF_STREET_FEET;
  const middle = spots.map(({ point }) => moveFeet(point, { north: east, east: -north }, turn));
  const path: BlockPath = {
    points: middle,
    lengthFeet: spots.at(-1)!.feet - first.startFeet,
    widthFeet: USUAL_HALF_STREET_FEET * 2,
  };
  const curb = findCurbLine(path, side, lines);
  if (!curb.surveyed) return null;
  const points = curb.points.map((point) => ({ ...point, feet: point.feet + first.startFeet }));
  return { points, surveyed: true };
}

// For signs too far from any curb: takes the curb of the street they name, as
// long as that street runs right beside them.
function findCurbOfStreet(
  stretches: CurbStretch[],
  sign: BlockSign,
  located: PlacedFeet[],
  streetMap: StreetMap,
  lines: { curbs: LineMap; roads: LineMap },
): CurbLine | null {
  const startFeet = Math.min(...stretches.map((stretch) => stretch.startFeet));
  const endFeet = Math.max(...stretches.map((stretch) => stretch.endFeet));
  const path = streetMap.findStreetBeside(sign, located, startFeet, endFeet);
  if (!path) return null;
  const curb = findCurbLine(path, sign.sideOfStreet, lines);
  if (!curb.surveyed) return null;
  const points = curb.points.map((point) => ({ ...point, feet: point.feet + path.startFeet }));
  return { points, surveyed: true };
}

// Do the signs run the other way than the block between the two corners? Then
// NYC mixed up the corners or the positions, and there's no telling which.
function isOpposite(path: BlockPath | null, { north, east }: Direction): boolean {
  if (!path) return false;
  const along = alongPath(path.points);
  return along.north * north + along.east * east < 0;
}

// How far the signs stand from where the street map puts them. null = NYC's
// positions are unusable, so they can't contradict the map.
function getTypicalError(
  path: BlockPath,
  sideOfStreet: string,
  { curbSigns, direction }: { curbSigns: CurbSign[]; direction: Direction | null },
): number | null {
  if (!direction) return null;
  const errors = curbSigns
    .flatMap(({ distanceFeet: feet, position }) =>
      position ? [distanceFeet(position, pointOnBlock(path, feet, sideOfStreet))] : [],
    )
    .sort((a, b) => a - b);
  return errors[Math.floor(errors.length / 2)]!;
}

function alongPath(points: LatLng[]): Direction {
  const first = points[0]!;
  const last = points.at(-1)!;
  const north = last.latitude - first.latitude;
  const east = (last.longitude - first.longitude) * Math.cos((first.latitude * Math.PI) / 180);
  const length = Math.hypot(north, east) || 1;
  return { north: north / length, east: east / length };
}
