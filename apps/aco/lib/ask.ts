import { count, dollars, percent } from "./format";
import type { Bar } from "@/components/bars";

/** Shapes from services/api/app/aco/routes.py. */
export interface Listed {
  id: string;
  type: string;
  question: string;
}
export interface Questions {
  live: boolean;
  max_calls: number;
  questions: Listed[];
}
export interface Evidence {
  label: string;
  value: number;
  unit: string;
  aco_id: string | null;
  aco_name: string | null;
  period: string | null;
  file: string;
  performance_year: number;
  column: string;
}
export interface Step {
  name: string;
  arguments: Record<string, unknown>;
  result: Record<string, unknown>;
}
export interface Reply {
  id: string | null;
  question: string;
  text: string;
  refused: string | null;
  numbers: Evidence[];
  caveats: { id: string; text: string }[];
  steps: Step[];
  models: string[];
  usage: { calls: number; input_tokens: number; output_tokens: number };
  recorded_at: string | null;
  checks: Record<string, boolean> | null;
}

const TYPES: [string, string][] = [
  ["scenario", "What if"],
  ["compare", "Compare"],
  ["trend", "Over time"],
  ["rank", "First and last"],
  ["lookup", "One figure"],
  ["summary", "Whole program"],
  ["define", "Definitions"],
  ["refuse", "What it won't answer"],
];
export const CHECKS: Record<string, string> = {
  numbers: "Figures match the answer key",
  citations: "Sources match the key",
  refusal: "Answered or declined as it should",
  invented: "No figure the tools didn't return",
  caveats: "Every needed warning is there",
  tools: "Each step gives the same result when run again",
};
export const REFUSED: Record<string, string> = {
  forecast: "It won't predict results",
  causal: "It won't claim a cause",
  upcoding: "It won't advise coding for revenue",
  individual: "It won't answer about individuals",
  out_of_scope: "Not in these files",
};

/** Only the kinds of question that have an answer, in a fixed order. */
export function types(list: Listed[]): { key: string; label: string }[] {
  const have = new Set(list.map((q) => q.type));
  const known = TYPES.filter(([key]) => have.delete(key)).map(([key, label]) => ({ key, label }));
  return [...known, ...[...have].map((key) => ({ key, label: key.replaceAll("_", " ") }))];
}

export function firstShown(list: Listed[], linked: string | null): Listed | undefined {
  return list.find((q) => q.id === linked) ?? list.find((q) => q.type === TYPES[0]![0]) ?? list[0];
}

const minus = (s: string) => s.replace("-", "−");
const upTo = (n: number, digits: number) =>
  minus(n.toLocaleString("en-US", { maximumFractionDigits: digits }));

export function showValue(value: number, unit: string): string {
  switch (unit) {
    case "fraction":
      return percent(value, 2);
    case "dollars":
      return dollars(value);
    case "dollars_per_person_year":
      return `${dollars(value)} per person-year`;
    case "per_1000_person_years":
      return `${upTo(value, 1)} per 1,000 person-years`;
    case "score_0_100":
      return `${minus(value.toFixed(2))} of 100`;
    case "days":
      return `${upTo(value, 1)} days`;
    case "acos":
      return `${count(value)} ${value === 1 ? "ACO" : "ACOs"}`;
    case "people":
      return `${count(value)} people`;
    case "person_years":
      return `${count(value)} person-years`;
    case "place":
      return `Place ${count(value)}`;
    default:
      return upTo(value, 4);
  }
}

const VERBS: Record<string, string> = {
  find_aco: "Searched names",
  lookup: "Looked up",
  compare: "Compared",
  trend: "Followed over time",
  rank: "Ranked",
  summarize: "Summarized",
  define: "Checked a definition",
  scenario: "Ran the payment rules",
};
const PLAIN = new Set([
  "aco_id",
  "aco_ids",
  "field",
  "period",
  "periods",
  "order",
  "track",
  "revenue",
  "state",
  "text",
]);

export function stepWords(step: Step): { verb: string; details: string[] } {
  const details = Object.entries(step.arguments)
    .filter(([, v]) => v !== null && v !== undefined)
    .map(([k, v]) => {
      const shown = Array.isArray(v) ? v.join(", ") : minus(String(v));
      return PLAIN.has(k) ? shown : `${k} ${shown}`;
    });
  return { verb: VERBS[step.name] ?? step.name, details };
}

export type Chart =
  | { kind: "bars"; bars: Bar[] }
  | {
      kind: "scenario";
      before: number;
      after: number;
      low: number;
      high: number;
      min: number;
      max: number;
    };

interface Row {
  aco_id: string;
  aco_name: string;
  period: string;
  value: unknown;
}
/** CMS scored quality one way through 2020, another in 2021-23 and another from 2024. */
const scoring = (period: string) => (period < "2021" ? 0 : period < "2024" ? 1 : 2);

/** A picture of the last step that has one. Every mark is a value a tool returned. */
export function chartOf(steps: Step[]): Chart | null {
  for (const { name, result } of [...steps].reverse()) {
    if ("error" in result) continue;
    if (name === "scenario") {
      const [after, low, high] = [result.net, result.low, result.high] as number[];
      const before = (result.baseline as { net_savings: number }).net_savings;
      const ends = [before, after!, low!, high!];
      const pad = (Math.max(...ends) - Math.min(...ends)) * 0.1 || 1;
      return {
        kind: "scenario",
        before,
        after: after!,
        low: low!,
        high: high!,
        min: Math.min(...ends) - pad,
        max: Math.max(...ends) + pad,
      };
    }
    const rows = ((result.values ?? result.rows ?? []) as Row[]).filter(
      (r): r is Row & { value: number } => typeof r.value === "number",
    );
    if (rows.length < 2) continue;
    const overTime = name === "trend";
    const quality = result.field === "quality_score";
    return {
      kind: "bars",
      bars: rows.map((r, i) => ({
        label: overTime ? `PY${r.period}` : r.aco_name,
        note: overTime ? undefined : r.aco_id,
        value: r.value,
        text: showValue(r.value, result.unit as string).replace(/ per .*| of 100/, ""),
        breakBefore:
          overTime && quality && i > 0 && scoring(rows[i - 1]!.period) !== scoring(r.period)
            ? "CMS scored quality differently from here, so don't compare across this line."
            : undefined,
      })),
    };
  }
  return null;
}

/** A message fit to show. Never the request, so never the key. */
export class ApiError extends Error {}

async function send<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError("The answering service can't be reached right now.");
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return body as T;
  const detail = (body as { detail?: unknown } | null)?.detail;
  throw new ApiError(
    typeof detail === "string" ? detail : "The answering service couldn't handle that.",
  );
}

const at = (api: string, path: string) => `${api.replace(/\/+$/, "")}${path}`;

export const get = <T>(api: string, path: string, signal?: AbortSignal) =>
  send<T>(at(api, path), { signal });

export const post = <T>(
  api: string,
  path: string,
  body: unknown,
  headers: Record<string, string>,
  signal?: AbortSignal,
) =>
  send<T>(at(api, path), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal,
  });
