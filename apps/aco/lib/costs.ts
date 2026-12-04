/**
 * What it costs to run the work behind the levers, and whether the gain pays for it. None of this
 * is in CMS's files: every input is the reader's, and the defaults are labelled where they come from.
 */
export interface CostPlan {
  /** Full-time staff, such as care managers. */
  staff: number;
  /** Dollars a year per person on staff, with benefits. */
  staffCost: number;
  /** Software or AI tools priced per person covered, dollars a month. */
  perPersonMonth: number;
  people: number;
  /** Flat licences and services, dollars a year. */
  annualFees: number;
  /** One-time build or rollout, dollars. */
  setup: number;
  /** Years to spread setup over. Under one charges it all in the first year. */
  years: number;
}

const pos = (n: number) => (Number.isFinite(n) ? Math.max(0, n) : 0);

/** Running costs for a year, without setup. */
const running = (p: CostPlan) =>
  pos(p.staff) * pos(p.staffCost) + pos(p.perPersonMonth) * 12 * pos(p.people) + pos(p.annualFees);

export const annualCost = (p: CostPlan) => running(p) + pos(p.setup) / Math.max(1, p.years);

export interface Payoff {
  cost: number;
  /** Gain to the ACO after the cost. */
  net: number;
  /** Net over cost. Null when nothing is spent. */
  roi: number | null;
  /** Months for the monthly gain, after running costs, to cover setup. Null if it never does. */
  paybackMonths: number | null;
  /** Share of the gain the yearly cost uses up. Null with no gain. */
  costShare: number | null;
}

export function payoff(gain: number, plan: CostPlan): Payoff {
  const cost = annualCost(plan);
  const spare = (gain - running(plan)) / 12;
  return {
    cost,
    net: gain - cost,
    roi: cost > 0 ? (gain - cost) / cost : null,
    paybackMonths: spare <= 0 ? null : pos(plan.setup) / spare,
    costShare: gain > 0 ? cost / gain : null,
  };
}

/** BLS Occupational Outlook Handbook, Registered Nurses, median pay, May 2024. */
export const RN_PAY = 93_600;
/** Benefits on top of pay. An assumption. */
export const BENEFITS = 0.3;
/** Care managers per 1,000 people, staff-led. An assumption. */
export const STAFF_PER_1000 = 1;

/**
 * Two ways to run the same work, sized to the ACO. Staff-led uses care managers alone. Assisted
 * halves the staff and adds software or AI tools priced per person; that price and its setup are
 * placeholders, not quotes.
 */
export function defaultPlans(people: number): { staffLed: CostPlan; assisted: CostPlan } {
  const staffCost = Math.round(RN_PAY * (1 + BENEFITS));
  const staff = Math.round((people / 1000) * STAFF_PER_1000 * 10) / 10;
  const staffLed: CostPlan = {
    staff,
    staffCost,
    perPersonMonth: 0,
    people,
    annualFees: 0,
    setup: 0,
    years: 3,
  };
  return {
    staffLed,
    assisted: { ...staffLed, staff: staff / 2, perPersonMonth: 1.5, setup: 150_000 },
  };
}
