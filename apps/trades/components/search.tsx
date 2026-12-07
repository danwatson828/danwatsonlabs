"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";

export interface SearchItem {
  kind: "team" | "player";
  label: string;
  sub: string;
  href: string;
}

/** Jump to any team or player. Press / to focus, arrows to move, Enter to go. */
export function Search({ items }: { items: SearchItem[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(t.tagName)) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const hits = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return [];
    return items
      .filter(
        (i) => i.label.toLowerCase().includes(needle) || i.sub.toLowerCase().startsWith(needle),
      )
      .sort(
        (a, b) =>
          Number(b.label.toLowerCase().startsWith(needle)) -
            Number(a.label.toLowerCase().startsWith(needle)) || (a.kind === "team" ? -1 : 1),
      )
      .slice(0, 8);
  }, [items, q]);

  const go = (href: string) => {
    setQ("");
    input.current?.blur();
    router.push(href);
  };
  const show = focused && hits.length > 0;

  return (
    <div className="relative w-full max-w-sm">
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-activedescendant={show ? `${listId}-${active}` : undefined}
        aria-label="Search teams and players"
        placeholder="Search teams and players  /"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setActive(0);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setActive((a) => Math.min(hits.length - 1, a + 1));
          else if (e.key === "ArrowUp") setActive((a) => Math.max(0, a - 1));
          else if (e.key === "Enter" && hits[active]) go(hits[active].href);
          else if (e.key === "Escape") input.current?.blur();
          else return;
          e.preventDefault();
        }}
        className="w-full rounded border bg-background px-2.5 py-1.5 text-link text-ink placeholder:text-subtle"
      />
      {show && (
        <ul
          id={listId}
          role="listbox"
          className="absolute top-full z-30 mt-1 w-full overflow-hidden rounded border bg-panel shadow-md"
        >
          {hits.map((h, i) => (
            <li
              key={h.href}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={() => go(h.href)}
              onMouseEnter={() => setActive(i)}
              className="flex cursor-pointer items-baseline justify-between gap-3 px-2.5 py-1.5 text-link aria-selected:bg-slot"
            >
              <span className="font-semibold text-ink">{h.label}</span>
              <span className="text-footer text-muted-foreground">{h.sub}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
