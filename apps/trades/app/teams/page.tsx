import type { Metadata } from "next";
import { seasonLabel } from "@/lib/players";
import { LAST_SEASON, TARGET_SEASON, TEAM_ROWS, TEAM_SOURCE } from "@/lib/teams";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Teams · Front Office" };

const signed = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}`;

export default function TeamsPage() {
  const risers = TEAM_ROWS.filter((t) => t.netRank - t.strengthRank >= 8).map((t) => t.name);
  const fallers = TEAM_ROWS.filter((t) => t.strengthRank - t.netRank >= 8).map((t) => t.name);
  return (
    <div className="page-container flex flex-col gap-10 py-10 md:py-14">
      <PageHeader
        title="How good was each team, and how good is the roster now?"
        lead={
          <>
            {seasonLabel(LAST_SEASON)} results next to the talent on today&apos;s roster, ranked by
            that talent. To measure it, we add up the projected {seasonLabel(TARGET_SEASON)} Game
            Scores of the eight players likely to play the most.
          </>
        }
        note={
          <>
            Real data: {TEAM_SOURCE.name}, regular seasons {TEAM_SOURCE.seasons[0]} to{" "}
            {TEAM_SOURCE.seasons.at(-1)}. Net rating is points scored minus allowed per 100
            possessions (possessions {TEAM_SOURCE.possessions}). Roster talent is a rough read, not
            a win forecast: it can&apos;t see fit, depth or coaching.
          </>
        }
      />
      {(risers.length > 0 || fallers.length > 0) && (
        <p className="rounded-lg border bg-accent-soft p-4 text-blurb text-ink">
          {risers.length > 0 && (
            <>Roster ranks well above last season&apos;s result: {risers.join(", ")}. </>
          )}
          {fallers.length > 0 && <>Well below: {fallers.join(", ")}.</>} Eight or more places apart.
        </p>
      )}

      <ol className="flex flex-col gap-4">
        {TEAM_ROWS.map((t) => (
          <li key={t.abbreviation} className="flex flex-col gap-3 rounded-lg border p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="text-heading font-semibold text-ink">
                <span className="mr-2 tabular-nums text-muted-foreground">{t.strengthRank}</span>
                {t.name}
              </h2>
              <span className="tabular-nums text-muted-foreground">
                roster talent{" "}
                <span className="font-semibold text-ink">{t.strength.toFixed(0)}</span>
              </span>
            </div>
            <p className="text-blurb">
              {seasonLabel(LAST_SEASON)}: {t.lastSeason.wins}-{t.lastSeason.losses}, net rating{" "}
              <span className={t.lastSeason.netRating >= 0 ? "text-accent" : "text-low"}>
                {signed(t.lastSeason.netRating)}
              </span>{" "}
              (#{t.netRank}). Offense {t.lastSeason.offRating.toFixed(1)}, defense{" "}
              {t.lastSeason.defRating.toFixed(1)}.
            </p>
            <p className="text-footer text-muted-foreground">
              Net rating by season:{" "}
              {t.history.map((h) => `${seasonLabel(h.season)} ${signed(h.netRating)}`).join(" · ")}
            </p>
            <details className="text-footer text-muted-foreground">
              <summary className="cursor-pointer">Top eight by projected minutes</summary>
              <ul className="mt-2 flex flex-col divide-y">
                {t.core.map((p) => (
                  <li key={p.name} className="flex justify-between gap-3 py-1">
                    <span className="text-ink">{p.name}</span>
                    <span className="tabular-nums">
                      {p.gameScore.toFixed(1)} Game Score · {p.mpg.toFixed(0)} min
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ol>
    </div>
  );
}
