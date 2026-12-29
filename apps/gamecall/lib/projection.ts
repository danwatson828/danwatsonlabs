/** The field as a camera on the near sideline sees it. Yards run 0 to 120 with both end zones;
 * depth runs 0 at the near sideline to 1 at the far one. */
export const WIDTH = 1200;
export const HEIGHT = 530;
const NEAR = 485;
const DEEP = 415;
const SHRINK = 0.3;

export const scale = (depth: number) => 1 / (1 + SHRINK * depth);
export const px = (yard: number, depth: number) =>
  WIDTH / 2 + (yard - 60) * (WIDTH / 120) * scale(depth);
export const py = (depth: number) => NEAR - DEEP * depth * (1 + SHRINK) * scale(depth);
export const yardAt = (x: number, depth: number) =>
  60 + (x - WIDTH / 2) / ((WIDTH / 120) * scale(depth));

const point = (yard: number, depth: number) =>
  `${px(yard, depth).toFixed(1)},${py(depth).toFixed(1)}`;
/** A patch of ground, for a polygon's `points`. */
export const patch = (from: number, to: number, near = 0, far = 1) =>
  [point(from, near), point(to, near), point(to, far), point(from, far)].join(" ");

const lean = (yard: number) => (px(yard, 1) - px(yard, 0)) / (py(1) - py(0));
/** Lays text flat on the ground, reading across the field. */
export const across = (yard: number, depth: number) =>
  `matrix(${scale(depth)} 0 ${lean(yard).toFixed(3)} 0.8 ${px(yard, depth).toFixed(1)} ${py(depth).toFixed(1)})`;
/** Lays text flat on the ground, reading away from the camera. */
export const away = (yard: number, depth: number) =>
  `matrix(${(-lean(yard)).toFixed(3)} -1 ${scale(depth)} 0 ${px(yard, depth).toFixed(1)} ${py(depth).toFixed(1)})`;
