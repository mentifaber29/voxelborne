// VitePress runs this at the build and gives the pages its result as plain data.
import path from "node:path";
import { benchmarkPages, DATA_DIR, type BenchmarkPages } from "../../benchmarks";

declare const data: BenchmarkPages;
export { data };
export type PageSeries = BenchmarkPages["series"][number];

export default {
  watch: [path.join(DATA_DIR, "*.json").replace(/\\/g, "/")],
  load: (): BenchmarkPages => benchmarkPages()
};
