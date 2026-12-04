"use client";

import { useRouter } from "next/navigation";
import { useId, useMemo, useState } from "react";
import { Input } from "@dwl/ui/components/input";

/**
 * Type part of a name or ID and jump straight to that ACO. Arrow keys move through the matches and
 * Enter opens one, as in a native search box.
 */
export function AcoSearch({
  acos,
  hrefBase,
  placeholder = "Search 472 ACOs by name or ID",
}: {
  acos: { id: string; name: string; states: string }[];
  /** Each match links to `${hrefBase}${id}`… so the parent decides where. */
  hrefBase: { prefix: string; suffix: string };
  placeholder?: string;
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const list = useId();
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2) return [];
    return acos
      .filter((a) => a.name.toLowerCase().includes(t) || a.id.toLowerCase().includes(t))
      .sort(
        (a, b) =>
          Number(!a.name.toLowerCase().startsWith(t)) - Number(!b.name.toLowerCase().startsWith(t)),
      )
      .slice(0, 6);
  }, [acos, q]);
  const href = (id: string) => `${hrefBase.prefix}${id}${hrefBase.suffix}`;

  return (
    <div className="relative">
      <Input
        type="search"
        role="combobox"
        aria-expanded={matches.length > 0}
        aria-controls={list}
        aria-autocomplete="list"
        aria-activedescendant={matches[at] ? `${list}-${matches[at].id}` : undefined}
        aria-label="Find an ACO"
        value={q}
        placeholder={placeholder}
        onChange={(e) => {
          setQ(e.target.value);
          setAt(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setAt((i) => Math.min(i + 1, matches.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setAt((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter" && matches[at]) {
            router.push(href(matches[at].id));
          } else if (e.key === "Escape") {
            setQ("");
          }
        }}
        className="h-12 rounded-full px-5 text-blurb"
      />
      {matches.length > 0 && (
        <ul
          id={list}
          role="listbox"
          className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-card border bg-background shadow-lg"
        >
          {matches.map((a, i) => (
            <li
              key={a.id}
              id={`${list}-${a.id}`}
              role="option"
              aria-selected={i === at}
              onPointerEnter={() => setAt(i)}
              onPointerDown={(e) => {
                e.preventDefault();
                router.push(href(a.id));
              }}
              className="cursor-pointer px-5 py-3 aria-selected:bg-accent-soft"
            >
              <span className="block font-medium text-ink">{a.name}</span>
              <span className="block text-footer text-subtle">
                {a.id} · {a.states}
              </span>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && matches.length === 0 && (
        <p className="mt-2 text-footer text-subtle">{`No ACO name or ID contains "${q.trim()}".`}</p>
      )}
    </div>
  );
}
