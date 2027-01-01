// Which neighborhood a point is in, to tell apart places with the same name.
// From NYC Planning's 262 Neighborhood Tabulation Areas, downloaded on the
// first search and kept in memory: https://data.cityofnewyork.us/d/9nt8-h7nd

import { z } from "zod";
import { isInsidePolygon } from "./boundary";
import type { LatLng } from "./coordinates";

const URL =
  "https://data.cityofnewyork.us/resource/9nt8-h7nd.geojson?$limit=1000";
const RETRY_AFTER_MS = 10 * 60_000; // After a failed download

const ring = z.array(z.tuple([z.number(), z.number()]).rest(z.number()));
const geojsonSchema = z.object({
  features: z.array(
    z.object({
      properties: z.object({ ntaname: z.string(), boroname: z.string() }),
      geometry: z.object({
        type: z.literal("MultiPolygon"),
        coordinates: z.array(z.array(ring)),
      }),
    }),
  ),
});

export interface Neighborhood {
  name: string; // "Greenwich Village"
  borough: string; // "Manhattan"
  polygons: [number, number][][][];
  box: [west: number, south: number, east: number, north: number];
}

let loading: Promise<Neighborhood[]> | null = null;
let failedAt = 0;

async function download(): Promise<Neighborhood[]> {
  const response = await fetch(URL, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok)
    throw new Error(`Neighborhoods returned ${response.status}`);
  const { features } = geojsonSchema.parse(await response.json());
  return features.map(({ properties, geometry }) =>
    toNeighborhood(
      properties.ntaname,
      properties.boroname,
      geometry.coordinates as [number, number][][][],
    ),
  );
}

export function toNeighborhood(
  name: string,
  borough: string,
  polygons: [number, number][][][],
): Neighborhood {
  const box: Neighborhood["box"] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [longitude, latitude] of polygons.flat(2)) {
    box[0] = Math.min(box[0], longitude);
    box[1] = Math.min(box[1], latitude);
    box[2] = Math.max(box[2], longitude);
    box[3] = Math.max(box[3], latitude);
  }
  return { name, borough, polygons, box };
}

// null while downloading or if the download failed: search works without it
export async function getNeighborhoods(): Promise<Neighborhood[] | null> {
  if (!loading && Date.now() - failedAt > RETRY_AFTER_MS) {
    loading = download().catch((error: unknown) => {
      console.error("Neighborhoods failed", error);
      failedAt = Date.now();
      loading = null;
      return [];
    });
  }
  const neighborhoods = await loading;
  return neighborhoods?.length ? neighborhoods : null;
}

export function findNeighborhood(
  neighborhoods: Neighborhood[],
  point: LatLng,
): Neighborhood | null {
  const { latitude, longitude } = point;
  return (
    neighborhoods.find(
      ({ box: [west, south, east, north], polygons }) =>
        longitude >= west &&
        longitude <= east &&
        latitude >= south &&
        latitude <= north &&
        polygons.some((rings) => isInsidePolygon(rings, point)),
    ) ?? null
  );
}
