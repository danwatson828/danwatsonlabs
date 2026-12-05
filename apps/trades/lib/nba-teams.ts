/** The 30 NBA teams, for navigation. Codes match data/nba/*.json. */
export interface NbaTeam {
  code: string;
  city: string;
  name: string;
  conference: "East" | "West";
  division: string;
}

export const NBA_TEAMS: NbaTeam[] = [
  { code: "BOS", city: "Boston", name: "Celtics", conference: "East", division: "Atlantic" },
  { code: "BKN", city: "Brooklyn", name: "Nets", conference: "East", division: "Atlantic" },
  { code: "NYK", city: "New York", name: "Knicks", conference: "East", division: "Atlantic" },
  { code: "PHI", city: "Philadelphia", name: "76ers", conference: "East", division: "Atlantic" },
  { code: "TOR", city: "Toronto", name: "Raptors", conference: "East", division: "Atlantic" },
  { code: "CHI", city: "Chicago", name: "Bulls", conference: "East", division: "Central" },
  { code: "CLE", city: "Cleveland", name: "Cavaliers", conference: "East", division: "Central" },
  { code: "DET", city: "Detroit", name: "Pistons", conference: "East", division: "Central" },
  { code: "IND", city: "Indiana", name: "Pacers", conference: "East", division: "Central" },
  { code: "MIL", city: "Milwaukee", name: "Bucks", conference: "East", division: "Central" },
  { code: "ATL", city: "Atlanta", name: "Hawks", conference: "East", division: "Southeast" },
  { code: "CHA", city: "Charlotte", name: "Hornets", conference: "East", division: "Southeast" },
  { code: "MIA", city: "Miami", name: "Heat", conference: "East", division: "Southeast" },
  { code: "ORL", city: "Orlando", name: "Magic", conference: "East", division: "Southeast" },
  { code: "WAS", city: "Washington", name: "Wizards", conference: "East", division: "Southeast" },
  { code: "DEN", city: "Denver", name: "Nuggets", conference: "West", division: "Northwest" },
  {
    code: "MIN",
    city: "Minnesota",
    name: "Timberwolves",
    conference: "West",
    division: "Northwest",
  },
  {
    code: "OKC",
    city: "Oklahoma City",
    name: "Thunder",
    conference: "West",
    division: "Northwest",
  },
  {
    code: "POR",
    city: "Portland",
    name: "Trail Blazers",
    conference: "West",
    division: "Northwest",
  },
  { code: "UTA", city: "Utah", name: "Jazz", conference: "West", division: "Northwest" },
  { code: "GSW", city: "Golden State", name: "Warriors", conference: "West", division: "Pacific" },
  { code: "LAC", city: "LA", name: "Clippers", conference: "West", division: "Pacific" },
  { code: "LAL", city: "Los Angeles", name: "Lakers", conference: "West", division: "Pacific" },
  { code: "PHX", city: "Phoenix", name: "Suns", conference: "West", division: "Pacific" },
  { code: "SAC", city: "Sacramento", name: "Kings", conference: "West", division: "Pacific" },
  { code: "DAL", city: "Dallas", name: "Mavericks", conference: "West", division: "Southwest" },
  { code: "HOU", city: "Houston", name: "Rockets", conference: "West", division: "Southwest" },
  { code: "MEM", city: "Memphis", name: "Grizzlies", conference: "West", division: "Southwest" },
  { code: "NOP", city: "New Orleans", name: "Pelicans", conference: "West", division: "Southwest" },
  { code: "SAS", city: "San Antonio", name: "Spurs", conference: "West", division: "Southwest" },
];

export const teamByCode = (code: string) => NBA_TEAMS.find((t) => t.code === code.toUpperCase());
export const fullName = (t: NbaTeam) => `${t.city} ${t.name}`;
