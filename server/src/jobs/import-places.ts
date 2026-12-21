// Replaces our copy of the places people can search for (restaurants, shops,
// landmarks...) with the latest ones. Run with: npm run import:places

import type { Prisma } from "../generated/prisma/client";
import { isInsideNyc } from "../lib/boundary";
import { dropRepeats, fetchOverturePlaces, type OverturePlace } from "../lib/overture";
import { prisma } from "../lib/prisma";
import { fetchRestaurants, findMissing, type Restaurant } from "../lib/restaurants";
import { toSearchText } from "../lib/search-text";

const BATCH_SIZE = 5_000;
// If the list shrinks this much, something is wrong: keep the old data
const MIN_SIZE_VS_LAST_RUN = 0.9;
const SAME_PLACE_FEET = 300;
const SERVICE_KINDS = ["services_and_business", "health_care"];

const MIN_WORD_COUNT = 3; // Rarer words are often misspelled themselves

// Leave out what only a register of companies knows: mostly offices and paper
// companies that nobody drives to
const WHERE =
  "len(list_filter(sources, lambda s: s.dataset NOT LIKE 'Overture%' AND s.dataset != 'BrightQuery')) > 0";

function toRow(place: OverturePlace): Prisma.SearchPlaceCreateManyInput {
  const { name, category, categories, address, locality, latitude, longitude } = place;
  const searchName = toSearchText(name);
  const words = [name, ...categories.slice(1), category, address, locality].filter(Boolean);
  return {
    name,
    category,
    address: address || null,
    isService: SERVICE_KINDS.includes(categories[0] ?? ""),
    latitude,
    longitude,
    searchName,
    searchText: ` ${toSearchText(words.join(" "))}`,
  };
}

function toRestaurantRow(restaurant: Restaurant): Prisma.SearchPlaceCreateManyInput {
  const { name, address, cuisine, latitude, longitude } = restaurant;
  return {
    name,
    category: "restaurant",
    address: address || null,
    isService: false,
    latitude,
    longitude,
    searchName: toSearchText(name),
    searchText: ` ${toSearchText([name, "restaurant", cuisine, address].join(" "))}`,
  };
}

// Every word in use and how often, to correct misspelled searches
function countWords(rows: Prisma.SearchPlaceCreateManyInput[]) {
  const counts = new Map<string, number>();
  for (const { searchText } of rows) {
    for (const word of new Set(searchText.trim().split(" "))) {
      if (!/\d/.test(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
    }
  }
  return [...counts]
    .filter(([, count]) => count >= MIN_WORD_COUNT)
    .map(([word, count]) => ({ word, count }));
}

async function main(): Promise<void> {
  const [found, inspected] = await Promise.all([fetchOverturePlaces(WHERE), fetchRestaurants()]);
  const places = dropRepeats(found.filter(isInsideNyc), SAME_PLACE_FEET, ({ name }) =>
    toSearchText(name),
  );
  const missing = findMissing(inspected.filter(isInsideNyc), places);
  const rows = [...places.map(toRow), ...missing.map(toRestaurantRow)].filter(
    ({ searchName }) => searchName,
  );
  const words = countWords(rows);

  const lastCount = await prisma.searchPlace.count();
  if (rows.length === 0 || rows.length < lastCount * MIN_SIZE_VS_LAST_RUN) {
    throw new Error(`Only ${rows.length} places; we had ${lastCount}`);
  }
  // In one transaction: the app sees the old data until the new data is complete
  await prisma.$transaction(
    async (tx) => {
      await tx.searchPlace.deleteMany();
      await tx.searchWord.deleteMany();
      for (let i = 0; i < rows.length; i += BATCH_SIZE) {
        await tx.searchPlace.createMany({ data: rows.slice(i, i + BATCH_SIZE) });
      }
      for (let i = 0; i < words.length; i += BATCH_SIZE) {
        await tx.searchWord.createMany({ data: words.slice(i, i + BATCH_SIZE) });
      }
    },
    { maxWait: 60_000, timeout: 10 * 60_000 },
  );
  console.log(
    `${rows.length} places imported, ${missing.length} of them from restaurant inspections; ${words.length} words`,
  );
}

main()
  .catch((error: unknown) => {
    console.error("Failed; the existing places were not changed.", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
