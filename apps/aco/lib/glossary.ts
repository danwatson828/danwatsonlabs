/**
 * Plain definitions for the words a reader trips on. Each is checked against CMS's own wording in
 * the program rules and the results-file data dictionary, and says only what the files support.
 */
export const GLOSSARY = {
  aco: "An accountable care organization: doctors, hospitals and other providers who agree to share responsibility for the cost and quality of care for a group of people with Original Medicare.",
  benchmark:
    "The spending target Medicare sets for each ACO every year. It starts from what its patients cost in earlier years and is adjusted for trends in its region and nationally.",
  savingsRate:
    "How far under its spending target an ACO came, as a share of that target. A negative rate means it spent more than the target.",
  earned:
    "What Medicare paid the ACO as its share of the savings, after the program's rules. If an ACO in a two-sided track overspends, this is what it pays back instead.",
  medicareKept:
    "Savings an ACO generated that it didn't get paid, plus anything owed back. This is what Medicare itself saved, by CMS's accounting.",
  msr: "The minimum savings rate: how far under target an ACO must come before it shares in any savings, so small wins from chance aren't paid. It depends on the contract and the ACO's size, and CMS publishes each one.",
  sharingRate:
    "The share of savings an ACO keeps once it clears the minimum. It depends on its track and, in some years, its quality score.",
  sequestration:
    "A 2% across-the-board cut to Medicare payments, which CMS also takes off shared savings.",
  track:
    "The contract an ACO signs. BASIC levels A and B carry no risk of paying back losses. Levels C to E and ENHANCED do, in exchange for a bigger share of savings.",
  twoSided:
    "A contract where the ACO shares savings and also pays back part of any overspending. A one-sided contract only shares savings.",
  lowRevenue:
    "CMS's label for ACOs whose own providers bill less than 35% of their patients' Medicare spending. These are usually groups of doctors' practices, not hospital systems.",
  qualityStandard:
    "The quality score an ACO has to reach to share savings at all. Since 2024 it is set at the 40th percentile of scores in Medicare's wider quality program, MIPS.",
  qualityScore:
    "CMS's 0–100 score from an ACO's quality measures and patient surveys. The way it's built changed in 2021 and 2024, so scores aren't comparable across those years.",
  beneficiaries:
    "People with Original Medicare whose care CMS assigned to the ACO, usually because most of their primary care was with its clinicians.",
  personYear:
    "One person enrolled for a full year. Two people enrolled for six months each make one person-year. Rates use it so part-year enrollment counts fairly.",
  admissions: "Hospital stays, per 1,000 person-years, as CMS published them.",
  snf: "Skilled nursing facility: short-term nursing and rehab care, usually after a hospital stay.",
  ed: "Emergency department visits that didn't end in a hospital stay, per 1,000 person-years.",
  peers:
    "The ACOs used for comparison. By default, ones with a similar contract (same track family, revenue type and size). You can switch to the 30 ACOs whose patients are most alike.",
  percentile:
    "Where an ACO ranks among its peers, from 0 to 100. The 75th percentile means it did better than three in four of them. 100 is best wherever one direction is clearly better.",
  riskScore:
    "Medicare's measure of how costly an ACO's patients are expected to be, built from their diagnoses. Coding more diagnoses raises it, which is why it's capped.",
  dual: "People who qualify for both Medicare and Medicaid, usually because of low income. They tend to need more care.",
  upside:
    "What an ACO would have kept, after the payment rules, if it had matched its peers' top quarter on hospital, nursing-facility and ER use. An estimate, not a forecast.",
} as const;

export type GlossaryKey = keyof typeof GLOSSARY;
