import { expect, it } from "vitest";
import { dropRepeats } from "./overture";

it("keeps the first of several listings for one place", () => {
  const at = (name: string, feetNorth: number) => ({
    name,
    latitude: 40.7 + feetNorth / 364_567,
    longitude: -74,
  });
  const places = [at("Shell", 0), at("Shell", 100), at("Deli", 50), at("Shell", 500)];
  expect(dropRepeats(places, 150, ({ name }) => name)).toEqual([places[0], places[2], places[3]]);
  expect(dropRepeats(places, 150, () => "any")).toEqual([places[0], places[3]]);
});
