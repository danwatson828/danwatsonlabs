/// <reference lib="webworker" />
/**
 * Values decisions off the main thread. Each worker holds a share of the refits; the first also
 * holds the shipped fit, a small file that arrives and answers well before the refits do.
 */
import {
  endings,
  engine,
  gunzip,
  readFits,
  type Action,
  type Answer,
  type Fourth,
  type Next,
  type Values,
} from "@dwl/gamecall-engine";

export type ToWorker =
  { type: "start"; worker: number; workers: number } | { type: "value"; id: number; state: Fourth };
/** What each option can lead to, or null for a kick that isn't offered. */
export type Endings = Partial<Record<Action, Next | null>>;
export type FromWorker =
  | { type: "main"; id: number; answer: Answer; next: Endings }
  | { type: "draws"; id: number; worker: number; values: Values[] }
  | { type: "failed"; part: "main" | "draws" };

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const send = (m: FromWorker) => ctx.postMessage(m);
const AT_ONCE = 5; // refits valued before checking for a newer question

let share = { worker: 0, workers: 1 };
let main: ((s: Fourth) => { answer: Answer; next: Endings }) | undefined;
let draws: ((s: Fourth) => Answer)[] | undefined;
let asked: { id: number; state: Fourth } | undefined;

async function load(name: string) {
  const got = await fetch(`/data/${name}`);
  if (!got.ok) throw new Error(`${name}: ${got.status}`);
  return readFits(await gunzip(await got.arrayBuffer()));
}

const answerMain = () => {
  if (main && asked) send({ type: "main", id: asked.id, ...main(asked.state) });
};

async function answerDraws() {
  if (!draws || !asked) return;
  const { id, state } = asked;
  const values: Values[] = [];
  for (let i = 0; i < draws.length; i += AT_ONCE) {
    for (const answer of draws.slice(i, i + AT_ONCE)) values.push(answer(state).values);
    await new Promise((next) => setTimeout(next));
    if (asked.id !== id) return;
  }
  send({ type: "draws", id, worker: share.worker, values });
}

ctx.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  if (data.type === "value") {
    asked = data;
    answerMain();
    void answerDraws();
    return;
  }
  share = data;
  if (share.worker === 0)
    try {
      const [fit] = await load("model.bin.gz");
      const [answer, next] = [engine(fit!), endings(fit!)];
      main = (s) => ({ answer: answer(s), next: next(s) });
      answerMain();
    } catch {
      send({ type: "failed", part: "main" });
    }
  try {
    const fits = await load("draws.bin.gz");
    draws = fits.filter((_, i) => i % share.workers === share.worker).map(engine);
    void answerDraws();
  } catch {
    send({ type: "failed", part: "draws" });
  }
};
