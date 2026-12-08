"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { TeamLogo } from "@/components/team-mark";
import type { TeamCard } from "@/lib/home";
import { teamColor } from "@/lib/team-brand";

// The sidebar saves the team last opened under this key.
const STORE = "fo-team";
const subscribe = (cb: () => void) => {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
};
// The same tags as the team briefing: words first, color second.
const TONE: Record<string, { label: string; className: string }> = {
  act: { label: "Act", className: "border-accent/40 bg-accent-soft text-accent" },
  watch: { label: "Watch", className: "border-low/40 bg-low-soft text-low" },
  note: { label: "Note", className: "border-border text-muted-foreground" },
};
const pct = (x: number) => (x >= 0.995 ? ">99%" : x <= 0.005 ? "<1%" : `${Math.round(x * 100)}%`);
const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};

/**
 * "Your team" on the start screen: the team you last opened, in four numbers and the one thing
 * that needs a decision. With none saved yet, all 30 logos to pick from.
 */
export function YourTeam({ cards }: { cards: TeamCard[] }) {
  // undefined on the server and during hydration, so the page never flashes the wrong state.
  const saved = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(STORE),
    () => undefined,
  );
  const [picking, setPicking] = useState(false);
  if (saved === undefined) return <div className="panel min-h-[18rem] animate-pulse" />;
  const card = cards.find((c) => c.code === saved);
  if (!card || picking)
    return <Picker cards={cards} onCancel={card ? () => setPicking(false) : undefined} />;

  return (
    <section
      className="panel flex flex-col overflow-hidden border-t-4"
      style={{ borderTopColor: teamColor(card.code) }}
      aria-label={`Your team: ${card.name}`}
    >
      <div className="flex items-center gap-3 px-3 pt-3 md:px-4">
        <TeamLogo code={card.code} size={44} />
        <div className="min-w-0 flex-1">
          <p className="label">Your team</p>
          <h2 className="truncate text-title font-semibold text-ink">{card.name}</h2>
          <p className="text-link tabular-nums text-body">
            {card.wins}–{card.losses} · {ordinal(card.seed)} in the {card.conference}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setPicking(true)}
          className="self-start rounded px-2 py-1 text-footer font-semibold text-muted-foreground transition-colors hover:bg-slot hover:text-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          Change
        </button>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-3 py-3 md:px-4">
        <Figure
          label="Forecast"
          value={`${card.p50} wins`}
          sub={`likely ${card.p25}–${card.p75}`}
        />
        <Figure
          label="Top-6 seed"
          value={pct(card.top6)}
          sub={`${pct(card.postseason)} with the play-in`}
        />
        <Figure label="Title" value={pct(card.title)} sub="share of 10,000 seasons" />
        <Figure
          label="Cap"
          value={<span className={card.tight ? "text-low" : "text-accent"}>{card.cap}</span>}
          sub={
            card.tight
              ? "limits what a trade can take back"
              : card.cap.endsWith("room")
                ? "can absorb salary outright"
                : "under the tax"
          }
          small
        />
      </dl>

      {card.items.length > 0 && (
        <div className="mx-3 mb-3 flex flex-col rounded-md border bg-background md:mx-4">
          <p className="label border-b px-3 py-1.5">Top of the briefing</p>
          <ul className="divide-y">
            {card.items.map((item) => {
              const tone = TONE[item.tone] ?? TONE.note!;
              return (
                <li key={item.title} className="flex items-start gap-2 px-3 py-2">
                  <span className={`chip mt-px ${tone.className}`}>{tone.label}</span>
                  <span className="flex min-w-0 flex-col">
                    <span className="text-link font-semibold text-ink">{item.title}</span>
                    {item.href && item.cta && (
                      <Link
                        href={item.href}
                        className="text-footer font-semibold text-muted-foreground hover:text-ink hover:underline"
                      >
                        {item.cta} →
                      </Link>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="mt-auto flex flex-wrap items-center gap-2 border-t bg-background/60 px-3 py-2.5 md:px-4">
        <Link
          href={`/team/${card.code}`}
          className="rounded bg-ink px-3 py-1.5 text-link font-semibold text-background transition-transform hover:bg-ink/90 active:translate-y-px focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          Open the briefing
        </Link>
        <Link
          href={`/team/${card.code}/trade`}
          className="rounded border px-3 py-1.5 text-link font-semibold text-ink transition-colors hover:bg-slot active:translate-y-px"
        >
          Trade lab
        </Link>
        <Link
          href={`/team/${card.code}/cap`}
          className="rounded px-2 py-1.5 text-link font-semibold text-muted-foreground hover:text-ink hover:underline"
        >
          Cap sheet
        </Link>
      </div>
    </section>
  );
}

function Figure({
  label,
  value,
  sub,
  small = false,
}: {
  label: string;
  value: React.ReactNode;
  sub: string;
  small?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="label">{label}</dt>
      <dd
        className={`font-semibold tabular-nums text-ink ${small ? "text-heading leading-tight" : "text-figure"}`}
      >
        {value}
      </dd>
      <dd className="text-footer text-muted-foreground">{sub}</dd>
    </div>
  );
}

/** All 30 teams by conference. Opening one saves it as your team. */
function Picker({ cards, onCancel }: { cards: TeamCard[]; onCancel?: () => void }) {
  return (
    <section className="panel flex flex-col gap-3 p-3 md:p-4" aria-label="Pick your team">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="label">Start here</p>
          <h2 className="text-title font-semibold text-ink">Pick your team</h2>
          <p className="text-link text-body">
            Every page then opens on it: the briefing, roster, cap sheet, trade lab and picks.
          </p>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded px-2 py-1 text-footer font-semibold text-muted-foreground hover:bg-slot hover:text-ink"
          >
            Cancel
          </button>
        )}
      </div>
      {(["East", "West"] as const).map((conf) => (
        <div key={conf} className="flex flex-col gap-1">
          <p className="label">{conf}</p>
          <ul className="grid grid-cols-5 gap-1">
            {cards
              .filter((c) => c.conference === conf)
              .toSorted((a, b) => a.short.localeCompare(b.short))
              .map((c) => (
                <li key={c.code}>
                  <Link
                    href={`/team/${c.code}`}
                    title={c.name}
                    className="flex flex-col items-center gap-0.5 rounded-md border border-transparent px-1 py-1.5 transition-colors hover:border-border hover:bg-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <TeamLogo code={c.code} size={28} />
                    <span className="text-label font-semibold text-muted-foreground">{c.code}</span>
                  </Link>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
