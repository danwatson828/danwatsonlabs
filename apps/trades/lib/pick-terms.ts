import type { DraftPick, PickTerms } from "@dwl/cba-rules";
import type { PickOutlook } from "@dwl/player-model/draft";

/**
 * Pick terms in plain words, and a team's picks grouped as it would trade them. Client-safe:
 * the trade lab uses the same assets.
 */

export const roundName = (r: number) => (r === 1 ? "first" : "second");

const range = (a: number, b: number, round: number) => {
  const base = round === 1 ? 0 : 30;
  const [x, y] = [a - base, b - base];
  return x === y ? `No. ${x}` : `${x}-${y}`;
};

const placeName = (p: number, n: number) =>
  p === 1 ? "best" : p === n ? "worst" : p === 2 ? "second-best" : `${p}th-best`;

/** One sentence on what a pick's terms do. */
export function describeTerms(p: DraftPick): string {
  const t: PickTerms = p.terms;
  const r = p.round;
  switch (t.type) {
    case "own":
      return `${p.original} keeps it.`;
    case "owed":
      return `Owed to ${t.to}, no protection.`;
    case "frozen":
      return "Frozen: the team went over the second apron, so it can't be traded.";
    case "forfeited":
      return "Forfeited: taken away by the league.";
    case "split": {
      const keep = t.split.find((s) => s.team === p.original);
      const away = t.split.filter((s) => s.team !== p.original);
      const parts = away.map((s) => `${s.team} gets it at ${range(s.from, s.to, r)}`);
      let lead = "";
      if (keep && keep.from === (r === 1 ? 1 : 31)) {
        lead = `Top-${keep.to - (r === 1 ? 0 : 30)} protected: `;
        parts.unshift(`${p.original} keeps it at ${range(keep.from, keep.to, r)}`);
      } else if (!keep && away.length === 1) {
        lead = "";
        parts.push(`${p.original} keeps it otherwise`);
      }
      const roll = t.unlessSettled
        ? " If it doesn't convey, the same terms roll to the next year."
        : "";
      return `${lead}${parts.join("; ")}.${roll}`;
    }
    case "conditional":
      return `Goes to ${t.to} only if ${t.if.on.original}'s ${t.if.on.year} ${roundName(r)} ${t.if.conveyed ? "did" : "didn't"} go to ${t.if.on.to}.`;
    case "swap": {
      const lim =
        t.from !== undefined ? ` (only if ${t.with}'s lands ${range(t.from, t.to!, r)})` : "";
      return `${t.holder} can swap its ${roundName(r)} for ${t.with}'s when ${t.with}'s is better${lim}.`;
    }
    case "pool": {
      const n = t.members.length;
      const teams = t.members
        .map((m) => (m.from !== undefined ? `${m.team} (if ${range(m.from, m.to!, r)})` : m.team))
        .join(", ");
      const who = t.assign.map((a) => `${placeName(a.place, n)} to ${a.team}`).join(", ");
      return `The ${roundName(r)}s of ${teams} are ranked: ${who}.`;
    }
    case "complex":
      return `Terms too tangled to model exactly; valued as if ${t.holder} makes it.`;
  }
}

export interface PickAsset {
  id: string;
  kind: "pick" | "swapRight";
  year: number;
  round: number;
  /** The team whose record sets the slot (for a swap or pool, the first one listed). */
  original: string;
  /** Short name: "2028 first", "2029 LAC first", "2027 first, better of own and BKN's". */
  label: string;
  /** Plain-language terms. */
  terms: string;
  /** The source's terms, as written. */
  source: string;
  /** Expected value to this team: average surplus of the picks it makes. */
  value: number;
  /** Expected number of picks it makes from this asset. */
  p: number;
  expectedSlot: number;
  /** Certain to give this team a pick (counts for the Stepien rule). */
  sure: boolean;
  /** Why it can't be traded, if it can't. */
  blocked: string | null;
  /** The team's own pick, unencumbered: protection or a swap can be put on it in a trade. */
  open: boolean;
  /** Terms the model doesn't capture exactly. */
  rough: boolean;
}

const short = (y: number, r: number) => `${y} ${roundName(r)}`;

/**
 * Group picks into tradable assets for each team. A swap is one asset for each side (the better
 * or worse of two picks), a pool one asset for each team that gets places, everything else one
 * asset per pick. Values come from the simulation: the average surplus of what the team makes.
 */
export function assetsFor(
  picks: DraftPick[],
  outlook: (p: DraftPick) => PickOutlook,
  teams: string[],
): Record<string, PickAsset[]> {
  const out: Record<string, PickAsset[]> = Object.fromEntries(teams.map((t) => [t, []]));
  const done = new Set<string>();
  for (const p of picks) {
    const t = p.terms;
    const o = outlook(p);
    const base = { year: p.year, round: p.round, source: p.text, rough: t.type === "complex" };
    if (t.type === "swap") {
      const gid = `swap-${p.year}-${p.round}-${t.holder}-${t.with}`;
      if (done.has(gid)) continue;
      done.add(gid);
      const pair = picks.filter(
        (x) =>
          x.year === p.year &&
          x.round === p.round &&
          (x.original === t.holder || x.original === t.with) &&
          x.terms.type === "swap",
      );
      const outs = pair.map(outlook);
      for (const team of [t.holder, t.with]) {
        const hs = outs.flatMap((x) => x.holders.filter((h) => h.team === team));
        const value = hs.reduce((s, h) => s + h.value, 0);
        const better = team === t.holder;
        const other = better ? t.with : t.holder;
        out[team]?.push({
          ...base,
          id: `${gid}-${team}`,
          kind: "pick",
          original: team,
          label: `${short(p.year, p.round)}, ${better ? "better" : "worse"} of own and ${other}'s`,
          terms: describeTerms(p),
          value,
          p: hs.reduce((s, h) => s + h.p, 0),
          expectedSlot: avgSlot(outs, team),
          sure: true,
          blocked: null,
          open: false,
        });
      }
      continue;
    }
    if (t.type === "pool") {
      if (done.has(t.pool)) continue;
      done.add(t.pool);
      const group = picks.filter((x) => x.terms.type === "pool" && x.terms.pool === t.pool);
      const outs = group.map(outlook);
      const unranged = t.members.filter((m) => m.from === undefined).length;
      const teamsIn = [...new Set(t.assign.map((a) => a.team))];
      for (const team of teamsIn) {
        const places = t.assign.filter((a) => a.team === team).map((a) => a.place);
        const hs = outs.flatMap((x) => x.holders.filter((h) => h.team === team));
        if (!hs.length) continue;
        const n = t.members.length;
        const what = places.map((pl) => placeName(pl, n)).join(" and ");
        out[team]?.push({
          ...base,
          id: `${t.pool}-${team}`,
          kind: "pick",
          original: t.members[0]!.team,
          label: `${short(p.year, p.round)}${places.length > 1 ? "s" : ""}: ${what} of ${t.members.map((m) => m.team).join("/")}`,
          terms: describeTerms(p),
          value: hs.reduce((s, h) => s + h.value, 0),
          p: hs.reduce((s, h) => s + h.p, 0),
          expectedSlot: avgSlot(outs, team),
          sure: Math.min(...places) <= unranged,
          blocked: null,
          open: false,
        });
      }
      continue;
    }
    for (const h of o.holders) {
      const mine = h.team === p.original;
      if (h.p === 0) continue;
      const note =
        t.type === "complex"
          ? " (tangled terms)"
          : t.type === "split" || t.type === "conditional"
            ? " (protected)"
            : t.type === "frozen"
              ? " (frozen)"
              : "";
      const label = mine
        ? `${short(p.year, p.round)}${note}`
        : `${p.year} ${p.original} ${roundName(p.round)}${note}`;
      out[h.team]?.push({
        ...base,
        id: `${p.year}-${p.round}-${p.original}-${h.team}`,
        kind: "pick",
        original: p.original,
        label,
        terms: describeTerms(p),
        value: h.value,
        p: h.p,
        expectedSlot: o.expectedSlot,
        sure: t.type === "own" || t.type === "frozen" || t.type === "owed",
        blocked:
          t.type === "frozen" && mine
            ? "Frozen: over the second apron, so this first can't be traded (CBA Art. VII §2(f))."
            : null,
        open: mine && t.type === "own",
      });
    }
  }
  for (const list of Object.values(out))
    list.sort((a, b) => a.year - b.year || a.round - b.round || b.value - a.value);
  return out;
}

function avgSlot(outs: PickOutlook[], team: string) {
  let w = 0;
  let s = 0;
  for (const o of outs) {
    const h = o.holders.find((x) => x.team === team);
    if (!h) continue;
    w += h.p;
    s += h.p * o.expectedSlot;
  }
  return w ? s / w : 0;
}
