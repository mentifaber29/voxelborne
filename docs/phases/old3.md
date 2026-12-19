# Phase old3: fourteen old red server tests

Branch `rework/phase-old3` from main `1fd351c3` (chk1). Worktree `.worktrees/old3` (`node_modules` a junction). Every server job by
the runner (`npm run test:file -- --keep`, behind the coordinator's CPU gate), one job at a time, `env -u OPENAI_API_KEY`: the first
made test server 3 (127.0.0.1:25803); the runner gave the later ones the first slot no job held, a server of the tests' seed that a
run had left up with `--keep` (slots 2, 3, 4, 5 and 7, each under its lock while the job ran, each left up as found). No eval
run, no model call. The probes (copies of a drill with more logged, not committed) and every log are in the worktree's `logs/`
(ignored).

## The owner's word

2026-12-10: every server test must pass. A red test means the behaviour is wrong: fix the behaviour. A test is changed only with
evidence that its setup is broken or outdated, or that it asserts an outdated rule of the owner, and the rule is cited.

The 14 files were red on main `1fd351c3` and on `7f651a3b`: blaze, caveFight6x, cliff, meleeRule, night, walls7d, sealAll7j,
stairFight, kinCave12r, bruteFlight14g, flightHang9m, coverBack11i, caveLava7p, breakOff.

## 1. The table

"Base alone" is the coordinator's run of `7f651a3b` with one file at a time (its `base-logs`), "base load" its run of the whole
suite on chk1 (`chk1-red.txt`), both as passed/failed tests. "old3 before" is this round's own first run of the file alone on the
branch before its change (job b1, or b2 and b5 where named; "-" where its change was in the tree before its first run). "After" are
the jobs F1 (`4937f0b8`), F2 (`dc4a62b3`) and F3 and F4 (`02f2feac`, the final code), each file alone on its server (a job runs its
files one after another; section 4). Cells are passed/failed tests of the file (skipped ones not counted). Cause: (a) behaviour, (b)
an outdated rule in the assert, (c) the setup.

| File | Base alone | Base load | old3 before | F1 | F2 | F3, F4 | Cause | Change | Commits |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| blaze | 15/2 | 13/4 | - | 17/0 | 17/0 | | (b) 8v's `fight_shooters` at a skeleton; nm1's no sweep | 2.1: the asserts | `f51ba646` |
| breakOff | 4/1 | 4/1 | 4/1 | 4/1 (a piglin on the site) | 5/0 | 5/0, 5/0 | (b) 18k's roof; (c) mobs on the site | 2.2: the roofed cell's assert; the site cleared, spawning off | `f51ba646`, `dc4a62b3`, `02f2feac` |
| bruteFlight14g | 0/1 | 0/1 | probe, fix: alive 1 of 2 (b5) | 0/1 (alive: line 1/4, fix 0/4) | 0/1 (line 2/4, fix 1/4) | | (a), **open** | none (2.12) | |
| caveFight6x | 3/1 | 2/2 | 3/1 | 4/0 | 4/0 | | (c) 12m: the skeletons out of view | 2.3: faced to them | `0971ab34` |
| caveLava7p | 5/1 | 5/1 | 5/1 | 5/1 (another test: 2.4) | 6/0 | F4: the walk 6 times (probe), none under 0.6 | (c) a player's fire-immune ticks | 2.4: the reflexes start once alight | `0971ab34` |
| cliff | 5/1 | 0/1 (6 cancelled) | 5/1 | 6/0 | 6/0 | | (c) the command's knockback | 2.5: knockback resistance for the hit | `0971ab34` |
| coverBack11i | 5/1 | 4/2 | - | 4/2 (before its fix) | 6/0 | F4: 6/0 | (a) 11i's steer read at 15l's pace | 2.11: `waterBackKnobs.freeHand` | `c68140c8` |
| flightHang9m | 4/1 | 4/1 | jam 0/1 (alive 2 of 4; b5) | - | 3/2 (jam alive 0/3, hang 2/3) | hang 1/0 (alive 4/4) | (a), **open** (jam) | none (2.13) | |
| kinCave12r | 11/1 | 11/1 | 11/1 (b5) | 12/0 | 12/0 | | (c) the first arrival's waits | 2.14 | `4937f0b8` |
| meleeRule | 2/3 | 2/3 | 2/3 | 4/1 (the open corridor) | 4/1 (the open corridor) | 5/0, 5/0 | (b) 22e, 13u, 14u; (c) the quiet carried, natural spawns | 2.10: the asserts; `start()` forgets the quiet; spawning off | `31c85f6d`, `dc4a62b3`, `02f2feac` |
| night | 7/1 | 7/1 | 7/1 | 8/0 | 8/0 | | (a) the crowd's cut lost by the defend's knockback | 2.8: `crowdCutKnobs` | `648dd5ce` |
| sealAll7j | 1/1 | 1/1 | - | 2/0 | 2/0 | | (c) 12m: the creeper behind the bot | 2.6: `SEALALL7J_YAW` 0 | `0971ab34` |
| stairFight | 6/1 | 6/1 | 6/1 (b2) | 7/0 | 7/0 | | (b) 21b's `heal_up` meal | 2.7: the watcher and the assert | `f51ba646` |
| walls7d | 3/1 | 3/1 | - | 4/0 | 4/0 | | (a) the crowd's flight knew no way through the water | 2.9: `groupWaterKnobs` | `648dd5ce` |

Beside them (not of the 14, run for what old3 touched): cutFlee9u 4/0 and 4/0, zombieCrowd22b22e 12/0 and 12/0, zombieCrowd7z
3/0 and 3/0 (F1, F2); shoreDrowned13a 11/1 in F2 (section 5).

## 2. The files

### 2.1 blaze (b)

Two tests failed, both asserting what the owner's later rules replaced:
- **"projectile: a skeleton shooting from a pen 8 blocks off ... the guard raises it at its draws"** counted only 5j's `guard`.
  Since 8v (the owner's word of 2026-11-23 on skeletons: the shield up until an arrow strikes it, then at it with the sword until it
  is dead) a skeleton is met by `fight_shooters` ("the shield up until an arrow strikes it"), the sword and the shield carried. The
  assert takes either as the shield raised at its draws; `seen.raised >= 1` stays.
- **"plain full-charge hits on the blaze, for comparison: the sweep hurts the piglin beside it"**: since nm1 (the owner's word of
  2026-12-07: no hit may touch a mob to spare that is not its target) every `bot.attack` of the body is made from a jump beside a
  mob to spare (`neutralSwing.ts` under `vanilla.ts`), so a "plain" hit sweeps nothing any more and the comparison had nothing to
  compare. The comparison runs with nm1's sweep half off (`neutralSwingKnobs.sweep = false`, its own knob) for this test alone.

### 2.2 breakOff (b)

"an earlier break-off's cell 3 blocks off, 6 of its 8 walls standing: bunker() walks into it and places only the 2 open ones":
since 18k (the owner's word of 2026-12-03: a roof over every set of walls, `walls.ts roofKnobs.always`) the cell gets its roof too:
the 2 open walls, 13q's block on a wall's top in a jump and the roof over the head, 4 blocks. The assert reads the roof knobs: 4
blocks and the roof over the head with them on, 2 with `WALL_ROOF_ALWAYS=off`. 13q's `jumpBlockOnWall` (chk2's) was not touched;
this case only counts its block.

A second change, of the setup (c): in F1 "the cleanup further off, a spawner left asleep" failed in 1.2 s at its first assert, before
any reflex: "not safe: piglin 9 blocks away" (`notSafeToTidy`). The wide Nether site (1100, 40, 1000, closed by barriers) is laid
over itself by each test and nothing took away what stood on its floor: a piglin spawned there since the test before (green in the
base runs, b1 and b2). `wideNetherSite` now kills what is not a player inside it, as meleeRule's corridor does on the same ground,
and the file sets natural spawning off for its run (`spawn_mobs`, set back after; the same ground spawned wither skeletons during
meleeRule's tests in F2, section 2.10).

### 2.3 caveFight6x (c)

"part armour, the health falling fast to 11 among two skeletons in sight, a zombie near, the stair behind": the arena faces the bot
south, the two skeletons 72 degrees and more off its view. Since 12m (the owner's word of 2026-11-27: the reflexes know a mob only
in view, heard or hitting; `mobKnown.ts`) the bot did not know them: the zombie's first blow started the defend, and the bot saw the
skeletons only when it turned. The case is named "two skeletons in sight". The bot now faces the room's west end where they stand
before the mobs come (as 12m turned meleeRule's bot to its five).

### 2.4 caveLava7p (c)

"in a fire at health 8: out of it, the fire put out with the bucket, alive": a player catches fire only after 20 ticks in a fire
(vanilla's fire-immune ticks of a player; the fire block counts them up). `out_of_fire` now steps out in 0.7 s: started with the
fire, the reflexes had the bot out before it ever burned ("burned 0 s", no bucket wanted), so the case the test is for (the bot
burning, at 8) never came. The reflexes start once the bot is alight; its `out_of_fire` and its bucket are measured from there.

In F1 this test passed and the file's "mc.exploreCave as the model called it: never in the lava, never beside it" failed (the body's
box 0.20 from the pool's flow, the assert's least 0.6), the one time in ten whole walks (base alone, b1, b2, F1, F2 and five of the
probe's six in F4). Not this section's change (it acts in the fire test only); section 5, point 3.

### 2.5 cliff (c)

"hit by a zombie 6 blocks off while standing at the edge: it steps back from the edge, then fights": the drill's `/damage` "by" the
zombie comes with vanilla's knockback (0.4, away from the zombie: east, over the edge), about 0.9 of a block on the ground, a blow
no zombie 6 off deals. The bot stood on the edge column's middle and was off the shelf before the reflexes' first read ("attacked
by zombie from 7.4 blocks", then dead in the lava 56 below), and the other six tests of the file were cancelled with it. Knockback
resistance 1 for the command's hit alone (set back to 0 at once and in the `finally`), so the case is the one named: at the edge,
hit.

### 2.6 sealAll7j (c)

`tunnel` (z1r-s8): 7j2 (docs/phases/7j2.md) found the drill's start (yaw 180: the bogged and the silent creeper behind the bot)
against 12m's rule (the bisect: green on 12m's parent `690b1dba`, red from 12m's merge `764c3821`), measured yaw 0 (the bot facing
the cave, both mobs in view, as z1r-s8's bot that had fought there) at 8 of 8 with every assert as it is, and left the default for
the owner's answer (its question 1, recommendation 0). A start whose silent creeper behind the bot the owner's rule keeps unknown
tests no case the bot can be in: the default is 0 now; 180 stays the measure (`SEALALL7J_YAW=180`). No assert changed.

### 2.7 stairFight (b)

"hungry and hurt (health 11, food 17) in the stair: a zombie that comes up behind during the meal ends the meal and is fought at
once": since 21b K1 (the owner's word of 2026-12-06: low health is healed where no mob is near) the meal at 11 with none within 12
is `heal_up`'s, a reaction with a name. The drill's watcher waited for the tick's own meal (the reflexes busy, no reaction named)
and summoned the zombie only then, so it never came. The watcher takes `heal_up`'s meal too (the bot eating in it), and the assert
takes `heal_up`'s stop for the zombie (given way to it at hand or to its blow, or its own step's end for a hostile within 8 or a
mob's hit) beside 6a's "eat: the meal stopped". The answer within 1.5 s, alive: unchanged.

### 2.8 night: the 7z day case (a)

"three zombies by day with a stone sword and no armour: fought as they come, run from once the three are at hand (7z)": the
defend fought them one at a time, 20 to 10, and the crowd's flight never came (base alone 1 failed, base load 1 failed, old3 before
1 failed). The probe (`logs/probe7z.itest.ts`: the case, the danger read every 250 ms beside the reflexes) found two ways it fails:

1. **The crowd read, then lost.** The three came within 3 (7z's crowd, `plainCrowd.ts`) during the defend; 5r's group cut ("a
   dangerous group near", `reflexes.ts`) cut the defend for it; then the reflexes' quiet half second after a cut (react's
   `finally`) let the blows' knockback put one of the three beyond 3 again, and the next tick read no crowd and began the defend
   anew (line rep 3 of job b4: one crowd read at 3.9 s, no flight). The cuts of 13z, 16k and 20e give the next tick at once
   (`choreCutNow`); 5r's group cut had not.
2. **The crowd never read.** The defend's own blows knock the one they strike about a block back while the next comes in, so the
   three are never within 3 at once (job b4's line rep 2: 3.0, 1.3, 3.3 off; 3.2, 2.0, 1.6; 2.9, 2.9 and a dying one), 20 to 10 in
   12 s, as before 7z.

The change (`crowdCut.ts`, two knobs):
- `next` (`CROWDCUT_OLD3=off` for the line): where 5r's cut is for a crowd at hand (the read's `crowd`, not a wave), the next tick
  comes at once and, within `CROWD_CUT_CARRY_MS` (1 s) of the cut, the tick's group flight runs on the cut's read where its own
  read finds no flight (`flightRead`).
- `wide` (`CROWDCUT_OLD3_WIDE=off`): 5r's cut read, while the running reaction is the defend, counts the crowd at hand with 10m3's
  knockback block (`hurtStanding.ts cutCrowdAt`: `CROWD_AT_HAND + CUT_CROWD_KNOCK`, 4), as 10m3 reads it after its own cut and for
  the same reason: the one the defend's blow has just put beyond 3 is of the crowd that holds the bot. Only there: the tick's own
  group read is unchanged.

The measure (the probe, the same server, the arms in turn, a crowd's flight in the 12 s as the drill asserts it):

| Job | Arm | Reps | Crowd flight | Notes |
| --- | --- | --- | --- | --- |
| b3 | line | 3 | 1 of 3 | health 19.5, 11.2, 14.7 |
| b3 | a first try: the next tick's own read made wide (10m3's block), no carry | 3 | 2 of 3 | its miss a next tick with the zombies 1.2, 4.5 and 1.0 off: dropped for `next` |
| b4 | line | 3 | 1 of 3 | rep 2 no crowd read (way 2), rep 3 a crowd read and lost (way 1) |
| b4 | fix, `next` only | 3 | 2 of 3 | rep 3 started inside the last rep's 3 s hit window (a probe fault, mended for b5): a defend from 0.5 s, no crowd read |
| b5 | line | 3 | 2 of 3 | rep 3 a crowd read and lost |
| b5 | fix, `next` and `wide` | 3 | **3 of 3** | 2, 2 and 2 crowd flights; health 18.5, 16, 20 at the end |

### 2.9 walls7d: the pillar case (a)

"z1n-s5's kind: on its own pillar in a pool, four zombies at hand from the trench beside it, health 12, bare: no walls; out by the
water, alive" (base alone 1 failed, base load 1 failed). 7d made the pool the way out (`wayOutCells`, `wetWayOut`, `leaveByWater`)
for the flight the tick starts for the health. Since 7z four plain mobs at hand without armour are a crowd, and the crowd's flight
(`flee_group`) comes first in the tick and knows no way through the water. The probe (`logs/probeWalls.itest.ts`): `flee_group` at
0.26 s ("a crowd: 4 plain mobs at hand"), its plan a pocket of 4 dry cells with no refuge, its walls ("1 to place, 1 held, can
close; east a zombie in it", the other three sides over the pool), the bot knocked out of its cell and back onto the pillar again
and again; dead in 6 s, or knocked into the pool and drowning-low at the surface.

The change (`groupWater.ts`, knob `GROUPWATER_OLD3`): where the crowd's flight would start (a crowd at hand, not a wave) and only the
water leads away (7d's `wetWayOut`: no refuge on dry land, one through the water), 7d's flight that way instead, as the health's
flight takes it. Every other group flight as before.

| Job | Arm | Reps | Alive | Reactions |
| --- | --- | --- | --- | --- |
| b3 | line | 3 | 1 of 3 (7.5) | as below |
| b4 | line | 3 | 1 of 3 (12.7) | `flee_group` "a crowd: 4 plain mobs at hand", then `surface`, `swim_away`; dead twice |
| b4 | fix | 3 | **3 of 3** (20, 20, 20) | `flee` "... a crowd: 4 plain mobs at hand, the way out through the water; went 10 blocks by the water" |

**Model-facing text:** the reaction's reason is new for this case: `"<the group read>, the way out through the water"`. Its words
are 7d's (the health's flight says the same). It reaches the model as a reflex event's line.

### 2.10 meleeRule (b, and c)

`away first from a dangerous group (5r)`, three corridor tests (all three red in every base run):
1. **closed** (the corridor behind the bot closed): asserted 5r's "it sprints through or past them to the open ground" (the owner's
   word of 2026-11-18). That is replaced by the owner's word of 2026-12-07 (22e, `fleeAway.ts`: a flight never runs toward the
   danger nor through the group; where the way away runs out, the walls, a pillar against wither skeletons or the fight with the
   shield) and 14u's for wither skeletons (2026-11-30: "in a dead end wall in, 2 blocks high"). The bot behind the five is in a dead
   end (13u's read, `flight_dead_end`). The test now asserts: the group's flight first, a dead end read (or no way out), never north
   of z 1002 (toward them), no reaction holding it on the way, the walls (or a pillar, or the shield's fight) at the end, alive.
2. **open** (the corridor behind goes on to open ground): "it runs, never stands to fight, and places no wall". Since 14u (the
   owner's word of 2026-11-30 on wither skeletons: "4 blocks up and fight from there", else run) the flight goes up a pillar 4 high
   at a leg's end clear of them (`witherThree.ts pillar`): the probe's three reps on the open ground south, 9 to 12 off them, up 4,
   health 20. 5r's "no wall" counted every cobblestone gone; it now asserts no `walls` event, and blocks placed only with a pillar.
3. **sealed** (both ends shut): "no way out, it walls in": since 13u a shut place of fewer than 300 cells with the group on one
   side is a dead end, its far end the plan's refuge ("24 cells, to (1100, 1003) 0 steps"); the dead end's read counts as no way out.
   The walls asserted as before (survival never was: "the walls may not save it among five in a shut corridor").

The probe (`logs/probeMelee.itest.ts`, three reps a case, the knowledge and the danger read every 200 ms) showed `flee_group` first in
every rep (5 of 5 known "seen" at the first tick), the dead end read in every closed and sealed rep and the walls there. Its clean
reps (its reps 2 and 3 of closed and sealed had the reps before's skeletons left, 8 and 9 of them):
- open 1 and 2: the flight south to the open ground, a pillar 4 high, alive at 20; open 3: "every way on leads toward them" at the
  start (refuge null), the walls where it stood, dead.
- closed 1 and sealed 2: the walls "6 to place, can close", the east and west walls placed (4 blocks), the north one never (a
  wither skeleton in its cell), the bot in the one-wide slot with the north open, its shield up and down, 1 to 2 health a second,
  dead at 15 s.

In job F1 (the final code but this section's change, alone) the closed and sealed tests passed (alive) and the open one failed at
its first assert: `["defend: wither_skeleton 2.5 blocks away","defend: attacked by wither_skeleton from 1.8 blocks","flee_group: 3
wither_skeleton (nearest 1.3); weight 3 of 1.5"]`. Then two fights before the group's flight. The probe (job P1, the open case alone,
3 reps) had `flee_group` at 0.25 s in every rep, all five "seen" at the first tick (score 5 of 3). The difference is the test before
it: the closed test waits for its reaction's own end (`flight`: up to 45 s after its 30), and that flight ended by itself with "no
way out through the terrain ...: walled in where it stood ... held in the walls" (F1's THROUGH line). A flight that ends so sets the
flights' quiet for 10 s (`reflexes.ts`: `if (text.startsWith("no way out")) this.fleeQuietUntil = Date.now() + 10000`), and every
group read, the 5r cut's too (`groupRuns`), waits for it. The open test's setup (the corridor, the kit, the five) takes less than
that, so the reflexes started inside the closed test's quiet: the defend at the nearest, the group's flight 10 s late. The probe's
closed rep ran 22 s and stopped its reflexes while the flight still held (its text "stopped: reflexes stopped", no quiet: job P2's
`QUIET before start` negative), which is why the probe never met it.

The cause is the test's sequence, so (c): the quiet is its place's, and `start()` already forgets what a test's earlier trip left (the
trail, the waves, the portal's arrival). `start()` now also sets `fleeQuietUntil` to 0. In the game the reflexes start once
(`body.ts`), so the game's behaviour is unchanged; no knob.

In job F2 (with that change) the open test's first reaction was the group's flight, and it failed on its count: "flee_group: 7
wither_skeleton" where 5 were summoned; by its pillar "8 wither skeletons", and the sealed test after it read "the 10 between it and
the way on". The count grew while a test ran, after the corridor's kill of every mob on the site: natural spawns. The site is dark,
spawnable ground (netherrack under barriers), and the file, unlike most server tests, left natural spawning on. It also explains the
probe's "reps before's skeletons" (8 and 9 of them) and the piglin on the same ground that failed breakOff in F1 (2.2). Both files now
set `spawn_mobs` false in `before()` and back to true in `after()`, as 223 server test files do. Setup (c).

With both changes (`02f2feac`, jobs F3 and F4) the file passed 5 of 5 twice: closed, the group's flight, "a dead end of 7 cells
behind the bot", the walls (8 and 9 blocks placed; F4's "walled in where it stood"), health 20; open, the group's flight south
and a pillar 4 up 8.5 and 10.2 off the nearest, health 20; sealed, the dead end's walls, health 20. breakOff passed 5 of 5 in both too.

### 2.11 coverBack11i (a)

11i's drill (z10y-s6's waterfall: the bot swims or walks up the waterfall's column, a skeleton's arrow at y -16.6 pushes it out of
the column over a fall of 25): "top 1" failed in the coordinator's run alone, "climb 1" and "climb 2" in this round's F1 (alone on
the branch); the other reps passed. Every rep of the five jobs read (base alone, b4's probe, F1: 12 reps with a skeleton's shot)
splits on one thing, the shield as the bot left the column (the drill's tick key `U`: an item in use; the guard raised it at the
skeleton's draw):

| The shield as the bot left the column | Reps | Steered back into the water (11i's `break_fall` "pushed out of the water ...: steered back into it") | Dead |
| --- | --- | --- | --- |
| down | 9 | 9 | 0 |
| up | 3 (base top 1, F1 climb 1 and 2) | 0 | 3 (25.7 onto the ground) |

The cause: since 15l (`useSlow.ts`, the owner's word of 2026-12-01) a player who uses an item moves at a fifth of its pace and begins
no sprint, in every simulation of the bot (`bot.physics.simulatePlayer` wrapped), the fall reflex's previews too. 11i's decision
(`fallBreak.ts considerWater`, `steerBackIntoWater`) reads the steered fall (forward and sprint toward the water's middle) on that
simulator: with the shield up, at a fifth of the pace and no sprint, it never reached the water, the decision was null and no steer
was taken. 11i came before 15l (its measures had no such slowdown). A player pushed out of the water over a deadly fall lets go of
the use and steers.

The change (`fallBreak.ts waterBackKnobs.freeHand`, `WATERBACK_OLD3=off` for the line): with an item in use, the steer is read with
the use let go (`useSlow.ts simulatedFree`: the simulation's use set aside for the synchronous preview only), and when it is taken
the use is let go (`deactivateItem`), so the steer moves at the full pace. Without an item in use, as before.

The measures:

- `coverBack11i.test.ts` (unit, the fixture's cave and prismarine's physics, no server): from the run's push out of the column, 0 to
  3 ticks out, 11i's decision on a simulator at 15l's pace (the keys at 0.2, no sprint: `useSlow.ts`'s wrap) finds no steer in any
  tick; on the plain one it finds one in every tick. The cause in one test.
- The probe on the server (`logs/probe11i.itest.ts`: the drill's top case, line and fix in turn by `waterBackKnobs.freeHand`, the
  shield raised at the shot, and for 1.5 s after it every lowering but the fall reflex's held back, as `swim_away` left it up in
  the reps that died; job P2): line **0 of 3 alive** (no `break_fall`, 26.1 to 26.2 onto the cave floor each), fix **3 of 3
  alive** (each "pushed out of the water ...: steered back into it", falls of 5.1 to 6.2 into the water, the fall reflex the one
  that lowered the shield).
- The same probe without the hold (job P1, 2 reps a case and arm): the line died once, in the one rep whose first reaction was
  `swim_away` (the shield left up); in the others `flee` came first and lowered it in time, and the line steered back as before.
  Fix 4 of 4 alive.

### 2.12 bruteFlight14g (a, open)

"the line and the fix in turn" asserts every fix rep alive (14g, 2026-11-29: the brute's flight on z13o-s4's recorded bastion
floor). Red in every base run; the probe (`logs/probe14g.itest.ts`: the drill with the path updates, the control state every 0.5 s
and the reflex events) on the branch, fix arm, 2 reps of 30 s: alive 1 of 2, the flights at 0.10 a second.

What it does now: the first flight's plan has no refuge (`flight_plan` "refuge": null) and 22e's away rule says "every way on leads
toward them (piglin_brute 4.5)" at 0.3 s. The plain flight's no-way end (22e2: `noWayEnd`, the walls where it stands) walls the bot in
(the next flight's plan: 1 cell), but the plain flee's 10 s reflex limit cuts the hold in them, and the next tick's flight starts
again from inside the walls with the brute 1.9 off ("stood still 2 times with a mob at hand, another way each time ... a leg away:
0.0 in 1.0 s"), its paths partial and over "a deadly drop"; the brute strikes through the gaps. Rep 2: down to 2.6, then a flight
with a refuge at 0.4 off, dead. 14g's own measure (before 22e, 2026-11-29) had the flight at 3 to 4 blocks a second out of the
brute's sight.

Not fixed in this round: it is the meeting of 22e's away rule (the owner's word of 2026-12-07), 22e2's no-way end for the plain flight
and the plain flee's 10 s limit, on a bastion floor (zone1's `leave_bastion` and the brute rules beside it). bows3 (section 8.5) found
the brute alone killing the bot on a closed floor in 2 of 2 and asked the owner (its question 2). Recommendation: a round on the brute
under 22e: the plain flight's no-way end held for its walls (not cut by the flee's 10 s limit, as the group flight's 90 s holds
them) and no new flight from inside closed walls, measured on this drill (line against fix, 4 reps an arm).

### 2.13 flightHang9m: the jam case (a, open)

"jam: the same with the hand held for good (the run's digDown): the rest's meal and the watch let the bot answer" (the other four
cases pass). Base alone: alive 2 of 3. Run alone on the branch (`HANG9M=jam HANG9M_REPS=4`, job b5): alive 2 of 4, lowest 0, 0, 4.6,
3.4; in F2 (the file whole): alive 0 of 3 (two as below, the third at a creeper's blast 6 s in, its flee "did not end at its time
limit"). Base's reps answered the zombie after the failed flight with `fight_close` ("stood against with the shield"); the branch's
with 21b K2's low walls (`lowNoMelee`, `break_off`). That difference is main's (143 commits between `7f651a3b` and `1fd351c3`, among
them held1 and zone1 in `reflexes.ts`), not this round's: these reps have no `defend`, no crowd and no `flee_group`, the only paths
old3 changed. Both deaths: the
first flight ran 22 to 23 blocks to dry open ground, a zombie came close again at health 9, and `break_off` began: "the flight from 2
of the kin failed 0.5 s ago: no melee at low health, walled in with a roof to heal" (21b K1, the owner's word of 2026-12-06), then
"did not end at its time limit (an await in it ignored the abort)", 11 mob hits, dead.

The cause: 21b's low walls (`lowWallsHere`: `bunker`, then `holdLow`) came after 9m. Their block placements wait for the hand with no
signal (`blocks.ts`' `ctx.hand.run(...)` with no wait: 9m gave a signal to the meal's wait only, `food.ts`), and in the jam the hand
is held for good, so the walls wait for good. The walls and the hold in them are a deliberate stand (9m: no reaction is cut for
them), so 9m's watch does not cut the stand either, and the zombies strike the standing bot.

Not fixed in this round: every action's wait for the hand would need its action's signal, a change below every action (an aborted
action's clean-up that asks for the hand afterwards would then fail at once, `context.ts waitTurn`). Recommendation: a round that
gives the reflexes' own hand waits (the walls, the pillar, the low hold's placing) the reaction's signal, or lets a reaction take the
hand from a holder that ignores its abort, measured on this case (line against fix, 4 reps an arm) and on the hand's users.

### 2.14 kinCave12r (c)

"kin cave 1" failed in both of the coordinator's runs at its start, before the reflexes were on: "timed out waiting for: at the
start" at 19.6 s (`atStart`'s 10 s for the client to see the bot on the ground at the landing), right after `laySite`'s first
laying of the whole fixture, its block updates still coming. On the branch alone (job b5, before this change) "kin cave 1" passed
and the file's first test, "kin cave edge 1", failed earlier still: "timed out waiting for: the box seen" (`placeBack`'s 120 s for
the client to have the fixture's corners after the tp over it), on the test server's first arrival at that place; the 11 other
tests passed (edge 2 to 4, cave 1 to 4, lone9 1 to 4). Every failure is the first arrival's wait, before
any reaction. The change: the tp is sent again every 30 s while the box is unseen (120 s in all, as before), and the start's wait is
30 s. Setup only; no assert changed.

## 3. The code

- `src/body/crowdCut.ts` (new), `crowdCut.test.ts` (4 tests): `crowdCutKnobs` (`next`, `wide`), `CROWD_CUT_CARRY_MS`,
  `crowdCutCarried`, `crowdCutCarries`, `flightRead`, `crowdCutWide`.
- `src/body/groupWater.ts` (new), `groupWater.test.ts` (1 test): `groupWaterKnobs`, `groupWaterWanted`.
- `src/body/reflexes.ts`:
  - 5r's cut (the acting branch, `HOLDS_IN_PLACE`): the read with `crowdCutWide`; the cut for a crowd gives the next tick at once
    and notes its read (`crowdCutAt`, `crowdCutRead`, two new fields).
  - The tick's group read (before the group's flight): `flightRead` over it.
  - The group's flight: the carried read cleared; `groupWaterWanted` and 7d's `wetWayOut` before `flee_group`, 7d's
    `leaveByWater` and `recover` then.
- `src/body/fallBreak.ts`: `waterBackKnobs.freeHand` (`WATERBACK_OLD3`); in `considerWater` the decision read under
  `simulatedFree` with an item in use, and the use let go (`deactivateItem`) when the steer is taken.
- `src/body/useSlow.ts`: `simulatedFree(bot, fn)` (the use set aside for a synchronous preview); `useSlow.test.ts` one test.
- Tests: blaze, breakOff (the roofed walls' assert, the wide site's clearing, natural spawning off), caveFight6x, caveLava7p,
  cliff, kinCave12r, meleeRule (the corridor's asserts, natural spawning off), sealAll7j, stairFight (sections 2.1 to 2.14);
  `coverBack11i.test.ts` (unit, 2.11).

Other rounds' files: `reflexes.ts` is everyone's. This round touched 5r's group cut, the group flight's start and `start()` only,
not chk3's blaze lines nor chk2's `jumpBlockOnWall` (13q). `fallBreak.ts` (11i) and `useSlow.ts` (15l) are no neighbour round's. The wall cases (walls7d, breakOff, sealAll7j) did not lead to `jumpBlockOnWall`:
breakOff's roofed cell counts its block (2.2), walls7d's fix goes by the water before any walls, sealAll7j's change is its start.

## 4. Tests run

Server jobs, one at a time, each behind the CPU gate (passed/failed as the runner counts, probes included):

| Job | Files | Result |
| --- | --- | --- |
| b1 | cliff, meleeRule, night, caveLava7p, breakOff, caveFight6x (before the changes) | 26/8 |
| b2 | probe7z (2 reps), cliff, caveLava7p, breakOff, caveFight6x, stairFight, blaze (the setup and assert changes in the tree) | 46/1 (stairFight's meal, before its change) |
| b3 | probe7z and probeWalls (3 reps an arm, line and fix), night, sealAll7j, stairFight | 26/0 |
| b4 | probe7z, probeWalls, probeMelee (open, closed, sealed), probe11i (top, 4 reps) | 25/0 |
| b5 | flightHang9m (jam, 4 reps), kinCave12r, probe14g (fix, 2 reps), probe7z (`next` and `wide`) | 17/3 |
| F1 | the 14 but flightHang9m, with cutFlee9u, zombieCrowd22b22e, zombieCrowd7z (`4937f0b8`; `c68140c8`'s change in the tree from cutFlee9u on) | 96/6 |
| P1 | probe11i (climb and top, 2 reps a case and arm, the shield raised at the shot), probeMelee (open, 3 reps) | measures (2.10, 2.11) |
| P2 | probe11i (top, 3 reps an arm, the shield held up), probeMelee (closed, open) | measures (2.11) |
| F2 | the 14 with cutFlee9u, shoreDrowned13a, zombieCrowd22b22e, zombieCrowd7z (`dc4a62b3`) | 114/5 |
| F3 | flightHang9m (hang, 4 reps), meleeRule, breakOff (`02f2feac`; the lava probe did not load: a typo of the probe) | 11/1 |
| F4 | probeLava7p (6 reps), meleeRule, breakOff, coverBack11i (`02f2feac`) | 17/0 (the probe's walks: none closer than 0.78 to the lava; section 5, point 3) |

Without a server: `npm run typecheck` clean; `npm test` (the whole unit suite) twice, last on `c68140c8`'s and `dc4a62b3`'s code: 5235
tests, 5227 passed, 3 failed, the known reds (managers.test.ts twice on Windows, lavaHandover10z, which passes 2 of 2 alone); the
touched units alone: crowdCut.test (4), groupWater.test (1), useSlow.test (with old3's, all), coverBack11i.test (6), fallBreak's.

## 5. Open points

1. **bruteFlight14g** (a), red before and after (2.12): 22e's away rule, 22e2's no-way end and the plain flee's 10 s limit meet on
   the bastion's floor; the walls are cut by the limit and the next flight starts inside them. Recommendation: a round on the brute
   under 22e (the plain flight's no-way end held for its walls, as the group's 90 s holds them; no new flight from inside closed
   walls), measured on this drill, line against fix, 4 reps an arm. It touches the owner's rules on brutes (bows3's question 2).
2. **flightHang9m's jam** (a), red before and after (2.13): 21b's low walls wait for the held hand with no signal and the bot stands
   under the zombies. Recommendation: a round that gives the reflexes' own hand waits (the walls, the pillar, the low hold's placing)
   the reaction's signal, or lets a reaction take the hand from a holder that ignores its abort; measured on the jam (4 reps an
   arm) and on the hand's users. Its **hang** case, green in base (alive 3 of 3, lowest 2.3), lost 1 of 3 in F2 and 0 of 4 in F3
   (lowest 3.4, 0.1, 3.4, 3.4): the same reactions as base's (flee, creeper_blast, `fight_close` at health 3), none of old3's paths
   in them. A drill at the edge of life; recommendation: watch it in the next suite run, and if it goes red, a probe of the
   `fight_close` that stands 20 s at health 3 with the zombie 3.8 off.
3. **caveLava7p's exploreCave walk**: green in base alone, b1, b2 and F2 (the box 0.78 to 0.80 from the pool's flow), red once in
   F1 (0.20): that walk saw a diamond vein (stand 7 off, not 6), mined it and stood with the body in the cell diagonal to a flowing
   lava cell, which the cave's lava rule (`caveLava.ts`) keeps out of a path. The reflexes were on, none answered lava or fire. Not
   changed in this round. The probe (`logs/probeLava7p.itest.ts`, the walk alone, every tick closer than 0.6 logged; job F4, 6
   reps): no tick closer than 0.6 in any; five walks at 0.78 at the closest, one of them the diamond vein's walk as in F1 (55 walked,
   7 stands, 2 diamonds), the sixth cut at its start by `free_head` (in-wall hurts from the probe's own re-laying of the site).
   Recommendation: no change now; if the walk goes red again, the probe's tick lines say where the stand beside the flow comes from.
4. **shoreDrowned13a** (not of the 14; run in F2 because the fall reflex's water steer is near its case): "shore attack 4" failed
   (alive, never out of the water: `flee_drowned`'s way out onto the bank cut, "it stood still with a drowned at hand"); 11 of its 12
   reps passed. None of old3's changes acts there (no `break_fall`, no group, no defend). The drowned's code is chk2's;
   recommendation: chk2 or the next suite run looks at it.
5. **meleeRule's closed corridor** passes now (alive in F1, F2, F3), but the probe's clean closed rep (b4) died in the one-wide slot
   with its north wall unplaced (a wither skeleton in that cell). Since those reps ran with natural spawning on, they may have had
   more than five; with it off it has not been seen. Recommendation: none now; if it goes red, a probe of the walls' north side.
6. `reflexes.ts` is everyone's file: old3 changed 5r's group cut, the tick's group read, the group flight's start (2.8, 2.9) and
   `start()` (2.10). Not chk3's blaze lines, not chk2's `jumpBlockOnWall`.
7. The probes stay in the worktree's `logs/` (not committed): `probe7z`, `probeWalls`, `probeMelee`, `probe11i`, `probe14g`,
   `probeLava7p`.

## The coordinator's review

The review merged main `006a6a7d` (chk3, old2, chk2 and old4) into the branch (`0d6800b6`). `reflexes.ts` conflicted in one place, the cut branches of a reaction under way.
- old3's 5r flight branch, with the crowd's cut carried, and chk3's guard giving way to the crowd's break-off now stand as two else-if branches, in that order.
- Neither branch changed.

- `npx tsc --noEmit` is clean.
- **Unit tests:** `crowdCut`, `groupWater`, `coverBack11i`, `useSlow`, `crowdFirst` and `fallBreak`, 34 of 34. The round's run of the whole suite has only the known reds (`managers.test.ts` ×2, `lavaHandover10z`, a timing red that passes alone).

### The code read
- **`fallBreak.ts` and `useSlow.ts`:** 11i's steer back into the water is read with the use set aside (`simulatedFree`). The use is let go when the steer is taken. Knob: `WATERBACK_OLD3`.
- **`crowdCut.ts`:** a crowd at hand carries its cut into the next tick, so the blows' knockback no longer scatters the read. Knobs: `next` and `wide`.
- **`groupWater.ts`:** the crowd's flight knows a way through the water. The reason gains ", the way out through the water", in 7d's words; this is the body's outcome text, not prompt text.
- **`reflexes.ts` `start()`:** `fleeQuietUntil` is set to 0. In the game the reflexes start once, so this only stops one test's quiet from carrying into the next.
- **The test changes:**
  - Each assert brought to a later rule cites that rule: 8v, nm1, 18k, 21b, 22e, 13u and 14u.
  - Each setup fix names its cause: the view under 12m, `/damage`'s knockback at a cliff, a player's 20 ticks in fire, the first arrival's waits, a test's quiet carried over, natural spawns on the site.
  - Natural spawning is set back after each file, in the pattern the other files use.

### Server test
The twelve files the round turned green, on test server 1 beside the six runs of z25: 96 tests, 82 pass, 14 skipped (arms not asked), 0 fail.

### Open points
All are taken with the round's recommendations, by the owner's standing word. Points 1 and 2 go back to the round at once as old3b, so that every test turns green:
- **Point 1, `bruteFlight14g`:** the plain flight's no-way-end walls are held past the 10 s limit, as the group flight's 90 s are, and no new flight starts from inside closed walls. This keeps the owner's brute rules (flee first, then the pillar).
- **Point 2, `flightHang9m`'s jam:** the reflexes' own waits for the hand get the reaction's abort signal.

Point 4 (`shoreDrowned13a` "attack 4") is watched in the next all-servers run.
