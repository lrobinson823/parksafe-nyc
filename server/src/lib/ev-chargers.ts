import "dotenv/config";
import { z } from "zod";
import { compact } from "./compact";
import type { PlaceRecord } from "./places";

// US Department of Energy, Alternative Fuel Stations. It has no live status:
// the app can't say whether a charger is free or working right now.
// https://developer.nlr.gov/docs/transportation/alt-fuel-stations-v1/
const STATIONS_URL = "https://developer.nlr.gov/api/alt-fuel-stations/v1.json";

const text = z.string().nullish();
const count = z.number().nullish();

const chargerSchema = z.object({
  id: z.number(),
  station_name: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  street_address: text,
  access_days_time: text,
  ev_network: text,
  ev_pricing: text,
  ev_connector_types: z.array(z.string()).nullish(),
  ev_level1_evse_num: count,
  ev_level2_evse_num: count,
  ev_dc_fast_num: count,
  updated_at: text,
});

export function toCharger(row: z.infer<typeof chargerSchema>): PlaceRecord {
  return {
    kind: "EV_CHARGER",
    sourceId: String(row.id),
    name: row.station_name,
    details: {
      ...compact({
        address: row.street_address,
        hours: row.access_days_time,
        network: row.ev_network,
        pricing: row.ev_pricing,
        updatedAt: row.updated_at,
      }),
      connectors: row.ev_connector_types ?? [],
      level1Ports: row.ev_level1_evse_num ?? 0,
      level2Ports: row.ev_level2_evse_num ?? 0,
      fastPorts: row.ev_dc_fast_num ?? 0,
    },
    latitude: row.latitude,
    longitude: row.longitude,
  };
}

// Public, working stations in the whole state. The import keeps the NYC ones.
export async function fetchChargers(): Promise<PlaceRecord[]> {
  const params = new URLSearchParams({
    fuel_type: "ELEC",
    state: "NY",
    status: "E",
    access: "public",
    limit: "all",
  });
  const response = await fetch(`${STATIONS_URL}?${params}`, {
    headers: { "X-Api-Key": process.env.NLR_API_KEY || "DEMO_KEY" },
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) {
    throw new Error(`EV charger API returned ${response.status}: ${await response.text()}`);
  }
  const body = z
    .object({ total_results: z.number(), fuel_stations: z.array(chargerSchema) })
    .parse(await response.json());
  if (body.fuel_stations.length !== body.total_results) {
    throw new Error(
      `Expected ${body.total_results} chargers but got ${body.fuel_stations.length}`,
    );
  }
  return body.fuel_stations.map(toCharger);
}
