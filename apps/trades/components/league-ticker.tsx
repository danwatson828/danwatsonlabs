import { LEAGUE_2026_27 as L } from "@dwl/cba-rules";

const m = (n: number) => `$${(n / 1_000_000).toFixed(2)}M`;
const deadline = new Date(`${L.tradeDeadline}T12:00:00Z`).toLocaleDateString("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const ITEMS: [string, string][] = [
  ["Cap", m(L.salaryCap)],
  ["Tax", m(L.taxLevel)],
  ["1st apron", m(L.firstApron)],
  ["2nd apron", m(L.secondApron)],
  ["Deadline", deadline],
];

/** The league's numbers for the season, always in view, like a scoreboard strip. */
export function LeagueTicker() {
  return (
    <div className="border-b bg-slot">
      <dl className="page-container flex gap-6 overflow-x-auto py-2 font-mono text-footer whitespace-nowrap">
        <div className="flex gap-2">
          <dt className="sr-only">Season</dt>
          <dd className="font-semibold text-court">{L.season}</dd>
        </div>
        {ITEMS.map(([label, value]) => (
          <div key={label} className="flex gap-2">
            <dt className="text-muted-foreground uppercase">{label}</dt>
            <dd className="text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
