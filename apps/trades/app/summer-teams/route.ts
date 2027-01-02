import { summerTeams } from "@/lib/summer";

/** Every team's players under contract next season, for trades in the summer planner. */
export const dynamic = "force-static";

export function GET() {
  return Response.json(summerTeams());
}
