// Leaves out fields the source didn't fill in.
export function compact(fields: Record<string, string | null | undefined>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(fields).filter(
      (entry): entry is [string, string] => Boolean(entry[1]) && entry[1] !== "N/A",
    ),
  );
}
