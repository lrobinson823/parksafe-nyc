import { gzipSync } from "node:zlib";
import type { CurbStretch } from "../generated/prisma/client";
import { findSwaps, findWeekLong, toSweeps } from "./finds";
import type { Period } from "./parse-sign";
import { prisma } from "./prisma";

const KEEP_MS = 60 * 60 * 1_000; // Signs change rarely, and this takes a few seconds
let saved: { finds: ReturnType<typeof loadFinds>; until: number } | null = null;

// All curbs where street cleaning is the only rule, and the signs at both ends agree
async function loadCleanedCurbs() {
  const rules = await prisma.signRule.findMany({
    where: { category: "STREET_CLEANING", parseError: null },
  });
  const periods = new Map(rules.map(({ id, periods }) => [id, periods as unknown as Period[]]));
  const stretches = await prisma.$queryRaw<CurbStretch[]>`
    SELECT borough, street, from_street AS "fromStreet", to_street AS "toStreet", side,
           start_feet AS "startFeet", end_feet AS "endFeet", rule_ids AS "ruleIds", line
    FROM curb_stretches
    WHERE confirmed AND rule_ids <> '{}' AND rule_ids <@ ${[...periods.keys()]}::int[]`;
  return stretches.map((stretch) => ({
    ...stretch,
    sweeps: toSweeps(stretch.ruleIds.flatMap((id) => periods.get(id)!)),
  }));
}

async function loadFinds() {
  const curbs = await loadCleanedCurbs();
  // Several megabytes, so compressed once and kept that way
  const pack = (features: object[]) =>
    gzipSync(JSON.stringify({ type: "FeatureCollection", features }));
  return { WEEK: pack(findWeekLong(curbs)), SWAP: pack(findSwaps(curbs)) };
}

// For the whole city, as compressed GeoJSON
export async function getFinds(kind: "WEEK" | "SWAP"): Promise<Buffer> {
  if (!saved || saved.until < Date.now()) {
    const finds = loadFinds();
    saved = { finds, until: Date.now() + KEEP_MS };
    finds.catch(() => (saved = null)); // Try again next time
  }
  return (await saved.finds)[kind];
}
