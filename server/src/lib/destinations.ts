// Turns what someone types into places they might be going to.

import { z } from "zod";
import { Prisma } from "../generated/prisma/client";
import { isInsideNyc } from "./boundary";
import type { LatLng } from "./coordinates";
import { distanceFeet, FEET_PER_DEGREE, longitudeScale } from "./geo";
import { prisma } from "./prisma";
import { toSearchText, toSearchWords, toTitleCase } from "./search-text";

// NYC Planning's free address search. Knows every address and some landmarks,
// but not intersections. https://geosearch.planninglabs.nyc
const ADDRESS_URL = "https://geosearch.planninglabs.nyc/v2/autocomplete";
const MAX_RESULTS = 8;
const ENOUGH_RESULTS = 2; // With fewer, maybe the words are misspelled
const MAX_STATIONS = 2;
const SAME_PLACE_FEET = 300;
const FEET_PER_MILE = 5_280;
// How many letters of a word can be wrong, at most one in three
const MAX_TYPOS = 3;
// How much to prefer common words: "restraunt" is closer to the misspelling
// "restaraunt" than to "restaurant"
const COMMON_WORD_BONUS = 0.3;

export interface Destination extends LatLng {
  name: string;
  area: string; // "Pizza restaurant, 7 Carmine St"
}

const addressesSchema = z.object({
  features: z.array(
    z.object({
      geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]) }),
      properties: z.object({
        name: z.string(),
        borough: z.string().optional(),
        neighbourhood: z.string().optional(),
      }),
    }),
  ),
});

async function findAddresses(text: string): Promise<Destination[]> {
  try {
    const url = `${ADDRESS_URL}?${new URLSearchParams({ text, size: String(MAX_RESULTS) })}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(4_000) });
    if (!response.ok) throw new Error(`Address search returned ${response.status}`);
    const { features } = addressesSchema.parse(await response.json());
    return features.map(({ geometry: { coordinates }, properties }) => ({
      name: toTitleCase(properties.name),
      area: [properties.neighbourhood, properties.borough].filter(Boolean).join(", "),
      longitude: coordinates[0],
      latitude: coordinates[1],
    }));
  } catch (error) {
    console.error("Address search failed", error); // Our own places still work
    return [];
  }
}

async function findStations(text: string, near: LatLng): Promise<Destination[]> {
  const words = toSearchWords(text);
  const stations = await prisma.place.findMany({ where: { kind: "SUBWAY_STATION" } });
  const seen = new Set<string>(); // Big stations are listed once per line
  return stations
    .filter(({ name }) => hasWords(name, words))
    .sort((a, b) => distanceFeet(a, near) - distanceFeet(b, near))
    .filter(({ name }) => !seen.has(name) && seen.add(name))
    .slice(0, MAX_STATIONS)
    .map(({ name, latitude, longitude }) => ({ name, area: "Subway station", latitude, longitude }));
}

function hasWords(name: string, words: string[]): boolean {
  const text = ` ${toSearchText(name)}`;
  return words.length > 0 && words.every((word) => text.includes(` ${word}`));
}

interface PlaceRow extends LatLng {
  name: string;
  category: string;
  address: string | null;
}

const toDestination = ({ name, category, address, latitude, longitude }: PlaceRow): Destination => {
  const kind = category.replaceAll("_", " ");
  return {
    name,
    area: [kind.charAt(0).toUpperCase() + kind.slice(1), address].filter(Boolean).join(", "),
    latitude,
    longitude,
  };
};

// Better matches and closer places first. Distance counts less the farther it
// is, so a famous name across town still beats a vague match around the corner.
async function findPlaces(text: string, near: LatLng): Promise<Destination[]> {
  const name = toSearchText(text);
  const words = toSearchWords(text);
  if (words.length === 0) return [];
  const kind = words.join(" ");
  const miles = Prisma.sql`sqrt(
    power(latitude - ${near.latitude}, 2) +
    power((longitude - ${near.longitude}) * ${longitudeScale(near.latitude)}, 2)
  ) * ${FEET_PER_DEGREE / FEET_PER_MILE}`;

  // Only letters, digits and spaces are left, so these are safe in LIKE
  const matches = words.map((word) => Prisma.sql`search_text LIKE ${`% ${word}%`}`);
  const rows = await prisma.$queryRaw<PlaceRow[]>`
    SELECT name, category, address, latitude, longitude
    FROM search_places
    WHERE ${Prisma.join(matches, " AND ")}
    ORDER BY
      ln(1 + ${miles})
      + CASE
          WHEN search_name = ${name} THEN 0
          WHEN replace(category, '_', ' ') LIKE ${`%${kind}%`} THEN 0.5
          WHEN search_name LIKE ${`${name}%`} THEN 2
          WHEN ' ' || search_name LIKE ${`% ${name}%`} THEN 3
          ELSE 3.5
        END
      + CASE WHEN is_service THEN 2 ELSE 0 END
    LIMIT ${MAX_RESULTS}`;
  return rows.map(toDestination);
}

// "startbucks" -> "starbucks". Prefers common words, and keeps words that have
// nothing close. null = nothing to correct
async function correctSpelling(text: string): Promise<string | null> {
  const typed = toSearchWords(text);
  const corrected = await Promise.all(
    typed.map(async (word) => {
      const maxTypos = Math.min(MAX_TYPOS, Math.floor(word.length / 3));
      const [best] = await prisma.$queryRaw<{ word: string }[]>`
        SELECT word
        FROM (
          SELECT word, count, levenshtein_less_equal(word, ${word}, ${maxTypos}::int) AS typos
          FROM search_words
          WHERE length(word) < 100 AND length(${word}) < 100
        ) AS words
        WHERE typos <= ${maxTypos}
        ORDER BY typos - ${COMMON_WORD_BONUS} * ln(count)
        LIMIT 1`;
      return best?.word ?? word;
    }),
  );
  const result = corrected.join(" ");
  return result === typed.join(" ") ? null : result;
}

export async function findDestinations(text: string, near: LatLng): Promise<Destination[]> {
  const results = await findExactly(text, near);
  if (results.length >= ENOUGH_RESULTS) return results;
  const corrected = await correctSpelling(text);
  if (!corrected) return results;
  return [...results, ...(await findExactly(corrected, near))].slice(0, MAX_RESULTS);
}

async function findExactly(text: string, near: LatLng): Promise<Destination[]> {
  const [places, stations, addresses] = await Promise.all([
    findPlaces(text, near),
    findStations(text, near),
    findAddresses(text),
  ]);
  // "200 w 72": a house number. Otherwise the address search only guesses, so
  // take just the names that have every word
  const isAddress = /^\d+\S*\s+\S/.test(text);
  const words = toSearchWords(text);
  const landmarks = addresses.filter(({ name }) => hasWords(name, words));
  const found = isAddress
    ? [...addresses, ...places]
    : [...stations, ...places.slice(0, MAX_RESULTS - stations.length - 1), ...landmarks, ...places];

  const results: Destination[] = [];
  for (const place of found) {
    const isRepeat = results.some(
      (other) =>
        toSearchText(other.name) === toSearchText(place.name) &&
        distanceFeet(other, place) < SAME_PLACE_FEET,
    );
    if (!isRepeat && isInsideNyc(place)) results.push(place);
  }
  return results.slice(0, MAX_RESULTS);
}
