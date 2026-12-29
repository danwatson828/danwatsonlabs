import {
  line,
  other,
  team,
  type Roof,
  type Side,
  type Situation,
  type Team,
} from "@dwl/gamecall-engine";
import { colors, league } from "@/lib/league";

function Choice<T extends string>(p: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={p.label}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"
    >
      <span>{p.label}</span>
      <span className="flex rounded-lg bg-slot p-1">
        {p.options.map(([value, text]) => (
          <button
            key={value}
            type="button"
            aria-pressed={p.value === value}
            onClick={() => p.onChange(value)}
            className={`h-9 rounded-md px-3 text-sm font-semibold transition active:scale-95 ${p.value === value ? "bg-accent text-accent-foreground" : "text-ink hover:bg-slot-stripe"}`}
          >
            {text}
          </button>
        ))}
      </span>
    </div>
  );
}

export function Conditions({
  value: s,
  onChange,
}: {
  value: Situation;
  onChange: (next: Situation) => void;
}) {
  const { spread } = line(s, league);
  const favorite: Side = spread >= 0 ? "home" : "away";
  const step = (by: number) =>
    onChange({ ...s, spread: Math.min(Math.max(spread + by, -30), 30) || 0 });
  return (
    <section aria-labelledby="conditions" className="space-y-3">
      <h2 id="conditions" className="font-display text-section font-semibold text-ink">
        Game conditions
      </h2>
      <Choice
        label="Where"
        value={s.neutral ? "neutral" : "home"}
        options={[
          ["home", `At ${s.team.home}`],
          ["neutral", "Neutral"],
        ]}
        onChange={(v) => onChange({ ...s, neutral: v === "neutral" })}
      />
      <Choice<Roof>
        label="Roof"
        value={s.roof === "closed" ? "dome" : s.roof}
        options={[
          ["outdoors", "None"],
          ["open", "Open"],
          ["dome", "Closed"],
        ]}
        onChange={(roof) => onChange({ ...s, roof })}
      />
      {s.quarter <= 2 && (
        <Choice<Side>
          label="Gets the ball after halftime"
          value={s.secondHalfKick}
          options={[
            ["away", s.team.away],
            ["home", s.team.home],
          ]}
          onChange={(secondHalfKick) => onChange({ ...s, secondHalfKick })}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span>
          Favorite
          <span className="block text-sm text-muted-foreground">
            {s.spread === null ? (
              "From this season's betting lines"
            ) : (
              <button
                type="button"
                onClick={() => onChange({ ...s, spread: null })}
                className="underline underline-offset-4 hover:text-ink"
              >
                Back to this season&apos;s lines
              </button>
            )}
          </span>
        </span>
        <span className="flex items-center gap-1.5">
          <button
            type="button"
            className="nudge"
            aria-label={`Half a point toward ${s.team.away}`}
            onClick={() => step(-0.5)}
          >
            −
          </button>
          <span className="min-w-22 text-center font-display text-xl font-semibold text-ink tabular-nums">
            {spread === 0 ? "Even" : `${s.team[favorite]} by ${Math.abs(spread)}`}
          </span>
          <button
            type="button"
            className="nudge"
            aria-label={`Half a point toward ${s.team.home}`}
            onClick={() => step(0.5)}
          >
            +
          </button>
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
  const sides = (["away", "home"] as const).map((side) => team(league, s.team[side]));
  return (
    <section aria-labelledby="matchup">
      <h2 id="matchup" className="font-display text-section font-semibold text-ink">
        {s.team[other("home")]} and {s.team.home} in {league.season}
      </h2>
      <table className="mt-2 w-full text-left tabular-nums">
        <thead>
          <tr>
            <td />
            {sides.map((t) => (
              <th key={t.code} scope="col" className="w-22 pb-2 pl-2 text-right">
                <span
                  style={colors(t)}
                  className="team-block inline-block rounded-sm px-2 pt-0.5 pb-1.5 font-display text-base font-bold"
                >
                  {t.code}
                </span>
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
                <td key={t.code} className="py-2 pl-2 text-right font-semibold text-ink">
                  {say(t)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-sm text-muted-foreground">
        Through week {league.through_week}. The odds use how strong and high-scoring the betting
        lines say each team is. These stats are for context.
      </p>
    </section>
  );
}
