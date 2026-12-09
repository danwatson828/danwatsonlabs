"use client";
/** A picked player's card: caricature, team, years, era, position, data confidence, peak or career. */
import type { Window } from "@dwl/gameto11-engine";
import type { Kit } from "@/lib/colors";
import type { Look } from "@/lib/looks";
import { CONFIDENCE_LABEL } from "@/lib/data-note";
import { eraOf } from "@/lib/eras";
import { positionLabel, yearsLabel } from "@/lib/format";
import type { Pick } from "@/lib/pick";
import { Avatar } from "./caricature";

export function ConfidenceChip({ level }: { level: Pick["entry"]["confidence"] }) {
  const tone = level === "solid" ? "bg-accent-soft" : level === "thin" ? "bg-low-soft" : "bg-slot";
  return <span className={`chip ${tone} text-ink`}>{CONFIDENCE_LABEL[level]}</span>;
}

export function WindowToggle({
  value,
  onChange,
  label,
}: {
  value: Window;
  onChange: (w: Window) => void;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex rounded-full border-2 border-ink bg-panel p-0.5 text-label font-extrabold uppercase"
    >
      {(["peak", "career"] as const).map((w) => (
        <button
          key={w}
          type="button"
          role="radio"
          aria-checked={value === w}
          onClick={() => onChange(w)}
          className={`rounded-full px-3 py-1 transition-colors ${value === w ? "bg-ink text-panel" : "text-ink hover:bg-slot"}`}
        >
          {w === "peak" ? "Peak" : "Career"}
        </button>
      ))}
    </div>
  );
}

export function PlayerCard({
  pick,
  kit,
  look,
  slotLabel,
  onWindow,
  onChange,
}: {
  pick: Pick;
  kit: Kit;
  look: Look;
  slotLabel: string;
  onWindow: (w: Window) => void;
  onChange: () => void;
}) {
  const { profile: p, window } = pick;
  const w = p[window];
  const era = eraOf(w.seasons);
  return (
    <article
      className="cel relative flex h-full flex-col p-3 animate-bounce-in"
      aria-label={`${slotLabel}: ${p.name}`}
    >
      <p className="text-label font-extrabold uppercase text-muted-foreground">{slotLabel}</p>
      <div className="mt-1 flex items-end gap-3">
        <Avatar
          className="size-16 shrink-0 rounded-xl border-2 border-ink bg-slot sm:size-20"
          body={{
            heightIn: p.body.heightIn.v,
            weightLb: p.body.weightLb.v,
            wingspanIn: p.body.wingspanIn.v,
          }}
          kit={kit}
          number={p.jerseyNumber?.v ?? null}
          look={look}
          label={`Cartoon of ${p.name}`}
        />
        <div className="min-w-0">
          <h3 className="font-display text-lg leading-tight text-ink sm:text-xl">
            {pick.entry.legend && (
              <span aria-label="Legend" className="mr-1 text-hot">
                ★
              </span>
            )}
            {p.name}
          </h3>
          <p className="truncate text-sm font-semibold">{w.team?.name ?? "Team unknown"}</p>
        </div>
      </div>
      <p className="mt-2 text-sm">
        {window === "peak" ? "Best three seasons" : "Career"}:{" "}
        <span className="font-bold tabular-nums">{yearsLabel(w.seasons)}</span> ·{" "}
        {positionLabel(p.position)}
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <span className="chip bg-pop text-ink">{era.label}</span>
        <ConfidenceChip level={w.confidence} />
      </div>
      <div className="mt-auto flex items-center justify-between gap-2 pt-3">
        <WindowToggle value={window} onChange={onWindow} label={`${p.name}: peak or career`} />
        <button
          type="button"
          onClick={onChange}
          className="text-sm font-bold text-accent underline underline-offset-4"
        >
          Change
        </button>
      </div>
    </article>
  );
}
