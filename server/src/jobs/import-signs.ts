// Replaces our copy of NYC's parking signs with the latest one.
// Run with: npm run import:signs

import { Prisma } from "../generated/prisma/client";
import { fetchStreetMap } from "../lib/centerlines";
import { statePlaneToLatLng } from "../lib/coordinates";
import { buildCurb } from "../lib/curb-blocks";
import { fetchAllSigns, type SignRow } from "../lib/nyc-signs";
import { fetchCurbMap } from "../lib/surveyed-curbs";
import { parseSign } from "../lib/parse-sign";
import { prisma } from "../lib/prisma";
import { getRuleKey } from "../lib/rule-info";

const BATCH_SIZE = 5_000;
// Stop if the data shrinks or the parser fails more than this: something has
// probably changed on NYC's side, and yesterday's data is better than bad data.
const MIN_SIZE_VS_LAST_RUN = 0.9;
const MAX_UNPARSED_SHARE = 0.05;
const MAX_UNPLACED_SHARE = 0.15; // Sides of blocks we can't put on the map
const UNPARSED_TEXTS_SHOWN = 10;

// null for signs that aren't parking rules, like bus route panels
function toRuleRecord(description: string): Prisma.SignRuleCreateManyInput | null {
  const result = parseSign(description);
  if (!result.ok) return { description, parseError: result.error };
  if (!result.rule) return null;
  const { periods, season } = result.rule;
  return {
    description,
    ...result.rule,
    periods: periods.map((period) => ({ ...period })),
    season: season ? { from: { ...season.from }, to: { ...season.to } } : Prisma.DbNull,
  };
}

function toSignRecord(row: SignRow, ruleId: number) {
  const hasPoint = row.sign_x_coord !== undefined && row.sign_y_coord !== undefined;
  const point = hasPoint ? statePlaneToLatLng(row.sign_x_coord!, row.sign_y_coord!) : null;
  return {
    ruleId,
    orderNumber: row.order_number,
    signCode: row.sign_code,
    borough: row.borough,
    onStreet: row.on_street,
    onStreetSuffix: row.on_street_suffix,
    fromStreet: row.from_street,
    toStreet: row.to_street,
    sideOfStreet: row.side_of_street,
    distanceFeet: row.distance_from_intersection,
    arrowDirection: row.arrow_direction,
    latitude: point?.latitude,
    longitude: point?.longitude,
  };
}

async function importSigns(): Promise<void> {
  const [allRows, streetMap, curbMap] = await Promise.all([
    fetchAllSigns(),
    fetchStreetMap(),
    fetchCurbMap(),
  ]);

  // Parse each distinct text once
  const rules = [...new Set(allRows.map((row) => row.sign_description))]
    .map(toRuleRecord)
    .filter((rule) => rule !== null);
  const ruleTexts = new Set(rules.map((rule) => rule.description));
  const rows = allRows.filter((row) => ruleTexts.has(row.sign_description));

  const unparsed = new Map<string, number>();
  for (const rule of rules) if (rule.parseError) unparsed.set(rule.description, 0);
  for (const { sign_description: text } of rows) {
    const count = unparsed.get(text);
    if (count !== undefined) unparsed.set(text, count + 1);
  }
  const unparsedCount = [...unparsed.values()].reduce((sum, count) => sum + count, 0);

  // Safety checks, before touching the existing data
  const lastRun = await prisma.importRun.findFirst({ orderBy: { id: "desc" } });
  if (rows.length === 0 || rows.length < (lastRun?.signCount ?? 0) * MIN_SIZE_VS_LAST_RUN) {
    throw new Error(`Only ${rows.length} signs; the last import had ${lastRun?.signCount ?? 0}`);
  }
  if (unparsedCount > rows.length * MAX_UNPARSED_SHARE) {
    throw new Error(`${unparsedCount} of ${rows.length} signs could not be parsed`);
  }

  // One transaction: the app sees the old data until the new data is complete,
  // and any error puts everything back.
  await prisma.$transaction(
    async (tx) => {
      await tx.curbStretch.deleteMany();
      await tx.sign.deleteMany();
      await tx.signRule.deleteMany();
      const savedRules = await tx.signRule.createManyAndReturn({
        data: rules,
      });
      const ruleIds = new Map(savedRules.map((rule) => [rule.description, rule.id]));

      const signs = rows.map((row) => toSignRecord(row, ruleIds.get(row.sign_description)!));
      for (let i = 0; i < signs.length; i += BATCH_SIZE) {
        await tx.sign.createMany({ data: signs.slice(i, i + BATCH_SIZE) });
      }

      const curb = buildCurb(
        signs,
        savedRules.map((rule) => ({ ...rule, sameAs: getRuleKey(rule) })),
        streetMap,
        curbMap,
      );
      if (curb.unplacedSides > curb.sideCount * MAX_UNPLACED_SHARE) {
        throw new Error(`${curb.unplacedSides} of ${curb.sideCount} block sides can't be placed`);
      }
      for (let i = 0; i < curb.records.length; i += BATCH_SIZE) {
        await tx.curbStretch.createMany({ data: curb.records.slice(i, i + BATCH_SIZE) });
      }
      console.log(`Built ${curb.records.length} curb stretches`);
      console.log(`Placed ${curb.sidesOnStreetMap} block sides along the street map`);
      console.log(`Drew ${curb.sidesOnSurveyedCurb} block sides on the surveyed curb`);
      console.log(`${curb.unplacedSides} of ${curb.sideCount} block sides can't be placed`);
      await tx.importRun.create({ data: { signCount: rows.length, unparsedCount } });
    },
    { maxWait: 60_000, timeout: 20 * 60_000 },
  );

  console.log(`Skipped ${allRows.length - rows.length} signs that aren't parking rules`);
  console.log(`Imported ${rows.length} signs using ${rules.length} distinct texts`);
  console.log(`${unparsedCount} signs (${unparsed.size} texts) could not be parsed. Most common:`);
  const mostCommon = [...unparsed].sort((a, b) => b[1] - a[1]).slice(0, UNPARSED_TEXTS_SHOWN);
  for (const [text, count] of mostCommon) console.log(`  ${count} x ${text}`);
}

async function main(): Promise<void> {
  try {
    await importSigns();
  } catch (error) {
    console.error("Import failed; the existing data was not changed.", error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

void main();
