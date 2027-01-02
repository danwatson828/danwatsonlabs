import { capPosition, LEAGUE_2026_27 as L } from "@dwl/cba-rules";
import { describe, expect, it } from "vitest";
import { dealWorth } from "./deal-worth";
import { rookieValueAt, valueAt } from "./slot-value";
import { GLOSSARY } from "./glossary";
import { booksOf, LEAGUE_PLAYERS, TEAMS } from "./league";
import { historyOf } from "./players";
import { PROFILES_SOURCE } from "./profiles";
import { ageOf } from "./rosters";
import { ABSENCES, forecastOf, TEAMS_NOW } from "./season";
import { SEASON_INPUTS } from "./season-inputs";
import { pointValue } from "./briefing";
import { teamView } from "./team-view";
import { tradeTeams } from "./trade-teams";
import { MARKET, MARKET_POINTS, playerValue } from "./player-value";

/** Pages that answer the same question have to give the same answer. */
describe("one payroll everywhere", () => {
  it("the one-question tools use the team pages' payroll, waived money included", () => {
    for (const t of tradeTeams()) {
      const team = TEAMS.find((x) => x.code === t.code)!;
      expect(t.teamSalary, t.code).toBe(team.payroll);
      expect(t.teamSalary, t.code).toBe(teamView(t.code)!.outlook[0]!.teamSalary);
      const dead = booksOf(t.code)
        .filter((c) => c.dead)
        .reduce((a, c) => a + c.salary, 0);
      const live = t.players.reduce((a, p) => a + p.salary, 0);
      expect(live + dead, t.code).toBeCloseTo(t.teamSalary, 0);
      expect(team.position).toEqual(capPosition({ teamSalary: t.teamSalary }, L));
    }
  });
});

describe("one salary per player everywhere", () => {
  const paid = TEAMS.flatMap((t) => booksOf(t.code)).filter((c) => !c.dead && c.id && c.salary > 0);

  it("his own page shows what his team's books show, this season and later", () => {
    for (const c of paid) {
      const v = playerValue(c.id!)!;
      expect(v.salaryNow, c.name).toBe(c.salary);
      expect(v.contractSurplus, c.name).toBeCloseTo(c.surplus!, 0);
    }
  });

  it("the going rate is fitted on those same salaries", () => {
    const bySalary = new Map(paid.map((c) => [c.id, c.salary]));
    for (const p of MARKET_POINTS) expect(p.salary, p.name).toBe(bySalary.get(p.id));
    expect(MARKET.n).toBe(MARKET_POINTS.length);
  });
});

describe("rookies with no projection yet", () => {
  const rookies = TEAMS.flatMap((t) => booksOf(t.code)).filter((p) => p.rookie && !p.dead);
  it("count at their draft slot until they play, then with their games, in a deal and the team total", () => {
    expect(rookies.length).toBeGreaterThan(20);
    for (const p of rookies) {
      expect(p.surplus, p.name).toBeUndefined();
      expect(p.rookie!.value, p.name).toBe(valueAt(p.rookie!.pick));
      // docs/evals/team-fit-v0.md, "Rookies"
      const change = p.soFar ? p.now! - p.rookie!.gs : 0;
      expect(dealWorth(p), p.name).toBeCloseTo(
        p.soFar ? rookieValueAt(p.rookie!.pick, change) : valueAt(p.rookie!.pick),
        0,
      );
    }
    for (const t of TEAMS) {
      const live = booksOf(t.code).filter((c) => !c.dead);
      expect(t.surplus, t.code).toBeCloseTo(
        live.reduce((a, c) => a + (dealWorth(c) ?? 0), 0),
        0,
      );
    }
  });
});

describe("one age per player everywhere", () => {
  it("is his age on the day of the stats, not the age the projection uses", () => {
    const day = Date.parse(PROFILES_SOURCE.asOf);
    for (const p of LEAGUE_PLAYERS) {
      const born = p.id === undefined ? undefined : historyOf(p.id)?.birthDate;
      if (!born) continue;
      expect(p.age, `${p.name}, born ${born}`).toBe(ageOf(born, day));
    }
  });
});

describe("the value of getting better", () => {
  it("is never negative: both forecasts know who's hurt", () => {
    for (const t of TEAMS_NOW) expect(pointValue(t.code).wins, t.code).toBeGreaterThan(0.3);
  });

  it("the browser's simulations start from the same injuries as the forecast", () => {
    expect(SEASON_INPUTS.absences).toHaveLength(ABSENCES.length);
    expect(SEASON_INPUTS.played.length).toBeGreaterThan(0);
    expect(forecastOf(SEASON_INPUTS.teams[0]!.code)).toBeDefined();
  });
});

describe("cap moves on a team page", () => {
  it("never suggest what can't be done once the season starts", () => {
    for (const { code } of TEAMS)
      for (const l of teamView(code)!.lines)
        for (const m of [...l.moves, ...l.plan]) expect(["waive", "dump"]).toContain(m.kind);
  });

  it("never treat a rookie as free to give away, or ignore the good years left on a deal", () => {
    for (const { code } of TEAMS)
      for (const l of teamView(code)!.lines)
        for (const m of [...l.moves, ...l.plan]) {
          if (m.card.rookie) expect(m.valueLost, m.label).toBeGreaterThan(0);
          expect(m.valueLost, m.label).toBeGreaterThanOrEqual(Math.max(0, m.card.surplus ?? 0));
        }
  });
});

describe("numbers quoted in the glossary", () => {
  it("say how fast results outweigh the roster", () => {
    const more = GLOSSARY.weight.more;
    expect(more).toContain("about half after 18 games");
    // Same weight the forecast uses for a team that has played this many games.
    const t = TEAMS_NOW.find((x) => x.wins + x.losses >= 25)!;
    const n = t.wins + t.losses;
    const odds = t.weight / (1 - t.weight) / n;
    const at = (g: number) => (odds * g) / (1 + odds * g);
    expect(at(18)).toBeCloseTo(0.5, 1);
    expect(at(37)).toBeCloseTo(2 / 3, 1);
    expect(at(82)).toBeCloseTo(0.8, 1);
  });

  it("match this season's cap lines", () => {
    const m = (x: number) => `$${(x / 1e6).toFixed(1)}M`;
    expect(GLOSSARY.cap.short).toContain(m(L.salaryCap));
    expect(GLOSSARY.tax.short).toContain(m(L.taxLevel));
    expect(GLOSSARY.firstApron.short).toContain(m(L.firstApron));
    expect(GLOSSARY.secondApron.short).toContain(m(L.secondApron));
  });
});
