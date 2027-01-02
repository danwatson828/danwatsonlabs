import { readable } from "@dwl/cba-rules";
import type { Metadata } from "next";
import { PlayerName } from "@/components/player-name";
import { Th } from "@/components/tip";
import { Panel, plus } from "@/components/ui";
import { IMPACT_CHECK, IMPACT_SOURCE, MIN_POSS } from "@/lib/impact";
import { EVERYONE, type PlayerCard } from "@/lib/league";

export const metadata: Metadata = { title: "Second opinion · Front Office" };

const SHOWN = 12;
/** A gap among deep bench players says little, so one of the two ranks has to be this good. */
const TOP = 150;
const ranked = EVERYONE.filter((c) => c.impact?.rank !== undefined);
const gap = (c: PlayerCard) => c.impact!.gsRank! - c.impact!.rank!;
const pool = ranked.filter((c) => Math.min(c.impact!.rank!, c.impact!.gsRank!) <= TOP);
const higher = [...pool].sort((a, b) => gap(b) - gap(a)).slice(0, SHOWN);
const lower = [...pool].sort((a, b) => gap(a) - gap(b)).slice(0, SHOWN);
const best = [...ranked].sort((a, b) => a.impact!.rank! - b.impact!.rank!).slice(0, SHOWN);

const { ours, all, during } = IMPACT_CHECK;
const CHECKS = [
  {
    label: "Before the season",
    a: ours.miss,
    b: all.miss,
    better: all.seasonsBetter,
    seasons: all.seasons,
  },
  ...during.map((d) => ({
    label: `After ${d.games} games`,
    a: d.without,
    b: d.with,
    better: d.seasonsBetter,
    seasons: d.seasons,
  })),
];

function Table({ rows }: { rows: PlayerCard[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="dt">
        <thead>
          <tr>
            <Th>Player</Th>
            <Th num tip={`Rank by current Game Score, of these ${ranked.length} players.`}>
              GS
            </Th>
            <Th num term="impact">
              Impact
            </Th>
            <Th num tip="His offense, in points per 100 possessions against an average player.">
              Off
            </Th>
            <Th num tip="His defense, in points per 100 possessions. Plus is good.">
              Def
            </Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.key}>
              <td className="whitespace-nowrap">
                <PlayerName card={c} />{" "}
                <span className="text-footer text-muted-foreground max-sm:hidden">{c.team}</span>
              </td>
              <td className="num">{c.impact!.gsRank}</td>
              <td className="num font-semibold text-ink">{c.impact!.rank}</td>
              <td className="num">{plus(c.impact!.off)}</td>
              <td className="num">{plus(c.impact!.def)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function SecondOpinionPage() {
  return (
    <div className="flex flex-col gap-3 p-3 md:p-4">
      <div>
        <h1 className="text-title font-semibold tracking-tight text-ink">Second opinion</h1>
        <p className="mt-1 max-w-3xl text-link text-body">
          Game Score comes from the box score, so it misses most defense. This public rating uses
          who was on the floor for every possession. Here&apos;s where the two rank {ranked.length}{" "}
          players most differently.
        </p>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 xl:grid-cols-2">
        <Panel title="Higher on impact">
          <Table rows={higher} />
        </Panel>
        <Panel title="Higher on Game Score">
          <Table rows={lower} />
        </Panel>
        <Panel title={`Top ${SHOWN} on impact`}>
          <Table rows={best} />
        </Panel>
        <Panel title="Team forecast miss, past seasons">
          <div className="overflow-x-auto">
            <table className="dt">
              <thead>
                <tr>
                  <Th>Forecast made</Th>
                  <Th num tip="From our projections, last season and results so far.">
                    Without it
                  </Th>
                  <Th num tip="The same, with the impact rating added.">
                    With it
                  </Th>
                  <Th num tip="Seasons where adding it came closer.">
                    Closer
                  </Th>
                </tr>
              </thead>
              <tbody>
                {CHECKS.map((x) => (
                  <tr key={x.label}>
                    <td>{x.label}</td>
                    <td className="num">{x.a.toFixed(2)}</td>
                    <td className="num font-semibold text-ink">{x.b.toFixed(2)}</td>
                    <td className="num">
                      {x.better} of {x.seasons}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="px-2.5 py-1.5 text-footer text-muted-foreground">
            Average miss on a team&apos;s rating, in points (per 100 possessions before the season,
            per game after). Lower is better. The rating helps early and adds almost nothing by 30
            games, so forecasts don&apos;t use it.
          </p>
        </Panel>
      </div>
      <details className="max-w-3xl text-footer text-muted-foreground">
        <summary className="cursor-pointer text-link">
          How it works, and how far to trust it
        </summary>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
          <li>
            Both ranks count playing time. Impact is his points per 100 possessions above a
            replacement player (−2), times the minutes he plays.
          </li>
          <li>
            The rating&apos;s makers built it knowing how those seasons went, so the real gain may
            be smaller. We show it beside our numbers. Forecasts, worth and trades don&apos;t use
            it.
          </li>
          <li>
            Ratings move a lot early in a season, and a player&apos;s teammates still affect his.
            Treat a big gap as a reason to look closer.
          </li>
          <li>
            The lists need about {MIN_POSS / 2} minutes this season and a top-{TOP} rank on one of
            the two.
          </li>
          <li>
            Ratings:{" "}
            <a href={IMPACT_SOURCE.url} className="underline">
              SportsDataverse
            </a>
            , games before {readable(IMPACT_SOURCE.asOf)}. Updated by hand, so they can trail the
            rest of the site.
          </li>
        </ul>
      </details>
    </div>
  );
}
