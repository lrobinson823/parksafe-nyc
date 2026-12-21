// The same spelling for what people type and what we search: "Joe's Café" and
// "joes cafe" both become "joes cafe". Keeps other alphabets.
export function toSearchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’`.]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

// The words to look for. Without a plural s: "restaurants" finds "restaurant"
export function toSearchWords(text: string): string[] {
  return toSearchText(text)
    .split(" ")
    .filter((word) => word && word !== "and")
    .map((word) => (word.length > 4 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word));
}

// "200 WEST 72 STREET" -> "200 West 72 Street"
export function toTitleCase(text: string): string {
  return text
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(^|[\s/(&-])(\p{L})/gu, (_match, before: string, letter: string) => before + letter.toUpperCase());
}
