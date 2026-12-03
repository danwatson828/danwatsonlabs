import "server-only";
import y2014 from "../../../data/aco/json/2014.json";
import y2015 from "../../../data/aco/json/2015.json";
import y2016 from "../../../data/aco/json/2016.json";
import y2017 from "../../../data/aco/json/2017.json";
import y2018 from "../../../data/aco/json/2018.json";
import y2019 from "../../../data/aco/json/2019.json";
import y2019A from "../../../data/aco/json/2019A.json";
import y2020 from "../../../data/aco/json/2020.json";
import y2021 from "../../../data/aco/json/2021.json";
import y2022 from "../../../data/aco/json/2022.json";
import y2023 from "../../../data/aco/json/2023.json";
import y2024 from "../../../data/aco/json/2024.json";
import y2025 from "../../../data/aco/json/2025.json";
import models from "../../../data/aco/model_results.json";
import q2022 from "../../../data/aco/json/quality/2022.json";
import q2023 from "../../../data/aco/json/quality/2023.json";
import q2024 from "../../../data/aco/json/quality/2024.json";
import q2025 from "../../../data/aco/json/quality/2025.json";
import measures from "../../../data/aco/json/quality/measures.json";
import { qualityTable, type MeasureInfo, type QualityFile } from "./quality";
import { rowsOf } from "./rows";
import type { AcoYear, ListRow, Year } from "./types";

const FILES: Record<string, unknown> = {
  "2014": y2014,
  "2015": y2015,
  "2016": y2016,
  "2017": y2017,
  "2018": y2018,
  "2019": y2019,
  "2019A": y2019A,
  "2020": y2020,
  "2021": y2021,
  "2022": y2022,
  "2023": y2023,
  "2024": y2024,
  "2025": y2025,
};

const cache = new Map<string, AcoYear[]>();

function load(period: string): AcoYear[] {
  let rows = cache.get(period);
  if (!rows) {
    rows = rowsOf(FILES[period]) as AcoYear[];
    cache.set(period, rows);
  }
  return rows;
}

export const acosIn = (year: Year): AcoYear[] => load(String(year));

export const findAco = (id: string, year: Year): AcoYear | undefined =>
  acosIn(year).find((r) => r.aco_id === id);

export function listRows(year: Year): ListRow[] {
  return acosIn(year).map((r) => ({
    aco_id: r.aco_id,
    aco_name: r.aco_name,
    track: r.track,
    risk_model: r.risk_model,
    revenue_category: r.revenue_category,
    service_area_states: r.service_area_states,
    assigned_beneficiaries: r.assigned_beneficiaries,
    savings_rate: r.savings_rate,
    benchmark_minus_expenditure: r.benchmark_minus_expenditure,
    earned_savings_loss: r.earned_savings_loss,
    quality_score: r.quality_score,
    met_quality_standard: r.met_quality_standard,
  }));
}

/** PY2013 is left out of trends: it covers 12 to 21 months (plan definition 4). */
export function history(id: string): AcoYear[] {
  return Object.keys(FILES)
    .sort()
    .flatMap((period) => load(period).filter((r) => r.aco_id === id));
}

const QUALITY: Record<Year, QualityFile> = {
  2022: q2022 as QualityFile,
  2023: q2023 as QualityFile,
  2024: q2024 as QualityFile,
  2025: q2025 as QualityFile,
};
const MEASURES = measures as Record<string, MeasureInfo>;

export const qualityOf = (id: string, year: Year) => qualityTable(QUALITY[year], id, MEASURES);

export { models, MEASURES };
