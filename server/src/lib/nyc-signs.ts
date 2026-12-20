import { z } from "zod";
import { fetchAllRows } from "./socrata";

// All parking signs (NYC DOT), updated daily. Includes every street-cleaning sign.
// https://data.cityofnewyork.us/d/nfid-uabd
const DATASET_URL = "https://data.cityofnewyork.us/resource/nfid-uabd.json";

// Socrata sends numbers as strings and leaves out empty fields entirely.
const signRowSchema = z.object({
  order_number: z.string(),
  sign_code: z.string(),
  sign_description: z.string(),
  borough: z.string(),
  on_street: z.string(),
  on_street_suffix: z.string().optional(),
  from_street: z.string(),
  to_street: z.string(),
  side_of_street: z.string(),
  distance_from_intersection: z.coerce.number(),
  arrow_direction: z.string().optional(),
  sign_x_coord: z.coerce.number().optional(),
  sign_y_coord: z.coerce.number().optional(),
});

export type SignRow = z.infer<typeof signRowSchema>;

const FILTER = "record_type = 'Current'";

// Downloads every current sign, or throws if the download is incomplete.
export async function fetchAllSigns(): Promise<SignRow[]> {
  return fetchAllRows(DATASET_URL, signRowSchema, { where: FILTER });
}
