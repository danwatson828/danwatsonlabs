/**
 * Every project on the site. To add one: add an entry here and a case study at
 * content/projects/<slug>.mdx.
 */
export type Project = {
  slug: string;
  title: string;
  /** One line, for Home. */
  summary: string;
  /** The full write-up on /projects, one string per paragraph. */
  blurb: string[];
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
  caseStudyLabel: "Read the Build Story",
  githubLabel: "GitHub",
  liveLabel: "Explore the Application",
  /** The same links on Home, where space is tight. */
  short: { live: "Open the app", caseStudy: "Build story" },
  backLink: { label: "See all example projects", href: "/projects", arrow: "→" },
};

export const projects: Project[] = [
  {
    slug: "aco",
    title: "Medicare ACO Explorer",
    summary:
      "See how all 472 Medicare ACOs perform, compare them with their peers, and ask an AI agent about the data.",
    blurb: [
      "An interactive exploration of Medicare's largest value-based care program. Analyze performance across all 472 ACOs, compare organizations against relevant peers, understand performance gaps, and explore the financial opportunity associated with improving outcomes.",
      "Includes an AI-powered agent that makes the underlying data easier to explore.",
    ],
    githubUrl: "https://github.com/danwatson828/danwatsonlabs/tree/main/apps/aco",
    liveUrl: "https://aco.danwatsonlabs.com",
    status: "live",
    tags: ["Healthcare Analytics", "Public Data", "AI"],
    screenshotCaption: ["Screenshot: Medicare ACO Explorer"],
    screenshot: {
      src: "/aco-explorer.png",
      alt: "The explorer's overview page. Headline: Most ACOs save Medicare money. Few catch up with the best. Below it, four 2025 figures: 80% earned a share of savings, $4.93B paid to ACOs, $2.51B kept by Medicare, and a 4.3% typical savings rate.",
    },
  },
  {
    slug: "trades",
    title: "NBA Front Office Hub",
    summary:
      "Trades, salary cap, payrolls, player value and title odds for NBA front offices, in one place.",
    blurb: [
      "A decision-support platform for NBA front offices. Explore trade scenarios, salary cap implications, team payrolls, player value, and championship probabilities using interactive tools and simulations.",
      "Built to bring the analytical complexity of an NBA front office into one place.",
    ],
    githubUrl: "https://github.com/danwatson828/danwatsonlabs/tree/main/apps/trades",
    liveUrl: "https://frontoffice.danwatsonlabs.com",
    status: "live",
    tags: ["Sports Analytics", "Decision Science", "Financial Modeling"],
    screenshotCaption: ["Screenshot: NBA Front Office Hub"],
    screenshot: {
      src: "/front-office-hub.png",
      alt: "The hub's league briefing. Headline: The Spurs are the team to beat: 21% to win the title. Below it, title odds for the top eight teams as bars, beside a grid of all 30 team logos to pick your team from.",
    },
  },
  {
    slug: "gameto11",
    title: "Game to 11",
    summary: "Pick two NBA players from any era and simulate them one-on-one.",
    blurb: [
      "What happens when you match up two NBA players from different eras in a one-on-one game?",
      "This project uses historical statistics and player-specific performance models to simulate matchups, account for differences between eras, and estimate results across 100 games.",
    ],
    githubUrl: "https://github.com/danwatson828/danwatsonlabs/tree/main/apps/gameto11",
    liveUrl: "https://gameto11.danwatsonlabs.com",
    status: "live",
    tags: ["Sports Analytics", "Simulation", "Predictive Modeling"],
    screenshotCaption: ["Screenshot: Game to 11"],
    screenshot: {
      src: "/game-to-11.png",
      alt: "A game in progress: Jordan leads LeBron 5–3. In a cartoon gym with a full crowd, a paper-cutout LeBron flies at the rim with the ball while Jordan defends. A caption reads LeBron with the ball.",
    },
  },
  {
    slug: "fourth-down",
    title: "Fourth Down",
    summary:
      "Go for it, kick or punt? See what each choice does to an NFL team's chance of winning.",
    blurb: [
      "A tool for evaluating NFL fourth-down decisions. Explore the tradeoffs between going for it, kicking a field goal, and punting, with each decision evaluated based on its impact on win probability.",
      "The model also evaluates historical coaching decisions and incorporates uncertainty into the analysis.",
    ],
    githubUrl: "https://github.com/danwatson828/danwatsonlabs/tree/main/apps/gamecall",
    liveUrl: "https://fourthdown.danwatsonlabs.com",
    status: "live",
    tags: ["Sports Analytics", "Decision Science", "Predictive Modeling"],
    screenshotCaption: ["Screenshot: Fourth Down"],
    screenshot: {
      src: "/fourth-down.png",
      alt: "BUF and KC tied at 20 with 8:30 left, KC facing 4th and 2 at the BUF 42, on a scoreboard above a drawn field. The answer reads: Clear call: go for it. A curve for each option shows how sure the model is: going gives a 57% chance to win, a field goal 50% and a punt 48%.",
    },
  },
];
