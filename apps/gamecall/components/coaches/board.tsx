"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { between, record, share, signed, span, wins } from "@/lib/coach-text";
import type { Board as Data, Career, Grade, Season, TeamGrade } from "@/lib/coaches";
import { Pick } from "./pick";
import { RangeBar } from "./range-bar";

type View = "careers" | "seasons" | "teams";
type Games = "all" | "regular";
type Sort = "score" | "clear" | "luck" | "record";
type Row = Grade & { key: string; href?: string; name: string; about: string };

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
  ["clear", "Clear calls"],
  ["luck", "Luck, in wins"],
  ["record", "Record"],
];

const careers = (list: Career[]): Row[] =>
  list.map((c) => ({
    ...c, key: c.id, href: `/coaches/${c.id}`, name: c.coach,
    about: `${c.teams.join(", ")} · ${span(c.years)}`,
  })); // prettier-ignore
const seasons = (list: Season[]): Row[] =>
  list.map((s) => ({
    ...s, key: `${s.id}${s.season}${s.team}`, href: `/coaches/${s.id}`, name: s.coach,
    about: `${s.season} ${s.team}`,
  })); // prettier-ignore
const teams = (list: TeamGrade[]): Row[] =>
  list.map((t) => ({ ...t, key: t.team, name: t.team, about: "All coaches since 1999" }));

/** A file fetched once, when it's first needed. */
function useFile<T>(path: string | null): T | "failed" | undefined {
  const [files, set] = useState<Record<string, T | "failed">>({});
  const missing = path && !(path in files) ? path : null;
  useEffect(() => {
    if (!missing) return;
    const load = async (): Promise<T | "failed"> => {
      try {
        const answer = await fetch(missing);
        return answer.ok ? ((await answer.json()) as T) : "failed";
      } catch {
        return "failed";
      }
    };
    void load().then((body) => set((was) => ({ ...was, [missing]: body })));
  }, [missing]);
  return path ? files[path] : undefined;
}

function Value({ row, sort, max }: { row: Row; sort: Sort; max: number }) {
  if (sort === "score")
    return (
      <>
        <span className="font-semibold text-ink">{signed(row.score)}</span>
        <RangeBar value={row.score} low={row.low} high={row.high} max={max} />
        <span className="block text-sm text-muted-foreground">{between(row.low, row.high)}</span>
      </>
    );
  const [value, note] = {
    clear: [share(row.clear_right, row.clear), `of ${row.clear}`],
    luck: [wins(row.luck), `${wins(row.luck_low)} to ${wins(row.luck_high)}`],
    record: [record(row), won(row).toFixed(3).replace(/^0/, "")],
  }[sort] as [string, string];
  return (
    <>
      <span className="font-semibold text-ink">{value}</span>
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
        : view === "teams"
          ? teams((source as Data).teams)
          : careers((source as Data).careers);

  // Under the minimum there's no rank: those only show up in a search.
  const words = find.trim().toLowerCase();
  const rows = all
    .filter((r) =>
      words ? `${r.name} ${r.about}`.toLowerCase().includes(words) : r.n >= data.ranked_from,
    )
    .filter((r) => sort !== "clear" || words || r.clear >= CLEAR)
    .sort((a, b) => (down ? 1 : -1) * (SORT[sort](b) - SORT[sort](a)));
  const max = Math.max(
    1,
    ...all.filter((r) => r.n >= data.ranked_from).flatMap((r) => [-r.low, r.high]),
  );
  const reset =
    <T,>(set: (x: T) => void) =>
    (x: T) => {
      set(x);
      setShown(SHOWN);
    };

  return (
    <section aria-labelledby="list" className="mt-8">
      <h2 id="list" className="sr-only">
        Every coach
      </h2>
      <div className="flex flex-wrap items-center gap-3">
        <Pick<View>
          label="Show"
          value={view}
          options={[
            ["careers", "Careers"],
            ["seasons", "Seasons"],
            ["teams", "Teams"],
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
            placeholder={view === "teams" ? "Team, like KC" : "Coach, team or year"}
            className="h-12 w-full rounded-lg border-2 border-slot-border bg-slot px-3 text-ink placeholder:text-muted-foreground"
          />
        </label>
        <div className="flex w-full items-center gap-2 md:hidden">
          <label className="flex flex-1 items-center gap-2">
            Sort by
            <select
              value={sort}
              onChange={(e) => reset(setSort)(e.target.value as Sort)}
              className="h-11 flex-1 rounded-lg bg-slot px-3 font-semibold text-ink"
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
            className="h-11 rounded-lg bg-slot px-3 font-semibold text-ink"
          >
            {down ? "Highest first" : "Lowest first"}
          </button>
        </div>
      </div>

      <table className="mt-4 w-full table-fixed text-left tabular-nums">
        <thead className="border-b align-bottom text-sm text-muted-foreground">
          <tr>
            {data.ranks && view !== "teams" && (
              <th scope="col" className="w-14 py-2 font-medium md:w-24">
                <span className="sr-only">Rank</span>
                <span className="hidden md:inline" aria-hidden>
                  Rank
                </span>
              </th>
            )}
            <th scope="col" className="py-2 font-medium">
              {view === "teams" ? "Team" : "Coach"}
            </th>
            {HEAD.map(([key, text]) => (
              <th
                key={key}
                scope="col"
                aria-sort={sort === key ? (down ? "descending" : "ascending") : undefined}
                className={`py-2 pl-3 font-medium ${key === "score" ? "w-32 md:w-52" : "w-32"} ${sort === key ? "" : "hidden md:table-cell"}`}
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
                  className="min-h-9 text-left hover:text-ink"
                >
                  {text}
                  {sort === key ? (down ? " ↓" : " ↑") : ""}
                  {key === "score" && (
                    <span className="block font-normal">
                      {view === "seasons" ? "points" : "points a season"}
                    </span>
                  )}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, shown).map((r) => (
            <tr key={r.key} className="border-b align-top">
              {data.ranks && view !== "teams" && (
                <td className="py-3 font-display text-lg text-muted-foreground">
                  {r.rank ?? "–"}
                  {r.rank !== null && (
                    <span className="block font-sans text-sm">
                      {r.rank_low}–{r.rank_high}
                    </span>
                  )}
                </td>
              )}
              <th scope="row" className="py-3 font-normal">
                {r.href ? (
                  <Link
                    href={r.href}
                    prefetch={false}
                    className="font-display text-xl leading-tight font-semibold text-ink underline decoration-slot-border underline-offset-4 hover:decoration-accent"
                  >
                    {r.name}
                  </Link>
                ) : (
                  <span className="font-display text-xl font-semibold text-ink">{r.name}</span>
                )}
                <span className="block text-sm text-muted-foreground">
                  {r.about}
                  {r.n < data.ranked_from && ` · only ${r.n} calls`}
                </span>
              </th>
              {HEAD.map(([key]) => (
                <td key={key} className={`py-3 pl-3 ${sort === key ? "" : "hidden md:table-cell"}`}>
                  <Value row={r} sort={key} max={max} />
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
      {rows.length > shown && (
        <button
          type="button"
          onClick={() => setShown(shown + 50)}
          className="mt-4 min-h-11 w-full rounded-lg bg-slot font-semibold text-ink hover:bg-slot-stripe"
        >
          Show more ({rows.length - shown} left)
        </button>
      )}
    </section>
  );
}
