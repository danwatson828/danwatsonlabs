import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Calls } from "@/components/games/calls";
import { callList } from "@/lib/call-files";
import { picked, readPick, title, toQuery, verdict } from "@/lib/calls";
import { situation } from "@/lib/coach-text";
import { preview } from "@/lib/preview";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const asked = await searchParams;
  const pick = readPick({
    get: (name) => (typeof asked[name] === "string" ? asked[name] : null),
  });
  const first = picked(callList(pick.list), pick)[0];
  return preview(
    title(pick),
    first
      ? `First: ${situation(first)}. ${verdict(first)}`
      : "No clear call here moved the chance of winning by 3 points or more.",
    toQuery(pick),
  );
}

export default function Page() {
  return (
    <div className="max-w-2xl">
      <Link
        href="/games"
        className="mt-3 flex min-h-11 w-fit items-center underline underline-offset-4 hover:text-ink"
      >
        Past games
      </Link>
      <Suspense>
        <Calls />
      </Suspense>
      <details className="mt-10 border-t pt-5">
        <summary className="font-display text-section font-semibold text-ink">
          How these lists are made
        </summary>
        <div className="mt-4 space-y-3">
          <p>
            <strong className="font-semibold text-ink">The gap.</strong> For every option, the model
            estimates the team&apos;s chance of winning before the play, using that season&apos;s
            rules and without having seen that game. The gap is the choice against the best other
            option. 100 points is one win.
          </p>
          <p>
            <strong className="font-semibold text-ink">Why the smart list leaves some out.</strong>{" "}
            Punting on 4th and 31 beats going for it by a mile, but everyone punts. So that list
            only has calls that fewer than half the league would have made in the same spot that
            season.
          </p>
          <p>
            <strong className="font-semibold text-ink">Read the range.</strong> The model gives the
            true gap a 90% chance of falling inside. Most of the biggest gaps come from the last
            five minutes of one-score games, where the ranges are widest. The very top of a list is
            also where a model&apos;s mistakes collect, so treat the order as rough.
          </p>
          <p>
            <strong className="font-semibold text-ink">What the model can&apos;t see.</strong>{" "}
            Weather, injuries and a team&apos;s plan. Some of these calls had good reasons. Botched
            snaps aren&apos;t listed, because the choice behind them isn&apos;t certain.
          </p>
          <p>
            <strong className="font-semibold text-ink">Who decided.</strong> The head coach is named
            as the decision-maker of record. Others shape these calls too, and one call says little
            about anyone&apos;s ability.
          </p>
        </div>
      </details>
    </div>
  );
}
