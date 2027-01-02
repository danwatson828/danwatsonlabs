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
  parseDigits,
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
import { Nudge, Step } from "./nudge";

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
  /** Spoken after what the button shows. */
  also?: string;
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
      onClick={() => p.onOpen(p.part)}
      style={p.style}
      className={`relative text-chalk transition-colors ${on ? "bg-ink-raised after:absolute after:inset-x-0 after:bottom-0 after:h-0.75 after:bg-first-down" : "hover:bg-ink-raised"} ${p.className}`}
    >
      {p.children}
      <span className="sr-only left-0">{p.also}. Change</span>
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
      also={`, ${left} timeout${left === 1 ? "" : "s"} left`}
      style={colors(s.team[side])}
      className={`flex h-19 items-stretch ${row}`}
    >
      <span
        className={`team-block flex min-w-0 grow items-center justify-center px-2.5 max-[359px]:px-1.5 ${row}`}
      >
        <span className="flex flex-col items-center gap-1.5">
          <span className={`flex items-center gap-1.5 ${row}`}>
            {s.ball === side && <Football className="w-5 max-[359px]:hidden" />}
            <span
              className={`leading-none font-bold whitespace-nowrap ${code.length > 3 ? "text-sm" : "text-xl"}`}
            >
              {code}
            </span>{" "}
          </span>
          <span className="flex gap-1">
            {Array.from({ length: Math.max(mostTimeouts(s), left) }, (_, i) => (
              <span key={i} className={`h-1.25 w-3 ${i < left ? "bg-chalk" : "bg-chalk/30"}`} />
            ))}
          </span>
        </span>
      </span>
      <span className="grid w-15 shrink-0 place-items-center text-[2.375rem] leading-none font-bold tabular-nums max-[359px]:w-12 max-[359px]:text-3xl">
        {s.score[side]}
      </span>
    </PartButton>
  );
}

interface Open {
  open: Part | null;
  onOpen: (part: Part) => void;
}

/**
 * The game as a stadium shows it: score, clock, field and down. On a phone, tapping a part opens its
 * controls. With room, everything is changed right on the board.
 */
export function Board({ value: s, onChange, ...open }: Props & Open) {
  const us = label(s, s.ball);
  const play = onDowns(s.moment) ? `, ${downText(s)} at ${spotText(s)}` : "";
  return (
    <div className="mx-auto max-w-6xl">
      <LiveBoard value={s} onChange={onChange} />
      <div className="mb-1 grid grid-cols-[minmax(0,1fr)_5.75rem_minmax(0,1fr)] border-t border-ink-line shadow-[0_4px_var(--ink)] max-[359px]:grid-cols-[minmax(0,1fr)_5rem_minmax(0,1fr)] md:hidden">
        <BoardTeam side="away" s={s} {...open} />
        <PartButton part="clock" {...open} className="border-x border-ink-line text-center">
          <span className="block text-2xl leading-none font-bold tabular-nums">{clockText(s)}</span>{" "}
          <span className="mt-1.5 block text-[0.9375rem] leading-none whitespace-nowrap text-on-ink">
            {quarterText(s.quarter)}
          </span>
        </PartButton>
        <BoardTeam side="home" s={s} {...open} />
      </div>
      <Field value={s} onChange={onChange} />
      <PartButton
        part="play"
        {...open}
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
      <div className="py-2.5 text-center text-sm text-muted-foreground max-md:hidden">
        {s.quarter === 5 && (
          <div className="mx-auto max-w-3xl text-base text-ink *:border-b-0 *:py-1">
            <Drive value={s} onChange={onChange} />
          </div>
        )}
        <p>
          Change anything on the scoreboard.
          {onDowns(s.moment) && " Drag the ball or the yellow line on the field."}
        </p>
      </div>
    </div>
  );
}

// --- The controls --------------------------------------------------------------------------------

function Row({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span aria-hidden className="w-18 shrink-0 text-[0.9375rem] text-ink">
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
      className="segments min-w-0 grow bg-background *:min-w-0! *:grow *:basis-0 *:px-0! *:min-h-12!"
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

const TYPED = "h-full w-full min-w-0 bg-transparent text-center font-bold tabular-nums";

function Score({
  label,
  value,
  onChange,
  className = "text-xl",
}: {
  label: string;
  value: number;
  onChange: (score: number) => void;
  className?: string;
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
      className={`${TYPED} ${className}`}
    />
  );
}

const teamsOf = (year: number): [string, string][] =>
  [...season(league, year).teams]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((t) => [t.code, t.name]);

/** Sets a team's score, or moves it a point. */
function scoring(s: Situation, side: Side, onChange: Props["onChange"]) {
  const set = (to: number) =>
    onChange({ ...s, score: { ...s.score, [side]: Math.min(Math.max(to, 0), 99) } });
  // Nobody can have 1 point, so the buttons step over it.
  const step = (by: -1 | 1) => set(s.score[side] + by === 1 ? 1 + by : s.score[side] + by);
  return { set, step };
}

function TeamControls({ side, value: s, onChange }: Props & { side: Side }) {
  const pick = s.team[side];
  const { club } = team(league, pick);
  const code = label(s, side);
  const where = side === "home" ? "Home" : "Away";
  const choose = (next: TeamSeason) => onChange(pickTeam(s, side, next, league));
  const { set: score, step } = scoring(s, side, onChange);
  const most = mostTimeouts(s);
  return (
    <>
      <Row name="Team">
        <Choose
          label={`${where} team`}
          value={pick.code}
          options={teamsOf(pick.year)}
          onChange={(next) => choose({ code: next, year: pick.year })}
          className="menu-box grow text-lg"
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
            className="h-12 w-12 shrink-0 border border-slot-border font-semibold text-ink active:bg-slot"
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

function Clock({ value: s, onChange, className = "text-xl" }: Props & { className?: string }) {
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <input
      aria-label={`Time left in ${s.quarter === 5 ? "overtime" : "the quarter"}`}
      inputMode="numeric"
      autoComplete="off"
      value={typing ?? clockText(s)}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        setTyping(e.target.value);
        const clock = parseClock(e.target.value);
        if (clock) onChange({ ...s, ...clock });
      }}
      onBlur={() => {
        // Digits alone wait until the box is left: 8 could be the start of 8:30.
        const clock = typing === null ? null : parseDigits(typing);
        if (clock) onChange({ ...s, ...clock });
        setTyping(null);
      }}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      className={`${TYPED} ${className}`}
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

/** Sets the time left in the quarter, in seconds, or moves it a step. */
function timing(s: Situation, onChange: Props["onChange"]) {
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
  return { left, most, top, setLeft, step };
}

function ClockControls({ value: s, onChange }: Props) {
  const { left, most, top, setLeft, step } = timing(s, onChange);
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

const momentsIn = (s: Situation) =>
  MOMENTS.filter(([m]) => s.quarter < 5 || m === 4 || m === "try");

function PlayControls({ value: s, onChange }: Props) {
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
          options={momentsIn(s)}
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

// --- The board with room: every number on it is its own control ----------------------------------

const ON_BOARD = "min-h-8! min-w-0 hover:bg-ink-raised hover:no-underline";

/** Two small arrows beside a number. */
function Arrows(p: { less: string; more: string; onStep: (by: -1 | 1) => void }) {
  const each =
    "grid w-7 grow justify-items-center text-on-ink hover:bg-ink-raised hover:text-chalk";
  return (
    <span className="flex shrink-0 flex-col self-stretch">
      <Step label={p.more} onStep={() => p.onStep(1)} className={`${each} items-end pb-1.5`}>
        <svg aria-hidden viewBox="0 0 10 6" className="w-2.5 fill-current">
          <path d="M0 6h10L5 0z" />
        </svg>
      </Step>
      <Step label={p.less} onStep={() => p.onStep(-1)} className={`${each} items-start pt-1.5`}>
        <svg aria-hidden viewBox="0 0 10 6" className="w-2.5 fill-current">
          <path d="M0 0h10L5 6z" />
        </svg>
      </Step>
    </span>
  );
}

function LiveTeam({ side, value: s, onChange }: Props & { side: Side }) {
  const pick = s.team[side];
  const code = label(s, side);
  const has = s.ball === side;
  const left = s.timeouts[side];
  const row = side === "away" ? "" : "flex-row-reverse";
  const { set, step } = scoring(s, side, onChange);
  return (
    <div role="group" aria-label={code} className={`flex h-20 ${row}`}>
      <div
        style={colors(pick)}
        className="team-block flex min-w-0 grow flex-col items-center justify-center"
      >
        <div className={`flex items-center ${row}`}>
          <button
            type="button"
            aria-label={`${code} has the ball`}
            aria-pressed={has}
            title={has ? undefined : `Give ${code} the ball`}
            onClick={() => onChange({ ...s, ball: side })}
            className={`grid h-11 w-9 place-items-center ${has ? "" : "opacity-35 hover:opacity-100"}`}
          >
            <Football className="w-6" />
          </button>
          <Choose
            label={side === "home" ? "Home team" : "Away team"}
            value={pick.code}
            text={code}
            options={teamsOf(pick.year)}
            onChange={(next) =>
              onChange(pickTeam(s, side, { code: next, year: pick.year }, league))
            }
            className={`px-1 leading-none font-bold whitespace-nowrap ${code.length > 3 ? "text-base lg:text-xl" : "text-2xl lg:text-3xl"}`}
          />
        </div>
        <div role="group" aria-label={`${code} timeouts left: ${left}`} className="flex">
          {Array.from({ length: Math.max(mostTimeouts(s), left) }, (_, i) => {
            // The last one left is used up by a press; any other press sets how many are left.
            const to = i + 1 === left ? i : i + 1;
            return (
              <button
                key={i}
                type="button"
                aria-label={`Leave ${code} ${to} timeout${to === 1 ? "" : "s"}`}
                title="Timeouts left"
                onClick={() => onChange({ ...s, timeouts: { ...s.timeouts, [side]: to } })}
                className="group grid h-6 w-6 place-items-center"
              >
                <span
                  className={`h-1.25 w-5 ${i < left ? "bg-chalk" : "bg-chalk/30 group-hover:bg-chalk/70"}`}
                />
              </button>
            );
          })}
        </div>
      </div>
      <div className={`flex shrink-0 items-center ${row}`}>
        <span className="h-full w-17 hover:bg-ink-raised lg:w-20">
          <Score
            label={`${code} score`}
            value={s.score[side]}
            onChange={set}
            className="text-4xl lg:text-5xl"
          />
        </span>
        <Arrows less={`${code}: one point fewer`} more={`${code}: one point more`} onStep={step} />
      </div>
    </div>
  );
}

const range = (from: number, to: number) =>
  Array.from({ length: Math.max(to - from + 1, 0) }, (_, i) => from + i);
const MOST_TO_GO = 30;

function LivePlay({ value: s, onChange }: Props) {
  const goal = s.yardsToGo === s.yardsToGoal;
  const down = MOMENTS.find(([m]) => m === s.moment)!;
  const distances = range(1, Math.min(s.yardsToGoal, Math.max(MOST_TO_GO, s.yardsToGo)));
  if (goal && !distances.includes(s.yardsToGo)) distances.push(s.yardsToGo);
  return (
    <div className="flex items-center justify-center whitespace-nowrap text-on-ink *:not-[span]:px-1.5 *:not-[span]:font-semibold *:not-[span]:text-chalk">
      <Choose
        label="Down"
        value={String(s.moment)}
        text={
          s.moment === "try" ? "After a touchdown" : s.moment === "kickoff" ? "Kickoff" : down[1]
        }
        options={momentsIn(s).map(([m, , spoken]) => [String(m), spoken])}
        onChange={(v) => onChange(setMoment(s, MOMENTS.find(([m]) => String(m) === v)![0]))}
        className={ON_BOARD}
      />
      {onDowns(s.moment) && (
        <>
          <span>and</span>
          <Choose
            label="Yards to go"
            value={String(s.yardsToGo)}
            text={goal ? "goal" : String(s.yardsToGo)}
            options={distances.map((y) => [String(y), y === s.yardsToGoal ? "Goal" : String(y)])}
            onChange={(v) => onChange(moveLine(s, Number(v)))}
            className={ON_BOARD}
          />
          <span>at</span>
          <Choose
            label="Ball on"
            value={String(s.yardsToGoal)}
            text={spotText(s)}
            options={range(1, 99)
              .reverse()
              .map((y) => [String(y), spotText(s, y)])}
            onChange={(v) => onChange(moveBall(s, Number(v)))}
            className={ON_BOARD}
          />
        </>
      )}
    </div>
  );
}

function LiveBoard({ value: s, onChange }: Props) {
  const { step } = timing(s, onChange);
  return (
    <div className="mx-auto grid w-fit grid-cols-[13rem_20rem_13rem] bg-ink text-chalk max-md:hidden lg:grid-cols-[17rem_21rem_17rem]">
      <LiveTeam side="away" value={s} onChange={onChange} />
      <div className="flex h-20 flex-col justify-center border-x border-ink-line">
        <div className="flex h-12 shrink-0 items-center justify-center">
          <Choose
            label="Quarter"
            value={String(s.quarter)}
            text={quarterText(s.quarter)}
            options={QUARTERS.map((q) => [String(q), q === 5 ? "Overtime" : `Quarter ${q}`])}
            onChange={(q) => onChange(setQuarter(s, Number(q) as (typeof QUARTERS)[number]))}
            className={`${ON_BOARD} px-2 text-lg font-semibold`}
          />
          <span className="h-full w-26 hover:bg-ink-raised">
            <Clock value={s} onChange={onChange} className="text-3xl" />
          </span>
          <Arrows less="Less time left" more="More time left" onStep={step} />
        </div>
        <LivePlay value={s} onChange={onChange} />
      </div>
      <LiveTeam side="home" value={s} onChange={onChange} />
    </div>
  );
}

/**
 * A phone's controls. One part of the board at a time comes up from the bottom, and the board above
 * it stays in view and in use.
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
      className={`md:hidden ${open ? "rise fixed inset-x-0 bottom-0 z-30 border-t border-ink bg-background shadow-panel" : "hidden"}`}
    >
      <div role="group" aria-label="What to change" className="flex border-b">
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
      <div className="px-4 py-3">
        {PARTS.map((part) => (
          <section
            key={part}
            id={`controls-${part}`}
            tabIndex={-1}
            aria-label={name[part]}
            className={`min-h-54 space-y-2 outline-none ${open === part ? "" : "hidden"}`}
          >
            {body[part]}
          </section>
        ))}
      </div>
      <div className="flex items-center justify-between gap-3 border-t bg-accent-soft px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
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
