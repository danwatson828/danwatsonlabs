import type { Metadata } from "next";
import { Fold, Top } from "@/components/page";
import { Sheet } from "@/components/sheet/sheet";
import { SheetTabs } from "@/components/sheet/tabs";
import { league } from "@/lib/league";
import { preview } from "@/lib/preview";
import { TIMES, type Setup } from "@/lib/sheet";

export const metadata: Metadata = preview(
  "Call sheet",
  "A fourth-down and two-point card for any NFL matchup: how far is worth going for, by field position and score.",
);

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Page({ searchParams }: Props) {
  const q = await searchParams;
  const club = (key: string, usual: string) => {
    const code = q[key];
    return league.seasons[league.season]!.teams.find((t) => t.code === code)?.code ?? usual;
  };
  const us = club("team", "BUF");
  const them = club("against", us === "KC" ? "BUF" : "KC");
  const year = league.season;
  const start: Setup = {
    us: { code: us, year },
    them: { code: them === us ? (us === "KC" ? "BUF" : "KC") : them, year },
    site: q.site === "away" || q.site === "neutral" ? q.site : "home",
    time: TIMES.find((t) => t.id === q.time)?.id ?? "first",
  };
  return (
    <>
      <div className="print:hidden">
        <Top
          nav={<SheetTabs on="/sheet" />}
          title="Call sheet"
          about="Pick the matchup. Get the card: when to go on fourth down, and when to go for two."
        />
      </div>
      <Sheet start={start} />
      <div className="print:hidden">
        <Fold title="How to read it">
          <div className="space-y-3">
            <p>
              <strong className="font-semibold text-ink">Same model as Make the call.</strong> Each
              box runs every distance from that spot and score through it, with all 50 versions of
              the model. It&apos;s clear when they agree by enough, and close when they don&apos;t.
            </p>
            <p>
              <strong className="font-semibold text-ink">Third down.</strong> The card works a play
              early too. If going is clear with 4 or fewer, a third-down play that gets you to 4
              leaves one more try.
            </p>
            <p>
              <strong className="font-semibold text-ink">What it assumes.</strong> Three timeouts
              each, the home stadium&apos;s roof, and the other team getting the ball after
              halftime. Team strength comes from betting lines. Weather, injuries and the kicker
              aren&apos;t counted.
            </p>
            <p>
              <strong className="font-semibold text-ink">The last five minutes</strong> aren&apos;t
              here. The clock changes the answer from one play to the next, and the model is weaker
              near the end of close games. Use Make the call.
            </p>
          </div>
        </Fold>
      </div>
    </>
  );
}
