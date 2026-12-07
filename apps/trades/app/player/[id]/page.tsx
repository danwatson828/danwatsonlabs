import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { ValueChart } from "@/components/value-chart";
import { money } from "@/lib/format";
import { fullName, teamByCode } from "@/lib/nba-teams";
import {
  CAP_GROWTH,
  CONTRACT_YEARS_SOURCE,
  MARKET,
  playerValue,
  type ValueSeason,
} from "@/lib/player-value";
import {
  BACKTEST,
  historyOf,
  PLAYER_ROWS,
  seasonLabel,
  STATS_SOURCE,
  TARGET_SEASON,
} from "@/lib/players";
import { CONTRACTS_SOURCE } from "@/lib/rosters";
import { gameScore, perGameOf } from "@dwl/player-model";

export const dynamicParams = false;
export const generateStaticParams = () => PLAYER_ROWS.map((r) => ({ id: String(r.id) }));

const rowOf = (id: string) => PLAYER_ROWS.find((r) => String(r.id) === id);

export async function generateMetadata({ params }: PageProps<"/player/[id]">): Promise<Metadata> {
  const row = rowOf((await params).id);
  return { title: row ? `${row.name} · NBA Front Office Hub` : "Player not found" };
}

const one = (n: number) => n.toFixed(1);
const signed = (n: number) => `${n >= 0 ? "+" : "−"}${money(Math.abs(n))}`;
const STATUS: Record<NonNullable<ValueSeason["status"]>, string> = {
  guaranteed: "Guaranteed",
  player: "Player option",
  team: "Team option",
  nonGuaranteed: "Not guaranteed",
};

export default async function PlayerPage({ params }: PageProps<"/player/[id]">) {
  const row = rowOf((await params).id);
  const value = row && playerValue(row.id);
  const history = row && historyOf(row.id);
  if (!row || !value || !history) notFound();

  const team = value.team ? teamByCode(value.team) : undefined;
  const next = value.seasons[0]!;
  const under = value.seasons.filter((s) => s.salary !== undefined);
  const contractEnd = under.at(-1)?.season;

  const lead =
    value.contractSurplus === undefined
      ? `Projects as the ${ordinal(row.rank)}-best player in ${seasonLabel(TARGET_SEASON)}, worth about ${money(next.value)} a season.`
      : value.contractSurplus >= 0
        ? `Worth ${money(value.contractSurplus)} more than he's paid over ${under.length === 1 ? "this season" : `the ${under.length} seasons through ${contractEnd}`}.`
        : `Paid ${money(-value.contractSurplus)} more than his play is worth over ${under.length === 1 ? "this season" : `the ${under.length} seasons through ${contractEnd}`}.`;

  return (
    <div className="page-container flex flex-col gap-10 py-10 md:py-14">
      <PageHeader
        context={
          <>
            {row.position}
            {next.age !== undefined && ` · age ${next.age}`}
            {team && (
              <>
                {" · "}
                <Link href={`/team/${team.code}`} className="underline">
                  {fullName(team)}
                </Link>
              </>
            )}
          </>
        }
        title={row.name}
        lead={lead}
      />

      <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Fact
          label={`${seasonLabel(TARGET_SEASON)} projection`}
          value={one(row.gameScore)}
          note={`Game Score per game, likely ${one(Math.max(0, row.low))}–${one(row.high)}`}
        />
        <Fact
          label="League rank"
          value={`#${row.rank}`}
          note={`of ${PLAYER_ROWS.length} projected`}
        />
        <Fact
          label="Paid this season"
          value={value.salaryNow ? money(value.salaryNow) : "–"}
          note={value.salaryNow ? undefined : "No standard contract in the data"}
        />
        <Fact
          label="Worth this season"
          value={money(next.value)}
          note={
            next.surplus === undefined
              ? "What the market pays for his projection"
              : `${signed(next.surplus)} against his salary`
          }
          low={next.surplus !== undefined && next.surplus < 0}
        />
      </dl>

      <section aria-labelledby="value" className="flex flex-col gap-4">
        <h2 id="value" className="text-heading text-ink">
          Paid vs worth, season by season
        </h2>
        <ul className="flex gap-5 text-footer text-muted-foreground" aria-hidden>
          <li className="flex items-center gap-2">
            <span className="inline-block size-2.5 rounded-full bg-series-2" /> Paid (contract)
          </li>
          <li className="flex items-center gap-2">
            <span className="inline-block size-2.5 rounded-full bg-series-1" /> Worth (projected)
          </li>
        </ul>
        <ValueChart rows={value.seasons} />
        <table className="w-full max-w-3xl border-collapse text-blurb">
          <thead>
            <tr className="border-b text-left text-footer text-muted-foreground">
              <th className="py-2 pr-3 font-semibold">Season</th>
              <th className="hidden py-2 pr-3 text-right font-semibold sm:table-cell">Age</th>
              <th className="hidden py-2 pr-3 text-right font-semibold sm:table-cell">
                Game Score
              </th>
              <th className="py-2 pr-3 text-right font-semibold">Paid</th>
              <th className="py-2 pr-3 text-right font-semibold">Worth</th>
              <th className="py-2 text-right font-semibold">Difference</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {value.seasons.map((s) => (
              <tr key={s.season}>
                <td className="whitespace-nowrap py-2 pr-3 text-ink">
                  {s.season}
                  {s.status && s.status !== "guaranteed" && (
                    <span className="block text-footer text-muted-foreground">
                      {STATUS[s.status]}
                    </span>
                  )}
                </td>
                <td className="hidden py-2 pr-3 text-right tabular-nums text-muted-foreground sm:table-cell">
                  {s.age ?? "–"}
                </td>
                <td className="hidden py-2 pr-3 text-right tabular-nums text-ink sm:table-cell">
                  {one(s.gameScore)}
                </td>
                <td className="py-2 pr-3 text-right tabular-nums text-ink">
                  {s.salary === undefined
                    ? value.freeAgency?.season === s.season
                      ? value.freeAgency.type
                      : "–"
                    : money(s.salary)}
                </td>
                <td className="py-2 pr-3 text-right tabular-nums text-ink">{money(s.value)}</td>
                <td
                  className={`py-2 text-right tabular-nums ${s.surplus !== undefined && s.surplus < 0 ? "text-low" : "text-ink"}`}
                >
                  {s.surplus === undefined ? "–" : signed(s.surplus)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <details className="max-w-2xl text-footer text-muted-foreground">
          <summary className="cursor-pointer text-link">How this is worked out</summary>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
            <li>
              <strong>Game Score</strong> for {seasonLabel(TARGET_SEASON)} is the projection on the
              Players page. Later seasons apply the age curve a year at a time, with minutes held
              level. Errors grow each year out: next season alone misses by{" "}
              {BACKTEST.modelMae.toFixed(1)} on average.
            </li>
            <li>
              <strong>Worth</strong> is what this league pays for that much production now:{" "}
              {money(MARKET.dollarsPerPoint)} per point above {one(MARKET.replacement)}, the level a
              minimum-salary player gives. Later seasons grow it with the cap, assumed to rise{" "}
              {(CAP_GROWTH * 100).toFixed(1)}% a year (the average of the last three).
            </li>
            <li>
              <strong>Paid</strong> for {seasonLabel(TARGET_SEASON)} is from{" "}
              <a href={CONTRACTS_SOURCE.url} className="underline">
                {CONTRACTS_SOURCE.name}
              </a>
              ; later seasons and options from{" "}
              <a href={CONTRACT_YEARS_SOURCE.url} className="underline">
                {CONTRACT_YEARS_SOURCE.name}
              </a>{" "}
              (as of {CONTRACT_YEARS_SOURCE.asOf}).
              {!value.hasContractYears &&
                " His later seasons weren't found there, so only this season shows."}
            </li>
          </ul>
        </details>
      </section>

      <section aria-labelledby="history" className="flex flex-col gap-3">
        <h2 id="history" className="text-heading text-ink">
          Recent seasons
        </h2>
        <div className="max-w-3xl overflow-x-auto">
          <table className="w-full border-collapse text-blurb">
            <thead>
              <tr className="border-b text-left text-footer text-muted-foreground">
                <th className="py-2 pr-3 font-semibold">Season</th>
                <th className="py-2 pr-3 text-right font-semibold">Games</th>
                <th className="py-2 pr-3 text-right font-semibold">Min</th>
                <th className="py-2 pr-3 text-right font-semibold">Pts</th>
                <th className="py-2 pr-3 text-right font-semibold">Reb</th>
                <th className="py-2 pr-3 text-right font-semibold">Ast</th>
                <th className="py-2 text-right font-semibold">Game Score</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {history.seasons.map((s) => {
                const pg = perGameOf(s);
                return (
                  <tr key={s.season}>
                    <td className="whitespace-nowrap py-2 pr-3 text-ink">
                      {seasonLabel(s.season)}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{s.gp}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{one(s.min / s.gp)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{one(pg.pts)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{one(pg.reb)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{one(pg.ast)}</td>
                    <td className="py-2 text-right tabular-nums text-ink">{one(gameScore(pg))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-footer text-muted-foreground">
          Per game, regular season. Source:{" "}
          <a href={STATS_SOURCE.url} className="underline">
            {STATS_SOURCE.name}
          </a>
          .
        </p>
      </section>

      {team && (
        <section aria-labelledby="moves" className="flex flex-col gap-3">
          <h2 id="moves" className="text-heading text-ink">
            Moves for {fullName(team)}
          </h2>
          <ul className="flex flex-wrap gap-3">
            {[
              { href: `/trade?team=${team.code}`, label: "Check a trade" },
              { href: `/search?team=${team.code}`, label: "Find a deal" },
              { href: `/waive?team=${team.code}`, label: "Waive or stretch him" },
              { href: "/resign", label: "Re-sign him" },
            ].map((a) => (
              <li key={a.label}>
                <Link
                  href={a.href}
                  className="inline-flex rounded-lg border bg-background px-4 py-2 font-semibold text-ink hover:border-slot-border hover:bg-slot"
                >
                  {a.label} →
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

function Fact({
  label,
  value,
  note,
  low,
}: {
  label: string;
  value: string;
  note?: string;
  low?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border bg-background p-4">
      <dt className="text-footer text-muted-foreground">{label}</dt>
      <dd className="text-heading font-semibold tabular-nums text-ink">{value}</dd>
      {note && (
        <dd className={`text-footer ${low ? "text-low" : "text-muted-foreground"}`}>{note}</dd>
      )}
    </div>
  );
}
