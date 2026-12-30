import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The theme's colors for the preview cards, which are drawn on the server and can't read CSS
 * variables. They come from the theme file itself, so the tokens still live in one place.
 */
export function tokens(): (name: string) => string {
  const css = readFileSync(
    join(process.cwd(), "../../packages/ui/src/styles/theme-gamecall.css"),
    "utf8",
  );
  const found = new Map([...css.matchAll(/--([\w-]+):\s*(#\w+);/g)].map((m) => [m[1]!, m[2]!]));
  return (name) => {
    const color = found.get(name);
    if (!color) throw new Error(`no color ${name} in the theme`);
    return color;
  };
}
