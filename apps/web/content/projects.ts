/**
 * Every project on the site. To add one: add an entry here and a case study at
 * content/projects/<slug>.mdx.
 */
export type Project = {
  slug: string;
  title: string;
  blurb: string;
  githubUrl: string;
  /** Set once the app is deployed. */
  liveUrl?: string;
  status: keyof typeof statusLabels;
  tags: string[];
  screenshotCaption: string[];
  /** File in /public. Replaces the placeholder. */
  screenshot?: { src: string; alt: string };
};

export const statusLabels = { "in-progress": "In progress", live: "Live" } as const;

export const projectsPage = {
  title: "Example projects",
  eyebrow: "How I built it",
  caseStudyLabel: "How I built it",
  githubLabel: "Code on GitHub",
  liveLabel: "Open the app",
  backLink: { label: "See all example projects", href: "/projects", arrow: "→" },
};

export const projects: Project[] = [
  {
    slug: "aco",
    title: "Medicare ACO Explorer",
    blurb:
      "How all 472 ACOs in Medicare's biggest value-based program performed, who counts as a fair peer, and what catching up with the best would be worth to each one. Built on more than a decade of CMS public files, with an AI agent that answers questions about the data.",
    githubUrl: "https://github.com/danwatson828/danwatsonlabs/tree/main/apps/aco",
    liveUrl: "https://aco.danwatsonlabs.com",
    status: "live",
    tags: ["Health tech", "CMS public data", "AI agent"],
    screenshotCaption: ["Screenshot: Medicare ACO Explorer"],
    screenshot: {
      src: "/aco-explorer.png",
      alt: "The explorer's overview page. Headline: Most ACOs save Medicare money. Few catch up with the best. Below it, four 2025 figures: 80% earned a share of savings, $4.93B paid to ACOs, $2.51B kept by Medicare, and a 4.3% typical savings rate.",
    },
  },
  {
    slug: "trades",
    title: "NBA Front Office Hub",
    blurb:
      "The calls a front office makes, in one place: a trade checker that applies the salary-cap rules and explains why, payroll and tax outlooks for all 30 teams, player value, and title odds from 10,000 simulated seasons. The rules are tested against the league's labor deal, and the forecasts are checked against past seasons.",
    githubUrl: "https://github.com/danwatson828/danwatsonlabs/tree/main/apps/trades",
    liveUrl: "https://frontoffice.danwatsonlabs.com",
    status: "live",
    tags: ["Sports tech", "Rules engine", "Forecasting"],
    screenshotCaption: ["Screenshot: NBA Front Office Hub"],
    screenshot: {
      src: "/front-office-hub.png",
      alt: "The hub's league briefing. Headline: The Spurs are the team to beat: 21% to win the title. Below it, title odds for the top eight teams as bars, beside a grid of all 30 team logos to pick your team from.",
    },
  },
];
