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

interface Props {
  value: Situation;
  onChange: (next: Situation) => void;
}
/** What the ball column asks, and what the team that has it is doing. */
const HOLDS: Record<string, [column: string, on: string, off: string]> = {
  try: ["Scored", "Just scored", "Switch"],
  kickoff: ["Kicking", "Kicking", "Switch"],
};
const HAS: [string, string, string] = ["Ball", "Has the ball", "Give the ball"];
const holds = (s: Situation) => HOLDS[String(s.moment)] ?? HAS;
const QUARTERS = [1, 2, 3, 4, 5] as const;
const ROW =
  "grid grid-cols-[4.75rem_4.25rem_3.75rem_1fr_3.75rem] items-center border-b md:grid-cols-[8rem_5.75rem_6.5rem_1fr_6rem]";

/** A native select behind plain text, so it opens the phone's own picker. */
function Choose(p: {
  label: string;
  value: string;
  options: [value: string, text: string][];
  onChange: (value: string) => void;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <label
      className={`relative flex min-h-11 w-fit items-center gap-1.5 hover:underline has-focus-visible:outline-3 ${p.className ?? ""}`}
    >
      {p.children}
      <span aria-hidden>{p.value}</span>
      <svg aria-hidden viewBox="0 0 10 6" className="w-2 fill-current">
        <path d="M0 0h10L5 6z" />
      </svg>
      <select
        aria-label={p.label}
        value={p.value}
        onChange={(e) => p.onChange(e.target.value)}
        className="absolute inset-0 size-full bg-background text-base text-ink opacity-0"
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
      className="type-box w-13 text-score md:w-16"
    />
  );
}

function TeamRow({ side, value: s, onChange }: Props & { side: Side }) {
  const pick = s.team[side];
  const { club, name } = team(league, pick);
  const code = label(s, side);
  const hasBall = s.ball === side;
  const left = s.timeouts[side];
  const most = mostTimeouts(s);
  const where = side === "home" ? "Home" : "Away";
  const choose = (next: TeamSeason) => onChange(pickTeam(s, side, next, league));
  const [, on, off] = holds(s);
  return (
    <div
      role="group"
      aria-label={`${pick.year} ${name}`}
      className={`${ROW} h-13.5 text-ink md:last:border-b-0`}
    >
      <Choose
        label={`${where} team`}
        value={pick.code}
        options={[...season(league, pick.year).teams]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((t) => [t.code, t.name])}
        onChange={(next) => choose({ code: next, year: pick.year })}
        className="text-lg font-extrabold md:text-xl"
      >
        <span aria-hidden style={colors(pick)} className="team-block h-5.5 w-2 md:mr-1 md:w-2.5" />
      </Choose>
      <Choose
        label={`${where} team's season`}
        value={String(pick.year)}
        options={yearsOf(league, club).map((y) => [String(y), String(y)])}
        onChange={(year) => choose(inYear(league, pick, Number(year)))}
        className="tabular-nums"
      />
      <Score
        label={`${code} score`}
        value={s.score[side]}
        onChange={(score) => onChange({ ...s, score: { ...s.score, [side]: score } })}
      />
      <button
        type="button"
        aria-pressed={hasBall}
        aria-label={`${code}: ${on.toLowerCase()}`}
        title={hasBall ? undefined : `Switch to ${code}`}
        onClick={() => onChange({ ...s, ball: side })}
        className={`flex min-h-11 min-w-11 items-center gap-2 justify-self-center whitespace-nowrap max-md:justify-center md:justify-self-start ${hasBall ? "font-semibold" : "text-muted-foreground hover:text-ink"}`}
      >
        <span
          aria-hidden
          className={`rounded-full ${hasBall ? "size-5.5 border-6 border-accent" : "size-5 border-2 border-slot-border"}`}
        />
        <span aria-hidden className="max-md:hidden">
          {hasBall ? on : off}
        </span>
      </button>
      <button
        type="button"
        aria-label={`${code} timeouts left: ${left}. Press to change.`}
        onClick={() =>
          onChange({ ...s, timeouts: { ...s.timeouts, [side]: left === 0 ? most : left - 1 } })
        }
        className="flex h-11 min-w-11 items-center gap-1 max-md:justify-end"
      >
        {[0, 1, 2].slice(0, Math.max(most, left)).map((i) => (
          <span
            key={i}
            aria-hidden
            className={`h-2 w-3 border border-ink md:w-3.5 ${i < left ? "bg-ink" : ""}`}
          />
        ))}
      </button>
    </div>
  );
}

function Clock({ value: s, onChange }: Props) {
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <div className="flex gap-3.5">
      <div role="group" aria-label="Quarter" className="segments grow *:grow">
        {QUARTERS.map((q) => (
          <button
            key={q}
            type="button"
            aria-pressed={s.quarter === q}
            onClick={() => onChange(setQuarter(s, q))}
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
        className="type-box w-21.5 text-score"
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
    <section
      aria-label="Scoreboard"
      className="grid border-t-3 border-ink md:grid-cols-[1.45fr_1fr] md:gap-x-10 md:border-b md:border-b-border"
    >
      <div>
        <div aria-hidden className={`${ROW} h-8 text-[0.8125rem] text-muted-foreground`}>
          <span>Team</span>
          <span>Season</span>
          <span>Score</span>
          <span className="max-md:text-center">{holds(value)[0]}</span>
          <span className="max-md:text-right">Timeouts</span>
        </div>
        <TeamRow side="away" value={value} onChange={onChange} />
        <TeamRow side="home" value={value} onChange={onChange} />
      </div>
      <div className="flex flex-col justify-center border-border max-md:border-b pt-3 pb-1 md:border-l md:pl-10">
        <Clock value={value} onChange={onChange} />
        <div className="relative">
          <div aria-hidden className="absolute inset-0 grid grid-cols-4">
            {(value.quarter === 5 ? [] : [1, 2, 3, 4]).map((q) => (
              <span key={q} className={q > 1 ? "my-3.5 h-4 border-l border-ink" : ""} />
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
            style={
              { "--played": `${((at - start) / (end - start)) * 100}%` } as React.CSSProperties
            }
            className="timeline block"
          />
        </div>
        {value.quarter === 5 ? (
          <div className="pb-2 text-sm *:border-b-0">
            <Drive value={value} onChange={onChange} />
          </div>
        ) : (
          <div
            aria-hidden
            className="-mt-1.5 grid grid-cols-4 text-center text-[0.8125rem] text-muted-foreground"
          >
            {[1, 2, 3, 4].map((q) => (
              <span key={q} className={value.quarter === q ? "font-extrabold text-ink" : ""}>
                Q{q}
              </span>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
