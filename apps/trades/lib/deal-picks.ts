import { checkStepien, type Holding, type StepienVerdict } from "@dwl/cba-rules";
import { protectedValue, swapValue } from "@dwl/player-model/draft";
import type { PickAsset } from "@/lib/pick-terms";

/**
 * Draft picks in the trade lab: what `/picks` sends, how a pick sits in the URL, what it's worth
 * with the terms put on it, and the Stepien rule before and after. Pricing comes from
 * player-model and the rule from cba-rules; this only maps the deal onto them. Client-safe.
 */

export interface PicksData {
  years: number[];
  /** Value of each slot, 1-60. */
  curve: number[];
  /** odds[team][year] = [round 1, round 2] chance of each slot for that team's own pick. */
  odds: Record<string, Record<number, [number[], number[]]>>;
  teams: Record<string, { assets: PickAsset[]; holdings: Holding[] }>;
}

export type DealTerms = { kind: "plain" } | { kind: "protect"; top: number } | { kind: "swap" };

/** Protection a seller can put on its own first, in the menus. */
export const PROTECTIONS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20];

const PREFIX = "pk:";
export const isPickKey = (k: string) => k.startsWith(PREFIX);

/** URL form: `pk:<asset id>`, plus `~t4` for top-4 protection or `~sw` for a swap instead. */
export function pickKey(id: string, terms: DealTerms = { kind: "plain" }) {
  const suffix =
    terms.kind === "protect" && terms.top > 0
      ? `~t${terms.top}`
      : terms.kind === "swap"
        ? "~sw"
        : "";
  return `${PREFIX}${id}${suffix}`;
}

export function parsePickKey(k: string): { id: string; terms: DealTerms } | null {
  if (!isPickKey(k)) return null;
  const [id, t] = k.slice(PREFIX.length).split("~");
  if (!id) return null;
  if (t === "sw") return { id, terms: { kind: "swap" } };
  const top = t?.startsWith("t") ? Number(t.slice(1)) : 0;
  return { id, terms: top > 0 && top < 30 ? { kind: "protect", top } : { kind: "plain" } };
}

export interface DealPick {
  key: string;
  asset: PickAsset;
  from: string;
  to: string;
  terms: DealTerms;
  /** What the receiving team expects to get, in pick value. */
  value: number;
  /** Chance it actually conveys (or, for a swap, that the swap happens). */
  conveys: number;
  /** Short label with the terms. */
  label: string;
}

/** Can `to` be offered a swap on this pick: the seller's own first, and `to` holds its own. */
export function canSwap(a: PickAsset, to: string, data: PicksData) {
  return (
    a.open &&
    a.round === 1 &&
    (data.teams[to]?.assets ?? []).some(
      (b) => b.open && b.year === a.year && b.round === 1 && b.original === to,
    )
  );
}

/** The picks in one direction of a deal, priced with their terms. Unknown or blocked ids drop. */
export function dealPicks(keys: string[], from: string, to: string, data: PicksData): DealPick[] {
  const assets = data.teams[from]?.assets ?? [];
  const v = (slot: number) => data.curve[slot - 1] ?? 0;
  return keys.flatMap((key): DealPick[] => {
    const k = parsePickKey(key);
    const asset = k && assets.find((a) => a.id === k.id);
    if (!k || !asset || asset.blocked || asset.p === 0) return [];
    const own = data.odds[from]?.[asset.year]?.[0] ?? [];
    let terms = k.terms;
    if (terms.kind !== "plain" && !(asset.open && asset.round === 1)) terms = { kind: "plain" };
    if (terms.kind === "swap" && !canSwap(asset, to, data)) terms = { kind: "plain" };
    if (terms.kind === "protect") {
      const pv = protectedValue(own, v, terms.top);
      return [
        {
          key,
          asset,
          from,
          to,
          terms,
          value: pv.buyer,
          conveys: pv.conveys,
          label: `${asset.year} ${from} first, top-${terms.top} protected`,
        },
      ];
    }
    if (terms.kind === "swap") {
      const sv = swapValue(data.odds[to]?.[asset.year]?.[0] ?? [], own, v);
      return [
        {
          key,
          asset,
          from,
          to,
          terms,
          value: sv.gain,
          conveys: sv.chance,
          label: `${asset.year} swap: ${to} gets the better of the two firsts`,
        },
      ];
    }
    // "2027 first" is the seller's own: name the team, since the buyer sees it too.
    const round = asset.round === 1 ? "first" : "second";
    const plain = `${asset.year} ${round}`;
    const label =
      asset.original === from && asset.label.startsWith(plain)
        ? asset.label.replace(plain, `${asset.year} ${from} ${round}`)
        : asset.label;
    return [{ key, asset, from, to, terms, value: asset.value, conveys: asset.p, label }];
  });
}

const hold = (a: PickAsset, sure = a.sure): Holding => ({
  year: a.year,
  round: a.round,
  original: a.original,
  sure,
});

/**
 * The Stepien rule for one team, before and after the deal. A protected pick may stay or go, so
 * it's sure for neither side; a swap leaves both teams a first in that draft.
 */
export function stepienFor(
  team: string,
  sent: DealPick[],
  got: DealPick[],
  data: PicksData,
): StepienVerdict {
  const assets = data.teams[team]?.assets ?? [];
  const gone = new Set(sent.filter((d) => d.terms.kind !== "swap").map((d) => d.asset.id));
  const before = assets.map((a) => hold(a));
  const after = [
    ...assets.filter((a) => !gone.has(a.id)).map((a) => hold(a)),
    ...sent.filter((d) => d.terms.kind === "protect").map((d) => hold(d.asset, false)),
    ...got
      .filter((d) => d.terms.kind !== "swap")
      .map((d) => hold(d.asset, d.terms.kind === "protect" ? false : d.asset.sure)),
  ];
  return checkStepien(before, after, data.years);
}
