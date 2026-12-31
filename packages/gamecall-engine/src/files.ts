/** The packed models, read from the repo for tests. */
import { readFileSync } from "node:fs";
import { readEndings, withEndings } from "./ending";
import { gunzip, readFits, type Fit } from "./fit";

const DATA = new URL("../../../data/nfl/gamecall/", import.meta.url);
const open = (name: string) => gunzip(new Uint8Array(readFileSync(new URL(name, DATA))).buffer);

/** The shipped fit and the refits, each with its last two minutes. */
export async function allFits(): Promise<{ shipped: Fit; draws: Fit[] }> {
  const files = ["model.bin.gz", "draws.bin.gz", "endgame.bin.gz"].map(open);
  const [model, refits, late] = await Promise.all(files);
  const fits = [...readFits(model!), ...readFits(refits!)];
  const [shipped, ...draws] = withEndings(fits, readEndings(late!));
  return { shipped: shipped!, draws };
}
