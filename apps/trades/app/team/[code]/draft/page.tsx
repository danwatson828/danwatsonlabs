import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { yearRuns } from "@/lib/year-runs";
import type { DraftPick } from "@dwl/cba-rules";
import { ProtectionTool } from "@/components/protection-tool";
import { SlotChart } from "@/components/slot-chart";
import { Tip } from "@/components/tip";
import { m1, Panel, Stat } from "@/components/ui";
import { ViewTabs } from "@/components/view-tabs";
import {
  assetsOf,
  curveValues,
  DRAFT_YEAR,
  draftSummary,
  outlookOf,
  owedOut,
  PICKS,
  PICKS_SOURCE,
  portfolio,
  slotOdds,
  tradableFirsts,
  YEARS,
} from "@/lib/draft";
import { TEAMS } from "@/lib/league";
import { describeTerms, roundName, type PickAsset } from "@/lib/pick-terms";

export async function generateMetadata({
  params,
}: PageProps<"/team/[code]/draft">): Promise<Metadata> {
  const { code } = await params;
  const t = TEAMS.find((x) => x.code === code);
  return { title: t ? `${t.name} draft picks · Front Office` : "Team not found" };
}

const pct = (p: number) => (p >= 0.995 ? "100%" : p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`);
const slot = (s: number, round: number) => `No. ${Math.round(s - (round === 1 ? 0 : 30))}`;

/** Slots (index in round) where `code` makes the pick, as far as the terms say directly. */
function keepMask(p: DraftPick, code: string): boolean[] {
  const base = p.round === 1 ? 1 : 31;
  return Array.from({ length: 30 }, (_, i) => {
    const s = i + base;
    const t = p.terms;
    if (t.type === "owed") return t.to === code;
    if (t.type === "forfeited") return false;
    if (t.type === "split") {
      const r = t.split.find((x) => s >= x.from && s <= x.to);
      return (r?.team ?? p.original) === code;
    }
    if (t.type === "complex") return t.holder === code;
    return true;
  });
}

/** A team's picks: what it holds and what it owes, how each should land, and what it's worth. */
export default async function DraftTab({ params }: PageProps<"/team/[code]/draft">) {
  const { code } = await params;
  const team = TEAMS.find((t) => t.code === code);
  if (!team) notFound();
  const sum = draftSummary(code);
  const rank = portfolio().findIndex((p) => p.code === code) + 1;
  const assets = assetsOf(code);
  const owed = owedOut(code);
  const trade = tradableFirsts(code);
  const odds = slotOdds();
  const own = PICKS.find((p) => p.year === DRAFT_YEAR && p.round === 1 && p.original === code)!;
  const o = outlookOf(own);
  const top4 = o.slots.slice(0, 4).reduce((a, b) => a + b, 0);
  const lottery = o.slots.slice(0, 14).reduce((a, b) => a + b, 0);
  const openYears = trade.filter((t) => t.status === "open").map((t) => t.year);
  // Terms can only go on a first the team holds outright: not one another team can swap for.
  const termYears = openYears.filter((y) =>
    assets.some((a) => a.open && a.year === y && a.round === 1 && a.original === code),
  );
  const keepOwn = o.holders.find((h) => h.team === code)?.p ?? 0;
  const thisYear = assets.filter((a) => a.year === DRAFT_YEAR && a.round === 1);

  const lead =
    `The ${team.name} can expect about ${Math.round(sum.firsts)} first-round picks and ${Math.round(sum.seconds)} second-rounders through ${YEARS.at(-1)}, ` +
    `worth ${m1(sum.value)} in all. That's No. ${rank} of 30. ` +
    `Their own ${DRAFT_YEAR} first should land around ${slot(o.expectedSlot, 1)}` +
    (keepOwn < 0.995 ? `, and it's theirs only ${pct(keepOwn)} of the time. ` : ". ") +
    (openYears.length
      ? `Their own firsts they can trade today, one at a time: ${yearRuns(openYears).join(", ")}.`
      : "No own first can be traded on its own today.");

  return (
    <div className="flex flex-col gap-4 p-3 md:p-4">
      <section className="flex flex-col gap-3">
        <p className="max-w-3xl text-lead text-ink">{lead}</p>
        <div className="grid grid-cols-2 gap-3 rounded-md border bg-panel p-3 sm:grid-cols-4">
          <Stat
            label={<Tip term="draftCapital">Draft capital</Tip>}
            value={m1(sum.value)}
            sub={`No. ${rank} of 30 · firsts ${m1(sum.firstsValue)}`}
          />
          <Stat
            label="Firsts held"
            value={sum.firsts.toFixed(1)}
            sub={`${sum.extraFirsts} from others · ${sum.owedFirsts} owed out`}
          />
          <Stat
            label={<Tip term="expectedSlot">{`Own ${DRAFT_YEAR} first`}</Tip>}
            value={slot(o.expectedSlot, 1)}
            sub={`top 4: ${pct(top4)} · lottery: ${pct(lottery)}`}
          />
          <Stat
            label={<Tip term="stepien">Tradable today</Tip>}
            value={openYears.length ? yearRuns(openYears).join(", ") : "None"}
            sub="own firsts, one at a time"
          />
        </div>
      </section>

      <ViewTabs
        label="Draft pick views"
        views={[
          {
            id: "next",
            label: `${DRAFT_YEAR}`,
            content: (
              <Panel
                title={`${DRAFT_YEAR} draft`}
                action={
                  <span className="text-footer text-muted-foreground">2,000 simulated seasons</span>
                }
                bodyClass="flex flex-wrap gap-px bg-border"
              >
                {[
                  ...(keepOwn < 0.995 ? [{ asset: null as PickAsset | null, pick: own }] : []),
                  ...thisYear.map((a) => ({
                    asset: a,
                    pick:
                      PICKS.find(
                        (p) =>
                          p.year === a.year && p.round === a.round && p.original === a.original,
                      ) ?? own,
                  })),
                ].map(({ asset, pick }) => {
                  const ol = outlookOf(pick);
                  const mask = keepMask(pick, code);
                  const t4 = ol.slots.slice(0, 4).reduce((a, b) => a + b, 0);
                  return (
                    <div
                      key={asset?.id ?? "own"}
                      className="flex min-w-[16rem] flex-1 basis-80 flex-col gap-2 bg-panel p-3"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-semibold text-ink">
                          {asset ? asset.label : `Own ${DRAFT_YEAR} first (owed)`}
                        </span>
                        <span className="tabular-nums text-ink">
                          {asset
                            ? m1(asset.value)
                            : m1(ol.holders.find((h) => h.team === code)?.value ?? 0)}
                        </span>
                      </div>
                      <SlotChart
                        odds={ol.slots}
                        mine={mask}
                        label={`${pick.original} ${pick.year} first: chance of each slot`}
                      />
                      <dl className="grid grid-cols-3 gap-1 text-footer">
                        <div>
                          <dt className="text-muted-foreground">Likely slot</dt>
                          <dd className="font-semibold tabular-nums text-ink">
                            {slot(ol.expectedSlot, 1)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Top 4</dt>
                          <dd className="font-semibold tabular-nums text-ink">{pct(t4)}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">
                            <Tip term="conveys">Theirs</Tip>
                          </dt>
                          <dd className="font-semibold tabular-nums text-ink">
                            {pct(
                              asset ? asset.p : (ol.holders.find((h) => h.team === code)?.p ?? 0),
                            )}
                          </dd>
                        </div>
                      </dl>
                      <p className="text-footer text-muted-foreground">
                        <Tip tip={`Source: ${pick.text}`}>{describeTerms(pick)}</Tip>
                      </p>
                    </div>
                  );
                })}
              </Panel>
            ),
          },
          {
            id: "all",
            label: "Every pick",
            content: (
              <Panel
                title={`Every pick through ${YEARS.at(-1)}`}
                action={
                  <span className="text-footer text-muted-foreground">
                    Value: <Tip term="pickValue">four seasons at market, net of salary</Tip>
                  </span>
                }
              >
                <ol className="divide-y">
                  {YEARS.map((year) => {
                    const held = assets.filter((a) => a.year === year);
                    const gone = owed.filter((x) => x.pick.year === year);
                    return (
                      <li key={year} className="grid gap-2 px-3 py-2.5 md:grid-cols-[4rem_1fr]">
                        <h3 className="font-semibold text-ink">{year}</h3>
                        <ul className="flex flex-col gap-1.5">
                          {held.map((a) => (
                            <PickRow key={a.id} a={a} />
                          ))}
                          {gone.map((x) => (
                            <li
                              key={`${x.pick.year}-${x.pick.round}`}
                              className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 text-link"
                            >
                              <span className="text-muted-foreground">
                                <span className="chip mr-1.5 border-low/40 bg-low-soft text-low">
                                  Owes
                                </span>
                                Own {roundName(x.pick.round)} to{" "}
                                {x.away.map((h) => `${h.team} (${pct(h.p)})`).join(", ") ||
                                  "nobody"}
                              </span>
                              <span className="text-right tabular-nums text-muted-foreground">
                                {m1(x.away.reduce((s, h) => s + h.value, 0))}
                              </span>
                              <span className="col-span-2 text-footer text-subtle">
                                <Tip tip={`Source: ${x.pick.text}`}>{describeTerms(x.pick)}</Tip>
                              </span>
                            </li>
                          ))}
                          {!held.length && !gone.length && (
                            <li className="text-footer text-subtle">No picks this year.</li>
                          )}
                        </ul>
                      </li>
                    );
                  })}
                </ol>
              </Panel>
            ),
          },
          {
            id: "trade",
            label: "Trading firsts",
            content: (
              <Panel
                title={<Tip term="stepien">Trading own firsts</Tip>}
                bodyClass="flex flex-col gap-2 p-3"
              >
                <p className="text-link text-muted-foreground">
                  Which of their own firsts the {team.name} can trade by itself today without
                  breaking the Stepien rule. Trading one changes the answer for the years next to
                  it.
                </p>
                <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {trade.map((t) => (
                    <li
                      key={t.year}
                      className={`flex flex-col rounded border px-2 py-1.5 ${t.status === "open" ? "border-accent/40 bg-accent-soft" : "bg-background"}`}
                    >
                      <span className="font-semibold text-ink">{t.year}</span>
                      <Tip tip={t.why} className="text-footer">
                        {t.status === "open"
                          ? "Can trade"
                          : t.status === "stepien"
                            ? "Stepien rule"
                            : t.status === "blocked"
                              ? "Frozen"
                              : "Already gone"}
                      </Tip>
                    </li>
                  ))}
                </ul>
              </Panel>
            ),
          },
          {
            id: "terms",
            label: "Price terms",
            content: (
              <Panel title="Price terms before you offer them">
                <ProtectionTool
                  me={code}
                  years={YEARS}
                  open={termYears}
                  odds={Object.fromEntries(
                    Object.entries(odds).map(([t, ys]) => [
                      t,
                      Object.fromEntries(Object.entries(ys).map(([y, r]) => [y, r[0]])),
                    ]),
                  )}
                  curve={curveValues()}
                  teams={TEAMS.map((t) => t.code).sort()}
                />
              </Panel>
            ),
          },
        ]}
      />

      <p className="text-footer text-muted-foreground">
        Picks and terms:{" "}
        <a href={PICKS_SOURCE.url} className="underline">
          {PICKS_SOURCE.name}
        </a>
        , as of {PICKS_SOURCE.asOf}. Terms the model can&apos;t follow exactly are marked
        &ldquo;complex&rdquo; and valued as if the team they&apos;re owed to makes the pick. Method
        and checks:{" "}
        <Link href="/draft" className="underline">
          Draft
        </Link>{" "}
        ·{" "}
        <Link href="/glossary#draft" className="underline">
          Glossary
        </Link>
        .
      </p>
    </div>
  );
}

function PickRow({ a }: { a: PickAsset }) {
  return (
    <li className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 text-link">
      <span className="min-w-0 text-ink">
        {a.round === 1 ? (
          <span className="chip mr-1.5 border-series-1/40 bg-series-1/10 text-ink">1st</span>
        ) : (
          <span className="chip mr-1.5 border-border bg-slot text-muted-foreground">2nd</span>
        )}
        <span className="font-semibold">{a.label}</span>
        {a.rough && <span className="ml-1 text-footer text-subtle">(rough)</span>}
      </span>
      <span className="text-right font-semibold tabular-nums text-ink">{m1(a.value)}</span>
      <span className="text-footer text-muted-foreground">
        <Tip tip={`Source: ${a.source}`}>{a.terms}</Tip>
      </span>
      <span className="text-right text-footer tabular-nums text-muted-foreground">
        ~{slot(a.expectedSlot, a.round)}
        {a.p < 0.995 && ` · ${pct(a.p)}`}
      </span>
    </li>
  );
}
