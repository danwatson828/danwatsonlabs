import "server-only";
import { addDays } from "@dwl/cba-rules";
import current from "../../../data/nba/season_games.json";

/** The first day with no results in the data: the server's "today". Browsers use their own. */
export const DATA_TODAY = addDays(current.asOf, 1);
