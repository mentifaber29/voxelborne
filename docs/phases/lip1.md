# Round lip1: a run of water at a lava's lip: no jump while wading, sneak at the edge, and out of the run by itself

Directly on `main`, in the owner's session of 2026-12-11, together with burn1 (`docs/phases/burn1.md`: what happened after the
fall). Another session worked on flow1 in the same checkout at the same time and changed `src/body/reflexes.ts` and `AGENTS.md`
too: this round's commit holds only its own files and its own hunks.

## 1. The case

Toby, the owner's agent of `npm run up` in the owner's own singleplayer world opened to LAN
(`runs/2026-12-11_agent_Toby.jsonl`). `mc.castPortal` had worked at a lava lake in a cave, (223..232, 23, -9..-3), and
was cut by the standstill watch at 45:06 with the frame half cast. Its water stayed in the world: a source at (229, 24, -10) and
its sheet over the cast's obsidian, the thin end (level 7) along the lake's lip, (224, 24, -8) to (227, 24, -5). The cave's roof
is two over the floor there.

- 45:47 to 46:23 `mc.goTo(223, -5)`: "no progress for 12 s at (226.7, 24.2, -4.7)".
- 46:27 the model reads its place: (223.9, 24.2, -6.9). The floor's top is 24: the body is afloat 0.2 over it, and its middle is
  over a lava cell of the lake, (223, 23, -7).
- 46:32 to 47:04 `mc.goTo(219, -5)`: "no progress for 12 s at (223.7, 24.2, -6.7)".
- 47:07 a lava bucket's pour refused (the lava would run onto the body).
- 47:13 to 47:45 a block mined over the lip, then `mc.goTo(224, 27, -8)`: "unreachable ... no progress for 12 s at (223.7, 24.2,
  -6.7); and swimming: cannot swim there".
- 47:48 the next program, a dig; 4.2 s in: "reflex escape_lava: in lava".

Two and a half minutes at the lip, three walks refused, nothing in the body that answers a body the water presses against a lava
lake's lip, and then it went in. The owner's words (2026-12-11): the lava guard has to keep it out under every circumstance;
maybe the water pushed it in while it jumped up, or it let go of shift at the edge. In running water it is to walk without
jumping, at the lava's edge hold shift, and get out of such a place by itself: against the run as a rule, and if need be by a
block set at the edge into the lava, building its way out.

## 2. The cause, measured offline

The site in kind in the bot's own physics (`src/body/testing/jumpLab.ts`; `src/body/lavaGuardLip1.test.ts`): a floor from x 0
east, a lava lake west of it, a source seven cells up the floor, its sheet's level 7 at the lip; a roof two over the floor, or none.

- prismarine-physics reads every water block a body's box touches as water to swim in, the thin end of a run (a ninth of a block
  high) too. In water the jump key is no jump but the swim up, 0.04 a tick, and mineflayer-pathfinder holds the jump whenever
  the body is "in water". So a walk through a sheet one deep lifts the body off the floor: under a roof two over the floor it
  hangs at 0.2 over the floor (Toby's y of 24.2), in the open it bobs.
- A body off the floor has no edge: vanilla's sneak holds a box on the ground only. The run (0.014 a tick) carries it on.
- The guard's own keys did the same: its retreat was `{forward, jump}` in water, and the keys it let go to held no sneak in
  water (`letGoKeys`). And a previewed way counted as safe, "in water", as soon as the body was slow in a water cell, sinking
  beside the floor's edge with a hair of its box in the lip's cell too.
- So with no key at all, set two cells up the run: without the guard in the lava at tick 46. With the guard as it was: afloat at
  the lip with its middle out over the lake for 80 and more of the last 100 ticks, held there only by the guard's retreat keys
  in the last hair of the water cell, the guard saying "nothing keeps it off: the keys as they are" (8 times in 300 ticks). That
  is Toby's place for two and a half minutes. Whatever turns the look then (a dig's `lookAt`) turns where the held forward key
  pushes: the likely last step. The trace of `npm run agent` did not hold the guard's lines to say so (section 3, the trace).

## 3. The change

**The guard** (`src/body/lavaGuard.ts`, `lipKnobs`, each on; off is the line):

- `wade`: a body wades where the lowest cells the physics reads its water from hold water one deep over a solid floor
  (`wadesAt`, pure). Wading with lava or a deadly fall in reach (the guard's gate, as for everything it does), the jump is not
  pressed, whoever holds it: the body walks on the floor, as a player in water under its knees does. Pressed against a block it
  is pressed (the step up a bank out of the water). Said once a spell: "wading (water one deep on a floor) with lava or a drop
  in reach: the jump not pressed, the body kept on the floor".
- `sneak`: the keys the guard lets go to hold sneak while the body wades, in its previews and for the body, and its retreat
  presses no jump there. The edge then holds the box on the floor against the run.
- `held`: a previewed way ends "in water" only where the water holds the body: on the floor, or its middle's own column water.
- Away from lava and deadly falls nothing changes: the gate is the guard's own.

**Out of the run by itself** (`src/body/runLip.ts`, the reaction `leave_run` in `reflexes.ts`; `runLipKnobs.leave`, `.build`):

- When: the body in water whose run carries a body left alone into lava (`lavaFlow.ts waterPullsIntoLava`), no key held by
  whoever steers, for 2.5 s (`RUN_HELD_MS`); between programs and into a program that stands there (its dig or wait is cut).
  Not while `mc.castPortal` or `mc.obsidian` is in flight (their stands in their own water are theirs), not with a mob in the
  sword's reach, and after a try that did not get out not again for 20 s. The body's own treading (6i holds the jump of an
  idle body in water) no longer hides the body from it: the guard does not press that jump while the body wades in its reach,
  the body lands, the treading lets go, and no key is held.
- The way (`runWayOut`, pure; within 12 blocks, steps to the four sides, level, one up, one down): on foot through water one
  deep and over dry floor to the nearest dry stand with no lava beside it, against the run as a rule; where there is none, with
  blocks carried, to such a stand over lava cells at the floor's level that are covered first (6 at most); with neither, on
  foot to water that runs to no lava.
- The walk: cell by cell by the keys (`fireWayOut.ts walkToCell`), the guard under them. A step up out of the water is steered
  (`stepUpAim`, pure): the run carries a body along a bank past a gap one cell wide, so the look leans against the offset and
  the jump is held only with the box in line.
- The blocks: at the edge, sneaking, 6z's hands (`lavaEscape.ts wallOff` and `toTheEdge`, now exported; `wallOff` with `open`
  sets into the air over a lake one lower too), then onto the block at a sneak to its middle.
- The line the model reads: `leave_run: standing in water that runs into the lava at (x, y, z), N blocks on: out of the run;
  out of the water's run to the lava at (x, y, z): on foot against the run to dry ground at (x, y, z)`, or `... 2 cobblestone
  set into the lava at (...), (...) and over them to dry ground at (...)`.
- With no way out (walls round the run and no block carried) the body is not taken: a reaction every 20 s would only cut the
  dig or the build the model gets out by. The way is looked for before the body is taken (`noWayOutOfRun`), and again every
  5 s; the model is told once a minute, as the event `leave_run: standing in water that runs into the lava at (x, y, z), N
  blocks on; no way out of it found within 12 blocks (...): held at the edge by a sneak meanwhile. Dig or build a way out from
  here (mc.mine, mc.place), or take the water's source up with a bucket`. The guard's sneak holds the body at the lip meanwhile.

**A walk begun in such a run** (`runLip.ts outOfRunFirst`, called at the top of `nav.ts runGoal`; `runLipKnobs.first`): a
program's walk (not a reaction's, not in `mc.castPortal`'s or `mc.obsidian`'s own water) that begins with the body in a run that
carries to lava goes out of the run on foot first, by the reaction's own way with nothing built, and is planned from where that
ends; with no way on foot it plans as before. Found on the server test's open site without its roof: the walk's plan from the
run's cell was "a block set beside the run and a jump up onto it" (the plugin weighs a step out of water dearer), a jump a
wading body in the guard's reach does not get. The guard held the walk at the lip through its two replans and it ended "the
way runs into lava ...: the body's guard held the keys back", 3 of 3, with a cobblestone left beside the run; under the roof
(no room for that jump) the same walk had got there 4 of 4. With the first step: out of the run 4.4 s after the walk began,
then the walk to its goal, no block set. Written to the trace as `run_left` (an eval's runner and `npm run agent`).

**The trace** (`src/brain/bodyNotes.ts`): `npm run agent` now writes the guard's stops (`lava_guard`), a walk planned again for
one (`lava_replan`), a walk's first step out of a run (`run_left`) and the lava escape's lines (`lava_escape`) into its trace, as
an eval run does (wall2 wrote `walls` only).
Toby's trace has none of them: what the guard said in those two and a half minutes is not known.

**The overlay** (`src/overlay/state.ts`): the reaction's label, "Out of the water's run", a need.

## 4. Tests

- `src/body/lavaGuardLip1.test.ts` (10, offline with the bot's own physics; the line is `lipKnobs` all off):
  - `wadesAt` by the cells the physics reads its water from.
  - Under a roof two over the floor and under the open sky, each: carried by the run with no key (no guard: in the lava; the
    line: afloat 80 and more of the last 100 ticks, its middle over the lake; the fix: on the floor at the lip, y 1, "every key
    let go, sneak held", never "nothing keeps it off"); the pathfinder's walk on across the lake, the jump held in water (the
    line afloat, the fix on the floor, "wading ... the jump not pressed"); the ways out still go (up the run, sideways out of the
    sheet, along the lip).
  - Away from lava the guard changes nothing: a jump in water one deep is pressed, no line said.
  - The step up out of the run onto a bank one cell wide, three cells up the run, two cells from the lava and at the lip, from
    the cell's middle and from its downstream edge: steered (`stepUpAim`) it stands on the bank within 120 ticks (13 to 33
    measured), never in the lava; the look straight at the cell with the jump held never lands (the run carries the body along
    the wall past the gap). `stepUpAim`'s cases.
- `src/body/runLipLip1.test.ts` (7, pure): a stand, a cell to cover, a way's end; at the lip the way is sideways out of the lane to
  dry floor, nothing covered; between walls the dry end is past them, up the run; with no way on foot, over two covered lava
  cells to the shore, and with one block or none to still water, as across a lake wider than six cells; a step up a bank, not
  under a roof, a step down; the look before the body is taken (a way: nothing said; none: the words); a walk's first step does
  nothing out of a run to lava, with no way on foot (blocks carried or not) and with its knob off.
- `src/brain/bodyNotes.test.ts` (3): the guard's stops, a replan, a walk's first step and the escape's lines are written as an
  eval writes them. `src/overlay/state.test.ts` (9) as before.
- `src/body/runLipLip1.itest.ts` (6 cases; `npm run test:file -- src/body/runLipLip1.itest.ts`; `LIP1` the cases, `LIP1_REPS`,
  `LIP1_ROOF=off`, `LIP1_TRACE=on`: the body every 4 ticks with the intended and the real keys, the walk's plans and replans,
  the blocks that change at the lip): the site by command at a place of its own, a floor of obsidian, the lake level with it, a
  roof of stone two over the floor, the source seven cells up the floor (the server runs the sheet to the lip itself; near the
  lip it is a lane one cell wide). The bot in iron with a pickaxe, set into the run two cells up from the lip. Arms: line
  (`lipKnobs` and `runLipKnobs` off), guard (`lipKnobs` on), first (and `runLipKnobs.first`), fix (all on). The fix is asserted,
  the line measured.

  | Case | Arm | Under the roof | Under the open sky |
  | --- | --- | --- | --- |
  | carried: no program | line | 6 of 6 afloat at the lip, y 1.19 to 1.2, off the floor all of its last 5 s, its middle over the lake; the guard "nothing keeps it off: the keys as they are" from 2.1 s | 2 of 2 afloat, y 1.06 to 1.4 |
  | | guard | 6 of 6 on the floor at (-0.29, 1, 0.5), "every key let go, sneak held" | 2 of 2 |
  | | fix | 6 of 6: leave_run 3.3 to 3.8 s in, "on foot against the run to dry ground", at (1.3, 1, 2.4) | 2 of 2 |
  | walk: 6 s at the lip, then `mc.goTo` to dry floor beside the sheet | line | 6 of 6 there, afloat 54 to 60 % of the way's end | 6 of 6 there |
  | | guard | 6 of 6 there, off the floor 4 % | 0 of 6: held at the lip, "the way runs into lava ...: the body's guard held the keys back" after 31 s, a cobblestone set beside the run; never in the lava |
  | | first | 2 of 2 there | 2 of 2 there: out of the run 4.3 to 4.4 s after the walk began, no block set |
  | dig: 6 s at the lip, then the roof's column over the lip mined from below (Toby's last programs) | line | 2 of 3 afloat with 0 ticks in the lava; 1 of 3 in the lava 3.1 s into the program (Toby: 4.2 s), 20 ticks, the program cut by escape_lava | nothing to mine |
  | | guard | 3 of 3 on the floor at the lip, the three blocks mined, 0 ticks in the lava | |
  | | fix | 3 of 3: leave_run 3.8 s in, the blocks mined from dry floor, 0 ticks in the lava | |
  | bank: walls along the run, a bank one high three cells up it | fix | 6 of 6 on the bank, (3.5, 2, -0.3), 11.5 s | 2 of 2 |
  | build: walls along the run, the lake two wide, 16 cobblestone | fix | 6 of 6: 2 set into the lake at the lip, over them to the shore, 14 left, 7.8 s | 2 of 2 |
  | nobuild: the same with no block | fix | 4 of 4 on the floor at the lip, no reaction, told once a minute (before the look came first, 4 of 4: a leave_run that found no way, again every 20 s) | 1 of 1 |

  Ten runs of the file or of single cases, each on a test server of its own: three with the first version (5 cases; the third
  without the roof: the walk's guard arm red, which led to the walk's first step), three of the walk alone with the trace, and
  four with the round as it is (the walk without the roof; the whole file under the roof with 2 reps, 5 of 6, the sixth red for
  the test's own state: "no way" is said once a minute, and the second rep came within it; the reflexes' start now forgets it,
  as it forgets a flight's quiet; that case again with 2 reps; the whole file without the roof, 6 of 6).
- Toby's last step came once on the line: in the last run's `dig`, afloat at the lip at y 1.2 with the guard saying "nothing
  keeps it off: the keys as they are" (2.1 s on, and again at 8.9 s, "no key would touch the lava ... in 4 ticks"), the body
  was in the lava 3.1 s into the dig, as Toby was 4.2 s into his. In the line's other two reps of `dig` and in every other case
  the line stayed out for the watch's length. The guard and fix arms: 0 ticks in the lava in every rep of every run.
- The neighbours, one run of 16 files on a test server of its own: `lavaLoop6z` 4, `lavaBurn17j` 1, `afterLavaBurn1` 3,
  `lavaDrill11j` 6, `letGo13p` 4, `shoreFall13r` 4, `castLake9o` 1, `castPour12u` 1, `castPortal7u` 7, `castPortal` 5,
  `castCave9c` 10 (ten casts in a cave, "in lava 0 samples" each), `obsidian` 7, `underwater` 20, `walk1` 15, `sea25d` 1: all
  green. `lavaEscape` 7 of 8: 5z's `mc.mine` from two up beside the lake ended "nothing to mine at (8601, 153, 8600): it is air"
  at its second block; the file again alone, 8 of 8. That site has no water, so none of this round's code acts there; what took
  the block in the first run was not looked into.
- `npm run typecheck` clean. The whole unit suite (`tsx --test "src/**/*.test.ts"`, four files at a time), 5515 tests: in its
  first run 5 red, two of them this round's and mended (`climbRule.test.ts` reads every `stepUp(ctx` in the body's code as a
  pillar's step up: the bank's step is `ontoBank` now; `nav.test.ts`'s bot has no `blockAt`: `runToLava` asks for it first).
  Again: 5507 pass, 4 skipped, 4 red, none of them this round's: three of `src/supervisor` that are red alone too on this Mac
  and import nothing this round touched (`boxControl.test.ts`: "C:\checkout and C:/checkout are one directory";
  `programs.test.ts`: taskkill's `system32` path; `supervisor.test.ts`: "stop and remake are refused while the lock is held"),
  and `pathBudget.test.ts`'s timing of a planning loop's turn, green in the first run and alone (8 of 8).
- After those two mends the server test once more under the roof: 6 of 6, the measures as in the table (the line's `dig` rep
  above is this run's).

## 5. Open

- Measured offline in the bot's own physics and on a test server at sites built by command. Not seen in a game, and no run
  with a model: what the model does with `leave_run`'s lines is not known.
- The owner's word was "in running water it walks, no jumping". The jump is left out where it kills: for a body that wades with
  lava or a deadly fall in the guard's reach. Anywhere else the walk's jump in water one deep and the idle treading (6i) lift the
  body off the floor as before: the plugin's ways out of water (6m, 7m, 8f) and every walk through a stream rest on them.
- Toby's last step into the lava came once in three reps on the line and never with the guard's rules; why that rep and not
  the others (which tick the dig's look turned the keys) was not looked into. What refused his three walks is not rebuilt (the
  cave round his lake is not known).
- A walk leaves the run first only where it begins in one. A walk that comes into such a run on its way and is planned again
  there is the plugin's: under the open sky its plan out of a wading cell may be "a block beside the run and a jump onto it",
  which the guard does not let a wading body do; the walk then ends "the way runs into lava" with the body held at the lip (the
  server test's guard arm), and the next walk begins with the first step, or `leave_run` takes the body 2.5 s after the keys
  are let go. A reaction's walk (a flight) that begins in such a run is planned as before.
- `leave_run` and the first step walk water one deep and dry floor within 12 blocks, step up a bank one high and (the reaction
  only) cover lava at the floor's level or one under it, 6 cells at most. No way through deeper water, none that digs, none past
  12 blocks. With no way the model is told once a minute and the guard's sneak holds the body: it stays there until the model
  digs, builds or takes the source up.
- In `mc.castPortal`'s and `mc.obsidian`'s own water there is no `leave_run` and no first step, but the guard's rule holds there
  too: a wading body beside the lake presses no jump.
- Before a walk is planned, a body that stands over a block's edge is set onto the middle of its block (`nav.ts ontoItsBlock`,
  5q): at a lip that is 0.8 blocks up the run in one tick, no player's move. As before this round; the guard arm's walks under
  the roof began so.
- burn1's open point stands: after the meal put_out_fire still walks toward water it cannot step into directly.
