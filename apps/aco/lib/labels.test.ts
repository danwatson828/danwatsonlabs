import { describe, expect, it } from "vitest";
import { keepLabels } from "./labels";

const at = (x: number, label: string, main = false) => ({ x, label, main });

describe("axis labels", () => {
  it("keeps every label there is room for, judged against labels kept, not marks passed", () => {
    const kept = keepLabels([at(40, "−5%"), at(60, "0%"), at(80, "5%"), at(200, "10%")]);
    expect(kept.map((m) => m.label)).toEqual(["−5%", "5%", "10%"]);
  });
  it("drops a neighbor before the one that matters most", () => {
    const kept = keepLabels([at(44, "−5%"), at(73, "At benchmark", true), at(120, "5%")]);
    expect(kept.map((m) => m.label)).toEqual(["At benchmark"]);
    const roomier = keepLabels([at(44, "−5%"), at(73, "At benchmark", true), at(140, "5%")]);
    expect(roomier.map((m) => m.label)).toEqual(["At benchmark", "5%"]);
  });
});
