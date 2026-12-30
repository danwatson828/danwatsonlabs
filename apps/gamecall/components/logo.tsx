const CSS = (name: string) => `var(--${name})`;

/** A 4 whose crossbar drives forward. `size` and `color` are for pictures, which have no CSS. */
export function Logo({ size, color = CSS }: { size?: number; color?: (token: string) => string }) {
  return (
    <svg aria-hidden viewBox="0 0 64 64" width={size} height={size} className="size-10 shrink-0">
      <rect width={64} height={64} rx={14} fill={color("accent")} />
      {/* Same shape as app/icon.svg. The second loop runs the other way, so it cuts the hole. */}
      <path
        d="M31 9H38V33H44V26L57 37L44 48V41H38V55H30V41H8V34ZM30 21L19 33H30Z"
        fill={color("accent-text")}
      />
    </svg>
  );
}
