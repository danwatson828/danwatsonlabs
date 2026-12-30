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
import { Choose } from "./choose";
import { Choice } from "./conditions";
import { Play } from "./field";

interface Props {
  value: Situation;
  onChange: (next: Situation) => void;
}
/** What the team with the ball is doing, and what pressing the other one does. */
const HOLDS: Record<string, [on: string, off: string]> = {
  try: ["Just scored", "Switch"],
  kickoff: ["Kicking", "Switch"],
};
const HAS: [string, string] = ["Has the ball", "Give the ball"];
const holds = (s: Situation) => HOLDS[String(s.moment)] ?? HAS;
const QUARTERS = [1, 2, 3, 4, 5] as const;
const ROW =
  "grid grid-cols-[4.875rem_4.125rem_3.5rem_1fr_2.75rem] items-center xl:grid-cols-[1fr_1fr_3.25rem_2.75rem_2.75rem]";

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
      className="type-box w-12 text-score"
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
  const [on, off] = holds(s);
  return (
    <div
      role="group"
      aria-label={`${pick.year} ${name}`}
      className={`${ROW} h-12 text-ink not-first:border-t`}
    >
      <Choose
        label={`${where} team`}
        value={pick.code}
        options={[...season(league, pick.year).teams]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((t) => [t.code, t.name])}
        onChange={(next) => choose({ code: next, year: pick.year })}
        className="text-[1.1875rem] font-bold"
      >
        <span aria-hidden style={colors(pick)} className="team-block h-5 w-2" />
      </Choose>
      <Choose
        label={`${where} team's season`}
        value={String(pick.year)}
        options={yearsOf(league, club).map((y) => [String(y), String(y)])}
        onChange={(year) => choose(inYear(league, pick, Number(year)))}
        className="text-muted-foreground tabular-nums"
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
        title={hasBall ? on : off}
        onClick={() => onChange({ ...s, ball: side })}
        className="grid size-11 place-items-center justify-self-center"
      >
        <span
          aria-hidden
          className={`size-5.5 rounded-full ${hasBall ? "border-6 border-accent" : "border-2 border-slot-border hover:border-ink"}`}
        />
      </button>
      <button
        type="button"
        aria-label={`${code} timeouts left: ${left}. Press to change.`}
        onClick={() =>
          onChange({ ...s, timeouts: { ...s.timeouts, [side]: left === 0 ? most : left - 1 } })
        }
        title="Timeouts left"
        className="flex h-11 min-w-11 items-center justify-end gap-0.75"
      >
        {[0, 1, 2].slice(0, Math.max(most, left)).map((i) => (
          <span
            key={i}
            aria-hidden
            className={`h-1.5 w-3 border border-ink ${i < left ? "bg-ink" : ""}`}
          />
        ))}
      </button>
    </div>
  );
}

const quarterText = (q: number) => (q === 5 ? "OT" : `Q${q}`);

/** On a phone the slider covers the quarters, so the row of buttons folds into a menu. */
function Quarter({ value: s, onChange }: Props) {
  return (
    <>
      <div role="group" aria-label="Quarter" className="segments grow *:grow max-xl:hidden">
        {QUARTERS.map((q) => (
          <button
            key={q}
            type="button"
            aria-pressed={s.quarter === q}
            onClick={() => onChange(setQuarter(s, q))}
          >
            <span className="sr-only">{q === 5 ? "Overtime" : `Quarter ${q}`}</span>
            <span aria-hidden>{quarterText(q)}</span>
          </button>
        ))}
      </div>
      <Choose
        label="Quarter"
        value={quarterText(s.quarter)}
        options={QUARTERS.map((q) => [quarterText(q), q === 5 ? "Overtime" : `Quarter ${q}`])}
        onChange={(text) =>
          onChange(
            setQuarter(
              s,
              QUARTERS.find((q) => quarterText(q) === text)!,
            ),
          )
        }
        className="menu-box w-14! xl:hidden"
      />
    </>
  );
}

function Clock({ value: s, onChange }: Props) {
  const [typing, setTyping] = useState<string | null>(null);
  return (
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
      className="type-box w-19 shrink-0 text-xl"
    />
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

function Timeline({ value, onChange }: Props) {
  const at = played(value);
  const [start, end] = span(value);
  const over = value.quarter === 5;
  return (
    <div>
      <div className="relative">
        <div aria-hidden className="absolute inset-0 grid grid-cols-4">
          {(over ? [] : [1, 2, 3, 4]).map((q) => (
            <span key={q} className={q > 1 ? "my-3.5 h-4 border-l border-ink" : ""} />
          ))}
        </div>
        <input
          type="range"
          aria-label={over ? "Overtime clock" : "Game clock"}
          aria-valuetext={timeText(value)}
          min={start + (over ? 5 : 60)}
          max={end - 5}
          step={5}
          value={at}
          onChange={(e) => onChange(playedTo(value, Number(e.target.value)))}
          style={{ "--played": `${((at - start) / (end - start)) * 100}%` } as React.CSSProperties}
          className="timeline block"
        />
      </div>
      {!over && (
        <div
          aria-hidden
          className="-mt-2 grid grid-cols-4 text-center text-[0.8125rem] leading-5 text-muted-foreground"
        >
          {[1, 2, 3, 4].map((q) => (
            <span key={q} className={value.quarter === q ? "font-bold text-ink" : ""}>
              Q{q}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Everything about the game but the field: teams, clock and down, in one strip. */
export function Scoreboard({ value, onChange }: Props) {
  return (
    <section
      aria-label="Scoreboard"
      className="grid border-t-2 border-ink pt-1 md:grid-cols-2 md:gap-x-10 xl:grid-cols-[21.875rem_1fr_23.75rem] xl:gap-x-7 xl:pt-2.5"
    >
      <div>
        <TeamRow side="away" value={value} onChange={onChange} />
        <TeamRow side="home" value={value} onChange={onChange} />
      </div>
      <div className="xl:contents">
        <div className="max-md:border-t max-md:pt-2 md:pt-1 xl:border-l xl:pt-0 xl:pl-7">
          <div className="grid grid-cols-[1fr_auto_auto] gap-x-2.5 xl:grid-cols-[1fr_auto]">
            <div className="max-xl:order-1 max-xl:contents xl:flex">
              <Quarter value={value} onChange={onChange} />
            </div>
            <div className="max-xl:order-3">
              <Clock value={value} onChange={onChange} />
            </div>
            <div className="max-xl:-order-1 xl:col-span-2">
              <Timeline value={value} onChange={onChange} />
            </div>
          </div>
          {value.quarter === 5 && (
            <div className="pb-1 text-sm *:border-b-0 *:py-1">
              <Drive value={value} onChange={onChange} />
            </div>
          )}
        </div>
        <Play value={value} onChange={onChange} />
      </div>
    </section>
  );
}
