import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Metadata } from "next";
import { ModelTabs } from "@/components/model/tabs";
import { Top } from "@/components/page";
import { board } from "@/lib/coach-files";
import { COLUMNS, DATASET } from "@/lib/dataset";
import { preview } from "@/lib/preview";
import { soFar } from "@/lib/season";

export const metadata: Metadata = preview(
  "Open decisions dataset",
  "Every NFL fourth down and every choice after a touchdown since 1999, with the chance to win for each option. Free to download and reuse.",
);

const LINK = "text-ink underline decoration-slot-border underline-offset-4 hover:decoration-accent";
const SOURCE =
  "https://github.com/danwatson828/danwatsonlabs/blob/main/apps/gamecall/lib/dataset.ts";

/** Counted from the file itself, which the build writes first (scripts/copy-data.mjs). */
function facts() {
  const file = readFileSync(join(process.cwd(), "public/data/fourth-down-decisions.csv"), "utf8");
  const lines = file.trimEnd().split("\n");
  const season = (line: string) => line.split(",")[1]!;
  return {
    calls: (lines.length - 1).toLocaleString("en-US"),
    size: Math.round(Buffer.byteLength(file) / 1e6),
    from: season(lines[1]!),
    to: season(lines.at(-1)!),
  };
}

export default function Page() {
  const { calls, size, from, to } = facts();
  return (
    <div>
      <Top
        nav={<ModelTabs on="/dataset" />}
        title={`Every call since ${from}, free to use`}
        cells={[
          { value: calls, name: "calls", tone: "good" },
          { value: `${size} MB`, name: "one CSV file" },
        ]}
      />
      <div className="max-w-3xl">
        <p className="mt-5 text-lg text-pretty">
          {calls} fourth downs and choices after a touchdown, {from} to {to}. Each row has the
          situation, what the team chose, and the model&apos;s chance to win with each option.
        </p>
        <p className="mt-5">
          <a
            href={`/data/${DATASET}`}
            download
            className="inline-flex min-h-12 items-center bg-accent px-5 text-lg font-semibold text-accent-foreground"
          >
            Download the CSV ({size} MB)
          </a>
        </p>

        <h2 className="mt-12 text-section font-semibold text-ink">Before you use it</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>
            <strong className="font-semibold text-ink">These are estimates.</strong> Each comes from
            models that never saw that game, though they learned from others that season.
            They&apos;re weakest late in close games and in overtime before the next score wins,
            where the label is &ldquo;none&rdquo;.
          </li>
          <li>
            <strong className="font-semibold text-ink">It leaves things out.</strong> There are no
            play descriptions, results of plays or ranges. A few plays with missing data aren&apos;t
            in here.
          </li>
          <li>
            <strong className="font-semibold text-ink">This season.</strong> {soFar(board())}
          </li>
          <li>
            <strong className="font-semibold text-ink">It can change.</strong> The file is rebuilt
            with the site, so keep your copy if you need the same numbers later.
          </li>
        </ul>

        <h2 className="mt-12 text-section font-semibold text-ink">License and credit</h2>
        <p className="mt-3">
          Free to share and adapt, even commercially, under{" "}
          <a href="https://creativecommons.org/licenses/by/4.0/" className={LINK}>
            CC BY 4.0
          </a>
          . Please credit both: &ldquo;Fourth Down by Dan Watson
          (danwatsonlabs.com/projects/fourth-down), built on play-by-play data from nflverse.&rdquo;
        </p>
        <p className="mt-3">
          The games and situations come from{" "}
          <a href="https://github.com/nflverse/nflverse-data" className={LINK}>
            nflverse
          </a>
          , also CC BY 4.0. The underlying NFL data belongs to its owners.
        </p>

        <h2 className="mt-12 text-section font-semibold text-ink">What each column means</h2>
        <dl className="mt-3">
          {COLUMNS.map(([name, meaning]) => (
            <div key={name} className="border-t py-3">
              <dt>
                <code className="font-semibold text-ink">{name}</code>
              </dt>
              <dd>{meaning}.</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4">
          <a href={SOURCE} className={LINK}>
            The code that writes the file
          </a>
        </p>
      </div>
    </div>
  );
}
