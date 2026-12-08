/**
 * One definition per term, used by every tooltip and by /glossary, so a word means the same thing
 * on every page.
 */

export interface Term {
  term: string;
  short: string;
  /** Longer explanation for the glossary page. */
  more?: string;
  group: "Forecast" | "Players" | "Cap and tax" | "Contracts" | "Trades" | "Draft";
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
      "8 in 10 simulated seasons end inside it (10th to 90th percentile). Replayed on every full season since 2006-07, these ranges held about 8 in 10 of the time.",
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
      "Next-season Game Score per game from a ridge regression on the last three seasons, minutes, box-score shape, years in the league and draft slot. Backtested out of sample.",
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
  pickValue: {
    term: "Pick value",
    short:
      "What a pick is worth: the average market value of four seasons from players taken at that slot (2003-2022 drafts), minus their rookie salaries, priced at today's market. Doesn't count years after the rookie deal.",
    group: "Draft",
  },
  draftCapital: {
    term: "Draft capital",
    short:
      "The pick value of every pick a team holds through 2033, weighted by the chance each one lands where it does and conveys to the team.",
    group: "Draft",
  },
  expectedSlot: {
    term: "Likely slot",
    short:
      "Where the pick lands on average across 2,000 simulated drafts: this season from the forecast and the lottery, later seasons with records drifting back toward .500 as they have since 2013.",
    group: "Draft",
  },
  lottery: {
    term: "Lottery",
    short:
      "The 14 teams that miss the playoffs draw for picks 1-4. The three worst records each have a 14% chance at No. 1; the worst can fall no further than No. 5.",
    group: "Draft",
  },
  protected: {
    term: "Protected pick",
    short:
      'A pick that stays with its team if it lands in a range. "Top-4 protected": the team keeps it at 1-4 and sends it at 5-30. Real deals usually roll the protection to the next year.',
    group: "Draft",
  },
  conveys: {
    term: "Conveys",
    short: "The pick actually goes to the team that's owed it (it landed outside its protection).",
    group: "Draft",
  },
  swap: {
    term: "Pick swap",
    short:
      "The right to trade your pick for another team's in the same draft, used only when theirs is better. The other team still picks, just later.",
    group: "Draft",
  },
  pool: {
    term: "More / less favorable of",
    short:
      'Several teams\' picks are ranked by slot and handed out by rank: "the more favorable of BKN and DAL to WAS" means WAS gets whichever lands earlier.',
    group: "Draft",
  },
  stepien: {
    term: "Stepien rule",
    short:
      "A trade can't leave a team without a first-round pick in two straight future drafts (NBA By-Laws). Any team's first counts, but only one it's sure to get; a protected pick that may not convey doesn't.",
    group: "Draft",
  },
  frozen: {
    term: "Frozen pick",
    short:
      "A team over the second apron at season's end can't trade its first-round pick seven drafts later (CBA Art. VII §2(f)). Over again in two of the next four seasons, that pick drops to No. 30.",
    group: "Draft",
  },
  sevenYears: {
    term: "Seven-year limit",
    short: "Picks can be traded at most seven drafts ahead (NBA rules). This season, through 2033.",
    group: "Draft",
  },
  starterOdds: {
    term: "Starter odds",
    short:
      "Share of players taken at this slot (2003-2022) who were starters, about the top 150 by Game Score, in their third or fourth season with 41+ games.",
    group: "Draft",
  },
  bust: {
    term: "Bust",
    short: "Played under 100 NBA games in his first four seasons.",
    group: "Draft",
  },
} satisfies Record<string, Term>;

export type TermKey = keyof typeof GLOSSARY;
