import { contact, resumePdf } from "./site";

/** A role or a school in the side card: the title in ink, where in the accent color, then dates. */
export type CardItem = { title: string; where: string; dates?: string };

export const about = {
  title: "About",
  headline: "Analytics, strategy, and measurable impact.",
  /** The first paragraph is also the page's description in search results. */
  intro: [
    "Hi, I'm Dan. I lead Outcomes Analytics at Innovaccer, helping healthcare organizations translate technology investments, operational improvements, and AI initiatives into measurable business results.",
    "I lead a team of analysts and helped build our Advisory Services practice. In 2025, our work delivered more than $160 million in customer-approved value.",
  ],
  /** Set once a photo is in /public. The page shows no photo until then. */
  photo: undefined as { src: string; alt: string } | undefined,
  highlights: {
    heading: "Highlights",
    stats: [
      { value: "$160M+", label: "in customer-approved value delivered in 2025." },
      {
        value: "4 weeks",
        label: "of analyst effort saved per engagement through automation of value studies.",
      },
      {
        value: "11%",
        label: "reduction in ER utilization among high-risk patients at Atrium Health.",
      },
      {
        value: "$7M",
        label: "in bonus payments associated with improved medication adherence.",
      },
    ],
  },
  /** From the résumé PDF; the PDF stays the full record. */
  experience: {
    heading: "Experience",
    items: [
      { title: "Head of Outcomes Analytics", where: "Innovaccer", dates: "2025–Present" },
      { title: "Regional Director, Value Engineering", where: "Innovaccer", dates: "2022–2025" },
      {
        title: "Population Health Data Analyst",
        where: "Atrium Health Wake Forest Baptist",
        dates: "2017–2022",
      },
      { title: "Attorney", where: "Crumley Roberts", dates: "2013–2017" },
    ] satisfies CardItem[],
  },
  education: {
    heading: "Education",
    items: [
      {
        title: "Master of Information and Data Science",
        where: "University of California, Berkeley",
      },
      { title: "JD", where: "Suffolk University" },
      { title: "MS Finance, BS Economics-Finance", where: "Bentley University" },
    ] satisfies CardItem[],
  },
  resume: {
    label: "View Full Résumé (PDF)",
    href: resumePdf,
    arrow: "↗",
    hint: "opens in a new tab",
  },
  links: [
    { label: "LinkedIn", href: contact.linkedin, arrow: "↗" },
    { label: "GitHub", href: contact.github, arrow: "↗" },
  ],
};
