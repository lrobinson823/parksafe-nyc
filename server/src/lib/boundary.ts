import boundary from "../data/nyc-boundary.json";
import type { LatLng } from "./coordinates";

// The five boroughs including their water, from NYC's Borough Boundaries
// (https://data.cityofnewyork.us/d/wh2p-dxnf), downloaded 2026-12-19.
// GeoJSON order: polygons > rings > [longitude, latitude].
const polygons = boundary.coordinates as [number, number][][][];

// Ray casting: a point is inside if a line drawn from it crosses the edges an
// odd number of times. Counting holes as edges too handles them correctly.
export function isInsidePolygon(rings: [number, number][][], { latitude, longitude }: LatLng): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x1, y1] = ring[i]!;
      const [x2, y2] = ring[j]!;
      const crosses =
        y1 > latitude !== y2 > latitude &&
        longitude < ((x2 - x1) * (latitude - y1)) / (y2 - y1) + x1;
      if (crosses) inside = !inside;
    }
  }
  return inside;
}

export function isInsideNyc(point: LatLng): boolean {
  return polygons.some((rings) => isInsidePolygon(rings, point));
}
