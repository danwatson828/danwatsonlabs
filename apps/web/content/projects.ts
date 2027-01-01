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
      "See how all 472 Medicare ACOs are doing, who earned money, and what would move the needle for each one.",
    blurb: [
      "Medicare lets groups of doctors and hospitals keep part of what they save. This shows how all 472 of those groups did, and why.",
      "Look up any of them, see how it stacks up against similar ones, and find out what it might earn by closing the gap. It's all public Medicare data, run through the program's real payment rules.",
    ],
    githubUrl: "https://github.com/danwatson828/danwatsonlabs/tree/main/apps/aco",
    liveUrl: "https://aco.danwatsonlabs.com",
    status: "live",
    tags: ["Healthcare Analytics", "Public Data", "Financial Modeling"],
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
      "Run an NBA team: see if a trade is legal, what it costs, and whether it makes you better.",
    blurb: [
      "Pick a team and see what its front office sees: where the season is headed, what it can spend, and who's worth the money.",
      "Build a trade and it checks the league's real salary rules, works out the tax bill, and plays the rest of the season thousands of times with and without the deal. The forecast updates every morning.",
    ],
    githubUrl: "https://github.com/danwatson828/danwatsonlabs/tree/main/apps/trades",
    liveUrl: "https://frontoffice.danwatsonlabs.com",
    status: "live",
    tags: ["Sports Analytics", "Decision Science", "Financial Modeling"],
    screenshotCaption: ["Screenshot: NBA Front Office Hub"],
    screenshot: {
      src: "/front-office-hub.png",
      alt: "The hub's league briefing. Headline: The Spurs are the team to beat: 26% to win the title. Below it, title odds for the top eight teams as bars, beside a grid of all 30 team logos to pick your team from.",
    },
  },
  {
    slug: "gameto11",
    title: "Game to 11",
    summary: "Pick any two NBA players from any era and watch them play one-on-one.",
    blurb: [
      "Who wins, Jordan or LeBron? Pick any two players from any era, give one of them the ball, and watch them play to 11.",
      "Then it plays 10,000 more to see who'd really win, and shows you what made the difference. Skills are measured against the players of each man's own time, so a 1965 star isn't punished for playing in 1965.",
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
      "Set up any fourth down and see what going for it, kicking or punting does to a team's chance of winning. When it's too close to call, it says so.",
      "It also grades every coach since 1999 on the calls they made, apart from how lucky they got, and lets you replay any game play by play.",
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
