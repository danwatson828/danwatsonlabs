import type { Metadata } from "next";
import { Fold, Top } from "@/components/page";
import { Clock, type Start } from "@/components/sheet/clock";
import { SheetTabs } from "@/components/sheet/tabs";
import { BEHIND, NEXT, PLAYS, SPOTS, TO_GO } from "@/lib/clock";
import { preview } from "@/lib/preview";

export const metadata: Metadata = preview(
  "End-of-game clock",
  "When to call timeout, hurry or spike in the last two minutes, when the defense should use its timeouts, and how much time a stop leaves.",
);

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Page({ searchParams }: Props) {
  const q = await searchParams;
  const start: Start = {
    side: (["ball", "defense", "lead"] as const).find((s) => s === q.side) ?? "ball",
    behind: BEHIND.find((b) => String(b) === q.behind) ?? 2,
    next: NEXT.findIndex((_, i) => String(i) === q.next),
    yards: SPOTS.find((s) => String(s) === q.yards) ?? 40,
    down: ([1, 2, 3] as const).find((d) => String(d) === q.down) ?? 1,
    toGo: TO_GO.find((g) => String(g) === q.togo) ?? 5,
  };
  if (start.next < 0) start.next = 2;
  return (
    <>
      <Top
        nav={<SheetTabs on="/sheet/clock" />}
        title="End-of-game clock"
        about="When to call timeout, hurry or spike, and how much time a stop leaves."
      />
      <Clock key={JSON.stringify(start)} start={start} />
      <Fold title="How to read it">
        <div className="space-y-3">
          <p>
            <strong className="font-semibold text-ink">On offense, tied or behind.</strong> The last
            two minutes, played out snap by snap. Hurrying takes about 14 seconds, a spike 11 and a
            down. Waiting takes 37, which helps when a late kick wins and you don&apos;t want to
            leave time. It assumes even teams, average kickers, outdoors, and one timeout for the
            defense.
          </p>
          <p>
            <strong className="font-semibold text-ink">How close it came.</strong> In 1,540 games
            from 2010 to 2023 that the model hadn&apos;t seen, it gave teams behind by 1 to 3 a
            38.1% chance and they won 39.9%. Behind 4 to 8: 18.8%, and they won 21.0%. Tied: 68.8%,
            and they won 68.0%. That checks the chances. Which choice is better comes from the
            clock, so it&apos;s less directly tested.
          </p>
          <p>
            <strong className="font-semibold text-ink">On defense, behind.</strong> Clock
            arithmetic: 5 seconds for a run, 44 for a run and a full play clock, 9 for a punt. The
            two-minute warning stops it for free. Against 222 real stops, the typical miss was 4
            seconds or less. A timeout is used if it saves 10 seconds, or if the game would end
            without it.
          </p>
          <p>
            <strong className="font-semibold text-ink">Ahead.</strong> Rates from{" "}
            {PLAYS.toLocaleString("en-US")} third downs, 1999 to 2025. Teams choose when to throw,
            so the two groups faced different defenses.
          </p>
          <p>
            <strong className="font-semibold text-ink">Why there&apos;s no pick when ahead.</strong>{" "}
            I built one and it failed its check. On runs it said 88.4%, and those teams won 85.6%.
            It was furthest off where it liked the run best.
          </p>
        </div>
      </Fold>
    </>
  );
}
