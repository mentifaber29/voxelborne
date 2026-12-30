// The default theme with two additions: the trademark line under every page (the default theme's own footer is not
// shown on a page with a sidebar, which is every page here), and the parts of the Benchmarks pages (bench1, bench3).
// Those registered here are the only tags a page may have, each with a sentence inside for GitHub, which shows that
// and no tag (src/core/guide.test.ts holds the pages to it).
import { h } from "vue";
import type { Theme } from "vitepress";
import DefaultTheme from "vitepress/theme";
import BenchmarkDownloads from "./benchmarks/BenchmarkDownloads.vue";
import BenchmarkFastest from "./benchmarks/BenchmarkFastest.vue";
import BenchmarkFastRuns from "./benchmarks/BenchmarkFastRuns.vue";
import BenchmarkFastTotals from "./benchmarks/BenchmarkFastTotals.vue";
import BenchmarkModels from "./benchmarks/BenchmarkModels.vue";
import BenchmarkOverview from "./benchmarks/BenchmarkOverview.vue";
import BenchmarkSelectedRuns from "./benchmarks/BenchmarkSelectedRuns.vue";
import BenchmarkTotals from "./benchmarks/BenchmarkTotals.vue";
import BenchmarkWholeRuns from "./benchmarks/BenchmarkWholeRuns.vue";
import "./custom.css";

const DISCLAIMER = "NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.";

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    for (const [name, part] of Object.entries({ BenchmarkDownloads, BenchmarkFastest, BenchmarkFastRuns, BenchmarkFastTotals, BenchmarkModels, BenchmarkOverview, BenchmarkSelectedRuns, BenchmarkTotals, BenchmarkWholeRuns })) app.component(name, part);
  },
  Layout: () => h(DefaultTheme.Layout, null, { "doc-after": () => h("p", { class: "trademark-line" }, DISCLAIMER) })
} satisfies Theme;
