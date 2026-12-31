import type { FooterLink } from "@dwl/ui/components/footer";
import type { NavItem } from "@dwl/ui/components/site-nav";

export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://danwatsonlabs.com";

export const site = {
  name: "Dan Watson",
  /** Top-left of the nav and the browser tab: "Dan Watson Labs". */
  brand: { name: "Dan Watson", suffix: "Labs" },
  title: "Dan Watson Labs",
  description:
    "Dan Watson is an analytics and strategy leader turning data, technology, and AI into measurable business outcomes. Projects, background, and resume.",
  navLabel: "Main",
  skipLink: "Skip to content",
};

const email = "mailto:dwatson828@gmail.com";
const linkedin = "https://www.linkedin.com/in/danielkwatson/";
const github = "https://github.com/danwatson828";

export const contact = {
  email,
  linkedin,
  github,
  /** The buttons that close Home and About. */
  links: {
    email: { label: "Email Me", href: email },
    linkedin: { label: "Connect on LinkedIn", href: linkedin, arrow: "↗" },
    github: { label: "GitHub", href: github, arrow: "↗" },
  },
};

/** The one resume source: the PDF in /public. /resume redirects here and it opens in the browser. */
export const resumePdf = "/dan-watson-resume.pdf";

export const nav: NavItem[] = [
  { label: "Projects", href: "/projects" },
  { label: "About", href: "/about" },
  {
    label: "Resume",
    href: resumePdf,
    arrow: "↗",
    highlight: true,
    newTab: true,
    hint: "PDF, opens in a new tab",
  },
];

export const footerLinks: FooterLink[] = [
  { label: "LinkedIn", href: contact.linkedin },
  { label: "GitHub", href: contact.github },
  { label: "Email", href: contact.email },
];
