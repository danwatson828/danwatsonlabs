"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  checkTrade,
  findTrades,
  type ProjectedLeagueYear,
  type Roster,
  type TeamStatus,
  type TeamVerdict,
  type TradeTeam,
} from "@dwl/cba-rules";
import { compareScenario, type ScenarioPlayer } from "@dwl/cba-rules/scenario";
import {
  rotationShift,
  simulateRest,
  type Fixture,
  type SeasonModel,
  type SeasonTeam,
} from "@dwl/player-model/season";
import { CapBar } from "@/components/cap-bar";
import { Th, Tip } from "@/components/tip";
import { TradeImpact } from "@/components/trade-impact";
import { usePlayerDrawer } from "@/components/player-drawer";
import { CapChip, m1, one, Panel, signed } from "@/components/ui";
import type { PlayerCard } from "@/lib/league";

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
  model: SeasonModel;
  perGs: number;
  playerSd: number;
  seed: number;
  /** First day after the trade deadline: a deal made at the deadline helps from here. */
  afterDeadline: string;
}
/** Enough runs that two forecasts on the same draws differ by the deal, quick in a browser. */
const RUNS = 2000;

const today = () => new Date().toISOString().slice(0, 10);
const sum = (cs: PlayerCard[]) => cs.reduce((a, c) => a + c.salary, 0);
const live = (cs: PlayerCard[]) => cs.filter((c) => !c.dead);
const scen = (cs: PlayerCard[]): ScenarioPlayer[] =>
  cs.map((c) => ({ name: c.key, seasons: c.years }));

let booksCache: Promise<Record<string, PlayerCard[]>> | undefined;
const loadBooks = () => (booksCache ??= fetch("/books").then((r) => r.json()));

export function TradeBuilder({
  me,
  books,
  teams,
  years,
  season,
}: {
  me: string;
  books: PlayerCard[];
  teams: TeamLite[];
  years: ProjectedLeagueYear[];
  season: SeasonInputs;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const { open } = usePlayerDrawer();
  const [league, setLeague] = useState<Record<string, PlayerCard[]> | null>(null);
  const partner = teams.some((t) => t.code === params.get("with") && t.code !== me)
    ? params.get("with")!
    : teams.find((t) => t.code !== me)!.code;
  const sendQ = params.getAll("send").join("|");
  const getQ = params.getAll("get").join("|");
  const send = useMemo(() => (sendQ ? sendQ.split("|") : []), [sendQ]);
  const get = useMemo(() => (getQ ? getQ.split("|") : []), [getQ]);

  useEffect(() => {
    loadBooks().then(setLeague);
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

  const mine = useMemo(() => live(books), [books]);
  const theirsAll = useMemo(() => league?.[partner] ?? [], [league, partner]);
  const theirs = useMemo(() => live(theirsAll), [theirsAll]);
  const out = useMemo(() => mine.filter((c) => send.includes(c.key)), [mine, send]);
  const inc = useMemo(() => theirs.filter((c) => get.includes(c.key)), [theirs, get]);
  const meT = teams.find((t) => t.code === me)!;
  const themT = teams.find((t) => t.code === partner)!;
  // Nothing is judged until the partner's books are in, so the rail never shows half a deal.
  const ready = league !== null && out.length + inc.length > 0;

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
            },
          )
        : null,
    [ready, books, out, inc, years],
  );

  // Does it make you better: each top 8 before and after, the strength change that implies,
  // and the rest of the season with and without it on the same draws (common random numbers).
  const base = useMemo(
    () =>
      simulateRest(season.teams, season.fixtures, season.model, { runs: RUNS, seed: season.seed }),
    [season],
  );
  const impact = useMemo(() => {
    if (!ready) return null;
    const rp = (cs: PlayerCard[]) =>
      cs.filter((c) => c.gs !== undefined).map((c) => ({ key: c.key, gs: c.gs! }));
    const outKeys = new Set(out.map((c) => c.key));
    const incKeys = new Set(inc.map((c) => c.key));
    const opts = { perGs: season.perGs, playerSd: season.playerSd };
    const shifts = {
      [me]: rotationShift(rp(mine), rp([...mine.filter((c) => !outKeys.has(c.key)), ...inc]), opts),
      [partner]: rotationShift(
        rp(theirs),
        rp([...theirs.filter((c) => !incKeys.has(c.key)), ...out]),
        opts,
      ),
    };
    const after = simulateRest(season.teams, season.fixtures, season.model, {
      runs: RUNS,
      seed: season.seed,
      shift: shifts,
    });
    const late = simulateRest(season.teams, season.fixtures, season.model, {
      runs: RUNS,
      seed: season.seed,
      shift: shifts,
      shiftFrom: season.afterDeadline,
    });
    return [me, partner].map((code) => ({
      code,
      shift: shifts[code]!,
      before: base.teams.find((t) => t.code === code)!,
      after: after.teams.find((t) => t.code === code)!,
      atDeadline: late.teams.find((t) => t.code === code)!,
    }));
  }, [ready, out, inc, mine, theirs, season, base, me, partner]);

  // Ideas: packages from every team that make your outgoing pieces work, or packages of
  // yours that make the pieces you want work.
  const ideas = useMemo(() => {
    if (!league || (!out.length && !inc.length) || (out.length && inc.length)) return [];
    const roster = (code: string, cs: PlayerCard[]): Roster => {
      const t = teams.find((x) => x.code === code)!;
      return {
        team: code,
        teamSalary: t.payroll,
        rosterSize: live(cs).length,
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
      return res.options
        .filter((o) => o.works)
        .map((o) => ({ team: o.partner, keys: o.incoming.map((p) => p.name), mine: false }));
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
    return res.options
      .filter((o) => o.works)
      .map((o) => ({ team: me, keys: o.incoming.map((p) => p.name), mine: true }));
  }, [league, out, inc, teams, me, books, partner, theirsAll, years]);

  const byKey = useMemo(() => {
    const m = new Map<string, PlayerCard>();
    for (const c of books) m.set(c.key, c);
    if (league) for (const cs of Object.values(league)) for (const c of cs) m.set(c.key, c);
    return m;
  }, [books, league]);

  const ranked = useMemo(
    () =>
      ideas
        .map((i) => ({ ...i, cards: i.keys.map((k) => byKey.get(k)!).filter(Boolean) }))
        .map((i) => ({
          ...i,
          value: i.cards.reduce((a, c) => a + (c.worth?.[0] ?? 0) - c.salary, 0),
        }))
        .sort((a, b) => (a.mine ? a.value - b.value : b.value - a.value))
        .slice(0, 12),
    [ideas, byKey],
  );

  const worthIn = inc.reduce((a, c) => a + (c.worth?.[0] ?? 0), 0);
  const worthOut = out.reduce((a, c) => a + (c.worth?.[0] ?? 0), 0);
  const gsIn = inc.reduce((a, c) => a + (c.gs ?? 0), 0);
  const gsOut = out.reduce((a, c) => a + (c.gs ?? 0), 0);
  const after = meT.payroll - sum(out) + sum(inc);
  const myVerdict = verdicts.find((v) => v.team === me);
  const realCost = seasons
    ? sum(inc) - sum(out) + seasons[0]!.afterOutlook.tax - seasons[0]!.beforeOutlook.tax
    : 0;
  const worst = verdicts.toSorted(
    (a, b) => Object.keys(STATUS).indexOf(b.status) - Object.keys(STATUS).indexOf(a.status),
  );
  const overall = !ready
    ? undefined
    : (worst.find((v) => v.status === "not_legal") ??
      worst.find((v) => v.status !== "legal") ??
      worst[0]);

  return (
    <div className="grid gap-3 p-3 md:p-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="flex min-w-0 flex-col gap-3">
        {/* Deal tray */}
        <section className="panel" aria-label="The deal">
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
              {overall ? (
                <span className={`chip ${STATUS[overall.status].tone}`}>
                  {overall.status === "legal"
                    ? "Works for both teams"
                    : `${overall.team}: ${STATUS[overall.status].label}`}
                </span>
              ) : (
                <span className="text-footer text-muted-foreground">
                  Click players below to build a deal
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
              onRemove={(k) => setDeal({ send: send.filter((x) => x !== k) })}
            />
            <Tray
              title={`${me} gets`}
              cards={inc}
              onRemove={(k) => setDeal({ get: get.filter((x) => x !== k) })}
            />
          </div>
          {overall && overall.status !== "legal" && (
            <ul className="border-t px-3 py-2 text-footer">
              {verdicts
                .filter((v) => v.status !== "legal")
                .flatMap((v) => v.reasons.slice(0, 2).map((r) => `${v.team}: ${r}`))
                .map((r) => (
                  <li key={r}>{r}</li>
                ))}
            </ul>
          )}
        </section>

        {impact && <TradeImpact sides={impact} runs={RUNS} perGs={season.perGs} />}

        {/* Ideas */}
        {ranked.length > 0 && (
          <Panel
            title={out.length ? "Packages that make it work" : `What ${partner} would take`}
            action={
              <span className="text-footer text-muted-foreground">
                {out.length ? "Best value back first" : "Least value given first"} · click to load
              </span>
            }
            bodyClass="flex gap-px overflow-x-auto bg-border"
          >
            {ranked.map((i) => (
              <button
                key={i.team + i.keys.join()}
                type="button"
                onClick={() =>
                  i.mine ? setDeal({ send: i.keys }) : setDeal({ with: i.team, get: i.keys })
                }
                className="flex w-52 shrink-0 flex-col gap-1 bg-panel p-3 text-left hover:bg-slot"
              >
                <span className="label">{i.mine ? "You send" : `From ${i.team}`}</span>
                {i.cards.map((c) => (
                  <span key={c.key} className="flex justify-between gap-2 text-link">
                    <span className="truncate font-semibold text-ink">{c.name}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {m1(c.salary)}
                    </span>
                  </span>
                ))}
                <span
                  className={`text-footer tabular-nums ${i.value < 0 ? "text-low" : "text-accent"}`}
                >
                  {signed(i.value)} worth vs pay
                </span>
              </button>
            ))}
          </Panel>
        )}
        {ready && out.length > 0 && inc.length === 0 && league && !ranked.length && (
          <p className="text-footer text-muted-foreground">
            No team has a package of one or two players that works for this.
          </p>
        )}
        {/* Pieces */}
        <div className="grid gap-3 lg:grid-cols-2">
          <Pieces
            title={`${me} · your pieces`}
            cards={mine}
            picked={send}
            onPick={(k) => setDeal({ send: toggle(send, k) })}
            onInfo={(c) =>
              open(c, {
                label: send.includes(c.key) ? "Take out of the deal" : "Add to the deal",
                run: () => setDeal({ send: toggle(send, c.key) }),
              })
            }
          />
          <Pieces
            title={`${partner} · their pieces`}
            cards={theirs}
            picked={get}
            loading={!league}
            onPick={(k) => setDeal({ get: toggle(get, k) })}
            onInfo={(c) =>
              open(c, {
                label: get.includes(c.key) ? "Take out of the deal" : "Ask for this player",
                run: () => setDeal({ get: toggle(get, c.key) }),
              })
            }
          />
        </div>
      </div>

      {/* Rail: updates with every click */}
      <aside className="flex flex-col gap-3 xl:sticky xl:top-12 xl:self-start">
        <Panel
          title={`${me} payroll`}
          action={
            ready ? (
              <span className="text-footer tabular-nums">{signed(after - meT.payroll)}</span>
            ) : undefined
          }
          bodyClass="flex flex-col gap-2 p-3"
        >
          <CapBar payroll={meT.payroll} after={ready ? after : undefined} lines={years[0]!} />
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

        {ready && (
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
              <dt className="text-muted-foreground">Projected GS</dt>
              <dd className="text-right tabular-nums">{one(gsOut)}</dd>
              <dd
                className={`text-right tabular-nums ${gsIn >= gsOut ? "text-accent" : "text-low"}`}
              >
                {one(gsIn)}
              </dd>
            </dl>
          </Panel>
        )}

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
                <Tip term="hardCap">Hard-capped</Tip> at the {myVerdict.hardCapAfter} apron for the
                rest of the season
                {myVerdict.matching.method === "expanded"
                  ? ": it takes back more salary than a straight match allows (expanded exception)."
                  : myVerdict.matching.method === "aggregated"
                    ? ": it combines two or more salaries to match."
                    : "."}{" "}
                Payroll can&apos;t go over that line again this season.
              </p>
            ) : (
              <p className="text-footer text-muted-foreground">
                No hard cap from this deal. Tax estimates use standard rates; the bill is set at the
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
                  <Th tip="Salary Cap Year. Seasons after 2026-27 use projected lines.">Season</Th>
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
                    <td className="num">{r.afterOutlook.tax ? m1(r.afterOutlook.tax) : "–"}</td>
                    <td className="whitespace-nowrap">
                      <CapChip position={r.afterOutlook.position} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        )}

        {verdicts.length > 0 && (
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
            </ul>
          </Panel>
        )}
      </aside>
    </div>
  );
}

function Tray({
  title,
  cards,
  onRemove,
}: {
  title: string;
  cards: PlayerCard[];
  onRemove: (k: string) => void;
}) {
  return (
    <div className="flex min-h-16 flex-col gap-1.5 px-3 py-2">
      <div className="flex items-baseline justify-between">
        <span className="label">{title}</span>
        {cards.length > 0 && (
          <span className="text-footer font-semibold tabular-nums text-ink">{m1(sum(cards))}</span>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {cards.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => onRemove(c.key)}
            className="chip gap-1 border-ink/20 bg-background py-0.5 text-link text-ink hover:border-low hover:text-low"
            title="Remove"
          >
            {c.name} <span className="tabular-nums text-muted-foreground">{m1(c.salary)}</span> ×
          </button>
        ))}
        {!cards.length && <span className="text-footer text-subtle">Nobody yet</span>}
      </div>
    </div>
  );
}

function Pieces({
  title,
  cards,
  picked,
  loading,
  onPick,
  onInfo,
}: {
  title: string;
  cards: PlayerCard[];
  picked: string[];
  loading?: boolean;
  onPick: (k: string) => void;
  onInfo: (c: PlayerCard) => void;
}) {
  const sorted = cards.filter((c) => c.salary > 0).toSorted((a, b) => b.salary - a.salary);
  return (
    <Panel
      title={title}
      bodyClass="grid grid-cols-2 gap-1.5 p-2 sm:grid-cols-3 lg:grid-cols-2 2xl:grid-cols-3"
    >
      {loading && (
        <p className="col-span-full p-2 text-footer text-muted-foreground">Loading their books…</p>
      )}
      {sorted.map((c) => {
        const on = picked.includes(c.key);
        return (
          <div
            key={c.key}
            className={`group relative flex flex-col rounded border px-2 py-1.5 text-left transition-colors ${on ? "border-court bg-court/10" : "bg-background hover:border-ink/30"}`}
          >
            <button
              type="button"
              onClick={() => onPick(c.key)}
              aria-pressed={on}
              className="flex flex-col text-left"
            >
              <span className="truncate pr-4 text-link font-semibold text-ink">{c.name}</span>
              <span className="text-footer tabular-nums text-muted-foreground">
                {m1(c.salary)} · {c.gs !== undefined ? `GS ${one(c.gs)}` : c.pos || "–"}
              </span>
              <span
                className={`text-footer tabular-nums ${c.surplus === undefined ? "text-subtle" : c.surplus < 0 ? "text-low" : "text-accent"}`}
              >
                {c.surplus !== undefined ? signed(c.surplus) : "no projection"}
                {c.thru && <span className="text-subtle"> · thru {c.thru.slice(2)}</span>}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onInfo(c)}
              aria-label={`About ${c.name}`}
              className="absolute top-1 right-1 rounded px-1 text-footer text-subtle hover:bg-slot hover:text-ink"
            >
              ⓘ
            </button>
          </div>
        );
      })}
    </Panel>
  );
}
