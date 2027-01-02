import { money } from "@/lib/format";
import type { CapPosition } from "@dwl/cba-rules";
import { capStatus } from "@/lib/cap-status";

/** Shared pieces of the front office system. Server-safe (no hooks). */

export const m1 = (n: number) => money(n);
export const m0 = (n: number) => money(n, 0);
export const signed = (n: number) => `${n >= 0 ? "+" : "−"}${m1(Math.abs(n))}`;
/** A rating with its sign: +2.1, −0.4. */
export const plus = (n: number) => {
  const t = Math.abs(n).toFixed(1);
  return t === "0.0" ? t : `${n > 0 ? "+" : "−"}${t}`;
};
export const one = (n: number | undefined) => (n === undefined ? "–" : n.toFixed(1));

export function Panel({
  title,
  action,
  children,
  className = "",
  bodyClass = "",
}: {
  title?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClass?: string;
}) {
  return (
    <section className={`panel ${className}`}>
      {title && (
        <h2 className="panel-head">
          <span>{title}</span>
          {action && <span className="normal-case tracking-normal">{action}</span>}
        </h2>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

export function Stat({
  label,
  value,
  sub,
  tone,
  className = "",
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tone?: "low" | "good";
  className?: string;
}) {
  return (
    <div className={`flex min-w-0 flex-col gap-0.5 ${className}`}>
      <span className="label">{label}</span>
      <span
        className={`text-stat font-semibold tabular-nums ${tone === "low" ? "text-low" : tone === "good" ? "text-accent" : "text-ink"}`}
      >
        {value}
      </span>
      {sub && <span className="truncate text-footer text-muted-foreground">{sub}</span>}
    </div>
  );
}

export function CapChip({ position }: { position: CapPosition }) {
  const s = capStatus(position);
  return (
    <span
      className={`chip ${s.tight ? "border-low/40 bg-low-soft text-low" : "border-accent/30 bg-accent-soft text-accent"}`}
    >
      {s.label}
    </span>
  );
}

const STATUS_LABEL: Record<string, string> = {
  player: "PO",
  team: "TO",
  nonGuaranteed: "NG",
  dead: "Dead",
};
const STATUS_TITLE: Record<string, string> = {
  player: "Player option",
  team: "Team option",
  nonGuaranteed: "Not guaranteed",
  dead: "Dead money",
};

/** A short tag for a contract season that isn't plainly guaranteed. */
export function SeasonTag({ status }: { status: string }) {
  if (!STATUS_LABEL[status]) return null;
  return (
    <abbr
      title={STATUS_TITLE[status]}
      className="chip ml-1 border-border no-underline text-muted-foreground"
    >
      {STATUS_LABEL[status]}
    </abbr>
  );
}

const VERDICT: Record<string, { label: string; tone: string }> = {
  now: { label: "Peak now", tone: "border-accent/30 bg-accent-soft text-accent" },
  later: { label: "Peaks later", tone: "border-series-1/30 text-ink" },
  negative: { label: "Paid over value", tone: "border-low/40 bg-low-soft text-low" },
};

export function WindowChip({ verdict, peak }: { verdict?: string; peak?: string }) {
  const v = verdict && VERDICT[verdict];
  if (!v) return <span className="text-muted-foreground">–</span>;
  return (
    <span
      className={`chip ${v.tone}`}
      title={peak ? `Most trade value at the start of ${peak}` : undefined}
    >
      {v.label}
      {verdict === "later" && peak ? ` ${peak.slice(2)}` : ""}
    </span>
  );
}
