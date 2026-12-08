import { contact } from "./site";

export const about = {
  title: "About",
  headline: "I find what's working, fix what isn't, and put a number on both.",
  lede: "I'm Dan Watson. I lead outcomes analytics at Innovaccer, working alongside the operating and strategy leaders at national health systems.",
  /** Set once a photo is in /public. The page shows no photo until then. */
  photo: undefined as { src: string; alt: string } | undefined,
  /** Also shown on Home, under the hero. */
  stats: [
    { value: "$160M+", label: "in annual value realized in 2025, approved by customers" },
    { value: "$2B+", label: "in medical spend across 13 risk-based contracts" },
    { value: "9 years", label: "in analytics, after starting out as an attorney" },
  ],
  education: {
    heading: "Education",
    items: [
      "Master of Information and Data Science, UC Berkeley",
      "JD, Suffolk University Law School",
      "MS in Finance and BS in Economics-Finance, Bentley",
    ],
  },
  email: { label: "Email me", href: contact.email },
  linkedin: { label: "LinkedIn", href: contact.linkedin, arrow: "↗" },
  resume: { label: "Resume", href: "/resume", arrow: "→" },
};
