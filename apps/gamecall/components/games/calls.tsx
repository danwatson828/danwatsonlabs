"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CHOICE, between, situation } from "@/lib/coach-text";
import type { Choice } from "@/lib/coaches";
import {
  calls,
  picked,
  place,
  readPick,
  result,
  title,
  toQuery,
  verdict,
  type CallFile,
  type Listed,
  type ListName,
  type Pick as Filter,
} from "@/lib/calls";
import { useFile } from "@/lib/use-file";
import { Pick } from "../coaches/pick";
import { league } from "@/lib/league";

const SHOWN = 10;
const FIRST = 1999;
/** The last finished season. */
const LAST = league.season - 1;
const TEAMS = Object.keys(league.colors).sort();

/** The ranked list, filtered. The address always holds what's shown, so it can be shared. */
export function Calls() {
  const query = useSearchParams();
  const pick = useMemo(() => readPick(query), [query]);
  const [shown, setShown] = useState(SHOWN);
  const file = useFile<CallFile>(`/data/calls/${pick.list}.json`);
  const all = useMemo(() => (file && file !== "failed" ? calls(file) : []), [file]);
  const rows = picked(all, pick);
  const set = (change: Partial<Filter>) => {
    setShown(SHOWN);
    window.history.replaceState(null, "", `?${toQuery({ ...pick, ...change })}`);
  };
  const field = "h-12 w-full rounded-lg bg-slot px-3 font-semibold text-ink";
  return (
    <>
      <h1 className="font-display text-verdict font-bold text-balance text-ink">{title(pick)}</h1>
      <p className="mt-3 text-lg text-pretty">
        {pick.list === "costly"
          ? "Fourth downs and two-point choices, ranked by how much better the model estimates another option was."
          : "Fourth downs and two-point choices most of the league wouldn't have made, ranked by how much better the model estimates they were than anything else."}{" "}
        How each one turned out has no part in the ranking.
      </p>

      <div className="mt-5 flex flex-wrap items-end gap-3">
        <Pick<ListName>
          label="List"
          value={pick.list}
          options={[
            ["costly", "Costliest"],
            ["smart", "Smartest"],
          ]}
          onChange={(list) => set({ list })}
        />
        <div className="grid w-full max-w-md grid-cols-2 gap-3">
          <label className="space-y-1">
            <span>Season</span>
            <select
              value={pick.season ?? ""}
              onChange={(e) => set({ season: Number(e.target.value) || null })}
              className={field}
            >
              <option value="">Every season</option>
              {Array.from({ length: LAST - FIRST + 1 }, (_, i) => LAST - i).map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span>Team</span>
            <select
              value={TEAMS.includes(pick.team) ? pick.team : ""}
              onChange={(e) => set({ team: e.target.value })}
              className={field}
            >
              <option value="">Any team</option>
              {TEAMS.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
        </div>
        <Pick<"all" | "playoffs">
          label="Games"
          value={pick.playoffs ? "playoffs" : "all"}
          options={[
            ["all", "All games"],
            ["playoffs", "Playoffs only"],
          ]}
          onChange={(v) => set({ playoffs: v === "playoffs" })}
        />
      </div>
      <p role="status" className="mt-6">
        {file === undefined
          ? "Loading…"
          : file === "failed"
            ? "The list didn't load. Check your connection and try again."
            : rows.length === 0
              ? "No clear call here moved the chance of winning by 3 points or more."
              : `${rows.length.toLocaleString("en-US")} calls of 3 points or more. A point is 1 win in 100 games like it.`}
      </p>
      <ol className="mt-2">
        {rows.slice(0, shown).map((c, i) => (
          <Item key={`${c.game}${c.play}`} call={c} rank={i + 1} />
        ))}
      </ol>
      {rows.length > shown && (
        <button
          type="button"
          onClick={() => setShown(shown + 25)}
          className="mt-4 min-h-11 w-full rounded-lg bg-slot font-semibold text-ink hover:bg-slot-stripe"
        >
          Show more ({(rows.length - shown).toLocaleString("en-US")} left)
        </button>
      )}
      <p className="mt-6 border-l-4 border-slot-border pl-3 text-sm">
        Only calls the model was clear about. Left out: overtime, and most calls in the last 2:15 of
        games within 8 points, where the model is weakest.
      </p>
      <Share text={title(pick)} />
    </>
  );
}

function Item({ call: c, rank }: { call: Listed; rank: number }) {
  const options = (Object.entries(c.options) as [Choice, number][]).sort((a, b) => b[1] - a[1]);
  return (
    <li className="grid grid-cols-[2.25rem_1fr] gap-x-2 border-t py-4">
      <span className="font-display text-2xl leading-tight font-semibold text-muted-foreground tabular-nums">
        {rank}
      </span>
      <div className="min-w-0 space-y-2">
        <h2>
          <span className="block text-sm text-muted-foreground">
            {c.team} · {place(c)}
          </span>
          <span className="font-display text-xl leading-tight font-semibold text-ink">
            {situation(c)}
          </span>
        </h2>
        <p className="text-ink">{verdict(c)}</p>
        <p className="text-sm">
          90% range {between(c.low, c.high).replaceAll("+", "")} points. In this spot, about{" "}
          {Math.min(Math.max(c.usual, 1), 99)}% of the league would have done the same.
        </p>
        <ul className="flex flex-wrap gap-x-4 text-sm tabular-nums" aria-label="Chance of winning">
          {options.map(([option, chance]) => (
            <li key={option} className={option === c.choice ? "font-semibold text-ink" : ""}>
              {CHOICE[option]} {(100 * chance).toFixed(1)}%
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">
          <span className="font-semibold">What happened:</span> {result(c)}
        </p>
        <Link
          href={`/games?game=${c.game}&call=${c.play}`}
          prefetch={false}
          className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-ink"
        >
          See the play<span className="sr-only"> from {place(c)}</span>
        </Link>
      </div>
    </li>
  );
}

/** Opens the share sheet, or copies the address where there isn't one. */
function Share({ text }: { text: string }) {
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(""), 4000);
    return () => clearTimeout(timer);
  }, [said]);
  async function share() {
    const url = window.location.href;
    if (typeof navigator.share === "function")
      try {
        return await navigator.share({ title: text, url });
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return; // closed on purpose
      }
    const copied = await (async () => navigator.clipboard.writeText(url))().then(
      () => true,
      () => false,
    );
    setSaid(copied ? "Link copied" : "Couldn't copy. The link is in the address bar.");
  }
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={() => void share()}
        className="min-h-11 rounded-lg bg-slot px-5 font-display text-lg font-semibold text-ink transition hover:bg-slot-stripe active:scale-95"
      >
        Share this list
      </button>
      <span role="status">{said}</span>
    </div>
  );
}
