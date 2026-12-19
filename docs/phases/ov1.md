# Round ov1: the overlay (hotbar, gear, what the agent is doing), from the trace

Branch `claude/overlay-090cb2`, from `8e23016` on `rework/phase-4`.

What the owner wants (translated): "a simple model with all the items in the bar and which one it
has active in hand right now, and, for the dashboard, also which armour and extra item it has
equipped. And a small card in the dashboard, which I can also lay over the video later the same way,
that always shows the agent's current tasks: the main goal, the sub-goal that is active now, but
also the skill it is running right now, or a reflex when one is active."

Later the runs are recorded with ServerReplay and ReplayMod and put on YouTube. A ReplayMod video
from the agent's own view has no HUD, so the overlay is drawn afterwards from the run's trace, in
sync with the video. This round builds it for the dashboard, from data and components the video
step can use as they are.

## 1. What the views show

- **Hotbar and gear** (`pipeline/ui/src/overlay/HotbarView.svelte`): the nine hotbar slots with item
  and count, a durability bar on worn items, the held slot framed as in the vanilla HUD, the
  off-hand slot on its left, health and food above it. With `gear` (the dashboard) the armour
  beside it, head to feet; the overlay page leaves it out by default, as the game's HUD does.
- **Activity card** (`ActivityCard.svelte`): the goal (the running task's, else the run's), the plan
  step (n/m, its title, how long it has been current), what its hands do (the mc action in flight
  inside the program, with the program's label under it; else the program; else the build tool's
  job), and each reflex while it acts, coloured by kind (danger red, the body's needs blue, chores
  green), with its reason and its age. Waiting for a task, the run's end and the deaths so far show
  too.
- **Item icons** are read at run time from the owner's own client jar
  (`%APPDATA%\.minecraft\versions\1.21.11\1.21.11.jar`, or `MC_CLIENT_JAR`): the control service
  serves `/control/icons/<item>` (the texture the item's model shows, through its parents; a block
  shows one face) and `/control/textures/<path>`. The repository carries no texture. Items the
  game draws as an entity (chest, bed, head) and any item without a jar show a tile with the item's
  name; the shield is cut from its entity texture.

Where they are:

- the dashboard's agent view: a **Now** card (live) above the plan, and a **Replay** tab: this
  agent's trace file or any `.jsonl` from disk, played (0.5x to 30x) or scrubbed, with marks for
  tasks, reflexes and deaths, and the wall-clock time when the trace has its anchor;
- **`/overlay`** on every control service: the overlay alone on a transparent page of fixed layout
  (card top left, hotbar bottom centre). Live: `?agent=<name>` (`&process=<id>` for another process
  of the registry). Replay: `?trace=<url>&t=<ms>&play=1&speed=2`. Also `gear=1`, `hud=0`, `card=0`,
  `slot=40`, `width=420`, `bg=1` (a checkered background for looking at it).
- `npx tsx src/overlay/replayLive.ts <trace.jsonl> [--speed 4] [--from <s>] [--loop]`: a recorded
  trace played into a control service of its own (port 8790), through the hub's tap at the records'
  pace, as if the agent ran now: the live path without a Minecraft server. Read-only, no registry
  entry, its own budget ledger in a temp directory.

## 2. The data contract

`src/overlay/state.ts` reduces trace records to the overlay's state; it is pure and Node-free, and
pipeline/ui bundles it as it is. Three readers use the same reducer:

- the control hub keeps one state per agent from every record it taps (`AgentView.overlay`, with
  `seq`, the last record it read);
- the dashboard applies the streamed records after that `seq` on top (`LiveOverlays`);
- a replay folds a trace file into an `OverlayTimeline` (a state after each record it reads) and asks
  `at(t)`, a binary search. A video renderer does the same.

Times are in the records' clock: `t` (ms since the trace began) in a file, the hub's epoch ms live.

### New records (all written when something changes, never polled)

Written by `src/overlay/recorder.ts` from mineflayer's events and the body's, attached to the bot
in `runOnce` (eval runs), in `npm run agent` (each `--bot`) and for an eval's sub-agents
(`joinSubAgent`, records with `bot`):

| record | fields | when |
|---|---|---|
| `overlay_start` | `clock`, `hotbar`, `held`, `armor {head, chest, legs, feet}`, `offhand`, `health`, `food`, `dimension` | once, at attach |
| `hotbar` | `slots`: 9 × `{name, count, dur?}` or null | a hotbar slot changed; one record per burst (a window's contents), at most every 200 ms, only if different |
| `held` | `slot` (0-8) | the selected slot changed |
| `equipment` | `head, chest, legs, feet, offhand` | an armour or off-hand slot changed |
| `vitals` | `health` (rounded to halves), `food` | either changed |
| `program_start` | `label`, `calls` (the mc actions its code names), `chars` | `Body.runProgram` begins (after the reflexes settled) |
| `program_end` | `status`, `ms` | it ends |
| `mc_call` | `name`, `phase` (`start`/`end`), `heldMs` on an end | an async mc action of a program begins or ends; an end is held 250 ms and dropped when the same action begins again (a dig in a loop is one stretch) |
| `reaction_start` | `name`, `why`, `limitMs` | a reflex takes over (as before; now written by the recorder, also in `npm run agent`) |
| `reaction_end` | `name`, `outcome` | it ends, whatever way |
| `meal_start` / `meal_end` | `food` / `ate` | the between-programs meal (not a takeover) |

`dur` is the durability left, 0 to 1, for an item with a maximum. Written by the brain
(`src/brain/loop.ts`): `plan_now {steps: [{title, status}], current}`, the stored plan after a
change of what it shows (an update, a check that marked a step done, a resumed plan).

The reflex names (`src/body/reflexes.ts`, `waterThreats.ts`): answer_hit, arm_up, break_off,
chickens, clean_up, climb_away, cook, defend, dodge_fireball, eat_burning, endermen, escape_lava,
fight_close, fight_cubes, flee, flee_drowned, flee_group, free_head, gather, guard, junk_out,
off_magma, out_of_breath, out_of_dragon_reach, out_of_fire, out_of_portal, put_out_fire,
shoot_back, surface, swim_away, take_cover; and `eat` for the meal. The chicken, cook and enderman
watchers act through their reflexes (`chickens`, `cook`, `endermen`); their own records
(`chicken_watch`, `cook_watch`, `enderman_watch`) stay as they were.

None of this changes what the agent does: the recorder only listens, sends no packet, waits for
nothing and reads nothing the agent reads; its timers are its own. The body's new emits are
synchronous bot events with no listener in the body, each in a try. The model sees none of it
(`src/brain/prompt.ts` untouched).

The hub keeps `hotbar`, `held`, `equipment`, `vitals` and `mc_call` out of the 600 records it holds
per agent (they would push the model calls out); they go into its overlay state and out on the
stream, and the dashboard's tabs do not list them. The trace file has them all.

### Records read from before ov1 (fallbacks)

`state` (5 s samples: health, food, dimension, inventory counts), `run_start.goal`,
`agent_task_start/end`, `brain_start.goal`, `agent_idle_start/end`, `agent_end`, `run_end`,
`build_started/ended`, `death`; in a trace without the new records: the plan from
`brain_tool update_plan`'s arguments, a program from `brain_llm` calling `run_program` until its
`brain_tool`, and a reflex held until its `limitMs` (plus 1.5 s) or the next takeover. Such a trace
has no hotbar: the views say so.

## 3. Syncing a video

`run_start.clock` (eval runs) and `overlay_start.clock` (every bot) carry:

- `epochMs`: the wall clock at that record, and `t0EpochMs`: the wall clock at t = 0
  (`TraceWriter.startedAt`), so a record's wall-clock time is `t0EpochMs + t`;
- `gameAge`: the world's age in ticks as the client last had it (`update_time`, once a second), and
  `timeOfDay`; null before the first. No RCON.

A video is aligned this way: ServerReplay writes its replays in ReplayMod's format, whose
`metaData.json` has `date`, the recording's start in epoch ms. A frame at video time `v` (ms from
the recording's start) shows the trace at `t = (date + v) - t0EpochMs`. The server and the agent
run on the same PC (Docker), so their clocks agree; across machines, `gameAge` is the fallback: a
moment the replay shows with its world age (ReplayMod's timeline is in ticks) gives the offset.
Both still need checking against a real recording (open).

## 4. How the video step would use it

A renderer loads `/overlay?trace=<file>&hud=1&card=1` in a headless browser at the video's size,
awaits `window.overlay.ready`, reads `window.overlay.info()` (start, end, clock), and for each frame
calls `await window.overlay.seek(t)` and takes a screenshot with a transparent background
(Chromium's `omitBackground`); the frames go onto the video with ffmpeg's overlay filter. Or OBS's
browser source shows the same page live over a recording. The page and the views need no change
for it; the components take a fixed `slot` size and card `width`.

## 5. Checks

- `src/overlay/state.test.ts` (the reducer: HUD, goal, step, program and calls, reflexes and meals,
  idle, build and end, old-trace fallbacks, the timeline's seek and the clock, the labels),
  `src/overlay/recorder.test.ts` (the records from a fake bot: the start with its clock, one record
  per burst, the hotbar's pace, the held slot and the vitals only on a change, programs, mc calls
  held together across a loop, reflexes and meals; the jar's zip reader and the icon lookup),
  `hub.test.ts` (each agent's overlay, the frequent records streamed but not kept),
  `server.test.ts` (`/overlay`, the icons, none without a jar), `loop.test.ts` (`plan_now`).
- `npx tsc -p tsconfig.json --noEmit` and `npm test`; `npm run check` and `npm run build` in
  `pipeline/ui` (svelte-check, Vite; the build now has two pages, `index.html` and `overlay.html`).
- In the browser: a recorded build run (`bw6-cottage`, from before ov1) through `replayLive.ts`:
  the dashboard's Now card and `/overlay?agent=replay` follow it live (goal, step 2/3, "building
  cottage"); the Replay tab and `/overlay?trace=...` replay it.
- A live run on server 8 (lent by the coordinating session after its sweep): `t2-stone-pickaxe`
  with the brain agent, success in 92 s, 5 model calls. Watched live in the run's own dashboard
  and on its `/overlay?agent=EvalBot`: the logs, then the crafting table in the held slot, the step
  1/3 → 2/3 → 3/3, `mc.collect`, `mc.placeNearby`, `mc.craft`, `mc.mine`, the wooden pickaxe's
  durability bar, all with icons from the client jar. Its trace, 142 records in 95 s: 33 `hotbar`,
  15 `mc_call` (four programs, a dig loop held together), 4 `program_start`/`program_end`, 4
  `plan_now`, 2 `held`, 1 `overlay_start`; `run_start.clock` has `t0EpochMs` and `gameAge`. Replayed
  on `/overlay?trace=...`, `window.overlay.seek(t)` and `info()` give the states a renderer needs
  (at 30 s: a jungle log in slot 1, `mc.collect`, step 1; at the end: dirt and the wooden pickaxe in
  the hotbar, the stone pickaxe in the main inventory, as the server put it there).
- A second run on server 8, `w8-night-idle` (720 s, alive, no model call), for reflexes at night:
  there were none, as the bot dug itself in at dusk (`idle_shelter`), and the creepers stayed 4
  blocks off. The card showed "waiting for a task" with the shelter's programs. Those programs gave
  the one fix of this run: their label had come from a comment in the middle of their code, so
  now only a comment on a program's first line is its title, and the mere looks (`mc.observe`,
  `mc.inventory`, ...) are left out of the label built from its calls. The reflexes' records are
  therefore checked by the unit tests only (open: a run with a fight, e.g. the arena).

## 6. Open

- A video renderer itself (a headless-browser script and ffmpeg) and the check of the alignment
  against a real ServerReplay recording. **Done in ov2** ([`ov2.md`](ov2.md)): `npm run overlay`. The
  page needed no change; section 3's sum needed one more term, the place of the video in the
  recording (ReplayMod's camera path), and on a real recording it then held to 1 to 5 frames.
- `npm run agent`'s sub-agents (the CLI hive, `cliHive.ts`) get no recorder yet; the eval's do.
- The icons are flat (a block shows one face, not the inventory's 3D view), the enchantment glint
  is not drawn, and the entity-drawn items other than the shield are name tiles.
- `mc_call` counts only a program's mc actions (`trackCalls`); a reflex's own actions show as the
  reflex, and the build tool's background job as "building `<structure>`".

## Review (coordinator)

On the Windows PC, 2026-11-21, from a frozen snapshot of `83d6c92`. The line `8e23016` is its ancestor.

- **Build and unit tests:**
  - `npx tsc -p tsconfig.json --noEmit` is clean.
  - `npm test`: 1001 tests, 999 pass, 2 skipped, 0 fail.
  - In `pipeline/ui`, `npm run check` gives 0 errors and 0 warnings, and `npm run build` builds.
- **The changes to the body and the loop, read for behaviour:**
  - `body.ts` (program start and end), `calls.ts` (mc calls) and `reflexes.ts` (reaction end, meal start and end) only `emit` bot events, each inside `try`. Nothing in the body listens to them.
  - `loop.ts` writes `plan_now` on a plan change, and only when it differs from the last one.
  - The recorder reads the HUD on mineflayer's events. It writes through a debounce, with `unref`'d timers and a `try` round each write. It sends no packets, does no RCON and never waits.
  - `reaction_start` is now written by the recorder, in place of the runner's own listener.
  - The `run_start` record carries a `clock`.
- **Server suites, all on server 8:**

  | Suite | Result |
  |---|---|
  | `src/body/body.itest.ts` | 91 of 91 |
  | `src/body/combat.itest.ts` | 21 of 21 |
  | `src/body/survival.itest.ts` | 45 of 45 |
  | `src/body/cook.itest.ts` | 11 of 11 |

  The same suites pass on the line.
- The round's own two live runs on server 8 are in this record above.

Accepted on the owner's word ("yes, merge the overlay after checking"), and merged into `rework/phase-4` after 6m.
