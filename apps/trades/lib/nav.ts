/**
 * Navigation, once, for the sidebar, the team tabs and the phone tab bar. In the order an
 * executive works: where we stand, who we have, what we can spend, what to do, what we own,
 * when.
 */
export const TEAM_TABS = [
  { seg: "", label: "Briefing", short: "Brief" },
  { seg: "/roster", label: "Roster", short: "Roster" },
  { seg: "/cap", label: "Cap & tax", short: "Cap" },
  { seg: "/trade", label: "Trade lab", short: "Trade" },
  { seg: "/summer", label: "Plan the summer", short: "Summer" },
  { seg: "/draft", label: "Picks", short: "Picks" },
  { seg: "/calendar", label: "Calendar", short: "Dates" },
] as const;

export const LEAGUE = [
  { href: "/", label: "League briefing", short: "League" },
  { href: "/draft", label: "Draft", short: "Draft" },
  { href: "/calendar", label: "Key dates", short: "Dates" },
  { href: "/players", label: "Players", short: "Players" },
  { href: "/second-opinion", label: "Second opinion", short: "2nd" },
  { href: "/deadline", label: "Trade deadline", short: "Deadline" },
  { href: "/free-agents", label: "Free agents", short: "FA" },
  { href: "/lab", label: "Model lab", short: "Lab" },
  { href: "/glossary", label: "Glossary", short: "Terms" },
] as const;

export const TOOLS = [
  { href: "/trade", label: "Build a trade" },
  { href: "/sign", label: "Sign a free agent" },
  { href: "/resign", label: "Re-sign a player" },
  { href: "/waive", label: "Waive and stretch" },
  { href: "/contract", label: "Check a contract" },
  { href: "/rookies", label: "Rookie scale" },
] as const;
