/**
 * The half court, seen from above: the basket at the top, distances in feet from the basket
 * (the engine's court spots). Used live in the game and still for the shot chart.
 */
import type { ReactNode } from "react";

export const COURT = { left: -25, top: -5.25, width: 50, height: 33 };

export function CourtLines() {
  const L = "var(--court-line)";
  const w = 0.35;
  return (
    <g fill="none" stroke={L} strokeWidth={w}>
      <rect
        x={COURT.left}
        y={COURT.top}
        width={COURT.width}
        height={COURT.height}
        fill="var(--court-wood)"
        stroke="none"
      />
      {Array.from({ length: 12 }, (_, i) => (
        <line
          key={i}
          x1={COURT.left}
          x2={COURT.left + COURT.width}
          y1={COURT.top + 2.75 * (i + 1)}
          y2={COURT.top + 2.75 * (i + 1)}
          stroke="var(--court-wood-dark)"
          strokeWidth={0.12}
        />
      ))}
      <rect x={-8} y={COURT.top} width={16} height={19} fill="var(--court-paint)" />
      <path d="M -6 13.75 A 6 6 0 0 0 6 13.75" />
      <path d="M -6 13.75 A 6 6 0 0 1 6 13.75" strokeDasharray="1 1" />
      <path d={`M -22 ${COURT.top} L -22 8.95 A 23.75 23.75 0 0 0 22 8.95 L 22 ${COURT.top}`} />
      <path d="M -4 0 A 4 4 0 0 0 4 0" />
      <line
        x1={COURT.left}
        x2={COURT.left + COURT.width}
        y1={COURT.top}
        y2={COURT.top}
        strokeWidth={0.6}
      />
      <line x1={-3} x2={3} y1={-1.25} y2={-1.25} stroke="var(--ink)" strokeWidth={0.5} />
      <line x1={0} x2={0} y1={-1.25} y2={-0.75} stroke="var(--rim)" strokeWidth={0.3} />
      <circle cx={0} cy={0} r={0.75} stroke="var(--rim)" strokeWidth={0.35} />
    </g>
  );
}

export function Court({
  children,
  label,
  className,
}: {
  children?: ReactNode;
  label: string;
  className?: string;
}) {
  return (
    <svg
      viewBox={`${COURT.left} ${COURT.top} ${COURT.width} ${COURT.height}`}
      className={className}
      role="img"
      aria-label={label}
    >
      <CourtLines />
      {children}
    </svg>
  );
}
