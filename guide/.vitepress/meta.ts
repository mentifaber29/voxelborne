// What a search engine or a research tool reads of the site beside its text: a description for every page, its one
// address, the cards of a shared link, the site map, structured data, and a plain list of the pages (llms.txt).
// All of it is made from the pages themselves at the build; no page carries a header of its own, which GitHub would
// show as a table over the text.
import fs from "node:fs";
import path from "node:path";
import type { HeadConfig } from "vitepress";
import { benchmarkDownloads, benchmarkPages } from "./benchmarks";

export const SITE_NAME = "Voxelborne";
/** The first page's title in a list of results, and what every other page's title ends with (":title" is the page's own). */
export const HOME_TITLE_TEMPLATE = ":title: an autonomous LLM agent for Minecraft";
export const HOME_TITLE = HOME_TITLE_TEMPLATE.replace(":title", SITE_NAME);
export const TITLE_TEMPLATE = ":title | Voxelborne, an LLM agent for Minecraft";

const MAX_DESCRIPTION = 200;

/** Markdown as the words a reader sees. */
const plain = (text: string): string => text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[`*]/g, "").replace(/\s+/g, " ").trim();

/** A page's title and its first paragraph, cut after a sentence (or a word) that fits a result's lines. */
export function pageWords(markdown: string): { title: string; description: string } {
  const text = markdown.replace(/\r\n/g, "\n");
  const title = plain(/^# (.+)$/m.exec(text)?.[1] ?? SITE_NAME);
  const first = text
    .slice(text.indexOf("\n", text.indexOf("# ")) + 1)
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .find((block) => /^[A-Za-z0-9*`["]/.test(block) && !/^\*\*[^*]+\*\*$/.test(block));
  const whole = plain(first ?? "");
  if (whole.length <= MAX_DESCRIPTION) return { title, description: whole };
  const cut = whole.slice(0, MAX_DESCRIPTION);
  const sentence = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "));
  return { title, description: sentence > 100 ? cut.slice(0, sentence + 1) : `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:]$/, "")} ...` };
}

/** A page's path on the site, as the site map has it: "benchmarks/index.md" is "benchmarks/". */
export const pagePath = (page: string): string => page.replace(/(^|\/)(?:index|README)\.md$/, "$1").replace(/\.md$/, ".html");

const jsonLd = (value: Record<string, unknown>): HeadConfig => ["script", { type: "application/ld+json" }, JSON.stringify({ "@context": "https://schema.org", ...value }).replace(/</g, "\\u003c")];

/**
 * The head of one page. `site` is the site's own address with a slash at its end, empty where it is not published:
 * nothing that names an address is written then.
 */
export function pageHead(page: string, title: string, description: string, site: string, repo: string): HeadConfig[] {
  const url = `${site}${pagePath(page)}`;
  const head: HeadConfig[] = [
    ["meta", { property: "og:type", content: "website" }],
    ["meta", { property: "og:site_name", content: SITE_NAME }],
    ["meta", { property: "og:title", content: title }],
    ["meta", { property: "og:description", content: description }],
    ["meta", { name: "twitter:card", content: "summary" }]
  ];
  if (!site) return head;
  head.push(["link", { rel: "canonical", href: url }], ["meta", { property: "og:url", content: url }]);
  if (pagePath(page) === "") {
    head.push(jsonLd({
      "@type": "SoftwareSourceCode",
      name: SITE_NAME,
      description,
      url,
      ...(repo ? { codeRepository: repo, license: `${repo}/blob/main/LICENSE` } : {}),
      programmingLanguage: "TypeScript",
      runtimePlatform: "Node.js",
      keywords: ["LLM agent", "autonomous agent", "Mineflayer", "survival", "ender dragon", "benchmark"]
    }));
  }
  // The data as a data set, for the searches that list such: only once there is data.
  const downloads = Object.keys(benchmarkDownloads());
  if (page === "benchmarks/data.md" && downloads.length > 0) {
    const { series } = benchmarkPages();
    const days = series.flatMap((s) => [s.firstDay, s.lastDay]).sort();
    head.push(jsonLd({
      "@type": "Dataset",
      name: "Voxelborne benchmark runs",
      description: `Runs of the Voxelborne LLM agent in Minecraft survival: ${series.reduce((n, s) => n + s.runs.length, 0)} runs in ${series.length} series, with the outcome, milestones, deaths, duration, tokens and world seed of each.`,
      url,
      isAccessibleForFree: true,
      ...(repo ? { license: `${repo}/blob/main/LICENSE` } : {}),
      creator: { "@type": "Organization", name: SITE_NAME, url: site },
      temporalCoverage: `${days[0]}/${days[days.length - 1]}`,
      variableMeasured: ["rate of success", "duration", "milestones reached", "cause of death", "tokens", "cost"],
      distribution: downloads.map((file) => ({ "@type": "DataDownload", encodingFormat: file.endsWith(".csv") ? "text/csv" : "application/json", contentUrl: `${site}${file}` }))
    }));
  }
  return head;
}

/** The files the site has beside its pages: the benchmarks' data, and llms.txt (https://llmstxt.org), the pages in a list. */
export function writeExtraFiles(srcDir: string, outDir: string, pages: readonly string[], site: string): void {
  for (const [file, text] of Object.entries(benchmarkDownloads())) {
    fs.mkdirSync(path.dirname(path.join(outDir, file)), { recursive: true });
    fs.writeFileSync(path.join(outDir, file), text);
  }
  if (!site) return;
  const words = [...pages].sort((a, b) => pagePath(a).localeCompare(pagePath(b))).map((page) => ({ page, ...pageWords(fs.readFileSync(path.join(srcDir, page), "utf8")) }));
  const line = (w: (typeof words)[number]): string => `- [${w.title}](${site}${pagePath(w.page)}): ${w.description}`;
  const home = words.find((w) => pagePath(w.page) === "");
  const benchmarks = words.filter((w) => w.page.startsWith("benchmarks/"));
  const guide = words.filter((w) => w !== home && !benchmarks.includes(w));
  fs.writeFileSync(path.join(outDir, "llms.txt"), [`# ${SITE_NAME}`, "", `> ${home?.description ?? ""}`, "", "## Benchmarks", "", ...benchmarks.map(line), "", "## Guide", "", ...guide.map(line), ""].join("\n"));
}
