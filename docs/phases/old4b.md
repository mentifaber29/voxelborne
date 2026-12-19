# Round old4b: headBlock7i's "craft" (the table from the water, the step out of the water) and survival's enderman with no blow

Branch `rework/phase-old4` (its tip `fdd85822`, old4's review, is in main), worktree `.worktrees/old4` (`node_modules` a
junction). The brief, the coordinator's after old4's review:

- **Case 1, headBlock7i "craft"** (old4's open point 6): 7i's rule (no station set down from the water) for the `early_gear`
  chore's crafts too, each station's placing reported with the whole reaction lines, measured with `HEADBLOCK7I_REPS=20`. The
  other half, the walk onto the dry step that counts as a cave, is asked of the owner: the caves guard not changed, but how
  often each cause makes the red measured, and the narrow change prepared behind a knob that is off.
- **Case 2, survival's enderman with no blow** (old4's open point 7, and the review's red on test server 2 beside six whole runs
  of z25: "at low health under a ceiling three up ...": "hit it 0 times, moved 1.7 blocks: []"): the reflex tick traced on the
  case under load, the cause fixed narrowly so that both enderman cases hold under load, at least 10 reps of each beside load.
  The owner wants every test green.

Server jobs one at a time behind the CPU gate (`tools/coordinator/gate.mjs`), each `npm run test:file -- --keep`, beside the
z25 runs (five agent runs in the box and eleven test servers up while this round measured). The runner took whatever kept
test server had no job: 6, 2, 8, 11, 1, 7 and 3 in turn; none was cleared or stopped. Scratch, not committed: the session's
scratchpad `old4/` (job scripts, logs `b/*.log`, the diagnostic copy of the enderman drills).

Outcome: both drills green on the round's final code beside the load, but for the step the owner is asked about.
headBlock7i "craft": 20 of 20 with the cave knob on (craft20n), 19 of 20 with it off (craft20m: the one red the cave guard's,
which stays until his word); its other red, the table "from the water", was the drill's setup (the client still holding a
table the lay had taken away), not the `early_gear` chore, which sets every table from dry ground through 7i's rule already.
survival's enderman drills: 60 of 60 (surv20d) and the whole file 47 of 47; the cause of "hit it 0 times" was the drill's
enderman, calm by the game's flag, and once a follow of the fight's approach that stood out of reach. One behaviour change
(`src/body/endermanFight.ts`, `fightKnobs.refollow`, on), one prepared and off (`src/body/bareCave.ts`,
`caveStepKnobs.outOfWater`), the rest test setups with their evidence. Commits: `acd779bb` (the change and the drills)
and the record.

## 1. Case 1: headBlock7i "craft"

The drill (7i, z1q-s5 at 7.31 min): the bot held afloat at the top of a flooded pit beside a dry cave, the model's own
`mc.craft("furnace")` (a table to set down), then its `goTo(nearestLand())`. Its asserts: alive, no station set down from the
water, out of the water at the end, no drowning hurt. The runs:

| Run | Code | Server | Reps | Cave refusal (stays in the water) | The site's table cell read wrong (craft 15 s out) | Green |
| --- | --- | --- | --- | --- | --- | --- |
| craft20 | the line, the report whole | 2 | 20 | 2 (reps 4, 20) | 2 (reps 9, 14), both a table "from the water" | 16 |
| craft20d | the same, and who calls the bot's placing (diagnostic) | 11 | 20 | 1 (rep 6) | 4 (reps 3, 5, 7, 10), all a table "from the water" | 15 |
| craft20k | `CAVE_STEP_OUT=on`, and the server's word on the table cell (diagnostic) | 1 | 20 | 0 | 3 (reps 14, 15, 20), two of them a table "from the water" | 18 |
| craft20m | the setup's fix, the knob off (the default) | 7 | 20 | 1 (rep 6) | 0 | 19 |
| craft20n | the setup's fix, `CAVE_STEP_OUT=on` | 3 | 20 | 0 | 0 | 20 |

craft20d ran twice at once by this round's mistake (section 4); its log is one of the two runs of the same code.

### 1.1 The table "from the water" was not the chore's

The report now carries each station that comes down in the drill's box, at the moment the client gets its block
(`stationLog`): where the bot stood, the body's own reading of the water round its box (`wayOut.ts` `overWater`, the reading
of 7i's `stationRefusal`), the test's reading, the reaction under way and whether a program ran; and the reaction lines and
the program's error whole (cut at 260 and 300 characters before, which lost old4's craft10 rep 3).

- **The `early_gear` chore's tables:** 93 in the 100 reps of the five runs, every one at (-3045, 47, -5453),
  "on the ground, no water round its box, the test's wet none, reaction early_gear". The diagnostic of craft20d and craft20k
  (a wrapper round the bot's placing, now removed) caught each of the chore's 39 placings there, every one "over water
  false" and every one from `crafting.ts` `setDownStation`, whose `stationRefusal` is 7i's rule. The chore's crafts go through
  that rule already, and its gate (`earlyGear.ts` `earlyGearWanted`) asks for the ground under the feet and the eyes out of
  the water besides. No change to the chore.
- **The red's table at (-3045, 47, -5454)** is the site fixture's own table cell (the cook reflex's table of the run, at 7.31
  min), which `layPit` sets to air (`PIT_BEFORE`). In all eight reps where a table stood there after the craft (craft20 2,
  craft20d 4, craft20k 2) it came 0.20 to 0.31 s after the craft began, while the model's program ran and no reaction did, and
  the bot's own placing was not called (craft20d, craft20k). craft20k asked the server (`execute if block`): after the lay the
  server held no table in the cell in all 20 reps, while the client still read `crafting_table` in 19 of them; at the craft's
  start the client had caught up (air) in 17 and still read the table in 3 (reps 14, 15, 20). Those three were the reps whose
  craft ran into its 15 s, and in two of them (14, 20) the server held a table in the cell from 0.26 and 0.31 s. That fits
  `mc.craft` taking the table it saw for one standing there and clicking it: a click on a cell the server holds as air or water
  places what the hand holds there. By the test's reading (the cell under the middle is the pit's water) that table was set
  from the water. All 17 reps whose client had caught up crafted (the craft's own refusal while in the water, "a player sets a
  crafting_table down from dry ground", as it is to). A drill's setup, not the body.
- **The setup's fix** (`headBlock7i.itest.ts` `layPit`): after the pit's cells are set, the drill waits until the client holds
  each of them as the server does (the server's word, `execute if block <the client's block>`), sets a cell that does not
  agree within 2 s once more through bedrock (so that the server sends it anew), at most three times, and fails the setup in
  words if it still does not agree. After it (craft20m, craft20n): no craft ran into its 15 s and no table stood in that cell
  in 40 reps.

### 1.2 The step onto the dry cell that counts as a cave (asked of the owner; the knob off)

How often: 3 of the line's 40 reps here (craft20 reps 4 and 20, craft20d rep 6), all held at 47.1 (afloat over the water),
each "goTo ...: refused, its way goes into an open cave at (-3045, 47, -5454) ... not into a cave out of full gear: 0 of 18
points", the bot left in the water. With old4's 19 reps (final1 rep 2, craft10 rep 6) and the base log's 2 (rep 2): 6 of 61
reps of the line. The other cause (1.1): 6 of the same 40 here.

The prepared change (`bareCave.ts`, `caveStepKnobs.outOfWater`, `CAVE_STEP_OUT=on`, **off by default**): in `caveWalkVeto`, a
bot not in a cave whose walk begins in or over the water (`overWater` at its place) is let go when the walk's first cell of a
cave is its last cell and every cell before it is wet (water in the cell or under it: swum through or afloat over); the pure
check is `stepOutOfWater`. A way that goes on past the first dry cell, or crosses dry ground before it, is judged as before,
and every walk on from that cell too (in a cave: one that ends in one is refused, 9q). With it on: craft20k 0 cave refusals in
20 reps, craft20n 0 in 20 and the drill green 20 of 20 (with the setup's fix). Unit test: `bareCave.test.ts` (the step out
afloat and swimming; not a way on past the dry cell, one begun dry, one that crosses dry ground first, or one that ends in the
cave the bot is in; the knob off by default).

## 2. Case 2: survival's enderman with no blow

The three drills of 4b (2026-11-13, "an enderman when the climb fails"): an enderman summoned two blocks off and hit once by
the bot, the bot hurt to 7 with little saturation, the reflexes started; their asserts: the bot hit it (or moved 2), and the
reaction's words.

### 2.1 What the tick did

A diagnostic copy of the drills (each rep's tick: the enderman's flags of `gaze.ts`, the keys, the pathfinder, the reflex's
words; removed) ran 180 drills beside the z25 load:

- **"No reaction at all" is a misreading of `[]`.** The body's `reflex` event is written when a reaction ends; the drill reads
  the events after its 4 or 12 s. With the old setup `climb_away` took 139 of 140 drills (ediag1, 2, 4), at about 0.3 s ("it
  is on the bot, no time to climb"), and its fight (`endermanFight.ts`, through `fightEndermanThenPearl`) was still on when
  the test read. The enderman was known all the time (in sight, `mobKnown.ts`), and the bot's hit was counted: the body reads
  an enderman it struck as hostile (`observe.ts`).
- **The game held the enderman calm.** Its "creepy" flag (it has a target: `gaze.ts` `endermanAngry`) was off at the reflexes'
  start in 54 of 60 drills (ediag4: all 30 under the ceiling, 24 of 30 in the open), and in five of the ceiling drills it
  never came on. A calm enderman neither comes at the bot nor swings; the shielded fight waits for its swing (10l) or for 3 s
  in reach, and one that stands 3.4 off or strolls away gets no blow: "it still lives after 20 s and 0 blows" (ediag4 ceiling
  reps 20, 21, 26, 27, 28, three of them red; ediag2 ceiling rep 21, a calm one beyond the approach's 10 blocks). The old setup in the
  real file (surv10, the fix of 2.2 in the body on): under the ceiling 8 of 10, the two reds "hit it 0 times, moved 1.7
  blocks: []" (the review's words) and "moved 0.3". Whether the drill's hit right after the summon hurt the enderman at all is
  not recorded; given a second first, the same hit hurt it and gave it its target in 40 of 40 (ediag5).
- **The approach's follow stood out of reach** (ediag2 "on" rep 11, the line): the bot walked from 0.5 to 3.5 off while the
  enderman stepped back from 4.0 to 7.4, then both stood 3.9 apart, in sight, for 17 s, 0 blows. mineflayer-pathfinder's
  `GoalFollow(mob, 2)` counts as reached within 2 of the cell the enderman stood in when the goal was last moved, and moves the
  goal only once the enderman is more than 2 from that cell: an enderman that stepped back up to 2 leaves the bot up to 4 off
  with the goal reached, and the fight set no new goal while its walk was on.

### 2.2 The changes

- **Body** (`endermanFight.ts`, `fightKnobs.refollow`, `ENDERMAN_OLD4B_REFOLLOW`, **on**): while the approach walks, a follow
  whose goal is reached at the bot's cell while the enderman stands in another cell is set anew at the enderman (`refollowNow`,
  pure). Unit test `enderFollowOld4b.test.ts`: the plugin's own `GoalFollow` reached 3.9 off with no change (the stall), and
  `refollowNow` true there, false once followed anew, false while walking, false with the knob off.
- **The drills' setup** (`survival.itest.ts`, the test only; the drills are about an angry enderman, 4b, e1, 10l):
  - `angryEnderman`: a second after the summon, the enderman set back at hand (a calm one strolls; surv20c rep 18: "cannot hit
    enderman: 3.0 from the eyes, beyond the 3 a player reaches", the player's reach holding for the test's own hit), the hit,
    and the game's flag waited for (up to three tries; the setup fails in words without it). A first try that hit again up to
    three times without setting it back (surv20b) failed by the same reach in 8 of 18 tests and was dropped.
  - The shield in the off hand for the drills "already on the bot" and "no blocks to climb on", as old4 gave the ceiling drill
    (7f, 10l, 22e, 21b, rules younger than 4b): angry from the first second, the enderman won the fight at health 7 without one
    (surv20c rep 15: "climb_away: health 7/20 with enderman 3.7 blocks away; stopped: the bot died"); with it the diagnostic
    copy's 40 reps were all alive.
  - "Already on the bot": the reflexes start once the enderman is within 4 (`reflexes.ts` `CLIMB_ONLY_BEYOND`, the drill's
    premise): an angry one that stepped or teleported off after the hit was climbed from by the owner's rule for one not on
    the bot (ediag5 "on" rep 15: 5.5 off at the start, "climbed from y 200 to 203", 0 hits).
  - The reaction's words (`enderFightEnded`, was `climbAwayEnded`): `climb_away`'s as before, or `fight_close` "within reach,
    fought rather than hidden from". An angry enderman within reach at the tick is fought where the bot stands before the
    climb's branch is read (5f and 5r, 2026-11-16 and after, younger than 4b): 11 of the 40 in ediag5, all killed; surv20b's
    two ceiling reds "timed out waiting for: the climb_away reflex to end" fit it. Fought at once and not climbed either way.

### 2.3 Measured, beside the z25 load

| Run | Code | Server | Reps | On the bot | No blocks | Under the ceiling |
| --- | --- | --- | --- | --- | --- | --- |
| ediag1 | the line (diagnostic copy, two drills) | 6 | 10 | 10 | - | 10 |
| ediag2 | the line (diagnostic copy) | 2 | 30 | 29 (rep 11: the follow's stall) | - | 29 (rep 21: calm, beyond 10) |
| ediag4 | the follow's fix (diagnostic copy) | 2 | 30 | 30 | - | 27 (3 of 5 calm stalls red) |
| surv10 | the follow's fix, the old setup (the real file) | 1, 2 | 10 | 10 | 10 | 8 (the review's red again) |
| ediag5 | the follow's fix, the angry setup's first form (diagnostic copy, shield) | 1 | 20 | 19 (rep 15: 5.5 off, climbed) | - | 20 |
| surv20c | the follow's fix, the angry setup without the reach and the shield | 1 | 20 | 19 (rep 15: died, no shield) | 20 | 19 (rep 18: the setup's hit out of reach) |
| surv20d | the round's final code | 2 | 20 | 20 | 20 | 20 |

With the enderman angry no drill ended with 0 blows (ediag5, surv20c; surv20d's 60 all green). The whole file once with
the final code: 47 of 47 (section 3).

## 3. Tests run

- `npx tsc --noEmit`: clean.
- Unit: the 20 files that import `bareCave.ts` or `endermanFight.ts` (`bareCave.test.ts` and `enderFollowOld4b.test.ts`
  among them): 118 of 118; the whole suite (`npm test`) once,
  5,239 of 5,248 pass and 5 skipped: four reds, the two known of `managers.test.ts` and two of timing
  (`lavaHandover10z.test.ts` "escape_lava 198 ms after the cut", `vines19f5.test.ts`), both green alone (12 of 12).
- Server, each with `--keep`, one at a time behind the gate: the runs of the two tables; the whole `survival.itest.ts` once
  (survfull, server 2): 47 of 47; the whole `headBlock7i.itest.ts` once (headfull, `layPit` is the "pit" and "stair" drills' too)
  (server 2, two reps a drill, the knob off): 4 of 4.

## 4. A mistake of this round: two of its jobs at once

A chain of jobs stopped with the task tool alone left its retry loop running as an orphan; ediag3 and craft20d then each ran
twice at once (30 minutes, servers 8 and 11), two jobs of this round beside each other against the one-job rule.
ediag3's surviving log cannot be told by its knob and is left out; craft20d's is one of two runs of the same code. Since then
every chain was ended by killing its scripts, their children checked gone, before the next job.

## 5. Open points, each with a recommendation

1. **The cave knob** (1.2) is the owner's: a bot in the water may step onto the first dry cell out of it where that cell is a
   cave's (nothing farther). Recommendation: on, if he agrees (`CAVE_STEP_OUT` default "on" in `bareCave.ts`), and the drill is
   green; until then a rep of the drill's "craft" in about 13 (3 of 40) stays in the water by the guard he set.
2. **Why the client kept the old table** after the lay in 19 of 20 reps, and for seconds in 3, is not found (the lay is
   `laySite` then single `setblock`s, over RCON, with the bot's chunks loaded). Other drills on a site fixture may meet it.
   Recommendation: the same agreement check in `laySite` itself if another drill shows a cell the client holds wrong.
3. **A click on a block the client sees and the server does not hold** places what the hand holds (1.1). Seen only after the
   drill's lay over RCON. Recommendation: nothing now.
4. **An enderman the body counts as provoked while the game holds it calm** (2.1: the drill's old setup) got no approach and no
   blow at 3.4 off for 20 s under the ceiling. In a game the bot's hit angers an enderman, so it should not happen.
   Recommendation: nothing now; the trace of a run that shows it.
5. **Knobs:** `ENDERMAN_OLD4B_REFOLLOW` (on) and `CAVE_STEP_OUT` (off). Other rounds' files: none of chk2's (`drownedReach.ts`,
   `walkFlow.ts`) or old5's (`breath.ts`) is touched.
6. **Model-facing text:** none changed. The body's reaction words and errors are as before; the cave knob, when on, lets a walk
   go that was refused, and says nothing new.

## The coordinator's review

The review merged main `cc2eaf3e` (old1, old5, chk2b, chk3b) into the branch (`4c8f136a`), with no conflict.

- `npx tsc --noEmit` is clean.
- **Unit tests:** `bareCave` and `enderFollowOld4b`, 10 of 10.

### The code read
- **`endermanFight.ts` `refollowNow`** (`ENDERMAN_OLD4B_REFOLLOW`, on): the approach's follow is set anew at the enderman's cell when its goal is reached while the enderman stands elsewhere. This is the body's own fault the round found: it stood 3.9 off for 17 s with 0 blows.
- **`bareCave.ts` `stepOutOfWater`** (`CAVE_STEP_OUT`, **off**):
  - The one step from the water onto a dry cell that counts as a cave, and no farther.
  - It stays off until the owner answers the question put to him on 2026-12-10. No run and no test default turns it on.
- **The test changes**, each with its evidence:
  - headBlock7i's pit waits until the client shows each cell as the server has it. The red was a stale table the client still saw.
  - survival's enderman is made angry by the game's own flag (it had been calm in 54 of 60 drills).
  - The two drills without a shield get one (old4's rule for the ceiling drill).
  - The "already on the bot" drill starts within 4.
  - 5f's at-hand fight counts beside `climb_away`.
- **Model-facing text:** unchanged.

### Server test
On test server 2 with old1's runner, beside z25's runs:

| File | Result |
| --- | --- |
| `survival` | 47 of 47 |
| `headBlock7i` | 4 of 4 |
| `endermen` | 14 of 14, 1 skipped |
| `endermanAlways16r` | 11 of 11 |
| `endermanGroup10u` | 2 of 2 |
| `endermanPit13i` | 2 of 2 |

The end line read "6 of 6 file(s) run: none failed".

### Open points
- **The cave step out of the water:** the owner's word decides. With the knob off, headBlock7i "craft" fails about 1 rep in 13 by the cave rule (6 of 61); with it on, 20 of 20.
  - If the owner says yes, the knob's default becomes on.
  - If he says no, the test is brought to the hard rule.
- The round's own mistake (a chain running twice for 30 minutes) is noted in its record. Its results were left out.
