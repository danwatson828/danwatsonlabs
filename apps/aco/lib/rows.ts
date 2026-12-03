/** The JSON files are columnar; turn one into rows. */
export function rowsOf(file: unknown): Record<string, unknown>[] {
  const columns = file as Record<string, unknown[]>;
  const names = Object.keys(columns);
  return (columns.aco_id ?? []).map((_, i) =>
    Object.fromEntries(names.map((name) => [name, columns[name]?.[i] ?? null])),
  );
}
