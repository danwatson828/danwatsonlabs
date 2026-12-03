import { resumePdf } from "./site";

export const about = {
  title: "About",
  headline:
    "I use data to figure out what's working and get more of it, and what isn't and turn it around.",
  photoCaption: ["Photo of Dan", "(a candid shot works well here)"],
  primaryCta: { label: "Resume (PDF)", href: resumePdf },
  secondaryCta: { label: "See example projects", href: "/projects" },
  stats: [
    { value: "$160M+", label: "in annual customer-approved value realized in 2025" },
    { value: "$2B+", label: "in medical spend across 13 risk-based contracts" },
    { value: "9 years", label: "in analytics, after starting out as an attorney" },
  ],
};
