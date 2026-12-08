# danwatsonlabs.com: design brief (v1)

Source of truth for the site shell. The visual reference is the "v2 · Home" and "v2 · About" boards in the design canvas: https://claude.ai/artifact/M6Q3kanyc8w5rwZwz1mWgz

## Principles

- Simple front page. Lead the visitor to the work and the code.
- Plain, first-person voice. No buzzwords. Copy lives in data/MDX files, not hard-coded in components.
- Works for AI, data, product-leadership and sports-tech audiences without naming target fields.
- Fast, accessible, responsive. Light mode only for v1.

## Design tokens (Tailwind theme / CSS variables)

| Token               | Value                                                                |
| ------------------- | -------------------------------------------------------------------- |
| bg                  | #FFFFFF                                                              |
| border              | #E5E7EB                                                              |
| ink (headings)      | #111827                                                              |
| body                | #374151                                                              |
| muted               | #4B5563                                                              |
| subtle text         | #6B7280                                                              |
| slot fill / hatch   | #F3F4F6 and #E9EBEE (135deg stripes, 12px)                           |
| slot dashed border  | #C4C8CF                                                              |
| accent (cobalt)     | #2F4BFF                                                              |
| accent button text  | #FFFFFF                                                              |
| accent soft (fills) | #EEF0FF                                                              |
| low (behind peers)  | #C2410C, soft fill #FDEEE6. Data apps only, always paired with words |

Fonts: Newsreader (headings, serif; weights 400/500) and Inter (UI/body), via next/font.
Type scale (px): H1 62/1.08 tracking -0.01em; hello line 34 accent; H2 32; card title 30; body 19 hero / 18 about / 16 cards; links 15/20 weight 600; footer 14.
Layout: max width 1160, side padding 40, card radius 16, card padding 16, grid gap 16 to 28. Breakpoints: stack cards and nav below 768. The ACO explorer is laid out like an app: a sticky top bar with its own sections, a tab bar along the bottom on phones, and tabs inside an ACO's page. Numbers that need context open a small history tip (a sparkline with the typical ACO dashed beside it).

## Front Office Hub (apps/trades)

The NBA hub has its own look so it never reads as the ACO explorer. Shared layout tokens (page width, text sizes) still come from `globals.css`; color, type and navigation are its own.

- **Feel:** a working tool for a team's front office, like a printed cap sheet. Plain, dense, no decoration.
- **Colors:** `packages/ui/src/styles/theme-frontoffice.css`, applied with `<html data-theme="frontoffice">`. Warm paper `#FAF8F4`, sidebar `#F1EDE5`, near-black ink. Deep green `#1D6B45` for works/fits/allowed, red `#B3261E` for doesn't work (always with words), and a basketball orange `#B4501A` only for the logo dot and the current page marker. All text pairs pass AA (ratios in the file).
- **Type:** Public Sans for everything, sentence case, semibold headings, tabular figures for money. 14px body; titles 22px. Uppercase 11px labels head panels and table columns.
- **Density:** a management tool, not an app. Content sits in bordered panels (`panel`, `panel-head`), tables are dense (`dt`: 13px rows, sortable headers), and status is a small chip with words (`chip`). Prose is one line or a footnote.
- **Navigation:** a left sidebar (a Menu button opens it on phones). "Your team" at the top, remembered; then that team's tabs, the league views (Teams, Players), and the single-rule calculators folded under "Rules tools". A search box (press /) jumps to any team or player. The season's lines sit at the bottom.
- **Start screen (`/`):** five blocks, takeaway first. (1) The one finding in a larger headline (`text-hero`), the title-odds bars, and one line on how far to trust the numbers, beside "your team" (the team last opened, in four figures and the top of its briefing; all 30 logos to pick from when none is saved). The date line says how old the results are once they are more than a day old. (2) How the title race got here (a line per contender, spaced by date: the leader and runner-up in the two series colors, the rest gray, your team in ink, labels at the line ends, a crosshair and tooltip on hover, tap or arrow keys, replayed dates shaded, a hidden table for screen readers) beside this week's games that matter (each team's top-6 odds if it loses and if it wins, as a dot pair on a 0–100 track). (3) The playoff picture: the likeliest bracket, mirrored West–Finals–East when wide and stacked on a phone, with the two conference races one tab away. (4) "What's moving" cards. (5) Cap pressure. Key dates and the list of tools live in the sidebar (More, on a phone), not here. Big figures use `text-figure`; these two sizes are for this page only.
- **Team workspace:** `/team/[code]` with a header strip (record, rotation rank, payroll, status) and tabs: Overview (levers to get under the line that bites, best and worst contracts, upgrade targets, rotation), Roster, Cap & options (season-by-season sheet; every way under each line, with what it saves and the value it costs), Trade builder.
- **Right rail:** each workspace has a sticky rail for the cap picture (bar against the lines, payroll by season, expiring deals). In the trade builder it updates on every click: payroll before and after, what changes, seasons after the deal, the rules check.
- **Drill-downs:** click any player anywhere and a side panel opens (projection, contract against worth by season, trade window) without leaving the page, with a link to the full profile. Teams link to their workspace from every table.
- **Trade builder:** both rosters as clickable tiles side by side; a deal tray above shows what goes each way and the verdict. With one side picked, it offers packages that make the deal work, to load with a click. The deal lives in the URL, so it can be shared.

## Shared components (packages/ui)

- SiteNav: right-aligned links Projects, About, Resume ↗. No name at top-left. (Writing is left out until there are posts.)
- Footer: "Dan Watson", then LinkedIn, GitHub, Email. Hampton, NH is optional; confirm before launch.
- Button (primary = accent fill, secondary = outline).
- ProjectCard: screenshot slot (hatched placeholder with caption until a real image is dropped in), title, description, then a link row.
- LinkRow: "How I built it →" and "[GitHub mark] Code on GitHub ↗". One flex row, align-items center, 24px gap, identical 15/20 weight 600, pinned to the bottom of the card (margin-top auto) so both cards align. GitHub mark is an inline SVG (octicon mark-github, 16px, currentColor).
- Stat (big number + label), PhotoSlot (4:5).

## Pages

### / (Home)

1. Nav
2. "Hi, I'm Dan Watson." (accent, 34px)
3. H1: "I use data and AI to build strategy, align operations, find what's working, and _prove the value._" ("prove the value." italic, accent)
4. Intro: "I work where strategy, operations, data, finance, and modeling meet, right alongside the leaders running the work. I take messy data, turn it into decisions that hold up, and build the tools and AI agents that keep the analysis going."
5. Buttons: "See example projects" (primary, to /projects), "About me" (secondary, to /about)
6. H2 "Some things I've built": two ProjectCards side by side
   - MSSP ACO Explorer: "Every organization in the program wants to know what its value could be and where its opportunity is. Most of the answer is already in public CMS data, buried under hours of repetitive work. I'm building this tool, plus an agent, to do that work and show what matters and what doesn't." Links: /projects/aco (How I built it), https://github.com/danwatson828/danwatsonlabs/tree/main/apps/aco
   - NBA Trade Machine: "A trade is where the rules, the money, and player value all meet. I'm building a CBA rules engine, a player-value layer, and an agent that searches for trades, so you can see what's legal, why, and who comes out ahead." Links: /projects/trades, https://github.com/danwatson828/danwatsonlabs/tree/main/apps/trades
7. "See all example projects →" (to /projects)
8. Footer

### /about

Two-column hero: PhotoSlot left, text right.

- H1: "I use data to figure out what's working and get more of it, and what isn't and turn it around."
- P1: "I'm Dan Watson. I lead outcomes analytics at Innovaccer, where I work alongside operational and strategic leaders at national health systems. I sit where strategy, operations, data, finance, and modeling meet. My job is to turn messy data into insights that are operationally sound and strategically aligned, then prove what they're worth."
- P2 (AI): "More of that work runs on AI now. We're turning the levers that drive value into agents, and some of them already run that way. Separately, I've automated exploratory analyses and the white papers that come out of them, so the first draft is ready when the results are."
- P3: "Two things I'm proud of. First, automating our value studies, which used to be rebuilt by hand for every customer. Second, our first advisory engagement, with a multi-state health system. They had a non-emergent ED problem they didn't know how to solve, and I turned it around."
- P4: "I started as an attorney, moved inside a health system, then went to the vendor side. Each step put me closer to the data and the decisions. I hold a JD, an MS in Finance, and a Master of Information and Data Science from UC Berkeley."
- P5: "Outside of work, I follow basketball, hockey, and football closely."
- Buttons: "Resume (PDF)", "See example projects"
- Stats row (full width): "$160M+ in annual customer-approved value realized in 2025"; "$2B+ in medical spend across 13 risk-based contracts"; "9 years in analytics, after starting out as an attorney"
- Footer

### /projects

Grid of ProjectCards driven by a `projects` data file (title, blurb, slug, githubUrl, status, tags). Starts with the two above. New apps are added by adding one entry.

### /projects/[slug]

MDX case study ("how I built it"): problem, data, architecture, decisions, how the agent is evaluated, what I'd do next, link to GitHub and to the live app (subdomain) when it exists. Start each as a short "In progress" stub.

### /resume

Short web version of experience plus a "Download PDF" button (file in /public). Resume content comes from Dan's resume; no client names.

## Content rules

- No client names; say "national health systems".
- No claims beyond what is built. Projects say "I'm building" until shipped.
- Replace screenshot placeholders with real captures later; photo on About only.

## Acceptance checks

- Lighthouse >= 95 for accessibility and performance on Home.
- Color contrast AA on all text (muted text on white).
- Link rows align on the same baseline at 1280 and stack cleanly at 390.
- Tokens defined once; no hard-coded hex in components.
