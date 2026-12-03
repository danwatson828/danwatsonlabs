"""What the tools can be asked about. Definitions: CMS data dictionaries, docs/data/aco-sources.md."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Field:
    label: str
    unit: str
    definition: str


_DOLLARS, _SHARE = "dollars", "fraction"
_PER, _RATE = "dollars_per_person_year", "per_1000_person_years"

FIELDS: dict[str, Field] = {
    "savings_rate": Field("Savings rate", _SHARE, "Benchmark minus spend, as a share of benchmark."),
    "benchmark_minus_expenditure": Field("Gross savings", _DOLLARS, "Benchmark minus spend, for every ACO, before the minimum savings rate and sharing."),
    "generated_savings_loss": Field("Savings counted toward sharing", _DOLLARS, "Gross savings or losses that passed the minimum savings or loss rate."),
    "earned_savings_loss": Field("Earned or owed", _DOLLARS, "Shared savings paid to the ACO, or negative if it owed losses."),
    "benchmark_total": Field("Benchmark, total", _DOLLARS, "Updated benchmark times person-years."),
    "expenditure_total": Field("Spend, total", _DOLLARS, "Assigned beneficiaries' Part A and B spend."),
    "benchmark_updated": Field("Benchmark per person-year", _PER, "Updated historical benchmark."),
    "expenditure_per_capita": Field("Spend per person-year", _PER, "Part A and B spend per person-year."),
    "quality_score": Field("Quality score", "score_0_100", "CMS's overall quality score. Scored differently through 2020, in 2021-23 and from 2024."),
    "met_quality_standard": Field("Met the quality standard", "yes_no", "Whether the ACO met CMS's quality performance standard."),
    "final_sharing_rate": Field("Final sharing rate", _SHARE, "Share of savings the ACO keeps, after quality."),
    "minimum_savings_rate": Field("Minimum savings rate", _SHARE, "Savings must reach this share of benchmark before any are shared."),
    "assigned_beneficiaries": Field("Assigned beneficiaries", "people", "Beneficiaries assigned to the ACO."),
    "person_years": Field("Person-years", "person_years", "Assigned beneficiaries' months in the year, divided by twelve."),
    "admissions": Field("Admissions", _RATE, "Inpatient admissions per 1,000 person-years."),
    "snf_discharges": Field("SNF stays", _RATE, "Skilled nursing facility discharges per 1,000 person-years."),
    "ed_visits": Field("ED visits", _RATE, "Emergency department visits per 1,000 person-years, including those that led to admission."),
    "primary_care_visits": Field("Primary care visits", _RATE, "Evaluation and management visits with a primary care physician per 1,000 person-years."),
    "snf_length_of_stay": Field("SNF length of stay", "days", "Average days per skilled nursing stay."),
    "snf_payment_per_stay": Field("SNF payment per stay", _DOLLARS, "Average Medicare payment per skilled nursing stay."),
    "spend_inpatient": Field("Inpatient spend", _PER, "Annualized inpatient spend per person-year."),
    "spend_snf": Field("SNF spend", _PER, "Annualized skilled nursing spend per person-year."),
    "spend_outpatient": Field("Outpatient spend", _PER, "Annualized hospital outpatient spend per person-year."),
    "spend_part_b": Field("Part B spend", _PER, "Annualized Part B physician and supplier spend per person-year."),
    "percent_dual": Field("Share dually eligible", _SHARE, "Share of beneficiaries also eligible for Medicaid."),
}  # fmt: skip

SPEND = {
    "savings_rate",
    "benchmark_minus_expenditure",
    "generated_savings_loss",
    "earned_savings_loss",
    "expenditure_total",
    "expenditure_per_capita",
    "spend_inpatient",
    "spend_snf",
    "spend_outpatient",
    "spend_part_b",
}
USE = {"admissions", "snf_discharges", "ed_visits", "primary_care_visits", "snf_length_of_stay"}
