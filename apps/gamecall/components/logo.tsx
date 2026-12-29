import { Football } from "./football";

/** A football crossing the first-down line. */
export function Logo() {
  return (
    <svg aria-hidden viewBox="0 0 64 64" className="size-10 shrink-0">
      <rect width={64} height={64} rx={14} fill="var(--turf)" />
      <path d="M12 0V64M52 0V64" stroke="var(--chalk)" strokeOpacity={0.45} strokeWidth={2.5} />
      <path d="M36 0V64" stroke="var(--accent)" strokeWidth={6} />
      <g transform="translate(32 32) rotate(-28) scale(0.88)">
        <Football />
      </g>
    </svg>
  );
}
