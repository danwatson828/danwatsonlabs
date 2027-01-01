import type { Metadata } from "next";
import Link from "next/link";
import { Th } from "@/components/tip";
import { Panel, Stat } from "@/components/ui";
import {
  BAKEOFF,
  BAKEOFF_AS_OF,
  BAKEOFF_METHOD,
  BAKEOFF_SOURCE,
  type BakeoffTarget,
  displayName,
  familyLabel,
  shortTitle,
  unitShort,
} from "@/lib/bakeoff";

export const metadata: Metadata = { title: "Model bake-off · Front Office" };

const EVAL_DOC =
  "https://github.com/danwatson828/danwatsonlabs/blob/main/docs/evals/model-bakeoff.md";

const CALL = { replace: "Challenger wins", keep: "App wins", tie: "Too close" } as const;
const TONE = { replace: "low", keep: "good", tie: undefined } as const;

const two = (n: number | undefined) => (n === undefined ? "–" : n.toFixed(2));
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(2)}`;

/** Targets where a challenger beats the app outright, still to replace. */
const OPEN = BAKEOFF.filter((t) => t.verdict === "replace");

export default function BakeoffPage() {
  return (
    <div className="flex flex-col gap-3 p-3 md:p-4">
      <section className="panel flex flex-col gap-2 p-3 md:p-4">
        <Link href="/lab" className="w-fit text-footer text-muted-foreground underline">
          ← Model lab
        </Link>
        <h1 className="text-title font-semibold text-balance text-ink">
          {OPEN.length
            ? `A standard model beats ours in ${OPEN.length} of ${BAKEOFF.length} races.`
            : `We raced our models against the standard ones. None of them clearly beat ours.`}
        </h1>
        <p className="max-w-[70ch] text-lead text-body">
          There are {BAKEOFF.length} races, one for each thing we forecast. The challengers are
          regression, random forest and XGBoost, which are what most analysts would reach for.
          Everyone is graded on seasons they never saw, and &ldquo;too close&rdquo; means the gap
          could be luck.
        </p>
        <p className="max-w-[70ch] text-footer text-muted-foreground">
          It didn&apos;t start out this way. In the first run, three of ours lost: the player
          projection, the value of a draft slot and the forecast for later seasons. We swapped in
          the winners and ran it again. The old versions are still in the tables below.
          {OPEN.length > 0 &&
            ` Still open: ${OPEN.map((t) => `“${shortTitle(t)}”`).join(" and ")}. A challenger now wins there on the longer history, and replacing the app's model is the next change.`}
        </p>
      </section>

      <div className="panel grid grid-cols-2 gap-3 p-2.5 md:grid-cols-3">
        {BAKEOFF.map((t) => (
          <Stat
            key={t.id}
            label={shortTitle(t)}
            value={
              t.verdict === "tie" && t.challenger.mae >= t.app.mae ? "App leads" : CALL[t.verdict]
            }
            tone={TONE[t.verdict]}
            sub={`${two(t.challenger.mae)} vs app ${two(t.app.mae)} ${unitShort(t)}`}
          />
        ))}
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {BAKEOFF.map((t) => (
          <Target key={t.id} t={t} />
        ))}
      </div>

      <Panel title="How it's scored" bodyClass="p-2.5">
        <ul className="flex list-disc flex-col gap-1 pl-4 text-blurb text-muted-foreground">
          <li>{BAKEOFF_METHOD.split}</li>
          <li>{BAKEOFF_METHOD.tuning}</li>
          <li>{BAKEOFF_METHOD.interval}</li>
          <li>
            Miss is the mean absolute error. Player challengers may use the app&apos;s 3-2-1 number
            as one input among many. Team challengers get the inputs the app has (roster strength,
            records, margins), never its simulated forecast.
          </li>
        </ul>
        <p className="pt-2 text-footer text-muted-foreground">
          {BAKEOFF_SOURCE.source}, as of {BAKEOFF_SOURCE.asOf}. Run {BAKEOFF_AS_OF}. Full write-up:{" "}
          <a href={EVAL_DOC} className="underline">
            docs/evals/model-bakeoff.md
          </a>
          .
        </p>
      </Panel>
    </div>
  );
}

function takeaway(t: BakeoffTarget): string {
  const { app, challenger: ch } = t;
  const c = ch.vsApp!;
  const u = unitShort(t);
  const name = displayName(ch.name);
  if (t.verdict === "replace") {
    const pct = Math.round((1 - ch.mae / app.mae) * 100);
    return `${name} misses by ${two(ch.mae)} ${u} on average against the app's ${two(app.mae)}: ${pct}% smaller, better in ${c.seasons_won} of ${c.seasons} seasons, and the 95% range on the gap (${signed(c.lo)} to ${signed(c.hi)}) stays below zero.`;
  }
  if (t.verdict === "keep") {
    return `The app's model is best at ${two(app.mae)} ${u}. The closest challenger, ${name}, misses by ${two(c.diff)} more, and the 95% range on the gap (${signed(c.lo)} to ${signed(c.hi)}) stays above zero.`;
  }
  if (ch.mae >= app.mae)
    return `The app's model has the lowest miss, ${two(app.mae)} ${u}. The closest challenger, ${name}, misses by ${two(c.diff)} more, but the 95% range on the gap (${signed(c.lo)} to ${signed(c.hi)}) crosses zero, so the lead could be luck.`;
  if (c.hi < 0)
    return `${name} edges the app, ${two(ch.mae)} vs ${two(app.mae)} ${u}. The gap is real (95% range ${signed(c.lo)} to ${signed(c.hi)}) but under 1% of the app's miss: not worth the change.`;
  return `${name} edges the app, ${two(ch.mae)} vs ${two(app.mae)} ${u}, but the 95% range on the gap (${signed(c.lo)} to ${signed(c.hi)}) crosses zero. Over ${t.testSeasons.length} seasons that is too close to call.`;
}

function Target({ t }: { t: BakeoffTarget }) {
  const recal = t.models.find((m) => m.name === "Production, recalibrated");
  const wide = t.robustness;
  const wideBest = wide?.models[0];
  const wideApp = wide?.models.find((m) => m.name === t.production);
  return (
    <Panel title={t.title} action={`${t.rows.toLocaleString()} forecasts`}>
      <div className="flex flex-col gap-2 p-2.5">
        <p className="text-blurb text-ink">{takeaway(t)}</p>
        <SeasonGaps t={t} />
      </div>
      <table className="dt">
        <thead>
          <tr>
            <Th tip="Fitted only on seasons before the one it predicts.">Model</Th>
            <Th num tip={`Mean absolute miss, ${t.unit}`}>
              Miss
            </Th>
            <Th
              num
              tip="This model's miss minus the app's, with its 95% range. Below zero: better than the app."
            >
              vs app
            </Th>
            <Th num tip="Seasons this model missed less than the app.">
              Seasons
            </Th>
          </tr>
        </thead>
        <tbody>
          {t.models.map((m) => {
            const c = m.vsApp;
            const isApp = m.name === t.production;
            const tone = !c ? "" : c.hi < 0 ? "text-accent" : c.lo > 0 ? "text-low" : "";
            const note = isApp ? "" : m.note;
            return (
              <tr key={m.name}>
                <td>
                  <div className={isApp ? "font-semibold text-ink" : ""}>{displayName(m.name)}</div>
                  <div className="text-footer text-muted-foreground">
                    {familyLabel(m.family)}
                    {note ? ` · ${note}` : ""}
                  </div>
                </td>
                <td className={`num ${isApp ? "font-semibold text-ink" : ""}`}>{two(m.mae)}</td>
                <td className={`num ${tone}`}>
                  {c ? signed(c.diff) : "–"}
                  {c && (
                    <div className="text-footer text-muted-foreground">
                      {signed(c.lo)} to {signed(c.hi)}
                    </div>
                  )}
                </td>
                <td className="num">{c ? `${c.seasons_won}/${c.seasons}` : "–"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {t.byCheckpoint && <Checkpoints t={t} />}
      <p className="px-2.5 py-2 text-footer text-muted-foreground">
        {t.rowsNote}
        {recal &&
          ` Refitting the old 3-2-1 formula only gets it to ${two(recal.mae)}, so ridge's gain comes from its extra inputs, not from fixing the formula's level.`}
        {wide &&
          wideBest &&
          ` On all ${wide.rows.toLocaleString()} players with 100+ minutes: ${displayName(wideBest.name)} ${two(wideBest.mae)}, app ${two(wideApp?.mae)}.`}{" "}
        Green: better than the app with 95% confidence. Red: worse.
      </p>
    </Panel>
  );
}

/** How much less the best challenger missed than the app, season by season. */
function SeasonGaps({ t }: { t: BakeoffTarget }) {
  const gaps = t.testSeasons.map((s) => ({
    s,
    gap: (t.app.bySeason[s] ?? 0) - (t.challenger.bySeason[s] ?? 0),
  }));
  const hi = Math.max(0, ...gaps.map((g) => g.gap));
  const lo = Math.min(0, ...gaps.map((g) => g.gap));
  const W = 300;
  const H = 64;
  const step = W / gaps.length;
  const bar = Math.min(18, step * 0.6);
  const y = (v: number) => 4 + ((hi - v) / (hi - lo || 1)) * (H - 8);
  const name = displayName(t.challenger.name);
  const u = unitShort(t);
  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="text-footer text-muted-foreground">
        By season: how much less {name} missed than the app ({u}). Up is the challenger, down is the
        app.
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H + 12}`}
        className="w-full"
        role="img"
        aria-label={`${name} against the app, season by season`}
      >
        {gaps.map(({ s, gap }, i) => {
          const cx = step * i + step / 2;
          const top = y(Math.max(gap, 0));
          const h = Math.max(1, Math.abs(y(gap) - y(0)));
          const label = `${s}-${String(s + 1).slice(2)}: ${name} ${two(t.challenger.bySeason[s])}, app ${two(t.app.bySeason[s])} (${signed(gap)} ${u} in the challenger's favor)`;
          return (
            <g key={s}>
              <rect
                x={cx - bar / 2}
                y={top}
                width={bar}
                height={h}
                rx={1.5}
                className={gap >= 0 ? "fill-series-1" : "fill-muted-foreground/60"}
              />
              <rect x={step * i} y={0} width={step} height={H} className="fill-transparent">
                <title>{label}</title>
              </rect>
              <text
                x={cx}
                y={H + 10}
                textAnchor="middle"
                className="fill-muted-foreground text-[8px]"
              >
                {`’${String(s).slice(2)}`}
              </text>
            </g>
          );
        })}
        <line x1={0} x2={W} y1={y(0)} y2={y(0)} className="stroke-border" />
      </svg>
    </figure>
  );
}

/** The in-season target, split by how far into the season the forecast was made. */
function Checkpoints({ t }: { t: BakeoffTarget }) {
  const rows = t.byCheckpoint ?? [];
  const pace = t.models.find((m) => m.family === "baseline");
  return (
    <table className="dt border-t border-border">
      <thead>
        <tr>
          <Th tip="Games each team had played when the forecast was made.">After</Th>
          <Th num tip="The app's miss in final wins.">
            App
          </Th>
          <Th num tip="The best challenger's miss in final wins.">
            {displayName(t.challenger.name)}
          </Th>
          {pace && (
            <Th num tip={displayName(pace.name)}>
              Pace
            </Th>
          )}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.at}>
            <td>{r.at} games</td>
            <td className="num font-semibold text-ink">{two(r[t.production])}</td>
            <td className="num">{two(r[t.challenger.name])}</td>
            {pace && <td className="num">{two(r[pace.name])}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
