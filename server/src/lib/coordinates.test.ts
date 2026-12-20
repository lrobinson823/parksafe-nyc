import { expect, it } from "vitest";
import { statePlaneToLatLng } from "./coordinates";

it("converts a sign on 31 Street near Astoria Boulevard", () => {
  const point = statePlaneToLatLng(1006822, 219750);
  expect(point?.latitude).toBeCloseTo(40.7698, 3);
  expect(point?.longitude).toBeCloseTo(-73.9184, 3);
});

it("rejects points outside NYC", () => {
  expect(statePlaneToLatLng(0, 0)).toBeNull();
});
