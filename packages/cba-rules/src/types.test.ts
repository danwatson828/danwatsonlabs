import { describe, expectTypeOf, it } from "vitest";
import type { ContractYear, PlayerContract } from "./index";

// Smoke test only. Rules logic is written test-first: add a failing test before any rule.
describe("cba-rules types", () => {
  it("models a contract as a list of season rows", () => {
    expectTypeOf<PlayerContract["years"]>().toEqualTypeOf<ContractYear[]>();
  });
});
