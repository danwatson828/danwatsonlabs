"use client";

import type { BasisKey, CareBasis } from "@/lib/care-data";

/** Which group of ACOs every figure on a tab is set against. */
export function BasisPicker({
  bases,
  basis,
  onChange,
  note = "Percentiles put the best at 100 where lower or higher is clearly better; elsewhere they only say how many are below.",
}: {
  bases: CareBasis[];
  basis: BasisKey;
  onChange: (key: BasisKey) => void;
  note?: string;
}) {
  const current = bases.find((b) => b.key === basis)!;
  return (
    <div className="mt-5 rounded-card bg-accent-soft p-4">
      <p className="text-footer font-semibold text-ink" id="basis-label">
        Compare with
      </p>
      <div role="radiogroup" aria-labelledby="basis-label" className="mt-2 flex flex-wrap gap-2">
        {bases.map((b) => (
          <button
            key={b.key}
            type="button"
            role="radio"
            aria-checked={b.key === basis}
            onClick={() => onChange(b.key)}
            className={`h-9 rounded-full border px-4 text-footer font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
              b.key === basis
                ? "border-accent bg-accent text-accent-foreground"
                : "bg-background text-ink hover:border-accent"
            }`}
          >
            {b.label} <span className="font-normal opacity-80">({b.n})</span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-footer text-muted-foreground">
        {current.n} ACOs: {current.detail}. {note}
      </p>
    </div>
  );
}
