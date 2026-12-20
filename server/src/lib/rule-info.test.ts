import { expect, it } from "vitest";
import { combineStatuses } from "./rule-info";

const meter = { applies: true, overLimit: false, category: "METERED", commercialOnly: false } as const;
const truckMeter = { ...meter, commercialOnly: true };
const noStanding = { applies: true, overLimit: false, category: "NO_STANDING", commercialOnly: false } as const;
const unreadable = { applies: null, overLimit: false, category: null, commercialOnly: false };
const cleaningLater = { applies: false, overLimit: false, category: "STREET_CLEANING", commercialOnly: false } as const;

it("lets the strictest rule win", () => {
  expect(combineStatuses([meter, unreadable, noStanding])).toBe("restricted");
  expect(combineStatuses([meter, unreadable])).toBe("unknown");
  expect(combineStatuses([meter, cleaningLater])).toBe("paid");
  expect(combineStatuses([truckMeter])).toBe("restricted");
  expect(combineStatuses([cleaningLater])).toBe("inactive");
  expect(combineStatuses([{ ...meter, overLimit: true }])).toBe("restricted");
});

it("never treats missing rules as no restrictions", () => {
  expect(combineStatuses([])).toBe("unknown");
});
