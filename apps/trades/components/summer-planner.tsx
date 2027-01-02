"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { capPosition, readable, type BirdStatus } from "@dwl/cba-rules";
import { CapBar } from "@/components/cap-bar";
import { Th, Tip } from "@/components/tip";
import { SummerTrades } from "@/components/summer-trades";
import { CapChip, m1, Panel, Stat } from "@/components/ui";
import { ratesName } from "@/lib/tax-history";
import {
  afterOf,
  askOf,
  fromQuery,
  HOW,
  isFreeAgent,
  isOut,
  limitOf,
  planOf,
  PRESETS,
  preset,
  rosterOf,
  rulingsOf,
  taxOf,
  toQuery,
  winsAfterAgainstBack,
  winsAgainstBack,
  type Choice,
  type Choices,
  type Preset,
  type SummerData,
  type SummerPlayer,
  type SummerTeams,
} from "@/lib/summer-plan";

/**
 * Plan a team's summer: options, trades, its own free agents, and other teams', with cap
 * room, exceptions, payroll and wins updating on every choice. The rules are summerPlan in
 * cba-rules; this only collects the choices and shows the answer.
 */

const field = "rounded border bg-background px-2 py-1 text-link text-ink";
const RIGHTS: [BirdStatus, string][] = [
  ["full", "3+ seasons (Bird)"],
  ["early", "2 seasons (Early Bird)"],
  ["none", "1 season (Non-Bird)"],
];

/** A salary in $M. Keeps what's typed while it's being typed. */
function Pay({
  value,
  label,
  onChange,
}: {
  value: number;
  label: string;
  onChange: (n: number) => void;
}) {
  const [text, setText] = useState<string>();
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      $
      <input
        type="number"
        inputMode="decimal"
        min={0}
        step={0.5}
        aria-label={`${label}, millions of dollars`}
        value={text ?? (value / 1e6).toFixed(1)}
        onChange={(e) => {
          setText(e.target.value);
          onChange(Math.max(0, Number(e.target.value) || 0) * 1e6);
        }}
        onBlur={() => setText(undefined)}
        className={`${field} w-18 text-right tabular-nums`}
      />
      M
    </span>
  );
}

function Pick<T extends string>({
  value,
  options,
  label,
  onChange,
}: {
  value: T;
  options: readonly (readonly [T, string])[];
  label: string;
  onChange: (v: T) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className={field}
    >
      {options.map(([v, text]) => (
        <option key={v} value={v}>
          {text}
        </option>
      ))}
    </select>
  );
}

const wins = (x: number) =>
  Math.abs(x) < 0.05 ? "0.0" : `${x > 0 ? "+" : "−"}${Math.abs(x).toFixed(1)}`;
const ROSTER_MAX = 15;

let teamsCache: Promise<SummerTeams> | undefined;
const loadTeams = () =>
  (teamsCache ??= fetch("/summer-teams").then((r) => {
    if (!r.ok) throw new Error(`summer-teams ${r.status}`);
    return r.json();
  }));

export function SummerPlanner({ data: d, asOf }: { data: SummerData; asOf: string }) {
  // The plan lives in the link, so it survives a reload and can be sent to someone.
  const params = useSearchParams();
  const { from, edited, choices } = useMemo(() => fromQuery(params, d), [params, d]);
  const picked = edited ? null : from;
  const [copied, setCopied] = useState(false);
  const [teams, setTeams] = useState<SummerTeams>();
  const [failedLoad, setFailedLoad] = useState(false);
  useEffect(() => {
    loadTeams()
      .then(setTeams)
      .catch(() => {
        teamsCache = undefined;
        setFailedLoad(true);
      });
  }, []);
  const r = useMemo(() => planOf(d, choices, teams), [d, choices, teams]);
  const win = winsAgainstBack(d, choices, r, teams);
  const after = useMemo(() => afterOf(d, choices, r, teams), [d, choices, r, teams]);
  const winAfter = useMemo(() => winsAfterAgainstBack(d, after.signed), [d, after]);
  const roster = useMemo(() => rosterOf(d, choices, r, teams), [d, choices, r, teams]);
  const [bill, billAfter] = taxOf(d, r.payroll, after.payroll);
  const position = capPosition({ teamSalary: r.payroll }, d.league);
  const tax = bill!.tax;
  const byKey = useMemo(() => new Map([...d.players, ...d.market].map((p) => [p.key, p])), [d]);
  const nameOf = (key: string) => byKey.get(key)?.name ?? key;
  const moveOf = (key: string) => r.moves.find((m) => m.name === key);

  const save = (start: Preset, next: Choices) => {
    const q = toQuery(start, next, d).toString();
    window.history.replaceState(null, "", q ? `?${q}` : window.location.pathname);
    setCopied(false);
  };
  const change = (next: Choices) => save(from, next);
  const copy = () =>
    navigator.clipboard.writeText(window.location.href).then(
      () => setCopied(true),
      () => window.prompt("Copy this link", window.location.href),
    );
  const setOwn = (key: string, c: Choice) =>
    change({ ...choices, own: { ...choices.own, [key]: { ...choices.own[key], ...c } } });

  const optional = d.players.filter((p) => p.next && p.next.status !== "guaranteed");
  const free = d.players
    .filter((p) => isFreeAgent(p, choices))
    .sort((a, b) => (b.worth ?? 0) - (a.worth ?? 0));
  const taken = new Set(choices.signings.map((s) => s.key));
  const failed = r.moves.filter((m) => !m.how);

  return (
    <div className="flex flex-col gap-3 p-3 md:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-3xl text-link">
          Decide who stays, who to trade and who to sign. Cap room, tax and wins for {d.season} and{" "}
          {d.after.season} update as you go.
        </p>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Start from">
          {(Object.keys(PRESETS) as Preset[]).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={picked === k}
              onClick={() => save(k, preset(k, d))}
              className="rounded border bg-panel px-2.5 py-1.5 text-link font-semibold text-muted-foreground aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-background"
            >
              {PRESETS[k]}
            </button>
          ))}
          <button
            type="button"
            onClick={copy}
            className="rounded border bg-panel px-2.5 py-1.5 text-link font-semibold text-ink"
          >
            <span aria-live="polite">{copied ? "Link copied" : "Copy link"}</span>
          </button>
        </div>
      </div>

      <section
        aria-label="The plan so far"
        aria-live="polite"
        className="panel sticky top-0 z-20 flex justify-between gap-x-3 p-3 sm:grid sm:grid-cols-4 md:top-12"
      >
        <Stat
          label={
            <Tip tip="The cap minus salaries, cap holds, draft picks and empty roster spots, after trades and before anyone new signs.">
              {r.room >= 0 ? "Cap room" : "Over cap"}
            </Tip>
          }
          value={m1(Math.abs(r.room))}
          sub={<span className="max-sm:hidden">after trades, before signings</span>}
        />
        <Stat
          label={
            <Tip tip="Salaries after every move in this plan. Cap holds aren't salary, so they're left out.">
              Payroll
            </Tip>
          }
          value={m1(r.payroll)}
          sub={<span className="max-sm:hidden">after every move</span>}
        />
        <Stat
          label={
            <Tip tip="Players signed, drafted or under contract. The most is 15.">Players</Tip>
          }
          value={`${r.players}`}
          sub={<span className="max-sm:hidden">of 15</span>}
          tone={r.players > ROSTER_MAX ? "low" : undefined}
        />
        <Stat
          label={
            <Tip tip="Next season's top eight players against the same team with everyone back.">
              Wins
            </Tip>
          }
          value={wins(win)}
          sub={<span className="max-sm:hidden">against keeping everyone</span>}
          tone={win <= -0.05 ? "low" : win >= 0.05 ? "good" : undefined}
        />
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="flex min-w-0 flex-col gap-3">
          {failed.length > 0 && (
            <p role="status" className="rounded-md border border-low/40 bg-low-soft p-3 text-ink">
              {failed
                .map(
                  (m) =>
                    `${nameOf(m.name)} can't be signed at ${m1(m.salary)}: ${m.most > 0 ? `the most left to offer is ${m1(m.most)}` : "there's no room or exception left"}.`,
                )
                .join(" ")}
            </p>
          )}

          <Panel title="Their own free agents" bodyClass="overflow-x-auto">
            {free.length ? (
              <table className="dt">
                <thead>
                  <tr>
                    <Th>Player</Th>
                    <Th num tip="What his projected play next season usually gets paid.">
                      Worth
                    </Th>
                    <Th num tip="What he counts against the cap until he signs or is let go.">
                      Cap hold
                    </Th>
                    <Th>Plan</Th>
                    <Th tip="Seasons in a row with this team. It sets how much they can pay him without cap room. Our count can be short if he was traded here, so change it if you know better.">
                      Time with team
                    </Th>
                  </tr>
                </thead>
                <tbody>
                  {free.map((p) => (
                    <OwnRow
                      key={p.key}
                      p={p}
                      d={d}
                      choice={choices.own[p.key] ?? {}}
                      hold={r.holds.find((h) => h.name === p.key)?.amount}
                      onChange={(c) => setOwn(p.key, c)}
                    />
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="p-3 text-link">Nobody&apos;s contract is up.</p>
            )}
          </Panel>

          {optional.length > 0 && (
            <Panel title="Options and non-guaranteed deals" bodyClass="overflow-x-auto">
              <table className="dt">
                <thead>
                  <tr>
                    <Th>Player</Th>
                    <Th num>{d.season}</Th>
                    <Th num tip="What his projected play next season usually gets paid.">
                      Worth
                    </Th>
                    <Th>Decision</Th>
                  </tr>
                </thead>
                <tbody>
                  {optional.map((p) => (
                    <tr key={p.key}>
                      <td className="font-semibold text-ink">{p.name}</td>
                      <td className="num">{m1(p.next!.salary)}</td>
                      <td className="num">{p.worth === undefined ? "–" : m1(p.worth)}</td>
                      <td>
                        <Pick
                          label={`Decision on ${p.name}`}
                          value={isOut(p, choices) ? "out" : "in"}
                          options={
                            p.next!.status === "player"
                              ? [
                                  ["in", "He opts in"],
                                  ["out", "He opts out"],
                                ]
                              : p.next!.status === "team"
                                ? [
                                    ["in", "Pick up option"],
                                    ["out", "Turn it down"],
                                  ]
                                : [
                                    ["in", "Keep him"],
                                    ["out", "Waive him"],
                                  ]
                          }
                          onChange={(v) => setOwn(p.key, { out: v === "out" })}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          )}

          <SummerTrades
            d={d}
            choices={choices}
            teams={teams}
            failed={failedLoad}
            rulings={teams ? rulingsOf(d, choices, r, teams) : []}
            onChange={(trades) => change({ ...choices, trades })}
          />

          <Panel title="Sign other teams' free agents" bodyClass="flex flex-col gap-2 p-3">
            <select
              aria-label="Add a free agent"
              value=""
              onChange={(e) => {
                const p = byKey.get(e.target.value);
                if (p)
                  change({
                    ...choices,
                    signings: [...choices.signings, { key: p.key, salary: askOf(p, d) }],
                  });
              }}
              className={`${field} w-full max-w-md py-2`}
            >
              <option value="">Add a player…</option>
              {d.market
                .filter((p) => !taken.has(p.key))
                .map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.name}, {p.team} · {m1(p.worth!)}
                    {p.type === "RFA" ? " · restricted" : ""}
                  </option>
                ))}
            </select>
            {choices.signings.length > 0 && (
              <ul className="divide-y">
                {choices.signings.map((s) => {
                  const p = byKey.get(s.key)!;
                  const m = moveOf(s.key);
                  return (
                    <li key={s.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                      <span className="min-w-0 flex-1 font-semibold text-ink">
                        {p.name}{" "}
                        <span className="font-normal text-muted-foreground">
                          {p.team}
                          {p.type === "RFA" && ", they can match"}
                        </span>
                      </span>
                      <Pay
                        label={`First-year pay for ${p.name}`}
                        value={s.salary}
                        onChange={(salary) =>
                          change({
                            ...choices,
                            signings: choices.signings.map((x) =>
                              x.key === s.key ? { ...x, salary } : x,
                            ),
                          })
                        }
                      />
                      <How how={m?.how ? HOW[m.how] : undefined} />
                      <button
                        type="button"
                        onClick={() =>
                          change({
                            ...choices,
                            signings: choices.signings.filter((x) => x.key !== s.key),
                          })
                        }
                        className="text-link text-muted-foreground underline hover:text-ink"
                        aria-label={`Remove ${p.name}`}
                      >
                        Remove
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <details className="panel">
            <summary className="cursor-pointer px-3 py-2 text-link font-semibold text-ink">
              {roster.length} under contract for {d.season}:{" "}
              {m1(roster.reduce((a, p) => a + p.next!.salary, 0))}
            </summary>
            <ul className="grid gap-x-6 border-t px-3 py-2 text-link sm:grid-cols-2">
              {roster.map((p) => (
                <li key={p.key} className="flex justify-between gap-3 py-0.5">
                  <span className="text-ink">{p.name}</span>
                  <span className="tabular-nums">{m1(p.next!.salary)}</span>
                </li>
              ))}
            </ul>
          </details>
        </div>

        <aside className="flex min-w-0 flex-col gap-3 xl:sticky xl:top-36 xl:self-start">
          <Panel title="Left to spend" bodyClass="p-3">
            {r.left.length ? (
              <ul className="flex flex-col gap-1 text-link">
                {r.left.map((o) => (
                  <li key={o.how} className="flex justify-between gap-3">
                    <span className="text-ink first-letter:uppercase">{HOW[o.how]}</span>
                    <span className="font-semibold tabular-nums text-ink">{m1(o.most)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-link">Only minimum contracts.</p>
            )}
            {r.room > 0 && r.left.some((o) => o.how === "non_taxpayer_mle") && (
              <p className="mt-2 text-footer text-ink">
                Their {m1(r.room)} in room is less than these two add up to, so the rules have them
                use these instead.
              </p>
            )}
            <p className="mt-2 text-footer text-muted-foreground">
              The most each can pay one more player in his first season. Minimum contracts are
              always open.
              {r.hardCap &&
                ` This plan hard-caps them at the ${r.hardCap} apron, ${m1(r.hardCap === "first" ? d.league.firstApron : d.league.secondApron)}.`}
            </p>
          </Panel>

          {r.moves.some((m) => m.how) && (
            <Panel title="Signing order" bodyClass="p-3">
              <ol className="flex list-decimal flex-col gap-1 pl-5 text-link">
                {r.moves
                  .filter((m) => m.how)
                  .map((m) => (
                    <li key={m.name}>
                      <span className="font-semibold text-ink">{nameOf(m.name)}</span>,{" "}
                      {m1(m.salary)} with {m.how === "minimum" ? "a minimum deal" : HOW[m.how!]}
                    </li>
                  ))}
              </ol>
              <p className="mt-2 text-footer text-muted-foreground">
                Trades come before all of these, and outside players come next. Their own can wait,
                because Bird rights let a team go over the cap to keep them.
              </p>
            </Panel>
          )}

          <Panel
            title="Payroll against the lines"
            action={<CapChip position={position} />}
            bodyClass="flex flex-col gap-2 p-3"
          >
            <CapBar payroll={r.payroll} lines={d.league} />
            <p className="text-link">
              {tax > 0 ? (
                <>
                  Tax bill: <strong className="text-ink">{m1(tax)}</strong> on top of payroll, at{" "}
                  {ratesName(bill!.repeater)}.
                </>
              ) : (
                `${m1(d.league.taxLevel - r.payroll)} under the tax.`
              )}
            </p>
          </Panel>

          <Panel title={`Then ${d.after.season}`} bodyClass="p-3">
            <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 text-link">
              <dt>
                <Tip tip="The top eight players this plan has signed for that season, against the same team with everyone kept. Open spots count as players on the minimum.">
                  Wins from players already signed
                </Tip>
              </dt>
              <dd
                className={`text-right font-semibold tabular-nums ${winAfter <= -0.05 ? "text-low" : "text-ink"}`}
              >
                {wins(winAfter)}
              </dd>
              <Line label={`Already owed to ${after.players} players`} value={after.payroll} />
              <Line
                label={
                  after.room >= 0 ? "Room if the rest leave" : "Over the cap even if the rest leave"
                }
                value={Math.abs(after.room)}
              />
              {billAfter!.tax > 0 && (
                <Line
                  label={`Tax bill at ${ratesName(billAfter!.repeater)}`}
                  value={billAfter!.tax}
                />
              )}
            </dl>
            {after.ending.length > 0 && (
              <p className="mt-2 text-link">
                Contracts up that summer:{" "}
                <span className="text-ink">
                  {after.ending
                    .slice(0, 5)
                    .map((p) => p.name)
                    .join(", ")}
                  {after.ending.length > 5 && ` and ${after.ending.length - 5} more`}
                </span>
                .
              </p>
            )}
            <p className="mt-2 text-footer text-muted-foreground">
              Counts new deals as two seasons or longer with the largest raise, minimum deals as
              one, and options as they look today. The {d.after.season} cap is projected at{" "}
              {m1(d.after.league.salaryCap)}.
            </p>
          </Panel>

          <Panel title="What counts against the cap" bodyClass="p-3">
            <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 text-link">
              <Line label="Contracts" value={roster.reduce((a, p) => a + p.next!.salary, 0)} />
              {d.dead > 0 && <Line label="Waived players" value={d.dead} />}
              <Line label="Cap holds" value={r.holds.reduce((a, h) => a + h.amount, 0)} />
              {d.picks.length > 0 && (
                <Line
                  label={d.picks.length === 1 ? "First-round pick" : "First-round picks"}
                  value={r.picks}
                />
              )}
              {r.emptySpots > 0 && (
                <Line label={`Empty spots (${r.emptySpots})`} value={r.opening - r.beforeSpots} />
              )}
              <dt className="border-t pt-1 font-semibold text-ink">Total</dt>
              <dd className="border-t pt-1 text-right font-semibold tabular-nums text-ink">
                {m1(r.opening)}
              </dd>
            </dl>
            <p className="mt-2 text-footer text-muted-foreground">
              Teams are charged a rookie minimum for each spot under 12. {d.season} lines are
              projected: cap {m1(d.league.salaryCap)}.
            </p>
          </Panel>
        </aside>
      </div>

      <p className="max-w-4xl text-footer text-muted-foreground">
        Rules: 2023 CBA, Art. VII §4 and §6. Not counted: draft picks in trades, sign-and-trades,
        qualifying offers and bonuses. Draft picks use our forecast of where they land
        {d.picks.length > 0 && ` (${d.picks.map((p) => `${p.label}: No. ${p.slot}`).join("; ")})`}.
        Cap holds use an estimated league average salary of {m1(d.averageSalary)}. Contracts as of{" "}
        {readable(asOf)}.
      </p>
    </div>
  );
}

function OwnRow({
  p,
  d,
  choice,
  hold,
  onChange,
}: {
  p: SummerPlayer;
  d: SummerData;
  choice: Choice;
  hold?: number;
  onChange: (c: Choice) => void;
}) {
  const bird = choice.bird ?? p.bird;
  const plan = choice.plan ?? "hold";
  const salary = choice.salary ?? askOf(p, d);
  const most = limitOf(p, d, bird);
  return (
    <tr>
      <td>
        <span className="font-semibold text-ink">{p.name}</span>
        {p.type === "RFA" && !p.next && (
          <span className="ml-1 text-footer text-muted-foreground">restricted</span>
        )}
      </td>
      <td className="num">{p.worth === undefined ? "–" : m1(p.worth)}</td>
      <td className="num">{hold === undefined ? "–" : m1(hold)}</td>
      <td>
        <span className="flex flex-wrap items-center gap-2">
          <Pick
            label={`Plan for ${p.name}`}
            value={plan}
            options={[
              ["hold", "Wait"],
              ["sign", "Re-sign"],
              ["release", "Let go"],
            ]}
            onChange={(v) => onChange({ plan: v })}
          />
          {plan === "sign" && (
            <>
              <Pay
                label={`First-year pay for ${p.name}`}
                value={salary}
                onChange={(n) => onChange({ salary: n })}
              />
              {salary > most && (
                <span className="text-footer text-low">Over {m1(most)} needs room</span>
              )}
            </>
          )}
        </span>
      </td>
      <td>
        <Pick
          label={`${p.name}'s time with the team`}
          value={bird}
          options={RIGHTS}
          onChange={(v) => onChange({ bird: v })}
        />
      </td>
    </tr>
  );
}

const How = ({ how }: { how?: string }) => (
  <span
    className={`chip ${how ? "border-accent/30 bg-accent-soft text-accent" : "border-low/40 bg-low-soft text-low"}`}
  >
    {how ?? "Doesn't fit"}
  </span>
);

const Line = ({ label, value }: { label: string; value: number }) => (
  <>
    <dt>{label}</dt>
    <dd className="text-right tabular-nums text-ink">{m1(value)}</dd>
  </>
);
