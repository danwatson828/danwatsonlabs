import { YEARS, type Year } from "./types";

/** Every screen's address in one place, so a moved page can't leave a dead link behind. */
export const overviewHref = (year: Year) => (year === YEARS[0] ? "/" : `/year/${year}`);
export const acosHref = (year: Year) => (year === YEARS[0] ? "/acos" : `/acos/${year}`);

export const ACO_TABS = [
  { slug: "", label: "Summary" },
  { slug: "peers", label: "Peers and upside" },
  { slug: "payment", label: "Payment" },
  { slug: "quality", label: "Quality" },
  { slug: "area", label: "Its area" },
  { slug: "history", label: "History" },
] as const;
export type AcoTab = (typeof ACO_TABS)[number]["slug"];

export const acoHref = (id: string, year: Year, tab: AcoTab = "") =>
  `/aco/${id}/${year}${tab ? `/${tab}` : ""}`;

export const compareHref = (ids: string[], year: Year) =>
  `/compare?year=${year}${ids.length ? `&ids=${ids.join(",")}` : ""}`;
