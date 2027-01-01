/// <reference lib="webworker" />
/** Works out call-sheet cells off the main thread, one at a time, until the setup changes. */
import { engine, gunzip, readEndings, readFits, withEndings } from "@dwl/gamecall-engine";
import { league } from "./league";
import { work, type Job, type Setup } from "./sheet";

export type ToSheet = { id: number; setup: Setup; jobs: Job[] };
export type FromSheet =
  { type: "cell"; id: number; job: Job; found: ReturnType<typeof work> } | { type: "failed" };

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const load = async (name: string) => {
  const got = await fetch(`/data/${name}`);
  if (!got.ok) throw new Error(`${name}: ${got.status}`);
  return gunzip(await got.arrayBuffer());
};
const ready = Promise.all(["model.bin.gz", "draws.bin.gz", "endgame.bin.gz"].map(load)).then(
  ([model, refits, late]) => {
    const fits = withEndings([...readFits(model!), ...readFits(refits!)], readEndings(late!));
    const [main, ...draws] = fits.map(engine);
    return { main: main!, draws };
  },
);
ready.catch(() => ctx.postMessage({ type: "failed" } satisfies FromSheet));

let current = 0;
ctx.onmessage = async ({ data }: MessageEvent<ToSheet>) => {
  current = data.id;
  const { main, draws } = await ready;
  // The calls first, in well under a second. Then how sure each one is, which takes the refits.
  for (const refits of [null, draws])
    for (const job of data.jobs) {
      if (current !== data.id) return;
      const found = work(job, data.setup, league, main, refits);
      ctx.postMessage({ type: "cell", id: data.id, job, found } satisfies FromSheet);
      await new Promise((next) => setTimeout(next));
    }
};
