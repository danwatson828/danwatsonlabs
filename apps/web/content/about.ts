import { contact, resumePdf } from "./site";

/** A role or a degree in the side card: the title in ink, where in the accent color, then dates. */
export type CardItem = { title: string; where: string; dates: string };

export const about = {
  title: "About",
  headline: "I find what's working, fix what isn't, and put a number on both.",
  lede: "I'm Dan Watson. I lead outcomes analytics at Innovaccer, where I work side by side with operations, finance and strategy leaders at health systems across the country.",
  /** Set once a photo is in /public. The page shows no photo until then. */
  photo: undefined as { src: string; alt: string } | undefined,
  stats: [
    { value: "$160M+", label: "in customer-approved value realized in 2025" },
    { value: "10 years", label: "in analytics, after starting out as an attorney" },
  ],
  /** From the resume PDF; the PDF stays the full record. */
  experience: {
    heading: "Experience",
    items: [
      { title: "Head of Outcomes Analytics", where: "Innovaccer", dates: "2025–now" },
      { title: "Regional Director, Value Engineering", where: "Innovaccer", dates: "2022–2025" },
      {
        title: "Population Health Data Analyst",
        where: "Atrium Health Wake Forest Baptist",
        dates: "2017–2022",
      },
      { title: "Attorney", where: "Crumley Roberts, LLP", dates: "2013–2017" },
    ] satisfies CardItem[],
  },
  education: {
    heading: "Education",
    items: [
      { title: "Master of Information and Data Science", where: "UC Berkeley", dates: "2018" },
      { title: "Juris Doctor (JD)", where: "Suffolk University Law School", dates: "2012" },
      { title: "MS, Finance", where: "Bentley University", dates: "2009" },
      { title: "BS, Economics-Finance", where: "Bentley College", dates: "2008" },
    ] satisfies CardItem[],
  },
  email: { label: "Email me", href: contact.email },
  linkedin: { label: "LinkedIn", href: contact.linkedin, arrow: "↗" },
  resume: {
    label: "Full resume (PDF)",
    href: resumePdf,
    arrow: "↗",
    hint: "opens in a new tab",
  },
};
