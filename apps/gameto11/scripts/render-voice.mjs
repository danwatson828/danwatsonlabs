/**
 * Records Gus Glass's voice: every piece of every line in lib/gus-lines.ts, and every player's
 * name in the index, as small AAC clips in public/voice. The game plays them through Web Audio,
 * so Gus can be as loud as the game needs, which the browser's own speech voice can't be.
 *
 * Needs a Mac (`say` and `afconvert`). Run it after changing a line or adding players:
 *   node scripts/render-voice.mjs
 * Clips that already exist are kept; pass --all to record everything again.
 */
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { clipName, voiceLines } from "../lib/gus-lines.ts";
import { displayName } from "../lib/names.ts";

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "public", "voice");
const index = JSON.parse(
  readFileSync(join(here, "..", "..", "..", "data", "gameto11", "index.json"), "utf8"),
);

/** The Mac's most natural male English voice, a little quicker than its default. */
const VOICE = "Daniel";
const RATE = "200";
const all = process.argv.includes("--all");
const tmp = mkdtempSync(join(tmpdir(), "gus-"));

const jobs = [
  ...voiceLines().map((text) => ({ text, file: join(out, "lines", `${clipName(text)}.aac`) })),
  ...index.index.map((p) => ({ text: displayName(p), file: join(out, "names", `${p.slug}.aac`) })),
].filter((j) => all || !existsSync(j.file));

mkdirSync(join(out, "lines"), { recursive: true });
mkdirSync(join(out, "names"), { recursive: true });

let done = 0;
async function record({ text, file }, n) {
  const aiff = join(tmp, `${n}.aiff`);
  await run("say", ["-v", VOICE, "-r", RATE, "-o", aiff, "--", text]);
  await run("afconvert", ["-f", "adts", "-d", "aac", "-b", "32000", "-c", "1", aiff, file]);
  if (++done % 200 === 0) console.log(`${done} / ${jobs.length}`);
}

const queue = jobs.map((j, n) => () => record(j, n));
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) await job();
  }),
);
rmSync(tmp, { recursive: true, force: true });
console.log(`Recorded ${jobs.length} clips in ${out}`);
