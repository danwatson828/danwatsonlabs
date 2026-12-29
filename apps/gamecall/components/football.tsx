/** A football about 56 wide, centered on 0,0. Goes inside an svg. */
export function Football() {
  return (
    <>
      <path
        d="M-28 0Q-14 -19 0 -19T28 0Q14 19 0 19T-28 0Z"
        fill="var(--ball)"
        stroke="var(--ball-dark)"
        strokeWidth={3}
      />
      <path
        d="M-10 -4H10M-6 -9V1M0 -9V1M6 -9V1"
        stroke="var(--chalk)"
        strokeWidth={3}
        strokeLinecap="round"
      />
    </>
  );
}
