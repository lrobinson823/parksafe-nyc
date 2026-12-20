import { expect, it } from "vitest";
import { isInsideNyc } from "./boundary";

it.each([
  ["Times Square", 40.758, -73.9855, true],
  ["St. George, Staten Island", 40.6437, -74.0736, true],
  ["Far Rockaway", 40.6054, -73.7553, true],
  ["Jersey City", 40.7178, -74.0431, false],
  ["Yonkers", 40.9312, -73.8988, false],
  ["Great Neck", 40.8007, -73.7285, false],
])("%s", (_name, latitude, longitude, expected) => {
  expect(isInsideNyc({ latitude, longitude })).toBe(expected);
});
