import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Tabs } from "@/components/tabs";
import { Term } from "@/components/term";
import { YearSwitch } from "@/components/year-switch";
import { count, trackName } from "@/lib/format";
import { ACO_TABS, acoHref, acosHref, compareHref } from "@/lib/routes";
import { load, yearsOf, type AcoParams } from "./load";

/** Every screen of one ACO's profile: who it is, which year, and tabs for the rest. */
export default async function AcoLayout(props: AcoParams & { children: ReactNode }) {
  const found = await load(props);
  if (!found) notFound();
  const { aco, year } = found;
  const id = aco.aco_id;
  return (
    <div className="page-container">
      <Link
        href={acosHref(year)}
        className="text-link font-semibold text-accent underline-offset-4 hover:underline"
      >
        ← All ACOs, {year}
      </Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
        <div className="max-w-3xl">
          <h1 className="font-serif text-title text-ink">{aco.aco_name}</h1>
          <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-footer text-muted-foreground">
            <span>{id}</span>
            <span aria-hidden="true">·</span>
            <Term k="track">{trackName(aco.track)}</Term>
            <span aria-hidden="true">·</span>
            <Term k="twoSided">
              {aco.risk_model === "two_sided" ? "Pays back losses" : "No losses owed"}
            </Term>
            <span aria-hidden="true">·</span>
            <Term k="lowRevenue">
              {aco.revenue_category === "low" ? "Low revenue" : "High revenue"}
            </Term>
            <span aria-hidden="true">·</span>
            <Term k="beneficiaries">{count(aco.assigned_beneficiaries)} people</Term>
            <span aria-hidden="true">·</span>
            <span>{aco.service_area_states?.join(", ") ?? "Area not published"}</span>
          </p>
        </div>
        <Link
          href={compareHref([id], year)}
          className="inline-flex h-10 items-center rounded-full border px-5 text-link font-semibold text-accent hover:border-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          Compare with others
        </Link>
      </div>
      <div className="mt-5">
        <YearSwitch
          links={yearsOf(id).map((y) => ({ year: y, href: acoHref(id, y) }))}
          current={year}
          keepTab
        />
      </div>
      <div className="sticky top-14 z-20 mt-6 bg-background md:top-16">
        <Tabs
          label={`${aco.aco_name}, ${year}`}
          tabs={ACO_TABS.map((t) => ({ label: t.label, href: acoHref(id, year, t.slug) }))}
        />
      </div>
      <div className="pt-8">{props.children}</div>
    </div>
  );
}
