/** Years in order, with three or more in a row joined: [2027, 2028, 2029, 2031] → ["2027–2029", "2031"]. */
export function yearRuns(years: readonly number[]): string[] {
  const runs: number[][] = [];
  for (const y of years) {
    const last = runs.at(-1);
    if (last && last.at(-1) === y - 1) last.push(y);
    else runs.push([y]);
  }
  return runs.flatMap((r) => (r.length > 2 ? [`${r[0]}–${r.at(-1)}`] : r.map(String)));
}
