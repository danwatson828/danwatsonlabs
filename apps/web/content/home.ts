export const home = {
  hello: "Dan Watson",
  headline: {
    lead: "Turning data, technology, and AI into ",
    emphasis: "measurable business outcomes.",
  },
  intro: [
    "I'm an analytics and strategy leader working at the intersection of data science, finance, and business operations. I help organizations understand what's driving performance, identify opportunities for improvement, and translate technology investments and strategic initiatives into measurable business results.",
    "I currently lead Outcomes Analytics at Innovaccer, where I build teams, develop value measurement strategies, and work with healthcare organizations to quantify the impact of technology, operational improvements, and AI-enabled solutions. In 2025, that work delivered more than $160 million in customer-approved value.",
    "My approach combines analytical rigor with financial thinking and practical execution. I work across traditional technology investments and emerging AI solutions to help organizations identify opportunities, quantify expected outcomes, and measure the actual impact of change. I don't just want to understand what the data says. I want to translate it into better decisions, drive meaningful action, and measure whether those actions delivered the intended results.",
  ],
  /** Names the hero screenshots for screen readers. */
  showcaseLabel: "Apps I've built",
  /** The panel beside the intro. Every figure here is explained on /about. */
  results: {
    heading: "Results so far",
    stats: [
      { value: "$160M+", label: "in customer-approved value delivered in 2025" },
      { value: "11%", label: "fewer emergency department visits among high-risk patients" },
      { value: "$7M", label: "in bonus payments, helped by better medication adherence" },
    ],
  },
  primaryCta: { label: "More About Me", href: "/about" },
  secondaryCta: { label: "Explore My Projects", href: "#work" },
  work: {
    heading: "Selected Projects",
    intro:
      "I build analytical tools and applications that turn complex datasets and interesting problems into useful, interactive experiences. These projects allow me to explore new technologies, experiment with different approaches to decision science, and make sophisticated analysis more accessible.",
  },
  /** Slugs shown on Home, in order. The first is the large screenshot in the hero. Keep it to 3 or 4; every project is on /projects. */
  featured: ["aco", "trades", "gameto11", "fourth-down"],
  /** Shown under the cards only when /projects has more than Home. */
  allProjects: { label: "See all projects", href: "/projects", arrow: "→" },
  approach: {
    heading: "How I Think About Data, Technology, and Outcomes",
    intro:
      "Good analytics should do more than describe what happened. Technology should do more than promise potential. Both should ultimately lead to better decisions and measurable improvements.",
    steps: [
      {
        title: "Understand the opportunity.",
        body: "Analyze performance, identify patterns, and uncover opportunities across financial, operational, and clinical data.",
      },
      {
        title: "Translate insights into action.",
        body: "Connect analytical findings to business strategy, develop practical recommendations, and identify where technology, process improvements, and AI can make a meaningful difference.",
      },
      {
        title: "Measure the impact.",
        body: "Establish the right metrics, evaluate results, and determine whether initiatives delivered the expected financial, operational, and organizational outcomes.",
      },
    ],
    closing: "This philosophy shapes both my professional work and the projects I build.",
  },
  contact: {
    heading: "Let's Connect",
    body: "I'm always interested in interesting problems, new ideas, and conversations about analytics, healthcare, technology, AI, and decision science.",
  },
};
