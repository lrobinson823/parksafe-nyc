import type { LatLng } from "./coordinates";
import { boxAround, distanceFeet, type Box } from "./geo";
import { prisma } from "./prisma";
import { getRuleKey, toRuleInfo, type RuleInfo } from "./rule-info";
import type { Stay } from "./rule-status";

function inBox(box: Box) {
  return {
    latitude: { gte: box.south, lte: box.north },
    longitude: { gte: box.west, lte: box.east },
  };
}

// The rules posted near a point, grouped by side of the street, nearest first.
export async function getSignsNear(point: LatLng, radiusFeet: number, stay: Stay) {
  const signs = await prisma.sign.findMany({
    where: inBox(boxAround(point, radiusFeet)),
    include: { rule: true },
  });
  const nearestFirst = signs
    .map((sign) => ({
      ...sign,
      feet: distanceFeet(point, { latitude: sign.latitude!, longitude: sign.longitude! }),
    }))
    .filter(({ feet }) => feet <= radiusFeet)
    .sort((a, b) => a.feet - b.feet);

  const sides = new Map<
    string,
    { street: string; side: string; from: string; to: string; rules: Map<string, RuleInfo> }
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
      rules: new Map<string, RuleInfo>(),
    };
    sides.set(key, side);
    // The same rule repeats along a block
    const ruleKey = getRuleKey(sign.rule);
    if (!side.rules.has(ruleKey)) side.rules.set(ruleKey, toRuleInfo(sign.rule, stay));
  }
  return [...sides.values()].map((side) => ({ ...side, rules: [...side.rules.values()] }));
}

// The nearest hydrant, since parking within 15 feet of one is illegal.
export async function getNearestHydrantFeet(
  point: LatLng,
  radiusFeet: number,
): Promise<number | null> {
  const hydrants = await prisma.place.findMany({
    where: { kind: "HYDRANT", ...inBox(boxAround(point, radiusFeet)) },
    select: { latitude: true, longitude: true },
  });
  const nearest = Math.min(...hydrants.map((hydrant) => distanceFeet(point, hydrant)));
  return nearest <= radiusFeet ? Math.round(nearest) : null;
}
