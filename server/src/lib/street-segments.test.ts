import { expect, it } from "vitest";
import { toClosure, toMeterRate } from "./street-segments";

const the_geom = {
  type: "MultiLineString" as const,
  coordinates: [
    [[-73.98, 40.75], [-73.97, 40.76]],
    [[-73.99, 40.74], [-73.98, 40.75]],
  ] as [number, number][][],
};

it("computes the box around every line of a segment", () => {
  const closure = toClosure({
    uniqueid: "1",
    onstreetname: "BROADWAY",
    work_start_date: "2026-12-08T00:00:00.000",
    work_end_date: "2027-03-08T00:00:00.000",
    the_geom,
  });
  expect(closure).toMatchObject({
    minLatitude: 40.74,
    maxLatitude: 40.76,
    minLongitude: -73.99,
    maxLongitude: -73.97,
  });
  expect(closure.startsOn?.toISOString()).toBe("2026-12-08T00:00:00.000Z");
});

it("leaves out the passenger-car fields of a commercial-only meter", () => {
  const rate = toMeterRate({
    pay_by_cel: "100009",
    vehicle_ty: "Commercial Only",
    all_vehicl: "N/A",
    all_vehi_1: "N/A",
    all_vehi_2: "N/A",
    commercial: "3 Hours",
    commerci_1: "Monday-Friday 7 AM-7 PM",
    commerci_2: "$7.00 1st Hour / $10.00 2nd Hour / $13.00 3rd Hour",
    on_street: "William Street",
    the_geom,
  });
  expect(rate.details).toEqual({
    vehicles: "Commercial Only",
    commercialTimeLimit: "3 Hours",
    commercialHours: "Monday-Friday 7 AM-7 PM",
    commercialRate: "$7.00 1st Hour / $10.00 2nd Hour / $13.00 3rd Hour",
  });
});
