import type { PaymentResult } from "@dwl/mssp-rules";

/** The rule that decided an ACO's payment, in a sentence. */
export const RULE_TEXT: Record<PaymentResult["rule"], string> = {
  sharing_rate: "It cleared the bar, so it was paid its share from the first dollar saved.",
  payment_limit: "Its share hit the program's cap on payments.",
  loss_rate: "It spent more than its target and pays back its share of the overspend.",
  loss_limit: "It overspent, and the cap on losses limited what it pays back.",
  below_minimum_savings_rate:
    "It came in under target, but not by enough to share savings. The program pays nothing below a minimum, so luck isn't rewarded.",
  within_minimum_loss_rate: "It overspent, but by little enough that it owes nothing.",
  quality_not_met: "It missed both quality bars, so it shares no savings at all.",
  guardrail_no_savings: "A CMS guardrail applied, so its savings aren't shared.",
  one_sided_no_losses: "It overspent, but its contract doesn't make it pay back losses.",
  no_gap: "It spent exactly its target.",
};
