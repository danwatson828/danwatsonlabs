/**
 * Copies the packed models (data/nfl/gamecall, written by pipelines/nfl/export_web.py) into
 * public/data, which is git-ignored: data/nfl/gamecall is the one source.
 */
import { cpSync, mkdirSync } from "node:fs";

const from = new URL("../../../data/nfl/gamecall/", import.meta.url);
const to = new URL("../public/data/", import.meta.url);

mkdirSync(to, { recursive: true });
for (const file of ["model.bin.gz", "draws.bin.gz"]) cpSync(new URL(file, from), new URL(file, to));
