/**
 * The tool's answer, worked out on the server for a link's preview card (docs/adr/020). It's the
 * same engine, files and wording the page uses, so the card and the page can't disagree.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  conclude,
  engine,
  gunzip,
  problems,
  readFits,
  situationText,
  toFourth,
  type Situation,
} from "@dwl/gamecall-engine";
import { league } from "./league";
import { NAME, percent } from "./options";

async function load(name: string) {
  const file = await readFile(join(process.cwd(), "../../data/nfl/gamecall", name));
  return readFits(await gunzip(new Uint8Array(file).buffer)).map(engine);
}

let models: Promise<{ main: ReturnType<typeof engine>; draws: ReturnType<typeof engine>[] }>;
const ready = () =>
  (models ??= Promise.all([load("model.bin.gz"), load("draws.bin.gz")]).then(([main, draws]) => ({
    main: main[0]!,
    draws,
  })));

/** Null for a situation that can't happen. */
export async function answerOf(s: Situation) {
  if (problems(s).length) return null;
  const { main, draws } = await ready();
  const state = toFourth(s, league);
  return conclude(
    state,
    main(state),
    draws.map((draw) => draw(state).values),
  );
}
export type Answered = NonNullable<Awaited<ReturnType<typeof answerOf>>>;

/** "BUF at KC", with seasons unless both are this one. */
export function matchup({ team, neutral }: Situation): string {
  const old = team.home.year !== league.season || team.away.year !== league.season;
  const [away, home] = [team.away, team.home].map((t) => (old ? `${t.year} ${t.code}` : t.code));
  return `${away} ${neutral ? "vs" : "at"} ${home}`;
}

/** The label in words, including why there isn't one. */
export function labelText({ summary, warning }: Answered): string {
  if (summary.label) return summary.label === "clear" ? "Clear call" : "Close call";
  if (warning) return "Weak spot: don’t rely on it";
  return summary.rows[0]!.usual !== null ? "What teams do, not advice" : "Not tested, so no label";
}

export function describe(s: Situation, { summary, warning }: Answered): string {
  const chances = summary.rows.map((r) => `${NAME[r.action]} ${percent(r.win)}`).join(", ");
  return [
    `${matchup(s)}: ${situationText(s)}.`,
    warning ? `${warning.title}.` : "",
    `Chance to win, by the model's estimate: ${chances}.`,
  ]
    .filter(Boolean)
    .join(" ");
}
