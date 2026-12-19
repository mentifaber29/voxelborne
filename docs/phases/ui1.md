# Round ui1: the dashboard's shell (sidebar, addresses, tokens, a kit of components)

Branch `claude/ui-redesign-composition-a59675`, from `969162a` on `rework/phase-4`. Stage 1 of
[docs/plans/dashboard-control.md](../plans/dashboard-control.md).

What the owner wants (translated): "my UI still looks very old and unmodern although it already
works with TypeScript and Svelte. The interface is very small and cluttered. Can it not be more
modern in style, similar to OpenClaw for example: simply larger, with nicer boxes, buttons and so
on." And one place where servers and agents are composed and started, which the later stages build.
This round is the ground for both: no view's function changed.

## 1. What changed on the page

- **A sidebar names the views** (`pipeline/ui/src/Shell.svelte`): Agents, Run statistics (the Runs
  tab of before), Usage, Build pipeline, in two groups, with the number of processes beside Agents.
  It folds to icons (kept in the browser's storage) and folds by itself under 1100 px. Its foot
  says what the views show (all servers, or the chosen process's server) with the stream's state as
  a dot. Before, a row of tabs sat above every view's own header: two bars, now one.
- **Each view has one header.** Agents and the planner keep theirs; Usage and Run statistics, which
  had none, get one (`ui/PageHeader.svelte`).
- **Addresses name what is on screen** (`src/control/route.ts`, `pipeline/ui/src/lib/router.svelte.ts`):
  `#/agents`, `#/usage`, `#/runs`, `#/build`, and behind the page's name what it shows:
  `#/agents/<process>/<agent>/<tab>` and `#/build?settlement=<id>&plan=<id>`. A reload or a copied
  link opens the same process, agent and tab; back and forward move between pages. Choosing a
  process, an agent or a tab rewrites the address without a new history entry.
- **The addresses of before lead to the same views**: `#agents`, `#usage`, `#runs`, `#planner`, and
  the planner's `#settlement=…&plan=…`. An address without a process (or one of before) leaves the
  process this browser tab remembered, as a reload always did; one that names a process that has
  ended opens the overview and says so.
- **A bug of before, gone with it**: the planner wrote its selection over the whole hash whichever
  view was open (an event that deletes the settlement on screen selects the next one), and a reload
  then opened the planner. Each page's part of the address is now kept by the router and written
  only while that page is open; the menu's links carry it, so a page is opened as it was left.
- **Larger, from one place** (`pipeline/ui/src/app.css`): the body reads at 15 px (13), a button and
  a field are 34 px high (30) and one height, panels have 14 px inside and 12 px corners, badges are
  filled in their state's colour, a field shows where the keyboard is, scrollbars are dark. The two
  side columns of a three-column view grow with the window (250 to 300 and 320 to 400 px) instead
  of a fixed 260 and 330.

## 2. What was built to build on

- **Tokens** at the top of `app.css`: the colours under the names every component already used, and
  new scales for type (`--text-xs` to `--text-3xl`), space (`--space-1` to `--space-8`), radii, the
  control heights, the sidebar's and the columns' widths. The plot status colours are as they were:
  the map reads them through `getComputedStyle`.
- **A kit** (`pipeline/ui/src/ui/`), each a small component with its tokens: `Card`, `PageHeader`,
  `Badge`, `StatTile`, `Tabs`, `Field`, `Switch`, `EmptyState`, `Icon` (24 icons drawn as strokes in
  the file: no icon package, no font), `ask()` with `ConfirmHost` (a question before what cannot be
  taken back, in the page's own dialog; Cancel has the keyboard first), and `toast()` with
  `Toaster`. `#/kit` shows all of them and is in no menu; it is loaded only when opened.
- The views of before do not use the kit yet (stage 2). The shell uses `Icon`, `PageHeader`,
  `ConfirmHost` and `Toaster`.

## 3. What did not change

Every view's content and every control: the agents' overview and detail with its six tabs, the
queue and the tasks, settings, budget, prices and build presets, Usage, the run statistics, the
planner with its dialogs, the overlay page (`/overlay`, which does not load `app.css`). No route of
the control service and none of the planner. The page titles are as they were.

Inside the views of before, the small sizes written in each component (10 to 12 px) are still
there: stage 2 moves the views to the tokens and the kit. With the sidebar beside it, the middle
column of the agents' detail is narrower than before until then (the settings leave its right
column in stage 2); folding the sidebar gives 172 px back.

## 4. Checked

- `src/control/route.test.ts` (8 tests): a page's address, the parts and the query decoded, a lone
  `%`, every address of before, the planner's own hash, a route written and read back, the agents'
  address. With the control suite: 75 tests, none failed. `npm run typecheck`: clean.
- `npm run check` in `pipeline/ui` (svelte-check): 0 errors, 0 warnings. `npm run build`: the kit is
  a chunk of its own (12 kB), three.js still arrives only with the 3D tab.
- `pipeline/tests/test_planner_ui.py`: 28 passed (it reads the page's sources: the hash's two
  functions by name, the info tip's rules in `app.css`, the status colours).
- In a browser, the dev server against the box's running dashboard (an eval run and the dashboard
  alone in its list): the overview; a process opened from it, its address
  `#/agents/p125298-8863f45d/EvalBot/calls`; a reload on `…/EvalBot/messages` opens that process,
  agent and tab; a tab chosen rewrites the address and adds no history entry; `#runs` and
  `#settlement=abc&plan=def` are rewritten to `#/runs` and `#/build?settlement=abc&plan=def`; the
  menu's links carry each page's part; back returns to the page before; Usage and Run statistics
  under their headers; the sidebar folded and kept; the kit: the question (Cancel focused, confirm,
  Escape), two toasts, the tabs by arrow key. No error in the console but the planner's 502 (none
  was running).
- The built page alone, served as the planner serves it (`/` and `/static`, no `/control`): it opens
  on Build pipeline, Usage and Run statistics are greyed out, `#usage` falls back to the planner,
  Agents says that no agent control is here.

Not checked: the page with a planner running (settlements, the map, the dialogs under the new
sizes), a process with sub-agents or with structures, and a window under 1100 px beyond the folded
sidebar.
