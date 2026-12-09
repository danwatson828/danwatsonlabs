import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { OG, OG_TOKENS } from "./og-palette";

describe("share card colors", () => {
  it("match the theme's tokens", () => {
    const css = readFileSync(
      new URL("../../../packages/ui/src/styles/theme-gameto11.css", import.meta.url),
      "utf8",
    );
    for (const [k, token] of Object.entries(OG_TOKENS)) {
      const m = css.match(new RegExp(`${token}:\\s*(#[0-9a-fA-F]{3,8});`));
      expect(m?.[1]?.toLowerCase(), token).toBe(OG[k as keyof typeof OG]);
    }
  });
});
