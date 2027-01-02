/** The costliest and the highest-gain calls, as written by pipelines/nfl/calls.py. */
import { happened, where } from "./coach-text";
import type { Choice, Decision } from "./coaches";

export type ListName = "costly" | "smart";
export interface CallFile {
  through: number;
  columns: string[];
  /** In `columns` order, biggest gap first. */
  rows: unknown[][];
}
/** One call. `gap` is points of win probability against the best other option. */
export interface Listed extends Omit<Decision, "won" | "over" | "cost"> {
  gap: number;
  low: number;
  high: number;
  /** Percent of the league that would make the same choice in this spot, that season. */
  usual: number;
  coach: string;
  fake: boolean;
  /** The team's final score, then its opponent's. */
  final: [number, number];
}
const CHOICES: Choice[] = ["go", "field_goal", "punt", "extra_point", "two_point"];

/** A file's rows as calls. */
export function calls(file: CallFile): Listed[] {
  const at = Object.fromEntries(file.columns.map((name, i) => [name, i]));
  return file.rows.map((r) => {
    const get = <T>(name: string) => r[at[name]!] as T;
    const choice = CHOICES[get<number>("choice")]!;
    const values = get<(number | null)[]>("options");
    const names = values.length === 2 ? CHOICES.slice(3) : CHOICES.slice(0, 3);
    const game = get<string>("game");
    return {
      game,
      play: get("play"),
      season: Number(game.slice(0, 4)),
      week: get("week"),
      playoffs: get<number>("playoffs") === 1,
      team: get("team"),
      opponent: get("opponent"),
      home: get<number>("place") === 1,
      neutral: get<number>("place") === 2,
      quarter: get("quarter"),
      seconds: get("seconds"),
      score: get("score"),
      line: get("line"),
      to_go: values.length === 2 ? null : get("to_go"),
      choice,
      options: Object.fromEntries(
        names.flatMap((name, i) => (values[i] === null ? [] : [[name, values[i]! / 1000]])),
      ),
      gap: get("gap"),
      low: get("low"),
      high: get("high"),
      usual: get("usual"),
      coach: get("coach"),
      fake: get<number>("fake") === 1,
      outcome: get("outcome"),
      final: get("final"),
    };
  });
}

// --- Which list ----------------------------------------------------------------------------------

export interface Pick {
  list: ListName;
  season: number | null;
  team: string;
  playoffs: boolean;
}
type Query = { get(name: string): string | null };

/** The list an address asks for. Anything it can't read is left at "all". */
export function readPick(query: Query): Pick {
  const season = Number(query.get("season"));
  const team = query.get("team") ?? "";
  return {
    list: query.get("list") === "smart" ? "smart" : "costly",
    season: Number.isInteger(season) && season >= 1999 && season <= 2100 ? season : null,
    team: /^[A-Z]{2,3}$/.test(team) ? team : "",
    playoffs: query.get("playoffs") === "1",
  };
}
export function toQuery(p: Pick): string {
  const query = new URLSearchParams({ list: p.list });
  if (p.season) query.set("season", String(p.season));
  if (p.team) query.set("team", p.team);
  if (p.playoffs) query.set("playoffs", "1");
  return query.toString();
}
export const picked = (all: Listed[], p: Pick) =>
  all.filter(
    (c) =>
      (!p.season || c.season === p.season) &&
      (!p.team || c.team === p.team) &&
      (!p.playoffs || c.playoffs),
  );

// --- In words ------------------------------------------------------------------------------------

/** "The costliest DET calls in the 2023 playoffs" */
export function title(p: Pick): string {
  const which = p.list === "smart" ? "The highest-gain" : "The costliest";
  const when = p.season
    ? ` in ${p.playoffs ? "the " : ""}${p.season}${p.playoffs ? " playoffs" : ""}`
    : p.playoffs
      ? " in the playoffs since 1999"
      : " since 1999";
  return `${which} ${p.team ? `${p.team} ` : ""}calls${when}`;
}

const NAME: Record<Choice, string> = {
  go: "going for it",
  field_goal: "a field goal",
  punt: "punting",
  extra_point: "the extra point",
  two_point: "going for two",
};
export const CHOSE: Record<Choice, string> = {
  go: "went for it",
  field_goal: "tried a field goal",
  punt: "punted",
  extra_point: "kicked the extra point",
  two_point: "went for two",
};
const byValue = (c: Listed) =>
  (Object.entries(c.options) as [Choice, number][]).sort((a, b) => b[1] - a[1]);

/** What was chosen, and what the model makes of it. Nothing about how it turned out. */
export function verdict(c: Listed): string {
  const did = `${c.team} ${CHOSE[c.choice]}${c.fake ? " on a fake" : ""}.`;
  const other = byValue(c).find(([option]) => option !== c.choice)![0];
  const size = `${c.gap.toFixed(1)} points`;
  return byValue(c)[0]![0] === c.choice
    ? `${did} The model estimates that was ${size} better than ${NAME[other]}.`
    : `${did} The model estimates ${NAME[other]} was ${size} better.`;
}

/** What happened next, kept apart from the verdict. */
export function result(c: Listed): string {
  const [us, them] = c.final;
  const end = us === them ? "tied" : us > them ? "won" : "lost";
  return `${c.team} ${happened(c)}, and ${end} ${us}–${them}.`;
}
export const place = (c: Listed) => `${where({ ...c, won: 0, over: 0, cost: 0 })} · ${c.coach}`;
