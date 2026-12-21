import { z } from "zod";
import type { LatLng } from "./coordinates";
import { distanceFeet } from "./geo";
import { toSearchText, toTitleCase } from "./search-text";

// The Health Department's inspections: every restaurant with a permit, official
// but without much detail. https://data.cityofnewyork.us/d/43nn-pn8j
const INSPECTIONS_URL = "https://data.cityofnewyork.us/resource/43nn-pn8j.json";
const MAX_ROWS = 50_000; // The most one request returns. There are about 30,000
const SAME_PLACE_FEET = 300;
const COMMON_WORDS = new Set(["the", "new", "york", "restaurant", "and", "inc", "llc", "corp"]);

const rowSchema = z.object({
  dba: z.string(), // "Doing business as": the name on the door
  building: z.string().optional(),
  street: z.string().optional(),
  cuisine_description: z.string().optional(),
  latitude: z.coerce.number(),
  longitude: z.coerce.number(),
});

export interface Restaurant extends LatLng {
  name: string;
  address: string;
  cuisine: string;
}

export async function fetchRestaurants(): Promise<Restaurant[]> {
  const columns = "camis,dba,building,street,cuisine_description,latitude,longitude";
  const params = new URLSearchParams({
    $select: columns,
    $group: columns, // One row per restaurant instead of per violation
    $where: "dba is not null and latitude > 0", // 0 = no position
    $limit: String(MAX_ROWS),
  });
  const response = await fetch(`${INSPECTIONS_URL}?${params}`, {
    headers: process.env.SOCRATA_APP_TOKEN ? { "X-App-Token": process.env.SOCRATA_APP_TOKEN } : {},
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error(`Restaurant inspections returned ${response.status}`);
  const rows = z.array(rowSchema).parse(await response.json());
  if (rows.length === 0 || rows.length === MAX_ROWS) {
    throw new Error(`Unexpected number of restaurants: ${rows.length}`);
  }
  return rows.map((row) => ({
    name: toTitleCase(row.dba),
    address: toTitleCase([row.building, row.street].filter(Boolean).join(" ")),
    cuisine: row.cuisine_description ?? "",
    latitude: row.latitude,
    longitude: row.longitude,
  }));
}

// The restaurants that aren't among the places yet. The same restaurant is often
// spelled differently, so one telling word in common is enough.
export function findMissing<Place extends LatLng & { name: string }>(
  restaurants: Restaurant[],
  places: Place[],
): Restaurant[] {
  const byWord = new Map<string, Place[]>();
  for (const place of places) {
    for (const word of new Set(toSearchText(place.name).split(" "))) {
      const others = byWord.get(word);
      if (others) others.push(place);
      else byWord.set(word, [place]);
    }
  }
  return restaurants.filter((restaurant) => {
    const words = toSearchText(restaurant.name).split(" ");
    const word = words.find((word) => word.length > 2 && !COMMON_WORDS.has(word)) ?? words[0]!;
    return !byWord
      .get(word)
      ?.some((place) => distanceFeet(place, restaurant) < SAME_PLACE_FEET);
  });
}
