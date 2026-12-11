import type { FooterLink } from "@dwl/ui/components/footer";
import type { NavItem } from "@dwl/ui/components/site-nav";

export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://danwatsonlabs.com";

export const site = {
  name: "Dan Watson",
  /** Top-left of the nav and the browser tab: "Dan Watson Labs". */
  brand: { name: "Dan Watson", suffix: "Labs" },
  title: "Dan Watson Labs",
  description:
    "Dan Watson is an analytics leader who helps businesses make sense of their data and turn it into better outcomes. Projects, background and resume.",
  navLabel: "Main",
  skipLink: "Skip to content",
};

export const contact = {
  email: "mailto:dwatson828@gmail.com",
  linkedin: "https://www.linkedin.com/in/danielkwatson/",
  github: "https://github.com/danwatson828",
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
