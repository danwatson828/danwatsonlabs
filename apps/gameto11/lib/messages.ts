/** Messages between the app and the simulation worker. */
import type { DataRange, Profile, Why, WinProbability } from "@dwl/gameto11-engine";

export type Stage = "lace" | "stretch" | "shootaround" | "film";

export const STAGES: { id: Stage; label: string; detail: string }[] = [
  { id: "lace", label: "Lacing up", detail: "Loading both players" },
  { id: "stretch", label: "Stretching", detail: "Playing 10,000 games" },
  {
    id: "shootaround",
    label: "Shootaround",
    detail: "Replaying them with one edge evened out at a time",
  },
  { id: "film", label: "Film study", detail: "Replaying them with the uncertain stats redrawn" },
];

export interface SimRequest {
  id: number;
  a: Profile;
  b: Profile;
  seed: number;
}

export type SimMessage =
  | { id: number; type: "progress"; stage: Stage; done: number }
  | { id: number; type: "wp"; wp: WinProbability }
  | { id: number; type: "why"; why: Why }
  | { id: number; type: "range"; range: DataRange };
