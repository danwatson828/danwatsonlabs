import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { expect, test } from "vitest";
import { COLUMNS, rows, type SourceGame } from "./dataset";

const FROM = join(process.cwd(), "../../data/nfl/gamecall/games");
const files = readdirSync(FROM).sort();
const season = (file: string) =>
  JSON.parse(gunzipSync(readFileSync(join(FROM, file))).toString()) as { games: SourceGame[] };
const { through } = JSON.parse(readFileSync(join(FROM, "../coaches/all.json"), "utf8")) as {
  through: number;
};
const NAMES = COLUMNS.map(([name]) => name);
const read = (line: string) =>
  Object.fromEntries(line.split(",").map((v, i) => [NAMES[i], v])) as Record<string, string>;

test("a known call reads from the deciding team's side", () => {
  const game = season("2025.json.gz").games.find((g) => g.id === "2025_01_ARI_NO")!;
  expect(read(rows(game)[0]!)).toMatchObject({
    team: "ARI",
    opponent: "NO",
    at_home: "false",
    favored_by: "6",
    gets_second_half: "false",
    decision: "fourth_down",
    yards_to_go: "22",
    choice: "punt",
    win_go: "63.3",
    win_field_goal: "",
    win_punt: "68.6",
    win_extra_point: "",
    best: "punt",
    label: "clear",
    given_up: "0",
  });
});

test("every row fits the columns, and the choice was one of the options", () => {
  for (const file of [files[0]!, files.at(-1)!])
    for (const line of season(file).games.flatMap(rows)) {
      expect(line).not.toMatch(/["\n]|undefined|NaN/);
      expect(line.split(",")).toHaveLength(NAMES.length);
      const r = read(line);
      expect(r[`win_${r.choice}`]).not.toBe("");
      expect(Number(r.given_up)).toBeGreaterThanOrEqual(0);
    }
});

test("it stops where the site does, and anything about the result stays out", () => {
  expect([...files].sort().at(-1)).toBe(`${through}.json.gz`);
  expect(
    NAMES.filter((n) => /outcome|success|yards_gained|desc|result|play_id|coach/.test(n)),
  ).toEqual([]);
});
