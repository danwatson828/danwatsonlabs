/**
 * One definition per term, used by every tooltip and by /glossary, so a word means the same thing
 * on every page.
 */

export interface Term {
  term: string;
  short: string;
  /** Longer explanation for the glossary page. */
  more?: string;
  group: "Forecast" | "Players" | "Cap and tax" | "Contracts" | "Trades";
}

export const GLOSSARY = {
  forecastWins: {
    term: "Forecast wins",
    short:
      "Median final wins across 10,000 simulated seasons. Games already played are banked; only the games left are simulated.",
    group: "Forecast",
  },
  likely: {
    term: "Likely range",
    short: "The middle half of simulated seasons (25th to 75th percentile of final wins).",
    group: "Forecast",
  },
  range80: {
    term: "80% range",
    short:
      "8 in 10 simulated seasons end inside it (10th to 90th percentile). Replayed on six past seasons, these ranges held 77–84% of the time.",
    group: "Forecast",
  },
  top6: {
    term: "Top 6",
    short: "Chance of finishing 1st–6th in the conference: a direct playoff spot.",
    group: "Forecast",
  },
  playIn: {
    term: "Play-in",
    short:
      "Chance of finishing 7th–10th: the play-in tournament decides the last two playoff spots.",
    group: "Forecast",
  },
  sincePre: {
    term: "Change since preseason",
    short:
      "Forecast wins now minus the preseason projection (roster only, before any games). Positive: the team has played its way up.",
    group: "Forecast",
  },
  strength: {
    term: "Strength",
    short:
      "Points per game better (+) or worse (−) than an average team on a neutral floor. Blends the roster projection with results so far.",
    group: "Forecast",
  },
  srs: {
    term: "Results (SRS)",
    short:
      "Simple Rating System: average point margin adjusted for opponents and home court. What the team has actually played like.",
    group: "Forecast",
  },
  roster: {
    term: "Roster projection",
    short:
      "Strength the roster alone predicts: top-8 projected Game Score plus last season's rating, fitted on past seasons.",
    group: "Forecast",
  },
  weight: {
    term: "Weight on results",
    short:
      "How much of the strength estimate comes from this season's games. Grows with games played: about two-thirds by 23 games.",
    group: "Forecast",
  },
  miss: {
    term: "Forecast miss",
    short:
      "Average gap between forecast and actual final wins when the model was replayed on past seasons from the same point in the schedule.",
    group: "Forecast",
  },
  pointValue: {
    term: "Value of a point",
    short:
      "Wins and playoff odds gained if the team plays 1 point per game better from a given date on. Fewer games left, less value.",
    group: "Forecast",
  },
  gameScore: {
    term: "Game Score (GS)",
    short:
      "John Hollinger's one-number box score per game: points and makes, rebounds, assists, steals, blocks, minus misses, fouls and turnovers. About 10 is a solid rotation player; 20+ is a star.",
    group: "Players",
  },
  top8: {
    term: "Top 8",
    short:
      "The team's eight best projected players' Game Scores, added up: the roster strength measure.",
    group: "Players",
  },
  projection: {
    term: "Projection",
    short:
      "Next-season Game Score per game from the last three seasons (weighted 3-2-1), regressed to the mean and aged. Backtested out of sample.",
    group: "Players",
  },
  worth: {
    term: "Worth",
    short:
      "What a player's projected play would cost on the open market this season, from what teams pay per point of Game Score.",
    group: "Contracts",
  },
  surplus: {
    term: "Contract value",
    short:
      "Worth minus salary over every season left on the deal. Negative: paid more than the play is projected to be worth.",
    group: "Contracts",
  },
  nonGuaranteed: {
    term: "Non-guaranteed",
    short:
      "Salary the team owes only if the player is still on the roster on the guarantee date (Jan 10 this season). Waive before then and it's off the books.",
    group: "Contracts",
  },
  playerOption: {
    term: "Player option",
    short:
      "The player decides whether the season is played. Plan as if a player opts out when the market would pay more.",
    group: "Contracts",
  },
  teamOption: {
    term: "Team option",
    short: "The team decides whether to keep the player for that season at the set salary.",
    group: "Contracts",
  },
  dead: {
    term: "Dead money",
    short:
      "Salary still owed to players no longer on the roster (waived or stretched). Counts against the cap and tax.",
    group: "Contracts",
  },
  capHold: {
    term: "Cap hold",
    short:
      "A placeholder charge for a team's own free agent from July 1 until the player signs or is renounced: 120% to 300% of the last salary, by Bird rights (Art. VII §4).",
    group: "Contracts",
  },
  ufa: {
    term: "UFA / RFA",
    short:
      "Unrestricted free agents can sign anywhere. Restricted free agents can be kept by matching an offer sheet.",
    group: "Contracts",
  },
  cap: {
    term: "Salary cap",
    short:
      "$165.0M in 2026-27. Under it, a team can sign free agents with cap room; over it, only with exceptions.",
    group: "Cap and tax",
  },
  tax: {
    term: "Luxury tax",
    short:
      "Charged on Team Salary over $200.4M at the start of the last regular-season game, at rising rates per $6.06M bracket (Art. VII §2(d)).",
    group: "Cap and tax",
  },
  marginal: {
    term: "Tax rate on the next dollar",
    short:
      "What one more dollar of salary costs in tax at the current payroll: $1.00 in the first bracket, up to $4.75 in the fourth, more for repeaters.",
    group: "Cap and tax",
  },
  repeater: {
    term: "Repeater",
    short:
      "A team over the tax in three of the previous four seasons pays higher rates ($3.00 to $6.75 per dollar and up).",
    group: "Cap and tax",
  },
  firstApron: {
    term: "First apron",
    short:
      "$209.0M. Over it, a trade can take back at most 100% of the salary it sends, and several exceptions are off limits.",
    group: "Cap and tax",
  },
  secondApron: {
    term: "Second apron",
    short:
      "$221.7M. Over it, a team can't combine salaries in a trade, send cash, or use the mid-level exception; staying over freezes a future first-round pick.",
    group: "Cap and tax",
  },
  hardCap: {
    term: "Hard cap",
    short:
      "Certain moves (an expanded trade exception, aggregating salaries, sending cash) cap a team at an apron for the rest of the season: it can't go over it for any reason.",
    group: "Cap and tax",
  },
  matching: {
    term: "Salary matching",
    short:
      "Over the cap, incoming salary must fit within a limit set by outgoing salary (Art. VII §6(j)). The trade lab checks it for both teams.",
    group: "Trades",
  },
  stronger: {
    term: "Chance stronger",
    short:
      "Probability the deal raises the team's strength, allowing for how far each player's projection can miss.",
    group: "Trades",
  },
} satisfies Record<string, Term>;

export type TermKey = keyof typeof GLOSSARY;
