"use client";

import { useRef } from "react";
import {
  downText,
  fewestToGo,
  moveBall,
  moveLine,
  onDowns,
  other,
  spotText,
  yards,
  type Situation,
  type TeamSeason,
} from "@dwl/gamecall-engine";
import { colors } from "@/lib/league";

const at = (yard: number) => ({ left: `${yard}%` });

/** Chalk: a line every 5 yards, stronger at the tens, with hash marks and painted numbers. */
function Chalk() {
  return (
    <div aria-hidden>
      {Array.from({ length: 21 }, (_, i) => i * 5).map((yard) => (
        <span
          key={yard}
          style={at(yard)}
          className={`absolute inset-y-0 -translate-x-1/2 bg-chalk ${yard % 100 === 0 ? "w-0.75" : yard % 10 ? "w-px opacity-35" : "w-px opacity-75"}`}
        />
      ))}
      <div className="hashes absolute inset-x-0 top-[38%] h-1.5" />
      <div className="hashes absolute inset-x-0 bottom-[38%] h-1.5" />
    </div>
  );
}

function Numbers() {
  return (
    <div aria-hidden className="text-sm leading-none font-bold text-chalk tabular-nums md:text-xl">
      {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((yard) => (
        <span
          key={yard}
          style={at(yard)}
          className="chalk-number absolute bottom-2.5 -translate-x-1/2 tracking-[0.12em]"
        >
          {50 - Math.abs(50 - yard)}
        </span>
      ))}
    </div>
  );
}

function EndZone({ pick, left }: { pick: TeamSeason; left?: boolean }) {
  return (
    <span
      aria-hidden
      style={colors(pick)}
      className="team-block grid w-[8.333%] shrink-0 place-items-center text-lg font-bold tracking-[0.15em] md:text-3xl"
    >
      <span className={`[writing-mode:vertical-rl] ${left ? "rotate-180" : ""}`}>{pick.code}</span>
    </span>
  );
}

export function Football({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 32 20" className={className} aria-hidden>
      <ellipse cx={16} cy={10} rx={15.5} ry={9.5} className="fill-chalk" />
      <path d="M3 10Q16-5 29 10Q16 25 3 10Z" className="fill-football" />
      <path d="M11 9.5H21M13 7V12M16 7V12M19 7V12" className="stroke-chalk" strokeWidth={1.4} />
    </svg>
  );
}

/** The same field for a play that's over: nothing on it moves. */
export function StillField(p: {
  left: TeamSeason;
  right: TeamSeason;
  ball: number;
  first?: number;
}) {
  return (
    <div aria-hidden className="flex h-28 select-none md:h-36">
      <EndZone pick={p.left} left />
      <div className="turf relative grow">
        <Chalk />
        <span
          style={at(p.ball)}
          className="absolute inset-y-0 w-0.75 -translate-x-1/2 bg-scrimmage"
        />
        {p.first !== undefined && (
          <span
            style={at(p.first)}
            className="absolute inset-y-0 w-0.75 -translate-x-1/2 bg-first-down"
          />
        )}
        <Numbers />
        {p.first !== undefined && (
          <span
            style={at(p.first)}
            className="absolute top-1.5 grid h-6 w-10 -translate-x-1/2 place-items-center bg-first-down text-[0.8125rem] font-bold text-ink"
          >
            {p.first >= 100 ? "Goal" : "1st"}
          </span>
        )}
        <span style={at(p.ball)} className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2">
          <Football className="w-8 md:w-10" />
        </span>
      </div>
      <EndZone pick={p.right} />
    </div>
  );
}

const STEP: Record<string, number> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
  PageUp: 10,
  PageDown: -10,
};

/** Yards from the left goal line. The two is run from the 2, and kickoffs leave from the 35. */
export const ballAt = (s: Situation) =>
  onDowns(s.moment) ? 100 - s.yardsToGoal : s.moment === "try" ? 98 : 35;

/** The team with the ball always goes right. Blue is where the ball is, yellow the first down. */
export function Field({
  value: s,
  onChange,
}: {
  value: Situation;
  onChange: (next: Situation) => void;
}) {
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
    <section
      aria-label="Field"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => (drag.current = undefined)}
      className={`flex h-38 touch-pan-y select-none md:h-44 ${live ? "cursor-grab" : ""}`}
    >
      <EndZone pick={s.team[s.ball]} left />
      <div ref={turf} className="turf relative grow">
        <Chalk />
        <span
          aria-hidden
          style={at(ball)}
          className="absolute inset-y-0 w-0.75 -translate-x-1/2 bg-scrimmage"
        />
        {live && (
          <span
            aria-hidden
            style={at(first)}
            className="absolute inset-y-0 w-0.75 -translate-x-1/2 bg-first-down"
          />
        )}
        <Numbers />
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
            style={at(first)}
            className="absolute top-0 flex h-11 w-12 -translate-x-1/2 cursor-grab justify-center"
          >
            <span className="mt-1.5 grid h-6 w-10 place-items-center bg-first-down text-[0.8125rem] font-bold text-ink">
              {first >= 100 ? "Goal" : "1st"}
            </span>
          </span>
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
          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
        >
          <Football className="w-8 md:w-10" />
        </span>
      </div>
      <EndZone pick={s.team[other(s.ball)]} />
    </section>
  );
}
