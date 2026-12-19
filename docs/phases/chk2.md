# Round chk2: the reds of the final check before z25 that came before Remote (pillar, look round, walls, water6w)

Branch `rework/phase-chk2` from main `1fd351c3`, worktree `.worktrees/chk2` (`node_modules` a junction). Server tests with
`npm run test:file -- --keep`, one job at a time behind the CPU gate (`tools/coordinator/gate.mjs`), beside chk3 and old1 to
old5. Scratch, not committed: `.lab/` in the worktree (the job script `job.sh`, the chains `chain*.sh`, the labs
`pillar7hReps.itest.ts`, `lookRound.itest.ts`, `wallsReps.itest.ts`, `water6wLab.itest.ts`, the fixture reader `siteCol.ts`,
the edit script `applyWallJump.py`, every job's output in `logs/<job>.log`).

## 1. The case

The final check of 2026-12-09 (all unit and server tests against the line, after every merge) found three server tests green
on `7f651a3b` (the line before the batch drw1, mon1 with zone1 and rcl1, walk1, drw2, rcl2) and red on `f86069d7` and on main:

1. `cosmetics.itest.ts` "standing ... look round slowly" (`slowly: 8.x° in 50 ms`, the limit 8).
2. `lookAudit8b.itest.ts` `pillarUp7h` (`climbed 0 of 2 ... rose 0.20 in 1 s`).
3. `water6w.itest.ts` "6w: the drownings in full gear" and "z1l C (134.1 min) ... flooded cave" (`health 11`; and the setup's
   `full health and air` timing out).

The coordinator added `lookAudit8b`'s `pillarUp7hKnock`, red already on `7f651a3b`. The file's `walls` case turned out red in
most of this round's runs of the file too, on both lines (section 2.3), and is taken here as well.

The owner's word of 2026-12-10, through the coordinator:

> "The tests are there to check behaviour, after all; if they then fail, it's rather the bot's behaviour that is wrong
> because of new changes, isn't it? ... The same for building up with pillars, which must work quite normally, and also
> diving, which must work"

So a red is the bot's behaviour until shown otherwise; a test is changed only where its setup is shown broken, with the
evidence here (water6w's kill, section 2.4, is the one such change).

**The guilty round, for each red: none of the batch.** Every red has a cause older than `7f651a3b`, shown below by running
both lines on one server in one world, rep for rep. The reds on main and green on `7f651a3b` were the luck of a few reps and
(water6w) the order in which the runs met a kept server's world.

## 2. The reds, their causes and the changes

### 2.1 pillarUp7h and pillarUp7hKnock: one cause, the arena's reset leaves the bot 0.295 off its cell's middle

**What happens.** Both cases build 7h's hall (a ceiling two over the floor) and call `pillarOutOfReach`. In the reds the first
jump rises 0.20 and stops: the jump's box, off the middle, spans the next column, whose ceiling block at the feet + 2 stops the
head. `jumpAndPlace` checks the head room in its own column only (`solid(bot, feet.offset(0, 2, 0))`), and `ontoTheMiddle`
steps to the middle only when the middle is in another cell.

**Why the bot stands off the middle.** `arena.reset()` (`src/body/testing/arena.ts`) fills the arena with air, then kills,
clears, gives the effects and teleports the bot to the origin + 0.5. The teleport's position packet reaches the client before
the fill's block updates, which the server sends with its next tick. For that tick the client sees itself inside the last
case's pillar of cobblestone, and 8e's push out of a wall (`pushOut.ts`, as a player's client pushes itself out of a block) gives it 0.1 a
tick east: the trail of my lab shows `POS teleport ... tick @ (0.100 v 0.091)` and the bot at 0.295 off the middle when the
next case begins. The reset's ready check takes anything within 0.3 (`arena.ts` line 149). So the case after a pillar starts
0.295 off its middle; which case follows a pillar (pillar, digUp, pillarUp7h, pillarUp7hKnock run in this order) decides
which goes red.

**Both lines alike.** My lab (`pillar7hReps.itest.ts`: the two cases in a loop with resets between, as the file runs them):
up 12 of 16 on `7f651a3b`, 12 of 16 on `1fd351c3`; every miss started 0.295 off the middle after a reset that followed a
pillar. No round of the batch touches `pillar.ts`, `pushOut.ts` or the arena.

**pillarUp7hKnock** (the coordinator's question): the same cause, not one of its own. It goes red when it is the case that
starts off the middle; in the lab's loop it missed as pillarUp7h did, both from 0.295 off.

**The change** (`src/body/pillar.ts`, commit `4e7ec165`; knob `pillarKnobs.centreUnderCeiling`, `PILLAR_CENTRE=off` for the
line). The owner's word is that pillaring up must work: a player whose head would knock the ceiling of the next column steps
into the middle of its cell first. `ceilingBeside` (pure, exported) names a full block at the feet + 2 in a column the box
spans beside its own; `jumpAndPlace`, after its own column's head-room check, sneaks to the middle of its cell (`sneakToMiddle`,
`ontoTheMiddle`'s walk taken out unchanged, to within 0.08) at most twice, each time waiting for the body to stand still on
the ground, and only then jumps. If a ceiling beside is still over the box, the jump is not made and the miss says so: `missed:
<block> at (x, y, z) over the head beside its cell, after a step to the middle` (new words of `mc.pillar`'s failure, section 6).

**The drill** (`src/body/pillarCentreChk2.itest.ts`, new): 7h's hall over the arena, the bot teleported 0.295 east or
(0.27, 0.27) off the middle (the reset's case), a zombie without AI at 4.5 (plain) or 1.5 (knock: 7h's knock case),
`pillarOutOfReach`; arms line and fix in turn each rep (`PILLARCHK2_ARMS`, `PILLARCHK2_REPS` 4). Test server 1, `pd-1`:

| Case | Line | Fix |
| --- | --- | --- |
| plain, east | 0 of 4 up (each `climbed 0 of 2 ... rose 0.20 in 1 s`) | 4 of 4 |
| knock, east | 0 of 4 | 4 of 4 |
| plain, corner | 0 of 4 | 4 of 4 |
| knock, corner | 0 of 4 | 4 of 4 |

**lookAudit8b whole, line against fix** (chain1, test servers 1 to 4): fix (`4e7ec165` on) `pillarUp7h` and `pillarUp7hKnock`
up in 4 of 4 runs; line (`PILLAR_CENTRE=off`) `pillarUp7h` red in 2 of 4 (`la-line-1`, `la-line-4`: `climbed 0 of 2 ... rose
0.20 in 1 s`), `pillarUp7hKnock` up in 4 of 4 there.

### 2.2 cosmetics "look round slowly": the test's count of samples on Windows, and 6g's glances over 120°

**What happens.** The test has a second player watch the bot's head while the bot stands and looks round (6g's presenter,
`cosmetics.ts`) for 20 s, samples the head's yaw on a timer of 50 ms, and takes the largest change over 4 samples divided by
4 as "degrees in 50 ms"; its comment: "the fastest turn over 200 ms, a tick's worth on average (the watcher's samples bunch
up two ticks at times)". The limit is 8. 6g's record has the glances "turned in 0.35 to 1.6 s (75°/s, eased)" and its
watcher saw "at most 5.6° in 50 ms".

**Two causes, both older than the batch.**

1. *The count of samples.* On this machine the timer of 50 ms gives samples 52 to 61 ms apart (my lab: the mean gap of each
   20 s window 52.4 to 60.9 ms). Four samples are then 210 to 245 ms, and the count reads the same turn up to 1.2 times as
   fast as the samples' clock does. A 75°/s eased turn peaks at 112°/s, 5.6° in 50 ms: 6g's own figure, where the timer
   keeps 50 ms. The server's ticks and the test process's one thread (the bot, its presenter and the watcher share it) add
   about a tick's step more at times (the comment's "bunch up"); with the count's 1.2 a window with a large glance reads 8
   to 9.5.
2. *Glances over 120°.* `glanceTurnMs` clamps a glance's time at 1.6 s, so a glance over 120° turns faster than 75°/s: a
   round turn of 160° peaks at 7.5° a tick, a sound glance of 180° behind at 8.4°. They are rare (a sound behind, a round
   turn from one side of ROUND_YAW to the other); in my lab the presenter's largest step a tick was 8.1 and 8.5 in two of
   eight windows on `7f651a3b` and 7.0 to 7.3 in every other window of every line.

**Both lines alike** (my lab `lookRound.itest.ts`: 8 windows of 20 s in one arena, the test's measure, the same over the
samples' clock, the presenter's own largest step between two ticks it sent):

| Job | Code | The test's count (8 windows) | Over 8 | Over the samples' clock: over 8 | The presenter's step a tick, max |
| --- | --- | --- | --- | --- | --- |
| `lr-base` | `7f651a3b` | 8.4, 9.1, 9.8, 8.8, 6.7, 9.5, 9.5, 9.1 | 7 of 8 | 1 of 8 (8.9; that window's step 8.5) | 6.5 to 8.5 |
| `lr-main` | `1fd351c3` | 7.7, 8.8, 8.1, 4.2, 2.8, 9.5, 8.1, 8.8 | 5 of 8 | 0 of 8 (max 7.8) | 3.1 to 7.3 |
| `lr-line` | `e61348fc`, `GLANCE_STEADY=off` | 8.1, 9.5, 7.7, 6.3, 5.6, 9.1, 7.4, 7.7 | 3 of 8 | 1 of 8 (8.6) | 5.8 to 7.3 |
| `lr-fix` | `e61348fc` | 7.7, 9.5, 7.7, 6.3, 7.7, 8.8, 8.1, 8.4 | 4 of 8 | 0 of 8 (max 7.9) | 6.9 to 7.2 |

So the look round is 6g's on every line; the coordinator's green run on `7f651a3b` was a window with no large glance.

**The watcher against the presenter** (the lab again, 8 windows an arm, `ef2d17f9`; per window: the presenter's own sent
yaw, its largest turn over any 200 ms of real time per 50 ms; the same yaw read at the watcher's sample times with the
test's count; the watcher's reading; how far the watcher's head trailed the presenter's look at a sample):

| Job | Arm | The presenter over 200 ms | The presenter at the samples, counted | The watcher, counted | The watcher behind by |
| --- | --- | --- | --- | --- | --- |
| `ls-fix` (server 5) | steady | 4.9 to 5.2, once 6.9 | 6.4 to 6.9, once 8.5 | 8.1 to 8.4 | up to 7.7 to 15.3° |
| `ls-line` (server 3) | `GLANCE_STEADY=off` | 4.8 to 5.8 | 5.9 to 7.4 | 6.3 to 10.5 | up to 7.7 to 18.5° |

The bot turns its head at 6g's speed (5.6° in 50 ms at an eased turn's peak). The test's count adds about a third (the
samples' gap), and the way to the watcher (the server's ticks, the one thread of the test process) adds up to a tick's step
or two more. The one 6.9 of the presenter is most likely my lab's own clock (the tick's event, not the presenter's time) one
tick off at irregular ticks: that window's largest step a tick was 7.2, as in every other.

**The changes.**

1. *Behaviour* (`src/body/cosmetics.ts`, commit `91739866`; knob `glanceKnobs.steady`, `GLANCE_STEADY=off` for the line): the
   look round's glances (`nextGlance`) take `steadyGlanceMs`, the glance's size at 75°/s with 350 ms at least and no upper
   clamp: 6g's 75°/s for every glance, so a glance of 160° takes 2.1 s instead of 1.6. 10f's gaze (`presentGaze`) keeps
   `glanceTurnMs`. This removes the only turns faster than 6g's speed; it does not by itself make the test green (the count
   of samples, above).
2. *The test's measure* (`src/body/cosmetics.itest.ts`, commit `586586e7`): a test change, under the owner's rule. Its setup
   is broken on this machine: the measure counts samples as 50 ms each where they are 52 to 61 ms, so it reads a turn 1.2
   times as fast as its own comment's "over 200 ms". Now the window is the first one of at least 200 ms by the samples'
   timestamps (`Date.now()`, which the watcher already wrote), per 50 ms of it; where the timer keeps 50 ms it is the same
   window and the same number as before. The count of samples is logged beside it. The limit (8) is unchanged.

**Measured**: see section 4.2.

### 2.3 lookAudit8b "walls": 13q's block on a wall's top clicked after the landing

**What happens.** `bunker(ctx, { wallsFirst: true })` on the open floor: eight wall cells, then (18k: a roof in all walls; on the
open floor nothing holds one) 13q's `jumpBlockOnWall` puts a block on the east wall's top in a jump, and the roof goes against
it. The audit's row of that place: `place 1,1,0 face 1 ... rot (-90, 22.6) OFF target (cobblestone 1,1,0 face 4), late never d
0.54`. The block is set (the server takes it: `the block appears +68 ms`); the audit (what a player's look meets) fails.

**The cause.** `jumpBlockOnWall` waits for the feet to rise 0.45 and calls `mc.place`. Its look turns 90° in yaw with an
ordinary place's hold (`aim.ts SETTLE_TICKS`, 2 ticks) and is turned again from the falling eyes up to twice, each with that
hold (vanilla.ts `lookThenPlace`). About 9 ticks pass between the rise and the click; the jump's eyes are over the wall's top
from its 2nd to its 9th tick. My lab (`wallsReps.itest.ts`, the serializer watched): every rep on target clicked at the feet
1.02 or 1.25 up in the air, every rep off target clicked at the feet 0.00, on the ground. The look taken in the air, looking
down at the top face, meets the wall's side from the eyes on the floor.

**Both lines alike** (10 reps each, `wl-base` on test server 7, `wl-head` on test server 6): on target 4 of 10 on
`7f651a3b`, 4 of 10 on `91739866`. Older than the batch; no round of it touches `reflexes.ts`'s roof or `place`'s look.

**The change** (`src/body/wallJump.ts`, new, and `jumpBlockOnWall` in `src/body/reflexes.ts`, commit `8a68fdd0`; knob
`wallJumpKnobs.lookFirst`, `WALL_JUMP=off` for the line; the coordinator agreed to the line in `reflexes.ts` before it was
made). As a player does it: the look turned to the wall's top before the jump (aimed from where the eyes will be at the jump's
third tick, held as `aim.ts` holds a turn), the jump, and the click through the player's hook (`vanilla.ts _genericPlace`, reach
and sight from the eyes, the look the server has meeting the face, else turned there first with no hold) in the tick after the
feet are 0.45 up, as `pillar.ts placeInTheJump` and `blazeCage.ts jumpPlace` click; then the block waited for. The click's
cursor is where that look meets the top face from the eyes the server has at the click (`cursorOnTop`, pure; commit
`ef2d17f9`): the hook's own cursor and the face's middle (`e61348fc`) were 0.4 off that point in the audit's rows. The look before
the jump meets the top face from the eyes of the jump's 2nd to 7th tick and from stands up to 0.15 off the middle
(`wallJumpChk2.test.ts`, with a vanilla jump's ticks); from the eyes on the floor it meets the side (the line's OFF).
`jumpBlockOnWall`'s other lines, its callers (bunker's `jumpRoof`, the tick's `roofUp`) and their holds (`jumpHeldBy`) are as
they were.

**Measured**: see section 4.3.

### 2.4 water6w: the test world's cave under the box, and the setup's kill that never reached the site

**What happens.** The reds were `health 11` (z1l C, `flooded`) and the setup's `full health and air` timing out. The failing
reps: the bot got its eyes out (the door's air, 1.4 to 1.7 s) and then went on to "the nearest air" below the box, ended in a
cave at y 2 to 6, walked to items there (`1 arrow, 1 bone`) and was hurt there (by mobs and a fall).

**The cause: the test's place, not the bot.** The site `6w-z1l-flooded` is a box x 19594 to 19638, y 19 to 38, z 3362 to 3398
out of z1l's world. Its floor is open: y 19 to 22 is air under the flooded part at x 19600 to 19604, z 3373, and 1,407 of the
1,665 cells of its lowest layer are water or air (`siteCol.ts`): in the run's world the cave went on below. In the test the box
is laid into the tests' world, and what is under it is that world's own ground: a cave down to y -3 where mobs spawn in the
dark, and whatever an earlier run of the file dug or left there. The setup kills drowned, zombies, skeletons, creepers, items
and the rest with `execute at {bot} run kill @e[...,distance=..48]` while the bot hangs at the box's top + 60 (y 98, for the
chunks to load): its 48 blocks reach down to y 50, never into the box (y 38 at most) nor into the cave. So the first run of
the file on a fresh server meets an empty cave, and a later run on a kept server meets the mobs that spawned there and the
items of the reps before. The reds were exactly such second runs: srv7 (the base, then main) and srv10 (base2, then pre2).

**Both lines alike on one world** (my lab `water6wLab.itest.ts`: the region under the box, x 19588 to 19644, z 3356 to 3404,
y -40 to 18, kept in a store beside it and put back before every rep, so that every rep of both lines starts in the same
world; test server 6, 4 reps of `flooded` and `flooded-edge` each):

| Line | Alive | Lowest health | Out of the box into the cave below | Hurt there |
| --- | --- | --- | --- | --- |
| `91739866` | 8 of 8 | 18.9 | 4 of 8 (`swam 14 blocks to the nearest air at (19602, 17, 3373)`, to y 4) | 3: 19.6 (a skeleton 3.6 off), 18.9 (the landing at vy -0.99, a zombie 1.8 off), 18.9 (a landing at vy -1.10, an arrow 0.7 off) |
| `7f651a3b` | 8 of 8 | 18.4 | 6 of 8 (to y 4, once to y -3) | 3: 18.6 and 18.4 (landings at vy -1.12 and -1.14, items 1.9 and 3.0 off), 18.9 (a landing at vy -1.09, a zombie 0.3 off) |

The dive and the swim are the same on both lines: the door's air in 3.5 to 3.7 s, then either the way out under the ceiling or
the swim to the nearest air.

**The change** (`src/body/water6w.itest.ts`, commit `bc5ab847`): the kill positioned at the place (`d.at`), the same kinds and
the same 48 blocks, through the overworld as the test's other commands. This is a test change: the setup is broken by the
geometry above (the kill never reached the site in any rep of any run), and the evidence is the reds' order of runs on their
servers.

**Measured**: see section 4.4.

## 3. The knobs

| Knob | Default | The line | File |
| --- | --- | --- | --- |
| `pillarKnobs.centreUnderCeiling` | on | `PILLAR_CENTRE=off` | `src/body/pillar.ts` |
| `glanceKnobs.steady` | on | `GLANCE_STEADY=off` | `src/body/cosmetics.ts` |
| `wallJumpKnobs.lookFirst` | on | `WALL_JUMP=off` | `src/body/wallJump.ts` |

## 4. Measurements

### 4.1 Pillar (section 2.1)

| Job | Code | Server | What | Result |
| --- | --- | --- | --- | --- |
| `p7-base-1`, `p7-main-1`, `p7-main-trail` | `7f651a3b`, `1fd351c3` | 1 | my lab `pillar7hReps.itest.ts`, the two 7h cases in a loop with resets | up 12 of 16 on each line; every miss from 0.295 off the middle after a reset that followed a pillar |
| `pd-1` | `91739866` | 1 | the drill `pillarCentreChk2.itest.ts`, line and fix in turn, 4 reps of 4 cases | line 0 of 16 up, fix 16 of 16 (table in 2.1) |
| `la-fix-1` to `-4` | `91739866` | 1 | `lookAudit8b.itest.ts` whole | `pillarUp7h` and `pillarUp7hKnock` up 4 of 4 |
| `la-line-1` to `-4` | `91739866`, `PILLAR_CENTRE=off` | 1, 4, 1, 3 | the same | `pillarUp7h` red 2 of 4 (`climbed 0 of 2 ... rose 0.20 in 1 s`), `pillarUp7hKnock` up 4 of 4 |
| `la2-1` to `-3` | `586586e7`, `586586e7`, `ef2d17f9` | 5, 1, 1 | the same, the round's code | `pillarUp7h` and `pillarUp7hKnock` up 3 of 3 |
| `p7h-1`, `p7h-2` | `ef2d17f9` | 7 | 7h's own drill `pillarUp7h.itest.ts` (no round of the batch is guilty, so 7h's drill stands for it), 3 reps a case | 3 of 3 tests twice; `z1o` alive 3 of 3 (lowest 8, rose 2.2), `z1p` alive 3 of 3 (8.5), `low` alive 3 of 3 (8) |
| `climb12p` | `ef2d17f9` | 1 | `climb12p.itest.ts` (a pillar's neighbour) | 8 of 8 |
| `wallGap18k` | `ef2d17f9` | 5 | `wallGap18k.itest.ts` | 2 of 2 |
| `gaze` | `ef2d17f9` | 3 | `gaze.itest.ts` (the look's neighbour) | 6 of 6 |

### 4.2 Look round (section 2.2)

The labs' windows are in section 2.2. `cosmetics.itest.ts` whole:

| Jobs | Code | Servers | The look round's fastest, by the samples' clock (by the count of samples) | The test |
| --- | --- | --- | --- | --- |
| `cos-fix-1` to `-4` | `e61348fc` (steady glances, the old measure) | 6, 4, 4, 4 | (8.1, 8.1, 7.4, 9.5 by the count) | green 1 of 4 |
| `cosm-fix-1` to `-4` | `ef2d17f9` (steady glances, the new measure) | 4, 7, 1, 3 | 4.0, 7.5, 6.7, 7.1 (4.9, 8.8, 8.1, 8.4) | green 4 of 4 |
| `cosm-line-1` to `-4` | `ef2d17f9`, `GLANCE_STEADY=off` | 4, 1, 3, 3 | 8.0, 8.0, 6.9, 7.5 (9.8, 9.8, 8.1, 8.8) | green 2 of 4 |

The fix and the line ran in turn. The other four tests of the file passed in every run. So both changes are needed: the old
measure fails the steady glances 3 of 4 (the count reads 1.2 times the clock in every run), and the new measure still fails
the old glances 2 of 4 (just over 8 by the clock), as the lab's windows with a glance over 120° read (section 2.2).

### 4.3 Walls (section 2.3)

`wallsReps.itest.ts` (lookAudit8b's walls case in a loop: the reset, 32 cobblestone, the look ahead 2.5 s, the recorder on,
`bunker({ wallsFirst: true })`; the jump's block's row and where the feet were when its `block_place` went out):

| Job | Code | Server | On target | Where the click went out |
| --- | --- | --- | --- | --- |
| `wl-base` | `7f651a3b` | 7 | 4 of 10 | the 4: feet 1.02 up, falling; the 6: feet 0.00, on the ground |
| `wl-head` | `91739866` (chk2's pillar and look round, not this) | 6 | 4 of 10 | the 4: feet 1.25 up; the 6: on the ground |
| `wj-line` | `e61348fc`, `WALL_JUMP=off` | 6 | 0 of 10 | all on the ground |
| `wj-fix` | `bc5ab847` (the fix, before the cursor) | 6 | 10 of 10 | all at feet 1.00 up, rising (the jump's 3rd tick), look (-90, 31.8) as turned before the jump, held 1 tick, d 0.71, cursor ±0.4 |
| `wj-fix2` | `ef2d17f9` (the cursor where the look meets the top face from the server's eyes) | 1 | 10 of 10 | all at feet 1.00 up, rising, cursor ±0 |

The line's 0 of 10 in `wj-line` against 4 of 10 in `wl-base` and `wl-head` is the same miss (the click on the ground, look
(-90, 6.6 to 22.6), the side met) and within the spread of a click that falls either side of the landing (Fisher's exact p
0.09); the whole file's walls case on the line was green 2 of 8 (chain1).

13q's own drill (`fireWalls13q.itest.ts`, `FIRE13Q_ARMS=fix FIRE13Q_REPS=2`), twice:

- `f13q` (`e61348fc`, test server 7): alive 2 of 2 (lowest 12.5, 11.3), the jump's block on the east and the south wall's top
  in a jump, the roof in at 7.95 and 2.01 s, no blaze's blow, never onto the walls nor out of the cell; the test passes.
- `f13q-2` (`ef2d17f9`, test server 3): alive 2 of 2 (lowest 6.7, 10.6), the roof in at 2.01 and 2.13 s, no blaze's blow,
  never onto the walls nor out of the cell, no lift; the test passes. Rep 1's low is the fire's: the bot stood 0.3 s in the
  fire set in its cell (the roof was already in), out_of_fire punched it out, and the body burned 8 s after (8 hurts of 1,
  a second apart, as the game burns anyone who stood in fire); rep 2's burn ended at once. Nothing of it is the jump's.

`lookAudit8b`'s walls with the round's code: on target in `la2-1`, `la2-2` (`586586e7`, its row `cursor ±0.4`) and `la2-3`
(`ef2d17f9`, `cursor ±0`); the walls case green 3 of 3 (red in 6 of 8 runs of chain1 on `91739866`, both pillar arms, and in
`la-main-3` on main).

### 4.4 water6w (section 2.4)

The kill's two arms in my lab (`water6wLab.itest.ts`, the world under the box put back from a store before each rep; 4 reps
of `flooded` and `flooded-edge` each; `586586e7`): the test's kill round the bot (`w6l-line`, test server 2, its store taken
fresh there) and the kill round the place as well (`w6l-fix`, test server 3, its store taken fresh there). Both 8 of 8 alive,
health 20 throughout, the eyes out in 1.4 to 1.9 s; out of the box into the cave below in 5 (line) and 4 (fix) reps. These
two servers' caves had no mob and no item in them at the time, so the arms do not differ here: the kill's case rests on its
geometry and on the reds' order of runs (section 2.4), not on this measurement.

`water6w.itest.ts` with the kill at the place, the whole file twice on kept servers that had run water tests before it:

| Job | Server | Before it on that server | Result |
| --- | --- | --- | --- |
| `w6-1` | 3 | `w6l-fix`, 8 reps of the same place | 4 of 4 tests; every case alive 3 of 3, lowest 20, the eyes out in 1.4 to 5.1 s |
| `w6-2` | 5 | (other rounds' jobs) | 4 of 4 tests; alive 3 of 3 each, lowest 18 once, else 20, the eyes out in 1.4 to 5.9 s |

## 5. Tests

- `npm run typecheck` on `ef2d17f9`: clean.
- The whole unit suite once (`npx tsx --test --test-concurrency=2 "src/**/*.test.ts"`, `ef2d17f9`, no server job of this
  round beside it): 5,240 tests, 5,233 pass, 2 fail, 5 skipped. The two are `src/brain/town/managers.test.ts` ("the site
  managers are started once ..." and "a manager whose process ends badly ..."), the known reds on Windows.
- Before it, the touched files' unit tests and their neighbours alone: `pillarCentreChk2`, `glanceChk2`, `wallJumpChk2`,
  `fireWalls13q`, `walls7d`, `sealAll7j`, `wallBlocks12n`, `wallsMeal12h`, `pillarRing14k`: all pass (the suite above
  includes them and every importer of `pillar.ts`, `cosmetics.ts` and `wallJump.ts`).
- Server tests on the round's code (section 4): `lookAudit8b` 3 runs (12 of 12 twice; once 11 of 12, `farFace`, section 7),
  `cosmetics` 4 of 4 runs green (the fix arm), `water6w` twice 4 of 4, `pillarUp7h` twice 3 of 3, `fireWalls13q` (fix, 2
  reps) twice green, `climb12p` 8 of 8, `wallGap18k` 2 of 2, `gaze` 6 of 6, the drill `pillarCentreChk2` (line 0 of 16, fix
  16 of 16).

## 6. Model-facing text

No prompt line, tool description or observation line changed. New words where the body tells what it did, each on a path
that was a silent miss or a later failure before:

- `mc.pillar`'s miss (`pillar.ts`): `missed: <block> at (x, y, z) over the head beside its cell, after a step to the middle`,
  only when two steps to the middle leave a ceiling block over the box beside its column (no rep of any run here met it).
- The walls' note and `roof_up`'s outcome (`wallJump.ts` through `jumpBlockOnWall`): 13q's words kept (`the jump did not rise`,
  `the block at (x, y, z): <why>`); new reasons after `the block at (x, y, z):` are `nothing under it to place against`, `no
  <block> in hand` and `placing <block> at (x, y, z) had no effect; the position still holds <name>` (the last is `mc.place`'s
  own words, which 13q's call gave there before). None was met in a run here.

## 7. Open points, each with a recommendation

1. **The arena's reset leaves the bot up to 0.3 off the middle** (section 2.1: the teleport's packet before the fill's
   updates, 8e's push for a tick, the ready check's 0.3). Every case after a pillar in a file of arena tests starts off its
   cell's middle, not only lookAudit8b's pillars. Recommendation: in `arena.ts`, before the teleport, wait until the client
   reads the arena's cells as air (the fill's updates in), or teleport again once settled when the bot is more than 0.01 off
   the middle. A harness change for the round that owns `src/body/testing/arena.ts`, not done here: chk2's pillar fix makes
   the pillar right from off the middle, which a player meets too.
2. **water6w's box has an open floor** (section 2.4). The kill now reaches the cave under it, but the box still opens onto
   the tests' world, whatever the earlier runs on a kept server dug there. Recommendation: leave it so while the kill at the
   place holds the file green; if a second run on a kept server goes red again, put the region under the box back before
   each rep from a store beside it, as `water6wLab.itest.ts` does (11 layers a `clone`, a lodestone as the store's mark).
3. **The look round's measure keeps the server's and the thread's bunching** (section 2.2: a tick's step now and then).
   With the steady glances and the samples' clock the lab's largest window was 7.9 and the file's four runs 4.0 to 7.5
   against the limit 8. Recommendation: if
   it flakes again under load, take the turn over 400 ms of the clock (a fast glance of before still reads over 8 there,
   a snap far over), or assert on the presenter's sent look beside the watcher's; not before evidence.
4. **10f's gaze keeps 6g's clamp at 1.6 s** (`presentGaze`, `glanceTurnMs`): a gaze turn over 120° is faster than 75°/s.
   No test is red on it. Recommendation: leave it unless the owner wants every turn of the head at 75°/s; then the same
   `steadyGlanceMs` there, measured with 10f's drill (`netherLook10f.itest.ts`).
5. **The roof against the jump's block is an ordinary place from the ground** (`#19`, on target in every rep): unchanged.
   Recommendation: none.
6. **The water lab's count of mobs before the kill read "none" in every rep** (`execute ... if entity` over RCON), also
   where a skeleton or a zombie stood in the cave a few seconds later; so how many mobs the old kill missed is not counted,
   only seen beside the hurts. Recommendation: none for the test; the geometry of the kill (section 2.4) is the evidence.

7. **`lookAudit8b`'s farFace went red once** (`la2-1`, `586586e7`, test server 5, the whole file: the first place 3.7 away
   on target on the server, `held 2 ticks`, the watcher's head at pitch 8.4 against the 9.8 sent when the block appeared).
   The file runs with the cosmetics off (`farFace [cosmetics off]`), and no change of this round is on `mc.place`'s way
   there. It was green in the 11 other whole runs of the file here and in farFace alone 4 of 4 on `ef2d17f9` and 4 of 4 on
   main (`ff-head-*`, `ff-main-*`, test servers 3, 4, 6). Recommendation: none now; if the final check meets it again, look
   at when the server sends a player's head to the others (every second tick) against the place's hold of 2 ticks, on
   both lines.

## 8. Files

| File | Change |
| --- | --- |
| `src/body/pillar.ts` | `pillarKnobs.centreUnderCeiling`, `ceilingBeside` (pure), `sneakToMiddle` (taken out of `ontoTheMiddle` unchanged), `clearOfCeilingBeside`; `jumpAndPlace` steps to the middle first under a ceiling beside |
| `src/body/pillarCentreChk2.test.ts` | new: `ceilingBeside` by cases |
| `src/body/pillarCentreChk2.itest.ts` | new: the drill (line against fix, 4 cases) |
| `src/body/cosmetics.ts` | `glanceKnobs.steady`, `steadyGlanceMs`; `nextGlance` takes it |
| `src/body/glanceChk2.test.ts` | new: the glances' times and their largest step a tick, both arms |
| `src/body/cosmetics.itest.ts` | the look round's fastest turn over the first window of at least 200 ms of the samples' clock; the count of samples logged beside it |
| `src/body/wallJump.ts` | new: `wallJumpKnobs.lookFirst`, `wallTopLook` and `cursorOnTop` (pure), `jumpClickOnWallTop` |
| `src/body/wallJumpChk2.test.ts` | new: the look before the jump meets the top face over the jump's ticks and from stands off the middle, the cursor |
| `src/body/reflexes.ts` | `jumpBlockOnWall` only: the import and one line behind the knob, a sentence of its comment |
| `src/body/water6w.itest.ts` | the setup's kill positioned at the place |

## 9. Test servers

Every job ran with `npm run test:file -- --keep` behind the gate, one at a time, on the kept test servers 1 to 8, each found
"left up by a run with --keep" and left up afterwards. No server was made, stopped, cleared or removed by this round, no
RCON was opened to a server another job held (the labs' commands went through their own arena's connection), and no world
was saved or restored outside the labs' own store beside the water box (`water6wLab.itest.ts`, on servers 2, 3 and 6 only,
in the region under the box).

## The coordinator's review

The review merged main `32296236` (chk3) into the branch (`50cbe512`). `reflexes.ts` merged on its own: chk3's lines are in the guard and the break-off, chk2's in `jumpBlockOnWall`.

- `npx tsc --noEmit` is clean.
- **Unit tests:** `glanceChk2`, `pillarCentreChk2`, `wallJumpChk2`, `cosmetics` and `pillar`, 37 of 37. The round's run of the whole suite has only the two known `managers.test.ts` reds.

### The code read
- **`pillar.ts`:** the step to the middle comes only under a ceiling beside the head, at most twice, behind `PILLAR_CENTRE`. It is a sneak, as a player moves.
- **`cosmetics.ts`:** with `steadyGlanceMs`, every glance of the look round turns at 6g's 75°/s. This keeps the owner's rule that the bot looks round slowly while it waits. The upper clamp no longer speeds up wide glances. 10f's gaze is unchanged.
- **`wallJump.ts` and `jumpBlockOnWall`:**
  - The look is turned before the jump.
  - The click goes through vanilla.ts's place hook, with reach and sight from the eyes, in the tick after the rise.
  - The cursor sits on the top face as the server's eyes see it.
  - No other line of `reflexes.ts` changed.
- **The two test changes:** each has its evidence in the record, not a change of what is asserted.
  - `cosmetics.itest` measures over 200 ms of the samples' own clock. The limit of 8° stays.
  - `water6w` kills round the place, where the bot hung 60 over the box. It keeps the same mob kinds and the same 48 blocks.
- **Model-facing text:** the only new words are `mc.pillar`'s miss text after a step to the middle. No run met it.

### Server test
On test server 6 (kept), the files `lookAudit8b`, `cosmetics`, `water6w`, `pillarUp7h` and `fireWalls13q`: 25 tests, 25 pass.
- Every red of the coordinator's check is green: pillarUp7h, pillarUp7hKnock, walls, the look round (6.9° in 50 ms), the drownings in full gear, and z1l C.

### Open points
All are taken with the round's recommendations, by the owner's standing word, with one exception. Point 1 (the arena's reset leaves the bot up to 0.3 off its cell's middle) goes back to the round as chk2b, so that no later case depends on luck.
