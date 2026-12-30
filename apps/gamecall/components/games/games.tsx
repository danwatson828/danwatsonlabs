"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { signed } from "@/lib/coach-text";
import { colors, league } from "@/lib/league";
import { clearSwing, type GameFile, type Listed } from "@/lib/games";
import { useFile } from "@/lib/use-file";
import { Game } from "./game";

const FIRST = 1999;
/** The last finished season. */
const LAST = league.season - 1;
const SHOWN = 12;
const ID = /^\d{4}_\d\d_[A-Z]+_[A-Z]+$/;

export function Games() {
  const id = useSearchParams().get("game");
  return id && ID.test(id) ? <OneGame key={id} id={id} /> : <Chooser />;
}

function OneGame({ id }: { id: string }) {
  const game = useFile<GameFile>(`/data/games/${id}.json`);
  return (
    <>
      <Link
        href={`/games?season=${id.slice(0, 4)}`}
        className="mt-3 flex min-h-11 w-fit items-center underline underline-offset-4 hover:text-ink"
      >
        All {id.slice(0, 4)} games
      </Link>
      {game === undefined ? (
        <p role="status">Loading…</p>
      ) : game === "failed" ? (
        <p role="status">That game didn&apos;t load. Check your connection and try again.</p>
      ) : (
        <Game game={game} />
      )}
    </>
  );
}

function Chooser() {
  const asked = Number(useSearchParams().get("season"));
  const [season, setSeason] = useState(asked >= FIRST && asked <= LAST ? asked : LAST);
  const [club, setClub] = useState("");
  const [shown, setShown] = useState(SHOWN);
  const games = useFile<Listed[]>(`/data/games/${season}.json`);
  const list = games === undefined || games === "failed" ? [] : games;
  const clubs = [...new Set(list.flatMap((g) => [g.home, g.away]))].sort();
  const picked = clubs.includes(club) ? club : "";
  const rows = picked
    ? list.filter((g) => g.home === picked || g.away === picked)
    : [...list].sort((a, b) => Math.abs(clearSwing(b)) - Math.abs(clearSwing(a)));
  const field = "h-12 w-full rounded-lg bg-slot px-3 font-semibold text-ink";
  return (
    <>
      <h1 className="mt-4 font-display text-verdict font-bold text-balance text-ink">
        Replay any game since {FIRST}
      </h1>
      <p className="mt-3 max-w-2xl text-lg text-pretty">
        See the chance of winning before every play, and what the model makes of every fourth down
        and two-point choice. Teams go by today&apos;s names, so LV is also Oakland. Games from{" "}
        {league.season} will be added when the season is over.
      </p>
      <Link
        href="/games/calls"
        className="mt-3 flex min-h-11 w-fit items-center font-semibold text-accent underline underline-offset-4"
      >
        See the costliest and smartest calls
      </Link>
      <div className="mt-6 grid max-w-md grid-cols-2 gap-3">
        <label className="space-y-1">
          <span>Season</span>
          <select
            value={season}
            onChange={(e) => {
              setSeason(Number(e.target.value));
              setShown(SHOWN);
            }}
            className={field}
          >
            {Array.from({ length: LAST - FIRST + 1 }, (_, i) => LAST - i).map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span>Team</span>
          <select
            value={picked}
            onChange={(e) => {
              setClub(e.target.value);
              setShown(SHOWN);
            }}
            className={field}
          >
            <option value="">Any team</option>
            {clubs.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>
      <h2 className="mt-8 font-display text-section font-semibold text-ink">
        {picked ? `${picked} in ${season}` : `${season} games clear calls moved the most`}
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        The number is how much clear calls helped that team, in points of win chance. It isn&apos;t
        points on the scoreboard.
      </p>
      {games === undefined && <p role="status">Loading…</p>}
      {games === "failed" && (
        <p role="status">That season didn&apos;t load. Check your connection and pick it again.</p>
      )}
      <ul className="mt-2 max-w-2xl">
        {rows.slice(0, shown).map((g) => (
          <li key={g.id} className="border-t">
            <Link
              href={`/games?game=${g.id}`}
              prefetch={false}
              className="flex items-center justify-between gap-4 py-3 hover:bg-slot"
            >
              <span>
                <Line game={g} />
                <span className="block text-sm text-muted-foreground">
                  {g.playoffs ? "Playoffs" : `Week ${g.week}`}
                </span>
              </span>
              <span className="text-right text-sm">
                <span className="block font-semibold text-ink tabular-nums">{swing(g)}</span>
                on clear calls
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {rows.length > shown && (
        <button
          type="button"
          onClick={() => setShown(shown + 50)}
          className="mt-4 min-h-11 w-full max-w-2xl rounded-lg bg-slot font-semibold text-ink hover:bg-slot-stripe"
        >
          Show more ({rows.length - shown} left)
        </button>
      )}
    </>
  );
}

/** Which team clear calls favored, and by how much. */
function swing(g: Listed) {
  const by = clearSwing(g);
  return Math.abs(by) < 0.05 ? "Even" : `${by > 0 ? g.home : g.away} ${signed(Math.abs(by))}`;
}

function Line({ game: g }: { game: Listed }) {
  return (
    <span className="flex items-center gap-2 font-display text-xl font-semibold text-ink tabular-nums">
      <Badge club={g.away} /> {g.score[1]}
      <span className="font-sans text-sm font-normal text-muted-foreground">
        {g.neutral ? "vs" : "at"}
      </span>
      <Badge club={g.home} /> {g.score[0]}
    </span>
  );
}

export function Badge({ club }: { club: string }) {
  return (
    <span
      style={colors({ code: club, year: league.season })}
      className="team-block inline-block min-w-12 rounded-sm px-2 pt-0.5 pb-1.5 text-center font-display text-base font-bold"
    >
      {club}
    </span>
  );
}
