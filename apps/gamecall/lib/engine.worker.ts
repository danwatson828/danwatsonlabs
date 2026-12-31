/// <reference lib="webworker" />
/**
 * Values decisions off the main thread. Each worker holds a share of the refits; the first also
 * holds the shipped fit, a small file that arrives and answers well before the refits do.
 */
import {
  endings,
  engine,
  flips,
  gunzip,
  needsEnding,
  readEndings,
  readFits,
  withEndings,
  type Action,
  type Answer,
  type BreakEven,
  type Fit,
  type Flip,
  type Fourth,
  type Line,
  type Next,
  type Situation,
  type Values,
} from "@dwl/gamecall-engine";

export type ToWorker =
  | { type: "start"; worker: number; workers: number }
  | { type: "value"; id: number; state: Fourth }
  | { type: "flips"; id: number; situation: Situation; line: Line };
/** What each option can lead to, or null for a kick that isn't offered. */
export type Endings = Partial<Record<Action, Next | null>>;
export interface Main {
  answer: Answer;
  next: Endings;
  breakEven: BreakEven | null;
}
export type FromWorker =
  | ({ type: "main"; id: number } & Main)
  | { type: "flips"; id: number; flips: Flip[] }
  | { type: "draws"; id: number; worker: number; values: Values[] }
  | { type: "failed"; part: "main" | "draws" };

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const send = (m: FromWorker) => ctx.postMessage(m);
const AT_ONCE = 5; // refits valued before checking for a newer question

let share = { worker: 0, workers: 1 };
let main: ((s: Fourth) => Main) | undefined;
let shipped: ReturnType<typeof engine> | undefined;
let draws: ((s: Fourth) => Answer)[] | undefined;
let asked: { id: number; state: Fourth } | undefined;

async function load(name: string) {
  const got = await fetch(`/data/${name}`);
  if (!got.ok) throw new Error(`${name}: ${got.status}`);
  return gunzip(await got.arrayBuffer());
}

/** Set once the last-two-minutes file is in. Until then only late answers have to wait. */
let late: "waiting" | "ready" | "failed" = "waiting";

const answerMain = () => {
  if (!main || !asked) return;
  if (late === "ready" || !needsEnding(asked.state))
    send({ type: "main", id: asked.id, ...main(asked.state) });
  else if (late === "failed") send({ type: "failed", part: "main" });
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
  if (data.type === "flips") {
    const { id, situation, line } = data;
    // A flip can move the clock into the last two minutes, so these need that file too.
    if (!shipped || late !== "ready" || asked?.id !== id) return;
    const found = await flips(shipped, situation, line, async () => {
      await new Promise((next) => setTimeout(next));
      return asked?.id === id;
    });
    if (found) send({ type: "flips", id, flips: found });
    return;
  }
  share = data;
  const ending = load("endgame.bin.gz").then(readEndings);
  ending.catch(() => {}); // dealt with where it's needed
  if (share.worker === 0) {
    const prepare = (fit: Fit) => {
      const [answer, next] = [engine(fit), endings(fit)];
      shipped = answer;
      main = (s) => ({ answer: answer(s), next: next(s), breakEven: answer.breakEven(s) });
    };
    try {
      const [fit] = readFits(await load("model.bin.gz"));
      prepare(fit!);
      answerMain();
      try {
        prepare({ ...fit!, ending: (await ending)[0]! });
        late = "ready";
      } catch {
        late = "failed";
      }
      if (asked && needsEnding(asked.state)) answerMain();
    } catch {
      send({ type: "failed", part: "main" });
    }
  }
  try {
    const [fits, [, ...lates]] = await Promise.all([load("draws.bin.gz").then(readFits), ending]);
    draws = withEndings(fits, lates)
      .filter((_, i) => i % share.workers === share.worker)
      .map(engine);
    void answerDraws();
  } catch {
    send({ type: "failed", part: "draws" });
  }
};
