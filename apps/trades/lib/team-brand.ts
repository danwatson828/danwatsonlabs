/**
 * Team identity: each club's primary color and its NBA.com team id (for the logo). This is data
 * about the teams, not part of the design system, so it lives here rather than in the theme.
 * Colors are the teams' published primaries; the near-white or pale ones (San Antonio's silver)
 * use the team's dark secondary so marks stay visible on paper.
 */

export interface TeamBrand {
  nbaId: number;
  color: string;
}

export const TEAM_BRAND: Record<string, TeamBrand> = {
  ATL: { nbaId: 1610612737, color: "#C8102E" },
  BOS: { nbaId: 1610612738, color: "#007A33" },
  CLE: { nbaId: 1610612739, color: "#860038" },
  NOP: { nbaId: 1610612740, color: "#0C2340" },
  CHI: { nbaId: 1610612741, color: "#CE1141" },
  DAL: { nbaId: 1610612742, color: "#00538C" },
  DEN: { nbaId: 1610612743, color: "#0E2240" },
  GSW: { nbaId: 1610612744, color: "#1D428A" },
  HOU: { nbaId: 1610612745, color: "#CE1141" },
  LAC: { nbaId: 1610612746, color: "#1D428A" },
  LAL: { nbaId: 1610612747, color: "#552583" },
  MIA: { nbaId: 1610612748, color: "#98002E" },
  MIL: { nbaId: 1610612749, color: "#00471B" },
  MIN: { nbaId: 1610612750, color: "#0C2340" },
  BKN: { nbaId: 1610612751, color: "#000000" },
  NYK: { nbaId: 1610612752, color: "#006BB6" },
  ORL: { nbaId: 1610612753, color: "#0077C0" },
  IND: { nbaId: 1610612754, color: "#002D62" },
  PHI: { nbaId: 1610612755, color: "#006BB6" },
  PHX: { nbaId: 1610612756, color: "#1D1160" },
  POR: { nbaId: 1610612757, color: "#E03A3E" },
  SAC: { nbaId: 1610612758, color: "#5A2D81" },
  SAS: { nbaId: 1610612759, color: "#000000" },
  OKC: { nbaId: 1610612760, color: "#007AC1" },
  TOR: { nbaId: 1610612761, color: "#CE1141" },
  UTA: { nbaId: 1610612762, color: "#4B2A84" },
  MEM: { nbaId: 1610612763, color: "#5D76A9" },
  WAS: { nbaId: 1610612764, color: "#002B5C" },
  DET: { nbaId: 1610612765, color: "#C8102E" },
  CHA: { nbaId: 1610612766, color: "#1D1160" },
};

export const teamColor = (code?: string) => (code && TEAM_BRAND[code]?.color) || "currentColor";
export const logoUrl = (code: string) =>
  TEAM_BRAND[code]
    ? `https://cdn.nba.com/logos/nba/${TEAM_BRAND[code].nbaId}/global/L/logo.svg`
    : undefined;
