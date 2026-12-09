import { contact } from "./site";

export const home = {
  hello: "Hi, I'm Dan Watson.",
  headline: {
    lead: "I turn messy data into decisions that hold up, and ",
    emphasis: "prove what they're worth.",
  },
  intro:
    "I lead outcomes analytics at Innovaccer, working alongside the leaders who run national health systems. I find what's driving cost and quality, help their teams act on it, and measure the result in dollars. More of that work now runs on AI agents.",
  primaryCta: { label: "See my work", href: "#work" },
  secondaryCta: { label: "About me", href: "/about" },
  work: {
    heading: "Three live apps I built from scratch",
    intro:
      "I build in my own time too, from the data pipeline to the screen. All three run on real public data with tested rules or models underneath, and each has a write-up of how I built it.",
  },
  /** Slugs shown on Home, in order. */
  featured: ["aco", "trades", "gameto11"],
  contact: {
    heading: "Let's talk.",
    body: "Email is the fastest way to reach me.",
    email: { label: "Email me", href: contact.email },
    linkedin: { label: "LinkedIn", href: contact.linkedin, arrow: "↗" },
  },
};
