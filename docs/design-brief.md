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
Type scale (px): H1 62/1.08 tracking -0.01em; hello line 34 accent; H2 32; section heading 24; nav name 22 (18 on phones); card title 30; body 19 hero / 18 about / 16 cards; links 15/20 weight 600; footer 14.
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

- SiteNav: logo and "Dan Watson Labs" (Labs in accent) at top-left, linking home; Projects, About, Resume ↗ at right. Resume opens the PDF in a new tab. On phones the links sit on a row under the name. The logo is a W drawn as a line chart, ending on a high point, on an accent tile (`apps/web/components/brand.tsx`; `app/icon.svg` is the favicon copy).
- Footer: "Dan Watson", then LinkedIn, GitHub, Email. Hampton, NH is optional; confirm before launch.
- Button (primary = accent fill, secondary = outline).
- ProjectCard: screenshot in a 5:3 frame (border, card radius; hatched placeholder until a real image is dropped in; a click opens the live app), a context line from the tags ("Healthcare Analytics · Public Data · AI"), title, description, then a link row. Screenshots are 1500×900 captures of the live app at 1100×660, 2x.
- LinkRow: "Explore the Application ↗", "Read the Build Story →" and "[GitHub mark] GitHub ↗". One flex row, align-items center, 24px gap, identical 15/20 weight 600, pinned to the bottom of the card (margin-top auto) so both cards align. GitHub mark is an inline SVG (octicon mark-github, 16px, currentColor).
- Stat (big number + label), PhotoSlot (4:5, unused until there is a photo).

## Pages

### / (Home)

Who I am and what it has produced, then straight into the work. From 1024 up, every section uses the full width: nothing leaves the right side empty.

1. Nav
2. Hero, two columns. Left: "Dan Watson" (accent, 34px), H1 "Turning data, technology, and AI into _measurable business outcomes._" (the last clause italic, accent), the first intro paragraph, then "More About Me" (primary) and "Explore My Projects" (secondary, to #work). Right: screenshots of the featured apps, the first one large and the rest as named thumbnails below, each opening the live app. As more apps ship, this grows into a wall of screenshots filling the right side.
3. The rest of the intro in one column (never split the story into side-by-side paragraphs), beside a results panel (accent-soft fill) with three Stats, each explained on /about.
4. #work: H2 "Selected Projects" at left with its intro at right, then the featured ProjectCards (3 or 4; three sit in a row from 1024 up). "See all projects →" shows only when /projects has more.
5. "How I Think About Data, Technology, and Outcomes": same header split, three numbered steps in a row, one closing line.
6. "Let's Connect" band (accent-soft fill): Email Me (primary), Connect on LinkedIn ↗, GitHub ↗.
7. Footer

### /about

About me, with the resume's essentials built in. Headline and lede across the top, the story at left, an "at a glance" card at right (after the story on phones).

- "About Dan Watson" (accent), then H1: "The intersection of data, finance, technology, and decision-making."
- Lede: name, role, what I focus on.
- Story (`content/about.mdx`), with 24px headings: What I Do · How I Got Here · Building Things · A Little More About Me · Let's Connect (the same three buttons as Home).
- Card: photo (only once one exists), two Stats ($160M+, 10 years), Experience and Education (title in ink, employer or school in accent, dates in subtle), and "Full resume (PDF) ↗".

### /resume

No page. The resume is one file, `public/dan-watson-resume.pdf`, shown in the browser (`Content-Disposition: inline`); `/resume` redirects to it.

### /projects

Grid of ProjectCards driven by a `projects` data file (title, blurb, slug, githubUrl, status, tags). Starts with the two above. New apps are added by adding one entry.

### /projects/[slug]

MDX case study ("how I built it"): problem, data, architecture, decisions, how the agent is evaluated, what I'd do next, link to GitHub and to the live app (subdomain) when it exists. Start each as a short "In progress" stub.

## Content rules

- No client names; say "national health systems".
- No claims beyond what is built. Projects say "I'm building" until shipped.
- Replace screenshot placeholders with real captures later; photo on About only.

## Acceptance checks

- Lighthouse >= 95 for accessibility and performance on Home.
- Color contrast AA on all text (muted text on white).
- Link rows align on the same baseline at 1280 and stack cleanly at 390.
- Tokens defined once; no hard-coded hex in components.

## Gamecall (apps/gamecall)

- **Feel:** a scoreboard over a statistical table. You set the game on a real field under a dark score strip. On a phone the dark runs edge to edge; with more room it's only that strip, centered over the field on a light page. The answer is on white paper with black ink, thin rules and square corners, so the two can't be confused.
- **Colors:** `packages/ui/src/styles/theme-gamecall.css`, applied with `<html data-theme="gamecall">`. Blue means the model stands behind it: the best option when the call is clear, or every option still in it when the call is close. With no verdict (overtime until the next score wins, the last 2:15 of a close game, kickoffs, run or pass) the options stay gray. Links are blue too. On the board, yellow marks the part being changed. Team colors are data (`data/nfl/gamecall/teams.json`).
- **Type:** IBM Plex Sans throughout, bold for headlines and numbers.
- **Controls:** on a phone, tapping a team, the clock or the play opens only its own controls at the bottom of the screen. The board, the field and a short live answer stay in view, and tabs move between the four. With more room there is no control panel: the scoreboard is the controls. Pick a team, quarter, down, distance or spot from its own menu, type a score or the clock (or use the arrows beside it), click a dash to change timeouts, or click the faint football to give that team the ball. A panel under the field repeated what the board already said. Each team's season is under game conditions. Holding a step button repeats.
- **Score strip:** like a TV score bar. Each team is a block of its own color just wide enough for its name, with the score right beside it. The clock is in the middle, dashes are timeouts, and a football marks who has the ball.
- **Field:** turf, yard lines, hash marks and painted end zones. The team with the ball goes right. Blue is the ball's spot and yellow is the first down, as on TV. Drag the ball or the yellow tab, tap to place the ball, or use arrow keys. We dropped the shading for where the ball could be next: readers couldn't tell what it meant.
- **Answer:** the call in big type, then a table with a row per option: a curve for how sure the model is, the chance to win, the 90% range and the gap, all on one shared scale.
- **Curves:** the 50 refits, widened by the margin for mistakes they share, so the middle 90% of the curve is exactly the 90% range in words (`packages/gamecall-engine/src/shape.ts`). Two bumps in 50 refits are probably noise, so they're smoothed into one. We tried 20 dots per option too: on a phone they shrank to specks, and the curves read faster.
- **Other pages:** each opens with the same dark band (`components/page.tsx`): tabs, the title, and the page's main result set like a score, in yellow for good and orange for bad. The line under it says what's shown and changes it. A past game opens on the scoreboard and field as they stood before the play. Coach and team scores are curves too, drawn from the estimate and its 90% range (`components/coaches/curve.tsx`), because the files don't hold the refits.
- **Overlap:** most clear calls have curves that overlap, because the options' mistakes move together. The label comes from the gap between options, and the page says so whenever a clear call's curves overlap.
- **No verdict:** a weak spot gets a flat dashed band instead of a curve. A neat curve would look surer than the warning beside it.
- **Scale:** how often going for it has to work, against how often the model expects it to. It shows only when there is a verdict and a success rate to compare.
- **Screenshots:** [desktop](design/fourth-down-desktop.png), and [phone](design/fourth-down-phone.png) at rest and while changing the play.
