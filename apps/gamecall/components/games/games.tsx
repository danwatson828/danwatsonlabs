"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { signed } from "@/lib/coach-text";
import { clearSwing, type GameFile, type Listed } from "@/lib/games";
import { useFile } from "@/lib/use-file";
import { Choose } from "../choose";
import { Back, More, Strip, Top } from "../page";
import { Badge } from "./badge";
import { Game } from "./game";
import { GameTabs } from "./tabs";

const FIRST = 1999;
const SHOWN = 12;
const ID = /^\d{4}_\d\d_[A-Z]+_[A-Z]+$/;

/** `last` is the newest season on the site, and `note` says how far it runs. */
export function Games(props: { last: number; note: string }) {
  const id = useSearchParams().get("game");
  return id && ID.test(id) ? <OneGame key={id} id={id} /> : <Chooser {...props} />;
}

function OneGame({ id }: { id: string }) {
  const game = useFile<GameFile>(`/data/games/${id}.json`);
  if (game !== undefined && game !== "failed") return <Game game={game} />;
  return (
    <>
      <Top
        nav={<Back href={`/games?season=${id.slice(0, 4)}`}>All {id.slice(0, 4)} games</Back>}
        title="Past game"
      />
      <p role="status" className="min-h-160 pt-5">
        {game === "failed"
          ? "That game didn't load. Check your connection and try again."
          : "Loading…"}
      </p>
    </>
  );
}

function Chooser({ last, note }: { last: number; note: string }) {
  const asked = Number(useSearchParams().get("season"));
  const [season, setSeason] = useState(asked >= FIRST && asked <= last ? asked : last);
  const [club, setClub] = useState("");
  const [shown, setShown] = useState(SHOWN);
  const games = useFile<Listed[]>(`/data/games/${season}.json`);
  const list = games === undefined || games === "failed" ? [] : games;
  const clubs = [...new Set(list.flatMap((g) => [g.home, g.away]))].sort();
  const picked = clubs.includes(club) ? club : "";
  const rows = picked
    ? list.filter((g) => g.home === picked || g.away === picked)
    : [...list].sort((a, b) => Math.abs(clearSwing(b)) - Math.abs(clearSwing(a)));
  return (
    <>
      <Top nav={<GameTabs on="/games" />} title={`Replay any game since ${FIRST}`} />
      <Strip>
        <span className="flex gap-6">
          <Choose
            label="Season"
            value={String(season)}
            text={`${season} season`}
            options={Array.from({ length: last - FIRST + 1 }, (_, i) => {
              const y = String(last - i);
              return [y, y];
            })}
            onChange={(y) => {
              setSeason(Number(y));
              setShown(SHOWN);
            }}
            className="min-h-12 font-bold"
          />
          <Choose
            label="Team"
            value={picked}
            text={picked || "Any team"}
            options={[["", "Any team"], ...clubs.map((c): [string, string] => [c, c])]}
            onChange={(c) => {
              setClub(c);
              setShown(SHOWN);
            }}
            className="min-h-12 font-bold"
          />
        </span>
      </Strip>
      <h2 className="mt-6 text-section font-semibold text-ink">
        {picked ? `${picked} in ${season}` : `${season} games clear calls moved the most`}
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        The number is how much clear calls helped that team, in points of win chance. It isn&apos;t
        points on the scoreboard. Open a game to see every play.
      </p>
      {games === undefined && <p role="status">Loading…</p>}
      {games === "failed" && (
        <p role="status">That season didn&apos;t load. Check your connection and pick it again.</p>
      )}
      <ul className="mt-4 border-t-2 border-ink md:grid md:grid-cols-2 md:gap-x-12">
        {rows.slice(0, shown).map((g) => (
          <li key={g.id} className="border-b">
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
      <More left={rows.length - shown} onMore={() => setShown(shown + 50)} />
      <p className="mt-6 max-w-3xl text-sm text-muted-foreground">
        Teams go by today&apos;s names, so LV is also Oakland. {note}
      </p>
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
    <span className="flex items-center gap-2 text-xl font-bold text-ink tabular-nums">
      <Badge club={g.away} /> {g.score[1]}
      <span className="text-sm font-normal text-muted-foreground">{g.neutral ? "vs" : "at"}</span>
      <Badge club={g.home} /> {g.score[0]}
    </span>
  );
}
