import { booksOf, TEAMS } from "@/lib/league";

/**
 * Every team's books as JSON, built once, so the trade builder can load any partner without
 * shipping the whole league inside each page.
 */
export const dynamic = "force-static";

export function GET() {
  return Response.json(Object.fromEntries(TEAMS.map((t) => [t.code, booksOf(t.code)])));
}
