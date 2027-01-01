import { expect, it } from "vitest";
import { yearRuns } from "./year-runs";

it("joins three or more years in a row", () => {
  expect(yearRuns([2027, 2028, 2029, 2031])).toEqual(["2027–2029", "2031"]);
  expect(yearRuns([2027, 2028, 2030])).toEqual(["2027", "2028", "2030"]);
  expect(yearRuns([])).toEqual([]);
});
