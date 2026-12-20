import { describe, expect, it } from "vitest";
import { buildStretches, getDirection, readArrow, type CurbSign } from "./curb";

const CLEANING = 1;
const NO_PARKING = 2;
const METER = 3;

// A block running due west: 0.00000362 degrees is about one foot
function sign(ruleId: number, distanceFeet: number, arrow: CurbSign["arrow"]): CurbSign {
  return {
    ruleId,
    distanceFeet,
    arrow,
    position: { latitude: 40.78, longitude: -73.98 - distanceFeet * 0.000003622 },
  };
}

function build(signs: CurbSign[]) {
  const result = buildStretches(signs);
  if (!result.ok) throw new Error(result.reason);
  return result.stretches.map(({ startFeet, endFeet, ruleIds, confirmed }) => [
    startFeet,
    endFeet,
    [...ruleIds].sort(),
    confirmed,
  ]);
}

describe("buildStretches", () => {
  // West 74 Street, south side, simplified from the real data
  it("finds the no-parking stretch between two arrows", () => {
    expect(
      build([
        sign(CLEANING, 189, "East"),
        sign(NO_PARKING, 220, "East"),
        sign(CLEANING, 220, "West"),
        sign(CLEANING, 426, "both"),
      ]),
    ).toEqual([
      [20, 189, [CLEANING], false],
      [189, 220, [NO_PARKING], false],
      [220, 426, [CLEANING], true],
      [426, 486, [CLEANING], false],
    ]);
  });

  it("keeps the rules of both poles when they disagree", () => {
    const stretches = build([sign(METER, 50, "both"), sign(CLEANING, 150, "both")]);
    expect(stretches[1]).toEqual([50, 150, [CLEANING, METER], false]);
  });

  it("carries a rule across a pole that doesn't mention it", () => {
    const stretches = build([
      sign(CLEANING, 50, "both"),
      sign(METER, 50, "both"),
      sign(METER, 100, "both"),
      sign(METER, 150, "both"),
      sign(CLEANING, 200, "both"),
      sign(METER, 200, "both"),
    ]);
    expect(stretches[2]).toEqual([100, 150, [CLEANING, METER], false]);
  });

  it("doesn't confirm a stretch next to an arrow it can't read", () => {
    const stretches = build([sign(CLEANING, 50, "unclear"), sign(CLEANING, 150, "both")]);
    expect(stretches[1]).toEqual([50, 150, [CLEANING], false]);
  });

  it("places poles that have no position of their own", () => {
    const middle = { ...sign(CLEANING, 100, "both"), position: null };
    const result = buildStretches([sign(CLEANING, 50, "both"), middle, sign(CLEANING, 150, "both")]);
    if (!result.ok) throw new Error(result.reason);
    expect(result.stretches[1]!.end.longitude).toBeCloseTo(-73.98 - 100 * 0.000003622, 7);
  });

  it("ends at the next corner when the block's length is known", () => {
    const result = buildStretches([sign(CLEANING, 50, "both"), sign(CLEANING, 150, "both")], {
      blockFeet: 260,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.stretches.at(-1)).toMatchObject({ startFeet: 150, endFeet: 240 });
  });

  it("ignores one misplaced pole", () => {
    const misplaced = { ...sign(CLEANING, 300, "both"), position: { latitude: 40.8, longitude: -73.98 } };
    const result = buildStretches([
      sign(CLEANING, 50, "both"),
      sign(CLEANING, 120, "both"),
      sign(CLEANING, 210, "both"),
      misplaced,
      sign(CLEANING, 400, "both"),
    ]);
    if (!result.ok) throw new Error(result.reason);
    expect(result.stretches[3]!.end.latitude).toBeCloseTo(40.78, 5);
  });

  it("uses the opposite side's direction when there's only one pole", () => {
    const west = getDirection([sign(CLEANING, 50, "both"), sign(CLEANING, 150, "both")]);
    const onePole = [sign(CLEANING, 100, "West"), sign(NO_PARKING, 100, "East")];
    expect(buildStretches(onePole).ok).toBe(false);
    const result = buildStretches(onePole, { oppositeDirection: west });
    if (!result.ok) throw new Error(result.reason);
    expect(result.stretches.map(({ ruleIds }) => ruleIds)).toEqual([[NO_PARKING], [CLEANING]]);
  });

  it("gives up when two poles contradict each other", () => {
    const misplaced = { ...sign(CLEANING, 150, "both"), position: { latitude: 40.8, longitude: -73.98 } };
    const signs = [sign(CLEANING, 50, "both"), misplaced];
    expect(buildStretches(signs).ok).toBe(false);
    expect(buildStretches(signs, { oppositeDirection: { north: 0, east: -1 } }).ok).toBe(false);
  });
});

it("reads arrows", () => {
  expect(readArrow("NO PARKING ANYTIME <-> (SUPERSEDES SP-854C)", null)).toBe("both");
  expect(readArrow("NO PARKING ANYTIME --> (SUPERSEDES SP-854CA)", "West")).toBe("West");
  expect(readArrow("BUS STOP SIGN (BUS & HANDICAP SYMBOLS) NO STANDING W/ SINGLE ARROW", "North")).toBe("North");
  expect(readArrow("NO PARKING ANYTIME -->", null)).toBe("unclear");
  expect(readArrow("NO PARKING 8AM-6PM EXCEPT SUNDAY", null)).toBe("unclear");
});
