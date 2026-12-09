/**
 * The share card: the final score of a shared game, or the plain card without one. X and
 * Facebook show it as the link's preview; the Instagram button posts it as a picture.
 */
import { ImageResponse } from "next/og";
import { OG } from "@/lib/og-palette";
import { sharedGame, type SharedGame } from "@/lib/shared-game";

/** The display font, subset to the card's own letters; the default font if it won't load. */
async function bungee(text: string): Promise<ArrayBuffer | null> {
  try {
    const css = await (
      await fetch(
        `https://fonts.googleapis.com/css2?family=Bungee&text=${encodeURIComponent(text)}`,
      )
    ).text();
    const src = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
    return src ? await (await fetch(src)).arrayBuffer() : null;
  } catch {
    return null;
  }
}

function Score({ g }: { g: SharedGame }) {
  const side = (s: "a" | "b", i: 0 | 1) => (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 420 }}>
      <div
        style={{
          fontFamily: "Bungee",
          fontSize: g.names[s].length > 12 ? 38 : 54,
          color: g.winner === s ? OG.boardText : OG.boardMuted,
          textTransform: "uppercase",
          textAlign: "center",
        }}
      >
        {g.names[s]}
      </div>
      <div
        style={{
          width: 240,
          height: 18,
          marginTop: 10,
          borderRadius: 9,
          background: g.kits[i].jersey ?? OG.accent,
          border: `4px solid ${OG.boardMuted}`,
        }}
      />
      <div
        style={{
          fontFamily: "Bungee",
          fontSize: 170,
          lineHeight: 1,
          color: g.winner === s ? OG.boardText : OG.boardMuted,
        }}
      >
        {String(g.score[i])}
      </div>
    </div>
  );
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        marginTop: 24,
        padding: "24px 24px 20px",
        background: OG.board,
        border: `8px solid ${OG.ink}`,
        borderRadius: 32,
        boxShadow: `10px 10px 0 ${OG.ink}`,
      }}
    >
      <div style={{ display: "flex", alignItems: "center" }}>
        {side("a", 0)}
        <div style={{ fontFamily: "Bungee", fontSize: 90, color: OG.boardMuted }}>–</div>
        {side("b", 1)}
      </div>
      <div
        style={{
          fontFamily: "Bungee",
          fontSize: 30,
          color: OG.pop,
          letterSpacing: 4,
          marginTop: 6,
        }}
      >
        FINAL
      </div>
    </div>
  );
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const g = await sharedGame(url.search, url.origin);
  // Every word on the card is in the display font, which only has capitals.
  const lines = g ? [] : ["ANY TWO PLAYERS.", "ANY ERA.", "ONE BASKET."];
  const footer = g
    ? "WATCH IT, THEN PICK YOUR OWN TWO PLAYERS."
    : "PICK TWO. WATCH THEM PLAY TO 11.";
  const names = g ? `${g.names.a}${g.names.b}`.toUpperCase() : "";
  const font = await bungee(`GAME TO 11 FINAL –0123456789${names}${lines.join("")}${footer}`);
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: 48,
        background: OG.bg,
        color: OG.ink,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", alignSelf: "flex-start" }}>
        <div
          style={{
            width: 46,
            height: 46,
            borderRadius: 23,
            background: OG.ball,
            border: `6px solid ${OG.ink}`,
            marginRight: 16,
          }}
        />
        <div style={{ fontFamily: "Bungee", fontSize: 44 }}>GAME TO 11</div>
      </div>
      {g ? (
        <Score g={g} />
      ) : (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            marginTop: 90,
            fontFamily: "Bungee",
            fontSize: 76,
            lineHeight: 1.15,
            textAlign: "center",
          }}
        >
          <div>{lines[0]}</div>
          <div>{lines[1]}</div>
          <div style={{ color: OG.hot }}>{lines[2]}</div>
        </div>
      )}
      <div style={{ display: "flex", marginTop: "auto", fontFamily: "Bungee", fontSize: 30 }}>
        {footer}
      </div>
    </div>,
    {
      width: 1200,
      height: 630,
      fonts: font ? [{ name: "Bungee", data: font, weight: 400, style: "normal" }] : undefined,
      headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" },
    },
  );
}
