import {
  favoriteText,
  inYear,
  label,
  line,
  pickTeam,
  roofs,
  setNeutral,
  team,
  yearsOf,
  type Roof,
  type Side,
  type Situation,
  type Team,
} from "@dwl/gamecall-engine";
import { colors, league } from "@/lib/league";
import { Choose } from "./choose";
import { Fold } from "./fold";
import { Nudge } from "./nudge";

export function Choice<T extends string>(p: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={p.label}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b py-2"
    >
      <span>{p.label}</span>
      <span className="segments">
        {p.options.map(([value, text]) => (
          <button
            key={value}
            type="button"
            aria-pressed={p.value === value}
            onClick={() => p.onChange(value)}
            className="px-4"
          >
            {text}
          </button>
        ))}
      </span>
    </div>
  );
}

const ROOF: Record<Roof, string> = {
  outdoors: "None",
  dome: "Dome",
  open: "Open",
  closed: "Closed",
};
const SITE: Record<Roof, string> = { ...ROOF, outdoors: "Outdoors", dome: "Indoors" };
const PLACE: Record<Roof, string> = {
  outdoors: "outdoors",
  dome: "indoors",
  open: "roof opens",
  closed: "roof opens",
};

export function Conditions({
  value: s,
  onChange,
}: {
  value: Situation;
  onChange: (next: Situation) => void;
}) {
  const { spread } = line(s, league);
  const can = roofs(s, league);
  const home = team(league, s.team.home);
  const favorite: Side = spread >= 0 ? "home" : "away";
  const step = (by: number) =>
    onChange({ ...s, spread: Math.min(Math.max(spread + by, -30), 30) || 0 });
  return (
    <section
      aria-labelledby="conditions"
      className="border-t-3 border-ink pt-3 max-md:border-t max-md:pb-4"
    >
      <h2 id="conditions" className="text-section font-extrabold text-ink">
        Game conditions
      </h2>
      <p className="mb-3 text-sm text-muted-foreground">
        {s.neutral
          ? "Neutral site"
          : `${home.stadium}, ${PLACE[can.length > 1 ? "closed" : s.roof]}`}
      </p>
      {/* A phone sets these with the team, from the board. */}
      <div className="flex items-center justify-between border-b py-2 max-md:hidden">
        <span>Seasons</span>
        <span className="flex gap-2">
          {(["away", "home"] as const).map((side) => (
            <Choose
              key={side}
              label={`${side === "home" ? "Home" : "Away"} team's season`}
              value={String(s.team[side].year)}
              text={`${s.team[side].code} ${s.team[side].year}`}
              options={yearsOf(league, team(league, s.team[side]).club).map((y) => [
                String(y),
                String(y),
              ])}
              onChange={(year) =>
                onChange(pickTeam(s, side, inYear(league, s.team[side], Number(year)), league))
              }
              className="menu-box px-3 tabular-nums"
            />
          ))}
        </span>
      </div>
      <Choice
        label="Where"
        value={s.neutral ? "neutral" : "home"}
        options={[
          ["home", `At ${label(s, "home")}`],
          ["neutral", "Neutral"],
        ]}
        onChange={(v) => onChange(setNeutral(s, v === "neutral", league))}
      />
      {can.length > 1 ? (
        <Choice<Roof>
          label="Roof"
          value={s.roof}
          options={[...can].sort().map((r) => [r, s.neutral ? SITE[r] : ROOF[r]])}
          onChange={(roof) => onChange({ ...s, roof })}
        />
      ) : null}
      {s.quarter <= 2 && (
        <Choice<Side>
          label="Gets the ball after halftime"
          value={s.secondHalfKick}
          options={[
            ["away", label(s, "away")],
            ["home", label(s, "home")],
          ]}
          onChange={(secondHalfKick) => onChange({ ...s, secondHalfKick })}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b py-2">
        <span>
          Favorite
          <span className="block text-sm text-muted-foreground">
            {favoriteText(spread)}.{" "}
            {s.spread === null ? (
              "From real betting lines"
            ) : (
              <button
                type="button"
                onClick={() => onChange({ ...s, spread: null })}
                className="min-h-6 underline underline-offset-4 hover:text-ink"
              >
                Back to the real lines
              </button>
            )}
          </span>
        </span>
        <span className="w-52">
          <Nudge
            text={spread === 0 ? "Even" : `${label(s, favorite)} by ${Math.abs(spread)}`}
            less={`Half a point toward ${label(s, "away")}`}
            more={`Half a point toward ${label(s, "home")}`}
            onStep={(by) => step(by / 2)}
          />
        </span>
      </div>
    </section>
  );
}

const of = ([made, tried]: number[]) => `${made} of ${tried}`;
const FACTS: [string, (t: Team) => string][] = [
  ["Record", (t) => t.record.filter((n, i) => i < 2 || n > 0).join("–")],
  ["Points a game", (t) => t.scored.toFixed(1)],
  ["Points allowed", (t) => t.allowed.toFixed(1)],
  ["Fourth downs converted", (t) => of(t.fourth)],
  ["Field goals made", (t) => of(t.kicks)],
];

export function Matchup({ value: s }: { value: Situation }) {
  const sides = (["away", "home"] as const).map((side) => ({
    pick: s.team[side],
    ...team(league, s.team[side]),
  }));
  return (
    <Fold
      title="Season stats"
      about="Each team's record, scoring, fourth downs and field goals"
      className=""
    >
      <table className="mt-2 w-full text-left tabular-nums">
        <thead>
          <tr>
            <td />
            {sides.map((t) => (
              <th
                key={`${t.code}${t.pick.year}`}
                scope="col"
                className="w-22 pb-2 pl-2 text-right font-display text-base"
              >
                <span style={colors(t.pick)} className="team-block inline-block px-2 font-bold">
                  {t.code}
                </span>
                <span className="block font-medium text-muted-foreground">{t.pick.year}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {FACTS.map(([label, say]) => (
            <tr key={label} className="border-t">
              <th scope="row" className="py-2 font-normal">
                {label}
              </th>
              {sides.map((t) => (
                <td
                  key={`${t.code}${t.pick.year}`}
                  className="py-2 pl-2 text-right font-semibold text-ink"
                >
                  {say(t)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-sm text-muted-foreground">
        The odds use how strong and high-scoring the betting lines say each team was, compared with
        its own season. These stats are for context.
        {sides.some((t) => t.pick.year === league.season) &&
          ` ${league.season} runs through week ${league.through_week}.`}
        {sides.some((t) => t.pick.year !== league.season) &&
          ` Every game is played under ${league.season} rules.`}
      </p>
    </Fold>
  );
}
