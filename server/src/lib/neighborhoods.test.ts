import { describe, expect, it } from "vitest";
import { findNeighborhood, toNeighborhood } from "./neighborhoods";

// Two squares side by side, the second with a hole
const west = toNeighborhood("West", "Manhattan", [
  [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
    ],
  ],
]);
const east = toNeighborhood("East", "Queens", [
  [
    [
      [1, 0],
      [3, 0],
      [3, 2],
      [1, 2],
      [1, 0],
    ],
    [
      [2, 0.5],
      [2.5, 0.5],
      [2.5, 1],
      [2, 1],
      [2, 0.5],
    ],
  ],
]);

describe("findNeighborhood", () => {
  it("finds the one a point is in", () => {
    expect(findNeighborhood([west, east], { latitude: 0.5, longitude: 0.5 })?.name).toBe("West");
    expect(findNeighborhood([west, east], { latitude: 1.5, longitude: 2.5 })?.name).toBe("East");
  });

  it("knows holes and the outside", () => {
    expect(findNeighborhood([west, east], { latitude: 0.75, longitude: 2.25 })).toBeNull();
    expect(findNeighborhood([west, east], { latitude: 5, longitude: 5 })).toBeNull();
  });

  it("measures the box around it", () => {
    expect(east.box).toEqual([1, 0, 3, 2]);
  });
});
