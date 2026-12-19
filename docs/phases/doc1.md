# doc1: a guide for users, and what was outdated beside it

2026-12-10. The owner's word: a documentation "for other users ... to operate my agent and project here",
of high quality and to the point, with a clear thread, split like an ordinary documentation and
without going into the details; and with it, things struck from the codebase that are old or not relevant.
To the proposal (pages in the repository, a website made from them): "Yes, with a website".

## The case

- A user had the README and nothing else: 153 lines that held the first steps, the safety model, the two
  switches and a list of commands at once. `AGENTS.md` is the map for whoever changes the code, and `docs/` is
  the development record, which is not part of the published repository.
- `.env.example` was the one list of settings. Its comments named rounds (`up1`, `fw3`, `21h2`, ...), this
  machine's worktrees and "as before", none of which a user can read; ten settings a user changes were not in
  it (`MC_PERCEPTION`, `BRAIN_CHAT`, `MC_MAX_PLAYERS`, ...).
- The help texts of `npm run agent`, `npm run eval` and `npm run arena` named rounds too.
- `npm run cloud -- setup` sent a user to `docs/plans/cloud-runs.md, section 2` for the bucket and the
  service account: a file the published repository does not have.
- `pipeline/docs/RUNNING_THE_PIPELINE.md` and half of `pipeline/README.md` were PowerShell with a note for
  the other systems on top, written before `npm run pipeline:setup` and `npm run up` did the same.

## The change

**The guide** is `guide/`: 17 pages of Markdown, about 14,900 words, none longer than 181 lines.

| Part | Pages |
| --- | --- |
| Start | Overview (`README.md`), Getting started, How it works |
| Use | Tasks and chat, Models and cost, Dashboard, Worlds and servers, Safety |
| Advanced | Teams and sub-agents, Building, Evals and replays, Runs in the cloud |
| Reference | Commands, Settings, Files and ports, Troubleshooting |
| Contribute | Extending |

- It says how the project is used. How it is built stays in `AGENTS.md`; the guide's "How it works" and
  "Extending" are one page each and point there.
- The pages read on GitHub as they are, and the same files are a website: VitePress, a package of its own in
  `guide/` (`npm run dev` at port 5273, `npm run build`), the sidebar in `guide/.vitepress/config.ts`,
  `README.md` as the site's first page, the trademark line under every page. `.github/workflows/guide.yml`
  publishes it with GitHub Pages; its job is skipped while the repository is private.
- So that both readings work: pages link to each other by relative paths with `.md`; a file outside `guide/`
  is named in code font, never linked; no picture (the item icons come from the user's own client).
- The root `README.md` is the landing page now (115 lines): what it is, the quick start, a table of the
  guide's pages, the architecture in a paragraph.

**Beside it:**

| What | Change |
| --- | --- |
| `.env.example` | Rounds, machine notes and "as before" out of the comments; pointers to the guide instead of `docs/`; ten settings added, all commented out (98 variables, 88 before). No line that was active changed. |
| The help texts (`src/brain/cli.ts`, `src/eval/cli.ts`, `src/eval/arena/cli.ts`) | Seven mentions of rounds and one "the way it did before" out; nothing else. |
| `src/cloud/cli.ts` | The two hints of `setup` name `guide/cloud.md, "One-time setup"`, which now has the commands. |
| `pipeline/README.md` | Setup and running in bash, by `npm run pipeline:setup` and `npm run up` first; what `pipeline/docs/RUNNING_THE_PIPELINE.md` said that still holds is there, and that file is gone. |
| `AGENTS.md` | Six runs in the status; the counts as they are (about 1,750 files in `src/body`, 750 unit and 520 server test files); `guide/`, `profiles/` and the workflows in the map; the guide's rules in section 11. |
| `compose.agent.yaml`, `docker/agent.Dockerfile` | One comment line each: the pointer to the guide's Safety page. |
| `.gitignore` | The guide's cache; `.DS_Store`. |
| On this machine only | The untracked leftovers of the removed mod's build (`build/`, 75 MB, and `.gradle/`, both of 2026-11-11) and two empty directories (`run/`, `.worktrees/`) deleted. |

**The test** `src/core/guide.test.ts` (five tests, skipped in a copy of the code without `guide/`, which the
box's image is):

1. `.env.example` and the Settings page name the same variables, both ways.
2. Every `npm run <name>` a page names is a script of the package (or of the guide's own).
3. Every page is in the sidebar and in the contents of the first page.
4. No page has a tag the site would read as HTML.
5. Every link between pages leads to a page that exists, and its anchor to a heading that gives that anchor
   by GitHub's rule and by the site's.

The fourth is from the first build: `--cancel` at a line's end and `<n>` at the next line's start, inside one
code span. GitHub shows that as meant. The site's renderer takes a line that begins with a tag for a block of
HTML (its rule for components, which may interrupt a paragraph), and the build failed with "Element is
missing end tag". A code span therefore stays on one line. The fifth found one anchor that the two renderers
write differently (a heading with an apostrophe), and the heading was reworded.

## Taken out on the owner's second word

To the list of what the first pass had left to the owner: "everything that is old or that I don't need any more
and that makes no sense to keep can go". Each candidate was looked at again. What went is what nothing uses
and nothing would miss; every file of it is in git's history.

| Gone | What it was | Why |
| --- | --- | --- |
| `src/eval/viewCost.ts` | 5g's one measurement of what an image of the bot's view costs. | Run once; its numbers are in `docs/DEVELOPMENT.md` (Body, what the bot perceives), whose paragraph on the script now says that it is gone. No code and no command named it. |
| `src/eval/navSample.ts`, `src/eval/navStudy.ts` | 5v's study of views against a sketch for the route choice. | Answered in 5v's record; the two named only each other. |
| `src/eval/arena/waterTable.ts` | 6d's table over the runs of the water drills. | A second layout of what `npm run arena:lives` reads from the same traces (`lives.ts`, which stays); no script, named by nothing. The drills stay. |
| `tools/coordinator/rebuildDashboard.ts` | The box's dashboard alone built and recreated, so that a run in the box is not cut. | Named nowhere, not in its directory's README, and not changed since it was written. Since up2 `npm run up` renews a box of another commit by itself when no run is in it. With a run in it, what the script did is one command with the box's environment (`composeEnv` in `src/container/box.ts`): `docker compose -f compose.agent.yaml up -d --build --no-deps --force-recreate --wait dashboard`. |
| `pipeline/Dockerfile`, `pipeline/compose.yaml` | The `/v1` service as an image, from the pipeline's time as a repository of its own. | They can no longer build: the image's first stage is given `pipeline/ui` alone, and 14 files of the dashboard import from the repository's `src/control`, `src/stats`, `src/overlay` and `src/supervisor` (read off the files; no build was run). Nothing named them, and the pipeline runs from its venv (`npm run pipeline:setup`, `npm run up`). |

Looked at and kept:

- **The six oldest series files** (`drops`, `fall`, `crossing`, `underwater` and `boatFall` in `src/body`, `house`
  in `src/build`; not changed since mid-November). Each is the one counted measurement of its behaviour (planned
  drops, the fall reflex, a bridge against a swim, the way to a stronghold under the sea, a boat off a ledge, a
  house built in survival) with its command in its header; tests and modules beside them cite them, and they
  compile with today's code.
- `src/build/settlementRun.ts` (the settlement scenarios name it as the way to run them),
  `src/overlay/replayLive.ts` (`npm run cloud -- fetch` prints its command), `src/brain/llm/cacheCheck.ts` (the
  guide's "Checking the prompt cache") and the tools that made recorded fixtures (`mergeSite.ts`,
  `dumpFortress.ts`, `saveSettlement.ts`): each is named by something that is used.
- `pipeline/tools/plan_settlement.py` and `inspect_build.py`: named by no file, and both run on today's code
  (a layout on flat ground with no server and no model; the list of the planner's stored builds). The layout
  block of `pipeline/README.md` names every tool of that directory now.
- The scripts `test:body` and `test:file` are one command under two names; both are in the docs.

How it was looked for: the import graph of every tracked file under `src/` and `tools/` (26 modules that
nothing imports: the command lines, the processes started by path, and the five that went), the package's
dependencies against the imports (none unused), the 298 fixture files against the code that names them (none
left over), the npm scripts against the guide. `npm run arena:lives` was the one script the guide did not name;
it has its line on the Commands page and on the Evals page now.

On GitHub, the same day and on the owner's word ("yes, delete the three old branches on github"): the
branches `rework/phase-4` (at `58b554ce`), `to-be-merged-into-main` (`f2834695`) and `rework/phase-6m`
(`25e5144e`) are deleted, each only with its tip still the one looked at; no pull request was open on them.
They held nothing that `main` lacks: the first two were ancestors of `origin/main`; the third's two commits
of its own renamed the workflow's file and changed one line of `docs/phases/w0.md`, and both read the same in
`main`.

## Checked

- Every command, flag, setting and default was read off the code or a help text before it was written. Then
  by a script over all pages: 41 flags and 99 variable names, each found in the code, but for one made-up
  name in an example and five flags of Google's CLI, which were held against that CLI's own help texts.
- The site: built (17 pages and the 404 page, 1.8 MB), once more the way the workflow builds it (a base path,
  a repository address: the links carry the base, "Edit this page" leads to the page's file). Looked at in a
  browser: the first page, Getting started, Settings, Extending, Troubleshooting, Runs in the cloud,
  Building; no error in the console.
- `npm run typecheck`: clean.
- `npm test`: 5,256 tests, 5,248 passed, 4 skipped, 4 failed. Three of the four are the supervisor's tests
  with Windows paths that are red on macOS (`boxControl.test.ts` the state, `programs.test.ts` taskkill,
  `supervisor.test.ts` stop and remake; fw3's record names the same three): red on a clean copy of the commit
  before this round too. The fourth, `lavaHandover10z.test.ts`, asks for a reaction within a time and failed
  under the load of the whole suite ("escape_lava 197 ms after the cut"); alone it passes, on that clean copy
  and with this round's changes. Nothing of `src/body` or `src/supervisor` was changed.
- After the second word: `npm run typecheck` clean; the guide's test 5 of 5; the site built again (17 pages).
  `npm test` twice, both times beside the owner's game and another round's work on the same machine (212 s
  and 169 s; 129 s before): 5,262 tests with 11 failed, then 5,272 with 8 failed. In both: the supervisor's
  three, `lavaHandover10z` and `vines19f5` (one test, then two). In the first also `jumps10c`, `mobKnown12m`
  (two) and `waterBridge13f` (three), which passed alone right after it at the same load. In the second also
  two tests of `treeLog.test.ts`, an uncommitted file of another round in the same checkout. `lavaHandover10z`
  and `vines19f5` failed alone once more at a load of 30 on ten cores and passed alone four times after it
  (loads of 11 to 24): on clean copies of `09f520de` and of `229ac93c`, and twice in the working tree. None
  of these files imports what this round changed; the five TypeScript files that went were imported by
  nothing but each other. `pytest` was not run: nothing under `pipeline/src` or `pipeline/tests` changed, and
  no test there names the two files that went.
- No server was started, no model asked.

## Open

- **The site is not published.** The repository is private, so `guide.yml` has never run. Once it is public:
  Settings, Pages, Source "GitHub Actions". The site's address holds the repository's name, and the name it
  has now would put "Minecraft" first in it (section 13 of `AGENTS.md`): rename the repository before that.
- **The cloud page's `gcloud` commands were not run.** Their flags are checked against the CLI's help, and
  what they make is what `docs/plans/cloud-runs.md` lists as there in the owner's project (the two APIs, the
  bucket, the account, the rule `run-vm-ssh-iap`); that project's parts existed before the page did.
- **Figures in the pages** (about 120 scenarios, six complete runs, what a run costs) are written by hand and
  held by nothing.
- **No screenshots.** A picture of the dashboard shows the game's item icons, which is the owner's decision.
- **Getting started was not followed on a fresh machine.** Its commands are read off the code and the help
  texts; nobody has gone through the page from a new checkout to a first task yet.
- **Not touched:** scenario titles that name a round, and a shorter `AGENTS.md` (other rounds write into it
  every day). Model-facing text (prompt, packs, tool descriptions) was not reworded, and the rounds named in
  source comments and test names stay: they are the code's own record. The private records (the handoffs
  and the coordinator's notes, not published) are other sessions' working notes and were not looked at as
  candidates.
