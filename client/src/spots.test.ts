import { expect, it } from "vitest";
import type { Arrival, Spot, Sweep } from "./api";
import { describeSpot, feetToWalk, formatShare, getBestSweep, getBetterArrival, getSweepsAhead } from "./spots";

const at = (minute: number, free: number, paid = 0): Arrival => ({
  start: { day: 1, minute },
  free,
  paid,
});

it("suggests the closest time with clearly more room", () => {
  const arrivals = [at(480, 0.7), at(510, 0.2), at(540, 0.1), at(570, 0.15), at(600, 0.65), at(630, 0.7)];
  expect(getBetterArrival(arrivals, { day: 1, minute: 540 })).toBe(arrivals[0]);
  expect(getBetterArrival(arrivals, { day: 1, minute: 570 })).toBe(arrivals[4]);
  expect(getBetterArrival(arrivals, { day: 1, minute: 600 })).toBeNull(); // Good enough
  expect(getBetterArrival([at(540, 0.02), at(570, 0.06)], { day: 1, minute: 540 })).toBeNull();
});

it("says how long a spot lasts", () => {
  const spot = { status: "inactive", limitMinutes: null, moveBy: { day: 4, minute: 540 } } as Spot;
  const start = { day: 1, minute: 540 };
  expect(describeSpot(spot, start)).toBe("No posted restriction until Thu 9 AM");
  expect(describeSpot({ ...spot, moveBy: { day: 2, minute: 0 } }, start)).toBe(
    "No posted restriction until midnight",
  );
  expect(describeSpot({ ...spot, moveBy: null }, start)).toBe("No posted restriction");
  expect(describeSpot({ ...spot, status: "paid", limitMinutes: 90 }, start)).toBe(
    "Meter or time limit, 1.5h at most",
  );
});

it("rounds what isn't exact", () => {
  expect(formatShare(0.004)).toBe("under 1%");
  expect(formatShare(0.456)).toBe("46%");
  expect(formatShare(0)).toBe("0%");
  expect(feetToWalk(0)).toBe(1);
  expect(feetToWalk(601)).toBe(4);
});

it("finds street sweeping still to come", () => {
  const sweep = (day: number, minute: number, blockSides: number, suspendedFor: string | null = null) =>
    ({ ends: { day, minute }, blockSides, suspendedFor }) satisfies Sweep;
  const [early, late, night, holiday, tuesday] = [
    sweep(1, 510, 9), sweep(1, 630, 4), sweep(2, 180, 30), sweep(5, 630, 20, "Christmas Day"), sweep(2, 660, 6),
  ] as const;
  const all = [holiday, tuesday, night, late, early];
  const now = { day: 1, minute: 540 }; // Monday's early sweeping is over
  expect(getSweepsAhead(all, 1, now)).toEqual([late]);
  expect(getSweepsAhead(all, "week", now)).toEqual([late, night, tuesday, holiday]);
  expect(getBestSweep(getSweepsAhead(all, "week", now))).toBe(tuesday);
  expect(getBestSweep([night])).toBe(night); // Better than nothing
  expect(getBestSweep([holiday])).toBeNull();
});
