import type { NextRequest } from "next/server";
import { ED_COST, findAco, GROSS_MODELS } from "@/lib/data";
import { scenarioReply } from "@/lib/scenario";

/** Read-only: one ACO, one year and some levers in, the payment engine's result out (ADR-004). */
export function GET(request: NextRequest) {
  const { status, body } = scenarioReply(request.nextUrl.searchParams, {
    find: findAco,
    ed: ED_COST,
    observed: GROSS_MODELS,
  });
  // The data only changes with a deploy, which clears the CDN.
  const cache = status === 200 ? "public, s-maxage=86400" : "no-store";
  return Response.json(body, { status, headers: { "Cache-Control": cache } });
}
