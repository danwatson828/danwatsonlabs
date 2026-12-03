export const ENROLLMENT_TYPES = ["esrd", "dis", "agdu", "agnd"] as const;
export type ByType = Record<(typeof ENROLLMENT_TYPES)[number], number>;

/** Scores are taken as already renormalized (plan definition 17). */
export interface RiskProfile {
  hccBy3: ByType;
  hccPy: ByType;
  demogBy3: ByType;
  demogPy: ByType;
  weights: ByType;
}

export interface RiskResult {
  ratios: ByType;
  /** Weighted growth after the cap. */
  aggregate: number;
  /** Weighted demographic growth plus 3 points. */
  cap: number;
  capped: boolean;
}

function weighted(ratios: ByType, weights: ByType): number {
  const total = ENROLLMENT_TYPES.reduce((t, k) => t + weights[k], 0);
  return ENROLLMENT_TYPES.reduce((t, k) => t + ratios[k] * weights[k], 0) / total;
}

function growth(py: ByType, by3: ByType): ByType {
  return Object.fromEntries(ENROLLMENT_TYPES.map((k) => [k, py[k] / by3[k]])) as ByType;
}

/**
 * Agreements starting 2024 or later: spec v14 section 3.2.4, steps 1–7; 42 CFR 425.605(a)(1) and
 * 425.610(a)(2). The cap applies only if aggregate growth reaches it; then each type above it is
 * lowered to it. So a small increase that triggers the cap can reduce the benchmark.
 */
export function applyRiskCap(p: RiskProfile): RiskResult {
  const cap = weighted(growth(p.demogPy, p.demogBy3), p.weights) + 0.03;
  const ratios = growth(p.hccPy, p.hccBy3);
  const capped = weighted(ratios, p.weights) >= cap - 1e-9;
  const final = capped
    ? (Object.fromEntries(ENROLLMENT_TYPES.map((k) => [k, Math.min(ratios[k], cap)])) as ByType)
    : ratios;
  return { ratios: final, aggregate: weighted(final, p.weights), cap, capped };
}
