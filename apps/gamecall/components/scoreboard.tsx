"use client";

import { useState, type RefObject } from "react";
import {
  clockText,
  downText,
  inYear,
  label,
  margin,
  mostTimeouts,
  moveBall,
  moveLine,
  onDowns,
  parseClock,
  pickTeam,
  season,
  setMoment,
  setQuarter,
  span,
  spotText,
  team,
  timeText,
  yearsOf,
  type Moment,
  type Side,
  type Situation,
  type TeamSeason,
} from "@dwl/gamecall-engine";
import { colors, league } from "@/lib/league";
import { Choose } from "./choose";
import { Choice } from "./conditions";
import { Field, Football } from "./field";
import { Nudge } from "./nudge";

interface Props {
  value: Situation;
  onChange: (next: Situation) => void;
}
/** The parts of the board. Each has its own controls, opened by tapping what they change. */
export type Part = "away" | "clock" | "home" | "play";
const PARTS: Part[] = ["away", "clock", "home", "play"];

const quarterText = (q: number) => (q === 5 ? "OT" : `Q${q}`);
/** What the team with the ball is doing. */
const doing = (s: Situation) =>
  s.moment === "try" ? "just scored" : s.moment === "kickoff" ? "kicks off" : "ball";

// --- The board -----------------------------------------------------------------------------------

function PartButton(p: {
  part: Part;
  name: string;
  open: Part | null;
  onOpen: (part: Part) => void;
  className: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  const on = p.open === p.part;
  return (
    <button
      type="button"
      id={`board-${p.part}`}
      aria-label={`${p.name}. Change`}
      onClick={() => p.onOpen(p.part)}
      style={p.style}
      className={`relative text-chalk transition-colors ${on ? "bg-ink-raised after:absolute after:inset-x-0 after:bottom-0 after:h-0.75 after:bg-first-down" : "hover:bg-ink-raised"} ${p.className}`}
    >
      {p.children}
    </button>
  );
}

/** As on TV: the team in its color, with its score right beside it, and a football if it has it. */
function BoardTeam({ side, s, ...open }: { side: Side; s: Situation } & Open) {
  const away = side === "away";
  const left = s.timeouts[side];
  const code = label(s, side);
  const row = away ? "" : "flex-row-reverse";
  return (
    <PartButton
      part={side}
      {...open}
      name={`${code} ${s.score[side]}, ${left} timeouts left`}
      style={colors(s.team[side])}
      className={`flex h-19 items-stretch md:h-20 ${row}`}
    >
      <span
        className={`team-block flex min-w-0 grow items-center justify-end gap-4 px-2.5 max-[359px]:px-1.5 md:px-5 ${row}`}
      >
        <span className="truncate text-base text-chalk/85 max-lg:hidden">
          {team(league, s.team[side]).name}
        </span>
        <span className={`flex flex-col gap-1.5 max-md:grow ${away ? "items-end" : "items-start"}`}>
          <span className={`flex items-center gap-1.5 md:gap-2.5 ${row}`}>
            {s.ball === side && <Football className="w-5 max-[359px]:hidden md:w-7" />}
            <span
              className={`leading-none font-bold whitespace-nowrap ${code.length > 3 ? "text-sm" : "text-xl"} md:text-3xl`}
            >
              {code}
            </span>
          </span>
          <span className="flex gap-1">
            {Array.from({ length: Math.max(mostTimeouts(s), left) }, (_, i) => (
              <span
                key={i}
                className={`h-1.25 w-3 md:w-4 ${i < left ? "bg-chalk" : "bg-chalk/30"}`}
              />
            ))}
          </span>
        </span>
      </span>
      <span className="grid w-15 shrink-0 place-items-center text-[2.375rem] leading-none font-bold tabular-nums max-[359px]:w-12 max-[359px]:text-3xl md:w-24 md:text-5xl">
        {s.score[side]}
      </span>
    </PartButton>
  );
}

interface Open {
  open: Part | null;
  onOpen: (part: Part) => void;
}

/** The game as a stadium shows it: score, clock, field and down. */
export function Board({ value: s, onChange, ...open }: Props & Open) {
  const us = label(s, s.ball);
  const play = onDowns(s.moment) ? `, ${downText(s)} at ${spotText(s)}` : "";
  return (
    <div className="mx-auto max-w-6xl md:bg-ink">
      <div className="grid grid-cols-[minmax(0,1fr)_5.75rem_minmax(0,1fr)] shadow-[0_4px_var(--ink)] mb-1 border-t max-[359px]:grid-cols-[minmax(0,1fr)_5rem_minmax(0,1fr)] border-ink-line md:grid-cols-[1fr_19rem_1fr] md:border-t-0">
        <BoardTeam side="away" s={s} {...open} />
        <PartButton
          part="clock"
          {...open}
          name={`${timeText(s)}. ${us} ${doing(s)}${play}`}
          className="border-x border-ink-line text-center"
        >
          <span className="block text-2xl leading-none font-bold tabular-nums md:text-3xl">
            {clockText(s)}
          </span>
          <span className="mt-1.5 block text-[0.9375rem] leading-none text-on-ink">
            {quarterText(s.quarter)}
            {/* A phone has the play on a bar of its own, under the field. */}
            <span className="max-md:hidden">
              {" · "}
              <strong className="font-semibold text-chalk">
                {us} {doing(s)}
              </strong>
              {play}
            </span>
          </span>
        </PartButton>
        <BoardTeam side="home" s={s} {...open} />
      </div>
      <Field value={s} onChange={onChange} />
      <PartButton
        part="play"
        {...open}
        name={`${us} ${doing(s)}${play}`}
        className="flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left md:hidden"
      >
        <span>
          <strong className="font-bold">
            {us} {doing(s)}
          </strong>
          {play}
        </span>
        <span aria-hidden className="font-semibold underline underline-offset-4">
          Change
        </span>
      </PartButton>
    </div>
  );
}

// --- The controls --------------------------------------------------------------------------------

function Row({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span aria-hidden className="w-18 shrink-0 text-[0.9375rem] text-ink md:w-16 md:text-sm">
        {name}
      </span>
      {children}
    </div>
  );
}

function Pick<T extends string | number>(p: {
  label: string;
  value: T;
  options: readonly (readonly [value: T, text: string, spoken?: string])[];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={p.label}
      className="segments min-w-0 grow bg-background *:min-w-0! *:grow *:basis-0 *:px-0! max-md:*:min-h-12!"
    >
      {p.options.map(([value, text, spoken]) => (
        <button
          key={value}
          type="button"
          aria-label={spoken}
          aria-pressed={p.value === value}
          onClick={() => p.onChange(value)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

const TYPED = "h-full w-full min-w-0 bg-transparent text-center text-xl font-bold tabular-nums";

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
      className={TYPED}
    />
  );
}

function TeamControls({ side, value: s, onChange }: Props & { side: Side }) {
  const pick = s.team[side];
  const { club } = team(league, pick);
  const code = label(s, side);
  const where = side === "home" ? "Home" : "Away";
  const choose = (next: TeamSeason) => onChange(pickTeam(s, side, next, league));
  const score = (to: number) =>
    onChange({ ...s, score: { ...s.score, [side]: Math.min(Math.max(to, 0), 99) } });
  // Nobody can have 1 point, so the buttons step over it.
  const step = (by: -1 | 1) => score(s.score[side] + by === 1 ? 1 + by : s.score[side] + by);
  const most = mostTimeouts(s);
  return (
    <>
      <Row name="Team">
        <Choose
          label={`${where} team`}
          value={pick.code}
          options={[...season(league, pick.year).teams]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((t) => [t.code, t.name])}
          onChange={(next) => choose({ code: next, year: pick.year })}
          className="menu-box grow text-lg md:text-base"
        >
          <span aria-hidden style={colors(pick)} className="team-block h-5 w-2" />
        </Choose>
        <Choose
          label={`${where} team's season`}
          value={String(pick.year)}
          options={yearsOf(league, club).map((y) => [String(y), String(y)])}
          onChange={(year) => choose(inYear(league, pick, Number(year)))}
          className="menu-box grow tabular-nums"
        />
      </Row>
      <Row name="Score">
        <Nudge
          text={<Score label={`${code} score`} value={s.score[side]} onChange={score} />}
          less={`${code}: one point fewer`}
          more={`${code}: one point more`}
          onStep={step}
        />
        {[3, 7].map((points) => (
          <button
            key={points}
            type="button"
            aria-label={`${code}: add ${points}`}
            onClick={() => score(s.score[side] + points)}
            className="h-12 w-12 shrink-0 border border-slot-border font-semibold text-ink active:bg-slot md:hidden"
          >
            +{points}
          </button>
        ))}
      </Row>
      <Row name="Timeouts">
        <Pick
          label={`${code} timeouts left`}
          value={s.timeouts[side]}
          options={Array.from({ length: most + 1 }, (_, i) => [i, String(i)] as const)}
          onChange={(n) => onChange({ ...s, timeouts: { ...s.timeouts, [side]: n } })}
        />
      </Row>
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
      className={TYPED}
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

const QUARTERS = [1, 2, 3, 4, 5] as const;

function ClockControls({ value: s, onChange }: Props) {
  const [start, end] = span(s);
  const most = s.quarter === 5 ? end - start : 900;
  const left = s.minutes * 60 + s.seconds;
  // A half can start at 15:00. Overtime's kickoff takes a few seconds off first.
  const top = s.quarter === 5 ? most - 5 : most;
  const setLeft = (to: number) => {
    const at = Math.min(Math.max(to, 1), top);
    onChange({ ...s, minutes: Math.floor(at / 60), seconds: at % 60 });
  };
  // Seconds matter at the end of a half and not before it. Steps land on round times.
  const step = (by: -1 | 1) => {
    const size = left < 120 || (left === 120 && by < 0) ? 5 : 30;
    setLeft(by > 0 ? (Math.floor(left / size) + 1) * size : (Math.ceil(left / size) - 1) * size);
  };
  return (
    <>
      <Row name="Quarter">
        <Pick
          label="Quarter"
          value={s.quarter}
          options={QUARTERS.map(
            (q) => [q, quarterText(q), q === 5 ? "Overtime" : `Quarter ${q}`] as const,
          )}
          onChange={(q) => onChange(setQuarter(s, q))}
        />
      </Row>
      <Row name="Time left">
        <Nudge
          text={<Clock value={s} onChange={onChange} />}
          less="Less time left"
          more="More time left"
          onStep={step}
        />
      </Row>
      <input
        type="range"
        aria-label={s.quarter === 5 ? "Overtime clock" : "Quarter clock"}
        aria-valuetext={timeText(s)}
        min={5}
        max={top}
        step={5}
        value={left}
        onChange={(e) => setLeft(Number(e.target.value))}
        style={{ "--along": `${(left / most) * 100}%` } as React.CSSProperties}
        className="slider"
      />
      {s.quarter === 5 && (
        <div className="text-sm *:border-b-0 *:py-1">
          <Drive value={s} onChange={onChange} />
        </div>
      )}
    </>
  );
}

const MOMENTS: readonly (readonly [Moment, string, string])[] = [
  [1, "1st", "First down"],
  [2, "2nd", "Second down"],
  [3, "3rd", "Third down"],
  [4, "4th", "Fourth down"],
  ["try", "TD", "After a touchdown"],
  ["kickoff", "Kick", "Kickoff"],
];

function PlayControls({ value: s, onChange }: Props) {
  const moments = MOMENTS.filter(([m]) => s.quarter < 5 || m === 4 || m === "try");
  return (
    <>
      <Row name={s.moment === "try" ? "Scored" : s.moment === "kickoff" ? "Kicking" : "Ball"}>
        <Pick<Side>
          label="Who has the ball"
          value={s.ball}
          options={[
            ["away", label(s, "away")],
            ["home", label(s, "home")],
          ]}
          onChange={(ball) => onChange({ ...s, ball })}
        />
      </Row>
      <Row name="Down">
        <Pick
          label="What's next"
          value={s.moment}
          options={moments}
          onChange={(m) => onChange(setMoment(s, m))}
        />
      </Row>
      {onDowns(s.moment) ? (
        <>
          <Row name="Spot">
            <Nudge
              text={<span className="block first-letter:uppercase">{spotText(s)}</span>}
              less="Move the ball back a yard"
              more="Move the ball up a yard"
              onStep={(by) => onChange(moveBall(s, s.yardsToGoal - by))}
            />
          </Row>
          <Row name="To go">
            <Nudge
              text={
                s.yardsToGo === s.yardsToGoal ? `Goal, from the ${s.yardsToGo}` : `${s.yardsToGo}`
              }
              less="One yard fewer to go"
              more="One yard more to go"
              onStep={(by) => onChange(moveLine(s, s.yardsToGo + by))}
            />
          </Row>
        </>
      ) : (
        <p className="py-2 text-sm">
          {s.moment === "try"
            ? "The touchdown's 6 points are already in the score."
            : `${label(s, s.ball)} kicks off.`}
        </p>
      )}
    </>
  );
}

/**
 * The controls for each part of the board. With room they're all out, under the field. On a phone
 * one part at a time comes up from the bottom, and the board above it stays in view and in use.
 */
export function Controls({
  value,
  onChange,
  open,
  onOpen,
  onDone,
  panel,
  brief,
}: Props &
  Open & { onDone: () => void; panel: RefObject<HTMLDivElement | null>; brief: React.ReactNode }) {
  const name: Record<Part, string> = {
    away: label(value, "away"),
    clock: "Clock",
    home: label(value, "home"),
    play: "Play",
  };
  const body: Record<Part, React.ReactNode> = {
    away: <TeamControls side="away" value={value} onChange={onChange} />,
    clock: <ClockControls value={value} onChange={onChange} />,
    home: <TeamControls side="home" value={value} onChange={onChange} />,
    play: <PlayControls value={value} onChange={onChange} />,
  };
  return (
    <div
      ref={panel}
      onKeyDown={(e) => e.key === "Escape" && open && onDone()}
      className={`bg-background md:border-b md:bg-panel ${open ? "rise max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:border-t max-md:border-ink max-md:shadow-panel" : "max-md:hidden"}`}
    >
      <div role="group" aria-label="What to change" className="flex border-b md:hidden">
        {PARTS.map((part) => (
          <button
            key={part}
            type="button"
            aria-pressed={open === part}
            onClick={() => onOpen(part)}
            className={`min-h-12 grow basis-0 font-semibold ${open === part ? "text-ink shadow-[inset_0_-3px_var(--ink)]" : "text-muted-foreground"}`}
          >
            {name[part]}
          </button>
        ))}
      </div>
      <div className="mx-auto max-w-6xl gap-x-7 gap-y-5 px-4 py-3 md:grid md:grid-cols-2 md:py-4 xl:grid-cols-[1fr_1fr_1fr_1.3fr]">
        {PARTS.map((part) => (
          <section
            key={part}
            id={`controls-${part}`}
            tabIndex={-1}
            aria-label={name[part]}
            className={`space-y-2 outline-none max-md:min-h-54 ${open === part ? "" : "max-md:hidden"}`}
          >
            {body[part]}
          </section>
        ))}
      </div>
      <div className="flex items-center justify-between gap-3 border-t bg-accent-soft px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:hidden">
        <div className="min-w-0">{brief}</div>
        <button
          type="button"
          onClick={onDone}
          className="h-12 shrink-0 bg-accent px-6 font-bold text-accent-foreground"
        >
          Done
        </button>
      </div>
    </div>
  );
}
