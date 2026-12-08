import type { FooterLink } from "@dwl/ui/components/footer";
import type { NavItem } from "@dwl/ui/components/site-nav";

export const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://danwatsonlabs.com";

export const site = {
  name: "Dan Watson",
  description:
    "Dan Watson leads outcomes analytics at Innovaccer. He turns messy data into decisions that hold up, proves what they're worth, and builds the apps to show it.",
  navLabel: "Main",
  skipLink: "Skip to content",
};

export const contact = {
  email: "mailto:dwatson828@gmail.com",
  linkedin: "https://www.linkedin.com/in/danielkwatson/",
  github: "https://github.com/danwatson828",
};

export const navHome = { label: site.name, href: "/" };

export const nav: NavItem[] = [
  { label: "Projects", href: "/projects" },
  { label: "About", href: "/about" },
  { label: "Resume", href: "/resume", highlight: true },
];

export const footerLinks: FooterLink[] = [
  { label: "LinkedIn", href: contact.linkedin },
  { label: "GitHub", href: contact.github },
  { label: "Email", href: contact.email },
];

export const resumePdf = "/dan-watson-resume.pdf";
