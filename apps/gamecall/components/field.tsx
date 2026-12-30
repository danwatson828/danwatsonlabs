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
  type Action,
  type Moment,
  type Next,
  type Side,
  type Situation,
} from "@dwl/gamecall-engine";
import { colors } from "@/lib/league";
import { FILL } from "@/lib/options";
import { Football } from "./football";
import { across, away, HEIGHT, patch, px, py, WIDTH, yardAt } from "@/lib/projection";

const MIDDLE = 0.46; // how deep the ball sits
/** Yards between the two labels, so they never touch. */
const APART = 24;

function Turf() {
  return (
    <g aria-hidden>
      <polygon points={patch(-1.5, 121.5, -0.04, 1.03)} fill="var(--turf-edge)" />
      {Array.from({ length: 20 }, (_, i) => (
        <polygon
          key={i}
          points={patch(10 + i * 5, 15 + i * 5)}
          fill={i % 2 ? "var(--turf)" : "var(--turf-dark)"}
        />
      ))}
      <g stroke="var(--chalk)">
        {Array.from({ length: 21 }, (_, i) => 10 + i * 5).map((x) => (
          <line
            key={x}
            x1={px(x, 0)}
            y1={py(0)}
            x2={px(x, 1)}
            y2={py(1)}
            strokeWidth={x === 10 || x === 110 ? 6 : 2.5}
            strokeOpacity={x % 10 ? 0.35 : 0.75}
          />
        ))}
        {Array.from({ length: 99 }, (_, i) => 11 + i)
          .filter((x) => x % 5)
          .flatMap((x) =>
            [0.02, 0.4, 0.6, 0.95].map((d) => (
              <line
                key={`${x}-${d}`}
                x1={px(x, d)}
                y1={py(d)}
                x2={px(x, d + 0.03)}
                y2={py(d + 0.03)}
                strokeWidth={1.6}
                strokeOpacity={0.55}
              />
            )),
          )}
      </g>
      <g
        fill="var(--chalk)"
        fillOpacity={0.8}
        textAnchor="middle"
        className="font-display font-bold"
        fontSize={58}
      >
        {[20, 30, 40, 50, 60, 70, 80, 90, 100].flatMap((x) =>
          [0.12, 0.76].map((d) => (
            <text key={`${x}-${d}`} transform={across(x, d)}>
              {50 - Math.abs(60 - x)}
            </text>
          )),
        )}
      </g>
    </g>
  );
}

function EndZone({ s, side, from }: { s: Situation; side: Side; from: number }) {
  return (
    <g aria-hidden style={colors(s.team[side])}>
      <polygon points={patch(from, from + 10)} fill="var(--team)" />
      <polygon points={patch(from, from + 10, 0.965, 1)} fill="var(--trim)" />
      <polygon points={patch(from, from + 10, 0, 0.03)} fill="var(--trim)" />
      <text
        transform={away(from + 7.6, 0.45)}
        textAnchor="middle"
        fill="var(--chalk)"
        fontSize={84}
        letterSpacing={10}
        className="font-display font-bold"
      >
        {s.team[side].code}
      </text>
    </g>
  );
}

/** Goalposts on the back line: a post, a crossbar and two uprights, set a little wide to read. */
function Posts({ x }: { x: number }) {
  const [near, far] = [0.34, 0.66].map((d) => [px(x, d) + 6, py(d) - 58] as const);
  const middle = [(near![0] + far![0]) / 2, (near![1] + far![1]) / 2];
  return (
    <path
      aria-hidden
      d={`M${middle[0]! + 16} ${middle[1]! + 58}V${middle[1]! + 16}Q${middle[0]! + 16} ${middle[1]} ${middle[0]} ${middle[1]}M${near![0]} ${near![1] - 120}V${near![1]}L${far![0]} ${far![1]}V${far![1] - 95}`}
      fill="none"
      stroke="var(--accent)"
      strokeWidth={6}
      strokeLinejoin="round"
      strokeLinecap="round"
    />
  );
}

/** Where the ball could be after the chosen option: stronger where it's more likely. */
function Landing({ next, action }: { next: Next; action: Action }) {
  const bands = useMemo(() => {
    const chance = Array.from({ length: 100 }, (_, y) =>
      next.spots.reduce(
        (sum, spot) => sum + spot.chance * Math.exp(-0.5 * ((y - spot.yardsToGoal) / 1.6) ** 2),
        0,
      ),
    );
    const most = Math.max(...chance);
    return chance.map((c) => c / most);
  }, [next]);
  return (
    <g aria-hidden className="fade-in">
      {bands.map((strength, y) =>
        y > 0 && strength > 0.04 ? (
          <polygon
            key={y}
            points={patch(109.5 - y, 110.5 - y)}
            fill={FILL[action]}
            fillOpacity={0.12 + 0.68 * strength}
          />
        ) : null,
      )}
    </g>
  );
}

/** Whose ball it would be, under the middle of the shading. */
function Tags({ next, s }: { next: Next; s: Situation }) {
  const tags = [true, false].flatMap((ours) => {
    const mine = next.spots.filter((x) => x.ours === ours);
    const total = mine.reduce((a, x) => a + x.chance, 0);
    if (total < 0.08) return [];
    const middle = mine.reduce((a, x) => a + x.chance * x.yardsToGoal, 0) / total;
    return [{ ours, yard: Math.min(Math.max(110 - middle, 12), 108) }];
  });
  const [a, b] = tags;
  if (a && b && Math.abs(a.yard - b.yard) < APART) {
    const middle = Math.min(Math.max((a.yard + b.yard) / 2, 12 + APART / 2), 108 - APART / 2);
    const side = a.yard >= b.yard ? 1 : -1;
    a.yard = middle + (side * APART) / 2;
    b.yard = middle - (side * APART) / 2;
  }
  return (
    <g aria-hidden>
      {tags.map(({ ours, yard }) => (
        <g key={String(ours)} transform={`translate(${px(yard, 0)} ${py(0) + 6})`}>
          <g className="tag">
            <rect x={-62} y={-26} width={124} height={44} rx={8} fill="var(--bg)" />
            <text
              y={7}
              textAnchor="middle"
              fill="var(--ink)"
              fontSize={32}
              className="font-display font-semibold"
            >
              {label(s, ours ? s.ball : other(s.ball))} ball
            </text>
          </g>
        </g>
      ))}
    </g>
  );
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

export function Field({
  value: s,
  onChange,
  next,
}: {
  value: Situation;
  onChange: (next: Situation) => void;
  next: { action: Action; next: Next } | null;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ grip: "ball" | "line"; from: number; offset: number; moved: boolean }>(
    undefined,
  );
  const live = onDowns(s.moment);
  // The two is run from the 2. Kickoffs leave from a team's own 35.
  const ball = live ? 110 - s.yardsToGoal : s.moment === "try" ? 108 : 45;
  const first = ball + s.yardsToGo;

  function where(e: React.PointerEvent) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      svg.current!.getScreenCTM()!.inverse(),
    );
    return p;
  }
  const place = (grip: "ball" | "line", yard: number) =>
    onChange(grip === "ball" ? moveBall(s, 110 - yard) : moveLine(s, yard - ball));

  function down(e: React.PointerEvent) {
    if (e.button !== 0 || !live) return;
    const p = where(e);
    const onFlag = p.y < py(0.62) && Math.abs(p.x - px(first, 1)) < 90;
    const grip = onFlag ? "line" : "ball";
    const yard = yardAt(p.x, onFlag ? 1 : MIDDLE);
    const target = onFlag ? first : ball;
    // Grabbed close by, it keeps its distance from the finger. From farther off, it comes over.
    const offset = Math.abs(target - yard) < 9 ? target - yard : 0;
    drag.current = { grip, from: p.x, offset, moved: false };
    svg.current!.setPointerCapture(e.pointerId);
  }
  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const p = where(e);
    if (!d.moved && Math.abs(p.x - d.from) < 8) return;
    d.moved = true;
    place(d.grip, yardAt(p.x, d.grip === "line" ? 1 : MIDDLE) + d.offset);
  }
  function up(e: React.PointerEvent) {
    const d = drag.current;
    drag.current = undefined;
    // A tap somewhere else on the field puts the ball there.
    if (d && !d.moved && d.grip === "ball" && d.offset === 0)
      place("ball", yardAt(where(e).x, MIDDLE));
  }
  const keys = (grip: "ball" | "line") => (e: React.KeyboardEvent) => {
    const step = STEP[e.key];
    if (!step) return;
    e.preventDefault();
    place(grip, (grip === "ball" ? ball : first) + step);
  };

  return (
    <section aria-label="Field">
      <div role="group" aria-label="What's next" className="flex rounded-lg bg-slot p-1">
        {MOMENTS.filter(([m]) => s.quarter < 5 || m === 4 || m === "try").map(([moment, text]) => (
          <button
            key={moment}
            type="button"
            aria-pressed={s.moment === moment}
            onClick={() => onChange(setMoment(s, moment))}
            className={`h-10 grow rounded-md px-1.5 font-display text-base font-semibold whitespace-nowrap transition active:scale-95 sm:text-lg ${s.moment === moment ? "bg-accent text-accent-foreground" : "text-ink hover:bg-slot-stripe"}`}
          >
            {text}
          </button>
        ))}
      </div>
      <svg
        ref={svg}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => (drag.current = undefined)}
        className="-mx-2 mt-6 block w-[calc(100%+1rem)] touch-pan-y overflow-visible select-none md:mx-0 md:w-full"
      >
        <Turf />
        <EndZone s={s} side={s.ball} from={0} />
        <EndZone s={s} side={other(s.ball)} from={110} />
        {next && <Landing next={next.next} action={next.action} />}
        <Posts x={120} />
        <line
          aria-hidden
          x1={px(ball, 0)}
          y1={py(0)}
          x2={px(ball, 1)}
          y2={py(1)}
          stroke="var(--scrimmage)"
          strokeWidth={6}
        />
        {live && (
          <line
            aria-hidden
            x1={px(first, 0)}
            y1={py(0)}
            x2={px(first, 1)}
            y2={py(1)}
            stroke="var(--accent)"
            strokeWidth={8}
          />
        )}
        {next && <Tags next={next.next} s={s} />}
        {live && (
          <g
            role="slider"
            tabIndex={0}
            aria-label="First-down line"
            aria-valuemin={fewestToGo(s.yardsToGoal)}
            aria-valuemax={s.yardsToGoal}
            aria-valuenow={s.yardsToGo}
            aria-valuetext={`${yards(s.yardsToGo)} to go`}
            onKeyDown={keys("line")}
            transform={`translate(${px(first, 1)} ${py(1)})`}
            className="grip grip-flag"
          >
            <g>
              <rect
                className="halo"
                x={-43}
                y={-52}
                width={86}
                height={48}
                rx={12}
                fill="none"
                stroke="var(--ink)"
                strokeWidth={5}
                strokeOpacity={0}
              />
              <path d="M-36 -46h72v32h-26L0 0l-10 -14h-26z" fill="var(--accent)" />
              <text
                y={-21}
                textAnchor="middle"
                fontSize={29}
                fill="var(--accent-text)"
                className="font-display font-bold"
              >
                1st
              </text>
            </g>
          </g>
        )}
        <g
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
          transform={`translate(${px(ball, MIDDLE)} ${py(MIDDLE)})`}
          className={live ? "grip" : "grip still"}
        >
          <g>
            <circle r={40} fill="var(--bg)" fillOpacity={0.45} />
            <circle
              className="halo"
              r={40}
              fill="none"
              stroke="var(--ink)"
              strokeWidth={4}
              strokeOpacity={0.55}
            />
            <Football />
          </g>
        </g>
      </svg>
      {live ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-y-2 md:justify-center md:gap-10">
          <Nudge
            text={spotText(s)}
            less="Move the ball back a yard"
            more="Move the ball up a yard"
            onStep={(by) => place("ball", ball + by)}
          />
          <Nudge
            text={downText(s)}
            less="One yard fewer to go"
            more="One yard more to go"
            onStep={(by) => place("line", first + by)}
          />
        </div>
      ) : (
        <p className="mt-3 grid min-h-11 place-items-center text-center">
          {s.moment === "try"
            ? "The touchdown's 6 points are already in the score."
            : `${label(s, s.ball)} kicks off. Pick the kicking team on the scoreboard.`}
        </p>
      )}
    </section>
  );
}

function Nudge(p: { text: string; less: string; more: string; onStep: (by: number) => void }) {
  return (
    <div className="flex items-center gap-0.5 md:gap-1.5">
      <button type="button" className="nudge" aria-label={p.less} onClick={() => p.onStep(-1)}>
        −
      </button>
      <span className="min-w-20 text-center font-display text-lg font-semibold whitespace-nowrap text-ink tabular-nums first-letter:uppercase md:min-w-28 md:text-2xl">
        {p.text}
      </span>
      <button type="button" className="nudge" aria-label={p.more} onClick={() => p.onStep(1)}>
        +
      </button>
    </div>
  );
}
