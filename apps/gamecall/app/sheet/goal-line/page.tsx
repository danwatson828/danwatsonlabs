import type { Metadata } from "next";
import { Fold, Top } from "@/components/page";
import { GoalLine } from "@/components/sheet/goal-line";
import { SheetTabs } from "@/components/sheet/tabs";
import { BEHIND, DOWNS, SPOTS } from "@/lib/no-score";
import { preview } from "@/lib/preview";

export const metadata: Metadata = preview(
  "Score or wait",
  "Tied or down 1 or 2 by the goal line in the last two minutes: when to score, when to run the clock first, and when the defense should let them in.",
);

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Page({ searchParams }: Props) {
  const q = await searchParams;
  const start = {
    behind: BEHIND.find((b) => String(b) === q.behind) ?? 2,
    down: DOWNS.find((d) => String(d) === q.down) ?? 1,
    yards: SPOTS.find((s) => String(s) === q.yards) ?? 5,
  };
  return (
    <>
      <Top
        nav={<SheetTabs on="/sheet/goal-line" />}
        title="Score or wait"
        about="Last two minutes, tied or down 1 or 2, close to the goal line. Scoring right away can leave the other team too much time."
      />
      <GoalLine key={`${start.behind}-${start.down}-${start.yards}`} start={start} />
      <Fold title="How to read it">
        <div className="space-y-3">
          <p>
            <strong className="font-semibold text-ink">What waiting means.</strong> Run or kneel,
            make them use timeouts, then score or kick late. The chance includes missed kicks and
            lost fumbles.
          </p>
          <p>
            <strong className="font-semibold text-ink">It happened in two Super Bowls.</strong> Tied
            with 1:36 left, the Chiefs knelt at the Eagles&apos; 2 and kicked the winner with 8
            seconds to go: 98% by waiting, 94% by scoring. Down 2 with 1:04 left, the Giants&apos;
            Ahmad Bradshaw tried to stop at the 1, fell in, and left Tom Brady 57 seconds: 94% by
            waiting, 91% by scoring. Both won.
          </p>
          <p>
            <strong className="font-semibold text-ink">How sure it is.</strong> It says wait or
            score when the gap is at least 1 point and 45 of 50 refits agree. Otherwise it&apos;s
            even. In 62 games from 2010 to 2023 that the model hadn&apos;t seen, it gave these teams
            a 92.2% chance on average, and they won 91.8%. Teams rarely score when it says wait, so
            there&apos;s little direct proof of that call.
          </p>
          <p>
            <strong className="font-semibold text-ink">What it assumes.</strong> Even teams, average
            kickers, outdoors, and one timeout left for the team with the ball. This is a separate
            model from Make the call, built for the last two minutes, so chances can differ.
          </p>
          <p>
            <strong className="font-semibold text-ink">Why leads aren&apos;t here.</strong> For
            teams already ahead by 1 to 3, the same check failed: it said 99%, and they won 86%.
          </p>
        </div>
      </Fold>
    </>
  );
}
