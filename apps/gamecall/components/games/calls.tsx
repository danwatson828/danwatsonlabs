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
import { Choose } from "../choose";
import { Pick } from "../coaches/pick";
import { More, Strip, Top } from "../page";
import { Badge } from "./badge";
import { GameTabs } from "./tabs";
import { league } from "@/lib/league";

const SHOWN = 10;
const FIRST = 1999;
const TEAMS = Object.keys(league.colors).sort();

/**
 * The ranked list, filtered. The address always holds what's shown, so it can be shared. `last` is
 * the newest season on the site.
 */
export function Calls({ last }: { last: number }) {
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
  return (
    <>
      <Top
        nav={<GameTabs on="/games/calls" />}
        title={title(pick)}
        cells={[
          {
            value: rows[0] ? rows[0].gap.toFixed(1) : "–",
            name: "points, the biggest",
            tone: rows[0] && (pick.list === "costly" ? "bad" : "good"),
          },
          {
            value: all.length ? rows.length.toLocaleString("en-US") : "–",
            name: "calls of 3 or more",
          },
        ]}
      />
      <Strip>
        <span className="flex gap-5">
          <Choose
            label="Season"
            value={String(pick.season ?? "")}
            text={pick.season ? String(pick.season) : "Every season"}
            options={[
              ["", "Every season"],
              ...Array.from({ length: last - FIRST + 1 }, (_, i): [string, string] => {
                const y = String(last - i);
                return [y, y];
              }),
            ]}
            onChange={(y) => set({ season: Number(y) || null })}
            className="min-h-12 font-bold"
          />
          <Choose
            label="Team"
            value={TEAMS.includes(pick.team) ? pick.team : ""}
            text={pick.team || "Any team"}
            options={[["", "Any team"], ...TEAMS.map((t): [string, string] => [t, t])]}
            onChange={(team) => set({ team })}
            className="min-h-12 font-bold"
          />
          <Choose
            label="Games"
            value={pick.playoffs ? "playoffs" : "all"}
            text={pick.playoffs ? "Playoffs" : "All games"}
            options={[
              ["all", "All games"],
              ["playoffs", "Playoffs only"],
            ]}
            onChange={(v) => set({ playoffs: v === "playoffs" })}
            className="min-h-12 font-bold"
          />
        </span>
      </Strip>
      <div className="mt-5">
        <Pick<ListName>
          label="List"
          value={pick.list}
          options={[
            ["costly", "Costliest"],
            ["smart", "Highest gain"],
          ]}
          onChange={(list) => set({ list })}
        />
      </div>
      <p className="mt-4 max-w-3xl text-pretty">
        {pick.list === "costly"
          ? "Ranked by how much better the model estimates another option was."
          : "Calls most of the league wouldn't have made, ranked by how much better the model estimates they were than anything else."}{" "}
        How each one turned out has no part in it. A point is 1 win in 100 games like it.
      </p>
      <p role="status" className="mt-4 empty:hidden">
        {file === undefined
          ? "Loading…"
          : file === "failed"
            ? "The list didn't load. Check your connection and try again."
            : rows.length === 0
              ? "No clear call here moved the chance of winning by 3 points or more."
              : ""}
      </p>
      <ol className="mt-4 border-t-2 border-ink">
        {rows.slice(0, shown).map((c, i) => (
          <Item key={`${c.game}${c.play}`} call={c} rank={i + 1} list={pick.list} />
        ))}
      </ol>
      <More left={rows.length - shown} onMore={() => setShown(shown + 25)} />
      <p className="mt-6 border-l-4 border-slot-border pl-3 text-sm">
        Only calls the model was clear about. Left out: overtime, and most calls in the last 2:15 of
        games within 8 points, where the model is weakest.
      </p>
      <Share text={title(pick)} />
    </>
  );
}

function Item({ call: c, rank, list }: { call: Listed; rank: number; list: ListName }) {
  const options = (Object.entries(c.options) as [Choice, number][]).sort((a, b) => b[1] - a[1]);
  return (
    <li className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] gap-x-2 border-b py-4 md:grid-cols-[3rem_minmax(0,1fr)_auto]">
      <span className="text-muted-foreground tabular-nums">{rank}</span>
      <h2 className="min-w-0">
        <span className="block text-sm text-muted-foreground">
          <Badge club={c.team} small /> {place(c)}
        </span>
        <span className="mt-1 block text-lg leading-tight font-bold text-ink">{situation(c)}</span>
      </h2>
      <p className="pl-2 text-right">
        <span
          className={`text-2xl leading-none font-bold tabular-nums ${list === "costly" ? "text-low" : "text-accent"}`}
        >
          {list === "costly" ? "−" : "+"}
          {c.gap.toFixed(1)}
        </span>
        <span className="block text-sm text-muted-foreground">points</span>
      </p>
      <div className="col-span-full mt-2 max-w-3xl space-y-2 md:col-start-2">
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
        className="min-h-11 border border-slot-border px-5 font-semibold text-ink hover:bg-slot"
      >
        Share this list
      </button>
      <span role="status">{said}</span>
    </div>
  );
}
