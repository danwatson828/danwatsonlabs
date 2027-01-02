"use client";

import type { SummerTradeResult } from "@dwl/cba-rules";
import { m1, Panel } from "@/components/ui";
import {
  isOut,
  MAX_TRADES,
  type Choices,
  type SummerData,
  type SummerPlayer,
  type SummerTeams,
} from "@/lib/summer-plan";

/**
 * Trades in the summer planner. Each is with one team, for players under contract next season.
 * The rulings come from summerPlan in cba-rules.
 */

type Trade = Choices["trades"][number];
const field = "w-full rounded border bg-background px-2 py-2 text-link text-ink";
const STATUS = {
  legal: ["Works", "border-accent/30 bg-accent-soft text-accent"],
  not_legal: ["Doesn't work", "border-low/40 bg-low-soft text-low"],
  cant_tell: ["Can't tell", "border-border bg-slot text-ink"],
} as const;
const pay = (ps: SummerPlayer[]) => ps.reduce((a, p) => a + p.next!.salary, 0);

export function SummerTrades({
  d,
  choices,
  teams,
  failed,
  rulings,
  onChange,
}: {
  d: SummerData;
  choices: Choices;
  /** Undefined until they load. */
  teams?: SummerTeams;
  failed: boolean;
  /** One per trade; none while a trade is empty. */
  rulings: (SummerTradeResult | undefined)[];
  onChange: (trades: Trade[]) => void;
}) {
  const { trades } = choices;
  const set = (i: number, t: Trade) => onChange(trades.map((x, j) => (j === i ? t : x)));
  const used = new Set(trades.flatMap((t) => [...t.out, ...t.in]));
  const ours = d.players
    .filter((p) => !isOut(p, choices))
    .sort((a, b) => (b.worth ?? 0) - (a.worth ?? 0));

  return (
    <Panel title="Trades" bodyClass="flex flex-col gap-3 p-3">
      {!teams ? (
        <p className="text-link">
          {failed
            ? "Other teams' players didn't load, so trades are left out. Reload to try again."
            : "Loading other teams…"}
        </p>
      ) : (
        <>
          {trades.map((t, i) => {
            const them = teams[t.team];
            if (!them) return null;
            const out = ours.filter((p) => t.out.includes(p.key));
            const inc = them.players.filter((p) => t.in.includes(p.key));
            const ruling = rulings[i];
            return (
              <section
                key={i}
                aria-label={`Trade with ${them.name}`}
                className="flex flex-col gap-2 border-b pb-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="flex-1 font-semibold text-ink">{them.name}</h3>
                  {ruling && (
                    <span className={`chip ${STATUS[ruling.status][1]}`}>
                      {STATUS[ruling.status][0]}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onChange(trades.filter((_, j) => j !== i))}
                    aria-label={`Remove the trade with ${them.name}`}
                    className="py-1 text-link text-muted-foreground underline hover:text-ink"
                  >
                    Remove
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Side
                    title="Send"
                    players={out}
                    options={ours.filter((p) => !used.has(p.key))}
                    onChange={(keys) => set(i, { ...t, out: keys })}
                  />
                  <Side
                    title="Get"
                    players={inc}
                    options={them.players.filter((p) => !used.has(p.key))}
                    onChange={(keys) => set(i, { ...t, in: keys })}
                  />
                </div>
                {ruling && (
                  <div role="status" className="text-link">
                    {ruling.status === "legal" ? (
                      <p>
                        {d.code} can take back up to{" "}
                        <span className="font-semibold text-ink">{m1(ruling.ours.most)}</span> for
                        what it sends.
                      </p>
                    ) : (
                      (
                        [
                          [d.code, ruling.ours],
                          [t.team, ruling.theirs],
                        ] as const
                      )
                        .filter(([, side]) => side.status !== "legal")
                        .map(([code, side]) => (
                          <p key={code}>
                            <span className="font-semibold text-ink">{code}:</span> {side.reason}
                          </p>
                        ))
                    )}
                  </div>
                )}
              </section>
            );
          })}
          {trades.length < MAX_TRADES && (
            <select
              aria-label="Trade with a team"
              value=""
              onChange={(e) =>
                e.target.value && onChange([...trades, { team: e.target.value, out: [], in: [] }])
              }
              className={`${field} max-w-md`}
            >
              <option value="">Trade with…</option>
              {Object.entries(teams)
                .filter(([code]) => code !== d.code)
                .sort(([, a], [, b]) => a.name.localeCompare(b.name))
                .map(([code, t]) => (
                  <option key={code} value={code}>
                    {t.name}
                  </option>
                ))}
            </select>
          )}
          <p className="text-footer text-muted-foreground">
            Players under contract for {d.season}, before anyone signs. The other team&apos;s room
            counts its own free agents&apos; cap holds.
          </p>
        </>
      )}
    </Panel>
  );
}

function Side({
  title,
  players,
  options,
  onChange,
}: {
  title: "Send" | "Get";
  players: SummerPlayer[];
  options: SummerPlayer[];
  onChange: (keys: string[]) => void;
}) {
  const keys = players.map((p) => p.key);
  return (
    <div className="min-w-0">
      <p className="flex justify-between gap-2 text-link">
        <span>{title}</span>
        {players.length > 0 && <span className="tabular-nums">{m1(pay(players))}</span>}
      </p>
      <ul>
        {players.map((p) => (
          <li key={p.key} className="flex items-baseline gap-2 py-1">
            <span className="min-w-0 flex-1 font-semibold text-ink">{p.name}</span>
            <span className="text-link tabular-nums">{m1(p.next!.salary)}</span>
            <button
              type="button"
              onClick={() => onChange(keys.filter((k) => k !== p.key))}
              aria-label={`Take ${p.name} out of the trade`}
              className="text-link text-muted-foreground underline hover:text-ink"
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <select
        aria-label={`${title} a player`}
        value=""
        onChange={(e) => e.target.value && onChange([...keys, e.target.value])}
        className={field}
      >
        <option value="">Add a player…</option>
        {options.map((p) => (
          <option key={p.key} value={p.key}>
            {p.name} · {m1(p.next!.salary)}
            {p.worth !== undefined && ` · worth ${m1(p.worth)}`}
          </option>
        ))}
      </select>
    </div>
  );
}
