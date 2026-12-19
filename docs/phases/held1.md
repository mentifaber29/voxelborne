# Round held1: held by the cave lock in a shooter's fire, out of its sight

Branch `rework/phase-held1` from main `3b5b2a43` (zone1 merged), worktree `.worktrees/held1` (`.env` copied, `node_modules` a
junction). Beside mon1, swim1, walk1, drw2, rcl1 and rcl2: none of their files touched. Server jobs one at a time behind the CPU gate
(`tools/coordinator/gate.mjs`), on kept test servers 3, 2 and 1 (section 9). Scratch, not committed: the session's scratchpad `held1/`
(the offline reads `heldSpots.ts`, `outOfSight.ts`, `under.ts`, `ledge.ts`; the trace list `traces.txt`; the table
`table.py`; the job logs `try*.log`, `m*.log`, `nb*.log`).

## 1. The case

The coordinator's review of zone1 (`zone1.itest.ts`, case `site17a`, the `fix` arm, rep 2, the south start; its log
`rev-zone1-site.log`, the line `MEASURE zone1 site17a fix 2`): 17a's outpost on the tests' seed, its spawning emulated, the empty
inventory, day 0, vanilla perception.

- 1.5 s `leave_outpost`, out of every zone at 11 s (104.3, 71, 14175.1), as zone1 meant.
- 21.6 s the first bolt; 21.7 s the no-weapon flight "no weapon and pillager 7.8 blocks away"; it **ran 19 blocks up the hill
  onto a birch's top**, (116.4, 81.8, 14188.7), "no hostile within 14 blocks any more" (31.5 s).
- 39.3 s the next bolt; from 39.5 s to 56.4 s **18 flights in a row ended at once** at (116.2 to 117, 81 to 82, 14188.7): "no way
  away but into the open cave, out of gear for it: held; no pillar here: none of them within 16", a flight every 0.7 s, the
  pillager 7.2 to 7.7 off; 4 bolts in that stretch.
- 74.2 s `arm_up` failed (2 planks, no table); 75 to 77 s a flight of 8 blocks; 87.4 to 92.7 s held again at (87.6, 79,
  14184.6), 8 more holds, 2 bolts; take_cover only at health 7.8, 4 blocks; **dead at 113.5 s, 12 bolts.**

zone1's own record (section 5.2, the line's rep 1) met the same hold: a pillager 2.6 off shot it six times while the flight was
held.

## 2. The cause

Read offline on 17a's place (the fixture `17a-z17b-s2-outpost` as a world, `testing/siteWorld.ts`, with its rays; scratch
`heldSpots.ts`, `outOfSight.ts`) and in the code:

- **The lock holds on the surface too.** 17e's cave lock (`caveFlight.ts caveLockOf`) is set for every bot out of full gear or
  food in the overworld, wherever it stands; its search passes no open cave's cell (8u's `caveCellTest`).
- **19c's up rule holds wherever the lock does.** `fleeToRefuge` (reflexes.ts, about line 9200 now): `const upFrom = lock &&
  caveFlightKnobs.up ? feet.y : undefined`: no refuge lower than the feet. It was made for a cave (the owner's word of 2026-12-03:
  out of a cave "always upward if possible, never down"); 19c2's group flight keeps its own version to below ground
  (`groupFlightUpFrom`), the open flight's does not.
- **So the first flight climbed the tree** (+1 a block up in the pick): from (106.8, 71, 14176.6) the up rule's picks are
  (115, 83, 14189) on birch leaves or (108, 79, 14187); without it (115, 71, 14177) and the like on the ground.
- **And from the tree's top no refuge is left**: of the 2,500 cells the lock's search reaches from the feet (116, 82, 14189) on
  the leaves, 2,240 lie 8 or more across, **none at or over y 82**. `pickRefuge` with `upFrom` 82 returns null, `fleeToRefuge`
  returns `done: false` at its first leg, and 17e's end says "held" (worded as the open cave though no cave is near). Without the
  up rule the same search has refuges of safety about 16.
- **Nothing after the hold answers a shooter 7 off.** `outOfReachAfterStalls` acts only after `STALLS_OUT` stalls with a mob at
  hand; the callers' `heldOutOfCave` has the pillar (refused: "none of them within 16", it is from strikers), 19c's dig-in after
  two hits (needs blocks and a pickaxe), 22e2's walls (needs 6 blocks), 17e's stand (a plain striker only). With the empty
  inventory none of them; the flight starts again at the next tick and is held again.

The hold at (87.6, 79, 14184.6) later in the rep could not be read offline (the place's leaves decay between the fixture's
recording and the rep); by its words and its height (y 79, the hill's crest) it is the same up rule.

## 3. The runs' traces

All traces on this PC: the snaps under `~/.cache/voxelborne/coordinator/snaps/`, the wins archive `~/.cache/voxelborne/wins/`
and the main checkout's `runs/` (166 trace files). There is no `runs/cloud/` on this PC; clara1's run 05 trace is in the owner's
bucket only (zone1 section 1 says the same). The held line exists since 17e (2026-12-02): of the 75 trace files from 2026-12-02
on (a run kept both in a snap and in the wins archive counts twice), **2 have the hold, both with a shooter hurting the bot**:

| Run | Where | Holds | The shooter | Strikers | After |
| --- | --- | --- | --- | --- | --- |
| z19c-s3 (snap-e8efd24d) | an open cave | 6, health 12 to 4 | a skeleton 4.1 to 5.9 off, shooting | zombies at hand | dead later of the zombies; 19c's case (the dig-in), 22e5's since |
| z20d-s5 (snap-58b554ce, t 29202564 and 29211502) | on the surface in water at night | 2 | a parched 6.3 then 3 off, one arrow 13.1 to 12.4 | husks 6.3 and 6.8, then 3 and 3.5 off | the guard's shield (0 lost), then `flee_group`; survived |

In both a striker stood within 8 (caveFlight.ts `STAND_NEAR`), which is the hold's case for 17e's stand, 19c's dig-in and 22e2's
walls; held1 leaves those as they are (section 4), so **neither trace's hold would have taken held1's way**. Held1's case, a
shooter alone shooting a held bot, is the review's and zone1's line rep 1, both on the drill's place.

## 4. The change

### What it does

`heldShooterKnobs.sight` (`HELD1=off` is the line; on by default). Where the open flight is held by the cave lock (17e's end in
`fleeWith`) and the bot is in a walking shooter's fire with no striker near:

- **In its fire** (`heldShooter.ts heldFireOf`, the pure half `heldFire`): a walking shooter (caution.ts `WALKING_SHOOTERS`:
  skeleton, stray, bogged, pillager, parched) known to the bot (mobKnown.ts `knownHostiles`, vanilla perception's rules) within
  32, that **sees the bot** (its eyes to the bot's eyes, blocks only: climbRule.ts `shooterSeeing`'s test) and either aims at it
  (within its shots' reach, climbRule.ts `SHOOT_RANGE`, 16) or hit it within 5 s (threats.ts `recentHits`). None when another
  hostile (not a shooter, not a flyer) is within `STAND_NEAR` (8): the hold's answers for a mob at hand stay (17e's stand, 19c's
  dig-in, 22e2's walls and fight, the pillar from strikers).
- **Out of its sight** (`reflexes.ts heldOutOfFire`, the pure pick `heldShooter.ts pickOutOfSight`): at most `HELD_LEGS` (2)
  legs of `REFUGE_LEG_MS` (5 s), each to the cell picked from the open flight's own search: `reachableCells` (dry, 2,500 cells,
  48 across) under the lock's `pass` (no open cave's cell) and 22e2's away bar (no cell toward a known hostile), outside
  outposts, bastions and spawners; of those a cell **no such shooter sees a bot standing in** (reflexes.ts `witchSightReader`,
  9e's ray within 32, with the shooters' feet), at least 2 across, **past none of them and no nearer any** (caveFlight.ts
  `awayFromShooters`, 20a3's), not hot; scored as the plain pick (the nearest shooter's distance up to 16, less a quarter a
  step). **19c's up rule only below ground** (`heldUpFrom`: gatherFood.ts `undergroundAt`): out of a cave still upward, on the
  surface any height (the tree's top has no cell at its height). The walk: `runGoal` to the cell (range 0) with the flight's
  movements and 22e2's away movements, under the lock's walk veto (the context is the lock's), inside 7j's seal watch and 7s's
  stall watch (`legWithSeal`). A leg that got less than `LEG_NO_GAIN` or failed rules its cell out. After each leg the fire is
  read again; out of it, done.
- **No such cell, or the legs got the bot less than `HELD_WITHIN` (2) from where it was held**: the held end's answers as before
  (`outOfReachAfterStalls` here, the callers' `heldOutOfCave`: the pillar, 19c's dig-in, 22e2's walls with their roof, 17e's
  stand). Moved 2 or more: `outOfReachAfterStalls` is not asked, and the callers' `heldOutOfCave` does nothing (its own test,
  `heldByCaveLock`, reads the bot's move).

Why not the others the brief lists:

- **take_cover** (`takeCover`, `coverFrom`): its spots are the trail's points and rings 2, 4 and 6 round the feet, not the lock's
  search, so a spot in an open cave or toward the shooter's mates is not excluded, and its fallbacks are `buildCover` and a flight
  (which is held). The open flight's own search under the lock with an out-of-sight pick is what the brief's second option names.
- **Walls** (`bunker`): measured as a second step of the fix in the first trial (section 5.2: the `ledge`, one rep an arm) and
  dropped: the line walls in already there (22e2's `noWayEnd` in `heldOutOfCave`, with 18k's roof, for a held bot with 6 blocks and
  a known hostile within 14, the shooter among them), and in the ledge both arms' walls left the side over the drop open (walls.ts
  `planWalls`: "over a drop"), through which the skeleton shot. A second walls call changed nothing but the words.
- **Dug in**: 19c's dig-in (`digIntoWall`) after two hits is the callers' and stays; in the ledge it found "no rock to dig into
  within 3 steps". Nothing new.
- **A weapon's fight rules**: the hold comes from the no-weapon flight and the low-health one; the low-health one with a shooter
  in sight and no striker at hand is `take_cover` (reflexes.ts's shooter branch before it), so with a weapon the held flight in a
  shooter's fire does not arise but at low health, where the owner's rule is no melee.

No cover or bunker module is changed.

### Files

- `src/body/heldShooter.ts` (new): `heldShooterKnobs`, `HELD_HIT_MS`, `HELD_FIRE_READ`, `HELD_MIN_ACROSS`, `HELD_SAFE`,
  `HELD_LEGS`; `heldFire` (pure), `heldFireOf`, `heldUpFrom` (pure), `pickOutOfSight` (pure), `fireWords` (pure).
- `src/body/heldShooter.test.ts` (new): the pure decisions, and the case on its place (the fixture as a world, its rays): at
  the review's hold the line's pick under 19c's up rule finds none, the pick out of the pillager's sight finds a cell off the tree.
- `src/body/held1.itest.ts` (new): the drill (section 5).
- `src/body/reflexes.ts`: the lines below.

### Every line of `reflexes.ts` touched

| Line (branch) | What |
| --- | --- |
| 173 | the import from `./caveFlight`: `HELD_WITHIN` added |
| 178 | new: `import { HELD_LEGS, fireWords, heldFireOf, heldUpFrom, pickOutOfSight } from "./heldShooter"` |
| 8827 to 8831 | 17e's held end in `fleeWith`, in place of main's line 8826 (its return; `if (caveLock) {` and `caveLock.held()` above it, main's 8824 and 8825, the branch's 8825 and 8826, are kept): three lines of comment, `const fire = await heldOutOfFire(ctx, seal, stall)`, and the return: the held words, then `; ${fire.text}` when it read a fire, then `outOfReachAfterStalls` as before unless `fire.acted` |
| 8961 to 9027 | new: `heldOutOfFire(ctx, seal, stall)` with its doc comment, right after `outOfReachAfterStalls` (main's 8955, its closing brace; the function itself is not changed) |

Nothing else in the file: `fleeToRefuge`, 19c's up rule in it, the callers and `heldOutOfCave` are as on main.

### Model-facing text

The flight's outcome (a reflex's words, read by the model in the next result) gets one clause after "held" when held1 acts:

- `no way away but into the open cave, out of gear for it: held; in the fire of pillager 7.7 blocks away: ran 11 blocks out of
  their sight (1 leg: 11 in 3.3 s there)`
- `...: ran N blocks out of their sight (...), still in it` (the legs ended in a shooter's sight again)
- `...; in the fire of skeleton 5.9 blocks away: no cell out of their sight but into the open cave` and then the line's words
  (`; no pillar here: ...`).

With the switch off, or no shooter's fire, the words are the line's, byte for byte. No prompt, tool or API line is changed.

## 5. Measurements

The drill `src/body/held1.itest.ts` (its header names the cases), the arms rep by rep in turn (`line`: `heldShooterKnobs.sight`
off, `fix`: on), the tests' seed, easy, vanilla perception. Jobs: `m1` (treetop and ledge, test server 3), `m2` (review and
review-sword, test server 2), 6 reps an arm each; every rep a test, all passed (48 of 48). Counted a rep: deaths; arrows (all,
and those taken while held); holds (flights whose words end in "held"); seconds held (from a held flight's start until the bot
is `HELD_WITHIN` (2) off where it began, their union) and of those the seconds a walking shooter saw the bot within its reach
(climbRule.ts `shooterSeeing`, every 250 ms); the lowest health; how each hold ended.

### 5.1 treetop: the review's hold itself

The birch's top (feet y 82), the empty inventory, one pillager 7.3 off on the ground, the reflexes alone, 60 s.

| Arm | Dead | Arrows (while held) | Holds | Held s (in a shooter's sight) | Lowest health (mean of the reps') | How the holds ended |
| --- | --- | --- | --- | --- | --- | --- |
| line | 0 of 6 | 42 (36) | 160 | 308.1 (301.2) | 6.5 (13.4) | the rep's end in 5 reps; rep 1 by take_cover at 49.8 s, health 6.5 |
| fix | 0 of 6 | 22 (0) | 7 | 7.1 (7.1) | 15 (16.7) | every one off by the flight within 1.0 to 1.2 s: one leg of 11 or 12 blocks in 3.1 to 3.4 s, out of the pillager's sight |

The line stands held on the tree's top from its first flight on (5.6 to 12.2 s) to the rep's end in 5 reps, to take_cover at
health 6.5 in rep 1: 12 to 33 holds a rep, a held flight every 1.3 to 4.5 s, 2 to 9 bolts a rep while held. The fix's words
(rep 1's first; the others the same but for 7.7 to 8.5 off and 11 or 12 blocks): "held; in the fire of pillager 8 blocks away:
ran 11 blocks out of their sight (1 leg: 11 in 3.2 s there)", off the tree to (111.5, 77, 14197.5). Its 22 arrows came after,
none while held: the pillager walks after the bot and shoots again (about 6 to 30 s later); the no-weapon flight then runs on,
not held, down the hill to about (82, 79, 14195).

### 5.2 ledge: a skeleton below 17e's ledge

17e's cave mouth's ledge, 17e2's `noblocks` kit (no pillar blocks, no weapon), full health, night, no trail, a skeleton in the
cave below, the reflexes alone, 30 s.

| Arm | Dead | Arrows (while held) | Holds | Held s (in a shooter's sight) | Lowest health (mean) | How the holds ended |
| --- | --- | --- | --- | --- | --- | --- |
| line | 0 of 6 | 31 (31) | 163 | 178.7 (112.3) | 7.5 (13.8) | the rep's end, every rep |
| fix | 0 of 6 | 39 (39) | 195 | 178.7 (140.2) | 7.2 (13.0) | the rep's end, every rep |

The same in both arms. The skeleton shot in 4 of the line's reps and 5 of the fix's (in the others it did not come up: 0
arrows, 1 hold): 7.75 and 7.8 bolts a shooting rep. The lock's own search reaches 1 cell there (the ledge), so held1 reads the
fire and finds no cell ("in the fire of skeleton 2.2 blocks away: no cell out of their sight but into the open cave"), and the
line's answers follow in both arms: 19c's dig-in ("no rock to dig into near"), 22e2's walls ("walled in where it stood", 7 to
11 times a shooting rep in the line; the fix's words are cut by the measure's length). The walls leave the side over the drop open
(walls.ts `planWalls`, "over a drop"), through which the skeleton shoots.

**The first trial** (one rep an arm, with a walls step of held1's own after a failed pick, since dropped): line 8 arrows, all
held, lowest 11.3; fix 7, lowest 14.2, the same walls with the same open side. Nothing gained, so the step went out (section 4).

### 5.3 review and review-sword: the review's start

17a's place, its spawning emulated (a pillager every 15 s while fewer than 6), the south start, idle 60 s and then the model's
collect after each cut, 180 s. `review` with the empty inventory, `review-sword` with a stone sword and 16 cobblestone.

| Case | Arm | Dead | Arrows (while held) | Holds (reps with one) | Held s (in a shooter's sight) | Lowest health (mean) |
| --- | --- | --- | --- | --- | --- | --- |
| review | line | 0 of 6 | 13 (0) | 0 (0) | 0 (0) | 13.2 (17.4) |
| review | fix | 0 of 6 | 17 (0) | 5 (2) | 73.8 (7.3) | 2.5 (16.1) |
| review-sword | line | 0 of 6 | 3 (0) | 0 (0) | 0 (0) | 17 (19.0) |
| review-sword | fix | 0 of 6 | 3 (0) | 0 (0) | 0 (0) | 17 (19.5) |

- **The hold is rare on the whole start**: none in the line's 12 reps; the review's death was one rep of six there. So these
  cases say little of held1 either way; the treetop is its measure.
- **review, fix rep 2**: 4 holds at (86.6, 79, 14185.7), the hill's crest (the review's second hold was at (87.6, 79,
  14184.6)), a pillager 7.9 off. held1 read the fire and found no cell: **its search under 22e2's away bar reached 1 cell**, the
  feet (the line's own away search: "refuge none"), with the outpost's other pillagers about. The words: "no cell out of their
  sight but into the open cave". The pillager shot no more (3 arrows in the rep, none while held), and the bot stood there to
  the rep's end (73.3 s "held" by the measure, 6.8 s of it in a shooter's sight).
- **review, fix rep 5**: 1 hold at 34.7 s (80.8, 78, 14201), held1 ran 10 blocks out of sight in 2.9 s (its search 2,500
  cells, 1,519 allowed). Its lowest 2.5 came 90 s later and is not the hold's: at 124 s `arm_up` made a wooden sword, `defend`
  went at a pillager 7 off (two bolts, 11.5 to 5.5), then `take_cover` found no cover four times and ran 42 to 54 blocks a time
  with the pillager after it (a bolt at 145.5 s, to 2.5). No hold in that stretch.
- **review-sword**: no flight at all in 12 reps (`leave_outpost`, `early_gear`, `leg_logs`, one `defend`): with a weapon the
  no-weapon flight, the hold's source here, does not arise (section 4).

## 6. Tests

- `npx tsc --noEmit` (`npm run typecheck`): clean.
- The touched files' unit tests: `heldShooter.test.ts` (5 tests: `heldFire`, `heldUpFrom`, `fireWords`, `pickOutOfSight` on
  cells, and the case on 17a's place as a world: `pickRefuge` under 19c's up rule finds none on the birch's top, `pickOutOfSight`
  a cell out of the pillager's sight off it), with `caveFlight17e.test.ts`, `fleeAway22e.test.ts`, `fleeAway22e2.test.ts`: all
  pass.
- The whole unit suite once, `npx tsx --test --test-concurrency=1 "src/**/*.test.ts"` (45 min beside the server jobs): 5,059
  tests, 5,052 pass, 5 skipped, **2 fail: `src/brain/town/managers.test.ts`**, the two known red on Windows on the line (the
  common brief). Nothing else red.
- The server drill `held1.itest.ts`: 48 reps, all passed (section 5); the neighbours in section 8.

## 7. Open points, each with a recommendation

1. **19c's up rule holds on the surface** (`fleeToRefuge`: `upFrom = lock && caveFlightKnobs.up ? feet.y : undefined`, not
   one of this round's lines). It is the cause of the review's hold: on the surface the first flight climbs a tree or a crest
   and from there no refuge is left. **Recommendation:** a follow-up round keeps it to below ground as 19c2's group flight does
   (`groupFlightUpFrom`; held1's own pick does the same with `heldUpFrom`), measured with `caveDigIn19c` (held), `caveFlight17e`
   and held1's `treetop`. held1 stays as the net for a hold in a shooter's fire that comes another way.
2. **The hold with the away bar shut** (review fix rep 2: 22e2's away search reaches only the feet among the outpost's
   pillagers): held1 finds no cell and does nothing; its words still say "but into the open cave" (as the held words before it
   do) where the bar was the away rule. **Recommendation:** leave it: the away rule is the owner's (never toward a known
   hostile), and the pillager shot 3 bolts in that rep, none while held. A wording apart ("no cell out of their sight away from
   them") is model-facing text; if wanted, its own round with an eval.
3. **The ledge over a skeleton**: no cell out of its sight (the lock's search has the ledge only), 22e2's walls leave the side
   over the drop open, 7.8 bolts a shooting rep in 30 s in both arms, no death. **Recommendation:** no change in this round;
   no run's trace has it (section 3). A round of its own if a death shows it: a block on the drop side's edge where a player can
   place one, measured on this case.
4. **No striker within 8** is a condition of held1. Both traces' holds had one (section 3), so held1 would not have acted in
   either. **Recommendation:** keep it: with a striker at hand the hold's answers (17e's stand, 19c's dig-in, 22e2's walls and
   fight) were made and measured for that case.
5. **A pillager after the bot across the open** (review fix rep 5, after held1's run, health to 2.5): `take_cover` found no
   cover four times and ran on with the pillager following. Not a hold; **recommendation:** nothing here; watch for it in the
   runs' traces.
6. **held1 has met its case on the drill only** (the review, zone1's line rep 1, the treetop); no run's trace has a hold in a
   shooter's fire with no striker near. **Recommendation:** merge it on by default: where it does not act its words and its
   doings are the line's byte for byte, and on the treetop it took the held bolts from 36 to 0.

## 8. Neighbours

One job on the fix as committed, one rep each, on test server 1 (`nb.log`):
`CAVE17E=flight,notrail,noblocks CAVE17E_ARMS=fix FA22E2_CASES=corridor,far,barefar FA22E2_ARMS=fix CAVE19C_CASES=held
CAVE19C_ARMS=fix COVER11I_REPS=1 OUTPOST17A_REPS=1 ZONE1_CASES=site17a ZONE1_ARMS=fix` (each `_REPS=1`) over
`caveFlight17e`, `fleeAway22e2`, `caveDigIn19c`, `coverBack11i`, `outpost17a` and `zone1`: 14 tests, **12 pass, 0 fail**, 2
skipped (by name). held1's words ("in the fire of") appear in none of them: none has a walking shooter's fire at a hold with no
striker near, so held1 read and did nothing there, as meant.

| Drill, case | Result | Against its record |
| --- | --- | --- |
| caveFlight17e `flight` | alive at 3, the way back, not into the cave (2.9 s in it, stopped at the rep's end) | 17e's, 19c's: alive |
| caveFlight17e `notrail` | alive at 3, up the pillar | 17e2's: up the pillar, alive at 3 |
| caveFlight17e `noblocks` | **dead**: held, walled in (16 s), then the zombie at hand, health 3 to 0 at 18 to 19 s | 17e2's fix 2 of 3 dead, 19c's 1 of 2: the stand with the hand at health 3 (17e2 section 5, its open point 5); a zombie, no shooter: not held1's |
| caveDigIn19c `held` | alive, lowest 5.9, "refused, walls" (the dig-in's nook toward them, the walls) | 19c's and 22e2's fix: alive |
| fleeAway22e2 `corridor`, `far`, `barefar` | all alive, walled in where it stood (6 blocks), none past them | 22e2's fix: walled in, alive |
| coverBack11i `probe`, `climb`, `top` | all alive (lowest 18.9 to 20) | 11i's: alive |
| outpost17a `single` (fix) | alive at 14, the pillager killed at 4 s | 17a's: alive |
| zone1 `site17a` (fix, rep 1, the east start) | alive at 17, out of the zone at 13.8 s, 1 bolt, no hold | zone1's fix: alive |

## 9. Test server kept

**Test server 1** (127.0.0.1:25801, RCON 25901, the tests' seed `mcagent-eval`), left up with `--keep` by the neighbours'
job, no job on it at the end. Test server 2 (25802/25902, job `m2`) and test server 3 (25803/25903, job `m1`; rcl2 took it
over between my jobs) were reused kept servers of the same seed and are left up as well; none was cleared or stopped.

## The coordinator's review

The round's base was main `3b5b2a43`. The review waited for the owner's GitHub line to come into main (mrg2), then merged main `e201dc84` into the branch (`a5117a78`). main had added rcl1, mon1, walk1, drw2, rcl2 and mrg2 (pvp1's player foe at the tick's top of `reflexes.ts`, among others). `reflexes.ts` merged on its own, with no conflict.

- `npx tsc --noEmit` is clean.
- **Unit tests:** `reflexes.ts` is central, so the whole suite ran at concurrency 2: 5,210 tests, 5,201 pass, 5 skipped, 4 fail. All 4 are known Windows reds:
  - 2 in `managers.test.ts`;
  - 2 in ov2's `src/overlay/headless.test.ts` (from the remote; mrg2's open point 1).

### The code read
- **`reflexes.ts`:** only the held end of `fleeWith` under 17e's cave lock, and the new `heldOutOfFire`.
  - `heldOutOfFire` acts only in a walking shooter's fire with no striker within 8 (`heldFireOf`).
  - It runs at most 2 legs on the flight's own search under the lock's pass, 22e2's away bar, outside outposts, bastions and spawners.
  - It counts as acted at `HELD_WITHIN`. When it did not act, `outOfReachAfterStalls` follows as before.
  - Outside such fire its words and behaviour are the line's byte for byte.
- **`fleeToRefuge`, its callers and `heldOutOfCave`:** unchanged.
- **Model-facing text:** one clause after "held", only in such fire.

### Server test
`held1.itest.ts` with `HELD1_CASES=treetop,review HELD1_ARMS=fix HELD1_REPS=2`, and `playerFoe.itest.ts` (pvp1, the other new code in the tick), in one job behind the gate on test server 1 (kept; it stays up). 8 of 8 tests pass.

| Case | Review (fix) | The record's fix arm |
| --- | --- | --- |
| treetop 1 | 4 bolts, 0 while held; the hold ended "ran 11 blocks out of their sight (1 leg: 11 in 3.1 s)", lowest 17 | 22 bolts in 6 reps, 0 while held |
| treetop 2 | 5 bolts, 0 while held; ran 11 in 3.3 s; lowest 17 | as above |
| review 1 | 0 holds, 8 bolts, lowest 7.7: flights with no weapon from a pillager across the open, the record's point 5, not a hold | lowest 2.5 in rep 5, the same chase |
| review 2 | 1 hold, ran 11 in 3.9 s; 2 bolts; lowest 17 | |
| playerFoe | 4 of 4: one hit struck back once, four hits make a foe, the foe at low health answered as a mob | the remote's mrg2 run, 4 of 4 |

### Open points
All are taken with the round's recommendations, by the owner's standing word.
- **Point 1** (19c's up rule holds on the surface, the hold's root) is a candidate round, held2.
  - No run trace shows it: the 2 traces with the hold had a striker within 8, where held1 does not act.
  - By the narrow-hardening rule it waits for a run that shows it.
  - Measure it with caveDigIn19c held, caveFlight17e and held1's treetop.
- **Point 5** (a pillager chasing an unarmed bot across the open): seen again here, at 7.7. It is watched for in z25's traces.
- **Points 2, 3, 4 and 6:** kept as recommended.

Merged.
