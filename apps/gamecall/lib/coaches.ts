/** Coach grades, as written by pipelines/nfl/coaches/report.py. Nothing is computed here. */

/** One coach, coach's season or team. Scores are in points of win probability: 100 is one win. */
export interface Grade {
  /** Graded decisions: fourth downs and tries. */
  n: number;
  /** Against the league's usual choices, shrunk toward average. Per 160 decisions (about a season)
   * for a career or a team, a plain total for a season. */
  score: number;
  low: number;
  high: number;
  rank: number | null;
  rank_low: number | null;
  rank_high: number | null;
  fourth: number;
  tries: number;
  total: number;
  /** Where plays left the team, less what the choice was worth. A total. */
  luck: number;
  luck_low: number;
  luck_high: number;
  luck_chance: number;
  clear: number;
  clear_right: number;
  clear_go: number;
  clear_go_right: number;
  ruled_out: number;
  wins: number;
  losses: number;
  draws: number;
  /** Points a game the other team gave up by its decisions, less what this one did. */
  swing: number;
  swing_close: number;
  gave_up: number;
  fourths: number;
  went: number;
  went_usual: number;
}

export interface Career extends Grade {
  id: string;
  coach: string;
  teams: string[];
  years: [number, number];
}
export interface Season extends Grade {
  id: string;
  coach: string;
  team: string;
  season: number;
}
export interface TeamGrade extends Grade {
  team: string;
}

export interface Repeat {
  correlation: number;
  low: number;
  high: number;
  pairs: number;
  passes: boolean;
}
interface Steady {
  correlation: number;
  kept: number;
  depends: boolean;
}
export interface LeagueSeason {
  season: number;
  n: number;
  clear: number;
  clear_right: number;
  clear_go: number;
  clear_go_right: number;
  fourths: number;
  went: number;
  gave_up: number;
}

export interface Board {
  through: number;
  /** The latest week, only while the newest season is being added week by week. */
  week?: number;
  decisions: number;
  ranked_from: number;
  /** Whether scores repeat from season to season, so ranks can be shown. */
  ranks: boolean;
  steady: { clear_only: Steady; no_small_go: Steady; half_go: Steady };
  repeats: Record<string, Repeat>;
  league: LeagueSeason[];
  careers: Career[];
  teams: TeamGrade[];
}

type Kind = "go" | "field_goal" | "extra_point" | "two_point";
export type Results = Record<`${Kind}_${"tried" | "made" | "expected" | "chance"}`, number> &
  Record<`luck_${"go" | "field_goal" | "punt" | "try"}`, number>;

export type Choice = "go" | "field_goal" | "punt" | "extra_point" | "two_point";
export interface Decision {
  game: string;
  play: number;
  season: number;
  week: number;
  playoffs: boolean;
  team: string;
  opponent: string;
  home: boolean;
  neutral: boolean;
  quarter: number;
  /** Left in the half, or in overtime. */
  seconds: number;
  score: [number, number];
  line: number;
  to_go: number | null;
  choice: Choice;
  outcome: string;
  won: number;
  over: number;
  cost: number;
  /** The chance of winning with each option. */
  options: Partial<Record<Choice, number>>;
}

interface Tenure {
  career: Grade & Results;
  seasons: (Grade & { season: number; team: string })[];
}
export interface Coach {
  id: string;
  coach: string;
  all: Tenure;
  /** Null for a coach who has only been listed in the playoffs. */
  regular: Tenure | null;
  best: Decision[];
  costly: Decision[];
}
