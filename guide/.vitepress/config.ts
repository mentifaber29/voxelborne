// The guide as a website (VitePress). The pages are the Markdown files of guide/ and read on GitHub as they are;
// this file only names them in the sidebar.
//
//   cd guide && npm ci
//   npm run dev        the site with live reload at http://localhost:5273
//   npm run build      the static site in .vitepress/dist (fails on a link to a page that does not exist)
//
// Three variables, all set by the workflow that publishes the site (.github/workflows/guide.yml):
//   GUIDE_BASE   the path the site is served under: "/<repository>/" on GitHub Pages, "/" here
//   GUIDE_REPO   the repository's address, for the header's link and "Edit this page"; none here
//   GUIDE_SITE   the site's own address, for the site map, llms.txt and the pages' canonical links; none here
//
// The Benchmarks pages (benchmarks/) draw their figures from the files in benchmarks/data/ (benchmarks.ts and
// theme/benchmarks/); GUIDE_BENCHMARKS names another folder, to look at the pages with other data. Keep that one below
// guide/ (.vitepress/cache/ is git's to ignore): a folder far from it takes VitePress most of a minute to look through.
//
// A page that links into the repository (../README.md) would be a dead link on the site: name such a file in
// code font instead. A new page gets a line in the sidebar below and in the contents of README.md.
import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vitepress";
import { HOME_TITLE, HOME_TITLE_TEMPLATE, pageHead, pagePath, pageWords, SITE_NAME, TITLE_TEMPLATE, writeExtraFiles } from "./meta";

const base = process.env.GUIDE_BASE || "/";
const repo = (process.env.GUIDE_REPO ?? "").replace(/\/+$/, "");
const site = process.env.GUIDE_SITE ? `${process.env.GUIDE_SITE.replace(/\/+$/, "")}/` : "";

export default defineConfig({
  title: SITE_NAME,
  titleTemplate: TITLE_TEMPLATE,
  description: "The guide of Voxelborne, an autonomous LLM agent for Minecraft",
  base,
  lang: "en",
  // README.md is what GitHub shows for the directory; on the site it is the first page.
  rewrites: { "README.md": "index.md" },
  sitemap: { hostname: site || "https://mentifaber29.github.io/voxelborne/" },
  transformPageData(page, { siteConfig }) {
    const file = path.join(siteConfig.srcDir, page.filePath);
    if (!page.filePath || !fs.existsSync(file)) return; // the page for an address that is not there
    const { title, description } = pageWords(fs.readFileSync(file, "utf8"));
    const home = pagePath(page.filePath) === "";
    page.description = description;
    if (home) page.titleTemplate = HOME_TITLE_TEMPLATE;
    (page.frontmatter.head ??= []).push(...pageHead(page.filePath, home ? HOME_TITLE : `${title} | ${SITE_NAME}`, description, site, repo));
  },
  buildEnd: (siteConfig) => writeExtraFiles(siteConfig.srcDir, siteConfig.outDir, siteConfig.pages, site),
  themeConfig: {
    nav: [
      { text: "Guide", link: "/getting-started" },
      { text: "Benchmarks", link: "/benchmarks/", activeMatch: "/benchmarks/" },
      { text: "Reference", link: "/reference/commands" }
    ],
    sidebar: [
      {
        text: "Start",
        items: [
          { text: "Overview", link: "/" },
          { text: "Getting started", link: "/getting-started" },
          { text: "How it works", link: "/how-it-works" }
        ]
      },
      {
        text: "Use",
        items: [
          { text: "Tasks and chat", link: "/tasks-and-chat" },
          { text: "Models and cost", link: "/models-and-cost" },
          { text: "Dashboard", link: "/dashboard" },
          { text: "Worlds and servers", link: "/worlds-and-servers" },
          { text: "Safety", link: "/safety" }
        ]
      },
      {
        text: "Advanced",
        items: [
          { text: "Teams and sub-agents", link: "/teams" },
          { text: "Building", link: "/building" },
          { text: "Evals and replays", link: "/evals" },
          { text: "Runs in the cloud", link: "/cloud" }
        ]
      },
      {
        text: "Benchmarks",
        items: [
          { text: "Results", link: "/benchmarks/" },
          { text: "Whole survival runs", link: "/benchmarks/whole-runs" },
          { text: "Search for a fast run", link: "/benchmarks/fast-runs" },
          { text: "Model comparison", link: "/benchmarks/models" },
          { text: "How it is measured", link: "/benchmarks/method" },
          { text: "Data and evidence", link: "/benchmarks/data" }
        ]
      },
      {
        text: "Reference",
        items: [
          { text: "Commands", link: "/reference/commands" },
          { text: "Settings", link: "/reference/settings" },
          { text: "Files and ports", link: "/reference/files-and-ports" },
          { text: "Troubleshooting", link: "/troubleshooting" }
        ]
      },
      {
        text: "Contribute",
        items: [{ text: "Extending", link: "/extending" }]
      }
    ],
    outline: { level: [2, 3] },
    search: { provider: "local" },
    socialLinks: repo ? [{ icon: "github", link: repo }] : [],
    ...(repo ? { editLink: { pattern: `${repo}/edit/main/guide/:path`, text: "Edit this page" } } : {})
  }
});
