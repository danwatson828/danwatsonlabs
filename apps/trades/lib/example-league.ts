import type { TradedPlayer } from "@dwl/cba-rules";

/**
 * Example data. The teams and players are fictional, made up to show how the rules work.
 * Salaries are 2026-27. Team Salary is used for Apron Team Salary here.
 */
export interface ExampleTeam {
  code: string;
  name: string;
  /** Plain words on where the team sits, shown under its name. */
  note: string;
  teamSalary: number;
  usedTaxpayerMle?: boolean;
  hardCappedAt?: "first" | "second";
  rosterSize: number;
  /** The players offered in trades; the rest of the roster isn't listed. */
  players: (TradedPlayer & { position: string; note?: string })[];
}

export const EXAMPLE_TEAMS: ExampleTeam[] = [
  {
    code: "EXA",
    name: "Example Team A",
    note: "Over the tax, under the first apron",
    teamSalary: 203_500_000,
    rosterSize: 15,
    players: [
      { name: "Avery Example", position: "G", salary: 34_000_000 },
      { name: "Blake Sample", position: "F", salary: 18_500_000 },
      {
        name: "Casey Placeholder",
        position: "C",
        salary: 9_200_000,
        signing: { date: "2026-07-08", kind: "free_agent" },
        note: "Signed as a free agent July 8",
      },
      {
        name: "Devon Testcase",
        position: "G",
        salary: 6_000_000,
        acquiredViaExceptionOn: "2026-11-20",
        note: "Traded for with an exception Nov 20",
      },
      { name: "Emery Mockup", position: "F", salary: 2_300_000, minimumTradedPlayer: true },
    ],
  },
  {
    code: "EXB",
    name: "Example Team B",
    note: "Over the first apron, hard-capped at the second",
    teamSalary: 214_000_000,
    hardCappedAt: "second",
    rosterSize: 15,
    players: [
      { name: "Finley Draft", position: "F", salary: 41_000_000 },
      { name: "Gray Fixture", position: "G", salary: 22_000_000 },
      {
        name: "Harper Stub",
        position: "C",
        salary: 12_000_000,
        contract: { oneYear: true, wouldHaveBirdRights: true },
        note: "One-year deal; would have Bird rights",
      },
      { name: "Indy Mock", position: "G", salary: 7_500_000 },
      {
        name: "Jordan Rookie",
        position: "F",
        salary: 3_100_000,
        signing: { date: "2026-07-10", kind: "draft_rookie" },
        note: "First-round pick, signed July 10",
      },
    ],
  },
  {
    code: "EXC",
    name: "Example Team C",
    note: "Under the cap, with room",
    teamSalary: 152_000_000,
    rosterSize: 14,
    players: [
      { name: "Kai Sandbox", position: "G", salary: 28_000_000 },
      { name: "Logan Dummy", position: "F", salary: 15_000_000 },
      { name: "Morgan Sketch", position: "C", salary: 8_000_000 },
      { name: "Noel Draftboard", position: "G", salary: 4_500_000 },
    ],
  },
];
