import { DuckDBInstance } from "@duckdb/node-api";
import { z } from "zod";
import boundary from "../data/nyc-boundary.json";
import type { LatLng } from "./coordinates";
import { distanceFeet } from "./geo";

// Overture Maps: free, open data about businesses and other places, with a new
// release every month. https://docs.overturemaps.org/guides/places/
// The files are Parquet on public storage. DuckDB reads only the part we need.
const CATALOG_URL = "https://stac.overturemaps.org/catalog.json";
const BUCKET = "s3://overturemaps-us-west-2/release";
// Below this, many names are spam or don't exist
const MIN_CONFIDENCE = 0.6;

// Cash machines, chargers and offices are sometimes filed as gas stations
const NOT_GAS_STATION =
  "basic_category = 'gas_station' AND regexp_matches(names.primary, '\\b(ATM|charging|building)\\b', 'i')";

const placeSchema = z.object({
  name: z.string(),
  category: z.string(), // The exact kind: "pizza_restaurant"
  // From broad to exact: ["food_and_drink", "restaurant", "pizza_restaurant"]
  categories: z.array(z.string()),
  brand: z.string().nullable(),
  address: z.string().nullable(),
  locality: z.string().nullable(), // "Brooklyn"
  phone: z.string().nullable(),
  id: z.string(),
  confidence: z.number(),
  latitude: z.number(),
  longitude: z.number(),
});
export type OverturePlace = z.infer<typeof placeSchema>;

// Open places in a box around the city, the most certain ones first. `where`
// narrows them down further, as SQL.
export async function fetchOverturePlaces(where = "true"): Promise<OverturePlace[]> {
  const response = await fetch(CATALOG_URL, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Overture's catalog returned ${response.status}`);
  const { latest } = z
    .object({ latest: z.string().regex(/^[\d.-]+$/) })
    .parse(await response.json());

  const corners = boundary.coordinates.flat(2) as [number, number][];
  let [west, south, east, north] = [180, 90, -180, -90];
  for (const [longitude, latitude] of corners) {
    west = Math.min(west, longitude);
    east = Math.max(east, longitude);
    south = Math.min(south, latitude);
    north = Math.max(north, latitude);
  }

  const instance = await DuckDBInstance.create(":memory:");
  const database = await instance.connect();
  try {
    await database.run("INSTALL httpfs; LOAD httpfs; SET s3_region = 'us-west-2'");
    const result = await database.runAndReadAll(`
      SELECT
        names.primary AS name,
        taxonomy.primary AS category,
        taxonomy.hierarchy AS categories,
        brand.names.primary AS brand,
        addresses[1].freeform AS address,
        addresses[1].locality AS locality,
        phones[1] AS phone,
        id,
        confidence,
        bbox.ymin AS latitude,
        bbox.xmin AS longitude
      FROM read_parquet('${BUCKET}/${latest}/theme=places/type=place/*')
      WHERE bbox.xmin BETWEEN ${west} AND ${east}
        AND bbox.ymin BETWEEN ${south} AND ${north}
        AND confidence >= ${MIN_CONFIDENCE}
        AND coalesce(operating_status, 'open') = 'open'
        AND trim(names.primary) != ''
        AND taxonomy.primary IS NOT NULL
        AND NOT coalesce(${NOT_GAS_STATION}, false)
        AND (${where})
      ORDER BY confidence DESC, id`);
    return z.array(placeSchema).parse(result.getRowObjectsJson());
  } finally {
    database.closeSync();
    instance.closeSync();
  }
}

// Drops places that are close to an earlier one with the same key: the same
// place, listed twice.
export function dropRepeats<Place extends LatLng>(
  places: Place[],
  feet: number,
  getKey: (place: Place) => string,
): Place[] {
  const kept = new Map<string, Place[]>();
  return places.filter((place) => {
    const key = getKey(place);
    const others = kept.get(key) ?? [];
    if (others.some((other) => distanceFeet(place, other) < feet)) return false;
    kept.set(key, [...others, place]);
    return true;
  });
}
