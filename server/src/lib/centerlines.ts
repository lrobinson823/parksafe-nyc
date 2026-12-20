import { z } from "zod";
import { fetchAllRows } from "./socrata";
import { StreetMap } from "./street-map";

// NYC Street Centerline (CSCL): every street, split at each intersection.
// https://data.cityofnewyork.us/d/inkn-q76z
const DATASET_URL = "https://data.cityofnewyork.us/resource/inkn-q76z.json";
// Everything except paths, step streets, ferry routes and non-physical lines
const FILTER = "rw_type not in ('6', '7', '12', '14') and full_street_name is not null";
const BOROUGHS: Record<string, string> = {
  "1": "Manhattan",
  "2": "Bronx",
  "3": "Brooklyn",
  "4": "Queens",
  "5": "Staten Island",
};
const USUAL_WIDTH_FEET = 30;
const RAISED_TYPES = new Set(["2", "3", "4", "9"]); // Highway, bridge, tunnel, ramp

const centerlineSchema = z.object({
  boroughcode: z.string(),
  full_street_name: z.string(),
  rw_type: z.string().optional(),
  streetwidth: z.coerce.number().optional(),
  the_geom: z.object({
    coordinates: z.array(z.array(z.tuple([z.number(), z.number()]).rest(z.number()))),
  }),
});

export async function fetchStreetMap(): Promise<StreetMap> {
  const rows = await fetchAllRows(DATASET_URL, centerlineSchema, { where: FILTER });
  return new StreetMap(
    rows.flatMap((row) =>
      row.the_geom.coordinates.map((line) => ({
        borough: BOROUGHS[row.boroughcode] ?? "",
        name: row.full_street_name,
        widthFeet: row.streetwidth || USUAL_WIDTH_FEET,
        isRaised: RAISED_TYPES.has(row.rw_type ?? ""),
        points: line.map(([longitude, latitude]) => ({ latitude, longitude })),
      })),
    ),
  );
}
