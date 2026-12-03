import type { Metadata } from "next";
import Link from "next/link";
import { YEARS } from "@/lib/types";

export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <div className="page-container">
      <h1 className="font-serif text-title text-ink">No such page</h1>
      <p className="mt-4 max-w-2xl text-lead">
        CMS published no results here. An ACO has a page for each year it reported, from PY
        {YEARS.at(-1)} to PY{YEARS[0]}, under the ID CMS uses.
      </p>
      <p className="mt-6">
        <Link href="/" className="font-semibold text-accent underline-offset-4 hover:underline">
          Find an ACO in the list →
        </Link>
      </p>
    </div>
  );
}
