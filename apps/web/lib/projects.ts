export type Project = {
  slug: "aco" | "trades";
  name: string;
  href: string;
  summary: string;
  tags: string[];
};

export const projects: Project[] = [
  {
    slug: "aco",
    name: "MSSP ACO Performance Explorer",
    href: process.env.NEXT_PUBLIC_ACO_URL ?? "https://aco.danwatsonlabs.com",
    summary:
      "How do Medicare Shared Savings Program ACOs actually perform? Benchmarks, savings, and quality, from CMS public data.",
    tags: ["Health tech", "CMS public data", "Analytics"],
  },
  {
    slug: "trades",
    name: "NBA Trade Machine",
    href: process.env.NEXT_PUBLIC_TRADES_URL ?? "https://trades.danwatsonlabs.com",
    summary:
      "Build a trade, see whether it clears the CBA (salary matching, aprons, restrictions) and what each side gains in player value.",
    tags: ["Sports tech", "Rules engine", "AI"],
  },
];
