import type { Metadata } from "next";
import Link from "next/link";
import { MIDSEASON_SHARE } from "@dwl/player-model/fit";
import { PlayerName } from "@/components/player-name";
import { Th } from "@/components/tip";
import { m1, one, Panel } from "@/components/ui";
import { pct } from "@/lib/briefing";
import { DEADLINE_TEAMS, ENDING_DEALS, LIKELY_TOP6, MIN_WINS, type Standing } from "@/lib/deadline";
import { SKILL_LABEL } from "@/lib/fit-player";
import { nowGs } from "@/lib/now-gs";
import { profileOf } from "@/lib/profiles";
import { ordinal } from "@/lib/ranks";
import { SEASON_INPUTS } from "@/lib/season-inputs";
import { dealHref, SELLER_TOP6 } from "@/lib/targets";
import { dateOf, TRADES_CLOSED } from "@/lib/timing";

export const metadata: Metadata = { title: "Trade deadline · Front Office" };

const GROUPS: { id: Standing; title: string }[] = [
  { id: "in", title: `Likely top 6 (${pct(LIKELY_TOP6)} or better)` },
  { id: "between", title: "In between" },
  { id: "out", title: `Under ${pct(SELLER_TOP6)} for the top 6` },
];
const isOut = (id?: number) => id !== undefined && profileOf(id)?.injury?.status === "Out";

function Teams({ group }: { group: Standing }) {
  const deals = group !== "out";
  return (
    <div className="overflow-x-auto">
      <table className="dt">
        <thead>
          <tr>
            <Th>Team</Th>
            <Th num term="top6">
              Top 6
            </Th>
            {deals && (
              <Th tip="The deal of one or two players for one that adds the most wins, over 82 games with everyone healthy. Opens in the trade lab.">
                Most wins added
              </Th>
            )}
            <Th tip="Its two lowest-ranked skills, if they rank 21st or lower of 30.">
              Weakest at
            </Th>
            <Th>Payroll</Th>
          </tr>
        </thead>
        <tbody>
          {DEADLINE_TEAMS.filter((t) => t.standing === group).map((t) => (
            <tr key={t.code}>
              <td>
                <Link href={`/team/${t.code}`} className="font-semibold text-ink hover:underline">
                  {t.code}
                </Link>
              </td>
              <td className="num">{pct(t.top6)}</td>
              {deals && (
                <td className="min-w-44">
                  {t.deal ? (
                    <Link
                      href={dealHref(t.code, t.deal)}
                      className="text-ink underline decoration-border underline-offset-2 hover:decoration-ink"
                    >
                      <span className="font-semibold">{t.deal.card.name}</span> for{" "}
                      {t.deal.send.map((c) => c.name).join(" and ")}, +{one(t.deal.wins)}
                    </Link>
                  ) : (
                    "–"
                  )}
                </td>
              )}
              <td className="min-w-36">
                {t.needs
                  .map((n) => `${SKILL_LABEL[n.skill].short} (${ordinal(n.rank)})`)
                  .join(", ") || "–"}
              </td>
              <td className={`whitespace-nowrap ${t.tight ? "text-low" : ""}`}>{t.cap}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function DeadlinePage() {
  const deadline = dateOf("deadline").date;
  const counts = (g: Standing) => DEADLINE_TEAMS.filter((t) => t.standing === g).length;
  return (
    <div className="flex flex-col gap-3 p-3 md:p-4">
      <div>
        <h1 className="text-title font-semibold tracking-tight text-ink">
          Trade deadline, February {Number(deadline.slice(8))}
        </h1>
        <p className="mt-1 max-w-3xl text-link text-body">
          {TRADES_CLOSED ? (
            "The deadline has passed. No trades until the season ends."
          ) : (
            <>
              {counts("in")} teams are likely to finish top 6 in their conference, {counts("out")}{" "}
              probably won&apos;t, and {counts("between")} could go either way.
            </>
          )}
        </p>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-3">
          {GROUPS.map((g) => (
            <Panel key={g.id} title={g.title}>
              <Teams group={g.id} />
            </Panel>
          ))}
        </div>
        <Panel
          title={`Contracts ending, on teams under ${pct(SELLER_TOP6)}`}
          action={<span className="text-footer text-muted-foreground">Best player first</span>}
        >
          <div className="overflow-x-auto">
            <table className="dt">
              <thead>
                <tr>
                  <Th>Player</Th>
                  <Th num term="currentGs">
                    GS
                  </Th>
                  <Th num tip="Salary this season.">
                    Salary
                  </Th>
                  <Th tip="Up to three teams still in the race, with wins added over 82 games in a legal deal. Each opens in the trade lab.">
                    Helps most
                  </Th>
                </tr>
              </thead>
              <tbody>
                {ENDING_DEALS.map(({ card, fits }) => (
                  <tr key={card.key}>
                    <td className="whitespace-nowrap">
                      <PlayerName card={card} />{" "}
                      <span className="text-footer text-muted-foreground">{card.team}</span>
                      {isOut(card.id) && <span className="ml-1 text-footer text-low">Out</span>}
                    </td>
                    <td className="num">{one(nowGs(card))}</td>
                    <td className="num">{m1(card.salary)}</td>
                    <td className="whitespace-nowrap">
                      {fits.length
                        ? fits.map((f) => (
                            <Link
                              key={f.code}
                              href={dealHref(f.code, f.deal)}
                              className="mr-3 inline-block py-1 text-ink underline decoration-border underline-offset-2 hover:decoration-ink"
                            >
                              {f.code} +{one(f.deal.wins)}
                            </Link>
                          ))
                        : "–"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
      <details className="max-w-3xl text-footer text-muted-foreground">
        <summary className="cursor-pointer text-link">How the numbers work</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
          <li>
            Groups come only from each team&apos;s odds of a top-6 seed in the season forecast. They
            aren&apos;t reports of who is buying or selling.
          </li>
          <li>
            Deals send one or two players for one. Salaries work under the trade rules, and contract
            values are within {m1(SEASON_INPUTS.topPick)}, what a No. 1 pick is worth. Some need a
            team to open a roster spot first. Recent signings that can&apos;t be traded yet
            aren&apos;t marked, because signing dates aren&apos;t in the data.
          </li>
          <li>
            Wins are for a full season with everyone healthy. After midseason trades, teams have got
            about {Math.round(100 * MIDSEASON_SHARE)}% of that.
          </li>
          <li>
            Players below 6 Game Score are left out. For each player, the six teams he&apos;d help
            most are tried, and only deals worth at least {MIN_WINS} wins are shown.
          </li>
        </ul>
      </details>
    </div>
  );
}
