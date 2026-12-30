"use client";

import { useState } from "react";
import {
  clockText,
  inYear,
  label,
  margin,
  mostTimeouts,
  parseClock,
  pickTeam,
  played,
  playedTo,
  season,
  setQuarter,
  span,
  team,
  timeText,
  yearsOf,
  type TeamSeason,
  type Side,
  type Situation,
} from "@dwl/gamecall-engine";
import { colors, league } from "@/lib/league";
import { Choice } from "./conditions";
import { Football } from "./football";

interface Props {
  value: Situation;
  onChange: (next: Situation) => void;
}
/** What the lit football means, when it isn't simply having the ball. */
const HOLDS: Record<string, string> = { try: "Just scored", kickoff: "Kicking" };
const QUARTERS = [1, 2, 3, 4, 5] as const;

/** A native select behind plain text, so it opens the phone's own picker. */
function Choose(p: {
  label: string;
  value: string;
  options: [value: string, text: string][];
  onChange: (value: string) => void;
  className: string;
}) {
  return (
    <label
      className={`relative flex min-h-8 items-center gap-1.5 rounded-md px-2 leading-none hover:bg-white/10 has-focus-visible:outline-3 ${p.className}`}
    >
      <span aria-hidden>{p.value}</span>
      <svg aria-hidden viewBox="0 0 10 6" className="w-2.5 fill-current opacity-80">
        <path d="M0 0h10L5 6z" />
      </svg>
      <select
        aria-label={p.label}
        value={p.value}
        onChange={(e) => p.onChange(e.target.value)}
        className="absolute inset-0 size-full bg-panel text-base text-ink opacity-0"
      >
        {p.options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

function Score({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (score: number) => void;
}) {
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <input
      aria-label={label}
      inputMode="numeric"
      autoComplete="off"
      value={typing ?? value}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const text = e.target.value.replace(/\D/g, "").slice(0, 2);
        setTyping(text);
        // A lone 1 is probably the start of 10 to 19, so it waits until the box is left.
        if (text !== "" && text !== "1") onChange(Number(text));
      }}
      onBlur={() => {
        if (typing === "1") onChange(1);
        setTyping(null);
      }}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      className="type-box w-22 text-score font-bold sm:w-32"
    />
  );
}

function TeamBlock({ side, value: s, onChange }: Props & { side: Side }) {
  const pick = s.team[side];
  const { club, name } = team(league, pick);
  const code = label(s, side);
  const hasBall = s.ball === side;
  const left = s.timeouts[side];
  const most = mostTimeouts(s);
  const where = side === "home" ? "Home" : "Away";
  const choose = (next: TeamSeason) => onChange(pickTeam(s, side, next, league));
  return (
    <div
      role="group"
      aria-label={`${pick.year} ${name}`}
      style={colors(pick)}
      className="team-block flex min-w-0 flex-col items-center gap-2 px-1 pt-2 pb-2 transition-colors sm:px-4"
    >
      <div className="flex flex-col items-center sm:flex-row sm:gap-1">
        <Choose
          label={`${where} team`}
          value={pick.code}
          options={[...season(league, pick.year).teams]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((t) => [t.code, t.name])}
          onChange={(next) => choose({ code: next, year: pick.year })}
          className="font-display text-2xl font-bold tracking-wide sm:text-3xl"
        />
        <Choose
          label={`${where} team's season`}
          value={String(pick.year)}
          options={yearsOf(league, club).map((y) => [String(y), String(y)])}
          onChange={(year) => choose(inYear(league, pick, Number(year)))}
          className="font-display text-xl font-medium tabular-nums sm:text-2xl"
        />
      </div>
      <Score
        label={`${code} score`}
        value={s.score[side]}
        onChange={(score) => onChange({ ...s, score: { ...s.score, [side]: score } })}
      />
      <button
        type="button"
        aria-pressed={hasBall}
        aria-label={`${code}: ${(HOLDS[String(s.moment)] ?? "Has the ball").toLowerCase()}`}
        title={hasBall ? undefined : `Switch to ${code}`}
        onClick={() => onChange({ ...s, ball: side })}
        className="group flex h-11 flex-col items-center justify-center rounded-md px-3 transition active:scale-95"
      >
        <svg
          aria-hidden
          viewBox="-31 -22 62 44"
          className={`w-10 transition ${hasBall ? "drop-shadow-md" : "opacity-40 grayscale group-hover:opacity-75"}`}
        >
          <Football />
        </svg>
        <span
          aria-hidden
          className={`text-xs leading-4 font-semibold ${hasBall ? "" : "invisible"}`}
        >
          {HOLDS[String(s.moment)] ?? "Has the ball"}
        </span>
      </button>
      <button
        type="button"
        aria-label={`${code} timeouts left: ${left}. Press to change.`}
        onClick={() =>
          onChange({ ...s, timeouts: { ...s.timeouts, [side]: left === 0 ? most : left - 1 } })
        }
        className="-mt-2 flex h-11 items-center gap-1 rounded-md px-1.5 text-sm hover:bg-white/10"
      >
        <span aria-hidden className="mr-0.5">
          Timeouts
        </span>
        {[0, 1, 2].slice(0, Math.max(most, left)).map((i) => (
          <span
            key={i}
            aria-hidden
            className={`h-1.5 w-2.5 rounded-full border border-chalk sm:w-3.5 ${i < left ? "bg-chalk" : "opacity-60"}`}
          />
        ))}
      </button>
    </div>
  );
}

function Clock({ value: s, onChange }: Props) {
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <div className="flex min-w-0 flex-col items-center justify-center gap-3 bg-panel px-1">
      <div role="group" aria-label="Quarter" className="grid grid-cols-2 gap-1 sm:grid-cols-5">
        {QUARTERS.map((q) => (
          <button
            key={q}
            type="button"
            aria-pressed={s.quarter === q}
            onClick={() => onChange(setQuarter(s, q))}
            className={`h-9 rounded-md ${q === 5 ? "max-sm:col-span-2" : "w-11 sm:w-10"} font-display text-base font-semibold transition active:scale-95 ${s.quarter === q ? "bg-accent text-accent-foreground" : "bg-slot text-ink hover:bg-slot-stripe"}`}
          >
            <span className="sr-only">{q === 5 ? "Overtime" : `Quarter ${q}`}</span>
            <span aria-hidden>{q === 5 ? "OT" : `Q${q}`}</span>
          </button>
        ))}
      </div>
      <input
        aria-label={`Time left in ${s.quarter === 5 ? "overtime" : "the quarter"}`}
        value={typing ?? clockText(s)}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          setTyping(e.target.value);
          const clock = parseClock(e.target.value);
          if (clock) onChange({ ...s, ...clock });
        }}
        onBlur={() => setTyping(null)}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className="type-box w-22 text-clock font-semibold text-accent sm:w-36"
      />
    </div>
  );
}

/** Who has had the ball decides what a score does, so overtime has to know which drive this is. */
function Drive({ value: s, onChange }: Props) {
  const us = label(s, s.ball);
  if (s.moment === "try") return null;
  if (margin(s) < 0)
    return <p>{us} has this one drive to answer. If it doesn&apos;t score, the game is over.</p>;
  return (
    <Choice
      label={
        s.firstDrive
          ? `${us} has the first possession. The other team gets the ball next.`
          : "Both teams have had a chance. The next score wins."
      }
      value={s.firstDrive ? "first" : "later"}
      options={[
        ["first", "First possession"],
        ["later", "Next score wins"],
      ]}
      onChange={(v) => onChange({ ...s, firstDrive: v === "first" })}
    />
  );
}

export function Scoreboard({ value, onChange }: Props) {
  const at = played(value);
  const [start, end] = span(value);
  return (
    <section aria-label="Scoreboard">
      <div className="grid grid-cols-[1fr_6.25rem_1fr] overflow-hidden rounded-card sm:grid-cols-[1fr_14rem_1fr]">
        <TeamBlock side="away" value={value} onChange={onChange} />
        <Clock value={value} onChange={onChange} />
        <TeamBlock side="home" value={value} onChange={onChange} />
      </div>
      <div className="relative mt-1">
        <div aria-hidden className="absolute inset-0 grid grid-cols-4">
          {(value.quarter === 5 ? [] : [1, 2, 3, 4]).map((q) => (
            <span key={q} className={q > 1 ? "my-2.5 border-l-2 border-slot-border" : ""} />
          ))}
        </div>
        <input
          type="range"
          aria-label={value.quarter === 5 ? "Overtime clock" : "Game clock"}
          aria-valuetext={timeText(value)}
          min={start + (value.quarter === 5 ? 5 : 60)}
          max={end - 5}
          step={5}
          value={at}
          onChange={(e) => onChange(playedTo(value, Number(e.target.value)))}
          style={{ "--played": `${((at - start) / (end - start)) * 100}%` } as React.CSSProperties}
          className="timeline block"
        />
      </div>
      {value.quarter === 5 && (
        <div className="mt-2 px-1">
          <Drive value={value} onChange={onChange} />
        </div>
      )}
    </section>
  );
}
