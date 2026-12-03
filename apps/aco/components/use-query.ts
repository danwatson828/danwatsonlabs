"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

const CHANGED = "aco:query";

function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

/**
 * The URL's query as state, so any view can be shared. Pages stay static: the server renders the
 * defaults and the browser applies the query after hydration.
 */
export function useQuery() {
  const search = useSyncExternalStore(
    subscribe,
    () => window.location.search,
    () => "",
  );
  const query = useMemo(() => new URLSearchParams(search), [search]);
  const update = useCallback((patch: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    const q = next.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${q ? `?${q}` : ""}${window.location.hash}`,
    );
    window.dispatchEvent(new Event(CHANGED));
  }, []);
  return [query, update] as const;
}
