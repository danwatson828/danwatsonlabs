"""What each PY Financial and Quality Results file holds, period by period.

`columns(period)` maps our field name to (CMS column, unit kind). Declared units were
checked against the dollar columns of every file (tests marked `live`).
"""

import json
from pathlib import Path

PERIODS = [
    *("2013", "2014", "2015", "2016", "2017", "2018", "2019"),
    *("2019A", "2020", "2021", "2022", "2023", "2024", "2025"),
]
# Full header of each pinned file, so renamed or new columns are noticed.
HEADERS: dict[str, list[str]] = json.loads(Path(__file__).with_name("headers.json").read_text())

REQUIRED = (
    "raw_aco_id",
    "aco_name",
    "assigned_beneficiaries",
    "person_years",
    "benchmark_total",
    "expenditure_total",
    "benchmark_minus_expenditure",
)

# Sanity bounds. Savings rate is checked exactly against dollars in the live tests.
RANGES = [
    ("savings_rate", -0.5, 0.5),
    ("minimum_savings_rate", 0, 0.3),
    ("quality_score", 0, 100),
    ("final_sharing_rate", 0, 0.75),
    ("final_loss_rate", 0.3, 0.75),
    ("percent_dual", 0, 1),
]

_PERCENT = {"2014", "2015", "2019A", "2021", "2022", "2023", "2024"}
_SHARE_PERCENT = _PERCENT - {"2014"}
_SCORE_FRACTION = {"2013", "2014", "2016", "2017", "2018", "2025"}
_BENE = ("ESRD", "DIS", "AGDU", "AGND")

# field: (first period, last period, column, kind). Column names match case-insensitively.
_FIELDS: list[tuple[str, str, str, str, str]] = [
    ("aco_name", "2013", "2025", "ACO_Name", "text"),
    ("raw_aco_id", "2013", "2017", "ACO_Num", "text"),
    ("raw_aco_id", "2018", "2025", "ACO_ID", "text"),
    ("beneficiary_states", "2014", "2021", "ACO_State", "text"),
    ("agreement_type", "2016", "2025", "Agree_Type", "text"),
    ("agreement_period", "2016", "2025", "Agreement_Period_Num", "number"),
    ("initial_start_date", "2013", "2015", "Start_Date", "date"),
    ("initial_start_date", "2016", "2021", "Initial_Start_Date", "date"),
    ("current_start_date", "2016", "2025", "Current_Start_Date", "date"),
    ("six_month_participation", "2019", "2019A", "Participation_Six_Months", "flag"),
    ("track_1", "2014", "2015", "Track1", "flag"),
    ("track_2", "2013", "2015", "Track2", "flag"),
    ("track_1", "2016", "2021", "Current_Track_1", "flag"),
    ("track_2", "2016", "2021", "Current_Track_2", "flag"),
    ("track_3", "2016", "2021", "Current_Track_3", "flag"),
    ("track_1_plus", "2018", "2021", "Current_Track_1_Plus", "flag"),
    *[(f"basic_{x.lower()}", "2019A", "2021", f"Current_BASIC_{x}", "flag") for x in "ABCDE"],
    ("enhanced", "2019A", "2021", "Current_ENHANCED", "flag"),
    ("current_track", "2022", "2025", "Current_Track", "text"),
    ("risk_model", "2019", "2025", "Risk_Model", "text"),
    ("assignment", "2021", "2025", "Assign_Type", "text"),
    ("revenue_category", "2018", "2025", "Rev_Exp_Cat", "text"),
    ("assigned_beneficiaries", "2013", "2025", "N_AB", "number"),
    ("person_years", "2013", "2014", "N_AB_Year", "number"),
    ("person_years", "2015", "2025", "N_AB_Year_PY", "number"),
    ("savings_rate", "2014", "2025", "Sav_rate", "rate"),
    ("minimum_savings_rate", "2013", "2025", "MinSavPerc", "rate"),
    ("benchmark_minus_expenditure", "2013", "2025", "BnchmkMinExp", "number"),
    ("generated_savings_loss", "2014", "2025", "GenSaveLoss", "number"),
    ("earned_savings_loss", "2014", "2025", "EarnSaveLoss", "number"),
    ("earned_savings_2013", "2013", "2013", "EarnShrSavings", "number"),
    ("owed_losses_2013", "2013", "2013", "OweLosses", "number"),
    ("disaster_adjustment", "2017", "2025", "DisAdj", "number"),
    ("mid_year_termination", "2022", "2025", "Impact_Mid_Year_Termination", "flag"),
    ("quality_score", "2013", "2025", "QualScore", "score"),
    ("met_quality_standard", "2016", "2025", "Met_QPS", "flag"),
    ("met_alternative_standard", "2023", "2025", "Met_AltQPS", "flag"),
    ("final_sharing_rate", "2013", "2025", "FinalShareRate", "share_rate"),
    ("final_loss_rate", "2023", "2025", "FinalLossRate", "rate"),
    ("reduced_sharing", "2024", "2025", "ReducedSS", "flag"),
    ("benchmark_updated", "2014", "2025", "UpdatedBnchmk", "number"),
    ("benchmark_historical", "2014", "2025", "HistBnchmk", "number"),
    ("benchmark_total", "2013", "2025", "ABtotBnchmk", "number"),
    ("expenditure_total", "2013", "2025", "ABtotExp", "number"),
    ("expenditure_per_capita", "2014", "2025", "Per_Capita_Exp_TOTAL_PY", "number"),
    # Same CMS column, two meanings: a flag through 2021, then per-capita dollars.
    ("regional_adjustment_positive", "2017", "2021", "PosRegAdj", "flag"),
    ("regional_adjustment", "2022", "2023", "PosRegAdj", "number"),
    ("regional_adjustment", "2024", "2025", "RegAdj", "number"),
    ("prior_savings_adjustment", "2024", "2025", "PriorSavAdj", "number"),
    ("adjustment_category", "2024", "2025", "FinalAdjCat", "text"),
    ("guardrail", "2024", "2024", "Guardrail", "flag"),
    ("guardrail", "2025", "2025", "SL_Guardrail", "flag"),
    ("percent_dual", "2021", "2025", "Perc_Dual", "rate"),
    ("percent_lti", "2022", "2025", "Perc_LTI", "rate"),
    ("beneficiaries_under_65", "2022", "2025", "N_Ben_Age_0_64", "number"),
    ("beneficiaries_65_74", "2022", "2025", "N_Ben_Age_65_74", "number"),
    ("beneficiaries_75_84", "2022", "2025", "N_Ben_Age_75_84", "number"),
    ("beneficiaries_female", "2022", "2025", "N_Ben_Female", "number"),
    ("beneficiaries_85_plus", "2022", "2025", "N_Ben_Age_85plus", "number"),
    ("person_years_esrd", "2022", "2025", "N_AB_Year_ESRD_PY", "number"),
    ("person_years_dis", "2022", "2025", "N_AB_Year_DIS_PY", "number"),
    ("person_years_agdu", "2022", "2025", "N_AB_Year_AGED_Dual_PY", "number"),
    ("person_years_agnd", "2022", "2025", "N_AB_Year_AGED_NonDual_PY", "number"),
    ("admissions", "2013", "2025", "ADM", "number"),
    ("snf_discharges", "2013", "2025", "P_SNF_ADM", "number"),
    ("ed_visits", "2013", "2025", "P_EDV_Vis", "number"),
    ("ed_visits_admitted", "2013", "2025", "P_EDV_Vis_HOSP", "number"),
    ("primary_care_visits", "2013", "2025", "P_EM_PCP_Vis", "number"),
    ("snf_length_of_stay", "2018", "2018", "SNF_LOS", "number"),
    ("snf_length_of_stay", "2021", "2025", "SNF_LOS", "number"),
    ("snf_payment_per_stay", "2018", "2018", "SNF_PayperStay", "number"),
    ("snf_payment_per_stay", "2021", "2025", "SNF_PayperStay", "number"),
    ("spend_inpatient", "2013", "2025", "CapAnn_INP_All", "number"),
    ("spend_snf", "2013", "2025", "CapAnn_SNF", "number"),
    ("spend_outpatient", "2014", "2025", "CapAnn_OPD", "number"),
    ("spend_part_b", "2013", "2025", "CapAnn_PB", "number"),
    # Care use, spending by setting, the clinician network and the people served (PY2024 data
    # dictionary, pages 18-25). P_EM_* are primary care services by who gave them. CapAnn_AmbPay
    # is ambulance spending inside CapAnn_PB, not a setting of its own.
    *[
        (field, "2013", "2025", column, "number")
        for field, column in (
            ("admissions_short_term", "ADM_S_Trm"),
            ("admissions_long_term", "ADM_L_Trm"),
            ("admissions_rehab", "ADM_Rehab"),
            ("admissions_psych", "ADM_Psych"),
            ("ct_events", "P_CT_VIS"),
            ("mri_events", "P_MRI_VIS"),
            ("primary_care_services", "P_EM_Total"),
            ("primary_care_specialist", "P_EM_SP_Vis"),
            ("primary_care_np_pa", "P_Nurse_Vis"),
            ("primary_care_fqhc_rhc", "P_FQHC_RHC_Vis"),
            ("spend_inpatient_short_term", "CapAnn_INP_S_trm"),
            ("spend_inpatient_long_term", "CapAnn_INP_L_trm"),
            ("spend_inpatient_rehab", "CapAnn_INP_Rehab"),
            ("spend_inpatient_psych", "CapAnn_INP_Psych"),
            ("spend_hospice", "CapAnn_HSP"),
            ("spend_home_health", "CapAnn_HHA"),
            ("spend_dme", "CapAnn_DME"),
            ("spend_ambulance", "CapAnn_AmbPay"),
            ("clinicians_pcp", "N_PCP"),
            ("clinicians_specialist", "N_Spec"),
            ("clinicians_np", "N_NP"),
            ("clinicians_pa", "N_PA"),
            ("clinicians_cns", "N_CNS"),
            ("critical_access_hospitals", "N_CAH"),
            ("fqhcs", "N_FQHC"),
            ("rural_health_clinics", "N_RHC"),
            ("eta_hospitals", "N_ETA"),
            ("other_facilities", "N_Fac_Other"),
            ("beneficiaries_male", "N_Ben_Male"),
            ("beneficiaries_white", "N_Ben_Race_White"),
            ("beneficiaries_black", "N_Ben_Race_Black"),
            ("beneficiaries_asian", "N_Ben_Race_Asian"),
            ("beneficiaries_hispanic", "N_Ben_Race_Hisp"),
            ("beneficiaries_native", "N_Ben_Race_Native"),
            ("beneficiaries_other_race", "N_Ben_Race_Other"),
        )
    ],
    ("hospitals", "2018", "2025", "N_Hosp", "number"),
    ("beneficiaries_unknown_race", "2022", "2025", "N_Ben_Race_Unknown", "number"),
    ("pc_flex", "2025", "2025", "PC_FLEX_ACO", "flag"),
    ("earned_savings_loss_flex", "2025", "2025", "EarnSaveLoss_FLEX", "number"),
    *[
        (f"hcc_{t.lower()}_{y.lower()}", "2013", "2025", f"CMS_HCC_RiskScore_{t}_{y}", "number")
        for t in _BENE
        for y in ("BY3", "PY")
    ],
    *[
        (f"demog_{t.lower()}_{y.lower()}", "2024", "2025", f"Demog_RiskScore_{t}_{y}", "number")
        for t in _BENE
        for y in ("BY3", "PY")
    ],
    *[(f"risk_weight_{t.lower()}", "2024", "2025", f"RR_weight_{t}_PY", "number") for t in _BENE],
    # Spending per person-year by enrollment type: the program's cost per unit of risk, and the
    # stand-in for CMS's risk weights before 2024 (docs/methods/aco-savings-sources.md).
    *[
        (
            f"spend_pc_{t.lower()}_{y.lower()}",
            "2014",
            "2025",
            f"Per_Capita_Exp_ALL_{t}_{y}",
            "number",
        )
        for t in _BENE
        for y in ("BY3", "PY")
    ],
]


def _kind(kind: str, period: str) -> str:
    if kind == "rate":
        return "percent" if period in _PERCENT else "fraction"
    if kind == "share_rate":
        return "percent" if period in _SHARE_PERCENT else "fraction"
    if kind == "score":
        return "score_fraction" if period in _SCORE_FRACTION else "score_100"
    return kind


def columns(period: str) -> dict[str, tuple[str, str]]:
    actual = {c.lower(): c for c in HEADERS[period]}
    found: dict[str, tuple[str, str]] = {}
    for field, first, last, column, kind in _FIELDS:
        if first <= period <= last:  # "2019" < "2019A" < "2020"
            found[field] = (actual.get(column.lower(), column), _kind(kind, period))
    return found


def aco_id_pattern(period: str) -> str:
    """Five-digit ACO_Num through PY2017, four-digit ACO_ID from PY2018."""
    return r"A\d{5}" if period <= "2017" else r"A\d{4}"
