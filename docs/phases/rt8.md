# Round rt8: the routers in short eval runs, and a check run's goal in other words

The last round of the rebuild the owner asked for on 2026-12-13 (no fixed word list decides any
more, the lists stay as the net; `docs/phases/rt1.md` to `rt7.md`). The owner's word for it: "a few
short evals with the router".

## The case

rt1 to rt5 were measured in series: the routers' calls alone, on labelled tasks, steps and
give-ups. What a run looks like with them was not seen: whether a goal in German or a vague one
is taken for a run for the dragon where the game is played, which packs a step is told and when
the working model reads them, and whether the start of the whole run in its English words is
what it was. An eval's goal is its scenario's, so the first two could not be asked of a run.

## The change

- **`EVAL_GOAL`** (`src/eval/stages.ts`: `GOAL_ENV`, `goalInOtherWords`; `src/eval/runner.ts`): a
  check run's goal in other words. The scenario's start, success condition and budget stay, the
  task's words are the variable's; the trace's `run_start` says `goalFrom`. Only for a check run
  (`--check`, a self-test agent): without it the run ends at once as `harness_error`, since a run
  with another goal than its scenario's is none of that scenario's for the statistics. A knob of a
  measurement, so in the code alone (no line in `.env.example` or the guide).
- Nothing else: this round changes no text a model reads.

## Tests

- `src/eval/goalWords.test.ts`: unset and empty are the scenario's goal; set with a check run, the
  words trimmed; set without one, refused.
- `npm run typecheck` clean; `npm test`: 5,782 of 5,791 pass, 5 fail, all known (10z; 19f5's vines
  under load; three of `src/supervisor` with Windows paths).

## The runs

All on 2026-12-13, on this Mac, each a check run (no record in the statistics) on a test server
with a new world of a random seed that the eval made and removed, one at a time, the working model
and the routers' model both `gpt-6-luna` (no `BRAIN_ROUTER_MODEL` named). The first three are the
whole run's scenario cut to minutes by `EVAL_MAX_SECONDS`: a start, not a whole run. Each ended in
order as a timeout with no death. The second one's goal was "Kill the ender dragon." in German.

```bash
EVAL_MAX_SECONDS=480 npm run eval -- -s z1-dragon-from-nothing -a brain --check --out runs/rt8/z1-en
EVAL_GOAL="<the goal in German>" EVAL_MAX_SECONDS=360 npm run eval -- -s z1-dragon-from-nothing -a brain --check --out runs/rt8/z1-de
EVAL_GOAL="complete minecraft" EVAL_MAX_SECONDS=360 npm run eval -- -s z1-dragon-from-nothing -a brain --check --out runs/rt8/z1-vague
BRAIN_BUILD=auto EVAL_MAX_SECONDS=480 npm run eval -- -s z1-dragon-from-nothing -a brain --check --out runs/rt8/z1-en-auto
BRAIN_BUILD=auto npm run eval -- -s t2-stone-pickaxe -a brain --check --out runs/rt8/t2
```

The last two were made after the first three were read: the scenario's goal once more with the
eval's own build switch (this Mac's `.env` has `BRAIN_BUILD=on`, see the tools below), and a short
scenario that is no run for the dragon.

### The task's route

| Goal | `endRun` | `endStay` | Groups | By | The router's reason |
| --- | --- | --- | --- | --- | --- |
| the scenario's ("Kill the ender dragon. You start as a new player ...") | true | none | none | model, 0.7 s | "play from a fresh start through the End and kill the ender dragon" |
| "Kill the ender dragon." in German | true | none | none | model, 0.9 s | "The task is to kill the Ender Dragon" |
| "complete minecraft" | true | none | none | model, 1.5 s | "complete Minecraft, which means playing through to and killing the Ender Dragon" |

The loop's `brain_start` has `endRun: { on: true, by: "route" }` in all three: the body is told by
the router's word. The English word lists of `src/brain/endRun.ts` say no for the second and the
third goal (no "dragon" and no "the end" in them), so before rt1 the body's rules of a dragon run
(the bow lock, the End kit, the held give-up) were off for both.

### The packs, step by step

Seconds are since the run's start. "Told" is the note that ends the `update_plan` result which
began the step (a pack not in the conversation yet); a pack the model had read already is named
to the trace only.

**The scenario's goal** (480 s; 9 calls of the working model):

| s | What |
| --- | --- |
| 1 to 3 | the model reads `nether`, `stronghold`, `end_fight` by itself, before any plan |
| 5 | plan of 6 steps; step 1 "Gather wood, tools, early food, and prepare surface kit": `food`, told |
| 6 | reads `food` |
| 47 | step 2 "Mine iron and assemble Nether/End survival kit": `end_fight`, `nether` (both read: nothing told); after ore: yes |
| 45, 181 | wooden pickaxe, stone pickaxe in the inventory |

**"Kill the ender dragon." in German** (360 s; 9 calls):

| s | What |
| --- | --- |
| 2 to 3 | reads `stronghold`, `archery`, `end_fight`, `food`, `nether` by itself |
| 5 | plan of 6 steps (in English); step 1 "Gather wood, food, and basic survival tools": `food` (read: nothing told) |
| 127 | step 2 "Mine stone and craft stone tools": no pack; after ore: no |
| 214 | step 3 "Acquire iron, armor, shield, and Nether supplies": `food`, `nether`; after ore: yes |
| 156, 211 | wooden pickaxe, stone pickaxe in the inventory |

**"complete minecraft"** (360 s; 9 calls):

| s | What |
| --- | --- |
| 4 | plan of 5 steps at once, no pack read before it; step 1 "Prepare basic tools, food, and wood": `food`, told; read in the same second |
| 86 | step 2 "Obtain iron gear, food stock, and portal materials": `food`, `nether`; `nether` told and read in the same second; after ore: yes |
| 87 | reads `stronghold` by itself |
| 85, 125 | wooden pickaxe, stone pickaxe in the inventory |

**The scenario's goal again, `BRAIN_BUILD=auto`** (480 s; 52 calls): the route as in the first run
(a dragon run by the model, no group). A plan of 5 steps at 3 s with no pack read before it; step 1
"Gather initial wood, make tools, and secure early food": `food`, told, read at 4 s; step 2 at
281 s "Build iron gear, food stock, and portal supplies": `food`, `nether`, `obsidian`, the last
two told and read at 282 and 283 s; after ore: yes. The many calls are the world's: the spawn
(seed -3437261430002839733) lies among powder snow, the reflex `off_hurting_block` took the body
over 11 times, the health fell to 0.7 and no stone pickaxe was made in the 8 minutes. Nothing of
that is a router's; it is listed for whoever has the body's part.

**`t2-stone-pickaxe`** ("Obtain a stone pickaxe. You start with an empty inventory."; success after
86 s, 7 calls): `endRun` false by the model's word ("standard survival tools suffice"), no group;
four steps (logs, the wooden pickaxe, cobblestone, the stone pickaxe), each asked of the step
router in 0.6 to 0.9 s and none given a pack or a mark; no pack read.

Every pack a step was told was read in the working model's next call. No step's call failed; each
took 0.7 to 1.0 s. The mark "after magma cubes" was false throughout, as it should be so early.

### The scenario's goal against the runs of before

The comparison is the first 480 s of the 25 traces of the cloud batch `tobyclara2` (2026-12-11:
the same scenario and goal, the task's route and the packs by the rules, before rt1).

| | tobyclara2, 25 runs | this run |
| --- | --- | --- |
| route | by the rules: no record in the trace | by the model: `agent_task_route` |
| packs read in 480 s | `food` in 16 runs, `stronghold` 13, `nether` 13, `end_fight` 9, `archery` 5, `endermen` 4; none in 3 | `nether`, `stronghold`, `end_fight`, `food` |
| when | median second 2 to 3 | seconds 1 to 6 |
| tool calls, plan steps, `update_plan` | median 8, 5, 1 | 8, 6, 1 |
| wooden pickaxe | median 2.4 min (24 runs had one) | 0.8 min |
| stone pickaxe | median 3.1 min (9 runs had one) | 3.0 min |

The first request, compared line by line with a run of that batch (`vb-tobyclara2-01-toby`):

- **The system prompt** differs in the lines of two rounds of another session that are not this
  rebuild's (stone1: the wood budget and the stone tools; smelt1: `mc.smelt`'s line). No line of
  rt1 to rt8 is in it.
- **The first message**: the pack list no longer marks `end_fight` "[fits this task: ender dragon,
  dragon]" and `stronghold` "[fits this task: before end_fight]" (rt2: with a step router the list
  marks a step's packs, and a first context has no step yet). The rest is the world's (place,
  blocks in sight) and that batch's personality (its profile, which an eval run here has off).
- **The tools**: this run has six building tools more (`use_chests_at`, `build_structure`,
  `build_status`, `wait_build`, `build_stop`, `build_take_down`): this Mac's `.env` has
  `BRAIN_BUILD=on`, which gives them to every task whatever the route says; the cloud's runs had
  the eval's `auto`. The route named no group. With `BRAIN_BUILD=auto` (the fourth run) the list is
  that batch's, the same eleven names.

### Cost

At the settings' price of `gpt-6-luna` (0.10, 0.01 and 0.50 dollars a million input, cached input
and output tokens):

| Run | Working model: calls, input (cached), output | Routers: calls, input, output | Dollars |
| --- | --- | --- | --- |
| scenario's goal, 480 s | 9, 243,531 (210,212), 1,186 | 3, 7,189, 200 | 0.007 |
| German, 360 s | 9, 258,886 (222,390), 1,227 | 4, 9,245, 235 | 0.007 |
| vague, 360 s | 9, 191,871 (160,973), 991 | 3, 7,009, 225 | 0.005 |
| scenario's goal again, 480 s | 52, 2,738,829 (2,641,394), 20,159 | 3, 7,145, 201 | 0.047 |
| `t2-stone-pickaxe`, 86 s | 7, 102,323 (84,378), 1,065 | 5, 11,312, 269 | 0.004 |
| all five | 86 | 18 | 0.07 |

The routers' calls are a tenth or less of a run's cost here: one a task and one a step begun.
The table of "the scenario's goal against the runs of before" is the first run's; the fourth
began in powder snow and is no run to compare a pace with.

## Not tested, open

- Minutes of a start, one or two runs a goal: no number here says how a whole run goes with the
  routers.
  A whole run was not part of this round's go. What the body does with the flag for a German or a
  vague goal (the bow lock, the End kit before the portal, the held give-up) begins hours later
  and was not seen.
- No scenario with chat, a team or sub-agents was run: rt4's number for a part and for later
  lines, rt6's ruling and rt7's judge are measured in their series and unit tests only (rt6 and
  rt7 are off in an eval run, as chat4 and chat5 are).
- A step's packs were told and read in three starts; the later steps of a dragon run (the
  fortress, the pearls, the stronghold, the End) were seen in the step series' labelled plans
  only.
- The first context marks no pack any more (rt2). In these four starts of a dragon run the model
  read the packs of the End and the Nether by itself before its plan in two, and in the two others
  (the vague goal, the scenario's goal the second time) only what its steps were told; in
  tobyclara2's first 8 minutes 9 of 25 runs read `end_fight` and 13 `stronghold`. Whether a run
  that reads `end_fight` only at its End step plans worse before it is not known.
- The fourth run's powder snow (not this rebuild's): `mc.digDown` and `mc.mine` at powder snow
  failed three times with "cannot dig powder_snow ...: given up 0.0 s into the dig, it left the
  crosshair: the look could not follow it (0 degrees in a tick)"; the reflex `off_hurting_block`
  began 11 times, and its line after the first says the body was "still in powder snow" at its end.
- `EVAL_GOAL` changes the words only: a goal that asks for something else than the scenario's
  success condition checks is the caller's mistake, and nothing notices it.
