import { describe, expect, it } from "vitest";
import { cn } from "./utils";

describe("cn", () => {
  it("keeps a custom text size next to a text color", () => {
    expect(cn("text-link", "text-accent")).toBe("text-link text-accent");
  });

  it("lets a later custom size win over an earlier one", () => {
    expect(cn("text-link", "text-blurb")).toBe("text-blurb");
  });
});
