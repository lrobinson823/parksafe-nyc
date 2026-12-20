import type { CurbStretch, Prisma } from "../generated/prisma/client";
import type { LatLng } from "./coordinates";
import { boxAround, type Box } from "./geo";
import { prisma } from "./prisma";
import { combineStatuses, toRuleInfo } from "./rule-info";
import type { Stay } from "./rule-status";
import { feetFromPath } from "./street-map";

const MAX_STRETCHES = 10_000;
// From the middle of a wide avenue to its curb, plus room for an inexact tap
const MAX_TAP_FEET = 70;
// Stretches are found by their start, and few are longer than this
const MAX_STRETCH_FEET = 1_500;

function startsIn(box: Box): Prisma.CurbStretchWhereInput {
  return {
    startLatitude: { gte: box.south, lte: box.north },
    startLongitude: { gte: box.west, lte: box.east },
  };
}

async function getRules(stretches: CurbStretch[], stay: Stay) {
  const ids = [...new Set(stretches.flatMap(({ ruleIds }) => ruleIds))];
  const rules = await prisma.signRule.findMany({ where: { id: { in: ids } } });
  return new Map(rules.map((rule) => [rule.id, toRuleInfo(rule, stay)]));
}

// Every stretch in the box as map lines. null = too many; zoom in first.
export async function getCurbs(box: Box, stay: Stay) {
  const stretches = await prisma.curbStretch.findMany({
    where: startsIn(box),
    take: MAX_STRETCHES + 1,
  });
  if (stretches.length > MAX_STRETCHES) return null;
  const rules = await getRules(stretches, stay);
  return {
    type: "FeatureCollection" as const,
    features: stretches.map((stretch) => ({
      type: "Feature" as const,
      geometry: { type: "LineString" as const, coordinates: toLine(stretch) },
      properties: {
        status: combineStatuses(stretch.ruleIds.map((id) => rules.get(id)!)),
        confirmed: stretch.confirmed,
      },
    })),
  };
}

function toLine({ line }: CurbStretch): [number, number][] {
  const points: [number, number][] = [];
  for (let i = 0; i < line.length; i += 2) points.push([line[i]!, line[i + 1]!]);
  return points;
}

function feetFromCurb(point: LatLng, curb: CurbStretch): number {
  const points = toLine(curb).map(([longitude, latitude]) => ({ latitude, longitude }));
  return feetFromPath(point, points);
}

// The stretch of curb someone tapped, and what applies there. null = none close
export async function getCurbAt(point: LatLng, stay: Stay) {
  const stretches = await prisma.curbStretch.findMany({
    where: startsIn(boxAround(point, MAX_STRETCH_FEET)),
  });
  const [nearest] = stretches
    .map((stretch) => ({
      stretch,
      feet: feetFromCurb(point, stretch),
    }))
    .sort((a, b) => a.feet - b.feet);
  if (!nearest || nearest.feet > MAX_TAP_FEET) return null;

  const { stretch } = nearest;
  const rulesById = await getRules([stretch], stay);
  const rules = stretch.ruleIds.map((id) => rulesById.get(id)!);
  return {
    street: stretch.street,
    side: stretch.side,
    from: stretch.fromStreet,
    to: stretch.toStreet,
    status: combineStatuses(rules),
    confirmed: stretch.confirmed,
    rules,
    line: toLine(stretch),
  };
}
