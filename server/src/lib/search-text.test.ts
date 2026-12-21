import { expect, it } from "vitest";
import { toSearchText, toSearchWords, toTitleCase } from "./search-text";

it("spells names the way people type them", () => {
  expect(toSearchText("Joe's Café & Bar, No. 2")).toBe("joes cafe and bar no 2");
  expect(toSearchText("大旺 Restaurant")).toBe("大旺 restaurant");
});

it("searches without plurals or joining words", () => {
  expect(toSearchWords("Restaurants")).toEqual(["restaurant"]);
  expect(toSearchWords("gas & glass")).toEqual(["gas", "glass"]);
  expect(toSearchWords("!!")).toEqual([]);
});

it("turns capitals into normal names", () => {
  expect(toTitleCase("JOE'S BAR  & GRILL")).toBe("Joe's Bar & Grill");
});
