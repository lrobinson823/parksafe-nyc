import type { FeatureCollection, MultiLineString } from "geojson";
import type { Plan } from "./plan";

// Online, the server sends both the page and its data, so the address is the same
const API_URL =
  process.env.EXPO_PUBLIC_API_URL ??
  (process.env.NODE_ENV === "production" ? "" : "http://localhost:4000");

export type LayerKind =
  | "SUBWAY_STATION"
  | "SUBWAY_ENTRANCE"
  | "BUS_STOP"
  | "PARKING_METER"
  | "METER_RATE"
  | "LINKNYC_KIOSK"
  | "HYDRANT"
  | "CARSHARE_SPACE"
  | "RESTROOM"
  | "EV_CHARGER"
  | "GAS_STATION"
  | "BUS_LANE"
  | "STREET_CLOSURE";

export interface Point {
  latitude: number;
  longitude: number;
}

export interface Box {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface Period {
  days: number[]; // 0 = Sunday ... 6 = Saturday
  startMinute: number;
  endMinute: number;
}

// A moment in the NYC week
export interface WeekTime {
  day: number; // 0 = Sunday ... 6 = Saturday
  minute: number; // Minutes after midnight
}

export type SignCategory =
  | "STREET_CLEANING"
  | "NO_PARKING"
  | "NO_STANDING"
  | "NO_STOPPING"
  | "METERED"
  | "TIME_LIMIT"
  | "LOADING_ONLY"
  | "RESERVED";

// Both ends included: May 15 - Sept 30
export interface Season {
  from: { month: number; day: number };
  to: { month: number; day: number };
}

export interface Rule {
  text: string; // NYC's original wording
  category: SignCategory | null; // null = we couldn't read the sign
  periods: Period[];
  schoolDaysOnly: boolean;
  commercialOnly: boolean;
  limitMinutes: number | null;
  season: Season | null; // Only part of the year
  holidays: boolean; // Also all day on holidays, in season
  active: boolean | null; // At the start of the stay. null = we couldn't read the sign
  changesAt: WeekTime | null;
  applies: boolean | null; // At any time during the stay
  overLimit: boolean; // The stay is longer than this rule allows
}

export type CurbStatus = "restricted" | "paid" | "unknown" | "inactive";

// One stretch of curb and the rules that cover it
export interface Curb {
  street: string;
  side: string;
  from: string;
  to: string;
  status: CurbStatus;
  confirmed: boolean; // The signs at both ends agree
  rules: Rule[];
  line: [number, number][]; // [longitude, latitude]
}

export interface StreetSide {
  street: string;
  side: string;
  from: string;
  to: string;
  rules: Rule[];
}

export type Nearby =
  | { insideNyc: false }
  | {
      insideNyc: true;
      start: WeekTime; // Of the stay. Now, if there's no plan
      curb: Curb | null;
      sides: StreetSide[];
      hydrantFeet: number | null;
      updatedAt: string | null;
    };

export interface Place {
  kind: LayerKind;
  name: string;
  details: Record<string, unknown>;
  point?: Point; // Where it is, for directions
}

// Somewhere to go
export interface Destination extends Point {
  name: string;
  area: string; // "Pizza restaurant, 7 Carmine St"
}

// One side of a block where a stay fits the rules
export interface Spot {
  street: string;
  side: string;
  from: string;
  to: string;
  status: "inactive" | "paid";
  walkFeet: number;
  limitMinutes: number | null;
  moveBy: WeekTime | null; // When the next restriction starts
  point: Point;
}

// How much of the nearby curb the rules leave open, arriving at this time. From 0 to 1
export interface Arrival {
  start: WeekTime;
  free: number; // No posted restriction
  paid: number; // Meter or time limit
}

// Street cleaning ends, so whole blocks open up at once
export interface Sweep {
  ends: WeekTime;
  blockSides: number; // Where the stay fits after it
  suspendedFor: string | null; // The holiday that cancels it
}

export interface Spots {
  spots: Spot[]; // Nearest first
  arrivals: Arrival[];
}

// Curbs to park at for a week, or blocks to switch sides on
export type FindKind = "WEEK" | "SWAP";

export interface FindSweep {
  day: number; // 0 = Sunday ... 6 = Saturday
  startMinute: number;
  endMinute: number;
}

export interface FindInfo {
  sides: { side: string; sweeps: FindSweep[] }[];
  // While `side` is swept, park on the other side. Empty for a week-long spot
  swaps: {
    side: string;
    other: string;
    sweep: FindSweep;
    otherUntil: WeekTime; // When the other side is swept
    until: WeekTime; // When `side` is swept again
  }[];
}

export type Finds = FeatureCollection<MultiLineString, FindInfo & Point & { when: string }>;

async function get<T>(path: string, params: object, signal?: AbortSignal): Promise<T> {
  const query = new URLSearchParams(
    Object.entries(params).map(([key, value]): [string, string] => [key, String(value)]),
  );
  const response = await fetch(`${API_URL}${path}?${query}`, { signal });
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.json() as Promise<T>;
}

export function fetchNearby(
  point: Point,
  plan: Plan | null,
  signal?: AbortSignal,
): Promise<Nearby> {
  return get("/api/nearby", { ...point, ...plan }, signal);
}

export function fetchCurbs(
  box: Box,
  plan: Plan | null,
  signal?: AbortSignal,
): Promise<FeatureCollection> {
  return get("/api/curbs", { ...box, ...plan }, signal);
}

export function fetchLayer(
  kind: LayerKind,
  box: Box,
  plan: Plan | null,
  signal?: AbortSignal,
): Promise<FeatureCollection> {
  return get(`/api/layers/${kind}`, { ...box, ...plan }, signal);
}

// `near`: closer places come first
export function searchPlaces(
  text: string,
  near?: Point,
  signal?: AbortSignal,
): Promise<Destination[]> {
  return get("/api/search", { ...near, text }, signal);
}

export function fetchSpots(
  { latitude, longitude }: Point,
  radiusFeet: number,
  plan: Plan,
  afterCleaning: boolean, // Only curbs where street cleaning ends as the plan starts
  signal?: AbortSignal,
): Promise<Spots> {
  return get("/api/spots", { latitude, longitude, radiusFeet, afterCleaning, ...plan }, signal);
}

// When street cleaning ends nearby in the next 7 days
export function fetchSweeps(
  { latitude, longitude }: Point,
  radiusFeet: number,
  durationMinutes: number,
  signal?: AbortSignal,
): Promise<Sweep[]> {
  return get("/api/sweeps", { latitude, longitude, radiusFeet, durationMinutes }, signal);
}

// In the whole city
export function fetchFinds(kind: FindKind, signal?: AbortSignal): Promise<Finds> {
  return get(`/api/finds/${kind}`, {}, signal);
}
