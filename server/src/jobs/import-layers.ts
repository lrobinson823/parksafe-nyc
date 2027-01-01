// Replaces our copy of the map layers (transit, meters, bus lanes, closures...)
// with the latest ones. Run with: npm run import:layers
// Only some of them: npm run import:layers -- GAS_STATION EV_CHARGER

import type { LayerKind } from "../generated/prisma/enums";
import type { Prisma } from "../generated/prisma/client";
import { isInsideNyc } from "../lib/boundary";
import { placeSources } from "../lib/places";
import { prisma } from "../lib/prisma";
import { segmentSources } from "../lib/street-segments";

const BATCH_SIZE = 5_000;
// Same idea as the sign import: if a layer shrinks this much, keep the old data.
const MIN_SIZE_VS_LAST_RUN = 0.9;
// Closures come and go every day, so big changes are normal.
const MIN_CLOSURES_VS_LAST_RUN = 0.5;

// Swaps one layer's rows in a single transaction: the app sees the old data
// until the new data is complete.
async function replaceLayer<Row>(
  kind: LayerKind,
  rows: Row[],
  deleteOld: (tx: Prisma.TransactionClient) => Promise<unknown>,
  insert: (tx: Prisma.TransactionClient, batch: Row[]) => Promise<unknown>,
): Promise<void> {
  const lastRun = await prisma.layerImportRun.findFirst({
    where: { kind },
    orderBy: { id: "desc" },
  });
  const lastCount = lastRun?.rowCount ?? 0;
  const minShare = kind === "STREET_CLOSURE" ? MIN_CLOSURES_VS_LAST_RUN : MIN_SIZE_VS_LAST_RUN;
  if (rows.length === 0 || rows.length < lastCount * minShare) {
    throw new Error(`Only ${rows.length} rows; the last import had ${lastCount}`);
  }

  await prisma.$transaction(
    async (tx) => {
      await deleteOld(tx);
      for (let i = 0; i < rows.length; i += BATCH_SIZE) {
        await insert(tx, rows.slice(i, i + BATCH_SIZE));
      }
      await tx.layerImportRun.create({ data: { kind, rowCount: rows.length } });
    },
    { maxWait: 60_000, timeout: 20 * 60_000 },
  );
}

async function importPlaces(kind: keyof typeof placeSources): Promise<string> {
  const all = await placeSources[kind]();
  const places = all.filter(isInsideNyc);
  await replaceLayer(
    kind,
    places,
    (tx) => tx.place.deleteMany({ where: { kind } }),
    (tx, data) => tx.place.createMany({ data }),
  );
  return `${places.length} imported, ${all.length - places.length} outside NYC skipped`;
}

async function importSegments(kind: keyof typeof segmentSources): Promise<string> {
  const segments = await segmentSources[kind]();
  await replaceLayer(
    kind,
    segments,
    (tx) => tx.streetSegment.deleteMany({ where: { kind } }),
    (tx, data) => tx.streetSegment.createMany({ data }),
  );
  return `${segments.length} imported`;
}

// One broken source doesn't stop the others.
async function run(kind: LayerKind, job: Promise<string>): Promise<void> {
  try {
    console.log(`${kind}: ${await job}`);
  } catch (error) {
    console.error(`${kind}: failed; its existing data was not changed.`, error);
    process.exitCode = 1;
  }
}

async function main(): Promise<void> {
  const placeKinds = Object.keys(placeSources) as (keyof typeof placeSources)[];
  const segmentKinds = Object.keys(segmentSources) as (keyof typeof segmentSources)[];
  const chosen = process.argv.slice(2);
  const unknown = chosen.filter((kind) => !(kind in placeSources) && !(kind in segmentSources));
  if (unknown.length > 0) throw new Error(`Unknown layers: ${unknown.join(", ")}`);
  const isChosen = (kind: LayerKind) => chosen.length === 0 || chosen.includes(kind);
  await Promise.all([
    ...placeKinds.filter(isChosen).map((kind) => run(kind, importPlaces(kind))),
    ...segmentKinds.filter(isChosen).map((kind) => run(kind, importSegments(kind))),
  ]);
  await prisma.$disconnect();
}

void main();
