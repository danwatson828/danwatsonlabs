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
    title: "MSSP ACO Explorer",
    blurb:
      "Every organization in the program wants to know what its value could be and where its opportunity is. Most of the answer is already in public CMS data, buried under hours of repetitive work. I'm building this tool, plus an agent, to do that work and show what matters and what doesn't.",
    githubUrl: "https://github.com/danwatson828/danwatsonlabs/tree/main/apps/aco",
    liveUrl: "https://aco.danwatsonlabs.com",
    status: "live",
    tags: ["Health tech", "CMS public data", "Analytics"],
    screenshotCaption: [
      "Screenshot: MSSP ACO Explorer",
      "(benchmark vs. actual chart, from real CMS data)",
    ],
    screenshot: {
      src: "/aco-explorer.png",
      alt: "Chart of 472 dots, one per ACO, spread by PY2025 savings rate from below −5% to above 15%. Most sit between 0% and 8%.",
    },
  },
  {
    slug: "trades",
    title: "NBA Front Office Hub",
    blurb:
      "A trade is where the rules, the money, and player value all meet. I'm building a hub that checks any trade against the NBA's labor deal and says why, then adds payroll, player value, and projections, so you can make the calls a front office makes.",
    githubUrl: "https://github.com/danwatson828/danwatsonlabs/tree/main/apps/trades",
    liveUrl: "https://frontoffice.danwatsonlabs.com",
    status: "in-progress",
    tags: ["Sports tech", "Rules engine", "AI"],
    screenshotCaption: [
      "Screenshot: NBA Front Office Hub",
      "(a legal / illegal trade with the explanation)",
    ],
  },
];
