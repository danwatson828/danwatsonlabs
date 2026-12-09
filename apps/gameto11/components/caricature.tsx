/**
 * The cartoon players: flat construction-paper cutouts with big round heads and big eyes.
 * Real measurements still set the shape: height sets the size, weight the build and wingspan
 * the arms. Skin, hair and extras come from the player's look (lib/looks.ts); team colors
 * arrive as data in `kit`. Units are inches, feet on y = 0, facing right unless mirrored.
 */
import type { Body } from "@dwl/gameto11-engine";
import type { Kit } from "@/lib/colors";
import { hairVar, skinVar, type Look } from "@/lib/looks";

export type Pose = "stand" | "dribble" | "shoot" | "guard" | "block" | "celebrate" | "sad";

export interface Shape {
  H: number;
  R: number;
  headY: number;
  y0: number;
  y1: number;
  y2: number;
  sw: number;
  armL: number;
  /** Half the figure's width at its widest, for layout. */
  half: number;
}

type Measures = Pick<Body, "heightIn" | "weightLb" | "wingspanIn">;

export function shape(body: Measures): Shape {
  const H = body.heightIn;
  const bmi = (703 * body.weightLb) / (H * H);
  const R = 0.15 * H;
  const headY = -H + R;
  const y0 = -H + 2 * R - 0.03 * H;
  const sw = Math.min(0.18, Math.max(0.1, 0.12 + (bmi - 24) * 0.005)) * H;
  const armL = Math.max(0.24 * H, ((body.wingspanIn - 2 * sw) / 2) * 0.62);
  return {
    H,
    R,
    headY,
    y0,
    y1: -0.34 * H,
    y2: -0.2 * H,
    sw,
    armL,
    half: Math.max(sw + armL * 0.45, R * 1.1),
  };
}

/** Arm angles in degrees: 0 hangs down, 90 points forward, 180 straight up; negative swings back. */
const ARMS: Record<Pose, [front: number, back: number]> = {
  stand: [18, -18],
  dribble: [48, -28],
  shoot: [168, 150],
  guard: [82, -82],
  block: [178, -35],
  celebrate: [148, -148],
  sad: [6, -6],
};

const INK = "var(--ink)";

function Hair({ s, look, trim }: { s: Shape; look: Look; trim: string }) {
  const { R, headY: y } = s;
  const color = hairVar(look);
  const cap = (chord: number) => {
    const a = Math.asin(chord);
    const x = R * Math.cos(a);
    const cy = y - R * chord;
    return `M ${-x} ${cy} A ${R} ${R} 0 0 1 ${x} ${cy} Z`;
  };
  const parts: React.ReactNode[] = [];
  switch (look.hair) {
    case "bald":
      parts.push(
        <ellipse
          key="shine"
          cx={-R * 0.4}
          cy={y - R * 0.62}
          rx={R * 0.2}
          ry={R * 0.1}
          fill="var(--eye)"
          opacity={0.55}
        />,
      );
      break;
    case "crop":
      parts.push(<path key="h" d={cap(0.5)} fill={color} stroke={INK} strokeWidth={s.H * 0.01} />);
      break;
    case "flat-top":
      parts.push(
        <rect
          key="t"
          x={-R * 0.78}
          y={y - R * 1.38}
          width={R * 1.56}
          height={R * 0.75}
          rx={R * 0.08}
          fill={color}
          stroke={INK}
          strokeWidth={s.H * 0.01}
        />,
        <path key="h" d={cap(0.55)} fill={color} />,
      );
      break;
    case "side-part":
      // Combed over from a part on the back of the head, with a swoop up front: Stockton's.
      parts.push(
        <path key="h" d={cap(0.48)} fill={color} stroke={INK} strokeWidth={s.H * 0.01} />,
        <ellipse
          key="swoop"
          cx={R * 0.3}
          cy={y - R * 0.74}
          rx={R * 0.58}
          ry={R * 0.27}
          transform={`rotate(-10 ${R * 0.3} ${y - R * 0.74})`}
          fill={color}
          stroke={INK}
          strokeWidth={s.H * 0.008}
        />,
        <path
          key="part"
          d={`M ${-R * 0.42} ${y - R * 0.9} Q ${-R * 0.3} ${y - R * 0.72} ${-R * 0.12} ${y - R * 0.6}`}
          fill="none"
          stroke={INK}
          strokeWidth={s.H * 0.008}
          strokeLinecap="round"
        />,
      );
      break;
    case "mop":
      parts.push(
        <path key="h" d={cap(0.2)} fill={color} stroke={INK} strokeWidth={s.H * 0.01} />,
        ...[-0.55, -0.15, 0.25].map((dx) => (
          <circle key={dx} cx={dx * R} cy={y - R * 0.22} r={R * 0.24} fill={color} />
        )),
      );
      break;
    case "braids": {
      // Cornrows: a close cap with rows running front to back.
      parts.push(<path key="h" d={cap(0.5)} fill={color} stroke={INK} strokeWidth={s.H * 0.01} />);
      for (const h of [0.62, 0.76, 0.9]) {
        const x = R * Math.sqrt(1 - h * h) * 0.92;
        parts.push(
          <path
            key={h}
            d={`M ${-x} ${y - R * h} Q 0 ${y - R * (h + 0.12)} ${x} ${y - R * h}`}
            fill="none"
            stroke={INK}
            strokeWidth={s.H * 0.008}
          />,
        );
      }
      break;
    }
    case "dreads":
      parts.push(<path key="h" d={cap(0.4)} fill={color} stroke={INK} strokeWidth={s.H * 0.01} />);
      break; // the locs hang behind the head
    case "long":
      parts.push(<path key="h" d={cap(0.3)} fill={color} stroke={INK} strokeWidth={s.H * 0.01} />);
      break; // the rest falls behind the head
    case "afro":
      break; // drawn behind the head
  }
  if (look.extras.includes("headband"))
    parts.push(
      <rect
        key="band"
        x={-R * 1.01}
        y={y - R * 0.6}
        width={R * 2.02}
        height={R * 0.24}
        rx={R * 0.05}
        fill={trim}
        stroke={INK}
        strokeWidth={s.H * 0.008}
      />,
    );
  return <>{parts}</>;
}

function Face({ s, look, pose }: { s: Shape; look: Look; pose: Pose }) {
  const { R, headY: y } = s;
  const lw = s.H * 0.009;
  const look1 = R * 0.12; // pupils look forward
  const eyes = [-1, 1].map((side) => {
    const cx = side * R * 0.3 + R * 0.1;
    const cy = y - R * 0.08;
    return (
      <g key={side}>
        <ellipse
          cx={cx}
          cy={cy}
          rx={R * 0.3}
          ry={R * 0.38}
          fill="var(--eye)"
          stroke={INK}
          strokeWidth={lw}
        />
        <circle cx={cx + look1} cy={cy + (pose === "sad" ? R * 0.1 : 0)} r={R * 0.08} fill={INK} />
        {pose === "sad" && (
          <path
            d={`M ${cx - R * 0.3} ${cy - R * 0.12} L ${cx + R * 0.3} ${cy - R * 0.2}`}
            stroke={INK}
            strokeWidth={lw}
          />
        )}
      </g>
    );
  });
  const mx = R * 0.12;
  const my = y + R * 0.52;
  const mouth =
    pose === "celebrate" || pose === "block" ? (
      <ellipse cx={mx} cy={my} rx={R * 0.17} ry={R * 0.13} fill={INK} />
    ) : pose === "sad" ? (
      <path
        d={`M ${mx - R * 0.16} ${my + R * 0.06} Q ${mx} ${my - R * 0.08} ${mx + R * 0.16} ${my + R * 0.06}`}
        fill="none"
        stroke={INK}
        strokeWidth={lw}
        strokeLinecap="round"
      />
    ) : (
      <path
        d={`M ${mx - R * 0.15} ${my} L ${mx + R * 0.15} ${my}`}
        stroke={INK}
        strokeWidth={lw}
        strokeLinecap="round"
      />
    );
  // A full beard: along the jaw and round the chin, under the mouth.
  const beard = look.extras.includes("beard") && (
    <path
      d={`M ${R * 0.94} ${y + R * 0.34} A ${R} ${R} 0 0 1 ${-R * 0.9} ${y + R * 0.42} L ${-R * 0.55} ${y + R * 0.36} Q ${mx} ${y + R * 0.95} ${R * 0.62} ${y + R * 0.36} Z`}
      fill={hairVar(look)}
      stroke={INK}
      strokeWidth={lw * 0.7}
    />
  );
  return (
    <>
      {eyes}
      {beard}
      {mouth}
      {look.extras.includes("goggles") && (
        <g fill="none" stroke={INK} strokeWidth={lw * 2}>
          <ellipse cx={-R * 0.2} cy={y - R * 0.08} rx={R * 0.38} ry={R * 0.44} />
          <ellipse cx={R * 0.4} cy={y - R * 0.08} rx={R * 0.38} ry={R * 0.44} />
          <path
            d={`M ${-R * 0.58} ${y - R * 0.1} L ${-R} ${y - R * 0.2} M ${R * 0.78} ${y - R * 0.1} L ${R} ${y - R * 0.2}`}
          />
        </g>
      )}
      {look.extras.includes("mustache") && (
        <rect
          x={mx - R * 0.25}
          y={my - R * 0.2}
          width={R * 0.5}
          height={R * 0.12}
          rx={R * 0.06}
          fill={hairVar(look)}
        />
      )}
      {look.extras.includes("goatee") && (
        <path
          d={`M ${mx - R * 0.12} ${my + R * 0.12} L ${mx + R * 0.12} ${my + R * 0.12} L ${mx} ${my + R * 0.34} Z`}
          fill={hairVar(look)}
        />
      )}
    </>
  );
}

export function Figure({
  body,
  kit,
  number,
  look,
  pose = "stand",
  mirror = false,
}: {
  body: Measures;
  kit: Kit;
  number: string | null;
  look: Look;
  pose?: Pose;
  mirror?: boolean;
}) {
  const s = shape(body);
  const { H, R, sw } = s;
  const lw = H * 0.011;
  const jersey = kit.jersey ?? "var(--accent)";
  const trim = kit.trim ?? "var(--pop)";
  const skin = skinVar(look);
  const numFill = kit.numberInk === "white" ? "var(--court-line)" : INK;
  const shY = s.y0 + 0.05 * H;
  const legX = sw * 0.5;
  // Short shorts stop well above the knee; everyone else's reach it.
  const hem = look.extras.includes("short-shorts") ? s.y1 + (s.y2 - s.y1) * 0.42 : s.y2;
  const notch = (hem - s.y1) * 0.22;
  const socks = look.extras.includes("tube-socks");
  const [front, back] = ARMS[pose];
  const arm = (side: 1 | -1, deg: number) => {
    const t = (deg * Math.PI) / 180;
    const x0 = side * sw * 0.9;
    const x1 = x0 + s.armL * Math.sin(t);
    const y1 = shY + s.armL * Math.cos(t);
    return (
      <g key={side}>
        <line
          x1={x0}
          y1={shY}
          x2={x1}
          y2={y1}
          stroke={INK}
          strokeWidth={H * 0.06 + lw * 2}
          strokeLinecap="round"
        />
        <line
          x1={x0}
          y1={shY}
          x2={x1}
          y2={y1}
          stroke={skin}
          strokeWidth={H * 0.06}
          strokeLinecap="round"
        />
        <circle cx={x1} cy={y1} r={H * 0.045} fill={skin} stroke={INK} strokeWidth={lw} />
      </g>
    );
  };
  return (
    <g transform={mirror ? "scale(-1 1)" : undefined}>
      {arm(-1, back)}
      {/* legs and shoes */}
      {([-1, 1] as const).map((side) => (
        <g key={side}>
          <rect
            x={side * legX - H * 0.035}
            y={hem - 1}
            width={H * 0.07}
            height={-hem - H * 0.03}
            fill={skin}
            stroke={INK}
            strokeWidth={lw}
          />
          {socks && (
            <g>
              <rect
                x={side * legX - H * 0.04}
                y={-H * 0.17}
                width={H * 0.08}
                height={H * 0.14}
                fill="var(--court-line)"
                stroke={INK}
                strokeWidth={lw}
              />
              {[0.13, 0.105].map((t) => (
                <line
                  key={t}
                  x1={side * legX - H * 0.04}
                  x2={side * legX + H * 0.04}
                  y1={-H * t}
                  y2={-H * t}
                  stroke={trim}
                  strokeWidth={H * 0.012}
                />
              ))}
            </g>
          )}
          <ellipse
            cx={side * legX + H * 0.03}
            cy={-H * 0.03}
            rx={H * 0.075}
            ry={H * 0.035}
            fill={INK}
          />
        </g>
      ))}
      {/* shorts */}
      <path
        d={`M ${-sw * 1.06} ${s.y1} L ${sw * 1.06} ${s.y1} L ${sw * 1.1} ${hem} L ${H * 0.02} ${hem} L 0 ${hem - notch} L ${-H * 0.02} ${hem} L ${-sw * 1.1} ${hem} Z`}
        fill={jersey}
        stroke={INK}
        strokeWidth={lw}
        strokeLinejoin="round"
      />
      <path
        d={`M ${-sw * 1.08} ${hem - H * 0.02} L ${-H * 0.03} ${hem - H * 0.02} M ${H * 0.03} ${hem - H * 0.02} L ${sw * 1.08} ${hem - H * 0.02}`}
        stroke={trim}
        strokeWidth={H * 0.012}
      />
      {/* jersey: a rounded cutout block */}
      <path
        d={`M ${-sw} ${s.y0 + H * 0.05} Q ${-sw} ${s.y0} ${-sw + H * 0.05} ${s.y0} L ${sw - H * 0.05} ${s.y0} Q ${sw} ${s.y0} ${sw} ${s.y0 + H * 0.05} L ${sw * 1.06} ${s.y1} L ${-sw * 1.06} ${s.y1} Z`}
        fill={jersey}
        stroke={INK}
        strokeWidth={lw}
        strokeLinejoin="round"
      />
      <path
        d={`M ${-R * 0.35} ${s.y0} Q 0 ${s.y0 + R * 0.45} ${R * 0.35} ${s.y0}`}
        fill="none"
        stroke={trim}
        strokeWidth={H * 0.012}
      />
      {number !== null && (
        <text
          x={0}
          y={s.y0 + (s.y1 - s.y0) * 0.68}
          textAnchor="middle"
          fontSize={sw * 0.95}
          fill={numFill}
          stroke={trim}
          strokeWidth={H * 0.006}
          paintOrder="stroke"
          fontFamily="var(--font-display)"
          transform={mirror ? "scale(-1 1)" : undefined}
        >
          {number}
        </text>
      )}
      {arm(1, front)}
      {/* head */}
      {look.hair === "long" && (
        <rect
          x={-R * 1.12}
          y={s.headY - R * 1.05}
          width={R * 1.42}
          height={R * 2.05}
          rx={R * 0.5}
          fill={hairVar(look)}
          stroke={INK}
          strokeWidth={lw}
        />
      )}
      {look.hair === "dreads" &&
        [-1.14, -0.92, -0.7, -0.48, -0.26].map((x, i) => (
          <rect
            key={x}
            x={x * R}
            y={s.headY - R * 0.75}
            width={R * 0.21}
            height={R * (2.05 - i * 0.14)}
            rx={R * 0.1}
            fill={hairVar(look)}
            stroke={INK}
            strokeWidth={lw * 0.8}
          />
        ))}
      {look.hair === "afro" && (
        <circle
          cx={0}
          cy={s.headY - R * 0.2}
          r={R * 1.3}
          fill={hairVar(look)}
          stroke={INK}
          strokeWidth={lw}
        />
      )}
      <circle
        cx={-R * 0.98}
        cy={s.headY + R * 0.08}
        r={R * 0.2}
        fill={skin}
        stroke={INK}
        strokeWidth={lw}
      />
      <circle cx={0} cy={s.headY} r={R} fill={skin} stroke={INK} strokeWidth={lw} />
      <Hair s={s} look={look} trim={trim} />
      <Face s={s} look={look} pose={pose} />
    </g>
  );
}

/** Head and shoulders, for cards and lists. */
export function Avatar(
  props: Parameters<typeof Figure>[0] & { className?: string; label: string },
) {
  const s = shape(props.body);
  const top = -s.H - s.R * 0.45;
  const h = s.y1 - top;
  const w = h;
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
