import type { Prisma } from "../generated/prisma/client";
import type { SignCategory } from "../generated/prisma/enums";
import type { LatLng } from "./coordinates";
import { boxAround, distanceFeet, type Box } from "./geo";
import type { Period } from "./parse-sign";
import { prisma } from "./prisma";
import { getRuleStatus, toNycWeekTime, type RuleStatus, type WeekTime } from "./rule-status";

// What a pole's signs mean right now. "inactive" is not "you can park here":
// other signs, hydrants and temporary rules can still apply.
export type PoleStatus = "restricted" | "paid" | "unknown" | "inactive";

const MAX_SIGNS = 12_000;

const signSelect = {
  latitude: true,
  longitude: true,
  onStreet: true,
  fromStreet: true,
  toStreet: true,
  sideOfStreet: true,
  arrowDirection: true,
  rule: true,
} satisfies Prisma.SignSelect;
type SignWithRule = Prisma.SignGetPayload<{ select: typeof signSelect }>;

function inBox(box: Box): Prisma.SignWhereInput {
  return {
    latitude: { gte: box.south, lte: box.north },
    longitude: { gte: box.west, lte: box.east },
  };
}

function statusOf(rule: SignWithRule["rule"], now: WeekTime): RuleStatus | null {
  if (rule.parseError !== null) return null;
  return getRuleStatus(rule.periods as unknown as Period[], now);
}

// Meters and time limits still let you park, unless only trucks may.
function isParkable(rule: SignWithRule["rule"]): boolean {
  return (rule.category === "METERED" || rule.category === "TIME_LIMIT") && !rule.commercialOnly;
}

// The strictest sign wins. An unreadable sign beats a meter, because it might
// be a restriction.
export function combineStatuses(
  signs: { active: boolean | null; parkable: boolean }[],
): PoleStatus {
  if (signs.some(({ active, parkable }) => active && !parkable)) return "restricted";
  if (signs.some(({ active }) => active === null)) return "unknown";
  if (signs.some(({ active }) => active)) return "paid";
  return "inactive";
}

// Every pole in the box as map points. Signs at one spot share a pole.
export async function getPoles(box: Box, date: Date) {
  const signs = await prisma.sign.findMany({
    where: inBox(box),
    select: { latitude: true, longitude: true, rule: true },
    take: MAX_SIGNS + 1,
  });
  if (signs.length > MAX_SIGNS) return null;

  const now = toNycWeekTime(date);
  const poles = new Map<string, { coordinates: number[]; signs: { active: boolean | null; parkable: boolean }[] }>();
  for (const { latitude, longitude, rule } of signs) {
    const key = `${latitude},${longitude}`;
    const pole = poles.get(key) ?? { coordinates: [longitude!, latitude!], signs: [] };
    pole.signs.push({ active: statusOf(rule, now)?.active ?? null, parkable: isParkable(rule) });
    poles.set(key, pole);
  }
  return {
    type: "FeatureCollection" as const,
    features: [...poles.values()].map((pole) => ({
      type: "Feature" as const,
      geometry: { type: "Point" as const, coordinates: pole.coordinates },
      properties: { status: combineStatuses(pole.signs) },
    })),
  };
}

interface NearbyRule extends RuleStatusOrUnknown {
  text: string;
  category: SignCategory | null;
  schoolDaysOnly: boolean;
  commercialOnly: boolean;
  limitMinutes: number | null;
  periods: Period[];
  distanceFeet: number;
}
interface RuleStatusOrUnknown {
  active: boolean | null; // null = we couldn't read the sign
  changesAt: WeekTime | null;
}

// The rules posted near a point, grouped by side of the street, nearest first.
export async function getSignsNear(point: LatLng, radiusFeet: number, date: Date) {
  const signs = await prisma.sign.findMany({
    where: inBox(boxAround(point, radiusFeet)),
    select: signSelect,
  });
  const now = toNycWeekTime(date);
  const nearestFirst = signs
    .map((sign) => ({
      ...sign,
      feet: distanceFeet(point, { latitude: sign.latitude!, longitude: sign.longitude! }),
    }))
    .filter(({ feet }) => feet <= radiusFeet)
    .sort((a, b) => a.feet - b.feet);

  const sides = new Map<
    string,
    { street: string; side: string; from: string; to: string; rules: Map<string, NearbyRule> }
  >();
  for (const sign of nearestFirst) {
    // NYC lists some blocks in both directions, so sort the cross streets
    const crossStreets = [sign.fromStreet, sign.toStreet].sort().join("|");
    const key = [sign.onStreet, sign.sideOfStreet, crossStreets].join("|");
    const side = sides.get(key) ?? {
      street: sign.onStreet,
      side: sign.sideOfStreet,
      from: sign.fromStreet,
      to: sign.toStreet,
      rules: new Map<string, NearbyRule>(),
    };
    sides.set(key, side);

    // The same rule repeats along a block, sometimes only with another arrow
    const { rule } = sign;
    const ruleKey = rule.parseError
      ? rule.description
      : JSON.stringify([rule.category, rule.periods, rule.schoolDaysOnly, rule.commercialOnly, rule.limitMinutes]);
    if (side.rules.has(ruleKey)) continue;
    const status = statusOf(rule, now);
    side.rules.set(ruleKey, {
      text: rule.description,
      category: rule.category,
      schoolDaysOnly: rule.schoolDaysOnly,
      commercialOnly: rule.commercialOnly,
      limitMinutes: rule.limitMinutes,
      periods: rule.periods as unknown as Period[],
      active: status?.active ?? null,
      changesAt: status?.changesAt ?? null,
      distanceFeet: Math.round(sign.feet),
    });
  }
  return [...sides.values()].map((side) => ({ ...side, rules: [...side.rules.values()] }));
}

// The nearest hydrant, since parking within 15 feet of one is illegal.
export async function getNearestHydrantFeet(
  point: LatLng,
  radiusFeet: number,
): Promise<number | null> {
  const box = boxAround(point, radiusFeet);
  const hydrants = await prisma.place.findMany({
    where: {
      kind: "HYDRANT",
      latitude: { gte: box.south, lte: box.north },
      longitude: { gte: box.west, lte: box.east },
    },
    select: { latitude: true, longitude: true },
  });
  const nearest = Math.min(...hydrants.map((hydrant) => distanceFeet(point, hydrant)));
  return nearest <= radiusFeet ? Math.round(nearest) : null;
}
