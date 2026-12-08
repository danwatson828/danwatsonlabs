import "server-only";
import data from "../../../data/nba/model_bakeoff.json";

/**
 * The model bake-off (docs/evals/model-bakeoff.md): every model the hub uses against
 * regression, GLM, random forest and XGBoost challengers, each scored only on seasons its fit
 * never saw. The numbers come from pipelines/models/bakeoff.py; this file only shapes them.
 */

export type Comparison = {
  diff: number;
  lo: number;
  hi: number;
  p: number;
  seasons_won: number;
  seasons: number;
};

export type BakeoffModel = {
  name: string;
  family: string;
  note: string;
  mae: number;
  rmse: number;
  bias: number;
  bySeason: Record<string, number>;
  vsApp: Comparison | null;
};

export type Verdict = "replace" | "keep" | "tie";

export type BakeoffTarget = {
  id: string;
  title: string;
  question: string;
  unit: string;
  rows: number;
  rowsNote: string;
  testSeasons: number[];
  production: string;
  models: BakeoffModel[];
  /** The app's model. */
  app: BakeoffModel;
  /** The best model that isn't the app's. */
  challenger: BakeoffModel;
  verdict: Verdict;
  /** One sentence from the pipeline: the call and the numbers behind it. */
  verdictText: string;
  byCheckpoint?: Record<string, number>[];
  robustness?: { note: string; rows: number; models: { name: string; mae: number }[] };
};

const FAMILY: Record<string, string> = {
  production: "In the app",
  previous: "Old app",
  baseline: "Baseline",
  linear: "Regression",
  glm: "GLM",
  trees: "Trees",
  ensemble: "Blend",
};

export const familyLabel = (f: string) => FAMILY[f] ?? f;

/** Model names as the page shows them: the app's own model is called the app's. */
export function displayName(name: string): string {
  if (name.endsWith(" (the app)")) return `App: ${name.slice(0, -" (the app)".length)}`;
  if (name.startsWith("Production (")) return `App: ${name.slice("Production (".length, -1)}`;
  if (name === "Production, recalibrated") return "Old 3-2-1, recalibrated";
  return name;
}

function shape(t: (typeof data.targets)[number]): BakeoffTarget {
  const models = t.models as BakeoffModel[];
  const app = models.find((m) => m.name === t.production);
  const challenger = models.find((m) => m.name === t.verdict.challenger);
  if (!app || !challenger) throw new Error(`bake-off target ${t.id} is missing a model`);
  const { verdict, ...rest } = t;
  return {
    ...(rest as Omit<BakeoffTarget, "app" | "challenger" | "verdict" | "verdictText" | "models">),
    models,
    app,
    challenger,
    verdict: verdict.call as Verdict,
    verdictText: verdict.text,
  };
}

export const BAKEOFF = data.targets.map(shape);

const SHORT: Record<string, string> = {
  players: "Player projection",
  preseason: "Team wins, preseason",
  in_season: "Team wins, in season",
  later_1: "Record next season",
  later_2: "Record 2 seasons out",
  later_3: "Record 3 seasons out",
  draft: "Draft slot value",
};
export const shortTitle = (t: BakeoffTarget) => SHORT[t.id] ?? t.title;
export const unitShort = (t: BakeoffTarget) =>
  t.id === "players" ? "GS" : t.id === "draft" ? "GS-seasons" : "wins";
export const BAKEOFF_METHOD = data.method;
export const BAKEOFF_SOURCE = data.sources.players;
export const BAKEOFF_AS_OF = data.generatedAt.slice(0, 10);
