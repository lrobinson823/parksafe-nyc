import { z } from "zod";
import type { LayerKind } from "../generated/prisma/enums";
import { compact } from "./compact";
import { fetchChargers } from "./ev-chargers";
import { fetchGasStations } from "./gas-stations";
import { fetchAllRows } from "./socrata";

export interface PlaceRecord {
  kind: LayerKind;
  sourceId: string;
  name: string;
  details: Record<string, string | number | boolean | string[]>;
  latitude: number;
  longitude: number;
}

const NYC = "https://data.cityofnewyork.us/resource";
const NYS = "https://data.ny.gov/resource";

const coordinate = z.coerce.number();


// Subway and Staten Island Railway. Not LIRR or Metro-North.
const stationSchema = z.object({
  station_id: z.string(),
  stop_name: z.string(),
  daytime_routes: z.string(),
  ada: z.string(), // 0 = not accessible, 1 = fully, 2 = partly
  gtfs_latitude: coordinate,
  gtfs_longitude: coordinate,
});

export function toStation(row: z.infer<typeof stationSchema>): PlaceRecord {
  const accessibility = { "0": "none", "1": "full", "2": "partial" }[row.ada] ?? "unknown";
  return {
    kind: "SUBWAY_STATION",
    sourceId: row.station_id,
    name: row.stop_name,
    details: { routes: row.daytime_routes.split(" ").filter(Boolean), accessibility },
    latitude: row.gtfs_latitude,
    longitude: row.gtfs_longitude,
  };
}

// One row per route and direction at each stop.
const busStopSchema = z.object({
  stop_id: z.string(),
  stop_name: z.string(),
  route_id: z.string(),
  latitude: coordinate,
  longitude: coordinate,
});

// Merges the rows of each stop into one place that lists all its routes.
export function toBusStops(rows: z.infer<typeof busStopSchema>[]): PlaceRecord[] {
  const stops = new Map<string, { row: (typeof rows)[number]; routes: Set<string> }>();
  for (const row of rows) {
    const stop = stops.get(row.stop_id) ?? { row, routes: new Set<string>() };
    stop.routes.add(row.route_id);
    stops.set(row.stop_id, stop);
  }
  return [...stops.values()].map(({ row, routes }) => ({
    kind: "BUS_STOP",
    sourceId: row.stop_id,
    name: row.stop_name,
    details: { routes: [...routes].sort() },
    latitude: row.latitude,
    longitude: row.longitude,
  }));
}

const meterSchema = z.object({
  objectid: z.string(),
  meter_number: z.string().optional(),
  meter_hours: z.string().optional(),
  pay_by_cell_number: z.string().optional(),
  facility: z.string().optional(),
  on_street: z.string().optional(),
  from_street: z.string().optional(),
  to_street: z.string().optional(),
  side_of_street: z.string().optional(),
  lat: coordinate,
  long: coordinate,
});

export function toMeter(row: z.infer<typeof meterSchema>): PlaceRecord {
  return {
    kind: "PARKING_METER",
    sourceId: row.objectid,
    name: row.on_street ?? "Parking meter",
    details: compact({
      meterNumber: row.meter_number,
      hours: row.meter_hours, // NYC's original text, not parsed yet
      payByCellZone: row.pay_by_cell_number,
      facility: row.facility?.toLowerCase(),
      fromStreet: row.from_street,
      toStreet: row.to_street,
      sideOfStreet: row.side_of_street,
    }),
    latitude: row.lat,
    longitude: row.long,
  };
}

// Free Wi-Fi and phone calls. These do not take parking payments.
const linkSchema = z.object({
  link_site_id: z.string(),
  planned_kiosk_type: z.string(),
  street_address: z.string().optional(),
  latitude: coordinate,
  longitude: coordinate,
});

export function toLinkKiosk(row: z.infer<typeof linkSchema>): PlaceRecord {
  return {
    kind: "LINKNYC_KIOSK",
    sourceId: row.link_site_id,
    name: row.street_address ?? "LinkNYC kiosk",
    details: { is5G: row.planned_kiosk_type.toUpperCase().startsWith("LINK5G") },
    latitude: row.latitude,
    longitude: row.longitude,
  };
}

const hydrantSchema = z.object({
  unitid: z.string(),
  latitude: coordinate,
  longitude: coordinate,
});

export function toHydrant(row: z.infer<typeof hydrantSchema>): PlaceRecord {
  return {
    kind: "HYDRANT",
    sourceId: row.unitid,
    name: "Fire hydrant",
    details: {},
    latitude: row.latitude,
    longitude: row.longitude,
  };
}

// Curb spaces reserved for carshare companies: other cars can't park there.
const carshareSchema = z.object({
  site_id: z.string(),
  carshare_c: z.string().optional(),
  address: z.string().optional(),
  on_street: z.string().optional(),
  side: z.string().optional(),
  lat: coordinate,
  long: coordinate,
});

export function toCarshare(row: z.infer<typeof carshareSchema>): PlaceRecord {
  return {
    kind: "CARSHARE_SPACE",
    sourceId: row.site_id,
    name: row.address ?? row.on_street ?? "Carshare space",
    details: compact({ company: row.carshare_c, street: row.on_street, sideOfStreet: row.side }),
    latitude: row.lat,
    longitude: row.long,
  };
}

const entranceSchema = z.object({
  station_id: z.string(),
  stop_name: z.string(),
  daytime_routes: z.string(),
  entrance_type: z.string(), // "Stair", "Elevator"...
  entrance_latitude: coordinate,
  entrance_longitude: coordinate,
});

export function toEntrance(row: z.infer<typeof entranceSchema>): PlaceRecord {
  return {
    kind: "SUBWAY_ENTRANCE",
    sourceId: row.station_id, // Entrances have no id of their own
    name: row.stop_name,
    details: { routes: row.daytime_routes.split(" ").filter(Boolean), type: row.entrance_type },
    latitude: row.entrance_latitude,
    longitude: row.entrance_longitude,
  };
}

const restroomSchema = z.object({
  facility_name: z.string(),
  location_type: z.string().optional(),
  operator: z.string().optional(),
  open: z.string().optional(), // "Year Round" or "Seasonal"
  hours_of_operation: z.string().optional(),
  accessibility: z.string().optional(),
  changing_stations: z.string().optional(),
  latitude: coordinate,
  longitude: coordinate,
});

export function toRestroom(row: z.infer<typeof restroomSchema>): PlaceRecord {
  return {
    kind: "RESTROOM",
    sourceId: row.facility_name, // Restrooms have no id of their own
    name: row.facility_name,
    details: compact({
      locationType: row.location_type,
      operator: row.operator,
      season: row.open,
      hours: row.hours_of_operation,
      accessibility: row.accessibility,
      changingStations: row.changing_stations,
    }),
    latitude: row.latitude,
    longitude: row.longitude,
  };
}

// Each layer is downloaded separately, so one broken source can't block the rest.
export const placeSources = {
  SUBWAY_STATION: async () =>
    (await fetchAllRows(`${NYS}/39hk-dx4f.json`, stationSchema)).map(toStation),
  // The dataset also has every past schedule (3 million rows) and stops where
  // passengers can't board. Both columns are text, hence the quotes.
  BUS_STOP: async () =>
    toBusStops(
      await fetchAllRows(
        `${NYS}/2ucp-7wg5.json`,
        busStopSchema,
        { where: "in_effect = 'true' and revenue_stop = '1'" },
      ),
    ),
  PARKING_METER: async () =>
    (await fetchAllRows(`${NYC}/693u-uax6.json`, meterSchema, { where: "upper(status) = 'ACTIVE'" })).map(
      toMeter,
    ),
  LINKNYC_KIOSK: async () =>
    (
      await fetchAllRows(
        `${NYC}/s4kf-3yrf.json`,
        linkSchema,
        { where: "link_installation_status = 'Live' and planned_kiosk_type != 'Public Payphones'" },
      )
    ).map(toLinkKiosk),
  HYDRANT: async () =>
    (await fetchAllRows(`${NYC}/5bgh-vtsn.json`, hydrantSchema)).map(toHydrant),
  CARSHARE_SPACE: async () =>
    (await fetchAllRows(`${NYC}/wkij-g2bh.json`, carshareSchema)).map(toCarshare),
  SUBWAY_ENTRANCE: async () =>
    (
      await fetchAllRows(`${NYS}/i9wp-a4ja.json`, entranceSchema, { where: "entry_allowed = 'YES'" })
    ).map(toEntrance),
  RESTROOM: async () =>
    (await fetchAllRows(`${NYC}/i7jb-7jku.json`, restroomSchema, { where: "status = 'Operational'" })).map(
      toRestroom,
    ),
  EV_CHARGER: fetchChargers,
  GAS_STATION: fetchGasStations,
} satisfies Partial<Record<LayerKind, () => Promise<PlaceRecord[]>>>;
