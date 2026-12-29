"use client";

import { useState } from "react";
import {
  addPoints,
  clockText,
  parseClock,
  pickTeam,
  played,
  playedTo,
  team,
  type Side,
  type Situation,
} from "@dwl/gamecall-engine";
import { colors, league } from "@/lib/league";

interface Props {
  value: Situation;
  onChange: (next: Situation) => void;
}
const QUARTERS = [1, 2, 3, 4] as const;
const BY_NAME = [...league.teams].sort((a, b) => a.name.localeCompare(b.name));

function TeamBlock({ side, value: s, onChange }: Props & { side: Side }) {
  const code = s.team[side];
  const hasBall = s.ball === side;
  const left = s.timeouts[side];
  const set = (points: number) => onChange({ ...s, score: { ...s.score, [side]: points } });
  return (
    <div
      role="group"
      aria-label={team(league, code).name}
      style={colors(team(league, code))}
      className="team-block flex min-w-0 flex-col items-center gap-1 px-1 pt-2 pb-4 transition-colors sm:px-4"
    >
      <label className="relative flex items-center gap-1.5 rounded-md px-2 py-1 font-display text-2xl leading-none font-bold tracking-wide hover:bg-white/10 has-focus-visible:outline-3 sm:text-3xl">
        <span aria-hidden>{code}</span>
        <svg aria-hidden viewBox="0 0 10 6" className="w-2.5 fill-current opacity-80">
          <path d="M0 0h10L5 6z" />
        </svg>
        <select
          aria-label={side === "home" ? "Home team" : "Away team"}
          value={code}
          onChange={(e) => onChange(pickTeam(s, side, e.target.value, league))}
          className="absolute inset-0 size-full bg-panel text-base text-ink opacity-0"
        >
          {BY_NAME.map((t) => (
            <option key={t.code} value={t.code}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <input
        aria-label={`${code} score`}
        inputMode="numeric"
        value={s.score[side]}
        onFocus={(e) => e.target.select()}
        onChange={(e) => set(Number(e.target.value.replace(/\D/g, "").slice(-2)))}
        className="w-full bg-transparent text-center font-display text-score font-bold tabular-nums"
      />
      <div className="flex gap-1">
        {[-1, 3, 7].map((points) => (
          <button
            key={points}
            type="button"
            aria-label={`${points < 0 ? "Take 1 from" : `Add ${points} to`} ${code}`}
            onClick={() => onChange(addPoints(s, side, points))}
            className="h-9 min-w-8 rounded-md bg-black/25 px-1.5 font-display text-base font-semibold tabular-nums transition hover:bg-black/40 active:scale-95 sm:min-w-11"
          >
            {points < 0 ? "−1" : `+${points}`}
          </button>
        ))}
      </div>
      <div className="mt-1 flex w-full flex-wrap items-center justify-center gap-x-3 gap-y-1">
        <button
          type="button"
          aria-pressed={hasBall}
          onClick={() => onChange({ ...s, ball: side })}
          className={`h-8 rounded-full px-3 text-sm font-semibold transition active:scale-95 ${hasBall ? "bg-accent text-accent-foreground" : "bg-black/25 hover:bg-black/40"}`}
        >
          {hasBall ? "Has the ball" : "Give ball"}
        </button>
        <button
          type="button"
          aria-label={`${code} timeouts left: ${left}. Press to change.`}
          onClick={() =>
            onChange({ ...s, timeouts: { ...s.timeouts, [side]: left === 0 ? 3 : left - 1 } })
          }
          className="flex h-8 items-center gap-1 rounded-md px-1.5 text-sm hover:bg-white/10"
        >
          <span aria-hidden className="mr-0.5">
            <span className="sm:hidden">TO</span>
            <span className="max-sm:hidden">Timeouts</span>
          </span>
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              aria-hidden
              className={`h-1.5 w-3.5 rounded-full border border-chalk ${i < left ? "bg-chalk" : "opacity-60"}`}
            />
          ))}
        </button>
      </div>
    </div>
  );
}

function Clock({ value: s, onChange }: Props) {
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <div className="flex min-w-0 flex-col items-center justify-center gap-3 bg-panel px-1">
      <div role="group" aria-label="Quarter" className="grid grid-cols-2 gap-1 sm:grid-cols-4">
        {QUARTERS.map((q) => (
          <button
            key={q}
            type="button"
            aria-pressed={s.quarter === q}
            onClick={() => onChange({ ...s, quarter: q })}
            className={`h-9 w-11 rounded-md font-display text-base font-semibold transition active:scale-95 ${s.quarter === q ? "bg-accent text-accent-foreground" : "bg-slot text-ink hover:bg-slot-stripe"}`}
          >
            <span className="sr-only">Quarter {q}</span>
            <span aria-hidden>Q{q}</span>
          </button>
        ))}
      </div>
      <input
        aria-label="Time left in the quarter"
        value={typing ?? clockText(s)}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          setTyping(e.target.value);
          const clock = parseClock(e.target.value);
          if (clock) onChange({ ...s, ...clock });
        }}
        onBlur={() => setTyping(null)}
        className="w-full bg-transparent text-center font-display text-clock font-semibold text-accent tabular-nums"
      />
    </div>
  );
}

export function Scoreboard({ value, onChange }: Props) {
  const at = played(value);
  return (
    <section aria-label="Scoreboard">
      <div className="grid grid-cols-[1fr_6.25rem_1fr] overflow-hidden rounded-card sm:grid-cols-[1fr_14rem_1fr]">
        <TeamBlock side="away" value={value} onChange={onChange} />
        <Clock value={value} onChange={onChange} />
        <TeamBlock side="home" value={value} onChange={onChange} />
      </div>
      <div className="relative mt-1">
        <div aria-hidden className="absolute inset-0 grid grid-cols-4">
          {QUARTERS.map((q) => (
            <span key={q} className={q > 1 ? "my-2.5 border-l-2 border-slot-border" : ""} />
          ))}
        </div>
        <input
          type="range"
          aria-label="Game clock"
          aria-valuetext={`${clockText(value)} left in quarter ${value.quarter}`}
          min={60}
          max={3595}
          step={5}
          value={at}
          onChange={(e) => onChange(playedTo(value, Number(e.target.value)))}
          style={{ "--played": `${(at / 3600) * 100}%` } as React.CSSProperties}
          className="timeline block"
        />
      </div>
    </section>
  );
}
