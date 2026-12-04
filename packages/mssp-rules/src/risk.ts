export const ENROLLMENT_TYPES = ["esrd", "dis", "agdu", "agnd"] as const;
export type EnrollmentType = (typeof ENROLLMENT_TYPES)[number];
export type ByType<T = number> = Record<EnrollmentType, T>;

/**
 * Which cap on risk score growth an agreement period is under. Spec v14 section 3.2.4:
 * - "pathways": agreements beginning on or after July 1, 2019 and before January 1, 2024. Each
 *   enrollment type's ratio of PY to BY3 prospective HCC risk score is capped at 1.03
 *   (3.2.4.1; 42 CFR 425.605(a)(1)(i), 425.610(a)(2)(i)).
 * - "demographic": agreements beginning January 1, 2024 or later. The cap is aggregate demographic
 *   growth plus 0.03, applied only if aggregate HCC growth reaches it (3.2.4.2;
 *   425.605(a)(1)(ii), 425.610(a)(2)(ii)).
 * Earlier agreements used another method that this engine doesn't model; none reports after 2021.
 */
export type RiskRule = "pathways" | "demographic";

export function riskRule(agreementStart: string): RiskRule | null {
  if (agreementStart >= "2024-01-01") return "demographic";
  if (agreementStart >= "2019-07-01") return "pathways";
  return null;
}

/** Scores are taken as already renormalized (plan definition 17). */
export interface RiskProfile {
  rule: RiskRule;
  hccBy3: ByType;
  hccPy: ByType;
  /** Needed for the demographic rule only. */
  demogBy3?: ByType;
  demogPy?: ByType;
  /**
   * Each type's share: historical benchmark expenditure times PY person-years (spec 3.2.4.2, the
   * box under Step 7). Need not sum to one.
   */
  weights: ByType;
}

export interface RiskResult {
  /** PY to BY3 prospective HCC risk ratio for each type, after the cap. */
  ratios: ByType;
  /** Weighted growth after the cap. */
  aggregate: number;
  /** The most each type's ratio may be when the cap applies. */
  limit: ByType;
  /** Types held down to the cap. */
  atCap: ByType<boolean>;
  /** Whether the ACO is subject to the cap (Step 6). Always true under the 3 percent cap. */
  subject: boolean;
  /** Whether the cap cut any type. */
  capped: boolean;
}

const byType = <T>(f: (k: EnrollmentType) => T) =>
  Object.fromEntries(ENROLLMENT_TYPES.map((k) => [k, f(k)])) as ByType<T>;

function weighted(ratios: ByType, weights: ByType): number {
  const total = ENROLLMENT_TYPES.reduce((t, k) => t + weights[k], 0);
  return ENROLLMENT_TYPES.reduce((t, k) => t + ratios[k] * weights[k], 0) / total;
}

const growth = (py: ByType, by3: ByType) => byType((k) => py[k] / by3[k]);

/** The ceiling on each type's ratio under the profile's rule. */
function limits(p: RiskProfile): ByType {
  if (p.rule === "pathways") return byType(() => 1.03);
  if (!p.demogBy3 || !p.demogPy) {
    throw new Error("The 2024 risk cap needs demographic risk scores for BY3 and the PY");
  }
  const cap = weighted(growth(p.demogPy, p.demogBy3), p.weights) + 0.03;
  return byType(() => cap);
}

export function applyRiskCap(p: RiskProfile): RiskResult {
  const limit = limits(p);
  const raw = growth(p.hccPy, p.hccBy3);
  // Pathways caps every type on its own. The 2024 rule caps only if the aggregate reaches the cap
  // (Step 6, "greater than or equal to"); then each type above it is set to it (Step 7). So a
  // small rise that triggers the cap can lower the benchmark.
  const applies = p.rule === "pathways" || weighted(raw, p.weights) >= limit.agnd - 1e-12;
  const atCap = byType((k) => applies && raw[k] > limit[k]);
  const ratios = byType((k) => (atCap[k] ? limit[k] : raw[k]));
  return {
    ratios,
    aggregate: weighted(ratios, p.weights),
    limit,
    atCap,
    subject: applies,
    capped: ENROLLMENT_TYPES.some((k) => atCap[k]),
  };
}

/**
 * The rise in every type's documented risk score, as a fraction, past which the capped benchmark
 * can't grow: the point where every weighted type reaches its cap. Zero when all already have.
 */
export function riskHeadroom(p: RiskProfile): number {
  const limit = limits(p);
  const raw = growth(p.hccPy, p.hccBy3);
  return Math.max(
    0,
    ...ENROLLMENT_TYPES.filter((k) => p.weights[k] > 0).map((k) => limit[k] / raw[k] - 1),
  );
}
