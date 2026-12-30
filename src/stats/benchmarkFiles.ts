// bench1 (docs/phases/bench1.md): the published series as files. The guide's site reads them with this at its build
// (guide/.vitepress/benchmarks.ts), where only the site's own packages are installed: nothing here or in what it
// imports may need one of the root's.
import fs from "node:fs";
import path from "node:path";
import { seriesProblems, type BenchmarkSeries } from "./benchmark";

/** Where the series lie, below the repository's root. */
export const SERIES_DIR = path.join("guide", "benchmarks", "data");

/** Every series of a folder, in the order of their files' names; a file that is none is an error, never left out. */
export function readSeries(dir: string): BenchmarkSeries[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => readSeriesFile(path.join(dir, name)));
}

export function readSeriesFile(file: string): BenchmarkSeries {
  const value: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
  const problems = seriesProblems(value);
  const series = value as BenchmarkSeries;
  if (problems.length === 0 && `${series.id}.json` !== path.basename(file)) problems.push(`series.id: "${series.id}" is not the file's name`);
  if (problems.length > 0) throw new Error(`${file} is no benchmark series:\n${problems.slice(0, 20).map((p) => `  ${p}`).join("\n")}`);
  return series;
}
