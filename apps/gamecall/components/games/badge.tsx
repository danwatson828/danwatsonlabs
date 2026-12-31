import { colors, league } from "@/lib/league";

/** A team's code on its color. */
export const Badge = ({ club, small }: { club: string; small?: boolean }) => (
  <span
    style={colors({ code: club, year: league.season })}
    className={`team-block inline-block text-center font-bold ${small ? "px-1 text-xs leading-4.5" : "min-w-12 px-2 py-0.5"}`}
  >
    {club}
  </span>
);
