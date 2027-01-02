/**
 * The picture a link unfolds into: a call, a past game, a coach or a list of calls, and the plain card for anything
 * else. The address says which situation, never what the answer is: that's worked out here.
 */
import { ImageResponse } from "next/og";
import {
  downText,
  onDowns,
  spotText,
  stageText,
  team,
  timeText,
  type Side,
  type Situation,
  type TeamSeason,
} from "@dwl/gamecall-engine";
import { Logo } from "@/components/logo";
import { answerOf, labelText, type Answered } from "@/lib/answer";
import { callList } from "@/lib/call-files";
import { CHOSE, picked, readPick, title } from "@/lib/calls";
import { coach, coachIds, summary } from "@/lib/coach-files";
import { gameFile } from "@/lib/game-files";
import { situation as spotOf } from "@/lib/coach-text";
import { clearText, whenText } from "@/lib/games";
import { league } from "@/lib/league";
import { readLink } from "@/lib/link";
import { NAME, percent } from "@/lib/options";
import { tokens } from "@/lib/theme";
import { team as teamFile, trends } from "@/lib/trend-files";
import { leagueSummary } from "@/lib/trends";

type Color = ReturnType<typeof tokens>;
const FONT = "IBM Plex Sans";
const NOTICE = "Model estimates. Unofficial: not affiliated with the NFL or its teams.";

/** The card renderer lays a fragment out as a row, so stacked parts need a real element. */
const COLUMN = { display: "flex", flexDirection: "column", flex: 1 } as const;

/** The site's display font, cut down to the letters used. Without it the card uses a plain one. */
async function fonts(text: string) {
  try {
    const letters = encodeURIComponent([...new Set(text)].sort().join(""));
    const wait = { signal: AbortSignal.timeout(3000) };
    return await Promise.all(
      ([600, 700] as const).map(async (weight) => {
        const css = await fetch(
          `https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@${weight}&text=${letters}`,
          wait,
        ).then((r) => r.text());
        const file = await fetch(/src: url\((.+?)\)/.exec(css)![1]!, wait);
        if (!file.ok) throw new Error(`font: ${file.status}`);
        return { name: FONT, data: await file.arrayBuffer(), weight, style: "normal" as const };
      }),
    );
  } catch {
    return undefined;
  }
}

function Team(p: { pick: TeamSeason; score: number; tag?: string; color: Color }) {
  const { code, year } = p.pick;
  const paint = league.colors[team(league, p.pick).club]!;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        width: 540,
        padding: "10px 28px",
        color: p.color("chalk"),
        background: paint.color,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", fontSize: 54, lineHeight: 1.1 }}>{code}</div>
        <div style={{ display: "flex", fontSize: 24, fontWeight: 600 }}>
          {[year === league.season ? "" : year, p.tag].filter(Boolean).join(" · ") || " "}
        </div>
      </div>
      <div style={{ display: "flex", fontSize: 84, lineHeight: 1 }}>{p.score}</div>
    </div>
  );
}

const HOLDS: Record<string, string> = { try: "Just scored", kickoff: "Kicking" };

function Call({ s, a, color }: { s: Situation; a: Answered; color: Color }) {
  const { summary: said } = a;
  const side = (x: Side) => (
    <Team
      pick={s.team[x]}
      score={s.score[x]}
      tag={s.ball === x ? (HOLDS[String(s.moment)] ?? "Has the ball") : undefined}
      color={color}
    />
  );
  /** Blue means the label stands behind it, as on the page. */
  const strong = (r: (typeof said.rows)[number]) =>
    said.label !== null && (r === said.rows[0] || r.tooClose);
  const down = downText(s);
  const spot = onDowns(s.moment) ? ` at ${s.yardsToGoal === 50 ? "" : "the "}${spotText(s)}` : "";
  const chip =
    said.label === "clear"
      ? { background: color("accent"), color: color("accent-text") }
      : said.label === "close"
        ? { background: color("slot"), color: color("ink"), border: `3px solid ${color("ink")}` }
        : {
            background: color("low-soft"),
            color: color("low"),
            border: `3px solid ${color("low")}`,
          };
  return (
    <div style={COLUMN}>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 20 }}>
        {side("away")}
        {side("home")}
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginTop: 16,
          fontSize: 27,
          fontWeight: 600,
          color: color("body"),
        }}
      >
        <div style={{ display: "flex" }}>
          {`${down[0]!.toUpperCase()}${down.slice(1)}${spot}, ${[timeText(s), stageText(s)].filter(Boolean).join(", ")}`}
        </div>
        <div style={{ display: "flex", padding: "4px 16px", ...chip }}>{labelText(a)}</div>
      </div>
      <div
        style={{
          display: "flex",
          flex: 1,
          alignItems: "center",
          fontSize: said.headline.length > 46 ? 46 : 60,
          lineHeight: 1.08,
          letterSpacing: "-0.02em",
        }}
      >
        {said.headline}
      </div>
      <div style={{ display: "flex", gap: 20 }}>
        {said.rows.map((r) => (
          <div
            key={r.action}
            style={{
              display: "flex",
              flex: 1,
              alignItems: "center",
              justifyContent: "space-between",
              padding: "12px 0 6px",
              borderTop: `6px solid ${color(strong(r) ? "accent" : "slot-border")}`,
            }}
          >
            <div style={{ display: "flex", fontSize: 27, fontWeight: 600 }}>{NAME[r.action]}</div>
            <div
              style={{
                display: "flex",
                alignItems: "baseline",
                gap: 8,
                fontSize: 21,
                fontWeight: 600,
              }}
            >
              <div
                style={{
                  display: "flex",
                  fontSize: 48,
                  fontWeight: 700,
                  lineHeight: 1,
                  color: color(strong(r) ? "accent" : "ink"),
                }}
              >
                {percent(r.win)}
              </div>
              to win
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Words({
  title,
  small,
  text,
  color,
}: Record<"title" | "small" | "text", string> & { color: Color }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center" }}>
      <div
        style={{
          display: "flex",
          fontSize: title.length > 20 ? 68 : 80,
          lineHeight: 1.05,
          letterSpacing: "-0.02em",
        }}
      >
        {title}
      </div>
      <div
        style={{
          display: "flex",
          marginTop: 10,
          fontSize: 30,
          fontWeight: 600,
          color: color("muted-text"),
        }}
      >
        {small}
      </div>
      <div
        style={{
          display: "flex",
          marginTop: 26,
          fontSize: 34,
          lineHeight: 1.3,
          fontWeight: 600,
          color: color("body"),
        }}
      >
        {text}
      </div>
    </div>
  );
}

/** The top of a list of calls: what was chosen and how far off it was, never how it turned out. */
function Top({ query, color }: { query: URLSearchParams; color: Color }) {
  const pick = readPick(query);
  const top = picked(callList(pick.list), pick).slice(0, 3);
  return (
    <div style={COLUMN}>
      <div style={{ display: "flex", marginTop: 26, fontSize: 46, lineHeight: 1.1 }}>
        {title(pick)}
      </div>
      <div style={{ ...COLUMN, justifyContent: "space-around" }}>
        {top.map((c, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 28 }}>
            <div
              style={{
                display: "flex",
                width: 165,
                fontSize: 54,
                lineHeight: 1,
                color: color(pick.list === "smart" ? "accent" : "low"),
              }}
            >
              {`${pick.list === "smart" ? "+" : "−"}${c.gap.toFixed(1)}`}
            </div>
            <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
              <div style={{ display: "flex", fontSize: 31, lineHeight: 1.2 }}>
                {`${c.team} ${CHOSE[c.choice]}, ${c.season} ${c.home || c.neutral ? "vs" : "at"} ${c.opponent}`}
              </div>
              <div style={{ display: "flex", fontSize: 24, fontWeight: 600, color: color("body") }}>
                {spotOf(c)}
              </div>
            </div>
          </div>
        ))}
        {top.length === 0 && (
          <div style={{ display: "flex", fontSize: 34 }}>No clear call of 3 points or more.</div>
        )}
      </div>
      <div style={{ display: "flex", fontSize: 22, fontWeight: 600, color: color("muted-text") }}>
        Points of win probability against the best other option
      </div>
    </div>
  );
}

/** What to draw. */
async function content(query: URLSearchParams, color: Color) {
  const game = query.get("game") !== null ? gameFile(query.get("game")!) : null;
  if (game) {
    const old = (club: string, score: number) => (
      <Team pick={{ code: club, year: league.season }} score={score} color={color} />
    );
    return (
      <div style={COLUMN}>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 40 }}>
          {old(game.away, game.score[1])}
          {old(game.home, game.score[0])}
        </div>
        <Words title={whenText(game)} small="" text={clearText(game)} color={color} />
      </div>
    );
  }
  const id = query.get("coach");
  if (id && coachIds().includes(id)) {
    const c = coach(id);
    return (
      <Words
        title={c.coach}
        small="Fourth downs and two-point choices, graded"
        text={summary(c)}
        color={color}
      />
    );
  }
  if (query.get("list")) return <Top query={query} color={color} />;
  const graded = query.get("team") && teamFile(query.get("team")!);
  if (graded)
    return (
      <Words
        title={graded.team}
        small="Fourth downs and two-point choices, graded"
        text={graded.summary}
        color={color}
      />
    );
  if (query.get("page") === "league")
    return (
      <Words
        title="Teams learned to go for it"
        small="Fourth downs since 1999"
        text={leagueSummary(trends())}
        color={color}
      />
    );
  const { situation, broken } = readLink(query);
  const answer = broken ? null : await answerOf(situation);
  if (answer) return <Call s={situation} a={answer} color={color} />;
  return (
    <Words
      title="Fourth-down calculator"
      small="Set any situation and see the call"
      text="What each choice does to the chance of winning, how sure the model is, and what would change the call."
      color={color}
    />
  );
}

/** Every letter a card can use. */
const LETTERS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,:;'’()%–−-+·?!&<>";

export async function GET(request: Request) {
  const color = tokens();
  const [body, letters] = await Promise.all([
    content(new URL(request.url).searchParams, color),
    fonts(LETTERS),
  ]);
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        padding: "36px 48px 28px",
        fontFamily: FONT,
        fontWeight: 700,
        background: color("bg"),
        color: color("ink"),
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 40, lineHeight: 1 }}>
        <Logo size={56} color={color} />
        Fourth Down
      </div>
      {body}
      <div
        style={{
          display: "flex",
          marginTop: 16,
          fontSize: 20,
          fontWeight: 600,
          color: color("muted-text"),
        }}
      >
        {NOTICE}
      </div>
    </div>,
    {
      width: 1200,
      height: 630,
      fonts: letters,
      headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" },
    },
  );
}
