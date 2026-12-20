import { z } from "zod";
import { LineMap } from "./line-map";
import { fetchAllRows } from "./socrata";

// NYC Planimetric Database: the edge of every curb, drawn from aerial photos.
// https://data.cityofnewyork.us/d/5xvt-8cbk
const DATASET_URL = "https://data.cityofnewyork.us/resource/5xvt-8cbk.json";
// Under 2 feet. Makes the download ten times smaller.
const SIMPLIFY_DEGREES = 0.000004;

const curbSchema = z.object({
  the_geom: z
    .object({ coordinates: z.array(z.array(z.tuple([z.number(), z.number()]).rest(z.number()))) })
    .optional(),
});

export async function fetchCurbMap(): Promise<LineMap> {
  const rows = await fetchAllRows(DATASET_URL, curbSchema, { simplifyDegrees: SIMPLIFY_DEGREES });
  return new LineMap(
    rows.flatMap((row) =>
      (row.the_geom?.coordinates ?? []).map((line) =>
        line.map(([longitude, latitude]) => ({ latitude, longitude })),
      ),
    ),
  );
}
