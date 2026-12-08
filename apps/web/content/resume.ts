import { resumePdf } from "./site";

export interface ResumeItem {
  title: string;
  /** Employer or school, and place. */
  where?: string;
  dates?: string;
  points?: string[];
}

/** From the resume PDF in /public. Keep the two in step. */
export const resume = {
  title: "Resume",
  summary:
    "Healthcare analytics leader with 9+ years turning clinical and operational data into ROI that executives sign off on. At Innovaccer I built and scaled the outcomes analytics function: $160M+ in customer-approved value realized in 2025, across risk adjustment, care management, AI-assisted workflows and patient engagement.",
  download: { label: "Download PDF", href: resumePdf },
  sections: [
    {
      heading: "Experience",
      items: [
        {
          title: "Head of Outcomes Analytics",
          where: "Innovaccer · Remote",
          dates: "Feb 2025 – present",
          points: [
            "Lead a team of 5–7 outcomes analysts. Co-founded the Advisory Services practice and built its methods, playbooks and engagement model.",
            "$160M+ in customer-approved value realized in 2025, across risk adjustment and recapture, care management, outreach, call center operations and AI-enabled products.",
            "Design customer-specific value measurement, from pre/post views to quasi-experimental designs, that holds up with health system finance and operations leaders.",
            "Led the practice's first engagement: cutting non-emergent ED use at a multi-state health system, now the repeatable approach.",
            "Present results and ROI to C-suite leaders at national health systems, supporting renewals and turning around at-risk accounts.",
          ],
        },
        {
          title: "Regional Director, Value Engineering",
          where: "Innovaccer · Remote",
          dates: "Mar 2022 – Feb 2025",
          points: [
            "Built value frameworks and ROI models (Python, SQL) showing $40M+ in customer-approved value across the product suite.",
            "Built opportunity models as business cases for current and prospective customers in risk adjustment, care management and outreach.",
            "Automated standard analyses across Snowflake, Postgres and Redshift, saving about four weeks of analyst time per engagement.",
          ],
        },
        {
          title: "Population Health Data Analyst",
          where: "Atrium Health Wake Forest Baptist · Winston-Salem, NC",
          dates: "Feb 2017 – Mar 2022",
          points: [
            "Led analytics for 13 risk-based contracts: 190,000 patients and $2B+ in medical spend.",
            "$3M a year in contract savings from an 11% drop in ED use among 19,000+ high-risk patients.",
            "Medication adherence models, put to work through pharmacist outreach: a 6% gain and $7M in bonus payments.",
            "Cut unreimbursed care 17% ($1.2M a year) for 500 uninsured patients while improving their outcomes.",
          ],
        },
        {
          title: "Attorney",
          where: "Crumley Roberts, LLP · Greensboro, NC",
          dates: "Sep 2013 – Feb 2017",
          points: [
            "Led a team of 10 handling Social Security Disability cases for 1,100+ clients.",
          ],
        },
      ],
    },
    {
      heading: "Education",
      items: [
        {
          title: "Master of Information and Data Science",
          where: "UC Berkeley",
          dates: "2018",
          points: ["Winner, Facebook Data for Good contest: predicting water point failure."],
        },
        { title: "Juris Doctor", where: "Suffolk University Law School", dates: "2012" },
        { title: "MS, Finance", where: "Bentley University", dates: "2009" },
        { title: "BS, Economics-Finance", where: "Bentley College", dates: "2008" },
      ],
    },
    {
      heading: "Skills",
      items: [
        {
          title: "Analytics and modeling",
          points: [
            "Python, SQL, statistical and financial modeling, ROI and value measurement frameworks, opportunity sizing, Tableau and Power BI",
          ],
        },
        { title: "Data platforms", points: ["Snowflake, Redshift, Postgres, AWS"] },
        {
          title: "Healthcare",
          points: [
            "Risk adjustment, care management, population health, value-based care, SDoH, ED utilization, medication adherence",
          ],
        },
      ],
    },
  ] as { heading: string; items: ResumeItem[] }[],
};
