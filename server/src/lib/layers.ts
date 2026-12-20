import type { LayerKind } from "../generated/prisma/enums";
import type { Box } from "./geo";
import { prisma } from "./prisma";
import { toNycDate } from "./rule-status";
import { segmentSources } from "./street-segments";

const MAX_FEATURES = 5_000;

// One layer inside a box, as GeoJSON. null = too many to send; zoom in first.
export async function getLayer(kind: LayerKind, box: Box, date: Date) {
  const features = kind in segmentSources ? await getSegments(kind, box, date) : await getPlaces(kind, box);
  return features.length > MAX_FEATURES ? null : { type: "FeatureCollection" as const, features };
}

async function getPlaces(kind: LayerKind, box: Box) {
  const places = await prisma.place.findMany({
    where: {
      kind,
      latitude: { gte: box.south, lte: box.north },
      longitude: { gte: box.west, lte: box.east },
    },
    take: MAX_FEATURES + 1,
  });
  return places.map(({ id, name, details, latitude, longitude }) => ({
    type: "Feature" as const,
    id,
    geometry: { type: "Point" as const, coordinates: [longitude, latitude] },
    properties: { name, details },
  }));
}

async function getSegments(kind: LayerKind, box: Box, date: Date) {
  const today = new Date(toNycDate(date));
  const segments = await prisma.streetSegment.findMany({
    where: {
      kind,
      minLatitude: { lte: box.north },
      maxLatitude: { gte: box.south },
      minLongitude: { lte: box.east },
      maxLongitude: { gte: box.west },
      ...(kind === "STREET_CLOSURE" && { startsOn: { lte: today }, endsOn: { gte: today } }),
    },
    take: MAX_FEATURES + 1,
  });
  return segments.map(({ id, street, details, startsOn, endsOn, lines }) => ({
    type: "Feature" as const,
    id,
    geometry: { type: "MultiLineString" as const, coordinates: lines },
    properties: {
      name: street,
      details: {
        ...(details as Record<string, unknown>),
        ...(startsOn && { startsOn: startsOn.toISOString().slice(0, 10) }),
        ...(endsOn && { endsOn: endsOn.toISOString().slice(0, 10) }),
      },
    },
  }));
}
