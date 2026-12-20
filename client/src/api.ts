import type { FeatureCollection } from "geojson";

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
  active: boolean | null;
  changesAt: { day: number; minute: number } | null;
  distanceFeet: number;
}

export interface StreetSide {
  street: string;
  side: string;
  from: string;
  to: string;
  rules: Rule[];
}

export interface Nearby {
  insideNyc: boolean;
  sides: StreetSide[];
  hydrantFeet: number | null;
  updatedAt: string | null;
}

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

export function fetchNearby(point: Point, signal?: AbortSignal): Promise<Nearby> {
  return get("/api/nearby", point, signal);
}

export function fetchPoles(box: Box, signal?: AbortSignal): Promise<FeatureCollection> {
  return get("/api/poles", box, signal);
}

export function fetchLayer(
  kind: LayerKind,
  box: Box,
  signal?: AbortSignal,
): Promise<FeatureCollection> {
  return get(`/api/layers/${kind}`, box, signal);
}
