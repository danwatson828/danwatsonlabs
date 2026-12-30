import { contact } from "./site";

export const home = {
  hello: "Hi, I'm Dan.",
  headline: {
    lead: "I help businesses make sense of their data, and ",
    emphasis: "turn it into better outcomes.",
  },
  intro:
    "I'm an analytics leader who works side by side with the people running the business, in operations, finance and strategy. I care about outcomes, and about the day-to-day operations that produce them. Today I lead outcomes analytics at Innovaccer, working with health systems across the country. On the side, I build things.",
  primaryCta: { label: "See my work", href: "#work" },
  secondaryCta: { label: "About me", href: "/about" },
  work: {
    heading: "Things I've built",
    intro: "Working apps on real public data, each with a write-up of how I built it.",
  },
  /** Slugs shown on Home, in order. Keep it to 3 or 4; every project is on /projects. */
  featured: ["aco", "trades", "gameto11", "fourth-down"],
  /** Shown under the cards only when /projects has more than Home. */
  allProjects: { label: "See all projects", href: "/projects", arrow: "→" },
  contact: {
    heading: "Let's talk.",
    body: "Email is the fastest way to reach me.",
    email: { label: "Email me", href: contact.email },
    linkedin: { label: "LinkedIn", href: contact.linkedin, arrow: "↗" },
  },
};
