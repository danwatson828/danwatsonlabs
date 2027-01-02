import "server-only";
import { capPosition, rookieScalePick, type CapPosition } from "@dwl/cba-rules";
import type { ScenarioPlayer } from "@dwl/cba-rules/scenario";
import { nameKey, sameName } from "@dwl/player-model";
import { updatedGs, type Skills } from "@dwl/player-model/fit";
import { tradeWindow } from "@dwl/player-model/window";
import contracts from "../../../data/nba/contracts.json";
import years from "../../../data/nba/contract_years.json";
import { dealWorth } from "@/lib/deal-worth";
import { impactOf, rankBoth, type Impact } from "@/lib/impact";
import { fullName, NBA_TEAMS } from "@/lib/nba-teams";
import { LEAGUE_YEARS, playerValue } from "@/lib/player-value";
import { yearsOf } from "@/lib/experience";
import {
  draftSlotByName,
  PLAYER_ROWS,
  playerIdByName,
  rookieGameScore,
  TARGET_SEASON,
} from "@/lib/players";
import { profileByName, profileOf, PROFILES_SOURCE, type Profile } from "@/lib/profiles";
import { ageOf } from "@/lib/rosters";
import { skillsNow } from "@/lib/skills";
import { seasonSoFar } from "@/lib/so-far";
import { rookieValueAt, valueAt } from "@/lib/slot-value";
import { TEAM_ROWS } from "@/lib/teams";

/**
 * One model of the league for every page: each team's books (contracts by season) and a card
 * per player with what a table row, drawer or rail needs. Built once at build time.
 *
 * Books: contract years (docs/adr/007-contract-years.md) for every season, plus any rostered
 * player that source misses, at his 2026-27 salary (contracts.json). So payroll is the same
 * number on every page.
 */

export const SEASONS: string[] = LEAGUE_YEARS.map((y) => y.season);
export type CellStatus = "guaranteed" | "player" | "team" | "nonGuaranteed" | "dead";

export interface PlayerCard {
  key: string;
  /** Player page id, if he has a projection. */
  id?: number;
  /** Whether /player/<id> exists: a few long-gone players have a projection but no profile. */
  hasPage: boolean;
  name: string;
  team: string;
  pos: string;
  age?: number;
  /** Projected Game Score per game this season, with its likely range. */
  gs?: number;
  low?: number;
  high?: number;
  rank?: number;
  last?: number;
  mpg?: number;
  pts?: number;
  reb?: number;
  ast?: number;
  /** 2026-27 salary on the books (0 if none). */
  salary: number;
  /** Contract by season, this season first. */
  years: { season: string; salary: number; status: CellStatus }[];
  /** Market value of his projected play, by SEASONS. */
  worth?: number[];
  /** Worth minus pay over the seasons he's under contract, up to the five we project. */
  surplus?: number;
  window?: { verdict: string; peak: string; now: number };
  thru?: string;
  freeAgency?: { season: string; type: string };
  /**
   * A player with no NBA seasons to project from: his draft slot and what rookies taken there
   * averaged, the forecast's stand-in for a projection. `from` says how the slot is known.
   */
  rookie?: {
    year: number;
    pick: number;
    gs: number;
    value: number;
    /** `value` updated by his games so far, once he has some. */
    valueNow?: number;
    from: "draft" | "contract";
  };
  /** Years in the league this season, and regular-season minutes so far (roster experience). */
  exp?: number;
  min?: number;
  /** This season so far with any team: games and Game Score a game. */
  soFar?: { gp: number; mpg: number; gs: number };
  /** Game Score a game from here: his projection (or a rookie's slot) updated by soFar. */
  now?: number;
  /** League rank by `now`, among everyone with a projection and the rookies who have played. */
  nowRank?: number;
  /** A public rating from who was on the floor, beside ours (lib/impact.ts). */
  impact?: Impact;
  /** Skills now, in standard deviations from the average rotation player. */
  skills?: Skills;
  /** This season so far, when every game has been with this team. */
  season?: { gp: number; mpg: number; usg?: number; onOff?: number };
  dead: boolean;
}

interface YearsRow {
  name: string;
  team: string;
  years: { season: string; salary: number; status: Exclude<CellStatus, "dead"> }[];
  dead: { season: string; amount: number }[];
  freeAgency: { season: string; type: string } | null;
}

const ROWS_BY_ID = new Map(PLAYER_ROWS.map((r) => [r.id, r]));
/** Ages are as of the latest stats, like the player pages. */
const TODAY = Date.parse(PROFILES_SOURCE.asOf);
const POSITION = new Map<string, { pos: string; age?: number }>();
for (const t of contracts.teams)
  for (const p of t.players)
    POSITION.set(nameKey(p.name), { pos: p.position, age: ageOf(p.birthDate, TODAY) });

function card(
  team: string,
  name: string,
  cells: PlayerCard["years"],
  freeAgency?: PlayerCard["freeAgency"],
): PlayerCard {
  const dead = cells.length > 0 && cells.every((c) => c.status === "dead");
  const id = dead ? undefined : playerIdByName(name);
  const row = id === undefined ? undefined : ROWS_BY_ID.get(id);
  const value = id === undefined ? undefined : playerValue(id);
  const worth = value?.seasons.map((s) => s.value);
  const under = cells.filter((c) => c.status !== "dead");
  const win =
    worth && under.length
      ? tradeWindow(
          SEASONS.map((season, i) => {
            const c = under.find((u) => u.season === season);
            return {
              season,
              worth: worth[i]!,
              salary: c?.salary,
              status: c?.status === "dead" ? undefined : c?.status,
            };
          }),
        )
      : undefined;
  const rookie = dead || row ? undefined : rookiePrior(name, cells);
  const meta = POSITION.get(nameKey(name));
  const seen = dead ? undefined : yearsOf(name);
  const profile = dead ? undefined : id === undefined ? profileByName(name) : profileOf(id);
  const soFar = profile === undefined ? undefined : seasonSoFar(profile);
  const start = row?.gameScore ?? rookie?.gs;
  return {
    key: `${team}:${name}${dead ? ":dead" : ""}`,
    soFar,
    impact: dead ? undefined : impactOf(name, soFar?.mpg),
    now:
      start === undefined || dead
        ? undefined
        : soFar
          ? updatedGs(start, soFar.gs, soFar.gp)
          : start,
    id,
    hasPage: id !== undefined && profileOf(id) !== undefined,
    name,
    team,
    pos: row?.position || meta?.pos || "",
    age: meta?.age ?? row?.age,
    gs: row?.gameScore,
    rookie:
      rookie && soFar
        ? {
            ...rookie,
            valueNow: rookieValueAt(
              rookie.pick,
              updatedGs(rookie.gs, soFar.gs, soFar.gp) - rookie.gs,
            ),
          }
        : rookie,
    low: row?.low,
    high: row?.high,
    rank: row?.rank,
    last: row?.last,
    mpg: row?.mpg,
    pts: row?.pts,
    reb: row?.reb,
    ast: row?.ast,
    salary: cells.find((c) => c.season === SEASONS[0])?.salary ?? 0,
    years: cells,
    worth,
    surplus:
      worth && under.length
        ? under
            // Seven deals run a season past the five we project; pay with no worth beside it
            // would read as a loss.
            .filter((c) => SEASONS.includes(c.season))
            .reduce((a, c) => a + worth[SEASONS.indexOf(c.season)]! - c.salary, 0)
        : undefined,
    window: win && {
      verdict: win.verdict,
      peak: win.peak.season,
      now: win.bySeason[0]?.remaining ?? 0,
    },
    thru: under.at(-1)?.season,
    freeAgency,
    exp: seen?.years,
    min: seen?.minutes,
    skills: dead ? undefined : skillsNow(id, profile),
    season: profile && thisSeason(profile, team),
    dead,
  };
}

/** On/off needs this many minutes both with him and without him to be worth showing. */
const ON_OFF_MINUTES = 400;

/** His numbers with this team this season. Left out if he changed teams: the line mixes both. */
function thisSeason(profile: Profile, team: string): PlayerCard["season"] {
  const l = profile.lines.find(
    (x) => x.type === "regular" && x.season === TARGET_SEASON && x.team === team && x.teams === 1,
  );
  if (!l || !l.gp) return undefined;
  const o = l.onOff;
  return {
    gp: l.gp,
    mpg: l.min / l.gp,
    usg: l.adv.usg,
    onOff:
      o && o.onMin >= ON_OFF_MINUTES && o.offMin >= ON_OFF_MINUTES
        ? (48 * o.onPm) / o.onMin - (48 * o.offPm) / o.offMin
        : undefined,
  };
}

/**
 * A player with no NBA seasons to project from gets the rookie average at his draft slot. The
 * slot comes from the draft data (drafts through last June) or, for this June's picks, from his
 * contract: a rookie-scale deal runs two guaranteed seasons then two team options (Art. VIII
 * §1(a)), and its first-year salary reads back to the slot (rookieScalePick). This June's
 * second-round and undrafted players have no such deal, and get no stand-in.
 */
function rookiePrior(name: string, cells: PlayerCard["years"]): PlayerCard["rookie"] {
  const known = draftSlotByName(name, TARGET_SEASON - 3);
  // Four seasons from this one, the third a team option. The data sometimes lists a 4th-year
  // option as guaranteed already; a second-round deal guarantees the third season instead.
  const shape = cells.map((c) => c.status).join(",");
  const first = cells[0];
  const rookieDeal = first?.season === SEASONS[0] && /^guaranteed,guaranteed,team,\w+$/.test(shape);
  const signed =
    !known && first && rookieDeal ? rookieScalePick(first.salary, 1, LEAGUE_YEARS[0]!) : undefined;
  const slot = known ?? (signed && { year: TARGET_SEASON, pick: signed.pick });
  const gs = slot ? rookieGameScore(slot.pick, TARGET_SEASON) : undefined;
  return slot && gs !== undefined
    ? { ...slot, gs, value: valueAt(slot.pick), from: known ? "draft" : "contract" }
    : undefined;
}

/**
 * What the season forecast counts a player for: his preseason projection, or a rookie's slot
 * average. Not `now`: the forecast learns from team results, and would count this season twice.
 */
export const strengthOf = (c: PlayerCard) => c.gs ?? c.rookie?.gs;

const BOOKS = new Map<string, PlayerCard[]>();
for (const t of NBA_TEAMS) {
  const src = (years.players as YearsRow[]).filter((p) => p.team === t.code);
  const cards = src.map((p) =>
    card(
      t.code,
      p.name,
      p.years.length
        ? p.years.map((y) => ({ ...y }))
        : p.dead.map((d) => ({ season: d.season, salary: d.amount, status: "dead" as const })),
      p.freeAgency ?? undefined,
    ),
  );
  // The two sources spell some names differently ("Ron Holland" / "Ronald Holland II", "Nic" /
  // "Nicolas Claxton", "Bones" / "Nah'Shon Hyland"): same team, same last name and a first name
  // that's a short form of the other is the same player.
  const live = cards.filter((c) => !c.dead).map((c) => nameKey(c.name));
  const have = new Set(live);
  const roster = contracts.teams.find((r) => r.team === t.code)?.players ?? [];
  for (const p of roster)
    if (
      p.standard &&
      p.salary &&
      !have.has(nameKey(p.name)) &&
      !live.some((k) => sameName(k, p.name))
    )
      cards.push(
        card(t.code, p.name, [{ season: SEASONS[0]!, salary: p.salary, status: "guaranteed" }]),
      );
  cards.sort((a, b) => Number(a.dead) - Number(b.dead) || b.salary - a.salary);
  BOOKS.set(t.code, cards);
}

export const ROTATION = 8;

/** Every player card on a team's books, dead money last. */
export const booksOf = (code: string) => BOOKS.get(code) ?? [];

/** The books in the shape the scenario engine takes. */
export const scenarioOf = (cards: PlayerCard[]): ScenarioPlayer[] =>
  cards.map((c) => ({ name: c.key, seasons: c.years }));

export const payrollOf = (cards: PlayerCard[], season = SEASONS[0]!) =>
  cards.reduce((a, c) => a + (c.years.find((y) => y.season === season)?.salary ?? 0), 0);

export interface TeamSummary {
  code: string;
  name: string;
  conference: string;
  division: string;
  payroll: number;
  next: number;
  position: CapPosition;
  strengthRank?: number;
  netRank?: number;
  wins?: number;
  losses?: number;
  surplus: number;
}

export const TEAMS: TeamSummary[] = NBA_TEAMS.map((t) => {
  const cards = booksOf(t.code);
  const payroll = payrollOf(cards);
  const rating = TEAM_ROWS.find((r) => r.abbreviation === t.code);
  return {
    code: t.code,
    name: fullName(t),
    conference: t.conference,
    division: t.division,
    payroll,
    next: payrollOf(cards, SEASONS[1]),
    position: capPosition({ teamSalary: payroll }, LEAGUE_YEARS[0]!),
    strengthRank: rating?.strengthRank,
    netRank: rating?.netRank,
    wins: rating?.lastSeason.wins,
    losses: rating?.lastSeason.losses,
    surplus: cards.reduce((a, c) => a + (dealWorth(c) ?? 0), 0),
  };
});

/** Every player with a projection, on a team's books or not, as cards. */
export const LEAGUE_PLAYERS: PlayerCard[] = (() => {
  const onBooks = new Map<number, PlayerCard>();
  for (const cards of BOOKS.values()) for (const c of cards) if (c.id) onBooks.set(c.id, c);
  return PLAYER_ROWS.map(
    (r) => onBooks.get(r.id) ?? { ...card(r.team || "FA", r.name, []), team: "" },
  );
})();

/** LEAGUE_PLAYERS and the rookies who have played, ranked by current Game Score. */
export const EVERYONE: PlayerCard[] = [
  ...LEAGUE_PLAYERS,
  ...[...BOOKS.values()].flat().filter((c) => c.rookie && c.soFar),
].sort((a, b) => (b.now ?? -Infinity) - (a.now ?? -Infinity));
EVERYONE.forEach((c, i) => {
  if (c.now !== undefined) c.nowRank = i + 1;
});
rankBoth(EVERYONE);

export const cardById = (id: number) => LEAGUE_PLAYERS.find((c) => c.id === id);
