import type { Metadata } from "next";
import Link from "next/link";
import { GLOSSARY, type Term } from "@/lib/glossary";

export const metadata: Metadata = { title: "Glossary · Front Office" };

const GROUPS: Term["group"][] = [
  "Forecast",
  "Players",
  "Contracts",
  "Cap and tax",
  "Trades",
  "Draft",
];

/** Every term the site uses, defined once: the tooltips read from the same list. */
export default function GlossaryPage() {
  const terms = Object.entries(GLOSSARY) as [string, Term][];
  return (
    <div className="flex flex-col gap-3 p-3 md:p-4">
      <section className="panel flex flex-col gap-1.5 p-3 md:p-4">
        <p className="label">Glossary</p>
        <h1 className="text-title font-semibold tracking-tight text-ink">
          What every number means
        </h1>
        <p className="max-w-3xl text-link text-body">
          Every term on the site, in plain words. You&apos;ll see the short version anywhere a word
          has a dotted underline. Article numbers point to the 2023 labor deal between the league
          and the players (the CBA). To see how the forecasts are checked, go to the{" "}
          <Link href="/lab" className="underline">
            Model lab
          </Link>
          .
        </p>
        <nav aria-label="Glossary sections" className="flex flex-wrap gap-1 pt-1">
          {GROUPS.map((g) => (
            <a
              key={g}
              href={`#${g.toLowerCase().replace(/ /g, "-")}`}
              className="chip border-border text-ink hover:bg-slot"
            >
              {g}
            </a>
          ))}
        </nav>
      </section>
      {GROUPS.map((g) => (
        <section
          key={g}
          id={g.toLowerCase().replace(/ /g, "-")}
          className="panel scroll-mt-14"
          aria-labelledby={`h-${g}`}
        >
          <h2 id={`h-${g}`} className="panel-head">
            <span>{g}</span>
          </h2>
          <dl className="divide-y">
            {terms
              .filter(([, t]) => t.group === g)
              .map(([key, t]) => (
                <div
                  key={key}
                  id={key}
                  className="grid scroll-mt-14 gap-1 px-3 py-2 sm:grid-cols-[12rem_1fr]"
                >
                  <dt className="text-link font-semibold text-ink">{t.term}</dt>
                  <dd className="flex max-w-prose flex-col gap-1 text-link">
                    <span className="text-ink">{t.short}</span>
                    {t.more && <span className="text-body">{t.more}</span>}
                  </dd>
                </div>
              ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
