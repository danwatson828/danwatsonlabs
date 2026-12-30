import { Football } from "./football";

const CSS = (name: string) => `var(--${name})`;

/** A football crossing the first-down line. `size` and `color` are for pictures, which have no CSS. */
export function Logo({ size, color = CSS }: { size?: number; color?: (token: string) => string }) {
  return (
    <svg aria-hidden viewBox="0 0 64 64" width={size} height={size} className="size-10 shrink-0">
      <rect width={64} height={64} rx={14} fill={color("turf")} />
      <path d="M12 0V64M52 0V64" stroke={color("chalk")} strokeOpacity={0.45} strokeWidth={2.5} />
      <path d="M36 0V64" stroke={color("accent")} strokeWidth={6} />
      <g transform="translate(32 32) rotate(-28) scale(0.88)">
        {/* Called, not nested: the card renderer allows only plain elements in an svg. */}
        {Football({ color })}
      </g>
    </svg>
  );
}
