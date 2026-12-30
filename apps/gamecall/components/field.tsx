"use client";

import { useMemo, useRef } from "react";
import {
  downText,
  fewestToGo,
  label,
  moveBall,
  moveLine,
  onDowns,
  other,
  setMoment,
  spotText,
  yards,
  type Moment,
  type Next,
  type Side,
  type Situation,
} from "@dwl/gamecall-engine";
import { colors } from "@/lib/league";
import { Choose } from "./choose";

/** Where a name still fits beside its marker on a phone, in yards from the left goal line. */
const ROOM = { ball: [28, 85], line: 60 } as const;

const at = (yard: number) => ({ left: `${yard}%` });

/** Ticks like a ruler's: every 10 yards, and every 5 where there's room. */
function Lines() {
  return (
    <div aria-hidden>
      {Array.from({ length: 21 }, (_, i) => i * 5).map((yard) => (
        <span
          key={yard}
          className={`absolute bottom-0 w-px bg-slot-border ${yard % 10 ? "h-2 max-sm:hidden" : "h-3.5"}`}
          style={at(yard)}
        />
      ))}
    </div>
  );
}

function EndZone({ s, side }: { s: Situation; side: Side }) {
  return (
    <span
      aria-hidden
      style={colors(s.team[side])}
      className="team-block grid w-8 shrink-0 place-items-center text-xs font-bold sm:w-10 sm:text-sm"
    >
      {s.team[side].code}
    </span>
  );
}

/** Where the ball could be after the chosen option: stronger where it's more likely. */
function Landing({ next }: { next: Next }) {
  const shading = useMemo(() => {
    const chance = Array.from({ length: 101 }, (_, yard) =>
      next.spots.reduce(
        (sum, spot) =>
          sum + spot.chance * Math.exp(-0.5 * ((100 - yard - spot.yardsToGoal) / 1.6) ** 2),
        0,
      ),
    );
    const most = Math.max(...chance);
    const stops = chance.map((c, yard) => {
      const strength = c / most > 0.04 ? Math.round(6 + 44 * (c / most)) : 0;
      return `color-mix(in srgb, var(--accent) ${strength}%, transparent) ${yard}%`;
    });
    return `linear-gradient(90deg, ${stops.join(", ")})`;
  }, [next]);
  return <div aria-hidden className="fade-in absolute inset-0" style={{ background: shading }} />;
}

const MOMENTS: [Moment, string][] = [
  [1, "1st"],
  [2, "2nd"],
  [3, "3rd"],
  [4, "4th"],
  ["try", "After a TD"],
  ["kickoff", "Kickoff"],
];

const STEP: Record<string, number> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
  PageUp: 10,
  PageDown: -10,
};

interface Props {
  value: Situation;
  onChange: (next: Situation) => void;
}

/** Yards from the left goal line. The two is run from the 2, and kickoffs leave from the 35. */
const ballAt = (s: Situation) =>
  onDowns(s.moment) ? 100 - s.yardsToGoal : s.moment === "try" ? 98 : 35;

/** The down, the spot and the distance. On a phone the downs fold into a menu. */
export function Play({ value: s, onChange }: Props) {
  const live = onDowns(s.moment);
  const ball = ballAt(s);
  const moments = MOMENTS.filter(([m]) => s.quarter < 5 || m === 4 || m === "try");
  const [down, ...rest] = downText(s).split(" ");
  return (
    <div className="flex gap-1.5 max-[359px]:flex-wrap max-xl:mt-1.5 xl:flex-col xl:gap-2 xl:border-l xl:pl-7">
      <div
        role="group"
        aria-label="What's next"
        className="segments text-sm max-xl:hidden *:grow *:px-1"
      >
        {moments.map(([moment, text]) => (
          <button
            key={moment}
            type="button"
            aria-pressed={s.moment === moment}
            onClick={() => onChange(setMoment(s, moment))}
          >
            {text}
          </button>
        ))}
      </div>
      <Choose
        label="What's next"
        value={moments.find(([m]) => m === s.moment)![1]}
        options={moments.map(([, text]) => [text, text])}
        onChange={(text) => onChange(setMoment(s, moments.find(([, t]) => t === text)![0]))}
        className="menu-box shrink-0 px-2.5 xl:hidden"
      />
      {live ? (
        <div className="grid grow grid-cols-[1.2fr_1fr] max-[359px]:basis-full gap-1.5 xl:grow-0 xl:grid-cols-[1fr_1.1fr] xl:gap-2">
          <Nudge
            text={<span className="block first-letter:uppercase">{spotText(s)}</span>}
            less="Move the ball back a yard"
            more="Move the ball up a yard"
            onStep={(by) => onChange(moveBall(s, 100 - (ball + by)))}
          />
          <Nudge
            text={
              <>
                <span className="max-xl:sr-only">{down} </span>
                <span className={rest[1] === "goal" ? "max-xl:sr-only" : ""}>{rest[0]} </span>
                {rest[1]}
              </>
            }
            less="One yard fewer to go"
            more="One yard more to go"
            onStep={(by) => onChange(moveLine(s, s.yardsToGo + by))}
          />
        </div>
      ) : (
        <p className="flex min-h-11 items-center text-sm">
          {s.moment === "try"
            ? "The touchdown's 6 points are already in the score."
            : `${label(s, s.ball)} kicks off. Pick the kicking team on the scoreboard.`}
        </p>
      )}
    </div>
  );
}

export function Field({ value: s, onChange, next }: Props & { next: Next | null }) {
  const turf = useRef<HTMLDivElement>(null);
  const drag = useRef<{ grip: "ball" | "line"; from: number; offset: number; moved: boolean }>(
    undefined,
  );
  const live = onDowns(s.moment);
  const ball = ballAt(s);
  const first = ball + s.yardsToGo;

  const yardAt = (e: React.PointerEvent) => {
    const { left, width } = turf.current!.getBoundingClientRect();
    return ((e.clientX - left) / width) * 100;
  };
  const place = (grip: "ball" | "line", yard: number) =>
    onChange(grip === "ball" ? moveBall(s, 100 - yard) : moveLine(s, yard - ball));

  function down(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || !live) return;
    const grip = (e.target as Element).closest("[data-grip=line]") ? "line" : "ball";
    const yard = yardAt(e);
    const target = grip === "line" ? first : ball;
    // Grabbed close by, it keeps its distance from the finger. From farther off, it comes over.
    const offset = grip === "line" || Math.abs(target - yard) < 9 ? target - yard : 0;
    drag.current = { grip, from: e.clientX, offset, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.abs(e.clientX - d.from) < 3) return;
    d.moved = true;
    place(d.grip, yardAt(e) + d.offset);
  }
  function up(e: React.PointerEvent) {
    const d = drag.current;
    drag.current = undefined;
    // A tap somewhere else on the field puts the ball there.
    if (d && !d.moved && d.grip === "ball" && d.offset === 0) place("ball", yardAt(e));
  }
  const keys = (grip: "ball" | "line") => (e: React.KeyboardEvent) => {
    const step = STEP[e.key];
    if (!step) return;
    e.preventDefault();
    place(grip, (grip === "ball" ? ball : first) + step);
  };

  return (
    <section aria-label="Field" className="border-b-2 border-ink">
      <div
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => (drag.current = undefined)}
        className={`relative flex touch-pan-y pt-9 pb-6.5 text-[0.8125rem] leading-5 select-none ${live ? "cursor-grab" : ""}`}
      >
        <EndZone s={s} side={s.ball} />
        <div ref={turf} className="relative h-7.5 grow border-b border-ink">
          <Lines />
          {next && <Landing next={next} />}
          <div aria-hidden className="text-muted-foreground tabular-nums">
            {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((yard) => (
              <span
                key={yard}
                style={at(yard)}
                className="absolute top-full mt-0.5 -translate-x-1/2"
              >
                {50 - Math.abs(50 - yard)}
              </span>
            ))}
          </div>
          <span
            aria-hidden
            style={at(ball)}
            className="absolute -top-1 bottom-0 w-0.5 -translate-x-1/2 bg-accent"
          />
          {live && ball >= ROOM.ball[0] && ball <= ROOM.ball[1] && (
            <span
              aria-hidden
              style={{ right: `${100 - ball}%` }}
              className="absolute bottom-full mr-1 mb-1 font-bold whitespace-nowrap text-accent"
            >
              Ball: {spotText(s)}
            </span>
          )}
          {live && (
            <span
              aria-hidden
              style={at(first)}
              className="absolute -top-1 bottom-0 -translate-x-1/2 border-l-2 border-dashed border-ink"
            />
          )}
          <span
            {...(live
              ? {
                  role: "slider",
                  tabIndex: 0,
                  "aria-label": "Ball",
                  "aria-valuemin": 1,
                  "aria-valuemax": 99,
                  "aria-valuenow": 100 - s.yardsToGoal,
                  "aria-valuetext": `${spotText(s)}, ${downText(s)}`,
                  onKeyDown: keys("ball"),
                }
              : { "aria-hidden": true })}
            style={at(ball)}
            className="absolute top-1/2 size-5.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-3 border-background bg-accent"
          />
          {live && (
            <span
              role="slider"
              tabIndex={0}
              data-grip="line"
              aria-label="First-down line"
              aria-valuemin={fewestToGo(s.yardsToGoal)}
              aria-valuemax={s.yardsToGoal}
              aria-valuenow={s.yardsToGo}
              aria-valuetext={`${yards(s.yardsToGo)} to go`}
              onKeyDown={keys("line")}
              style={first > ROOM.ball[1] ? { right: `${100 - first}%` } : at(first)}
              className={`absolute bottom-full flex h-11 min-w-11 cursor-grab items-end pb-1 whitespace-nowrap text-body ${first > ROOM.ball[1] ? "justify-end pr-1" : "pl-1"}`}
            >
              {first > ROOM.line || first >= 100
                ? "1st down"
                : `First down: ${spotText({ ...s, yardsToGoal: s.yardsToGoal - s.yardsToGo })}`}
            </span>
          )}
        </div>
        <EndZone s={s} side={other(s.ball)} />
      </div>
    </section>
  );
}

/** A value with a button on each side for one step down or up. */
export function Nudge(p: {
  text: React.ReactNode;
  less: string;
  more: string;
  onStep: (by: number) => void;
}) {
  const button = "w-11 shrink-0 text-xl text-ink transition-colors hover:bg-slot";
  return (
    <div className="flex h-11 min-w-0 outline outline-1 -outline-offset-1 outline-slot-border">
      <button type="button" className={button} aria-label={p.less} onClick={() => p.onStep(-1)}>
        −
      </button>
      <span className="grid min-w-0 grow place-items-center text-sm font-semibold whitespace-nowrap text-ink tabular-nums xl:text-[0.9375rem]">
        <span>{p.text}</span>
      </span>
      <button type="button" className={button} aria-label={p.more} onClick={() => p.onStep(1)}>
        +
      </button>
    </div>
  );
}
