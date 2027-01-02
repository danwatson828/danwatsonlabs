/**
 * One definition per term, used by every tooltip and by /glossary, so a word means the same thing
 * on every page.
 */

export interface Term {
  term: string;
  /** One or two plain sentences: the tooltip, and the first line on the glossary page. */
  short: string;
  /** How it works or why it matters, on the glossary page only. */
  more?: string;
  group: "Forecast" | "Players" | "Cap and tax" | "Contracts" | "Trades" | "Draft";
}

export const GLOSSARY = {
  forecastWins: {
    term: "Forecast wins",
    short: "The middle result when we play out the rest of the season 10,000 times.",
    more: "Games already played count as they happened. Half the simulated seasons finish above this number and half below.",
    group: "Forecast",
  },
  likely: {
    term: "Likely range",
    short: "Half of the simulated seasons land in here.",
    more: "It runs from the 25th to the 75th percentile of final wins. A 1-in-4 chance of better, a 1-in-4 chance of worse.",
    group: "Forecast",
  },
  range80: {
    term: "80% range",
    short: "8 in 10 simulated seasons land in here.",
    more: "It runs from the 10th to the 90th percentile. We replayed past seasons back to 2006-07 to check it, and the real result landed inside 81% to 86% of the time.",
    group: "Forecast",
  },
  top6: {
    term: "Top 6",
    short:
      "The chance of finishing 1st to 6th in the conference, which goes straight to the playoffs.",
    group: "Forecast",
  },
  playIn: {
    term: "Play-in",
    short:
      "The chance of finishing 7th to 10th. Those four teams play for the last two playoff spots.",
    group: "Forecast",
  },
  sincePre: {
    term: "Change since preseason",
    short: "How many wins the forecast has moved since before opening night.",
    more: "A plus means the team has played better than its roster suggested it would.",
    group: "Forecast",
  },
  strength: {
    term: "Strength",
    short: "How many points a game better or worse than an average team, with no home crowd.",
    more: "It mixes what the roster should be with what the team has done so far. +5 is a contender; −5 is headed for the lottery.",
    group: "Forecast",
  },
  srs: {
    term: "Results (SRS)",
    short: "How the team has played: its average margin, adjusted for who it faced and where.",
    more: "Also called the Simple Rating System. Winning by 5 against good teams on the road counts for more than winning by 5 at home against bad ones.",
    group: "Forecast",
  },
  roster: {
    term: "Roster projection",
    short: "The roster’s rating from player projections, before a single game.",
    more: "Add up the projected Game Scores of the best eight players, mix in last season's rating, and weigh them by what worked in past seasons.",
    group: "Forecast",
  },
  weight: {
    term: "Weight on results",
    short: "How much of the forecast comes from this season's results rather than the roster.",
    more: "One game is mostly noise, so the share builds slowly: about half after 18 games, two-thirds after 37 and four-fifths by the end.",
    group: "Forecast",
  },
  miss: {
    term: "Forecast miss",
    short:
      "How far off the forecast was, on average, when we ran it on past seasons from this same point.",
    group: "Forecast",
  },
  pointValue: {
    term: "Value of a point",
    short: "What you'd gain by playing one point a game better from a given date on.",
    more: "The later it starts, the fewer games it helps, so the less it's worth.",
    group: "Forecast",
  },
  gameScore: {
    term: "Game Score (GS)",
    short:
      "A whole box score boiled down to one number. About 10 is a solid rotation player; 20 or more is a star.",
    more: "John Hollinger came up with it. Points, rebounds, assists, steals and blocks add to it; missed shots, fouls and turnovers take away. It likes scorers, and it can't see most defense.",
    group: "Players",
  },
  top8: {
    term: "Top 8",
    short:
      "The projected Game Scores of a team's best eight players, added up. It's how we measure a roster.",
    group: "Players",
  },
  projection: {
    term: "Projection",
    short: "How well we expect him to play this season, in Game Score per game.",
    more: "It looks at his last three seasons, minutes, playing style, experience and draft slot, then finds the mix that best predicted players in past seasons (a ridge regression). It was tested only on seasons it hadn't seen.",
    group: "Players",
  },
  worth: {
    term: "Worth",
    short: "What teams are paying this season for the level he's playing at.",
    more: "We line up every player's salary with his projected Game Score to get a going rate, then apply it to his current one.",
    group: "Contracts",
  },
  surplus: {
    term: "Contract value",
    short: "What he's worth minus what he's paid, added up over every season left on his deal.",
    more: "A minus means he's paid more than his play would cost today. Rookies with no projection yet count at what their draft slot usually returns, updated by their games. It can't see what a box score misses.",
    group: "Contracts",
  },
  nonGuaranteed: {
    term: "Non-guaranteed",
    short:
      "Salary that isn't locked in yet. Let him go before the guarantee date (Jan 10 this season) and the team stops paying.",
    more: "He keeps what he's earned up to that day. Waivers take 48 hours, so the real cutoff is about Jan 7.",
    group: "Contracts",
  },
  playerOption: {
    term: "Player option",
    short: "The player gets to choose: play this season at this salary, or become a free agent.",
    more: "Players usually opt out when someone else would pay more.",
    group: "Contracts",
  },
  teamOption: {
    term: "Team option",
    short: "The team gets to choose: keep him for this season at the set salary, or let him go.",
    group: "Contracts",
  },
  dead: {
    term: "Dead money",
    short:
      "Money a team still owes players it has let go. It counts against the cap and tax like any other salary.",
    group: "Contracts",
  },
  capHold: {
    term: "Cap hold",
    short:
      "A placeholder on the books for a team's own free agent, so it can't spend his money and then re-sign him too.",
    more: "It lasts from July 1 until he signs or the team gives up its rights to him. It's usually 120% to 300% of his last salary, depending on how long he's been there (Art. VII §4).",
    group: "Contracts",
  },
  ufa: {
    term: "UFA / RFA",
    short:
      "Unrestricted free agents can sign with anyone. Restricted ones can too, but their team can match the offer and keep them.",
    group: "Contracts",
  },
  cap: {
    term: "Salary cap",
    short: "The line between shopping freely and shopping with limits: $165.0M in 2026-27.",
    more: "Under it, a team can spend its open room on anyone. Over it, a team needs one of the league's exceptions to add players. Most teams are over.",
    group: "Cap and tax",
  },
  tax: {
    term: "Luxury tax",
    short: "A penalty for payrolls over $200.4M, paid on every dollar above the line.",
    more: "The rate climbs with each $6.06M over. The bill is set by the payroll at the start of a team's last regular-season game (Art. VII §2(d)).",
    group: "Cap and tax",
  },
  marginal: {
    term: "Tax rate on the next dollar",
    short: "What the next dollar of salary costs in tax.",
    more: "It starts at $1.00 per dollar and climbs to $4.75 in the fourth bracket and higher after that. Repeat taxpayers pay more.",
    group: "Cap and tax",
  },
  repeater: {
    term: "Repeater",
    short: "A team that paid the tax in three of the last four seasons. Its rates are higher.",
    more: "They start at $3.00 per dollar over the line, against $1.00 for everyone else.",
    group: "Cap and tax",
  },
  firstApron: {
    term: "First apron",
    short: "A second line above the tax, at $209.0M, where the rules get tighter.",
    more: "Over it, a team can't take back more salary than it sends in a trade, and loses several ways to sign players.",
    group: "Cap and tax",
  },
  secondApron: {
    term: "Second apron",
    short: "The top line, at $221.7M. Teams over it lose most of their tools.",
    more: "They can't combine salaries in a trade, send cash, or use the mid-level exception. Finish the season over it and a future first-round pick gets frozen.",
    group: "Cap and tax",
  },
  hardCap: {
    term: "Hard cap",
    short: "A line a team can't cross for any reason for the rest of the season.",
    more: "Nobody starts with one. Certain moves trigger it, like combining salaries in a trade or using the bigger trade formula.",
    group: "Cap and tax",
  },
  matching: {
    term: "Salary matching",
    short:
      "Teams over the cap can't just take on salary. What comes in has to fit within what goes out.",
    more: "How much they can take back depends on the size of the deal and where the payroll sits (Art. VII §6(j)). The trade lab checks both teams for you.",
    group: "Trades",
  },
  stronger: {
    term: "Chance stronger",
    short:
      "The chance the deal makes the team better, given how far off player projections can be.",
    group: "Trades",
  },
  winsAdded: {
    term: "Wins added",
    short:
      "Wins over 82 games a team would lose without the player, with everyone else moving up a spot.",
    more: "It depends on the roster: a deep team has better players to replace him, so the same player adds less there. Only a team's eight highest current Game Scores count, everyone healthy.",
    group: "Trades",
  },
  currentGs: {
    term: "Current GS",
    short:
      "Game Score a game from here on: the preseason projection updated by this season's games.",
    more: "The projection counts as 8 games, so after 32 games it's one-fifth projection and four-fifths this season. On past seasons that cut the miss on the rest of a player's year by about 30% from the projection alone. Contract values use it too: 70% of this season's change carries into later seasons.",
    group: "Players",
  },
  impact: {
    term: "Impact",
    short:
      "A public rating from who was on the floor for every possession. It counts defense, which Game Score mostly misses.",
    more: "It's in points per 100 possessions against an average player. Ranks also count minutes. It's shown beside our numbers and doesn't change them.",
    group: "Players",
  },
  teamNeed: {
    term: "Team need",
    short:
      "A skill the team ranks 21st or lower in, from its top eight players' past seasons and this one.",
    more: "Shown for context and not counted in wins. On past seasons, roster balance cut the forecast's miss by about 2%.",
    group: "Trades",
  },
  pickValue: {
    term: "Pick value",
    short:
      "What a pick at that spot has been worth: four seasons of play at today's prices, minus the rookie salary.",
    more: "Averaged over every player taken there from 2003 to 2022. It stops when the rookie deal does, so it undersells picks that turn into stars.",
    group: "Draft",
  },
  draftCapital: {
    term: "Draft capital",
    short: "The value of every pick a team holds through 2033.",
    more: "Each pick counts by where it's likely to land and how likely the team is to get it.",
    group: "Draft",
  },
  expectedSlot: {
    term: "Likely slot",
    short: "Where the pick lands on average when we play out 2,000 drafts.",
    more: "This season comes from the forecast and the lottery. In later seasons, records drift back toward the middle the way they have since 2013.",
    group: "Draft",
  },
  lottery: {
    term: "Lottery",
    short: "The 14 teams that miss the playoffs draw for the top four picks.",
    more: "The three worst records each get a 14% shot at No. 1. The worst team can't fall past No. 5.",
    group: "Draft",
  },
  protected: {
    term: "Protected pick",
    short: "A traded pick the old team gets to keep if it lands high enough.",
    more: '"Top-4 protected" means it stays home at 1 to 4 and goes to the other team at 5 to 30. In real deals, a pick that stays usually gets owed again the next year.',
    group: "Draft",
  },
  conveys: {
    term: "Conveys",
    short: "The pick goes to the team it's owed to, because it landed outside the protected spots.",
    group: "Draft",
  },
  swap: {
    term: "Pick swap",
    short: "The right to trade your pick for another team's in the same draft if theirs is better.",
    more: "Nobody loses a pick. One team just moves up and the other moves down.",
    group: "Draft",
  },
  pool: {
    term: "More / less favorable of",
    short: "Several teams' picks get lined up by where they land, then handed out in order.",
    more: '"The more favorable of BKN and DAL to WAS" means Washington gets whichever one lands earlier.',
    group: "Draft",
  },
  stepien: {
    term: "Stepien rule",
    short: "A team can't trade away its first-round picks in back-to-back future years.",
    more: "It needs at least one first it's sure to have in every two-year stretch. Another team's first counts. A protected one that might not arrive doesn't.",
    group: "Draft",
  },
  frozen: {
    term: "Frozen pick",
    short:
      "A first-round pick a team can't trade, as a penalty for finishing over the second apron.",
    more: "It's the pick seven drafts out. Finish over the line in two of the next four seasons and that pick drops to the end of the round (Art. VII §2(f)).",
    group: "Draft",
  },
  sevenYears: {
    term: "Seven-year limit",
    short: "Teams can only trade picks up to seven drafts ahead. This season, that's through 2033.",
    group: "Draft",
  },
  starterOdds: {
    term: "Starter odds",
    short: "How often players picked here turned into starters.",
    more: "A starter means roughly the league's top 150 by Game Score, with 41 or more games, in his third or fourth season. Based on the 2003 to 2022 drafts.",
    group: "Draft",
  },
  bust: {
    term: "Bust",
    short: "He played fewer than 100 NBA games in his first four seasons.",
    group: "Draft",
  },
} satisfies Record<string, Term>;

export type TermKey = keyof typeof GLOSSARY;
