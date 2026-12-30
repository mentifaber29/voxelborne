// doc1: the guide (guide/, the pages for users) held to the code it describes. A page that names a
// command the package does not have, a setting the code does not read, or a place in another
// page that is not there, is wrong without anything failing; these tests fail instead.
// A copy of the code without the guide (the box's image) has nothing to hold: the tests are skipped.
//
// env1 (the owner, 2026-12-18: .env is to hold no long list of settings; a setting is a default in the code). Until
// then .env.example named every setting with a long comment, about a hundred, and doc1's first test kept that list
// and the Settings page's the same. Now .env.example is what a start needs set and nothing else, and the Settings
// page is the one full list: the test holds the example to its few lines and the page's rows to the code.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { DEFAULT_BOT_NAME } from "../brain/spawn/settings";
import { poolServer } from "../server/pool";

const ROOT = path.resolve(__dirname, "..", "..");
const GUIDE = path.join(ROOT, "guide");
const skip = fs.existsSync(path.join(GUIDE, "README.md")) ? false : "no guide/ in this copy of the code";

/** The guide's pages, as paths from guide/ with forward slashes ("reference/settings.md"). */
function pages(dir = GUIDE, prefix = ""): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    if (entry.isDirectory()) out.push(...pages(path.join(dir, entry.name), `${prefix}${entry.name}/`));
    else if (entry.name.endsWith(".md")) out.push(`${prefix}${entry.name}`);
  }
  return out.sort();
}

// A Windows checkout with Git's usual setting (core.autocrlf) has the pages with CRLF; the needles below are written with "\n".
const read = (page: string): string => fs.readFileSync(path.join(GUIDE, page), "utf8").replace(/\r\n/g, "\n");

/** A page's lines outside its fenced code blocks: a heading or a link in an example is neither. */
function prose(text: string): string[] {
  const out: string[] = [];
  let fence: string | null = null;
  for (const line of text.split(/\r?\n/)) {
    const mark = /^(`{3,}|~{3,})/.exec(line.trim());
    if (mark) {
      if (fence === null) fence = mark[1];
      else if (mark[1][0] === fence[0] && mark[1].length >= fence.length && line.trim() === mark[1]) fence = null;
      continue;
    }
    if (fence === null) out.push(line);
  }
  return out;
}

/** A heading's words as a reader sees them: no code marks, no emphasis, a link as its text. */
const plain = (heading: string): string => heading.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[`*]/g, "").trim();

/** The anchor GitHub gives a heading. */
const githubSlug = (heading: string): string => plain(heading).toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");

/** The anchor the site gives it (VitePress's own rule, @mdit-vue/shared slugify). */
const siteSlug = (heading: string): string =>
  plain(heading)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[\u0000-\u001f]/g, "")
    .replace(/[\s~`!@#$%^&*()\-_+=[\]{}|\\;:"'“”‘’<>,.?/]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^(\d)/, "_$1")
    .toLowerCase();

const headings = (page: string): string[] => prose(read(page)).flatMap((line) => (/^#{1,6}\s+(.+?)\s*$/.exec(line) ?? []).slice(1));

/** The settings the Settings page has a row for. */
const settingsOnPage = (): Set<string> => new Set([...read("reference/settings.md").matchAll(/^\| `([A-Z][A-Z0-9_]*)` \|/gm)].map((m) => m[1]));

/**
 * env1: the lines of .env.example, set or behind a `#`. What a start needs set: who answers the model calls, with
 * the key and the model, and the two lines the project's own server does not start without. A new setting is not
 * added here: it gets a default in the code and a row on the Settings page (AGENTS.md section 11, "A setting").
 */
const START_LINES = ["BRAIN_PROVIDER", "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "GEMINI_API_KEY", "OPENROUTER_API_KEY", "BRAIN_BASE_URL", "BRAIN_API_KEY", "BRAIN_MODEL", "MC_EULA", "RCON_PASSWORD"];

test("env1: .env.example holds what a start needs set and nothing else, and the Settings page has each of its lines", { skip }, () => {
  const inExample = [...fs.readFileSync(path.join(ROOT, ".env.example"), "utf8").matchAll(/^#?([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]);
  assert.deepEqual([...inExample].sort(), [...START_LINES].sort(), ".env.example is no list of settings: a setting has its default in the code and its row on guide/reference/settings.md");
  const onPage = settingsOnPage();
  assert.deepEqual(inExample.filter((name) => !onPage.has(name)), [], "in .env.example and not on guide/reference/settings.md");
});

/** Every file of the code that can read a setting: the TypeScript without its tests, and the two compose files. */
function codeText(): string {
  const parts: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.name.endsWith(".ts") && !/\.(test|itest|series)\.ts$/.test(entry.name)) parts.push(fs.readFileSync(file, "utf8"));
    }
  };
  walk(path.join(ROOT, "src"));
  for (const file of ["compose.yaml", "compose.agent.yaml"]) parts.push(fs.readFileSync(path.join(ROOT, file), "utf8"));
  return parts.join("\n");
}

test("env1: every setting the Settings page lists is one the code reads", { skip }, () => {
  const onPage = settingsOnPage();
  assert.ok(onPage.size > 50, "the page's rows were read");
  // The page is the one list of the settings since env1, so a row whose variable is gone from the code would send
  // a reader to a setting that does nothing. A name counts as read where the code or a compose file has it at all.
  const named = new Set(codeText().match(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g) ?? []);
  assert.deepEqual([...onPage].filter((name) => !named.has(name)).sort(), [], "on guide/reference/settings.md and nowhere in the code");
});

test("doc1: every npm script the guide names exists", { skip }, () => {
  const scripts = (file: string): string[] => Object.keys((JSON.parse(fs.readFileSync(file, "utf8")) as { scripts?: Record<string, string> }).scripts ?? {});
  // The guide's own package has the site's scripts (dev, build, preview), which its pages name too.
  const known = new Set([...scripts(path.join(ROOT, "package.json")), ...scripts(path.join(GUIDE, "package.json"))]);
  const unknown: string[] = [];
  let named = 0;
  for (const page of pages()) {
    for (const m of read(page).matchAll(/\bnpm run ([a-z][a-z0-9:-]*)/g)) {
      named++;
      if (!known.has(m[1])) unknown.push(`${page}: npm run ${m[1]}`);
    }
  }
  assert.ok(named > 50, "the pages were read");
  assert.deepEqual(unknown, []);
});

test("doc1: every page is in the sidebar and in the contents", { skip }, () => {
  const config = fs.readFileSync(path.join(GUIDE, ".vitepress", "config.ts"), "utf8");
  const contents = read("README.md");
  for (const page of pages()) {
    if (page === "README.md") continue;
    // bench1: a directory's index.md is the page of the directory itself, as the site serves it.
    const route = `/${page.replace(/(^|\/)index\.md$/, "$1").replace(/\.md$/, "")}`;
    assert.ok(config.includes(`link: "${route}"`), `${page} has no line in the sidebar (guide/.vitepress/config.ts)`);
    assert.ok(contents.includes(`](./${page})`), `${page} is not in the contents of guide/README.md`);
  }
});

/**
 * bench1: the tags a page may have: the parts of the Benchmarks pages, as the site's theme registers them. GitHub drops
 * such a tag and shows the sentence inside it, the site draws the part in its place.
 */
const siteParts = (): string[] => [...fs.readFileSync(path.join(GUIDE, ".vitepress", "theme", "index.ts"), "utf8").matchAll(/^import (Benchmark\w+) from /gm)].map((m) => m[1]);

test("bench1: each part of the site stands on a line of its own, with a sentence for GitHub inside", { skip }, () => {
  const parts = siteParts();
  assert.ok(parts.length > 0, "the theme's parts were read");
  const used = new Set<string>();
  for (const page of pages()) {
    for (const line of prose(read(page))) {
      if (!/<\/?Benchmark/.test(line.replace(/(`+).*?\1/g, ""))) continue;
      const m = /^<(\w+)>([^<>]{20,})<\/\1>$/.exec(line);
      assert.ok(m && parts.includes(m[1]), `${page}: ${line}`);
      used.add(m[1]);
    }
  }
  assert.deepEqual([...used].sort(), [...parts].sort(), "every part the theme registers is on a page");
});

test("doc1: no page has a tag the site would read as HTML", { skip }, () => {
  // The site's renderer takes a line that begins with a tag for a block of HTML (a component), even inside a
  // code span that began on the line before, and a tag outside a code span is HTML to it too. Its build then
  // fails ("Element is missing end tag") while GitHub shows the page as meant: `--cancel` at a line's end and
  // `<n>` at the next line's start did that. A code span therefore stays on one line.
  const atStart = /^[\s>]*(?:(?:[-*+]|\d+[.)])\s+)?<\/?[A-Za-z][A-Za-z0-9-]*(?:\s|\/?>|$)/;
  const tag = /<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^<>]*)?\/?>/g; // not <http://...>: a colon follows its name
  const found: string[] = [];
  const part = new RegExp(`</?(?:${siteParts().join("|")})>`, "g");
  for (const page of pages()) {
    const lines = prose(read(page)).map((line) => line.replace(part, ""));
    for (const line of lines) {
      if (atStart.test(line)) found.push(`${page}: a line begins with a tag: ${line.trim().slice(0, 70)}`);
      if ((line.match(/`/g) ?? []).length % 2 === 1) found.push(`${page}: a code span goes over the line's end: ${line.trim().slice(0, 70)}`);
      for (const m of line.replace(/(`+).*?\1/g, "").matchAll(tag)) found.push(`${page}: a tag outside a code span: ${m[0]}`);
    }
  }
  assert.deepEqual(found, []);
});

test("doc1: the pages' links lead to pages and headings that are there, on GitHub and on the site", { skip }, () => {
  const all = new Set(pages());
  const broken: string[] = [];
  let links = 0;
  for (const page of all) {
    for (const line of prose(read(page))) {
      for (const m of line.matchAll(/\]\(([^)\s]+)\)/g)) {
        const target = m[1];
        if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue; // another site
        links++;
        const [file, anchor] = target.split("#") as [string, string | undefined];
        const to = file === "" ? page : path.posix.normalize(path.posix.join(path.posix.dirname(page), file));
        // A file outside guide/ would be a dead link on the site: such files are named, not linked.
        if (to.startsWith("..") || !all.has(to)) {
          broken.push(`${page}: ${target} is no page of the guide`);
          continue;
        }
        if (anchor === undefined) continue;
        // One heading has to give this anchor by both rules, or the link works in one place only.
        const found = headings(to).some((heading) => githubSlug(heading) === anchor && siteSlug(heading) === anchor);
        if (!found) broken.push(`${page}: ${target} names no heading of ${to} (as GitHub and the site both write it)`);
      }
    }
  }
  assert.ok(links > 50, "the pages were read");
  assert.deepEqual(broken, []);
});

// toby1: the agent of a first start has a name, and six places say it to a user. They follow the code's.
// env1: .env.example was a seventh and names no bot any more: the name is the code's default.
test("toby1: the README, the guide and the map name the agent of a first start as the code does", { skip }, () => {
  const name = DEFAULT_BOT_NAME;
  const file = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), "utf8");
  assert.doesNotMatch(file(".env.example"), /^#?MC_USERNAME=/m, ".env.example names no bot: the name is the code's default");
  assert.ok(file("README.md").includes(`The agent joins as \`${name}\``), "README.md");
  // lan2: the place a first start joins is the user's singleplayer world, so the sentence says "your world".
  assert.ok(read("getting-started.md").includes(`It joins your world as \`${name}\``), "guide/getting-started.md");
  assert.match(read("reference/settings.md"), new RegExp(`^\\| \`MC_USERNAME\` \\| \`${name}\` \\|`, "m"), "guide/reference/settings.md");
  assert.ok(read("troubleshooting.md").includes(`/msg ${name} ...`), "guide/troubleshooting.md");
  assert.match(file("AGENTS.md"), new RegExp(`^\\| \`MC_USERNAME\` \\| ${name} \\|`, "m"), "AGENTS.md");
  assert.ok(file("profiles/README.md").replace(/\s+/g, " ").includes(`\`${name}\` is the agent of \`npm run agent\``), "profiles/README.md");
});

// lan2: the usual place of a first start is a singleplayer world, opened to LAN at the port `npm run up` looks at
// (src/server/ensureServer.ts). The port is typed into the game by hand, so a page that names another one sends its
// reader to a start that finds nothing. The pages follow the pool's numbers, by which `--server <n>` chooses the port;
// and the heading the start's own refusal sends a reader to is there. What the pages say of the game itself (the
// buttons of "Open to LAN") no test can hold: no file of the game is in the repository.
test("lan2: the port the guide has a player open a world at is the one the start looks at", { skip }, () => {
  const first = poolServer(1).gamePort;
  const second = poolServer(2).gamePort;
  for (const page of ["getting-started.md", "worlds-and-servers.md"]) {
    assert.ok(read(page).includes(`Type \`${first}\` into **Port Number**`), `${page} has the player type ${first}`);
  }
  assert.ok(fs.readFileSync(path.join(ROOT, "README.md"), "utf8").includes(`type \`${first}\` into **Port Number**`), "README.md");
  assert.ok(read("getting-started.md").includes(`**It looks for your world** at port ${first}`), "Getting started says where the start looks");
  // The second port, for a world beside the project's own server: the page, the commands and the troubleshooting say the same.
  const beside = `\`npm run up -- --server 2\``;
  assert.ok(read("worlds-and-servers.md").includes(`open the world at \`${second}\` and start the agent with\n${beside}`), "Worlds and servers");
  assert.ok(read("troubleshooting.md").includes(`open the world at \`${second}\` and start the agent with\n${beside}`), "Troubleshooting");
  assert.ok(read("reference/commands.md").includes(`| ${beside} | At port ${second} instead of ${first}:`), "Commands");
  assert.ok(read("reference/settings.md").includes(`1 is port ${first}, 2 is ${second}`), "Settings");
  // The start's line for a server it starts itself names this page; its section about the world is there.
  assert.ok(fs.readFileSync(path.join(ROOT, "src", "server", "ensureServer.ts"), "utf8").includes("(guide/worlds-and-servers.md)"));
  assert.ok(headings("worlds-and-servers.md").includes("A singleplayer world opened to LAN"));
  // The second way stays a way: Getting started has it under a heading of its own, with the EULA's line.
  assert.ok(headings("getting-started.md").includes("On a server instead"));
  assert.ok(read("getting-started.md").includes("MC_EULA=TRUE"));
});
