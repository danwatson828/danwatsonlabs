import Link from "next/link";
import type { Series } from "@dwl/player-model/postseason";
import { TeamLogo } from "@/components/team-mark";

const pct = (x: number) => `${Math.round(100 * x)}%`;

/** One side of a series: seed, logo, code, and its chance to win the series. */
function Side({ seed, code, p, won }: { seed: number; code: string; p: number; won: boolean }) {
  return (
    <Link
      href={`/team/${code}`}
      className={`grid grid-cols-[0.75rem_minmax(0,1fr)_auto] items-center gap-1 px-1.5 py-1 sm:grid-cols-[0.75rem_1rem_minmax(0,1fr)_auto] transition-colors hover:bg-slot/70 ${won ? "" : "text-muted-foreground"}`}
    >
      <span className="text-[0.625rem] tabular-nums text-muted-foreground">{seed}</span>
      <span className="max-sm:hidden">
        <TeamLogo code={code} size={16} />
      </span>
      <span className={`truncate text-link ${won ? "font-semibold text-ink" : ""}`}>{code}</span>
      <span className={`text-footer tabular-nums ${won ? "font-semibold text-ink" : ""}`}>
        {pct(p)}
      </span>
    </Link>
  );
}

function Matchup({ s, label }: { s: Series; label: string }) {
  return (
    <div
      role="group"
      aria-label={`${label}: ${s.hiSeed} ${s.hi} against ${s.loSeed} ${s.lo}, ${s.hi} ${pct(s.p)}`}
      className="divide-y overflow-hidden rounded-sm border bg-panel"
    >
      <Side seed={s.hiSeed} code={s.hi} p={s.p} won={s.winner === s.hi} />
      <Side seed={s.loSeed} code={s.lo} p={1 - s.p} won={s.winner === s.lo} />
    </div>
  );
}

const ROUND = ["First round", "Second round", "Conf. finals"];
// Mirrored on wide screens, so both conferences run in toward the Finals.
const EAST_ORDER = ["lg:order-3", "lg:order-2", "lg:order-1"];

/**
 * The chalk bracket: each conference's top 8 by forecast wins, the favorite through every
 * series, each side's chance to win it at today's strengths. On a phone the West sits over the
 * Finals over the East; wide, the two halves face each other.
 */
export function Bracket({
  conferences,
  finals,
}: {
  conferences: { conference: string; rounds: Series[][] }[];
  finals: Series;
}) {
  const half = (c: { conference: string; rounds: Series[][] }, mirror: boolean) => (
    <section aria-label={`${c.conference} bracket`} className="flex min-w-0 flex-col gap-1.5">
      <p className="label">{c.conference}</p>
      <div className="grid grid-cols-3 gap-1.5">
        {c.rounds.map((round, r) => (
          <div key={r} className={`flex min-w-0 flex-col gap-1.5 ${mirror ? EAST_ORDER[r] : ""}`}>
            <p className="truncate text-[0.625rem] font-semibold tracking-wide text-muted-foreground uppercase">
              {ROUND[r]}
            </p>
            <div className="flex flex-1 flex-col justify-around gap-1.5">
              {round.map((s) => (
                <Matchup key={s.hi + s.lo} s={s} label={`${c.conference} ${ROUND[r]}`} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
  const [west, east] = ["West", "East"].map((c) => conferences.find((x) => x.conference === c)!);
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,1fr)_minmax(0,3fr)] lg:items-center">
      {half(west!, false)}
      <section
        aria-label="Finals"
        className="flex flex-col gap-1.5 rounded-md border-2 border-ink/15 bg-slot/40 p-2"
      >
        <p className="label">Finals</p>
        <Matchup s={finals} label="Finals" />
        <p className="flex items-center gap-1.5 text-footer text-muted-foreground">
          <TeamLogo code={finals.winner} size={18} />
          <span>
            Champion: <span className="font-semibold text-ink">{finals.winner}</span>
          </span>
        </p>
      </section>
      {half(east!, true)}
    </div>
  );
}
