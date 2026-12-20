import { expect, it } from "vitest";
import { boxAround, distanceFeet } from "./geo";
import { combineStatuses } from "./signs-near";

const meter = { active: true, parkable: true };
const noStanding = { active: true, parkable: false };
const unreadable = { active: null, parkable: false };
const cleaningLater = { active: false, parkable: false };

it("lets the strictest sign on a pole win", () => {
  expect(combineStatuses([meter, unreadable, noStanding])).toBe("restricted");
  expect(combineStatuses([meter, unreadable])).toBe("unknown");
  expect(combineStatuses([meter, cleaningLater])).toBe("paid");
  expect(combineStatuses([cleaningLater])).toBe("inactive");
});

it("measures a Manhattan block", () => {
  // Broadway and 7th Avenue to 8th Avenue along 42nd Street, about 800 feet
  const feet = distanceFeet(
    { latitude: 40.75597, longitude: -73.98698 },
    { latitude: 40.75728, longitude: -73.98991 },
  );
  expect(feet).toBeGreaterThan(850);
  expect(feet).toBeLessThan(1000);
});

it("draws a box whose edges are the radius away", () => {
  const center = { latitude: 40.75, longitude: -73.98 };
  const box = boxAround(center, 300);
  expect(distanceFeet(center, { latitude: 40.75, longitude: box.east })).toBeCloseTo(300, 0);
  expect(distanceFeet(center, { latitude: box.north, longitude: -73.98 })).toBeCloseTo(300, 0);
});
