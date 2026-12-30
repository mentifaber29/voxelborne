// The Benchmarks pages' figures: the series of guide/benchmarks/data/, read and reckoned at the site's build by the
// project's own code (src/stats/benchmark.ts), so that a page never holds a figure somebody typed.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { comparisonGroups, isWholeRun, runsCsv, seriesView, type ComparisonGroup, type SeriesView } from "../../src/stats/benchmark";
import { readSeries } from "../../src/stats/benchmarkFiles";

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** GUIDE_BENCHMARKS: another folder of series, to look at the pages with other data than the published. */
export const DATA_DIR = path.resolve(process.env.GUIDE_BENCHMARKS || path.join(HERE, "..", "benchmarks", "data"));

export interface BenchmarkPages {
  series: Array<SeriesView & { wholeRun: boolean }>;
  groups: ComparisonGroup[];
}

export function benchmarkPages(): BenchmarkPages {
  const series = readSeries(DATA_DIR).map((s) => ({ ...seriesView(s), wholeRun: isWholeRun(s.conditions.scenario) }));
  return { series, groups: comparisonGroups(series) };
}

/** What the site offers for download beside its pages: every series as its file has it, and all runs as one table. */
export function benchmarkDownloads(): Record<string, string> {
  const series = readSeries(DATA_DIR);
  if (series.length === 0) return {};
  return { "benchmarks/runs.json": `${JSON.stringify({ series }, null, 1)}\n`, "benchmarks/runs.csv": runsCsv(series.map(seriesView)) };
}
