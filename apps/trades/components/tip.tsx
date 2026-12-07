import { GLOSSARY, type TermKey } from "@/lib/glossary";

/**
 * A term with its explanation on hover, tap and keyboard focus. CSS only, so it works in server
 * and client components alike. Hidden tips use display: none so they never widen a scrolling
 * table. On a phone the bubble sits fixed above the tab bar, full width, so it never runs off
 * the screen or gets clipped by a scrolling table.
 */
export function Tip({
  tip,
  term,
  children,
  side = "top",
  align = "center",
  className = "",
}: {
  tip?: React.ReactNode;
  term?: TermKey;
  children: React.ReactNode;
  side?: "top" | "bottom";
  align?: "start" | "center" | "end";
  className?: string;
}) {
  const text = tip ?? (term ? GLOSSARY[term].short : undefined);
  if (!text) return <>{children}</>;
  return (
    <span
      tabIndex={0}
      className={`group/tip relative inline-flex cursor-help underline decoration-muted-foreground/50 decoration-dotted underline-offset-[3px] outline-none focus-visible:ring-2 focus-visible:ring-ring ${className}`}
    >
      {children}
      <TipText side={side} align={align}>
        {text}
      </TipText>
    </span>
  );
}

/**
 * Just the bubble, for a parent that is already focusable (a sort button, a link): give the
 * parent `group/tip relative` and put this inside it.
 */
export function TipText({
  children,
  side = "top",
  align = "center",
}: {
  children: React.ReactNode;
  side?: "top" | "bottom";
  align?: "start" | "center" | "end";
}) {
  const pos = `${side === "top" ? "bottom-full mb-1.5" : "top-full mt-1.5"} ${
    align === "start" ? "left-0" : align === "end" ? "right-0" : "left-1/2 -translate-x-1/2"
  }`;
  return (
    <span
      role="tooltip"
      className={`pointer-events-none absolute z-50 hidden w-64 rounded-md border border-ink bg-ink px-2.5 py-2 text-left text-footer font-normal normal-case leading-snug tracking-normal whitespace-normal text-background shadow-lg group-hover/tip:block group-focus-visible/tip:block group-focus/tip:block ${pos} max-sm:fixed max-sm:inset-x-3 max-sm:top-auto max-sm:bottom-[calc(4.5rem+env(safe-area-inset-bottom))] max-sm:m-0 max-sm:w-auto max-sm:translate-x-0 max-sm:text-link`}
    >
      {children}
    </span>
  );
}

/** A table header cell with a tooltip. Tips open below, aligned to the column. */
export function Th({
  children,
  tip,
  term,
  num = false,
  className = "",
  align,
}: {
  children: React.ReactNode;
  tip?: React.ReactNode;
  term?: TermKey;
  num?: boolean;
  className?: string;
  align?: "start" | "center" | "end";
}) {
  return (
    <th className={`${num ? "num" : ""} ${className}`}>
      <Tip tip={tip} term={term} side="bottom" align={align ?? (num ? "end" : "start")}>
        {children}
      </Tip>
    </th>
  );
}
