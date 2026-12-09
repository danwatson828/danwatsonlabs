/**
 * The game, side on: a construction-paper gym with the hoop on the right. Players and ball move
 * in choppy stop-motion steps, and each move has its own look (lib/moves.ts): a dunk hangs on
 * the rim, a fadeaway leans back, a three hangs high. Everything comes from the current beat (lib/beats.ts), which comes
 * from the event log: this file decides only how a moment looks. Units are inches; floor y = 0.
 */
import type { CSSProperties } from "react";
import type { Side } from "@dwl/gameto11-engine";
import type { Beat, Pos } from "@/lib/beats";
import type { Kit } from "@/lib/colors";
import type { Look } from "@/lib/looks";
import { choreograph, type Motion } from "@/lib/moves";
import { Figure, shape, type Pose } from "./caricature";

export interface StagePlayer {
  name: string;
  body: { heightIn: number; weightLb: number; wingspanIn: number };
  look: Look;
  kit: Kit;
  number: string | null;
}

const W = 440;
const TOP = -178;
const FLOOR = 36;
const RIM_X = 388;
const RIM_Y = -120;
const CROWD = [
  "var(--crowd-1)",
  "var(--crowd-2)",
  "var(--crowd-3)",
  "var(--skin-2)",
  "var(--skin-5)",
];

/** Where a spot this many feet from the rim stands across the stage (the same scale as `place`). */
const feetX = (r: number) => RIM_X - 44 - r * 12 * 0.9;
/** Floor lines lean a little toward the camera, so the floor reads as flat. */
const onFloor = (x: number, y: number) => x - (14 / FLOOR) * (y - 12);
/** The foul line, 15 feet from the backboard; the three-point line, 22 feet from the rim. */
const FT_X = feetX(13.75);
const ARC_X = feetX(22);
/** The lane's back and front edges on the floor. */
const LANE = [4, 27] as const;

/** Distance from the basket (feet, top-down) → across the stage; sideways → a little depth. */
function place(p: Pos): { x: number; y: number } {
  const r = Math.hypot(p.x, p.y);
  return {
    x: Math.max(30, RIM_X - 44 - r * 12 * 0.9),
    y: 12 + Math.max(-1, Math.min(1, p.x / 25)) * 10,
  };
}

function Gym() {
  return (
    <g>
      <rect x={0} y={TOP} width={W} height={-TOP} fill="var(--wall)" />
      <rect x={0} y={TOP} width={W} height={44} fill="var(--stands)" />
      {Array.from({ length: 22 }, (_, i) => (
        <g key={i}>
          <circle
            cx={10 + i * 20}
            cy={TOP + 22 + (i % 2) * 6}
            r={7}
            fill={CROWD[i % CROWD.length]}
            stroke="var(--ink)"
            strokeWidth={0.8}
          />
          <circle cx={10 + i * 20 + 2} cy={TOP + 21 + (i % 2) * 6} r={1.3} fill="var(--ink)" />
        </g>
      ))}
      <rect x={0} y={TOP + 44} width={W} height={6} fill="var(--wall-trim)" />
      <g transform={`translate(70 ${TOP + 62}) rotate(-3)`}>
        <rect width={150} height={26} fill="var(--panel)" stroke="var(--ink)" strokeWidth={1.2} />
        <text
          x={75}
          y={19}
          textAnchor="middle"
          fontSize={17}
          fontFamily="var(--font-display)"
          fill="var(--hot)"
        >
          GAME TO 11
        </text>
      </g>
      <rect x={0} y={-14} width={W} height={14} fill="var(--wall-trim)" />
      <rect x={0} y={0} width={W} height={FLOOR} fill="var(--court-wood)" />
      {[8, 18, 28].map((y) => (
        <line
          key={y}
          x1={0}
          x2={W}
          y1={y}
          y2={y}
          stroke="var(--court-wood-dark)"
          strokeWidth={0.8}
        />
      ))}
      {/* the lane, the foul line and its circle, and the three-point line */}
      <path
        d={`M ${onFloor(FT_X, LANE[0])} ${LANE[0]} L ${W} ${LANE[0]} L ${W} ${LANE[1]} L ${onFloor(FT_X, LANE[1])} ${LANE[1]} Z`}
        fill="var(--court-paint)"
        stroke="var(--court-line)"
        strokeWidth={1.5}
      />
      <path
        d={`M ${onFloor(FT_X, LANE[0])} ${LANE[0]} A 30 ${(LANE[1] - LANE[0]) / 2} 0 0 0 ${onFloor(FT_X, LANE[1])} ${LANE[1]}`}
        fill="none"
        stroke="var(--court-line)"
        strokeWidth={1.5}
      />
      <path
        d={`M ${onFloor(ARC_X + 12, 0)} 0 Q ${ARC_X - 18} ${FLOOR * 0.4} ${onFloor(ARC_X + 12, FLOOR)} ${FLOOR}`}
        fill="none"
        stroke="var(--court-line)"
        strokeWidth={1.8}
      />
    </g>
  );
}

/** The hoop. The rim rattles on a dunk or a clank; the net snaps on a make. */
function Hoop({ shake, snap }: { shake: boolean; snap: boolean }) {
  return (
    <g>
      <rect x={424} y={-112} width={8} height={112 + FLOOR - 6} fill="var(--ink)" />
      <rect x={412} y={-150} width={22} height={6} fill="var(--ink)" />
      <rect
        x={406}
        y={-162}
        width={6}
        height={52}
        fill="var(--panel)"
        stroke="var(--ink)"
        strokeWidth={1.2}
      />
      <g
        className={shake ? "rim-shake" : undefined}
        style={{ transformBox: "view-box", transformOrigin: `406px ${RIM_Y}px` }}
      >
        <g className={snap ? "net-snap" : undefined}>
          <path
            d={`M ${RIM_X - 11} ${RIM_Y} L ${RIM_X - 7} ${RIM_Y + 18} L ${RIM_X + 7} ${RIM_Y + 18} L ${RIM_X + 11} ${RIM_Y}`}
            fill="none"
            stroke="var(--panel)"
            strokeWidth={1.3}
            strokeDasharray="3 2"
          />
        </g>
        <ellipse
          cx={RIM_X}
          cy={RIM_Y}
          rx={12}
          ry={3}
          fill="none"
          stroke="var(--rim)"
          strokeWidth={2.4}
        />
        <line
          x1={RIM_X + 12}
          y1={RIM_Y}
          x2={406}
          y2={RIM_Y}
          stroke="var(--rim)"
          strokeWidth={2.4}
        />
      </g>
    </g>
  );
}

function Burst({ at, main, sub }: { at: { x: number; y: number }; main: string; sub?: string }) {
  const pts = Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * Math.PI * 2;
    const r = i % 2 ? 26 : 40;
    return `${Math.cos(a) * r * 1.9},${Math.sin(a) * r}`;
  }).join(" ");
  return (
    <g transform={`translate(${at.x} ${at.y})`}>
      <g className="animate-stamp">
        <polygon points={pts} fill="var(--pop)" stroke="var(--ink)" strokeWidth={1.4} />
        <text
          y={sub ? 0 : 8}
          textAnchor="middle"
          fontSize={22}
          fontFamily="var(--font-display)"
          fill="var(--ink)"
        >
          {main}
        </text>
        {sub && (
          <text y={18} textAnchor="middle" fontSize={12} fontWeight={900} fill="var(--ink)">
            {sub}
          </text>
        )}
      </g>
    </g>
  );
}

const STEPS = "steps(5, end)";

export function Stage({
  beat,
  phase,
  ms,
  players,
  ball,
}: {
  beat: Beat;
  phase: number;
  ms: number;
  players: Record<Side, StagePlayer>;
  /** Who holds the ball once the beat is over. */
  ball: Side;
}) {
  const off = beat.off;
  const def: Side = off === "a" ? "b" : "a";
  const so = shape(players[off].body);
  const sd = shape(players[def].body);
  // The defender stands between the ball and the rim: the tighter the coverage, the closer.
  let po = place(beat.offPos);
  const apart = Math.hypot(beat.offPos.x - beat.defPos.x, beat.offPos.y - beat.defPos.y);
  let pd = { x: po.x + 30 + Math.min(40, apart * 12 * 0.9), y: place(beat.defPos).y };
  const over = pd.x - (RIM_X - 6);
  if (over > 0) {
    po = { ...po, x: po.x - over };
    pd = { ...pd, x: pd.x - over };
  }
  const shot =
    beat.kind === "make" || beat.kind === "miss" || beat.kind === "block" || beat.kind === "foul";
  // The jump that puts the shooter's hand (arm nearly straight up, the "shoot" pose) over the rim.
  const handTop = so.y0 + 0.05 * so.H - so.armL * Math.cos((12 * Math.PI) / 180);
  const dunkJump = Math.max(-80, Math.min(-24, RIM_Y - 12 - (po.y + handTop)));
  const c = choreograph(beat, phase, players[off].body.heightIn, {
    o: po,
    d: pd,
    rimX: RIM_X - so.sw - 12,
    dunkJump,
  });
  const oAt = { x: po.x + c.o.dx, y: po.y };
  const dAt = { x: pd.x + c.d.dx, y: pd.y };
  const contest = c.style === "fadeaway" || c.style === "three" || c.style === "pullup";

  const poseO: Pose =
    phase === 0
      ? "dribble"
      : phase === 1
        ? shot
          ? "shoot"
          : beat.kind === "offReb"
            ? "block"
            : "dribble"
        : beat.kind === "make" || (beat.kind === "end" && beat.next === off)
          ? "celebrate"
          : beat.kind === "offReb" || beat.kind === "foul"
            ? "dribble"
            : "sad";
  const poseD: Pose =
    phase === 0
      ? "guard"
      : phase === 1
        ? beat.kind === "block" || contest
          ? "block"
          : beat.kind === "turnover"
            ? "dribble"
            : "guard"
        : beat.kind === "block" ||
            beat.kind === "turnover" ||
            (beat.kind === "end" && beat.next === def)
          ? "celebrate"
          : beat.kind === "make"
            ? "sad"
            : "guard";

  const handO = { x: oAt.x + so.sw + 12, y: oAt.y - so.H * 0.42 + c.o.jump };
  const handD = { x: dAt.x - sd.sw - 12, y: dAt.y - sd.H * 0.42 };
  const rimPt = { x: RIM_X, y: RIM_Y - 6 };
  const dunk = c.style === "dunk";
  let b: { x: number; y: number };
  if (phase === 0) b = handO;
  else if (phase === 1)
    b =
      beat.kind === "turnover"
        ? handD
        : beat.kind === "block"
          ? { x: dAt.x - 14, y: dAt.y - sd.H - 26 + c.d.jump }
          : beat.kind === "offReb"
            ? { x: oAt.x, y: oAt.y - so.H - 14 }
            : dunk
              ? { x: RIM_X - 4, y: RIM_Y - 14 }
              : rimPt;
  else
    b =
      dunk && beat.kind === "make"
        ? { x: RIM_X, y: -6 }
        : beat.kind === "make" || beat.kind === "end"
          ? { x: RIM_X, y: RIM_Y + 26 }
          : beat.kind === "miss"
            ? { x: RIM_X - 46, y: -70 }
            : beat.kind === "block"
              ? { x: Math.max(20, dAt.x - 110), y: -40 }
              : ball === off
                ? handO
                : handD;
  const flying = phase === 1 && shot && c.arc !== 0;

  const burstAt =
    beat.kind === "make"
      ? { x: RIM_X - 96, y: -136 }
      : beat.kind === "block"
        ? { x: dAt.x - 30, y: dAt.y - sd.H - 40 }
        : beat.kind === "end"
          ? { x: W / 2, y: -120 }
          : { x: oAt.x, y: oAt.y - so.H - 40 };

  const t = Math.max(80, ms * 0.8);
  const figure = (
    side: Side,
    p: { x: number; y: number },
    pose: Pose,
    m: Motion,
    mirror: boolean,
  ) => {
    const pl = players[side];
    const sh = side === off ? so : sd;
    const lead = side === off;
    return (
      <g
        key={side}
        style={{
          transform: `translate(${p.x}px, ${p.y + m.jump}px)`,
          transition: `transform ${t}ms ${STEPS}`,
        }}
      >
        <ellipse
          cx={0}
          cy={-m.jump - 1}
          rx={pl.body.heightIn * 0.22}
          ry={4}
          fill="var(--ink)"
          opacity={0.18}
        />
        {lead && c.aura && (
          <g key={`aura-${beat.line.i}`} className="aura">
            <circle
              cy={-sh.H * 0.55}
              r={sh.H * 0.7}
              fill="var(--pop)"
              fillOpacity={0.35}
              stroke="var(--hot)"
              strokeWidth={4}
              strokeDasharray="7 6"
            />
          </g>
        )}
        {lead && c.speed && (
          <g key={`speed-${beat.line.i}`} className="speed-lines">
            {[0.35, 0.55, 0.75].map((f, i) => (
              <line
                key={f}
                x1={-sh.half - 40 + i * 6}
                x2={-sh.half - 8}
                y1={-sh.H * f}
                y2={-sh.H * f}
                stroke="var(--ink)"
                strokeWidth={3}
                strokeLinecap="round"
              />
            ))}
          </g>
        )}
        <g className={phase === 0 ? "waddle" : undefined}>
          <g
            style={{
              rotate: `${mirror ? -m.tilt : m.tilt}deg`,
              transformBox: "fill-box",
              transformOrigin: "50% 100%",
              transition: `rotate ${t}ms ${STEPS}`,
            }}
          >
            <Figure
              body={pl.body}
              kit={pl.kit}
              number={pl.number}
              look={pl.look}
              pose={pose}
              mirror={mirror}
            />
          </g>
        </g>
      </g>
    );
  };
  // Whoever stands deeper (higher on the floor) is drawn first.
  const order: [Side, { x: number; y: number }][] = [
    [off, oAt],
    [def, dAt],
  ];
  order.sort((m, n) => m[1].y - n[1].y);

  return (
    <svg
      viewBox={`0 ${TOP} ${W} ${FLOOR - TOP}`}
      className="block w-full"
      role="img"
      aria-label="The game, drawn as a paper-cutout gym"
    >
      <g className={c.shake ? "cam-shake" : undefined}>
        <Gym />
        <Hoop shake={c.rimShake} snap={c.netSnap} />
        {order.map(([side, p]) =>
          side === off ? figure(off, p, poseO, c.o, false) : figure(def, p, poseD, c.d, true),
        )}
        <g
          style={{
            transform: `translate(${b.x}px, ${b.y}px)`,
            transition: `transform ${Math.max(80, ms * 0.85)}ms steps(6, end)`,
          }}
        >
          <g
            key={`${phase}-${beat.line.i}`}
            className={flying ? "ball-hang" : phase === 0 ? "dribble" : undefined}
            style={
              flying
                ? ({
                    animationDuration: `${Math.max(80, ms * 0.85)}ms`,
                    "--arc": `${c.arc}px`,
                  } as CSSProperties)
                : undefined
            }
          >
            <g className={c.spin ? "ball-spin" : undefined}>
              <circle r={7} fill="var(--ball)" stroke="var(--ink)" strokeWidth={1.2} />
              <path
                d="M -7 0 H 7 M 0 -7 V 7 M -5 -5 Q 0 0 -5 5 M 5 -5 Q 0 0 5 5"
                fill="none"
                stroke="var(--ink)"
                strokeWidth={0.8}
              />
            </g>
          </g>
        </g>
        {phase === 2 && (
          <Burst key={beat.line.i} at={burstAt} main={beat.pop.main} sub={beat.pop.sub} />
        )}
      </g>
    </svg>
  );
}
