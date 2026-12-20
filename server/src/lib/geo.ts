import { z } from "zod";
import type { LatLng } from "./coordinates";

export const FEET_PER_DEGREE = 364_567; // Of latitude

export const boxSchema = z.object({
  west: z.coerce.number(),
  south: z.coerce.number(),
  east: z.coerce.number(),
  north: z.coerce.number(),
});
export type Box = z.infer<typeof boxSchema>;

// A degree of longitude gets shorter away from the equator.
export function longitudeScale(latitude: number): number {
  return Math.cos((latitude * Math.PI) / 180);
}

// Accurate to well under a foot at the scale of a few blocks
export function distanceFeet(a: LatLng, b: LatLng): number {
  const dy = a.latitude - b.latitude;
  const dx = (a.longitude - b.longitude) * longitudeScale(a.latitude);
  return Math.hypot(dx, dy) * FEET_PER_DEGREE;
}

export function boxAround({ latitude, longitude }: LatLng, radiusFeet: number): Box {
  const dy = radiusFeet / FEET_PER_DEGREE;
  const dx = dy / longitudeScale(latitude);
  return {
    west: longitude - dx,
    south: latitude - dy,
    east: longitude + dx,
    north: latitude + dy,
  };
}
