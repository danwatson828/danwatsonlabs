import { useEffect, useState } from "react";

/** A JSON file fetched once, when it's first needed. Undefined while it loads. */
export function useFile<T>(path: string | null): T | "failed" | undefined {
  const [files, set] = useState<Record<string, T | "failed">>({});
  const missing = path && !(path in files) ? path : null;
  useEffect(() => {
    if (!missing) return;
    const load = async (): Promise<T | "failed"> => {
      try {
        const answer = await fetch(missing);
        return answer.ok ? ((await answer.json()) as T) : "failed";
      } catch {
        return "failed";
      }
    };
    void load().then((body) => set((was) => ({ ...was, [missing]: body })));
  }, [missing]);
  return path ? files[path] : undefined;
}
