import { expect, it } from "vitest";
import { caseStudyHref } from "./case-study-link";

it("points each app at its own project page", () => {
  expect(caseStudyHref("aco")).toMatch(/\/projects\/aco$/);
  expect(caseStudyHref("trades")).toMatch(/\/projects\/trades$/);
  expect(caseStudyHref("gameto11")).toMatch(/\/projects\/gameto11$/);
  expect(caseStudyHref("fourth-down")).toMatch(/\/projects\/fourth-down$/);
});
