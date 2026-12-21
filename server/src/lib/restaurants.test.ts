import { expect, it } from "vitest";
import { findMissing } from "./restaurants";

it("adds only the restaurants we don't have yet", () => {
  const here = { latitude: 40.7, longitude: -74 };
  const farAway = { latitude: 40.8, longitude: -74 };
  const restaurant = (name: string) => ({ name, address: "", cuisine: "", ...here });
  const places = [
    { name: "Joe’s Pizza of NYC", ...here },
    { name: "The Deli", ...here },
    { name: "China Delight", ...farAway },
  ];
  const restaurants = ["Joe's Pizza", "The Corner", "China Delight"].map(restaurant);
  expect(findMissing(restaurants, places).map(({ name }) => name)).toEqual([
    "The Corner",
    "China Delight",
  ]);
});
