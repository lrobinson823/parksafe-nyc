// Finds a block on NYC's street map from three names: the street it's on and
// the two cross streets. Used to place signs whose own positions are unusable.

import type { LatLng } from "./coordinates";
import { distanceFeet } from "./geo";
import { LineMap, offsetFeet } from "./line-map";

export interface Centerline {
  borough: string;
  name: string; // "W 74 ST"
  widthFeet: number;
  points: LatLng[];
  isRaised?: boolean; // Highways, ramps, bridges and tunnels: not at street level
}

export interface BlockQuery {
  borough: string;
  onStreet: string; // "WEST   74 STREET"
  outerSide?: string | null; // Of a divided street, take the roadway furthest this way
  fromStreet: string;
  toStreet: string;
  minLengthFeet: number; // The block is at least this long: its furthest sign
  near: LatLng | null; // Any known position on the block
}

export interface BlockPath {
  points: LatLng[]; // Middle of the street, starting at the first cross street
  lengthFeet: number;
  widthFeet: number;
}

// A wide street is often two or more roadways with links between them. A sharp
// turn means crossing to the other roadway, so only do that if there's no other way.
const SHARP_TURN_DEGREES = 40;
const U_TURN_DEGREES = 120; // Back along the other roadway: never one block
const SHARP_TURN_COST_FEET = 2_000;
const MAX_BLOCK_FEET = 6_000;
const MAX_FEET_FROM_SIGNS = 400;
// Listed distances and the map never agree exactly
const LENGTH_TOLERANCE = 0.9;
// A misspelled name can be mistaken for another one if it's short
const SHORTEST_NAME = 7;
const LONG_NAME = 12;
const MAX_FEET_FROM_STREET = 60; // Signs further from their own street are misplaced
const MAX_SIGN_ERROR_FEET = 25; // Along the street, between a sign's position and its distance

const SHORT_FORMS: Record<string, string> = {
  STREET: "ST", AVENUE: "AVE", AV: "AVE", BOULEVARD: "BLVD", ROAD: "RD", PLACE: "PL",
  DRIVE: "DR", PARKWAY: "PKWY", COURT: "CT", LANE: "LN", TERRACE: "TER", EXPRESSWAY: "EXPY",
  BRIDGE: "BRG", SQUARE: "SQ", PLAZA: "PLZ", CIRCLE: "CIR", CRESCENT: "CRES", TURNPIKE: "TPKE",
  HIGHWAY: "HWY", ALLEY: "ALY", HEIGHTS: "HTS", EXTENSION: "EXT", SAINT: "ST", FORT: "FT",
  MOUNT: "MT", EAST: "E", WEST: "W", NORTH: "N", SOUTH: "S", SOUTHWEST: "SW", BEACH: "BCH",
  FREEWAY: "FWY", CONCOURSE: "CONC", VILLAGE: "VLG", FIRST: "1", SECOND: "2", THIRD: "3",
  FOURTH: "4", FIFTH: "5", SIXTH: "6", SEVENTH: "7", EIGHTH: "8", NINTH: "9", TENTH: "10",
  ELEVENTH: "11", TWELFTH: "12", EXPWY: "EXPY", EXPRESS: "EXPY", EXPRESSW: "EXPY", PKW: "PKWY",
  PWAY: "PKWY", BL: "BLVD", THRWY: "TRWY", THRUWAY: "TRWY", BX: "BRONX", QNS: "QUEENS",
  BKLYN: "BROOKLYN", RIV: "RIVER",
};

// Streets whose sign name and map name are really different
const OTHER_NAMES: Record<string, string> = {
  "Manhattan|6AVE": "AVEOFTHEAMERICAS",
  "Manhattan|FREDDOUGLASSBLVD": "FREDERICKDOUGLASSBLVD",
  "Manhattan|ADAMCPOWELLBLVD": "ADAMCLAYTONPOWELLJRBLVD",
  "Manhattan|FDRDR": "FRANKLINDROOSEVELTDR",
  "Brooklyn|BEVERLYRD": "BEVERLEYRD",
  "Brooklyn|KOSCIUSKOST": "KOSCIUSZKOST",
  "Brooklyn|ALBERMARLERD": "ALBEMARLERD",
  "Staten Island|FRCAPODANNOBLVD": "FATHERCAPODANNOBLVD",
  "Manhattan|AVEOFAMERICAS": "AVEOFTHEAMERICAS",
  "Manhattan|ACPOWELLBLVD": "ADAMCLAYTONPOWELLJRBLVD",
  "Manhattan|FREDDOUGLASBLVD": "FREDERICKDOUGLASSBLVD",
  "Manhattan|FREDDOUGLASSCIR": "FREDERICKDOUGLASSCIR",
  "Manhattan|NDPERLMANPL": "NATHANDPERLMANPL",
  "Bronx|ELGRANTHWY": "EDWARDLGRANTHWY",
  "Bronx|MANHCOLLEGEPKWY": "MANHATTANCOLLEGEPKWY",
  "Brooklyn|HOPKINSONAVE": "THOMASSBOYLANDST",
  "Brooklyn|ATLANTICCOMMONS": "ATLANTICCMNS",
  "Brooklyn|BQE": "BROOKLYNQUEENSEXPY",
  "Queens|BQE": "BROOKLYNQUEENSEXPY",
  "Queens|CORPKENNEDYST": "CORPORALKENNEDYST",
};
// Where the map's line simply stops
const DEAD_END = /^(?:DEAD ?END(?: STREET)?|(?:IN )?CUL DE SAC|CITY LINE)$/;
// "B   72 STREET" is Beach 72nd Street
const BEACH_STREET = /^B(?= *\d+ ST)/;

export function normalizeStreet(name: string): string {
  return name
    .toUpperCase()
    .replace(/[.'’]/g, "")
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((word) => SHORT_FORMS[word] ?? word.replace(/^(\d+)(?:ST|ND|RD|TH)$/, "$1"))
    .join(""); // "MC KINLEY" and "MCKINLEY" are the same street
}

function streetKey(borough: string, name: string): string {
  const normalized = normalizeStreet(
    borough === "Queens" ? name.toUpperCase().replace(BEACH_STREET, "BEACH") : name,
  );
  return `${borough}|${OTHER_NAMES[`${borough}|${normalized}`] ?? normalized}`;
}

// How many letters to change, add or drop to turn one name into the other
function countTypos(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const swap = row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1);
      next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, swap));
    }
    row = next;
  }
  return row[b.length]!;
}

// "MC DONOUGH" and "MACDONOUGH", but never two different numbers. Of several
// streets, returns those that look most like it.
function findSimilar(key: string, others: Iterable<string>): string[] {
  const maxTypos = key.split("|")[1]!.length >= LONG_NAME ? 2 : 1;
  if (key.split("|")[1]!.length < SHORTEST_NAME) return [];
  const getNumber = (name: string) => name.replace(/\D/g, "");
  let best: string[] = [];
  let fewest = maxTypos;
  for (const other of others) {
    if (Math.abs(other.length - key.length) > fewest || getNumber(other) !== getNumber(key)) continue;
    if (other.split("|")[0] !== key.split("|")[0]) continue;
    const typos = countTypos(key, other);
    if (typos > fewest) continue;
    if (typos < fewest) best = [];
    fewest = typos;
    best.push(other);
  }
  return best;
}

interface Edge {
  to: string;
  lengthFeet: number;
  widthFeet: number;
  points: LatLng[];
}

// One street: which intersections it connects
type Street = Map<string, Edge[]>;

function nodeId({ latitude, longitude }: LatLng): string {
  return `${latitude.toFixed(6)},${longitude.toFixed(6)}`;
}

function pathLength(points: LatLng[]): number {
  return points.slice(1).reduce((sum, point, i) => sum + distanceFeet(points[i]!, point), 0);
}

export class StreetMap {
  private streets = new Map<string, Street>();
  private similarKeys = new Map<string, string[]>(); // For names that aren't on the map
  private streetsAt = new Map<string, Set<string>>(); // By intersection

  readonly roads: LineMap; // Every road at street level

  constructor(centerlines: Centerline[]) {
    this.roads = new LineMap(
      centerlines.filter(({ isRaised }) => !isRaised).map(({ points }) => points),
    );
    for (const { borough, name, widthFeet, points } of centerlines) {
      const key = streetKey(borough, name);
      const street = this.streets.get(key) ?? new Map<string, Edge[]>();
      this.streets.set(key, street);
      const start = nodeId(points[0]!);
      const end = nodeId(points.at(-1)!);
      const lengthFeet = pathLength(points);
      const add = (from: string, to: string, path: LatLng[]) =>
        street.set(from, [...(street.get(from) ?? []), { to, lengthFeet, widthFeet, points: path }]);
      for (const node of [start, end]) {
        this.streetsAt.set(node, (this.streetsAt.get(node) ?? new Set()).add(key));
      }
      add(start, end, points);
      add(end, start, [...points].reverse());
    }
  }

  findBlock(query: BlockQuery): BlockPath | null {
    const found = this.findStreets(query.borough, query.onStreet)
      .map((on) => this.findBlockOn(on, query))
      .filter((path) => path !== null);
    return found.length === 1 ? found[0]! : null;
  }

  // The street with this name, or else the ones spelled almost like it
  private findStreets(borough: string, name: string): Street[] {
    const key = streetKey(borough, name);
    return this.findKeys(key).map((found) => this.streets.get(found)!);
  }

  // The same for every way NYC spells this street
  getKey(borough: string, name: string): string {
    const key = streetKey(borough, name);
    const found = this.findKeys(key);
    return found.length === 1 ? found[0]! : key;
  }

  private findKeys(key: string): string[] {
    if (this.streets.has(key)) return [key];
    let similar = this.similarKeys.get(key);
    if (!similar) {
      similar = findSimilar(key, this.streets.keys());
      this.similarKeys.set(key, similar);
    }
    return similar;
  }

  private findBlockOn(on: Street, query: BlockQuery): BlockPath | null {
    const starts = this.findCorners(on, query.borough, query.fromStreet);
    const ends = new Set(this.findCorners(on, query.borough, query.toStreet));
    const paths = starts
      .map((start) => shortestPath(on, start, ends, query.minLengthFeet * LENGTH_TOLERANCE))
      .filter((path) => path !== null);

    if (query.outerSide && paths.length > 1) return furthestOut(paths, query.outerSide, query.near);

    if (!query.near) {
      // Nothing to check against, so accept only an answer without alternatives
      return paths.length === 1 ? paths[0]! : null;
    }
    const near = query.near;
    const [best] = paths
      .map((path) => ({ path, feet: feetFromPath(near, path.points) }))
      .filter(({ feet }) => feet <= MAX_FEET_FROM_SIGNS)
      .sort(
        (a, b) =>
          a.path.sharpTurns - b.path.sharpTurns ||
          a.feet - b.feet ||
          a.path.lengthFeet - b.path.lengthFeet,
      );
    return best?.path ?? null;
  }

  // Where a street meets a cross street, or where it stops for "DEAD END"
  private findCorners(on: Street, borough: string, crossStreet: string): string[] {
    if (DEAD_END.test(crossStreet)) {
      return [...on].filter(([, edges]) => edges.length === 1).map(([node]) => node);
    }
    const key = streetKey(borough, crossStreet);
    const cross = this.streets.get(key);
    if (cross) return [...on.keys()].filter((node) => cross.has(node));
    // Misspelled: only look at streets that really meet this one
    const meeting = new Set([...on.keys()].flatMap((node) => [...this.streetsAt.get(node)!]));
    const similar = findSimilar(key, meeting);
    return [...on.keys()].filter((node) => similar.some((name) => this.streets.get(name)!.has(node)));
  }

  // For a block with only one corner we know: goes along the street from there,
  // up to the first intersection after the last sign. Only if the signs that
  // have a position stand where their distances say.
  findBlockFromCorner(
    { borough, onStreet, fromStreet, minLengthFeet }: BlockQuery,
    signs: PlacedFeet[],
  ): BlockPath | null {
    const found = this.findStreets(borough, onStreet).flatMap((on) =>
      this.findCorners(on, borough, fromStreet).flatMap((corner) =>
        (on.get(corner) ?? [])
          .map((edge) => goStraight(on, corner, edge, minLengthFeet))
          .filter((path) => path.lengthFeet >= minLengthFeet && fitsSigns(path, signs)),
      ),
    );
    return found.length === 1 ? found[0]! : null;
  }

  // For a block whose corners we don't know: the part of its street beside the
  // signs, between two distances from the first corner.
  findStreetBeside(
    { borough, onStreet }: Pick<BlockQuery, "borough" | "onStreet">,
    signs: PlacedFeet[], // Nearest to the first corner first
    startFeet: number,
    endFeet: number,
  ): (BlockPath & { startFeet: number }) | null {
    const first = signs[0]!;
    const last = signs.at(-1)!;
    const neededFeet = endFeet - startFeet;
    const middle = signs[Math.floor(signs.length / 2)]!.point;
    const candidates = this.findStreets(borough, onStreet)
      .flatMap((on) =>
        [...on].flatMap(([node, edges]) =>
          distanceFeet(middle, toPoint(node)) > MAX_BLOCK_FEET
            ? []
            : edges.map((edge) => ({ on, node, edge, feet: feetFromPath(middle, edge.points) })),
        ),
      )
      .filter(({ feet }) => feet <= MAX_FEET_FROM_STREET)
      .sort((a, b) => a.feet - b.feet);
    const nearest = candidates[0];
    if (!nearest) return null;

    // Both ways from the piece of street nearest to the middle of the block
    const { on, node, edge } = nearest;
    const ahead = goStraight(on, node, edge, neededFeet + edge.lengthFeet);
    const reversed = { ...edge, to: node, points: [...edge.points].reverse() };
    const back = goStraight(on, edge.to, reversed, neededFeet + edge.lengthFeet);
    const whole = [...back.points.reverse(), ...ahead.points.slice(edge.points.length)];

    const isForward = project(whole, first.point).along < project(whole, last.point).along;
    const points = isForward ? whole : whole.reverse();
    const shifts = signs.map(({ feet, point }) => project(points, point).along - feet);
    const shift = median(shifts);
    if (median(shifts.map((other) => Math.abs(other - shift))) > MAX_SIGN_ERROR_FEET) return null;
    const part = cutPath(points, startFeet + shift, endFeet + shift);
    if (part.lengthFeet < last.feet - first.feet) return null; // The street is too short
    return { ...part, startFeet: part.startFeet - shift, widthFeet: edge.widthFeet };
  }
}

// A place whose distance from the first cross street is known
export interface PlacedFeet {
  feet: number;
  point: LatLng;
}

function toPoint(node: string): LatLng {
  const [latitude, longitude] = node.split(",").map(Number) as [number, number];
  return { latitude, longitude };
}

function median(values: number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
}

// Follows a street without turning, until it's long enough
function goStraight(street: Street, start: string, first: Edge, minFeet: number): BlockPath {
  let points = first.points;
  let { lengthFeet, widthFeet, to } = first;
  const seen = new Set([start, to]);
  while (lengthFeet < minFeet) {
    const [next] = (street.get(to) ?? [])
      .filter((edge) => !seen.has(edge.to))
      .map((edge) => ({ edge, degrees: getTurnDegrees(points, edge.points) }))
      .filter(({ degrees }) => degrees <= SHARP_TURN_DEGREES)
      .sort((a, b) => a.degrees - b.degrees);
    if (!next) break;
    points = [...points, ...next.edge.points.slice(1)];
    lengthFeet += next.edge.lengthFeet;
    widthFeet = Math.max(widthFeet, next.edge.widthFeet);
    to = next.edge.to;
    seen.add(to);
  }
  return { points: [...points], lengthFeet, widthFeet };
}

function fitsSigns(path: BlockPath, signs: PlacedFeet[]): boolean {
  if (signs.length === 0) return false;
  const places = signs.map(({ feet, point }) => ({ feet, ...project(path.points, point) }));
  return (
    median(places.map(({ feet, along }) => Math.abs(along - feet))) <= MAX_SIGN_ERROR_FEET &&
    median(places.map(({ aside }) => aside)) <= MAX_FEET_FROM_STREET
  );
}

// The spot on a path nearest to a point: how far along it is, and how far away
function project(path: LatLng[], point: LatLng): { along: number; aside: number } {
  let best = { along: 0, aside: Infinity };
  let passed = 0;
  for (let i = 1; i < path.length; i++) {
    const line = offsetFeet(path[i - 1]!, path[i]!);
    const offset = offsetFeet(path[i - 1]!, point);
    const length = Math.hypot(line.north, line.east);
    const reach = (offset.north * line.north + offset.east * line.east) / (length || 1);
    const along = Math.max(0, Math.min(length, reach));
    const share = along / (length || 1);
    const aside = Math.hypot(offset.north - share * line.north, offset.east - share * line.east);
    if (aside < best.aside) best = { along: passed + along, aside };
    passed += length;
  }
  return best;
}

function cutPath(path: LatLng[], startFeet: number, endFeet: number) {
  const starts = [0];
  for (let i = 1; i < path.length; i++) {
    starts.push(starts[i - 1]! + distanceFeet(path[i - 1]!, path[i]!));
  }
  const start = Math.max(0, startFeet);
  const end = Math.min(starts.at(-1)!, endFeet);
  const pointAt = (feet: number): LatLng => {
    const next = Math.max(1, starts.findIndex((at) => at >= feet));
    const share = (feet - starts[next - 1]!) / (starts[next]! - starts[next - 1]! || 1);
    const [from, to] = [path[next - 1]!, path[next]!];
    return {
      latitude: from.latitude + share * (to.latitude - from.latitude),
      longitude: from.longitude + share * (to.longitude - from.longitude),
    };
  };
  const inside = path.filter((_, i) => starts[i]! > start && starts[i]! < end);
  return { points: [pointAt(start), ...inside, pointAt(end)], startFeet: start, lengthFeet: end - start };
}

// Of parallel roadways, the one furthest to the north, south, east or west
function furthestOut<Path extends BlockPath & { sharpTurns: number }>(paths: Path[], side: string, near: LatLng | null): Path | null {
  const [north, east] = OUTWARD[side]!;
  const reach = ({ points }: Path) => {
    const middle = points[Math.floor(points.length / 2)]!;
    return middle.latitude * north + middle.longitude * east * Math.cos((middle.latitude * Math.PI) / 180);
  };
  const [best] = paths
    .filter((path) => !near || feetFromPath(near, path.points) <= MAX_FEET_FROM_SIGNS)
    .sort((a, b) => a.sharpTurns - b.sharpTurns || reach(b) - reach(a));
  return best ?? null;
}

function getTurnDegrees(before: LatLng[], after: LatLng[]): number {
  const heading = (from: LatLng, to: LatLng) =>
    Math.atan2(
      (to.longitude - from.longitude) * Math.cos((from.latitude * Math.PI) / 180),
      to.latitude - from.latitude,
    );
  const turn = heading(after[0]!, after[1]!) - heading(before.at(-2)!, before.at(-1)!);
  return (Math.acos(Math.cos(turn)) * 180) / Math.PI;
}

// Dijkstra along one street, to the nearest end that's far enough away
function shortestPath(
  street: Street,
  start: string,
  ends: Set<string>,
  minFeet: number,
): (BlockPath & { sharpTurns: number }) | null {
  const queue = [
    { node: start, from: "", cost: 0, feet: 0, widthFeet: 0, sharpTurns: 0, points: [] as LatLng[] },
  ];
  const done = new Set<string>();
  while (queue.length > 0) {
    queue.sort((a, b) => a.cost - b.cost);
    const { node, from, feet, widthFeet, sharpTurns, points } = queue.shift()!;
    // How we got here matters, because it decides which turns are sharp
    const arrival = `${from}>${node}`;
    if (done.has(arrival) || feet > MAX_BLOCK_FEET) continue;
    done.add(arrival);
    if (node !== start && ends.has(node) && feet >= minFeet) {
      return { points, lengthFeet: feet, widthFeet, sharpTurns };
    }
    for (const edge of street.get(node) ?? []) {
      if (edge.to === from) continue;
      const degrees = points.length > 1 ? getTurnDegrees(points, edge.points) : 0;
      if (degrees > U_TURN_DEGREES) continue;
      const turns = sharpTurns + (degrees > SHARP_TURN_DEGREES ? 1 : 0);
      const newFeet = feet + edge.lengthFeet;
      queue.push({
        node: edge.to,
        from: node,
        cost: newFeet + turns * SHARP_TURN_COST_FEET,
        feet: newFeet,
        widthFeet: Math.max(widthFeet, edge.widthFeet),
        sharpTurns: turns,
        points: [...points, ...edge.points.slice(points.length > 0 ? 1 : 0)],
      });
    }
  }
  return null;
}

export function feetFromPath(point: LatLng, path: LatLng[]): number {
  return Math.min(...path.slice(1).map((end, i) => feetFromLine(point, path[i]!, end)));
}

// Distance from a point to the nearest spot on a short line
export function feetFromLine(point: LatLng, start: LatLng, end: LatLng): number {
  const east = (a: LatLng, b: LatLng) =>
    (b.longitude - a.longitude) * Math.cos((start.latitude * Math.PI) / 180);
  const line = { x: east(start, end), y: end.latitude - start.latitude };
  const offset = { x: east(start, point), y: point.latitude - start.latitude };
  const lengthSquared = line.x ** 2 + line.y ** 2;
  const share = lengthSquared
    ? Math.max(0, Math.min(1, (offset.x * line.x + offset.y * line.y) / lengthSquared))
    : 0;
  return distanceFeet(point, {
    latitude: start.latitude + share * (end.latitude - start.latitude),
    longitude: start.longitude + share * (end.longitude - start.longitude),
  });
}

const OUTWARD: Record<string, [north: number, east: number]> = {
  N: [1, 0],
  S: [-1, 0],
  E: [0, 1],
  W: [0, -1],
};

// Is a side of the street (N, S, E, W) to the left (1) or right (-1)? Decided
// once for a whole block: a curving street can turn so far that its north side
// faces south for a while.
export function getTurn(points: LatLng[], side: string): 1 | -1 {
  const first = points[0]!;
  const last = points.at(-1)!;
  const north = last.latitude - first.latitude;
  const east = (last.longitude - first.longitude) * Math.cos((first.latitude * Math.PI) / 180);
  const [outNorth, outEast] = OUTWARD[side] ?? [0, 0];
  return outNorth * east - outEast * north >= 0 ? 1 : -1;
}

// The spot at the curb, `feet` along the block on the given side (N, S, E, W)
export function pointOnBlock(block: BlockPath, feet: number, side: string): LatLng {
  const { points, widthFeet } = block;
  let remaining = feet;
  let i = 1;
  while (i < points.length - 1 && remaining > distanceFeet(points[i - 1]!, points[i]!)) {
    remaining -= distanceFeet(points[i - 1]!, points[i]!);
    i++;
  }
  const start = points[i - 1]!;
  const end = points[i]!;
  const scale = Math.cos((start.latitude * Math.PI) / 180);
  const length = distanceFeet(start, end) || 1;
  const north = (end.latitude - start.latitude) / length;
  const east = ((end.longitude - start.longitude) * scale) / length;
  // Left of (north, east) is (east, -north)
  const out = getTurn(points, side) * (widthFeet / 2);
  return {
    latitude: start.latitude + north * remaining + east * out,
    longitude: start.longitude + (east * remaining - north * out) / scale,
  };
}
