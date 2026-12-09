/**
 * How each cartoon looks: skin tone, hair and extras (data/gameto11/looks.csv, curated for
 * the all-time greats and today's best-known players). Players without a curated look get the neutral tone and a hairstyle picked
 * from their slug, so two players rarely look alike.
 */
import { hashString } from "@dwl/gameto11-engine";

export const HAIRS = [
  "bald",
  "crop",
  "flat-top",
  "mop",
  "afro",
  "braids",
  "dreads",
  "long",
  "side-part",
] as const;
export const HAIR_COLORS = ["black", "brown", "blond", "red"] as const;
export const EXTRAS = [
  "headband",
  "goggles",
  "goatee",
  "mustache",
  "beard",
  "short-shorts",
  "tube-socks",
] as const;

export type Hair = (typeof HAIRS)[number];
export type HairColor = (typeof HAIR_COLORS)[number];
export type Extra = (typeof EXTRAS)[number];

export interface Look {
  /** 1 (light) to 6 (deep); 0 is the neutral default for uncurated players. */
  skin: number;
  hair: Hair;
  hairColor: HairColor;
  extras: Extra[];
  curated: boolean;
}

const is = <T extends string>(list: readonly T[], v: string): v is T =>
  (list as readonly string[]).includes(v);

/** A row of looks.csv (as copied to looks.json), checked. Bad values throw: the file is hand-kept. */
export function toLook(row: Record<string, string>): Look {
  const skin = Number(row.skin);
  const hair = row.hair ?? "";
  const hairColor = row.hair_color ?? "";
  const extras = (row.extra ?? "").split(";").filter(Boolean);
  if (!Number.isInteger(skin) || skin < 1 || skin > 6)
    throw new Error(`${row.slug}: skin ${row.skin}`);
  if (!is(HAIRS, hair)) throw new Error(`${row.slug}: hair ${hair}`);
  if (!is(HAIR_COLORS, hairColor)) throw new Error(`${row.slug}: hair color ${hairColor}`);
  for (const x of extras) if (!is(EXTRAS, x)) throw new Error(`${row.slug}: extra ${x}`);
  return { skin, hair, hairColor, extras: extras as Extra[], curated: true };
}

export function lookFor(slug: string, looks: Readonly<Record<string, Look>>): Look {
  const known = looks[slug];
  if (known) return known;
  const h = hashString(slug);
  const hair: Hair = (["crop", "flat-top", "bald", "crop", "afro"] as const)[h % 5]!;
  return { skin: 0, hair, hairColor: "black", extras: [], curated: false };
}

export const skinVar = (l: Look): string => (l.skin ? `var(--skin-${l.skin})` : "var(--skin)");
export const hairVar = (l: Look): string => `var(--hair-${l.hairColor})`;
