import { expect, it } from "vitest";
import { money } from "./format";

it("puts the minus before the dollar sign, and never on zero", () => {
  expect(money(-300_000)).toBe("−$0.3M");
  expect(money(-20_000)).toBe("$0.0M");
  expect(money(12_340_000)).toBe("$12.3M");
  expect(money(-12_600_000, 0)).toBe("−$13M");
});
