/**
 * The game, from the sideline camera: a construction-paper gym with a regulation half court
 * (lane, foul circle, three-point arc) in perspective, the home team's colors on the apron, and
 * the hoop on the right. Players and ball move
 * in choppy stop-motion steps, and each move has its own look (lib/moves.ts): a dunk hangs on
 * the rim, a fadeaway leans back, a three hangs high. Everything comes from the current beat
 * (lib/beats.ts), which comes from the event log: this file decides only how a moment looks.
 * Players are drawn in inches and shrink a little toward the far sideline.
 */
import type { CSSProperties } from "react";
import type { Side } from "@dwl/gameto11-engine";
import type { Beat, Pos } from "@/lib/beats";
import { luminance, type Kit } from "@/lib/colors";
import type { Look } from "@/lib/looks";
import { choreograph, type Motion } from "@/lib/moves";
import { Figure, shape, type Pose } from "./caricature";

export interface StagePlayer {
  slug: string;
  name: string;
  body: { heightIn: number; weightLb: number; wingspanIn: number; vertical: number };
  look: Look;
  kit: Kit;
  number: string | null;
}

const W = 440;
const TOP = -178;
/** The bottom of the picture: the near apron. */
const FLOOR = 72;
/** Fans' shirts; the home team's color joins these in the stands. */
const SHIRTS = ["var(--crowd-1)", "var(--crowd-2)", "var(--crowd-3)"];
const SKINS = [1, 2, 3, 4, 5, 6].map((n) => `var(--skin-${n})`);

/** A fixed shuffle, so the stands look mixed but never change between frames. */
const mix = (i: number, salt: number, n: number) =>
  (Math.imul(i * 7 + salt, 2654435761) >>> 16) % n;

/**
 * One fan in the stands: a shirt, a head and two eyes, in paper cutout like the players. On a big
 * play most of them throw their arms up and jump, each a beat apart.
 */
function Fan({
  i,
  x,
  y,
  r,
  home,
  cheer,
}: {
  i: number;
  x: number;
  /** The head's center. */
  y: number;
  r: number;
  home: string;
  cheer: boolean;
}) {
  const shirt = mix(i, 3, 4) === 0 ? home : SHIRTS[mix(i, 5, SHIRTS.length)]!;
  const skin = SKINS[mix(i, 11, SKINS.length)]!;
  const up = cheer && mix(i, 17, 10) < 7;
  const arm = (side: 1 | -1) => {
    const d = `M ${x + side * r * 0.9} ${y + r * 1.25} L ${x + side * r * 1.5} ${y - r * 0.9}`;
    return (
      <g key={side}>
        <path d={d} stroke="var(--ink)" strokeWidth={r * 0.62} strokeLinecap="round" />
        <path d={d} stroke={skin} strokeWidth={r * 0.36} strokeLinecap="round" />
      </g>
    );
  };
  return (
    <g
      className={up ? "fan-cheer" : undefined}
      style={up ? { animationDelay: `${mix(i, 23, 4) * 70}ms` } : undefined}
    >
      {up && [arm(-1), arm(1)]}
      <rect
        x={x - r * 1.25}
        y={y + r * 0.8}
        width={r * 2.5}
        height={r * 2.6}
        rx={r * 0.9}
        fill={shirt}
        stroke="var(--ink)"
        strokeWidth={0.8}
      />
      <circle cx={x} cy={y} r={r} fill={skin} stroke="var(--ink)" strokeWidth={0.8} />
      <circle cx={x - r * 0.35} cy={y - r * 0.1} r={r * 0.17} fill="var(--ink)" />
      <circle cx={x + r * 0.35} cy={y - r * 0.1} r={r * 0.17} fill="var(--ink)" />
    </g>
  );
}

/** Two rows of fans: the back row smaller, peeking between the front row's heads. */
function Crowd({ home, cheer }: { home: string; cheer: boolean }) {
  return (
    <g>
      {Array.from({ length: 23 }, (_, i) => (
        <Fan key={`b${i}`} i={i + 100} x={i * 19.5} y={TOP + 12} r={5} home={home} cheer={cheer} />
      ))}
      {Array.from({ length: 22 }, (_, i) => (
        <Fan
          key={`f${i}`}
          i={i}
          x={10 + i * 20}
          y={TOP + 25 + (i % 2)}
          r={6.3}
          home={home}
          cheer={cheer}
        />
      ))}
    </g>
  );
}

/*
 * The court, seen from the sideline like a TV camera. Court feet: u runs from the rim out
 * toward half court, v runs across (−25 is the far sideline, +25 the near one). Lines across
 * the court stay level; lines along it lean, and the far side is a little smaller.
 */
/** The floor's middle row (under the rim), and stage units per foot across and along. */
const MID = 18;
const ACROSS = 1.75;
const ALONG = 11;
/** How much smaller the far side is than the near side. */
const depth = (v: number) => (Math.max(-25, Math.min(25, v)) + 25) / 50;
const scaleAt = (v: number) => 0.76 + 0.24 * depth(v);
const RIM_X = 372;

/** The check: just behind the three-point line above the key, the defender a step inside it. */
const TOP_OF_KEY: Pos = { x: 0, y: 25.5 };
const TOP_D: Pos = { x: 0, y: 21 };

/** A spot on the court (feet) → the stage, with how much to shrink a player standing there. */
function project(u: number, v: number): { x: number; y: number; k: number } {
  const c = Math.max(-25, Math.min(25, v));
  const k = scaleAt(c);
  return { x: RIM_X - u * ALONG * k, y: MID + c * ACROSS, k };
}
/** The rim, 10 feet up, over the middle of the floor. */
const RIM_Y = MID - 120 * scaleAt(0);
const FAR_Y = MID - 25 * ACROSS;

/** A court line from points in feet. */
const line = (pts: readonly [number, number][]) =>
  pts
    .map(([u, v], i) => {
      const p = project(u, v);
      return `${i ? "L" : "M"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    })
    .join(" ");
const arc = (cu: number, cv: number, r: number, from: number, to: number, n = 24) =>
  Array.from({ length: n + 1 }, (_, i): [number, number] => {
    const a = from + ((to - from) * i) / n;
    return [cu + r * Math.cos(a), cv + r * Math.sin(a)];
  });

/** Regulation lines, from the rim: baseline 5.25 ft behind, foul line 13.75 ft out, lane 16 ft
 * wide, foul circle 6 ft, three-point arc 23.75 ft with 22-ft corners, restricted area 4 ft. */
const BASE = -5.25;
const FT = 13.75;
const COURT_END = 60;
const COURT = {
  surface: `${line([
    [BASE, -25],
    [COURT_END, -25],
    [COURT_END, 25],
    [BASE, 25],
  ])} Z`,
  lane: `${line([
    [BASE, -8],
    [FT, -8],
    [FT, 8],
    [BASE, 8],
  ])} Z`,
  circleOut: line(arc(FT, 0, 6, -Math.PI / 2, Math.PI / 2)),
  circleIn: line(arc(FT, 0, 6, Math.PI / 2, (3 * Math.PI) / 2)),
  three: line([
    [BASE, -22],
    ...arc(0, 0, 23.75, -Math.asin(22 / 23.75), Math.asin(22 / 23.75), 40),
    [BASE, 22],
  ]),
  restricted: line(arc(0, 0, 4, -Math.PI / 2, Math.PI / 2)),
  sidelines: line([
    [COURT_END, -25],
    [BASE, -25],
    [BASE, 25],
    [COURT_END, 25],
  ]),
};

/** The gym, with the home team's colors on the apron and in the lane (none: the app's own). */
function Gym({ apron, paint, cheer }: { apron: string; paint: string; cheer: boolean }) {
  return (
    <g>
      <rect x={0} y={TOP} width={W} height={-TOP} fill="var(--wall)" />
      <rect x={0} y={TOP} width={W} height={44} fill="var(--stands)" />
      <svg x={0} y={TOP} width={W} height={44} viewBox={`0 ${TOP} ${W} 44`} overflow="hidden">
        <Crowd home={paint} cheer={cheer} />
      </svg>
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
      <rect x={0} y={FAR_Y - 16} width={W} height={6} fill="var(--wall-trim)" />
      {/* out of bounds in the home team's color, then the playing floor and its boards */}
      <rect x={0} y={FAR_Y - 10} width={W} height={FLOOR - FAR_Y + 10} fill={apron} />
      <path d={COURT.surface} fill="var(--court-wood)" />
      {[-17, -9, -1, 7, 15].map((v) => (
        <path
          key={v}
          d={line([
            [BASE, v],
            [COURT_END, v],
          ])}
          stroke="var(--court-wood-dark)"
          strokeWidth={0.8}
        />
      ))}
      <path d={COURT.lane} fill={paint} />
      <g fill="none" stroke="var(--court-line)" strokeWidth={1.6} strokeLinejoin="round">
        <path d={COURT.sidelines} strokeWidth={2.2} />
        <path d={COURT.lane} />
        <path d={COURT.circleOut} />
        <path d={COURT.circleIn} strokeDasharray="4 4" />
        <path d={COURT.three} strokeWidth={2} />
        <path d={COURT.restricted} />
      </g>
    </g>
  );
}

/** The hoop. The rim rattles on a dunk or a clank; the net snaps on a make. */
function Hoop({ shake, snap }: { shake: boolean; snap: boolean }) {
  const board = RIM_X + 18;
  return (
    <g>
      <rect
        x={RIM_X + 50}
        y={RIM_Y - 32}
        width={8}
        height={MID - 4 - (RIM_Y - 32)}
        fill="var(--ink)"
      />
      <rect x={board + 6} y={RIM_Y - 32} width={30} height={6} fill="var(--ink)" />
      <rect
        x={board}
        y={RIM_Y - 42}
        width={6}
        height={52}
        fill="var(--panel)"
        stroke="var(--ink)"
        strokeWidth={1.2}
      />
      <g
        className={shake ? "rim-shake" : undefined}
        style={{ transformBox: "view-box", transformOrigin: `${board}px ${RIM_Y}px` }}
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
          x2={board}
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

/** Players glide: quick off the mark, settling at the end. */
const EASE = "cubic-bezier(0.3, 0.7, 0.4, 1)";

export function Stage({
  beat,
  phase,
  ms,
  players,
  ball,
  check = false,
}: {
  beat: Beat;
  phase: number;
  ms: number;
  players: Record<Side, StagePlayer>;
  /** Who holds the ball once the beat is over. */
  ball: Side;
  /** The check: both players at the top of the key, before the ball handler goes to his spot. */
  check?: boolean;
}) {
  const off = beat.off;
  const def: Side = off === "a" ? "b" : "a";
  const so = shape(players[off].body);
  const sd = shape(players[def].body);
  // Each player stands where the log puts him. On screen the defender is always between the
  // shooter and the rim, a step toward it, so the two never stand on top of each other.
  const at = (p: Pos) => project(p.y, p.x);
  let po = at(check ? TOP_OF_KEY : beat.offPos);
  const dp = at(check ? TOP_D : beat.defPos);
  let pd = { x: Math.max(dp.x, po.x + 26 * po.k), y: dp.y, k: dp.k };
  const over = pd.x - (RIM_X + 14);
  if (over > 0) {
    po = { ...po, x: po.x - over };
    pd = { ...pd, x: pd.x - over };
  }
  const ko = po.k;
  const kd = pd.k;
  const shot =
    beat.kind === "make" || beat.kind === "miss" || beat.kind === "block" || beat.kind === "foul";
  // The stands go up when a play lands: a make, a block, a steal and the winning shot.
  const cheer =
    !check &&
    phase === 2 &&
    (beat.kind === "make" ||
      beat.kind === "block" ||
      beat.kind === "turnover" ||
      beat.kind === "end");
  // The jump that puts the shooter's hand (arm nearly straight up, the "shoot" pose) over the rim.
  const handTop = so.y0 + 0.05 * so.H - so.armL * Math.cos((12 * Math.PI) / 180);
  const dunkJump = Math.max(-80, Math.min(-24, RIM_Y - 12 - (po.y + handTop * ko)));
  const moves = choreograph(beat, phase, players[off].body, {
    o: po,
    d: pd,
    rimX: RIM_X - so.sw * ko - 12,
    dunkJump,
  });
  // At the check nobody makes a move yet: he just dribbles, sizing his man up.
  const still = { dx: 0, jump: 0, tilt: 0 };
  const c = check
    ? { ...moves, o: still, d: still, speed: false, aura: false, spin: false }
    : moves;
  const oAt = { x: po.x + c.o.dx, y: po.y, k: ko };
  const dAt = { x: pd.x + c.d.dx, y: pd.y, k: kd };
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

  const handO = { x: oAt.x + (so.sw + 12) * ko, y: oAt.y - so.H * 0.42 * ko + c.o.jump };
  const handD = { x: dAt.x - (sd.sw + 12) * kd, y: dAt.y - sd.H * 0.42 * kd };
  const rimPt = { x: RIM_X, y: RIM_Y - 6 };
  const dunk = c.style === "dunk";
  let b: { x: number; y: number };
  if (phase === 0) b = handO;
  else if (phase === 1)
    b =
      beat.kind === "turnover"
        ? handD
        : beat.kind === "block"
          ? { x: dAt.x - 14 * kd, y: dAt.y - (sd.H + 26) * kd + c.d.jump }
          : beat.kind === "offReb"
            ? { x: oAt.x, y: oAt.y - (so.H + 14) * ko }
            : dunk
              ? { x: RIM_X - 4, y: RIM_Y - 14 }
              : rimPt;
  else
    b =
      dunk && beat.kind === "make"
        ? { x: RIM_X, y: MID - 6 }
        : beat.kind === "make" || beat.kind === "end"
          ? { x: RIM_X, y: RIM_Y + 26 }
          : beat.kind === "miss"
            ? { x: RIM_X - 46, y: RIM_Y + 50 }
            : beat.kind === "block"
              ? { x: Math.max(20, dAt.x - 110), y: MID - 50 }
              : ball === off
                ? handO
                : handD;
  const flying = phase === 1 && shot && c.arc !== 0;

  const burstAt =
    beat.kind === "make"
      ? { x: RIM_X - 96, y: RIM_Y - 16 }
      : beat.kind === "block"
        ? { x: dAt.x - 30, y: dAt.y - sd.H * kd - 40 }
        : beat.kind === "end"
          ? { x: W / 2, y: RIM_Y }
          : { x: oAt.x, y: oAt.y - so.H * ko - 40 };

  // The home floor belongs to the first player picked: his team's colors on the apron and lane.
  const kit = players.a.kit;
  const home = {
    apron: kit.jersey ?? "var(--court-wood-dark)",
    paint: kit.trim && luminance(kit.trim) < 0.75 ? kit.trim : (kit.jersey ?? "var(--court-paint)"),
  };

  const t = Math.max(80, ms * 0.8);
  const figure = (
    side: Side,
    p: { x: number; y: number; k: number },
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
          transform: `translate(${p.x}px, ${p.y + m.jump}px) scale(${p.k})`,
          transition: `transform ${t}ms ${EASE}`,
        }}
      >
        <ellipse
          cx={0}
          cy={-m.jump / p.k - 1}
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
              transition: `rotate ${t}ms ${EASE}`,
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
  const order: [Side, { x: number; y: number; k: number }][] = [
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
        <Gym apron={home.apron} paint={home.paint} cheer={cheer} />
        <Hoop shake={c.rimShake} snap={c.netSnap} />
        {order.map(([side, p]) =>
          side === off ? figure(off, p, poseO, c.o, false) : figure(def, p, poseD, c.d, true),
        )}
        <g
          style={{
            transform: `translate(${b.x}px, ${b.y}px)`,
            transition: `transform ${Math.max(80, ms * 0.85)}ms ${flying ? "linear" : EASE}`,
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
