/**
 * The open decisions dataset: every graded call since 1999, one row each. Built with the app by
 * scripts/copy-data.mjs from the committed past-games files (data/nfl/gamecall/games), so it always
 * matches the site. The data page prints this list as its dictionary.
 *
 * Only our estimates plus game, team, season, situation and choice (docs/prd/nfl-decisions.md,
 * assumption 6). Nothing about how the play turned out, and none of the source's own text.
 */
export const DATASET = "fourth-down-decisions.csv";

/** The parts of a season file this reads (pipelines/nfl/games/export.py). */
export interface SourceGame {
  id: string;
  season: number;
  week: number;
  playoffs: boolean;
  home: string;
  away: string;
  neutral: boolean;
  spread: number | null;
  roof: string;
  second_half: number;
  plays: (number | null)[][];
  decisions: Record<string, unknown[]>;
}

interface Row {
  game: SourceGame;
  /** The deciding team is at home. */
  home: boolean;
  play: number[];
  /** Chances out of 1,000, for the deciding team. */
  options: (number | null)[];
  chosen: number;
  label: number;
  given_up: number;
}
type Cell = string | number | boolean | null;

const TRY = 5; // stands in for the down
const LABELS = ["none", "close", "clear"];
const FOURTH = ["go", "field_goal", "punt"];
const AFTER = ["extra_point", "two_point"];

const isTry = (r: Row) => r.play[5] === TRY;
const names = (r: Row) => (isTry(r) ? AFTER : FOURTH);
const side = (r: Row, home: number, away: number) => r.play[r.home ? home : away]!;
const chance = (name: string) => (r: Row) => {
  const value = r.options[names(r).indexOf(name)];
  return value === undefined || value === null ? null : value / 10;
};
const best = (r: Row) => {
  const values = r.options.map((v) => v ?? -1);
  return names(r)[values.indexOf(Math.max(...values))]!;
};

type Column = [name: string, meaning: string, value: (r: Row) => Cell];

export const COLUMNS: Column[] = [
  ["game_id", "nflverse's name for the game: season, week, away team, home team", (r) => r.game.id],
  ["season", "The year the season started", (r) => r.game.season],
  ["week", "Week of the season. Playoff weeks carry on the count", (r) => r.game.week],
  ["playoffs", "true in the playoffs", (r) => r.game.playoffs],
  [
    "team",
    "The team making the call, by today's abbreviation",
    (r) => (r.home ? r.game.home : r.game.away),
  ],
  ["opponent", "The other team", (r) => (r.home ? r.game.away : r.game.home)],
  ["at_home", "true if the deciding team is the home team", (r) => r.home],
  ["neutral_site", "true if the game was at a neutral site", (r) => r.game.neutral],
  ["roof", "The kind of stadium roof", (r) => r.game.roof],
  [
    "favored_by",
    "Points the team was favored by before the game. Below zero: the underdog",
    (r) => (r.game.spread === null ? null : (r.home ? 1 : -1) * r.game.spread || 0),
  ],
  ["quarter", "1 to 4, and 5 or more in overtime", (r) => r.play[0]!],
  ["seconds_left", "Seconds left in the quarter or overtime period", (r) => r.play[1]!],
  ["score", "The deciding team's points before the call", (r) => side(r, 3, 4)],
  ["opponent_score", "The other team's points before the call", (r) => side(r, 4, 3)],
  ["timeouts", "The deciding team's timeouts left", (r) => side(r, 8, 9)],
  ["opponent_timeouts", "The other team's timeouts left", (r) => side(r, 9, 8)],
  [
    "gets_second_half",
    "true if the team gets the second-half kickoff. Blank after halftime",
    (r) => (r.play[0]! > 2 ? null : (r.game.second_half === 1) === r.home),
  ],
  [
    "decision",
    "fourth_down, or try: the choice after a touchdown",
    (r) => (isTry(r) ? "try" : "fourth_down"),
  ],
  [
    "yards_to_go",
    "Yards needed for a first down. Blank on a try",
    (r) => (isTry(r) ? null : r.play[6]!),
  ],
  ["yards_to_goal", "Yards to the end zone. Blank on a try", (r) => (isTry(r) ? null : r.play[7]!)],
  [
    "choice",
    "What the team chose: go, field_goal or punt; extra_point or two_point",
    (r) => names(r)[r.chosen]!,
  ],
  [
    "win_go",
    "Our estimate of the chance to win if they go for it, in percent. Blank if not an option",
    chance("go"),
  ],
  ["win_field_goal", "The same, for a field goal", chance("field_goal")],
  ["win_punt", "The same, for a punt", chance("punt")],
  ["win_extra_point", "The same, for an extra point", chance("extra_point")],
  ["win_two_point", "The same, for a two-point try", chance("two_point")],
  ["best", "The option with the highest estimate. On a tie, the first one", best],
  [
    "label",
    "clear, close, or none where the model gives no verdict: overtime until the next score wins, and the end of close games",
    (r) => LABELS[r.label]!,
  ],
  [
    "given_up",
    "Points of win probability the choice gave up against the best option",
    (r) => r.given_up / 10,
  ],
];

export const HEADER = COLUMNS.map(([name]) => name).join(",");

/** One line per decision. No value holds a comma or a quote, which the test checks. */
export function rows(game: SourceGame): string[] {
  return Object.entries(game.decisions).map(([at, d]) => {
    const [options, chosen, label, given_up] = d as [(number | null)[], number, number, number];
    const play = game.plays[Number(at)] as number[];
    const row: Row = { game, home: play[2] === 1, play, options, chosen, label, given_up };
    return COLUMNS.map(([, , value]) => value(row) ?? "").join(",");
  });
}
