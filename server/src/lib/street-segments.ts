import { z } from "zod";
import type { LayerKind } from "../generated/prisma/enums";
import { compact } from "./compact";
import { fetchAllRows } from "./socrata";

type Lines = [number, number][][]; // [longitude, latitude]

export interface SegmentRecord {
  kind: LayerKind;
  sourceId: string;
  street: string;
  details: Record<string, string>;
  startsOn?: Date;
  endsOn?: Date;
  lines: Lines;
  minLatitude: number;
  maxLatitude: number;
  minLongitude: number;
  maxLongitude: number;
}

const NYC = "https://data.cityofnewyork.us/resource";

const geometrySchema = z.object({
  type: z.literal("MultiLineString"),
  coordinates: z.array(z.array(z.tuple([z.number(), z.number()]))),
});

function toShape(geometry: z.infer<typeof geometrySchema>) {
  const points = geometry.coordinates.flat();
  const longitudes = points.map(([longitude]) => longitude);
  const latitudes = points.map(([, latitude]) => latitude);
  return {
    lines: geometry.coordinates,
    minLatitude: Math.min(...latitudes),
    maxLatitude: Math.max(...latitudes),
    minLongitude: Math.min(...longitudes),
    maxLongitude: Math.max(...longitudes),
  };
}

const busLaneSchema = z.object({
  segmentid: z.string(),
  street: z.string(),
  hours: z.string().optional(),
  days: z.string().optional(),
  lane_type: z.string().optional(), // "Curbside", "Offset"...
  the_geom: geometrySchema,
});

export function toBusLane(row: z.infer<typeof busLaneSchema>): SegmentRecord {
  return {
    kind: "BUS_LANE",
    sourceId: row.segmentid,
    street: row.street,
    // Hours and days are NYC's text, not parsed yet. Some contain mistakes.
    details: compact({ hours: row.hours, days: row.days, position: row.lane_type }),
    ...toShape(row.the_geom),
  };
}

// The source cuts its column names short: "commerci_1" is commercial hours.
const meterRateSchema = z.object({
  pay_by_cel: z.string(),
  vehicle_ty: z.string(),
  all_vehicl: z.string().optional(),
  all_vehi_1: z.string().optional(),
  all_vehi_2: z.string().optional(),
  commercial: z.string().optional(),
  commerci_1: z.string().optional(),
  commerci_2: z.string().optional(),
  on_street: z.string(),
  from_stree: z.string().optional(),
  to_street: z.string().optional(),
  side_of_st: z.string().optional(),
  the_geom: geometrySchema,
});

export function toMeterRate(row: z.infer<typeof meterRateSchema>): SegmentRecord {
  return {
    kind: "METER_RATE",
    sourceId: row.pay_by_cel, // Matches payByCellZone on PARKING_METER places
    street: row.on_street,
    details: compact({
      vehicles: row.vehicle_ty,
      timeLimit: row.all_vehicl,
      hours: row.all_vehi_1,
      rate: row.all_vehi_2,
      commercialTimeLimit: row.commercial,
      commercialHours: row.commerci_1,
      commercialRate: row.commerci_2,
      fromStreet: row.from_stree,
      toStreet: row.to_street,
      sideOfStreet: row.side_of_st,
    }),
    ...toShape(row.the_geom),
  };
}

const closureSchema = z.object({
  uniqueid: z.string(),
  onstreetname: z.string(),
  fromstreetname: z.string().optional(),
  tostreetname: z.string().optional(),
  purpose: z.string().optional(),
  work_start_date: z.string(),
  work_end_date: z.string(),
  the_geom: geometrySchema,
});

// "2026-12-08T00:00:00.000" is a date in NYC with no time zone. Reading only
// the date part keeps it from moving to the day before.
function toDate(timestamp: string): Date {
  return new Date(timestamp.slice(0, 10));
}

// Construction permits. A permit means work is allowed in that period, not
// that the street is closed the whole time.
export function toClosure(row: z.infer<typeof closureSchema>): SegmentRecord {
  return {
    kind: "STREET_CLOSURE",
    sourceId: row.uniqueid,
    street: row.onstreetname,
    details: compact({
      purpose: row.purpose,
      fromStreet: row.fromstreetname,
      toStreet: row.tostreetname,
    }),
    startsOn: toDate(row.work_start_date),
    endsOn: toDate(row.work_end_date),
    ...toShape(row.the_geom),
  };
}

export const segmentSources = {
  BUS_LANE: async () =>
    (await fetchAllRows(`${NYC}/ycrg-ses3.json`, busLaneSchema)).map(toBusLane),
  METER_RATE: async () =>
    (await fetchAllRows(`${NYC}/e7yp-wx55.json`, meterRateSchema)).map(toMeterRate),
  STREET_CLOSURE: async () =>
    (await fetchAllRows(`${NYC}/i6b5-j7bu.json`, closureSchema)).map(toClosure),
} satisfies Partial<Record<LayerKind, () => Promise<SegmentRecord[]>>>;
