import type { FeatureCollection } from "geojson";
import type { Plan } from "./plan";

const API_URL = process.env.EXPO_PUBLIC_API_URL || "http://localhost:4000";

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

export interface Rule {
  text: string; // NYC's original wording
  category: SignCategory | null; // null = we couldn't read the sign
  periods: Period[];
  schoolDaysOnly: boolean;
  commercialOnly: boolean;
  limitMinutes: number | null;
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
}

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
