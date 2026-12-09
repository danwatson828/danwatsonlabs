/**
 * The cartoon players, built from real measurements: height, weight (build) and wingspan
 * (arm length) set the shape. Everyone gets the generic cartoon face in the theme's one neutral
 * shade (PRD: featured caricatures come later); hair varies by player so two never look alike.
 * Units are inches, feet on y = 0. Team colors arrive as data in `kit`.
 */
import type { Body } from "@dwl/gameto11-engine";
import type { Kit } from "@/lib/colors";
import { hashString } from "@dwl/gameto11-engine";

export interface Shape {
  H: number;
  headR: number;
  headY: number;
  shY: number;
  hipY: number;
  kneeY: number;
  sw: number;
  waist: number;
  legW: number;
  armL: number;
  handX: number;
  handY: number;
  /** Half the figure's width at its widest, for layout. */
  half: number;
}

const ARM_ANGLE = (16 * Math.PI) / 180;

export function shape(body: Pick<Body, "heightIn" | "weightLb" | "wingspanIn">): Shape {
  const H = body.heightIn;
  const bmi = (703 * body.weightLb) / (H * H);
  const headR = 0.082 * H;
  const headY = -H + headR;
  const shY = -H + 2 * headR + 0.025 * H;
  const hipY = -0.5 * H;
  const kneeY = -0.27 * H;
  const sw = Math.min(0.175, Math.max(0.1, 0.118 + (bmi - 24) * 0.0045)) * H;
  const armL = Math.max(0.3 * H, (body.wingspanIn - 2 * sw) / 2);
  const handX = sw + armL * Math.sin(ARM_ANGLE);
  const handY = shY + 1.5 + armL * Math.cos(ARM_ANGLE);
  return {
    H,
    headR,
    headY,
    shY,
    hipY,
    kneeY,
    sw,
    waist: sw * 0.8,
    legW: sw * 0.42,
    armL,
    handX,
    handY,
    half: handX + 0.03 * H,
  };
}

const INK = "var(--ink)";
const SKIN = "var(--skin)";

function Hair({ s, style, trim }: { s: Shape; style: number; trim: string }) {
  const { headR: r, headY: y } = s;
  switch (style) {
    case 0: // shaved, with a shine
      return (
        <ellipse
          cx={-r * 0.35}
          cy={y - r * 0.55}
          rx={r * 0.22}
          ry={r * 0.12}
          fill="var(--panel)"
          opacity={0.7}
        />
      );
    case 1: // flat-top
      return (
        <rect
          x={-r * 0.92}
          y={y - r * 1.45}
          width={r * 1.84}
          height={r * 0.75}
          rx={r * 0.15}
          fill={INK}
        />
      );
    case 2: // close crop
      return (
        <path
          d={`M ${-r} ${y - r * 0.1} A ${r} ${r} 0 0 1 ${r} ${y - r * 0.1} L ${r * 0.85} ${y - r * 0.35} A ${r * 0.9} ${r * 0.75} 0 0 0 ${-r * 0.85} ${y - r * 0.35} Z`}
          fill={INK}
        />
      );
    default: // headband
      return (
        <g>
          <path d={`M ${-r} ${y - r * 0.1} A ${r} ${r} 0 0 1 ${r} ${y - r * 0.1}`} fill={INK} />
          <rect
            x={-r * 1.02}
            y={y - r * 0.42}
            width={r * 2.04}
            height={r * 0.3}
            rx={r * 0.1}
            fill={trim}
            stroke={INK}
            strokeWidth={0.6}
          />
        </g>
      );
  }
}

export function Figure({
  body,
  kit,
  number,
  slug,
  mirror = false,
}: {
  body: Pick<Body, "heightIn" | "weightLb" | "wingspanIn">;
  kit: Kit;
  number: string | null;
  slug: string;
  mirror?: boolean;
}) {
  const s = shape(body);
  const jersey = kit.jersey ?? "var(--accent)";
  const trim = kit.trim ?? "var(--pop)";
  const numFill = kit.numberInk === "white" ? "var(--court-line)" : INK;
  const style = hashString(slug) % 4;
  const sw = 0.9; // outline, inches
  const shortsY = s.hipY - 0.02 * s.H;
  const shortsBottom = s.kneeY - 0.02 * s.H;
  const legX = s.waist * 0.52;
  const armW = s.sw * 0.34;
  const arm = (side: 1 | -1) => {
    const x0 = side * (s.sw - armW * 0.3);
    const y0 = s.shY + armW * 0.5;
    return { x0, y0, x1: side * s.handX, y1: s.handY };
  };
  return (
    <g transform={mirror ? "scale(-1 1)" : undefined}>
      {/* arms: ink outline under skin */}
      {([-1, 1] as const).map((side) => {
        const a = arm(side);
        return (
          <g key={side}>
            <line
              x1={a.x0}
              y1={a.y0}
              x2={a.x1}
              y2={a.y1}
              stroke={INK}
              strokeWidth={armW + sw * 2}
              strokeLinecap="round"
            />
            <line
              x1={a.x0}
              y1={a.y0}
              x2={a.x1}
              y2={a.y1}
              stroke={SKIN}
              strokeWidth={armW}
              strokeLinecap="round"
            />
          </g>
        );
      })}
      {/* legs */}
      {([-1, 1] as const).map((side) => (
        <g key={side}>
          <line
            x1={side * legX}
            y1={shortsBottom - 2}
            x2={side * legX}
            y2={-3}
            stroke={INK}
            strokeWidth={s.legW + sw * 2}
            strokeLinecap="round"
          />
          <line
            x1={side * legX}
            y1={shortsBottom - 2}
            x2={side * legX}
            y2={-3}
            stroke={SKIN}
            strokeWidth={s.legW}
            strokeLinecap="round"
          />
          <ellipse
            cx={side * (legX + s.legW * 0.35)}
            cy={-1.6}
            rx={s.legW * 0.95}
            ry={2}
            fill={INK}
          />
        </g>
      ))}
      {/* shorts */}
      <path
        d={`M ${-s.waist * 1.02} ${shortsY} L ${s.waist * 1.02} ${shortsY} L ${s.waist * 1.12} ${shortsBottom} L ${s.legW * 0.15} ${shortsBottom} L 0 ${shortsBottom - 3} L ${-s.legW * 0.15} ${shortsBottom} L ${-s.waist * 1.12} ${shortsBottom} Z`}
        fill={jersey}
        stroke={INK}
        strokeWidth={sw}
        strokeLinejoin="round"
      />
      <line
        x1={-s.waist * 1.1}
        y1={shortsBottom - 1.4}
        x2={-s.legW * 0.2}
        y2={shortsBottom - 1.4}
        stroke={trim}
        strokeWidth={1.1}
      />
      <line
        x1={s.legW * 0.2}
        y1={shortsBottom - 1.4}
        x2={s.waist * 1.1}
        y2={shortsBottom - 1.4}
        stroke={trim}
        strokeWidth={1.1}
      />
      {/* jersey */}
      <path
        d={`M ${-s.sw} ${s.shY + 1} Q ${-s.sw} ${s.shY - 0.5} ${-s.sw + 3} ${s.shY - 0.5} L ${-s.headR * 0.45} ${s.shY - 0.5} L 0 ${s.shY + s.headR * 0.5} L ${s.headR * 0.45} ${s.shY - 0.5} L ${s.sw - 3} ${s.shY - 0.5} Q ${s.sw} ${s.shY - 0.5} ${s.sw} ${s.shY + 1} L ${s.waist} ${s.hipY} L ${-s.waist} ${s.hipY} Z`}
        fill={jersey}
        stroke={INK}
        strokeWidth={sw}
        strokeLinejoin="round"
      />
      <path
        d={`M ${-s.headR * 0.45} ${s.shY - 0.2} L 0 ${s.shY + s.headR * 0.5} L ${s.headR * 0.45} ${s.shY - 0.2}`}
        fill="none"
        stroke={trim}
        strokeWidth={1.1}
      />
      {number !== null && (
        <text
          x={0}
          y={s.shY + (s.hipY - s.shY) * 0.62}
          textAnchor="middle"
          fontSize={s.sw * 0.95}
          fill={numFill}
          stroke={trim}
          strokeWidth={0.5}
          paintOrder="stroke"
          fontFamily="var(--font-display)"
          transform={mirror ? `scale(-1 1)` : undefined}
        >
          {number}
        </text>
      )}
      {/* neck and head */}
      <rect
        x={-s.headR * 0.32}
        y={s.headY + s.headR * 0.6}
        width={s.headR * 0.64}
        height={s.shY - s.headY - s.headR * 0.4}
        fill={SKIN}
        stroke={INK}
        strokeWidth={sw}
      />
      <circle
        cx={-s.headR}
        cy={s.headY + s.headR * 0.1}
        r={s.headR * 0.22}
        fill={SKIN}
        stroke={INK}
        strokeWidth={sw}
      />
      <circle
        cx={s.headR}
        cy={s.headY + s.headR * 0.1}
        r={s.headR * 0.22}
        fill={SKIN}
        stroke={INK}
        strokeWidth={sw}
      />
      <circle cx={0} cy={s.headY} r={s.headR} fill={SKIN} stroke={INK} strokeWidth={sw} />
      <Hair s={s} style={style} trim={trim} />
      <circle cx={s.headR * 0.36} cy={s.headY - s.headR * 0.02} r={s.headR * 0.11} fill={INK} />
      <circle cx={-s.headR * 0.36} cy={s.headY - s.headR * 0.02} r={s.headR * 0.11} fill={INK} />
      <path
        d={`M ${-s.headR * 0.55} ${s.headY - s.headR * 0.3} l ${s.headR * 0.35} ${-s.headR * 0.06}`}
        stroke={INK}
        strokeWidth={sw}
        strokeLinecap="round"
      />
      <path
        d={`M ${s.headR * 0.55} ${s.headY - s.headR * 0.3} l ${-s.headR * 0.35} ${-s.headR * 0.06}`}
        stroke={INK}
        strokeWidth={sw}
        strokeLinecap="round"
      />
      <path
        d={`M ${-s.headR * 0.4} ${s.headY + s.headR * 0.38} Q 0 ${s.headY + s.headR * 0.72} ${s.headR * 0.4} ${s.headY + s.headR * 0.38}`}
        fill="none"
        stroke={INK}
        strokeWidth={sw}
        strokeLinecap="round"
      />
    </g>
  );
}

/** Head and shoulders, for cards and lists. */
export function Avatar(
  props: Parameters<typeof Figure>[0] & { className?: string; label: string },
) {
  const s = shape(props.body);
  const top = -s.H - 2;
  const h = s.hipY - top - s.H * 0.08;
  const w = h * 0.9;
  return (
    <svg
      viewBox={`${-w / 2} ${top} ${w} ${h}`}
      className={props.className}
      role="img"
      aria-label={props.label}
    >
      <Figure {...props} />
    </svg>
  );
}
