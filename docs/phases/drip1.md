# drip1: a pointed dripstone's boxes where the game has them; 7s's quiet rule for every zombie at hand

Round of 2026-12-16, on `main` at 9469f7fc (worktree `.worktrees/drip1`, branch `drip1`), while six paid whole runs of the
owner played on test servers 1, 2, 3, 5, 6 and 7: their traces were read, nothing of theirs was touched.

## 1. The case

- **pc2-04** (`z1-complete-minecraft`, 2026-12-16, vanilla perception, `runs/pc2-tobycm10/pc2-04/`): "slain by Zombie" at
  3729 s at (534, 6, 407), in full iron with a shield in the off hand, a stone sword, food 17 and 40 meals carried.
- **The owner's word** (2026-12-16, translated): also look at the movement at dripstone in general, when it stands on the
  floor; right next to dripstone the bot is stuck and cannot move, and spends a long time getting away, probably with a model
  call.

What was read: the trace (`run-01.jsonl`), the server's log, the world as the run left it, and the recording
(`run-01.replay/.../2026-12-16--<time>.mcpr`, one file, rec3), parsed with minecraft-protocol: the entities' moves and swings,
the damage events, the bot's health, and every position packet the server sent the bot. The recording's time is the trace's
less 0.3 s; times below are the recording's unless said, the death at 3731.6 s of it. The places were cut from the recording
with `replaySite.ts` (the world as the bot's client had it then).

## 2. Part 2 first: standing still beside a stalagmite (the owner's observation)

### 2.1 What the game has

Pointed dripstone is set off in its cell on x and z, at most 0.125 each way. Its collision and outline are its
thickness's box (tip_merge and tip 5 to 11 of 16 across, frustum 4 to 12, middle 3 to 13, base 2 to 14; the tips 11 high)
moved by its column's offset: from a hash of the column's x and z, each of x and z one of 16 steps from -0.25 to 0.25
(bamboo.ts `xzOffset`, 19f), clamped to 0.125. Half of all columns are at the bound on an axis.

minecraft-data gives each of the 20 states one box as it stands at (0, 0, 0), whose offset is -0.125 on both axes (its step
-0.25 clamped): every box's middle at 0.375, not 0.5 (checked for all 20 states). prismarine-block puts that box in every
cell, so the bot's physics, the plugin's previews and every ray had each stalagmite and stalactite 0.125 west and north of its
cell's middle, the server where its column puts it: up to 0.25 apart on each axis, as bamboo was before 19f.

The server puts back a move whose box meets a shape the old box did not meet,
with a position packet and nothing in its log (the log's "moved wrongly" is another check). The client takes the packet and
its velocity is zeroed. So a walk past a stalagmite on the side where the game's box reaches further than the data's is put
back every tick with the keys down, until the walk's no-progress cut (12 s) or the standstill watch (32 s).

### 2.2 pc2-04's recording

901 position packets in the whole run; 885 of them in three bursts, one a tick, each holding the bot in one place:

| recording s | packets | the program | where the server held the bot | the stalagmite beside | the game's box | the bot's box | the data's box |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2695.1 to 2706.9 | 201 | the model's `mc.goTo` (522, 78, 428): "no progress for 12 s at (524.3, 16.3, 435.1)" after 36.4 s | (524.292, 16.302, 435.117) | tip at (524, 16, 434) | z to 434.8125 | z from 434.817 | z to 434.5625 |
| 2786.6 to 2816.0 | 487 | `mc.exploreCave`: the standstill watch's cut after 32 s | (537.113, 13.000, 416.099) | tip at (536, 13, 416) | x to 536.8125 | x from 536.813 | x to 536.5625 |
| 3484.5 to 3496.1 | 197 | the model's `mc.mine` of iron ore (543, 8, 409): "no progress for 12 s at (544.3, 7, 404.6)" | (544.303, 7.000, 404.604) | base at (543, 7, 404) | x to 544.0 | x from 544.003 | x to 543.75 |

In each the bot's box ends 0.5 to 4.5 mm from the box this round computes for the game, and 0.25 past the data's: the client
walked on where it saw room, the server put it back. 52.8 s of the run in all; after the third the model mined the stalagmite
itself (12.6 s, a call of the model). The server's log has no "moved wrongly". The other 16 packets are single (knockback,
the fight's two at 3671.5 and 3683.6).

The other whole recordings on this machine (the owner's own archive of recordings, read only; `runs/` of the checkout has
pc2-04's alone, the other pc2 runs were still being played and rec3 packs a recording only when the bot leaves), scanned the
same way for bursts of 20 or more packets:

- **tobycm9-13** (2026-12-15): 1001 of its third piece's 1003 packets in two bursts at one place, (-787.896, 19, -508.886),
  3637 to 3666 s and 3669 to 3693 s of the run, beside a frustum at (-789, 19, -509) whose game box ends at x -788.200 and the
  data's at -788.375, the bot's box from -788.196. The first is the `mc.exploreCave` the standstill watch cut (32 s
  standing, the program at 60 s; "stuck: reach iron_ore at (-793, 25, -512): no progress for 12 s at (-787.9, 19,
  -508.9)"), the second the model's next program,
  `mc.collect('*iron_ore', 7)`, which ended at 3702.7 s "mined 3 of 7 ... (last problem: reach iron_ore at (-793, 25, -513): no
  progress for 12 s at (-787.9, 19, -508.9))": about 53 s and two programs, and the ore it walked for left. Its other pieces
  have one burst, in the Nether, with no dripstone within 1.5.
- **clara1-23** and **clara2-06**: one burst each (47 and 61 packets), both in the Nether, no dripstone within 1.5; not looked
  into (another cause; not this round's).

So every stand beside pointed dripstone in the four runs recorded (five stands in two runs, about 106 s) is this mismatch.

### 2.3 The change

`src/body/dripstone.ts` (new), as 19f's bamboo (`bamboo.ts` `installBambooShapes`): prismarine-world's `WorldSync.getBlock`
(the copy mineflayer loads: `bot.blockAt`, the physics, the plugin's previews and every ray) gives a pointed dripstone the
boxes of its column: minecraft-data's moved by 0.125 plus the column's offset (`dripShapes`, `dripOffset`: bamboo's
`xzOffset` clamped to `DRIP_MAX_OFFSET`). Installed once per process in `body.ts` beside the bamboo's. The knob
`dripstoneKnobs.shape` (`DRIP1=off`: the line). Nothing else of a stalagmite changes: nav.ts's never-stand rule (5s), the
bad floors, the hurt reads, the plugin's grid (pointed dripstone stays a solid cell to it: its `boundingBox` is "block").

## 3. Part 1: the death of pc2-04

### 3.1 The place

The bot fell 5.3 blocks at 3660.4 s (its `goTo` up, the `break_fall` into water) and came to rest in a pocket one cell wide at
(533, 6, 406), two high, on dripstone blocks: a stalagmite 2 high west (532, 6..7, 406), one 3 high east (534, 6..8, 406), two 3
high north (533, 6, 405) and (534, 6, 405), a dripstone block south (533, 6, 407) with air over it (a step up, the zombies'
way in). East of the east stalagmite a ledge, the top of a dripstone block at (535, 6, 406).

### 3.2 What happened (s before the death)

- **−70.75**: zombie #10578's blow as the bot fell past it, the shield down. From −65.4 to the death this zombie stood on the
  ledge at (535.17, 7.0, 406.46 to 406.82), 1.47 to 1.93 across from the bot and 1.0 up, and never swung again (one step to
  536.03 at −43.7, back at −42.7). Its reach (its box grown 0.83 sideways, a mob's reach in 1.21.11) ended at x
  534.04; the bot's box at 533.40 to 534.00.
- Zombies **#10651** and **#10686** came into the pocket: in the bot's cell or on the south block's edge, 0.5 to 0.8 off, a
  swing every 20 ticks (65 and 57 swings in the last 71 s).
- **The bot's blows**: 3 in the last 70 s: at −69.91 and −66.91 (on #10578, before it settled) and at −43.81 (one sweep that
  hit #10651 and #10686), in the moment #10578 stood at 536.03, 2.78 across.
- **The reactions** (trace): `defend` 3661.9 to 3667.2 ("out of reach after 2 hits"), `defend` 3667.2 to 3683.7 (no swing in
  16.5 s; "stopped: health 11/20"), then `fight_close` (16o's passage fight) five times for 14 s: "it still lives after 1
  hits", "after 0 hits" three times, the death in the fifth. No `held` record of xh2's look gate in them: the blow was never
  due.

### 3.3 The cause: the zombie kind's window (7s)

`fightMeleeWithShield` strikes a zombie only in its window (`shield.ts` `plainWindow`): every zombie within 4 must be more than
`PLAIN_REACH_ACROSS` (2) across, or 2 under the feet or 1.8 over them, or have swung less than 700 ms ago; else the shield stays
up and no blow is struck. The escape, `quiet > PLAIN_QUIET_MS` (3 s), reads the swings of the zombie fought alone. #10578 on the
ledge was within 2 across and 1 up and never swung: the window never opened while it stood there. The zombie fought swung
every second: its quiet never came. 7s's record says the rule: "One that has not swung for 3 s within its reach is struck
anyway"; the code kept it for the one fought only. So a zombie that cannot reach the bot and stands within 2 of it holds the
shield up for as long as it stands there, whatever the others do: a clear bug, the death's cause. The bot in full iron struck
one blow in its last 66 s while two zombies took it from 18.4 (65.5 s before the death) to 0.

### 3.4 Why the shield let blows through

123 zombie swings in the last 71 s; 22 of them took health: 16 with a damage event and a hurt animation (its yaw is the
blow's direction against the bot's facing), 6 with neither (−48.95, −46.95, −45.95, −44.95, −43.95, each at a swing of #10686
a second apart, and −24.00 at one of #10651).

- 12 from 92° to 172° off the facing (−66.95 to −39.95): beside or behind the bot, where the shield blocks nothing (the 90°
  rule, shield2). With two zombies on two sides in one cell, the facing turned to the one fought and the other struck from the
  side.
- 3 from the front (1.2°, 11.6° and 19.3° off, at −35.95, −12.01 and −0.01) and the drop at −24.00, each within 0.25 s of a
  `fight_close` slice's end and the next one's start (−36.18, −24.15, −12.11, −0.06): the shield going up again (its 5 ticks)
  at the hand-over, though gap1 kept it up. These are the last four blows, the death among them. Not looked into further
  (section 7).
- 1 in the fall (−70.75, #10578), the shield down.

While it was up toward the striker the shield held: #10651's six swings from −64.2 to −59.2 did nothing, and of some 70 swings
of the two in the last 36 s four came through. The food was 20 until 59 s before the death (the health rose 0.1 a half
second) and 17 from 54.9 s, which gives no regeneration (18 needed); no meal begins with a hostile in the sword's reach
(meal1, the owner's rule): from then on the bot could not heal.

Dripstone between the aim and the zombies: not for the two in the bot's cell. For #10578 on the ledge the east stalagmite stood
between (the first defend's held blow, "the look the server has (yaw 7.0, pitch 39.9), meets dripstone_block at (533, 6, 407)
first", is a look down past it); not the cause. The two position packets of the fight (−60.06, −48.06) are the bot pushed by a
blow into the game's box of a stalagmite beside it (part 2).

A way out: over the bot the cells (533, 7..8, 406) were air; the way south up the block held a zombie. 16o's `fight_close`
fights the zombie in the bot's own cell where it finds no flight, no climb and no walls (the owner's rule); with a blow struck
the fight is the way out, and that is what the window kept from it.

### 3.5 The change

`shield.ts`: `plainQuietKnobs.others` (`DRIP1=off`: the line). `fightMeleeWithShield` keeps, for each zombie at hand, since
when it has been within its reach by 7s's measure (`inPlainBand`: across 2 or less, its feet between 2 under the bot's and 1.8
over them; `plainAtHand` sets it as one comes into it and drops it as it leaves); `plainWindow` takes one that has stood there
`PLAIN_QUIET_MS` without a swing as out of its reach, as the one fought already is. It is in it again by its next swing. For
the one fought nothing changes: its own quiet counts from the fight's start or its swing, which is never later than its time
in reach.

## 4. Tests and measurements

### 4.1 Unit tests

`src/body/drip1.test.ts` (7 tests): minecraft-data's boxes are the ones at (0, 0, 0) for all 20 states, and stay so there; the
offsets clamp to 0.125, half of all at a bound; at the three places of 2.2 the box this gives ends within 0.013 of the bot's
held box and the data's 0.24 or more short of it; a pointed dripstone read from a world in memory carries its column's box
with the knob on and the data's off, the registry's own and other blocks untouched; the client's physics (prismarine-physics)
from pc2-04's stand at 3484 s walked west: the line's box goes to x 543.75 (0.25 into the game's box), the fix stops at 544.0;
`plainWindow` with the ledge zombie: the line never opens, the fix after 3 s in reach, not after 2.5 s, not after a swing 2 s
ago, as before with no time in reach given; 7s's cases unchanged with the knob on and off. `stuckFlee7s.test.ts`,
`bamboo19f.test.ts` and `shield.test.ts` pass as before (27 of 27).

### 4.2 Server tests

`src/body/drip1.itest.ts` on a test server of its own (`npm run test:file -- src/body/drip1.itest.ts`, `DRIP1_CASES`,
`DRIP1_ARMS`, `DRIP1_REPS`), vanilla perception, the arms alternating on the same server. The two places are fixtures read from
pc2-04's recording (`fixtures/sites/drip1-pc2-04-stall.json.gz` at 3483 s, `drip1-pc2-04-pocket.json.gz` at 3660 s), laid at
their own coordinates in the test world, so every stalagmite has the run's offset.

- **probe** (test server 4): 12 stalagmites 3 high on the sky arena's floor, the bot walked into each with the forward key for
  1.5 s from the east and from the south, across the middle of the game's box: 24 approaches a rep, 3 reps an arm.

  | arm | stopped at the game's box | put back by the server | position packets |
  | --- | --- | --- | --- |
  | line | 24, 24, 24 (within 0.02) | 18, 18, 18 | 312, 349, 351 |
  | fix | 24, 24, 24 (exactly) | 0, 0, 0 | 0, 0, 0 |

  The 6 of 24 the line had right are the approaches where the column's offset is -0.125 on that axis (the data's own).
- **site** (test server 4): pc2-04's stand of 3483 s, the iron armour, shield, stone sword and pickaxes, the program
  `mc.mine({ x: 543, y: 8, z: 409 })`, the standstill watch on, 3 reps an arm:

  | arm | outcome | s | position packets | end |
  | --- | --- | --- | --- | --- |
  | line | "reach iron_ore at (543, 8, 409): no progress for 12 s at (544.3, 7, 404.6)", 3 of 3 (the run's words) | 12.7, 12.7, 12.7 | 192, 197, 192 (the run: 197) | (544.31, 7, 404.62) |
  | fix | the ore mined, 3 of 3 | 11.8, 12.8, 11.7 | 0, 0, 0 | (543.5, 8, 409.5) |

  The stalagmite stays standing in both.
- **pocket** and **ledge**: pc2-04's pocket as the recording has it at 3660 s, the bot at its place of 66.3 s before the death
  (533.70, 6, 406.29) at health 18.4 and food 17 (16 in two reps; the run's from 54.9 s before the death, 20 before) in
  iron armour of the run's wear, the shield, a stone sword with 20 uses left, cooked beef; the three zombies summoned where the recording has them then (none in armour); the reflexes
  on, 60 s or until the zombies are dead. Arms `shape` (part 2's change on, the window's line) and `fix`, 4 reps each, on test
  server 4. In `pocket` all three zombies are free; in `ledge` the one on the ledge is held where it stood (NoAI: in the run it
  stood there from 65.4 s before the death to the death and never swung), the other two free.

  | case | arm | alive | the zombies dead (s) | strikes | lowest health |
  | --- | --- | --- | --- | --- | --- |
  | ledge | shape | 4 of 4 | none in 60 s, 4 of 4 | 0, 0, 0, 0 (the zombie in front 60 swings a rep on the shield) | 18.02, 18.4, 17.27, 17.27 |
  | ledge | fix | 4 of 4 | 6.2 and 14.6, 6.3 and 14.9, 6.9 and 15.3, 6.3 and 14.9 | 10, 10, 10, 10 | 18.02, 18.02, 18.02, 18.4 |
  | pocket | shape | 4 of 4 | 11.7 and 22.7; 32.5 and 38.1; 44.0 and 50.5; none in 60 s | 12, 12, 13, 5 | 15.02, 12.77, 15.77, 17.27 |
  | pocket | fix | 4 of 4 | 10.4 and 17.1; 11.8 and 16.2; 6.4 and 12.1; 6.2 and 15.4 | 10, 9, 15, 13 | 17.27, 17.27, 18.4, 16.15 |

  `ledge` is the run's dead lock: the line struck no blow in 60 s in 4 of 4 (the `defend` reactions ended "it still lives
  after 0 hits" every 20 s), the fix killed both free zombies by 15.3 s in 4 of 4, the held one left (out of its reach and the
  sword's). Free, the ledge's zombie did not stand quiet in its place as the run's did (it swung in 3 of the 4 line reps, 2, 2
  and 38 times), so `pocket` is the window as it comes: the line struck when the ledge's zombie happened to swing or step away,
  and needed 22.7 to 50.5 s for two zombies, none in 60 s in rep 4; the fix 12.1 to 17.1 s. No rep in either case died: the
  run's blows through the shield from the side, with two zombies on two sides of the bot, did not come about here. In every
  rep of both arms `free_head` began two to four times in the first 0.5 s and ended at once ("in-wall hurts with the head
  looking free, and no block round the eyes to dig"): the set-up's, not the round's.

### 4.3 The rest

- `npm run typecheck`: clean.
- `npm test` once, under the lock (`lockrun.ts 16 "npmtest drip1"`, `--test-concurrency=2`, beside the owner's six runs): 6174
  tests, 6164 pass, 5 skipped, 5 fail. Each failing file again alone: `lavaHandover10z.test.ts` 2 of 2, `vines19f5.test.ts` 10 of
  10 and `difficultyReview.test.ts` 4 of 4 pass (timing under the load); `src/brain/town/managers.test.ts` fails its two process
  tests alone too, with `DRIP1=off` as well (its started managers end by SIGINT on Windows where the test waits for another
  end; it imports nothing this round touches): not this round's.
- The touched topic's server tests on one test server (test server 4, the files one at a time, the knobs on):
  `stuckFlee7s.itest.ts` `shield` (7s's drill on open ground, 3 reps: one zombie 0 hits; two zombies 3 hits, 19 swings near, 16
  of them on the raised shield, 3.3 health lost, one zombie left alive after 25 s once; no death; 7s's own final figures 5 hits,
  24 swings, 5.5 lost, one left once); `zombieCrowd7z.itest.ts` `room`, `one`, `twoiron` (3 pass: the room's crowd fled at once
  as 7z has it, alive 3 of 3, nothing lost; one zombie fought, nothing lost; two in full iron fought, 1.1 lost in all, none fled);
  `hurtingBlock16n.itest.ts` `dripstone` (dropped onto upward tips: 16n's line stays on the tip 18.9 s, its fix steps off in 1.8
  and 1.9 s, as 16n); `caveTrap9q.itest.ts` `strip` (the bot on a dripstone ledge, the run's walk refused as before).
- No eval run and no series (section 6).

## 5. What else it touches

- The shape: every pointed dripstone the bot walks by, stands near, looks past or digs, stalagmites and stalactites, in
  every dimension (they grow in the overworld only). The client's box is where the server's is: walks no longer press into
  it on the side the data had too short, and pass up to 0.25 closer on the other side (the plugin's plan is the same; its grid
  takes the cell as solid). Rays (sight, reach, xh2's look gate, the crosshair) meet it where the game does: a blow past a
  stalagmite is held where the game's ray meets it and no longer held at a box that was not there. The sight of a stalagmite
  to dig it (`vanilla.ts blockSight`: points on its cell's faces, a ray to each) by reckoning: from above a full-height one is
  still seen (some points of its cell's top face lie on its box, which ones by its offset); from the side a tip, middle or
  frustum is seen neither before nor after (no box of theirs reaches a side face at any offset); a base by the side faces its
  offset reaches (the data's: always the west and north). Measured: the probe and the site.
- The window: every shield fight with the zombie kind (`defend`, 16o's `fight_close`, kinStand, stuckFight, 11p's rim fights,
  cell1's own-cell fight, 8f's cornered drowned): a zombie within 2 across that has not swung for 3 s in its reach no longer
  keeps the shield up. One that then swings in the moment the shield is down for a blow lands it (the risk 7s took for the
  one fought); from that swing on it holds the window again. Nothing changes while every zombie at hand swings or is out of
  reach. Measured: `pocket` and `ledge`, and 7s's and 7z's drills (4.3).

## 6. Not done

No eval run and no series with a model (the owner's word for either). The model-facing text is unchanged: no prompt, tool or
error line changed (a `mc.mine` that reaches its block says what it said before).

## 7. Open points

- The last four blows came from the front within 0.25 s of `fight_close`'s slice boundaries (3.4), where gap1 keeps the
  shield up between the slices: whether it went down there, and why, was not read. Not looked into in this round.
- `free_head` at the start of every pocket rep (4.2): in-wall hurts read at the set-up; not looked into.
- The exploreCave stall (2786 s) and the goTo stall (2695 s) were not laid as server tests; the probe has their kind (tips and
  bases at both bounds).
- The dig sight of a stalagmite from the side (its cell's faces, which most of its boxes do not reach) is as before: a lone tip
  in the way is "no face of it can be seen" from the side and from above, line and fix.
