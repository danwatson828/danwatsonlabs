/**
 * The logo: a basketball with its seams. Plain SVG, so the share card and the tab icon (drawn on
 * the server, where CSS variables don't resolve) can pass the theme's colors in as values.
 */
export function BallMark({
  size,
  ball = "var(--ball)",
  ink = "var(--ink)",
  className,
}: {
  size: number;
  ball?: string;
  ink?: string;
  className?: string;
}) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke={ink}
      strokeLinecap="round"
    >
      <circle cx="12" cy="12" r="10.5" fill={ball} strokeWidth="2.2" />
      <path d="M12 1.5V22.5M1.5 12H22.5" strokeWidth="1.5" />
      <path d="M5 4.6Q9.6 12 5 19.4M19 4.6Q14.4 12 19 19.4" strokeWidth="1.5" />
    </svg>
  );
}
