import { daysBetween, readable } from "@dwl/cba-rules";
import { PlayerName } from "@/components/player-name";
import { Tip } from "@/components/tip";
import { m1, Panel } from "@/components/ui";
import { nextCall, type Call, type CallKind } from "@/lib/contract-calls";
import type { PlayerCard } from "@/lib/league";

/**
 * Every contract decision on the books, grouped by when it comes due, with the money at stake.
 * The calendar is cba-rules'; the statuses are the contract data's.
 */

const GROUPS: { title: string; date?: string; kinds: CallKind[]; note: string }[] = [
  {
    title: "Guarantee date",
    date: "2027-01-10",
    kinds: ["guarantee"],
    note: "Keep or waive. Kept past Jan 10, the rest of the season's salary is owed. Waivers take 48 hours: start by about Jan 7. Status as the contract source marks it; some deals carry partial guarantees.",
  },
  {
    title: "Trade deadline: expiring contracts",
    date: "2027-02-11",
    kinds: ["fa"],
    note: "Contracts that end this season. Before the deadline they're salary to match in a trade; after it, they run out and become cap room or Bird rights in July.",
  },
  {
    title: "Summer 2027: options",
    kinds: ["teamOption", "playerOption", "notGuaranteedNext"],
    note: "Decided before free agency opens; the exact date is in each contract. Player options: expect an opt-out when the market pays more.",
  },
];

const KIND_LABEL: Record<CallKind, string> = {
  guarantee: "Not guaranteed",
  fa: "Expiring",
  teamOption: "Team option",
  playerOption: "Player option",
  notGuaranteedNext: "Not guaranteed next season",
};

export function ContractCalendar({ cards, today }: { cards: PlayerCard[]; today: string }) {
  const calls = cards.flatMap((c) => {
    const call = nextCall(c);
    return call ? [{ c, call }] : [];
  });
  if (!calls.length) return null;
  return (
    <Panel
      title="Decisions and dates"
      action={
        <span className="text-footer text-muted-foreground">Every contract call on the books</span>
      }
      bodyClass="grid gap-px bg-border md:grid-cols-3"
    >
      {GROUPS.map((g) => {
        const rows = calls.filter((x) => g.kinds.includes(x.call.kind));
        const total = rows.reduce((s, x) => s + x.call.amount, 0);
        const days = g.date ? daysBetween(today, g.date) : undefined;
        return (
          <section key={g.title} className="flex flex-col gap-1.5 bg-panel p-3">
            <header className="flex items-baseline justify-between gap-2">
              <h3 className="text-link font-semibold text-ink">{g.title}</h3>
              <span className="shrink-0 text-footer tabular-nums text-muted-foreground">
                {g.date
                  ? days !== undefined && days >= 0
                    ? `${readable(g.date).replace(/, \d{4}$/, "")} · ${days} days`
                    : "passed"
                  : "June"}
              </span>
            </header>
            <p className="text-footer text-muted-foreground">{g.note}</p>
            {rows.length ? (
              <ul className="flex flex-col divide-y rounded-sm border">
                {rows.map(({ c, call }) => (
                  <Row key={c.key} c={c} call={call} />
                ))}
              </ul>
            ) : (
              <p className="text-footer text-muted-foreground">None on the books.</p>
            )}
            {rows.length > 1 && (
              <p className="text-footer tabular-nums text-ink">
                {rows.length} players · {m1(total)}
              </p>
            )}
          </section>
        );
      })}
    </Panel>
  );
}

function Row({ c, call }: { c: PlayerCard; call: Call }) {
  return (
    <li className="flex items-center justify-between gap-2 px-2 py-1 text-link">
      <span className="min-w-0 truncate">
        <PlayerName card={c} />
      </span>
      <span className="shrink-0 text-footer tabular-nums">
        <Tip tip={call.tip} side="top" align="end">
          {KIND_LABEL[call.kind]}
        </Tip>{" "}
        <span className="text-ink">{m1(call.amount)}</span>
      </span>
    </li>
  );
}
