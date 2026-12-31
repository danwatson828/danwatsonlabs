"use client";

import Link from "next/link";
import { useState } from "react";
import { between, record, share, signed, span, standing, wins } from "@/lib/coach-text";
import type { Board as Data, Career, Grade, Season } from "@/lib/coaches";
import { useFile } from "@/lib/use-file";
import { Badge } from "../games/badge";
import { More, Strip } from "../page";
import { Pick } from "./pick";
import { Curve, scaleOf } from "./curve";

type View = "careers" | "seasons";
type Games = "all" | "regular";
type Sort = "score" | "clear" | "luck" | "record";
type Row = Grade & { key: string; href: string; name: string; teams: string[]; when: string };

const SHOWN = 15;
/** Fewer clear calls than this say nothing, so they sit out of that sort. */
const CLEAR = 15;
const won = (g: Grade) => (g.wins + g.draws / 2) / (g.wins + g.losses + g.draws);
const SORT: Record<Sort, (g: Grade) => number> = {
  score: (g) => g.score,
  clear: (g) => g.clear_right / g.clear,
  luck: (g) => g.luck,
  record: won,
};
const HEAD: [Sort, string][] = [
  ["score", "Decisions"],
  ["clear", "Clear calls right"],
  ["luck", "Luck, in wins"],
  ["record", "Record"],
];

const careers = (list: Career[]): Row[] =>
  list.map((c) => ({
    ...c, key: c.id, href: `/coaches/${c.id}`, name: c.coach,
    when: span(c.years),
  })); // prettier-ignore
const seasons = (list: Season[]): Row[] =>
  list.map((s) => ({
    ...s, key: `${s.id}${s.season}${s.team}`, href: `/coaches/${s.id}`, name: s.coach,
    teams: [s.team], when: String(s.season),
  })); // prettier-ignore
function Value({ row, sort }: { row: Row; sort: Exclude<Sort, "score"> }) {
  const [value, note] = {
    clear: [share(row.clear_right, row.clear), `of ${row.clear}`],
    luck: [wins(row.luck), `${wins(row.luck_low)} to ${wins(row.luck_high)}`],
    record: [record(row), won(row).toFixed(3).replace(/^0/, "")],
  }[sort] as [string, string];
  return (
    <>
      <span className="text-lg font-bold text-ink">{value}</span>
      <span className="block text-sm text-muted-foreground">{note}</span>
    </>
  );
}

export function Board({ data }: { data: Data }) {
  const [view, setView] = useState<View>("careers");
  const [games, setGames] = useState<Games>("all");
  const [sort, setSort] = useState<Sort>("score");
  const [down, setDown] = useState(true);
  const [find, setFind] = useState("");
  const [shown, setShown] = useState(SHOWN);
  const [open, setOpen] = useState(false);

  const regular = useFile<Data>(
    games === "regular" && view !== "seasons" ? "/data/coaches/regular.json" : null,
  );
  const bySeason = useFile<Season[]>(
    view === "seasons" ? `/data/coaches/${games}-seasons.json` : null,
  );
  const from = games === "all" ? data : regular;
  const source = view === "seasons" ? bySeason : from;
  const all: Row[] =
    source === undefined || source === "failed"
      ? []
      : view === "seasons"
        ? seasons(source as Season[])
        : careers((source as Data).careers);

  // Under the minimum there's no rank: those only show up in a search.
  const words = find.trim().toLowerCase();
  const rows = all
    .filter((r) =>
      words
        ? `${r.name} ${r.teams.join(" ")} ${r.when}`.toLowerCase().includes(words)
        : r.n >= data.ranked_from,
    )
    .filter((r) => sort !== "clear" || words || r.clear >= CLEAR)
    .sort((a, b) => (down ? 1 : -1) * (SORT[sort](b) - SORT[sort](a)));
  const scale = scaleOf(all.filter((r) => r.n >= data.ranked_from));
  // It's a rank by decisions, so it would only confuse a list in another order.
  const ranked = data.ranks && sort === "score";
  const reset =
    <T,>(set: (x: T) => void) =>
    (x: T) => {
      set(x);
      setShown(SHOWN);
    };

  return (
    <section aria-labelledby="list">
      <h2 id="list" className="sr-only">
        Every coach
      </h2>
      <Strip>
        <span className="min-w-0 truncate">
          <strong className="font-bold">{view === "careers" ? "Careers" : "Seasons"}</strong>,{" "}
          {games === "all" ? "all games" : "no playoffs"}
          {words && `, “${find.trim()}”`}
        </span>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="filters"
          onClick={() => setOpen(!open)}
          className="min-h-12 shrink-0 font-semibold underline underline-offset-4"
        >
          {open ? "Done" : "Search or filter"}
        </button>
      </Strip>
      <div
        id="filters"
        className={`max-md:full-bleed flex-wrap items-center gap-2 border-b bg-panel p-4 md:gap-3 ${open ? "flex" : "hidden"}`}
      >
        <Pick<View>
          label="Show"
          value={view}
          options={[
            ["careers", "Careers"],
            ["seasons", "Seasons"],
          ]}
          onChange={reset(setView)}
        />
        <Pick<Games>
          label="Games"
          value={games}
          options={[
            ["all", "All games"],
            ["regular", "No playoffs"],
          ]}
          onChange={reset(setGames)}
        />
        <label className="flex min-w-44 flex-1 items-center gap-2 md:max-w-64">
          <span className="sr-only">Search</span>
          <input
            type="search"
            value={find}
            onChange={(e) => reset(setFind)(e.target.value)}
            placeholder="Coach, team or year"
            className="h-12 w-full border border-slot-border bg-background px-3 text-ink placeholder:text-muted-foreground"
          />
        </label>
        <div className="flex w-full items-center gap-2 text-sm md:hidden">
          <label className="flex flex-1 items-center gap-2">
            Sort by
            <select
              value={sort}
              onChange={(e) => reset(setSort)(e.target.value as Sort)}
              className="h-11 flex-1 border border-slot-border bg-background px-3 font-semibold text-ink"
            >
              {HEAD.map(([key, text]) => (
                <option key={key} value={key}>
                  {text}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => reset(setDown)(!down)}
            className="h-11 border border-slot-border bg-background px-3 font-semibold text-ink"
          >
            {down ? "Highest first" : "Lowest first"}
          </button>
        </div>
      </div>

      <table className="mt-2 w-full table-fixed text-left tabular-nums">
        <thead className="border-b-2 border-ink align-bottom text-sm text-muted-foreground">
          <tr>
            {ranked && (
              <th scope="col" className="w-7 py-2 font-normal md:w-12">
                <span className="sr-only">Rank</span>
              </th>
            )}
            <th scope="col" className="py-2 font-normal">
              Coach
            </th>
            {/* The curve says how sure the score is, so it's only there beside the score. */}
            <td
              className={`w-27 py-2 pl-2 md:table-cell md:w-64 ${sort === "score" ? "" : "hidden"}`}
            >
              How sure the model is
            </td>
            {HEAD.map(([key, text]) => (
              <th
                key={key}
                scope="col"
                aria-sort={sort === key ? (down ? "descending" : "ascending") : undefined}
                className={`py-2 pl-2 text-right font-normal ${key === "score" ? "w-18 md:w-32" : "w-32"} ${sort === key ? "" : "hidden md:table-cell"}`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (sort === key) setDown(!down);
                    else {
                      setSort(key);
                      setDown(true);
                    }
                    setShown(SHOWN);
                  }}
                  className="min-h-9 text-right hover:text-ink"
                >
                  {key === "score" && view === "careers" ? "Points a season" : text}
                  {sort === key ? (down ? " ↓" : " ↑") : ""}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, shown).map((r) => (
            <tr key={r.key} className="border-b">
              {ranked && (
                <td className="py-2 text-sm text-muted-foreground md:text-base">
                  {r.rank !== null && standing(r) !== "average" ? (
                    r.rank
                  ) : (
                    <span className="sr-only">Can&apos;t be told apart from average</span>
                  )}
                </td>
              )}
              <th scope="row" className="py-2 font-normal">
                <Link
                  href={r.href}
                  prefetch={false}
                  className="text-[1.0625rem] leading-tight font-bold text-ink underline decoration-slot-border underline-offset-4 hover:decoration-accent"
                >
                  {r.name}
                </Link>
                <span className="mt-1.5 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
                  {r.teams.map((t) => (
                    <Badge key={t} club={t} small />
                  ))}
                  {r.when}
                  {r.n < data.ranked_from && ` · only ${r.n} calls`}
                </span>
              </th>
              <td className={`py-2 pl-2 md:table-cell ${sort === "score" ? "" : "hidden"}`}>
                <Curve value={r.score} low={r.low} high={r.high} scale={scale} />
                <span className="sr-only">90% range {between(r.low, r.high)}</span>
              </td>
              {HEAD.map(([key]) => (
                <td
                  key={key}
                  className={`py-2 pl-2 text-right ${sort === key ? "" : "hidden md:table-cell"}`}
                >
                  {key === "score" ? (
                    <>
                      <span className="text-lg font-bold text-ink">{signed(r.score)}</span>
                      {data.ranks && r.rank_low !== null && (
                        <span className="block text-sm whitespace-nowrap text-muted-foreground">
                          <span className="sr-only">Plausible ranks </span>
                          {r.rank_low}–{r.rank_high}
                        </span>
                      )}
                    </>
                  ) : (
                    <Value row={r} sort={key} />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && (
        <p className="py-6" role="status">
          {source === undefined
            ? "Loading…"
            : source === "failed"
              ? "That list didn't load. Check your connection and pick it again."
              : "Nobody by that name since 1999."}
        </p>
      )}
      <More left={rows.length - shown} onMore={() => setShown(shown + 50)} />
      <p className="mt-4 max-w-3xl text-sm text-muted-foreground">
        100 points is one win. The black line is the league&apos;s usual choices, and the darker
        part of each curve is the 90% range.
        {data.ranks && " Under each score is the span of ranks a coach could plausibly hold."}
      </p>
    </section>
  );
}
