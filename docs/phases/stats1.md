# Round stats1 (Windows): run statistics and the Runs tab

The owner, 2026-11-23:

> I'd also like to always have the most important statistics collected for my eval runs, so in
> general complete runs, so that I can collect progress, trends, general info etc. statistically
> and e.g. have them shown in graphs. so the most important things like when full gear, when into
> the nether, when fortress found, when all blaze rods, when all pearls, when into the end etc. and
> also when someone died, cause of death. so everything nicely collected over all runs, nicely
> broken down by e.g. the mode vanilla or open, so that I can filter there. everything well
> prepared and then also in the dashboard as a new tab [...]

## 1. What is collected

One record per eval run, read from its trace (`src/stats/record.ts`, types in `src/stats/types.ts`).
Minutes count from the run's `run_start`.

- **Milestones**, each the first minute it held (the states come every 5 s):
  - `gear`: four armour pieces of iron or better, worn or carried, a golden helmet counting for the
    head (the Nether rule); a shield; an iron, diamond or netherite sword.
  - `nether`, `end`: the first state in that dimension.
  - `fortress`: the first of mc.findFortress's answer `found` with a nether brick block (in a
    program's logged result), a hurt by a blaze or a wither skeleton, or a fortress item carried
    (a blaze rod, nether wart, nether bricks). Across the z4, z5, z1 runs that reached one, these
    agree within minutes.
  - `rods`: 7 blaze rods, powder and eyes counted as the rods they came from (two each).
  - `pearls`: 12 ender pearls (the packs' least; 14 is their target), eyes counted.
  - `dragon`: the run's success when it is the dragon's advancement, or "[Free the End]" in chat.
- **Every death**: its minute, the death message without the bot's name (the system chat line
  within 12 s before to 4 s after the death record; z4a-s1's "doomed to fall" came 8 s early), the
  mob it names, its kind (blow, shot, explosion, lava, fire, drowning, fall, suffocation,
  starvation, magic, void, other), the dimension and place, the phase (the milestone after the
  furthest one reached by then: z5h-s8 died at a fortress without the full gear, on its way to the
  rods), and what it carried at the last state before (worn kit pieces, shield, sword, meals as
  `core/meals.ts` counts them, health, food bar). With no message, the last hurt within 15 s names
  it.
- **Context**: the perception profile and its family (`vanilla` or `open`), scenario, agent, run,
  the code version, the server, start and end, the outcome (the runner's; `running` or `aborted`
  for a trace with no end, by whether its file changed in the last 10 minutes), the model calls and
  tokens, the Nether entry (minute, health, food bar, kit, meals), the minutes in each dimension,
  the most rods, pearls, eyes, diamonds and meals carried, and the first minute of key items
  (iron pickaxe, shield, bucket, diamond pickaxe, golden helmet, obsidian, blaze rod, pearl, eye,
  bed, boat, ...).
- **The code version**: `MC_CODE_VERSION`, else `src/stats/archived-version.txt`, which `git archive`
  fills with the commit, its date and subject (`.gitattributes` export-subst: every snapshot the
  coordinator makes from now on knows its commit), else git in the checkout, else a `snap-<commit>`
  folder in the path. The backfill dates a `snap-<commit>` folder's commit by the checkout's git.

Only the trace's records of the types it reads are parsed (`peekLine`), the rest skipped by their
first bytes: the 144 traces on this machine (221 MB) take 6 s.

## 2. Where it is kept

`~/.cache/voxelborne/run-stats.jsonl` (`RUN_STATS_FILE`; `off` keeps none; under the test runner
none unless it is set), beside the server locks and the control registry, outside every checkout: the
coordinator's runs start from snapshot copies in temp folders, which go, and their records stay. One
JSON line per record, only appended to (one write a line, so runs ending side by side do not mix);
a run read again with something new is a later line with the same id, and the last line of an id is
its record. A reading that says the same as the stored one writes nothing. The id is the trace's
`t = 0` in epoch ms and the run's number (traces from before ov1, with no clock: their folders'
names).

## 3. How it gets there

- **At each run's end** (`src/eval/runner.ts` finishRun, after `run_end`): one call,
  `recordRunStats` (`src/stats/runHook.ts`). It reads the finished trace and saves the record, and
  writes `run_stats` (the id, the change, the milestones) into the trace. It never throws: a failure
  is said on stderr and as `run_stats_error` in the trace.
- **For traces that exist** (and runs from snapshots older than this round, and runs still going):
  `npm run stats -- backfill <folders or traces...>` (default `runs/`): every `run-NN.jsonl` under
  them, recursively. Idempotent: a second backfill writes only runs that changed since (in practice
  the ones still running). `npm run stats -- list [--scenario <id>]` prints the stored runs, `where`
  the file.

The backfill of 2026-11-23 read every trace on this machine: the coordinator's scratchpads (z1h to
z7d, the c2, c3, cv1, cv2 checks), the main checkout's and the worktrees' `runs/` (the settlement
runs): 140 runs, 84 of them `z1-dragon-from-nothing`.

## 4. What the tab shows

`Runs`, beside Usage (`pipeline/ui/src/agents/RunsApp.svelte`, the figures from
`src/stats/aggregate.ts`, bundled as they are; `GET /control/runs` reads the store at each request,
the tab every 30 s while it is shown):

- **Filters** in one row: mode (all, vanilla, open), scenario (default the whole run, `z1`), version,
  a date range, finished runs only. Kept in the browser.
- **Figures**: runs (finished, running, succeeded), the share that reached the Nether and its median
  minute, the furthest milestone of any run, deaths and the share of runs with one, the median length,
  model calls a run.
- **Milestones reached**: each milestone's share of the runs, count and median minute.
- **Deaths by cause**: by the mob, or by the kind when no mob (lava, drowning, fall); the deaths by
  dimension above.
- **Each run, minute by minute**: one row a run, newest first, the track its length (dashed: no end),
  a dot at each milestone in its hue, a cross at each death; a row's tooltip says the whole run.
- **Progress over runs**: each run's furthest milestone in start order (a cross when it died), the
  mean of the last 8, and where the code version changed.
- **Where runs die**: per phase, the runs that got into it and the share that died in it.
- **Nether entry and death in the Nether**: each run that entered, its entry minute against the meals
  carried, a cross when it then died in the Nether; and the same counted by entry time (under 90,
  90 to 150, 150 to 210, 210 min or more) and by meals (under 16, 16 to 24, 24 or more).
- **By version**: per version, newest first, the share of its runs at each milestone, the median
  Nether minute, deaths a run, the median length.
- **Runs** and **Deaths**: tables sortable by any column.

The milestones' hues are the usage tab's palette in its fixed order, checked with the data-viz
validator against the panel (`#171b21`, dark): lightness, chroma, adjacent CVD ΔE ≥ 8.4, normal
vision ≥ 19.3, contrast ≥ 3:1. A death is a red cross (shape and colour), a mob's name is written with
a capital and a kind in small letters ("Drowned" and "drowning" apart).

What the 84 z1 runs say today: 24 % had the full gear (median 61 min), 17 % entered the Nether
(median 127 min), 11 % found a fortress, 7 % had the rods, none the pearls; 57 % died on the way to
the full gear; of the runs that entered the Nether between 90 and 150 min, 5 of 7 died there.

## 5. Checks

- Unit tests (`src/stats/stats.test.ts`, 20): the extraction from four fixtures cut out of real
  traces (z4a-s1 an early death, z5h-s8 a death at a fortress, z5d-s4 a timeout in the Nether,
  z4b-s2 the rods and a death in lava; `src/stats/fixtures/`, 220 KB, each giving the same record as
  its full trace), and from written traces (the End and the dragon, a trace with no end, deaths with
  no message, a mate's death, a trace without the clock); the death messages; the gear rule; the
  phase; the store (appended once, unchanged, replaced, the known version kept, a broken line); the
  store's file; the code version; the runner's call (recorded, a failure only said, off); the
  aggregates (filter, funnel, summary, causes, phases, trend, versions, the Nether buckets).
- `src/control/server.test.ts`: `/control/runs` from the store at each request, none when off.
- `npx tsc --noEmit -p .`, `npm test` (1578, 0 failed), `npm run check` and `npm run build` in
  `pipeline/ui`, `tests/test_planner_ui.py`.
- The tab in the browser on the backfilled store, from a control service of its own (read-only,
  its own registry folder): every panel, the filters (open: 6 runs), the tooltips.

## 6. Open points

- **Runs from older snapshots do not record themselves**: the hook is in the runner from this
  round on. z7a to z7d (snapshot 055c1fa) are in the store as `running`; a backfill after they end
  makes them whole (`npm run stats -- backfill <the scratchpad>`, any time, idempotent).
- **The fortress is inferred**, from what the trace already holds. A `fortress_found` record from
  mc.findFortress itself (where and when it saw the first nether brick) would make it exact; a body
  change, not made here.
- **No stronghold milestone** (the eyes thrown, the portal room found): no run has got there; when
  one does, `end_portal_frame` seen or the eyes' throws can be added (EXTRACTOR_VERSION bumped, the
  backfill writes every record anew).
- `npm run agent`'s long runs are not eval runs and are not recorded.
- The store is never compacted: a run read again with news is another line (a few KB), so thousands
  of runs stay small.
