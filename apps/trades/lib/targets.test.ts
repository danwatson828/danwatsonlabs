import { describe, expect, it } from "vitest";
import { dealWorth } from "@/lib/deal-worth";
import { TEAMS } from "@/lib/league";
import { forecastOf } from "@/lib/season";
import { valueAt } from "@/lib/slot-value";
import { SELLER_TOP6, upgradeTargets } from "@/lib/targets";
import { winsAdded } from "@/lib/team-fit";

describe("upgrade targets", () => {
  const all = TEAMS.map((t) => ({ code: t.code, deals: upgradeTargets(t.code) }));

  it("are deals that help, from teams likely to sell, close in contract value", () => {
    for (const { code, deals } of all)
      for (const d of deals) {
        const label = `${code} for ${d.card.key}`;
        expect(d.send.length, label).toBeGreaterThan(0);
        expect(
          d.send.every((c) => c.team === code),
          label,
        ).toBe(true);
        expect(forecastOf(d.card.team)!.playoff, label).toBeLessThan(SELLER_TOP6);
        const gap = dealWorth(d.card)! - d.send.reduce((a, c) => a + (dealWorth(c) ?? 0), 0);
        expect(Math.abs(gap), label).toBeLessThanOrEqual(valueAt(1));
        expect(d.wins, label).toBeGreaterThan(0);
        // Sending players out can't be worth more than getting him for nothing.
        expect(d.wins, label).toBeLessThanOrEqual(winsAdded(code, d.card) + 1e-9);
      }
  });

  it("exist for some teams on any day of the season", () => {
    expect(all.filter((t) => t.deals.length).length).toBeGreaterThan(5);
  });
});
