// The guide as a website (VitePress). The pages are the Markdown files of guide/ and read on GitHub as they are;
// this file only names them in the sidebar.
//
//   cd guide && npm ci
//   npm run dev        the site with live reload at http://localhost:5273
//   npm run build      the static site in .vitepress/dist (fails on a link to a page that does not exist)
//
// Two variables, both set by the workflow that publishes the site (.github/workflows/guide.yml):
//   GUIDE_BASE   the path the site is served under: "/<repository>/" on GitHub Pages, "/" here
//   GUIDE_REPO   the repository's address, for the header's link and "Edit this page"; none here
//
// A page that links into the repository (../README.md) would be a dead link on the site: name such a file in
// code font instead. A new page gets a line in the sidebar below and in the contents of README.md.
import { defineConfig } from "vitepress";

const base = process.env.GUIDE_BASE || "/";
const repo = (process.env.GUIDE_REPO ?? "").replace(/\/+$/, "");

export default defineConfig({
  title: "Voxelborne",
  description: "The guide of Voxelborne, an autonomous LLM agent for Minecraft",
  base,
  lang: "en",
  sitemap: {
    hostname: "https://mentifaber29.github.io/voxelborne/"
  },
  // README.md is what GitHub shows for the directory; on the site it is the first page.
  rewrites: { "README.md": "index.md" },
  themeConfig: {
    nav: [
      { text: "Guide", link: "/getting-started" },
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
