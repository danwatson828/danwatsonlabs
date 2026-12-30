const CSS = (name: string) => `var(--${name})`;

/** A football about 56 wide, centered on 0,0. Goes inside an svg. A picture hands in real colors. */
export function Football({ color = CSS }: { color?: (token: string) => string }) {
  return (
    <g>
      <path
        d="M-28 0Q-14 -19 0 -19T28 0Q14 19 0 19T-28 0Z"
        fill={color("ball")}
        stroke={color("ball-dark")}
        strokeWidth={3}
      />
      <path
        d="M-10 -4H10M-6 -9V1M0 -9V1M6 -9V1"
        stroke={color("chalk")}
        strokeWidth={3}
        strokeLinecap="round"
      />
    </g>
  );
}
