import { median } from "./peers";

export interface MeasureInfo {
  name: string;
  lower_is_better: boolean;
  unit: "rate" | "percent_or_score";
}
/** Columnar, one column per measure and collection type, as in data/aco/json/quality. */
export type QualityFile = { aco_id: string[] } & Record<string, (string | number | null)[]>;

const COLLECTION: Record<string, string> = {
  WI: "Web Interface",
  eCQM: "eCQM",
  MIPSCQM: "MIPS CQM",
  MedicareCQM: "Medicare CQM",
};

/** "QualityID_001_WI" is measure QualityID_001, reported through the Web Interface. */
export function splitColumn(column: string): { measure: string; collection: string | null } {
  const tail = column.split("_").at(-1)!;
  return tail in COLLECTION
    ? { measure: column.slice(0, -tail.length - 1), collection: COLLECTION[tail]! }
    : { measure: column, collection: null };
}

export interface QualityRow {
  column: string;
  name: string;
  collection: string | null;
  lowerIsBetter: boolean;
  unit: MeasureInfo["unit"];
  value: number;
  median: number;
  reporting: number;
  better: boolean | null;
}

/** One ACO's measures against every ACO reporting the same way that year. Missing ones are left out. */
export function qualityTable(
  file: QualityFile,
  id: string,
  info: Record<string, MeasureInfo>,
): QualityRow[] {
  const i = file.aco_id.indexOf(id);
  if (i < 0) return [];
  return Object.keys(file)
    .filter((c) => c !== "aco_id")
    .flatMap((column) => {
      const value = file[column]![i];
      if (typeof value !== "number") return [];
      const all = file[column]!.filter((v): v is number => typeof v === "number");
      const { measure, collection } = splitColumn(column);
      const m = info[measure]!;
      const mid = median(all)!;
      return [
        {
          column,
          name: m.name,
          collection,
          lowerIsBetter: m.lower_is_better,
          unit: m.unit,
          value,
          median: mid,
          reporting: all.length,
          better: value === mid ? null : value > mid !== m.lower_is_better,
        },
      ];
    });
}
