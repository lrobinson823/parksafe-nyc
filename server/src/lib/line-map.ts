import type { LatLng } from "./coordinates";
import { FEET_PER_DEGREE, longitudeScale } from "./geo";

const CELL_DEGREES = 0.0005; // About 180 by 140 feet
const CELLS_PER_ROW = 1_000_000;

export interface Vector {
  north: number;
  east: number;
}

// How many feet `to` is north and east of `from`
export function offsetFeet(from: LatLng, to: LatLng): Vector {
  return {
    north: (to.latitude - from.latitude) * FEET_PER_DEGREE,
    east: (to.longitude - from.longitude) * longitudeScale(from.latitude) * FEET_PER_DEGREE,
  };
}

export function moveFeet(point: LatLng, { north, east }: Vector, feet: number): LatLng {
  return {
    latitude: point.latitude + (north * feet) / FEET_PER_DEGREE,
    longitude:
      point.longitude + (east * feet) / (longitudeScale(point.latitude) * FEET_PER_DEGREE),
  };
}

// All lines of one kind in the city (curbs or streets), in a grid so nearby ones
// are quick to find
export class LineMap {
  private segments: [LatLng, LatLng][] = [];
  private cells = new Map<number, number[]>();

  constructor(lines: LatLng[][]) {
    for (const line of lines) {
      for (let i = 1; i < line.length; i++) {
        const segment: [LatLng, LatLng] = [line[i - 1]!, line[i]!];
        const id = this.segments.push(segment) - 1;
        for (const cell of cellsAround(...segment)) {
          const ids = this.cells.get(cell);
          if (ids) ids.push(id);
          else this.cells.set(cell, [id]);
        }
      }
    }
  }

  // How far away each line is, looking from a point in one direction
  look(from: LatLng, direction: Vector, maxFeet: number): number[] {
    const ids = new Set(
      cellsAround(from, moveFeet(from, direction, maxFeet)).flatMap((cell) => this.cells.get(cell) ?? []),
    );
    const distances: number[] = [];
    for (const id of ids) {
      const [start, end] = this.segments[id]!;
      const a = offsetFeet(from, start);
      const b = offsetFeet(from, end);
      // How far both ends are to the side of the line we look along
      const aSide = a.north * direction.east - a.east * direction.north;
      const bSide = b.north * direction.east - b.east * direction.north;
      if (aSide > 0 === bSide > 0) continue;
      const share = aSide / (aSide - bSide);
      const feet =
        (a.north + share * (b.north - a.north)) * direction.north +
        (a.east + share * (b.east - a.east)) * direction.east;
      if (feet >= 0 && feet <= maxFeet) distances.push(feet);
    }
    return distances;
  }

  isCrossedBy(from: LatLng, to: LatLng): boolean {
    const { north, east } = offsetFeet(from, to);
    const feet = Math.hypot(north, east);
    return feet > 0 && this.look(from, { north: north / feet, east: east / feet }, feet).length > 0;
  }
}

function cellsAround(a: LatLng, b: LatLng): number[] {
  const toCell = (degrees: number) => Math.floor((degrees + 180) / CELL_DEGREES);
  const cells: number[] = [];
  const lastRow = toCell(Math.max(a.latitude, b.latitude));
  const lastColumn = toCell(Math.max(a.longitude, b.longitude));
  for (let row = toCell(Math.min(a.latitude, b.latitude)); row <= lastRow; row++) {
    for (let column = toCell(Math.min(a.longitude, b.longitude)); column <= lastColumn; column++) {
      cells.push(row * CELLS_PER_ROW + column);
    }
  }
  return cells;
}
