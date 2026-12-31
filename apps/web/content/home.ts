import { resumePdf } from "./site";

export const home = {
  hello: "Dan Watson",
  headline: {
    lead: "I turn data, technology, and AI into ",
    emphasis: "measurable business outcomes.",
  },
  intro: [
    "I'm an analytics and strategy leader at Innovaccer, where I help healthcare organizations understand performance, identify opportunities, and measure the impact of technology and operational change.",
    "I lead Outcomes Analytics, building teams and analytical capabilities that connect business strategy to measurable results. In 2025, our work delivered more than $160 million in customer-approved value.",
    "Outside of work, I build applications exploring healthcare, sports analytics, predictive modeling, and AI.",
  ],
  /** Names the hero screenshots for screen readers. */
  showcaseLabel: "Apps I've built",
  primaryCta: { label: "About Me", href: "/about" },
  secondaryCta: { label: "Résumé", href: resumePdf, arrow: "↗", hint: "PDF, opens in a new tab" },
  work: {
    heading: "Things I've Built",
    intro:
      "Working applications built on real data, with the models, analysis, and code behind them.",
  },
  /** Slugs shown on Home, in order. The first is the large screenshot in the hero. Keep it to 3 or 4; every project is on /projects. */
  featured: ["aco", "trades", "gameto11", "fourth-down"],
  /** Shown under the cards only when /projects has more than Home. */
  allProjects: { label: "See all projects", href: "/projects", arrow: "→" },
};
