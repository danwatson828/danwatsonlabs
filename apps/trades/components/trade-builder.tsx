"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  checkTrade,
  findTrades,
  type TradeOption,
  type ProjectedLeagueYear,
  type Roster,
  type TeamStatus,
  type TeamVerdict,
  type TradeTeam,
} from "@dwl/cba-rules";
import { compareScenario, type ScenarioPlayer } from "@dwl/cba-rules/scenario";
import { ratesName, taxHistoryOf } from "@/lib/tax-history";
import { rosterYearsAfter } from "@dwl/player-model/draft";
import {
  absenceSteps,
  rotationShift,
  type Absence,
  type Fixture,
  type Played,
  type SeasonModel,
  type SeasonTeam,
} from "@dwl/player-model/season";
import { CapBar } from "@/components/cap-bar";
import { DealSim, type DraftInputs } from "@/components/deal-sim";
import { Th, Tip } from "@/components/tip";
import { usePlayerDrawer } from "@/components/player-drawer";
import { CapChip, m1, one, plus, Panel, signed } from "@/components/ui";
import { ViewTabs } from "@/components/view-tabs";
import {
  canSwap,
  dealPicks,
  isPickKey,
  parsePickKey,
  pickKey,
  PROTECTIONS,
  stepienFor,
  type DealPick,
  type DealTerms,
  type PicksData,
} from "@/lib/deal-picks";
import { DealFit } from "@/components/deal-fit";
import { dealWorth } from "@/lib/deal-worth";
import { spreadAfter } from "@dwl/player-model/fit";
import { nowGs } from "@/lib/now-gs";
import { swapWins } from "@/lib/fit-player";
import type { PlayerCard } from "@/lib/league";
import type { PickAsset } from "@/lib/pick-terms";

/**
 * Build a trade by clicking pieces. Both rosters sit side by side as tiles; the deal tray,
 * the rules verdict and the cap rail update on every click. Rules come from cba-rules
 * (checkTrade, findTrades, compareScenario); this only wires them to the pieces.
 */

interface TeamLite {
  code: string;
  name: string;
  payroll: number;
  /** Standard contracts on the roster today; the books can also hold players since waived. */
  roster?: number;
}

const STATUS: Record<TeamStatus, { label: string; tone: string }> = {
  legal: { label: "Works", tone: "border-accent/30 bg-accent-soft text-accent" },
  not_legal: { label: "Doesn't work", tone: "border-low/40 bg-low-soft text-low" },
  needs_consent: { label: "Needs a player's OK", tone: "border-border bg-slot text-ink" },
  needs_roster_move: { label: "Needs a roster move", tone: "border-border bg-slot text-ink" },
  cant_tell: { label: "Can't tell yet", tone: "border-border bg-slot text-ink" },
};

/** The season under way, as the trade lab needs it: built on the server from lib/season. */
export interface SeasonInputs {
  teams: SeasonTeam[];
  fixtures: Fixture[];
  /** Results so far, for tiebreakers. */
  played: Played[];
  /** Who's out and what it costs his team, by player card key. */
  absences: (Absence & { key: string })[];
  /** Rating points per point of Game Score sitting out. */
  absenceCost: number;
  model: SeasonModel;
  perGs: number;
  /** The same for a trade's effect on the rest of this season, and its standard error. */
  tradePerGs: number;
  tradePerGsSd: number;
  playerSd: number;
  /** Wins per 82 games for each point of scoring margin. */
  winsPerPoint: number;
  /** What the No. 1 pick returns beyond his pay: the most a pick could add to even out a deal. */
  topPick: number;
  seed: number;
  /** First day after the trade deadline: a deal made at the deadline helps from here. */
  afterDeadline: string;
  /** The deadline has passed and the season isn't over. */
  tradesClosed: boolean;
}
const today = () => new Date().toISOString().slice(0, 10);
const sum = (cs: PlayerCard[]) => cs.reduce((a, c) => a + c.salary, 0);
const live = (cs: PlayerCard[]) => cs.filter((c) => !c.dead);
/** A deal the salaries allow, even if a team has to open a roster spot first. */
const doable = (o: TradeOption) =>
  o.verdicts.every((v) => v.status === "legal" || v.status === "needs_roster_move");
const overfull = (o: TradeOption) =>
  o.verdicts.filter((v) => v.status === "needs_roster_move").map((v) => v.team);
const scen = (cs: PlayerCard[]): ScenarioPlayer[] =>
  cs.map((c) => ({ name: c.key, seasons: c.years }));

let booksCache: Promise<Record<string, PlayerCard[]>> | undefined;
const loadBooks = () => (booksCache ??= fetch("/books").then((r) => r.json()));
let picksCache: Promise<PicksData> | undefined;
const loadPicks = () => (picksCache ??= fetch("/picks").then((r) => r.json()));
const pickId = (k: string) => parsePickKey(k)?.id;

const impactSum = (cards: PlayerCard[]) => cards.reduce((a, c) => a + (c.impact?.added ?? 0), 0);

export function TradeBuilder({
  me,
  books,
  teams,
  years,
  season,
  drafts,
}: {
  me: string;
  books: PlayerCard[];
  teams: TeamLite[];
  years: ProjectedLeagueYear[];
  season: SeasonInputs;
  drafts: DraftInputs;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const { open } = usePlayerDrawer();
  const [league, setLeague] = useState<Record<string, PlayerCard[]> | null>(null);
  const [picks, setPicks] = useState<PicksData | null>(null);
  const [side, setSide] = useState<"mine" | "theirs">("mine");
  const [view, setView] = useState("pieces");
  const [sortIdeas, setSortIdeas] = useState<"wins" | "value">("wins");
  const [allIdeas, setAllIdeas] = useState(false);
  const partner = teams.some((t) => t.code === params.get("with") && t.code !== me)
    ? params.get("with")!
    : teams.find((t) => t.code !== me)!.code;
  const sendQ = params.getAll("send").join("|");
  const getQ = params.getAll("get").join("|");
  const send = useMemo(() => (sendQ ? sendQ.split("|") : []), [sendQ]);
  const get = useMemo(() => (getQ ? getQ.split("|") : []), [getQ]);

  useEffect(() => {
    loadBooks().then(setLeague);
    loadPicks()
      .then(setPicks)
      .catch(() => undefined);
  }, []);

  const setDeal = (next: { with?: string; send?: string[]; get?: string[] }) => {
    const q = new URLSearchParams();
    q.set("with", next.with ?? partner);
    for (const k of next.send ?? send) q.append("send", k);
    for (const k of next.get ?? get) q.append("get", k);
    router.replace(`${path}?${q}`, { scroll: false });
  };
  const toggle = (list: string[], k: string) =>
    list.includes(k) ? list.filter((x) => x !== k) : [...list, k];
  /** Add or take out a pick, whatever terms it carries. */
  const togglePick = (list: string[], id: string) =>
    list.some((k) => pickId(k) === id)
      ? list.filter((k) => pickId(k) !== id)
      : [...list, pickKey(id)];
  const setTerms = (list: string[], key: string, terms: DealTerms) =>
    list.map((k) => (k === key ? pickKey(pickId(k)!, terms) : k));

  const mine = useMemo(() => live(books), [books]);
  const theirsAll = useMemo(() => league?.[partner] ?? [], [league, partner]);
  const theirs = useMemo(() => live(theirsAll), [theirsAll]);
  const out = useMemo(() => mine.filter((c) => send.includes(c.key)), [mine, send]);
  const inc = useMemo(() => theirs.filter((c) => get.includes(c.key)), [theirs, get]);
  const meT = teams.find((t) => t.code === me)!;
  const themT = teams.find((t) => t.code === partner)!;
  const outPicks = useMemo(
    () => (picks ? dealPicks(send.filter(isPickKey), me, partner, picks) : []),
    [picks, send, me, partner],
  );
  const inPicks = useMemo(
    () => (picks ? dealPicks(get.filter(isPickKey), partner, me, picks) : []),
    [picks, get, me, partner],
  );
  // Nothing is judged until the partner's books (and picks, if the deal has any) are in, so the
  // rail never shows half a deal.
  const hasPicks = [...send, ...get].some(isPickKey);
  const ready =
    league !== null &&
    (picks !== null || !hasPicks) &&
    out.length + inc.length + outPicks.length + inPicks.length > 0;
  const stepien = useMemo(
    () =>
      ready && picks && outPicks.length + inPicks.length > 0
        ? [
            { team: me, ...stepienFor(me, outPicks, inPicks, picks) },
            { team: partner, ...stepienFor(partner, inPicks, outPicks, picks) },
          ]
        : [],
    [ready, picks, outPicks, inPicks, me, partner],
  );
  const stepienBad = stepien.find((s) => s.status === "not_legal");

  const verdicts = useMemo<TeamVerdict[]>(() => {
    if (!ready || !league) return [];
    const side = (
      t: TeamLite,
      roster: PlayerCard[],
      o: PlayerCard[],
      i: PlayerCard[],
    ): TradeTeam => ({
      team: t.code,
      teamSalaryBefore: t.payroll,
      apronSalaryAfter: t.payroll - sum(o) + sum(i),
      phase: "regular_season",
      rosterBefore: t.roster ?? roster.length,
      outgoing: o.map((c) => ({ name: c.name, salary: c.salary })),
      incoming: i.map((c) => ({ name: c.name, salary: c.salary })),
    });
    return checkTrade(
      { tradeDate: today(), teams: [side(meT, mine, out, inc), side(themT, theirs, inc, out)] },
      years[0]!,
    );
  }, [ready, league, meT, themT, mine, theirs, out, inc, years]);

  const seasons = useMemo(
    () =>
      ready
        ? compareScenario(
            scen(books),
            [{ kind: "trade", out: out.map((c) => c.key), in: scen(inc) }],
            years,
            {
              league: years[0]!,
              taxHistory: taxHistoryOf(me),
            },
          )
        : null,
    [ready, books, out, inc, years, me],
  );

  // Change in wins: each top 8 before and after and the strength change that implies,
  // and each roster's years in the league after it. DealSim plays the seasons and drafts.
  const moves = useMemo(() => {
    if (!ready) return null;
    // A rookie counts for his slot's rookie average, as in the forecast.
    const rp = (cs: PlayerCard[]) =>
      cs.flatMap((c) => {
        const gs = nowGs(c);
        return gs === undefined
          ? []
          : [{ key: c.key, gs, sd: spreadAfter(c.soFar?.gp ?? 0, season.playerSd) }];
      });
    const outKeys = new Set(out.map((c) => c.key));
    const incKeys = new Set(inc.map((c) => c.key));
    const opts = {
      perGs: season.tradePerGs,
      perGsSd: season.tradePerGsSd,
      playerSd: season.playerSd,
    };
    const ages = (cs: PlayerCard[]) =>
      cs.map((c) => ({ years: c.exp ?? drafts.carryover[0]!.meanExperience, minutes: c.min ?? 0 }));
    const now = (code: string) =>
      drafts.experience[season.teams.findIndex((t) => t.code === code)] ?? {
        years: drafts.carryover[0]!.meanExperience,
        minutes: 0,
      };
    const mineAfter = rp([...mine.filter((c) => !outKeys.has(c.key)), ...inc]);
    const theirsAfter = rp([...theirs.filter((c) => !incKeys.has(c.key)), ...out]);
    // A hurt player's missed games go with him to his new team.
    const outFor = (code: string, roster: typeof mineAfter) => {
      const keys = new Set(roster.map((p) => p.key));
      const hurt = season.absences.filter((a) => keys.has(a.key));
      return absenceSteps(code, roster, hurt, season.absenceCost);
    };
    return {
      shifts: {
        [me]: rotationShift(rp(mine), mineAfter, opts),
        [partner]: rotationShift(rp(theirs), theirsAfter, opts),
      },
      absences: [
        ...season.absences.filter((a) => a.code !== me && a.code !== partner),
        ...outFor(me, mineAfter),
        ...outFor(partner, theirsAfter),
      ],
      years: {
        [me]: rosterYearsAfter(now(me), ages(out), ages(inc)),
        [partner]: rosterYearsAfter(now(partner), ages(inc), ages(out)),
      },
    };
  }, [ready, out, inc, mine, theirs, season, drafts, me, partner]);

  // Ideas: packages from every team that make your outgoing pieces work, or packages of
  // yours that make the pieces you want work.
  const ideas = useMemo(() => {
    if (!league || (!out.length && !inc.length) || (out.length && inc.length)) return [];
    const roster = (code: string, cs: PlayerCard[]): Roster => {
      const t = teams.find((x) => x.code === code)!;
      return {
        team: code,
        teamSalary: t.payroll,
        rosterSize: t.roster ?? live(cs).length,
        players: live(cs)
          .filter((c) => c.salary > 0)
          .map((c) => ({ name: c.key, salary: c.salary })),
      };
    };
    if (out.length) {
      const res = findTrades(
        {
          tradeDate: today(),
          team: roster(me, books),
          sending: out.map((c) => c.key),
          partners: teams
            .filter((t) => t.code !== me)
            .map((t) => roster(t.code, league[t.code] ?? [])),
          maxIncoming: 2,
        },
        years[0]!,
      );
      return res.options.filter(doable).map((o) => ({
        team: o.partner,
        keys: o.incoming.map((p) => p.name),
        mine: false,
        full: overfull(o),
      }));
    }
    const res = findTrades(
      {
        tradeDate: today(),
        team: roster(partner, theirsAll),
        sending: inc.map((c) => c.key),
        partners: [roster(me, books)],
        maxIncoming: 2,
      },
      years[0]!,
    );
    return res.options.filter(doable).map((o) => ({
      team: me,
      keys: o.incoming.map((p) => p.name),
      mine: true,
      full: overfull(o),
    }));
  }, [league, out, inc, teams, me, books, partner, theirsAll, years]);

  const byKey = useMemo(() => {
    const m = new Map<string, PlayerCard>();
    for (const c of books) m.set(c.key, c);
    if (league) for (const cs of Object.values(league)) for (const c of cs) m.set(c.key, c);
    return m;
  }, [books, league]);

  const ranked = useMemo(() => {
    const worth = (cs: PlayerCard[]) => cs.reduce((a, c) => a + (dealWorth(c) ?? 0), 0);
    const winsFrom = (roster: PlayerCard[], gone: PlayerCard[], added: PlayerCard[]) =>
      swapWins(roster, gone, added, season);
    const packages = ideas
      .map((i) => {
        const cards = i.keys.map((k) => byKey.get(k)!).filter(Boolean);
        const [sent, got] = i.mine ? [cards, inc] : [out, cards];
        return { ...i, cards, sent, got, value: worth(got) - worth(sent) };
      })
      // A gap a first-round pick could cover.
      .filter((i) => allIdeas || Math.abs(i.value) <= season.topPick)
      .map((i) => ({ ...i, wins: winsFrom(mine, i.sent, i.got) }))
      .sort((a, b) => (sortIdeas === "wins" ? b.wins - a.wins : b.value - a.value));
    return {
      count: packages.length,
      top: packages.slice(0, 12).map((i) => {
        const other = i.mine ? partner : i.team;
        const roster = i.mine ? theirsAll : (league?.[other] ?? []);
        return { ...i, other, otherWins: winsFrom(live(roster), i.got, i.sent) };
      }),
    };
  }, [ideas, byKey, mine, out, inc, season, sortIdeas, allIdeas, league, partner, theirsAll]);

  const worthIn = inc.reduce((a, c) => a + (c.worth?.[0] ?? 0), 0);
  const worthOut = out.reduce((a, c) => a + (c.worth?.[0] ?? 0), 0);
  const gsIn = inc.reduce((a, c) => a + (nowGs(c) ?? 0), 0);
  const gsOut = out.reduce((a, c) => a + (nowGs(c) ?? 0), 0);
  const after = meT.payroll - sum(out) + sum(inc);
  const myVerdict = verdicts.find((v) => v.team === me);
  const realCost = seasons
    ? sum(inc) - sum(out) + seasons[0]!.afterOutlook.tax - seasons[0]!.beforeOutlook.tax
    : 0;
  const worst = verdicts.toSorted(
    (a, b) => Object.keys(STATUS).indexOf(b.status) - Object.keys(STATUS).indexOf(a.status),
  );
  const ruled = !ready
    ? undefined
    : (worst.find((v) => v.status === "not_legal") ??
      worst.find((v) => v.status !== "legal") ??
      worst[0]);
  const overall: { team: string; status: TeamStatus } | undefined =
    ruled && ruled.status !== "not_legal" && stepienBad
      ? { team: stepienBad.team, status: "not_legal" }
      : ruled;
  // One side is still empty and the rules don't pass yet: say what's missing, not a cap ruling.
  const empty =
    !inc.length && !inPicks.length ? "gets" : !out.length && !outPicks.length ? "sends" : null;
  const unfinished = overall?.status === "not_legal" ? empty : null;
  const chip = !overall
    ? undefined
    : unfinished
      ? { tone: "border-border text-muted-foreground", label: `Add what ${me} ${unfinished}` }
      : {
          tone: STATUS[overall.status].tone,
          label:
            overall.status === "legal"
              ? "Works for both teams"
              : `${overall.team}: ${STATUS[overall.status].label}`,
        };
  const problems = unfinished
    ? []
    : [
        ...verdicts
          .filter((v) => v.status !== "legal")
          .flatMap((v) => v.reasons.slice(0, 2).map((r) => `${v.team}: ${r}`)),
        ...stepien
          .filter((s) => s.status === "not_legal")
          .map((s) => `${s.team}: ${s.explanation}`),
      ];
  // Surplus over the years each piece covers: contracts for players, four seasons for picks.
  const surplusOf = (cs: PlayerCard[]) => cs.reduce((a, c) => a + (dealWorth(c) ?? 0), 0);
  const pickSum = (ds: DealPick[]) => ds.reduce((a, d) => a + d.value, 0);
  const net = surplusOf(inc) + pickSum(inPicks) - surplusOf(out) - pickSum(outPicks);

  return (
    <div
      className={`grid grid-cols-[minmax(0,1fr)] gap-3 p-3 md:p-4 xl:grid-cols-[minmax(0,1fr)_18rem] ${ready ? "max-md:pb-24" : ""}`}
    >
      <div className="flex min-w-0 flex-col gap-3">
        {/* Deal tray */}
        <section id="deal" className="panel scroll-mt-16" aria-label="The deal">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
            <label className="flex items-center gap-2 text-link">
              <span className="label">Trade with</span>
              <select
                value={partner}
                onChange={(e) => setDeal({ with: e.target.value, get: [] })}
                className="rounded border bg-background px-2 py-1 text-link font-semibold text-ink"
              >
                {teams
                  .filter((t) => t.code !== me)
                  .toSorted((a, b) => a.name.localeCompare(b.name))
                  .map((t) => (
                    <option key={t.code} value={t.code}>
                      {t.name}
                    </option>
                  ))}
              </select>
            </label>
            <div className="flex items-center gap-2" role="status">
              {chip ? (
                <span className={`chip ${chip.tone}`}>{chip.label}</span>
              ) : (
                <span className="text-footer text-muted-foreground">
                  Tap players or picks below to build a deal
                </span>
              )}
              {ready && (
                <button
                  type="button"
                  onClick={() => setDeal({ send: [], get: [] })}
                  className="text-footer font-semibold text-muted-foreground underline hover:text-ink"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
          <div className="grid divide-y sm:grid-cols-2 sm:divide-x sm:divide-y-0">
            <Tray
              title={`${me} sends`}
              cards={out}
              picks={outPicks}
              loading={send.length > 0 && (!league || (hasPicks && !picks))}
              swapOk={(a) => !!picks && canSwap(a, partner, picks)}
              onRemove={(k) => setDeal({ send: send.filter((x) => x !== k) })}
              onTerms={(k, t) => setDeal({ send: setTerms(send, k, t) })}
            />
            <Tray
              title={`${me} gets`}
              cards={inc}
              picks={inPicks}
              loading={get.length > 0 && (!league || (hasPicks && !picks))}
              swapOk={(a) => !!picks && canSwap(a, me, picks)}
              onRemove={(k) => setDeal({ get: get.filter((x) => x !== k) })}
              onTerms={(k, t) => setDeal({ get: setTerms(get, k, t) })}
            />
          </div>
          {season.tradesClosed && (
            <p className="border-b px-3 py-2 text-footer text-low">
              The trade deadline has passed, so no deal can be made until after the season. Win
              numbers show what it would be worth if it could happen today.
            </p>
          )}
          {problems.length > 0 && (
            <ul className="border-t px-3 py-2 text-footer">
              {problems.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
          {outPicks.length + inPicks.length > 0 && (
            <p className="border-t px-3 py-1.5 text-footer text-muted-foreground">
              Picks carry no salary, so they don&apos;t change the salary match. Pick values are{" "}
              <Tip term="pickValue">four seasons of worth minus pay</Tip>, weighted by the chance
              each conveys.
            </p>
          )}
        </section>

        <ViewTabs
          label="Trade lab views"
          value={view}
          onChange={setView}
          views={[
            {
              id: "pieces",
              label: "Players & picks",
              content: (
                <>
                  {/* Pieces: both sides on a wide screen, one at a time on a phone */}
                  <div
                    className="inline-flex self-start rounded border bg-panel p-0.5 lg:hidden"
                    role="tablist"
                    aria-label="Whose pieces"
                  >
                    {(
                      [
                        ["mine", `${me} · yours`],
                        ["theirs", `${partner} · theirs`],
                      ] as const
                    ).map(([k, l]) => (
                      <button
                        key={k}
                        type="button"
                        role="tab"
                        aria-selected={side === k}
                        onClick={() => setSide(k)}
                        className={`rounded px-3 py-1.5 text-link font-semibold ${side === k ? "bg-ink text-background" : "text-muted-foreground"}`}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                  <div className="grid gap-3 lg:grid-cols-2">
                    <Pieces
                      className={side === "mine" ? "" : "hidden lg:block"}
                      title={`${me} · your pieces`}
                      cards={mine}
                      picked={send}
                      assets={picks?.teams[me]?.assets}
                      onPickAsset={(id) => setDeal({ send: togglePick(send, id) })}
                      onPick={(k) => setDeal({ send: toggle(send, k) })}
                      onInfo={(c) =>
                        open(c, {
                          label: send.includes(c.key) ? "Take out of the deal" : "Add to the deal",
                          run: () => setDeal({ send: toggle(send, c.key) }),
                        })
                      }
                    />
                    <Pieces
                      className={side === "theirs" ? "" : "hidden lg:block"}
                      title={`${partner} · their pieces`}
                      cards={theirs}
                      picked={get}
                      loading={!league}
                      assets={picks?.teams[partner]?.assets}
                      onPickAsset={(id) => setDeal({ get: togglePick(get, id) })}
                      onPick={(k) => setDeal({ get: toggle(get, k) })}
                      onInfo={(c) =>
                        open(c, {
                          label: get.includes(c.key)
                            ? "Take out of the deal"
                            : "Ask for this player",
                          run: () => setDeal({ get: toggle(get, c.key) }),
                        })
                      }
                    />
                  </div>
                </>
              ),
            },
            {
              id: "sim",
              label: "Impact",
              content: moves ? (
                <>
                  <DealSim
                    me={me}
                    partner={partner}
                    season={season}
                    drafts={drafts}
                    shifts={moves.shifts}
                    absences={moves.absences}
                    years={moves.years}
                    picks={picks}
                    dealPicks={[...outPicks, ...inPicks]}
                    active={view === "sim"}
                  >
                    {league && (out.length > 0 || inc.length > 0) && (
                      <DealFit
                        league={league}
                        opts={{ perGs: season.perGs, winsPerPoint: season.winsPerPoint }}
                        sides={[
                          {
                            code: me,
                            before: mine,
                            after: [...mine.filter((c) => !out.includes(c)), ...inc],
                            incoming: inc,
                          },
                          {
                            code: partner,
                            before: theirs,
                            after: [...theirs.filter((c) => !inc.includes(c)), ...out],
                            incoming: out,
                          },
                        ]}
                      />
                    )}
                  </DealSim>
                </>
              ) : (
                <p className="panel px-3 py-4 text-link text-muted-foreground">
                  Add players or picks to the deal, then simulate the rest of the season and the
                  next drafts with and without it.
                </p>
              ),
            },
            {
              id: "ideas",
              label: "Find a deal",
              content: (
                <>
                  {/* Ideas */}
                  {ideas.length > 0 && (
                    <Panel
                      title={`${out.length ? "Packages" : `${me} packages`} that match salaries`}
                      action={
                        <span className="text-footer text-muted-foreground">
                          {ranked.top.length < ranked.count
                            ? `top ${ranked.top.length} of ${ranked.count.toLocaleString()}`
                            : ranked.count}
                        </span>
                      }
                    >
                      <div className="flex flex-wrap gap-x-4 gap-y-1 border-b px-3 py-2 text-footer">
                        <Choice
                          label="Show"
                          value={allIdeas}
                          onPick={setAllIdeas}
                          options={[
                            [false, "Close in value"],
                            [true, "All"],
                          ]}
                        />
                        <Choice
                          label="Sort by"
                          value={sortIdeas}
                          onPick={setSortIdeas}
                          options={[
                            ["wins", `${me} wins`],
                            ["value", "Contract value"],
                          ]}
                        />
                      </div>
                      {ranked.top.length > 0 ? (
                        <ul className="grid gap-px bg-border sm:grid-cols-2 lg:grid-cols-3">
                          {ranked.top.map((i) => (
                            <li key={i.team + i.keys.join()} className="bg-panel">
                              <button
                                type="button"
                                onClick={() => {
                                  setDeal(
                                    i.mine ? { send: i.keys } : { with: i.team, get: i.keys },
                                  );
                                  setView("sim");
                                }}
                                className="flex h-full w-full flex-col gap-1 p-3 text-left hover:bg-slot"
                              >
                                <span className="label">
                                  {i.mine ? `${me} sends` : `From ${i.team}`}
                                </span>
                                {i.cards.map((c) => (
                                  <span
                                    key={c.key}
                                    className="flex justify-between gap-2 text-link"
                                  >
                                    <span className="truncate font-semibold text-ink">
                                      {c.name}
                                    </span>
                                    <span className="shrink-0 tabular-nums text-muted-foreground">
                                      {m1(c.salary)}
                                    </span>
                                  </span>
                                ))}
                                {(
                                  [
                                    [me, i.wins, i.value],
                                    [i.other, i.otherWins, -i.value],
                                  ] as const
                                ).map(([code, wins, value]) => (
                                  <span
                                    key={code}
                                    className="grid grid-cols-[2.5rem_1fr_auto] gap-2 text-footer tabular-nums"
                                  >
                                    <span className="text-muted-foreground">{code}</span>
                                    <span className={tone(wins, 0.05)}>{plusWins(wins)}</span>
                                    <span className={tone(value, 5e4)}>{signed(value)}</span>
                                  </span>
                                ))}
                                {i.full.length > 0 && (
                                  <span className="text-footer text-muted-foreground">
                                    {i.full.join(" and ")} must open a roster spot first
                                  </span>
                                )}
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="px-3 py-4 text-link text-muted-foreground">
                          None of the {ideas.length.toLocaleString()} packages that match salaries
                          are close in value. Choose All to see them.
                        </p>
                      )}
                      <p className="border-t px-3 py-2 text-footer text-muted-foreground">
                        Each team&apos;s change in wins over 82 games, then in{" "}
                        <Tip term="surplus">contract value</Tip>. Close in value: the gap is at most{" "}
                        {m1(season.topPick)}, what a No. 1 pick is worth, so a pick could cover it.
                      </p>
                    </Panel>
                  )}
                  {ready && league && !ideas.length && !(out.length && inc.length) && (
                    <p className="panel px-3 py-4 text-link text-muted-foreground">
                      No package of one or two players makes the salaries work for this.
                    </p>
                  )}
                  {out.length > 0 && inc.length > 0 && (
                    <p className="panel px-3 py-4 text-link text-muted-foreground">
                      Both sides have players. Clear one side to see packages for it.
                    </p>
                  )}
                  {!out.length && !inc.length && (
                    <p className="panel px-3 py-4 text-link text-muted-foreground">
                      Pick a player to send or to ask for, and this lists packages that make the
                      salaries work.
                    </p>
                  )}
                </>
              ),
            },
          ]}
        />
      </div>

      {/* Rail: updates with every click */}
      <aside className="flex min-w-0 flex-col gap-3 xl:sticky xl:top-12 xl:self-start">
        <ViewTabs
          label="Deal summary"
          views={[
            {
              id: "value",
              label: "Value",
              content: ready ? (
                <Panel title="What changes">
                  <dl className="grid grid-cols-[1fr_auto_auto] gap-x-3 gap-y-1 px-3 py-2 text-link">
                    <dt className="label">This season</dt>
                    <dd className="label text-right">Out</dd>
                    <dd className="label text-right">In</dd>
                    <dt className="text-muted-foreground">Salary</dt>
                    <dd className="text-right tabular-nums">{m1(sum(out))}</dd>
                    <dd className="text-right tabular-nums">{m1(sum(inc))}</dd>
                    <dt className="text-muted-foreground">Worth</dt>
                    <dd className="text-right tabular-nums">{m1(worthOut)}</dd>
                    <dd
                      className={`text-right tabular-nums ${worthIn >= worthOut ? "text-accent" : "text-low"}`}
                    >
                      {m1(worthIn)}
                    </dd>
                    <dt className="text-muted-foreground">Current GS</dt>
                    <dd className="text-right tabular-nums">{one(gsOut)}</dd>
                    <dd
                      className={`text-right tabular-nums ${gsIn >= gsOut ? "text-accent" : "text-low"}`}
                    >
                      {one(gsIn)}
                    </dd>
                    {[...out, ...inc].every((c) => c.impact?.added !== undefined) && (
                      <>
                        <dt className="text-muted-foreground">
                          <Tip tip="A second opinion: points a game over a bench player, from a public rating that counts defense. It doesn't change any other number here.">
                            Impact rating
                          </Tip>
                        </dt>
                        <dd className="text-right tabular-nums">{plus(impactSum(out))}</dd>
                        <dd
                          className={`text-right tabular-nums ${impactSum(inc) >= impactSum(out) ? "text-accent" : "text-low"}`}
                        >
                          {plus(impactSum(inc))}
                        </dd>
                      </>
                    )}
                    <dt className="label col-span-3 pt-2">Over the years</dt>
                    <dt className="text-muted-foreground">
                      <Tip tip="Worth minus pay over the seasons each player is under contract. Rookies with no projection count at what their draft slot usually returns, updated by their games.">
                        Contract value
                      </Tip>
                    </dt>
                    <dd className="text-right tabular-nums">{signed(surplusOf(out))}</dd>
                    <dd className="text-right tabular-nums">{signed(surplusOf(inc))}</dd>
                    <dt className="text-muted-foreground">
                      <Tip term="pickValue">Picks</Tip>
                    </dt>
                    <dd className="text-right tabular-nums">{m1(pickSum(outPicks))}</dd>
                    <dd className="text-right tabular-nums">{m1(pickSum(inPicks))}</dd>
                    <dt className="font-semibold text-ink">Net for {me}</dt>
                    <dd
                      className={`col-span-2 text-right font-semibold tabular-nums ${net >= 0 ? "text-accent" : "text-low"}`}
                    >
                      {signed(net)}
                    </dd>
                  </dl>
                </Panel>
              ) : (
                <Panel
                  title={`${me} payroll`}
                  action={
                    ready ? (
                      <span className="text-footer tabular-nums">
                        {signed(after - meT.payroll)}
                      </span>
                    ) : undefined
                  }
                  bodyClass="flex flex-col gap-2 p-3"
                >
                  <CapBar
                    payroll={meT.payroll}
                    after={ready ? after : undefined}
                    lines={years[0]!}
                  />
                  <div className="flex items-center justify-between text-link">
                    <span className="tabular-nums text-ink">
                      {m1(meT.payroll)}
                      {ready && ` → ${m1(after)}`}
                    </span>
                    {seasons && <CapChip position={seasons[0]!.afterOutlook.position} />}
                  </div>
                  <p className="text-footer text-muted-foreground">
                    Solid bar now, striped bar after the deal.
                  </p>
                </Panel>
              ),
            },
            {
              id: "money",
              label: "Payroll & tax",
              content: (
                <>
                  <Panel
                    title={`${me} payroll`}
                    action={
                      ready ? (
                        <span className="text-footer tabular-nums">
                          {signed(after - meT.payroll)}
                        </span>
                      ) : undefined
                    }
                    bodyClass="flex flex-col gap-2 p-3"
                  >
                    <CapBar
                      payroll={meT.payroll}
                      after={ready ? after : undefined}
                      lines={years[0]!}
                    />
                    <div className="flex items-center justify-between text-link">
                      <span className="tabular-nums text-ink">
                        {m1(meT.payroll)}
                        {ready && ` → ${m1(after)}`}
                      </span>
                      {seasons && <CapChip position={seasons[0]!.afterOutlook.position} />}
                    </div>
                    <p className="text-footer text-muted-foreground">
                      Solid bar now, striped bar after the deal.
                    </p>
                  </Panel>
                  {seasons && myVerdict && (
                    <Panel
                      title="Tax and aprons"
                      action={<CapChip position={seasons[0]!.afterOutlook.position} />}
                      bodyClass="flex flex-col gap-2 p-3 text-link"
                    >
                      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                        <dt className="text-muted-foreground">
                          <Tip term="tax">Tax bill this season</Tip>
                        </dt>
                        <dd className="text-right tabular-nums">
                          {m1(seasons[0]!.beforeOutlook.tax)} →{" "}
                          <strong>{m1(seasons[0]!.afterOutlook.tax)}</strong>
                        </dd>
                        <dt className="text-muted-foreground">
                          <Tip tip="Salary added or shed this season plus the change in the tax bill: what the deal costs the owner.">
                            Real cost this season
                          </Tip>
                        </dt>
                        <dd
                          className={`text-right font-semibold tabular-nums ${realCost > 0 ? "text-low" : "text-accent"}`}
                        >
                          {signed(realCost)}
                        </dd>
                        {seasons[1] && (
                          <>
                            <dt className="text-muted-foreground">Tax bill {seasons[1].season}</dt>
                            <dd className="text-right tabular-nums">
                              {m1(seasons[1].beforeOutlook.tax)} → {m1(seasons[1].afterOutlook.tax)}
                            </dd>
                          </>
                        )}
                      </dl>
                      {myVerdict.hardCapAfter ? (
                        <p className="rounded-sm border-l-2 border-low bg-low-soft px-2 py-1 text-footer text-ink">
                          <Tip term="hardCap">Hard-capped</Tip> at the {myVerdict.hardCapAfter}{" "}
                          apron for the rest of the season
                          {myVerdict.matching.method === "expanded"
                            ? ": it takes back more salary than a straight match allows (expanded exception)."
                            : myVerdict.matching.method === "aggregated"
                              ? ": it combines two or more salaries to match."
                              : "."}{" "}
                          Payroll can&apos;t go over that line again this season.
                        </p>
                      ) : (
                        <p className="text-footer text-muted-foreground">
                          No hard cap from this deal. Tax estimates use{" "}
                          {ratesName(seasons[0]!.afterOutlook.repeater)}; the bill is set at the
                          last regular-season game.
                        </p>
                      )}
                    </Panel>
                  )}
                  {seasons && (
                    <Panel title="Payroll by season">
                      <table className="dt">
                        <thead>
                          <tr>
                            <Th tip="Salary Cap Year. Seasons after 2026-27 use projected lines.">
                              Season
                            </Th>
                            <Th num tip="Team salary on the books without the deal.">
                              Now
                            </Th>
                            <Th num tip="Team salary with the deal. Red: higher; green: lower.">
                              After
                            </Th>
                            <Th num term="tax">
                              Tax after
                            </Th>
                            <Th tip="Where the payroll sits after the deal: cap room, over the cap, over the tax, or over an apron.">
                              Status
                            </Th>
                          </tr>
                        </thead>
                        <tbody>
                          {seasons.map((r) => (
                            <tr key={r.season}>
                              <td className="whitespace-nowrap">{r.season}</td>
                              <td className="num">{m1(r.before)}</td>
                              <td
                                className={`num ${r.change > 0 ? "text-low" : r.change < 0 ? "text-accent" : ""}`}
                              >
                                {m1(r.after)}
                              </td>
                              <td className="num">
                                {r.afterOutlook.tax ? m1(r.afterOutlook.tax) : "–"}
                              </td>
                              <td className="whitespace-nowrap">
                                <CapChip position={r.afterOutlook.position} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </Panel>
                  )}
                </>
              ),
            },
            {
              id: "rules",
              label: "Rules",
              content: verdicts.length ? (
                <Panel title="Rules check">
                  <ul className="divide-y">
                    {verdicts.map((v) => (
                      <li key={v.team} className="flex flex-col gap-0.5 px-3 py-2 text-link">
                        <span className="flex items-center justify-between gap-2">
                          <Link
                            href={`/team/${v.team}`}
                            className="font-semibold text-ink hover:underline"
                          >
                            {v.team}
                          </Link>
                          <span className={`chip ${STATUS[v.status].tone}`}>
                            {STATUS[v.status].label}
                          </span>
                        </span>
                        {v.reasons[0] && (
                          <span className="text-footer text-muted-foreground">{v.reasons[0]}</span>
                        )}
                        {v.rules.length > 0 && (
                          <span className="text-footer text-subtle">
                            {v.rules.slice(0, 3).join(" · ")}
                          </span>
                        )}
                      </li>
                    ))}
                    {stepien.map((s) => (
                      <li
                        key={`stepien-${s.team}`}
                        className="flex flex-col gap-0.5 px-3 py-2 text-link"
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-ink">
                            {s.team} · <Tip term="stepien">Stepien rule</Tip>
                          </span>
                          <span className={`chip ${STATUS[s.status].tone}`}>
                            {STATUS[s.status].label}
                          </span>
                        </span>
                        <span className="text-footer text-muted-foreground">{s.explanation}</span>
                      </li>
                    ))}
                  </ul>
                </Panel>
              ) : (
                <p className="panel px-3 py-4 text-link text-muted-foreground">
                  The salary match, aprons, roster limits and the Stepien rule, checked for both
                  teams once the deal has a piece in it.
                </p>
              ),
            },
          ]}
        />
      </aside>

      {/* Phone: the deal and its verdict stay in reach while you scroll the pieces */}
      {ready && chip && (
        <div className="fixed inset-x-3 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 flex items-center justify-between gap-2 rounded-md border bg-panel py-1.5 pr-1.5 pl-3 shadow-lg md:hidden">
          <a href="#deal" className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
            <span className="text-link font-semibold text-ink">
              {out.length + outPicks.length} out, {inc.length + inPicks.length} in
              <span className={`ml-2 tabular-nums ${net >= 0 ? "text-accent" : "text-low"}`}>
                {signed(net)} value
              </span>
            </span>
            <span className={`chip ${chip.tone}`}>{chip.label}</span>
          </a>
          <button
            type="button"
            onClick={() => {
              setView(view === "sim" ? "pieces" : "sim");
              document.getElementById("deal")?.scrollIntoView();
            }}
            className="min-h-10 shrink-0 rounded bg-ink px-3 text-link font-semibold text-background"
          >
            {view === "sim" ? "Edit the deal" : "See the impact"}
          </button>
        </div>
      )}
    </div>
  );
}

const plusWins = (w: number) => `${w >= 0 ? "+" : "−"}${Math.abs(w).toFixed(1)} wins`;
const tone = (x: number, flat: number) =>
  x < -flat ? "text-low" : x > flat ? "text-accent" : "text-ink";

/** A labeled row of buttons, one pressed. */
function Choice<T extends string | boolean>({
  label,
  value,
  onPick,
  options,
}: {
  label: string;
  value: T;
  onPick: (v: T) => void;
  options: readonly (readonly [T, string])[];
}) {
  return (
    <span className="flex items-center gap-1" role="group" aria-label={label}>
      <span className="text-muted-foreground">{label}</span>
      {options.map(([v, text]) => (
        <button
          key={text}
          type="button"
          aria-pressed={value === v}
          onClick={() => onPick(v)}
          className={`rounded px-2 py-0.5 ${value === v ? "bg-ink text-background" : "text-ink hover:bg-slot"}`}
        >
          {text}
        </button>
      ))}
    </span>
  );
}

function Tray({
  title,
  cards,
  picks,
  loading,
  swapOk,
  onRemove,
  onTerms,
}: {
  title: string;
  cards: PlayerCard[];
  picks: DealPick[];
  loading?: boolean;
  swapOk: (a: PickAsset) => boolean;
  onRemove: (k: string) => void;
  onTerms: (k: string, t: DealTerms) => void;
}) {
  const empty = !cards.length && !picks.length;
  const remove = (k: string, name: string) => (
    <button
      type="button"
      onClick={() => onRemove(k)}
      aria-label={`Take ${name} out of the deal`}
      className="rounded px-1.5 text-muted-foreground hover:bg-low-soft hover:text-low"
    >
      ×
    </button>
  );
  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex items-baseline justify-between px-3 pt-2 pb-1">
        <span className="label">{title}</span>
        {!empty && (
          <span className="text-footer tabular-nums text-muted-foreground">
            {cards.length > 0 && `${m1(sum(cards))} salary`}
            {cards.length > 0 && picks.length > 0 && " · "}
            {picks.length > 0 && `${m1(picks.reduce((a, d) => a + d.value, 0))} in picks`}
          </span>
        )}
      </div>
      {empty ? (
        <p className="px-3 pb-2 text-footer text-subtle">{loading ? "Loading…" : "Nothing yet"}</p>
      ) : (
        <table className="dt">
          <tbody>
            {cards.map((c) => (
              <tr key={c.key}>
                <td className="font-semibold text-ink">{c.name}</td>
                <td className="text-muted-foreground">
                  {[c.pos, c.thru && `thru ${c.thru.slice(2)}`].filter(Boolean).join(" · ")}
                </td>
                <td className="num">{m1(c.salary)}</td>
                <td className="w-6 text-right">{remove(c.key, c.name)}</td>
              </tr>
            ))}
            {picks.map((d) => {
              const editable = d.asset.open && d.asset.round === 1;
              const value =
                d.terms.kind === "protect"
                  ? `t${d.terms.top}`
                  : d.terms.kind === "swap"
                    ? "sw"
                    : "";
              return (
                <tr key={d.key}>
                  <td className="font-semibold text-ink">{d.label}</td>
                  <td className="text-muted-foreground">
                    {editable ? (
                      <select
                        value={value}
                        aria-label={`Terms on ${d.label}`}
                        onChange={(e) => {
                          const v = e.target.value;
                          onTerms(
                            d.key,
                            v === "sw"
                              ? { kind: "swap" }
                              : v
                                ? { kind: "protect", top: Number(v.slice(1)) }
                                : { kind: "plain" },
                          );
                        }}
                        className="rounded border bg-background px-1 py-0.5 text-footer text-ink"
                      >
                        <option value="">Unprotected</option>
                        {PROTECTIONS.map((n) => (
                          <option key={n} value={`t${n}`}>
                            Top-{n} protected
                          </option>
                        ))}
                        {swapOk(d.asset) && <option value="sw">Swap instead</option>}
                      </select>
                    ) : d.conveys < 0.995 ? (
                      `${d.terms.kind === "swap" ? "happens" : "conveys"} ${Math.round(d.conveys * 100)}%`
                    ) : (
                      "pick"
                    )}
                  </td>
                  <td className="num">{m1(d.value)}</td>
                  <td className="w-6 text-right">{remove(d.key, d.label)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** A pick's label without the year and round its row already shows: "Own", "LAC", "worse of own and SAS's". */
function pickName(label: string) {
  const rest = label
    .replace(/^\d{4} /, "")
    .replace(/\b(first|second)s?\b,?:? ?/, "")
    .trim();
  return !rest ? "Own" : rest.startsWith("(") ? `Own ${rest}` : rest;
}

type PlayerSort = "salary" | "gs" | "surplus" | "thru";
type PickSort = "year" | "slot" | "value";

/** A sortable header cell: click to sort, click again to flip. */
function SortTh({
  label,
  active,
  desc,
  onClick,
  num = true,
  tip,
  className = "",
}: {
  label: string;
  active: boolean;
  desc: boolean;
  onClick: () => void;
  num?: boolean;
  tip?: string;
  className?: string;
}) {
  return (
    <th
      className={`${num ? "num" : ""} ${className}`}
      aria-sort={active ? (desc ? "descending" : "ascending") : undefined}
    >
      <button
        type="button"
        onClick={onClick}
        title={tip}
        className={`uppercase hover:text-ink ${active ? "text-ink" : ""}`}
      >
        {label}
        {active ? (desc ? " ↓" : " ↑") : ""}
      </button>
    </th>
  );
}

/**
 * One team's pieces as a table: players or picks. Tap a row (or its box) to put it in the deal
 * or take it out; tap a player's name for the full card.
 */
function Pieces({
  title,
  cards,
  picked,
  loading,
  assets,
  className = "",
  onPick,
  onPickAsset,
  onInfo,
}: {
  title: string;
  cards: PlayerCard[];
  picked: string[];
  loading?: boolean;
  assets?: PickAsset[];
  className?: string;
  onPick: (k: string) => void;
  onPickAsset: (id: string) => void;
  onInfo: (c: PlayerCard) => void;
}) {
  const [tab, setTab] = useState<"players" | "picks">("players");
  const [ps, setPs] = useState<{ col: PlayerSort; desc: boolean }>({ col: "salary", desc: true });
  const [ks, setKs] = useState<{ col: PickSort; desc: boolean }>({ col: "year", desc: false });
  const pickIds = new Set(picked.map(pickId).filter(Boolean));
  const players = cards
    .filter((c) => c.salary > 0)
    .toSorted((a, b) => {
      const v = (c: PlayerCard) =>
        ps.col === "salary"
          ? c.salary
          : ps.col === "gs"
            ? (nowGs(c) ?? -99)
            : ps.col === "surplus"
              ? (dealWorth(c) ?? -1e12)
              : Number(c.thru?.slice(0, 4) ?? 0);
      return (v(a) - v(b)) * (ps.desc ? -1 : 1);
    });
  const picks = (assets ?? [])
    .filter((a) => a.p > 0)
    .toSorted((a, b) => {
      const v = (x: PickAsset) =>
        ks.col === "year" ? x.year * 10 + x.round : ks.col === "slot" ? x.expectedSlot : x.value;
      return (v(a) - v(b)) * (ks.desc ? -1 : 1) || a.year - b.year || a.round - b.round;
    });
  const flipP = (col: PlayerSort) =>
    setPs((s) => (s.col === col ? { col, desc: !s.desc } : { col, desc: col !== "thru" }));
  const flipK = (col: PickSort) =>
    setKs((s) => (s.col === col ? { col, desc: !s.desc } : { col, desc: col === "value" }));
  const box = "size-4 shrink-0 accent-[var(--court)]";

  return (
    <Panel
      className={className}
      title={title}
      action={
        <span className="inline-flex rounded border p-0.5" role="tablist" aria-label="Pieces">
          {(
            [
              ["players", `Players ${players.length}`],
              ["picks", `Picks ${assets ? picks.length : "…"}`],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`rounded px-2 py-0.5 text-footer font-semibold ${tab === k ? "bg-ink text-background" : "text-muted-foreground hover:text-ink"}`}
            >
              {l}
            </button>
          ))}
        </span>
      }
    >
      {tab === "players" && loading && (
        <p className="p-3 text-footer text-muted-foreground">Loading their books…</p>
      )}
      {tab === "picks" && !assets && (
        <p className="p-3 text-footer text-muted-foreground">Loading picks…</p>
      )}
      {tab === "picks" && assets && !picks.length && (
        <p className="p-3 text-footer text-muted-foreground">No picks to trade through 2033.</p>
      )}
      {tab === "players" && !loading && players.length > 0 && (
        <div className="overflow-x-auto">
          <table className="dt">
            <thead>
              <tr>
                <th>Player</th>
                <SortTh
                  label="Salary"
                  active={ps.col === "salary"}
                  desc={ps.desc}
                  onClick={() => flipP("salary")}
                  tip="2026-27 salary"
                />
                <SortTh
                  label="GS"
                  active={ps.col === "gs"}
                  desc={ps.desc}
                  onClick={() => flipP("gs")}
                  tip="Projected Game Score per game"
                />
                <SortTh
                  label="Value"
                  active={ps.col === "surplus"}
                  desc={ps.desc}
                  onClick={() => flipP("surplus")}
                  tip="Contract value: worth minus pay over the rest of the deal. * marks a rookie: what his draft slot usually returns, updated by his games."
                />
                <SortTh
                  label="Thru"
                  active={ps.col === "thru"}
                  desc={ps.desc}
                  onClick={() => flipP("thru")}
                  tip="Last season under contract"
                  className="sm:max-2xl:hidden"
                />
              </tr>
            </thead>
            <tbody>
              {players.map((c) => {
                const on = picked.includes(c.key);
                const worth = dealWorth(c);
                const rookie = c.gs === undefined && c.rookie !== undefined;
                return (
                  <tr
                    key={c.key}
                    onClick={() => onPick(c.key)}
                    aria-selected={on}
                    className={`cursor-pointer ${on ? "bg-court/10 hover:bg-court/15" : ""}`}
                  >
                    <td className="max-w-[12rem]">
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => onPick(c.key)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`${on ? "Take" : "Put"} ${c.name} ${on ? "out of" : "in"} the deal`}
                          className={box}
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onInfo(c);
                          }}
                          className="truncate font-semibold text-ink hover:underline"
                        >
                          {c.name}
                        </button>
                        <span className="whitespace-nowrap text-muted-foreground lg:max-2xl:hidden">
                          {c.pos}
                        </span>
                      </span>
                    </td>
                    <td className="num">{m1(c.salary)}</td>
                    <td className="num">
                      {nowGs(c) === undefined ? "–" : `${one(nowGs(c))}${rookie ? "*" : ""}`}
                    </td>
                    <td
                      className={`num ${worth === undefined ? "text-subtle" : worth < 0 ? "text-low" : "text-accent"}`}
                    >
                      {worth !== undefined ? `${signed(worth)}${rookie ? "*" : ""}` : "–"}
                    </td>
                    <td className="num text-muted-foreground sm:max-2xl:hidden">{c.thru ?? "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {players.some((c) => !c.gs && c.rookie) && (
            <p className="px-3 py-1.5 text-footer text-muted-foreground">
              * Rookie: GS and value start at what his draft slot usually returns and update with
              his games.
            </p>
          )}
        </div>
      )}
      {tab === "picks" && picks.length > 0 && (
        <div className="overflow-x-auto">
          <table className="dt">
            <thead>
              <tr>
                <SortTh
                  label="Pick"
                  num={false}
                  active={ks.col === "year"}
                  desc={ks.desc}
                  onClick={() => flipK("year")}
                />
                <th>Terms</th>
                <SortTh
                  label="Likely"
                  active={ks.col === "slot"}
                  desc={ks.desc}
                  onClick={() => flipK("slot")}
                  tip="Average slot across 2,000 simulated drafts"
                />
                <th className="num" title="Chance this team makes the pick">
                  Odds
                </th>
                <SortTh
                  label="Value"
                  active={ks.col === "value"}
                  desc={ks.desc}
                  onClick={() => flipK("value")}
                  tip="Worth minus pay over his first four seasons, weighted by the chance they get the pick"
                />
              </tr>
            </thead>
            <tbody>
              {picks.map((a) => {
                const on = pickIds.has(a.id);
                const blocked = !!a.blocked;
                return (
                  <tr
                    key={a.id}
                    onClick={() => !blocked && onPickAsset(a.id)}
                    aria-selected={on}
                    aria-disabled={blocked || undefined}
                    title={a.blocked ?? `Source: ${a.source}`}
                    className={`${blocked ? "text-muted-foreground" : "cursor-pointer"} ${on ? "bg-court/10 hover:bg-court/15" : ""}`}
                  >
                    <td>
                      <span className="flex items-center gap-2 whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={on}
                          disabled={blocked}
                          onChange={() => onPickAsset(a.id)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`${on ? "Take" : "Put"} ${a.label} ${on ? "out of" : "in"} the deal`}
                          className={box}
                        />
                        <span className="font-semibold text-ink">{a.year}</span>
                        <span
                          className={`chip ${a.round === 1 ? "border-series-1/40 bg-series-1/10 text-ink" : "border-border bg-slot text-muted-foreground"}`}
                        >
                          {a.round === 1 ? "1st" : "2nd"}
                        </span>
                      </span>
                    </td>
                    <td className="max-w-[14rem] truncate">
                      {blocked ? "Frozen: can't be traded" : pickName(a.label)}
                      {a.rough && <span className="ml-1 text-subtle">(rough)</span>}
                    </td>
                    <td className="num">
                      ~{Math.round(a.expectedSlot - (a.round === 1 ? 0 : 30))}
                    </td>
                    <td className="num">{a.p >= 0.995 ? "100%" : `${Math.round(a.p * 100)}%`}</td>
                    <td className="num font-semibold text-ink">{m1(a.value)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
