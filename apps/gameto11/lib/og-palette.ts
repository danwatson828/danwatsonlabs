/**
 * The share card's colors. The card is drawn on the server (next/og), which can't read CSS
 * variables, so these copy the theme's tokens. og-palette.test.ts fails if they drift from
 * packages/ui/src/styles/theme-gameto11.css, so the tokens still live in one place.
 */
export const OG_TOKENS = {
  bg: "--bg",
  ink: "--ink",
  panel: "--panel",
  hot: "--hot",
  pop: "--pop",
  ball: "--ball",
  accent: "--accent",
  board: "--board",
  boardText: "--board-text",
  boardMuted: "--board-muted",
} as const;

export const OG: Record<keyof typeof OG_TOKENS, string> = {
  bg: "#fff8ec",
  ink: "#1a1433",
  panel: "#fffdf8",
  hot: "#ff5a36",
  pop: "#ffc93c",
  ball: "#f0781e",
  accent: "#2a3fd6",
  board: "#1a1433",
  boardText: "#ffd23f",
  boardMuted: "#b7b0d6",
};
