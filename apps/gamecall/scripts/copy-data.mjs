/**
 * Copies the packed models and the coach grades (data/nfl/gamecall, written by pipelines/nfl) into
 * public/data, which is git-ignored: data/nfl/gamecall is the one source.
 */
import { cpSync, mkdirSync } from "node:fs";

const from = new URL("../../../data/nfl/gamecall/", import.meta.url);
const to = new URL("../public/data/", import.meta.url);

mkdirSync(to, { recursive: true });
cpSync(new URL("coaches/", from), new URL("coaches/", to), { recursive: true });
for (const file of ["model.bin.gz", "draws.bin.gz"]) cpSync(new URL(file, from), new URL(file, to));
