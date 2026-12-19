# Round ui2: the views moved to the tokens and the kit; Overview and Settings as pages

Branch `claude/ui2-views-3b8a1b`, from `2a03f89` on the working branch
`claude/ui-redesign-composition-a59675`. Stage 2 of
[docs/plans/dashboard-control.md](../plans/dashboard-control.md); stage 1 is
[ui1.md](ui1.md).

What the owner wants (translated, from the plan): the dashboard larger and modern, with proper cards
and buttons, and every view that exists kept. Stage 1 built the shell, the tokens and the kit; this
round moves the views onto them, makes Overview and Settings real pages and gives the agents' detail
the full width. No control and no function was taken away.

## 1. What changed on the page

- **Overview** (`pages/OverviewPage.svelte`) is the page the dashboard opens on when the control
  service is there (`Shell.svelte`'s fallback, and the brand's link). On top five figures (kit
  `StatTile`): processes and on how many servers, agents in the game (of how many, sub-agents among
  them), tokens and dollars since the last reset, and the budget's share in its state's colour. The
  figures are the ledger of this dashboard's own service (`/control/usage`, read every 5 s while the
  page is open, as Usage reads it), not the chosen process's: the page shows every server at once.
  Below, per server a card with every process and its agents as the overview of before showed them
  (state, task and step, position, tokens, the badges, pid, last record, the registry's path),
  larger. A process is a link to `#/agents/<process>`, so it opens in Agents (or in a tab of its
  own). A comment in the markup marks where stage 3 puts the pool's servers from the supervisor;
  nothing is built for them.
- **Settings** (`pages/SettingsPage.svelte`, the form in `agents/SettingsForm.svelte`, which was
  `SettingsPanel.svelte`): everything of the 330 px column, in cards with room. Agent defaults (each
  field with its own "this run: value (source)" line, in the warning's colour when a variable of the
  environment or a flag wins), Budget (limits, spent, since, unpriced, eval runs, exhausted, "Reset
  the count"), Prices (a table: rename, add, remove), Build presets (name, size, prompt, labels,
  palette; add, remove), and a foot that sticks to the bottom of the scroll (the "file changed"
  warning, the file's path, Reload, Save). The first card says whose file this is: the process, its
  checkout, the file, whether this page writes it (and the eval note). The header has the process
  picker ("File of", its first option "This dashboard's own service"): the settings belong to one
  process's memory root, the chosen one, or this page's own service with none chosen, as before.
  The form is keyed by that choice and is filled only once the chosen process's state is there
  (`control.select` now empties `settings` on the way: before, a switch could fill the form with
  the previous process's file and then say "the file changed").
- **Agents** (`agents/AgentsApp.svelte`): the list on the left (the agents' tree, the process's
  facts), the detail over the rest; no right column. The detail (`AgentDetail.svelte`): a header
  with the name, its state, sub-agent and trace file, the facts and the health and food meters;
  Now and Task side by side when there is room for both (520 px each), else one above the other;
  the Queue; then the tabs as the kit's `Tabs` with their counts (Trace: records, Navigator:
  decisions, Inventory: kinds, Structures: structures). **Structures is a seventh tab**
  (`DETAIL_TABS` in `control.svelte.ts`, so `#/agents/<process>/<agent>/structures` works): the
  process's structures, the open agent's first. With no process chosen ("All servers: overview" in
  the picker, or `#/agents` alone) the page lists every process by server, the same cards as the
  Overview, to choose one from.
- **The process ended** banner moved from the Agents page into the shell: every view reads through
  the page's own service, so every view says so.
- **Usage and Run statistics**: the same content. The figures are `StatTile`s (the budget's with its
  meter, the eval runs' with their swatch, "furthest" as a word), the sections `Card`s with their
  info tips, the filters and the limits the kit's `Field`s, tables and bars at `--text-sm` and
  `--text-xs`. The chart palette `--viz-1` to `--viz-7` and `--viz-grid` is defined once in
  `app.css`, with the same values (validated against `--panel`), instead of in both components.
- **Build pipeline** (`App.svelte`, `components/*`, `app.css`): the side columns wider
  (`--col-build-left` 282 to 350 px, `--col-build-right` 310 to 460 px) and each foldable by a
  button at the ends of the tab row (kept in the browser; folded panels are hidden, not unmounted,
  so a half-typed prompt survives). Panels have 16 px inside, the panel heads' buttons are 30 px,
  the centre tabs 34 px at `--text-md`, list rows taller, field names in the kit's `Field` look.
  The three dialogs and `ask()`'s question share the kit's look: 24 px inside, a 20 px title, the
  buttons in a foot of their own. The left column's panels keep their height as the right
  column's did (the column scrolls); before, the settlements' and revisions' lists were cut to one
  row under the taller plan form.
- **Questions and answers, everywhere**: the browser's `confirm()` is gone (cancel a task, reset the
  budget on Settings and on Usage); `ask()` says what is about to happen in the page's own dialog,
  Cancel ("Keep it" for a task) first. What an action came to is a `toast()` as well as the status
  line: the agents' store (`report()` in `control.svelte.ts`: save settings, reset the budget, add
  and cancel a task, success and failure), and the planner (`done()` in `planner.svelte.ts`: every
  action's result and every refusal; a plot that could not be placed as a warning). Lines that are
  instructions (drawing a road), checks while dragging, "busy" lines and the event stream's own
  lines stay in the status line only.
- **Type and colour from the tokens**: no component writes a font size in pixels or a colour of its
  own any more (the overlay aside). Everything a person reads is at least `--text-xs` (12 px); the
  10 and 11 px of before are gone, the planner's zone and status tags and the road fields' names
  included. New tokens for what is the same on any surface: `--on-fill` (text on a chart mark),
  `--image-bg` (behind a navigator image), `--checker` (behind the overlay's views), `--popover-bg`.
- **The overlay is not restyled**: nothing under `overlay/` changed. Inside the dashboard its views
  sit on the same checker as before (now the token `--checker`, the same two colours).
- **Kit**: `Card` takes `info` (beside the title) and `id`/`label`; `StatTile` takes `lead`
  (before the name), `children` (under the figure), `unit` and `size` ("hero", "word"); `Field`
  takes `warn`; two icons, `panel-left` and `panel-right`; `Tabs` reads at `--text-md`.
- **`vite.config.ts`**: `DASHBOARD_PLANNER` and `DASHBOARD_CONTROL` set the dev server's proxy
  targets (defaults :8768 and :8770 as before).

## 2. Every control that moved, from where to where

"Same place" means the control is where it was, drawn with the kit.

| Control | Before | Now |
| --- | --- | --- |
| Multi-agent mode checkbox | Agents, right column, Settings panel (overview: beside the overview) | Settings page, card Agent defaults |
| Max agents, max depth, spawns per task | same panel | Settings, Agent defaults, one field each with its own "this run" line |
| Perception (with its profiles list) | same panel | Settings, Agent defaults |
| Building (as a player / from afar), radius from afar | same panel | Settings, Agent defaults |
| Building materials, sub-agents join | same panel | Settings, Agent defaults |
| "this run: … (source)" lines, warn colour when env or flag wins | under each group | under each field |
| Budget: tokens, dollars | Settings panel, Budget | Settings, card Budget |
| Spent, since, without a price, eval runs besides, exhausted, no price for | Settings panel, Budget | Settings, card Budget (a list of facts and the two warnings) |
| Reset the count (`confirm()`) | Settings panel, Budget | Settings, card Budget's head (`ask()`) |
| Prices: rename, input, cached, output, remove (×), Add a model | Settings panel, Prices | Settings, card Prices (a table; remove as a bin icon) |
| Build presets: name, x/y/z, prompt, labels, palette, remove, Add a preset | Settings panel, Build presets | Settings, card Build presets |
| "the file changed since this form was filled" | Settings panel, foot | Settings, sticky foot |
| Reload, Save | Settings panel, foot | Settings, sticky foot |
| The file's path, "not written yet" | Settings panel, foot | Settings, sticky foot and the card "Whose settings these are" |
| Eval note (an eval run does not read this file) | Settings panel, top | Settings, card "Whose settings these are" |
| Read-only (the form disabled) | Settings panel | Settings (the form disabled, a "read-only" badge) |
| Which process's file | implicit: the process chosen, the page's own on the overview | the same, and said: picker "File of" in the Settings header and the first card |
| About the settings / the budget / the presets (info tips) | Settings panel's heads | Settings, beside each card's title |
| Overview of all processes by server (rows, badges, agents, registry path) | Agents with "All servers: overview" chosen, centre | Overview page, and Agents with no process chosen |
| Open a process from the overview | click a row: `control.select` | a link to `#/agents/<process>` |
| Structures list | Agents, right column, Structures panel | Agents, detail, tab Structures |
| Agents list (tree, usage line) | Agents, left column | same place |
| Process facts (kind, server, world, model, planner, perception, started, pid, writes, spawn) | Agents, left column | same place |
| Process picker | Agents header | same place; also in the Settings header |
| Budget badge, stream badge, status line | Agents header | same place (the budget badge also on Settings and Usage, the status line also on Settings) |
| "This page's process has ended" banner | Agents page | the shell, above every page |
| Agent header (state, sub-agent, trace file, position, dimension, model, carrying, health, food, usage) | Agents, centre, first panel | Agents, detail header (full width) |
| Now (hotbar, gear, activity, overlay page link) | Agents, centre | Agents, detail, beside Task |
| Task and plan (steps, done when, checks, notes, programs, criterion, summary) | Agents, centre | Agents, detail, beside Now |
| Queue: rows, Cancel (`confirm()`), add with urgent, the hint | Agents, centre | Agents, detail (`ask()`) |
| Tabs Model calls, Messages, Trace (filter), Navigator (◀ ▶ latest, history), Inventory, Replay (own trace, file, bar) | Agents, centre, tab row | Agents, detail, kit `Tabs` with counts; contents unchanged |
| Usage: token and dollar limit, Save limits, Reset the budget (`confirm()`) | Usage, first panel | same place (`ask()`) |
| Usage: the six figures, charts, by model, by source (Show all), by building, processes table | Usage | same place, as `StatTile`s and `Card`s |
| Run statistics: filters (mode, scenario, version, from, to, finished only, Reset) | Run statistics, first panel | same place, as `Field`s |
| Run statistics: figures, milestones, deaths, timeline, progress, phases, Nether, versions (Show all), runs (sort, Show all), deaths (sort) | Run statistics | same place |
| Planner: every panel, button, field, the map, 3D, Program, the three dialogs | Build pipeline | same place; the side columns foldable (new: two buttons in the tab row) |

## 3. What did not change

No route of the control service and none of the planner. No address: `#/agents/<process>/<agent>/<tab>`
reads and writes as before, with one more tab name. Every view's data, its refresh and its texts
(a few labels capitalised as field names: "Max agents", "Token limit"). The overlay page and its
components. `src/control/route.ts` and its test needed no change.

## 4. Checked

- `npm run check` in `pipeline/ui`: 0 errors, 0 warnings (726 files). `npm run build`: built; the
  overlay page's stylesheet still holds only the overlay's classes (`ov-…`, `rp-…`).
- `pipeline/tests/test_planner_ui.py` with the main checkout's interpreter: 28 passed.
- Repository root: `npx tsc -p tsconfig.json --noEmit` clean; `npx tsx --test "src/control/*.test.ts"`:
  75 tests, 75 passed.
- In the browser pane, the dev server (`DASHBOARD_PLANNER` pointed at a planner of my own) against
  the box's live dashboard at 8770, reading only, at 1600 × 950 and 1280 × 800: Overview (opens
  there, its figures, the one process listed: the box's `npm run control`), Agents with no process
  (the list to choose from), Settings (its file, the env overrides in the warning's colour:
  `BUILD_PLACE`, `BUILD_PLACE_RADIUS`), Usage and Run statistics with the live ledger and 185 runs.
  No error in the console.
- Writes against a control service of my own (`npm run control`, `CONTROL_PORT=8790`,
  `BRAIN_MEMORY_DIR`, `EVAL_LEDGER_DIR` and `CONTROL_REGISTRY_DIR` in temporary directories), on the
  page it serves itself: Settings saved (multi-agent on, max agents 6, limits 500000 tokens and
  $5: the file held them, the toast and the status line said so, the budget badge followed); the
  budget reset from Settings and from Usage, each after `ask()` (the "since" moved, a toast). The
  dev server's proxy is refused writes by the service ("writes are taken only from the dashboard
  itself"), which is right: writes are tried on the service's own page.
- The agents' detail with an agent: no agent process could run without a Minecraft server, so an
  agent, a sub-agent, a plan, a queue, two records and a structure were put into the page's store
  from the console (the stream stopped for it). Seen: the header, Now, Task, Queue, the seven tabs
  with counts, Structures, the address `#/agents/fake/Alex/structures`, the cancel question (Keep
  it, Escape), and adding a task, which the service refused for that process: the error in the
  status line and as a toast, the typed task kept.
- The planner's views with data: a planner of my own (this worktree's code, the main checkout's
  interpreter, a temporary data directory, port 8798, the world and inference addresses pointed at
  nothing), a flat settlement and three plots through its API: the columns, the map with the plots,
  a plot selected and saved (status line and toast), both columns folded and back, the New
  settlement dialog. At 1280 × 800 the left column's heads fit on one line and the tabs on theirs.

Not checked: a real agent process (adding and cancelling a task that succeeds, the live Now card,
navigator images), the 3D tab and the Program tab with a composition (composing needs a model), a
window under 1100 px beyond the folded sidebar, and the dialogs' Compose and Add with a submit.

## 5. Outside this round's files

- `docs/plans/dashboard-control.md` and the README: stage 2's row to "built (ui2)" at the merge.
- Nothing under `src/` beyond `route.ts` needed a change. One note for stage 3: the control service
  refuses writes that come through the dev server's proxy (the Origin is the dev server's), so
  trying a write from `npm run dev` needs the service's own page; a dev-only exception there is
  stage 3's to decide, if ever.
