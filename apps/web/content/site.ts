import type { FooterLink } from "@dwl/ui/components/footer";
import type { NavItem } from "@dwl/ui/components/site-nav";

export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://danwatsonlabs.com";

export const site = {
  name: "Dan Watson",
  description:
    "I use data and AI to build strategy, align operations, find what's working, and prove the value.",
  navLabel: "Main",
  skipLink: "Skip to content",
};

export const nav: NavItem[] = [
  { label: "Projects", href: "/projects" },
  { label: "About", href: "/about" },
  { label: "Resume", href: "/resume", arrow: "↗", highlight: true },
];

export const footerLinks: FooterLink[] = [
  { label: "LinkedIn", href: "https://www.linkedin.com/in/danielkwatson/" },
  { label: "GitHub", href: "https://github.com/danwatson828" },
  { label: "Email", href: "mailto:dwatson828@gmail.com" },
];

export const resumePdf = "/dan-watson-resume.pdf";
