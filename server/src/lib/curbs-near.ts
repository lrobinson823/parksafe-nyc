import type { CurbStretch, Prisma } from "../generated/prisma/client";
import type { LatLng } from "./coordinates";
import { boxAround, distanceFeet, type Box } from "./geo";
import { getSuspension } from "./cleaning-suspensions";
import { prisma } from "./prisma";
import { combineStatuses, toRuleInfo } from "./rule-info";
import { toNextDate, toNycDate, type Stay } from "./rule-status";
import { compareArrivals, findSpots, findSweeps, keepJustCleaned, type NearbyCurb } from "./spots";
import { feetFromPath } from "./street-map";

const MAX_STRETCHES = 10_000;
// From the middle of a wide avenue to its curb, plus room for an inexact tap
const MAX_TAP_FEET = 70;
// Stretches are found by their start, and few are longer than this
const MAX_STRETCH_FEET = 1_500;
const HYDRANT_TO_CURB_FEET = 12; // Hydrants stand on the sidewalk, close to the curb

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

// The curbs around a destination and a way to look up their rules. Only those where
// the signs at both ends agree, so a guess never sends anyone somewhere.
async function getCurbsAround(destination: LatLng, radiusFeet: number) {
  const box = boxAround(destination, radiusFeet + MAX_STRETCH_FEET);
  const [stretches, hydrants] = await Promise.all([
    prisma.curbStretch.findMany({ where: { ...startsIn(box), confirmed: true } }),
    prisma.place.findMany({
      where: {
        kind: "HYDRANT",
        latitude: { gte: box.south, lte: box.north },
        longitude: { gte: box.west, lte: box.east },
      },
      select: { latitude: true, longitude: true },
    }),
  ]);

  const curbs = stretches.flatMap((stretch): NearbyCurb[] => {
    const walkFeet = feetFromCurb(destination, stretch);
    if (walkFeet > radiusFeet) return [];
    const points = toLine(stretch);
    const [longitude, latitude] = points[Math.floor((points.length - 1) / 2)]!;
    const [nextLongitude, nextLatitude] = points[Math.floor((points.length - 1) / 2) + 1]!;
    const point = { latitude: (latitude + nextLatitude) / 2, longitude: (longitude + nextLongitude) / 2 };
    const lengthFeet = stretch.endFeet - stretch.startFeet;
    const close = hydrants.filter(
      (hydrant) =>
        distanceFeet(point, hydrant) <= lengthFeet + HYDRANT_TO_CURB_FEET &&
        feetFromCurb(hydrant, stretch) <= HYDRANT_TO_CURB_FEET,
    );
    return [
      {
        street: stretch.street,
        side: stretch.side,
        from: stretch.fromStreet,
        to: stretch.toStreet,
        ruleIds: stretch.ruleIds,
        lengthFeet,
        hydrants: close.length,
        walkFeet,
        point,
      },
    ];
  });

  const ids = [...new Set(curbs.flatMap(({ ruleIds }) => ruleIds))];
  const rules = await prisma.signRule.findMany({ where: { id: { in: ids } } });
  const getRulesFor = (time: Stay) => new Map(rules.map((rule) => [rule.id, toRuleInfo(rule, time)]));
  return { curbs, getRulesFor };
}

// Where to park around a destination, and what coming earlier or later would give.
// `afterCleaning`: only curbs where street cleaning ends as the stay starts
export async function getSpots(
  destination: LatLng,
  radiusFeet: number,
  stay: Stay,
  afterCleaning: boolean,
) {
  const { curbs, getRulesFor } = await getCurbsAround(destination, radiusFeet);
  const open = afterCleaning ? keepJustCleaned(curbs, stay.start, getRulesFor) : curbs;
  return {
    spots: findSpots(open, stay, getRulesFor),
    arrivals: compareArrivals(curbs, stay, getRulesFor),
  };
}

// When street cleaning ends nearby in the next 7 days. `suspendedFor`: the holiday
// that cancels it
export async function getSweeps(destination: LatLng, radiusFeet: number, minutes: number) {
  const { curbs, getRulesFor } = await getCurbsAround(destination, radiusFeet);
  const now = new Date();
  return findSweeps(curbs, minutes, getRulesFor).map((sweep) => ({
    ...sweep,
    suspendedFor: getSuspension(toNycDate(toNextDate(sweep.ends, now))),
  }));
}
