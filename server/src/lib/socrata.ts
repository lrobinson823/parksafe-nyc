import "dotenv/config";
import { z } from "zod";

const PAGE_SIZE = 50_000;

async function query(datasetUrl: string, params: Record<string, string>): Promise<unknown> {
  const url = `${datasetUrl}?${new URLSearchParams(params)}`;
  const token = process.env.SOCRATA_APP_TOKEN;
  const response = await fetch(url, {
    headers: token ? { "X-App-Token": token } : {},
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) {
    throw new Error(`${datasetUrl} returned ${response.status}: ${await response.text()}`);
  }
  return response.json();
}

// Downloads every matching row. Throws if the total doesn't match the source's
// own count, so a partial download is never mistaken for the full dataset.
export async function fetchAllRows<Shape extends z.ZodRawShape>(
  datasetUrl: string,
  schema: z.ZodObject<Shape>,
  { where, simplifyDegrees }: { where?: string; simplifyDegrees?: number } = {},
) {
  const filter: Record<string, string> = where ? { $where: where } : {};
  const columns = Object.keys(schema.shape).map((column) =>
    column === "the_geom" && simplifyDegrees
      ? `simplify_preserve_topology(the_geom, ${simplifyDegrees}) as the_geom`
      : column,
  );
  const [countRow] = z
    .array(z.object({ total: z.coerce.number() }))
    .parse(await query(datasetUrl, { $select: "count(*) as total", ...filter }));
  const expected = countRow?.total ?? 0;

  const rows: z.infer<z.ZodObject<Shape>>[] = [];
  for (let offset = 0; offset < expected; offset += PAGE_SIZE) {
    const page = await query(datasetUrl, {
      $select: columns.join(","),
      ...filter,
      $order: ":id", // Without a fixed order, pages could overlap or skip rows
      $limit: String(PAGE_SIZE),
      $offset: String(offset),
    });
    for (const row of z.array(schema).parse(page)) rows.push(row);
  }

  if (rows.length !== expected) {
    throw new Error(`${datasetUrl}: expected ${expected} rows but downloaded ${rows.length}`);
  }
  return rows;
}
