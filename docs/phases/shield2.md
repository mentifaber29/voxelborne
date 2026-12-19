# Round shield2: does the raised shield block a skeleton's arrows at all

Branch `rework/phase-shield2` from main `01b60278` (every round up to 8v4 merged). Worktree `.worktrees/shield2` (`.env` copied,
`node_modules` a junction). Pool servers 7 and 8, every server job under `tools/coordinator/lockrun.ts 7|8 "shield2 ..."`, at
most two at a time. No eval run, no model call, no world read: the z20 traces only (snap-58b554ce) and the rules of the
1.21.11 game. Scratch, not committed: the session's scratchpad `shield2/`
(`upctx.py` and `dmg.py` the traces' arrow hits, `around.py` a trace's records about a moment, `sum.py` the tables, `chain.sh`
the neighbours' jobs, every job's `.log` and `.out`).

Files: `src/body/shield.ts` (`shieldHoldKnobs`, `guardAtReaction`, `takeGuardShield`, the header of what the game needs),
`src/body/reflexes.ts` (`shieldBeside` asks `guardAtReaction`), `src/body/shooterFight.ts` (`fightShooters` takes the guard's
shield as it begins), `src/body/guardHandOverShield2.test.ts` (new, unit), `src/body/arrowShield2.itest.ts`
(new, the drill), `src/body/besideBlaze8v4.itest.ts` (the arms `line2` and `fix2`, the blocks counted from the packet, the
server's use at each hit), this record.

**In short.**
- **Yes, it blocks.** Held up and facing the skeleton, the bot's raised shield blocks its arrows: on level ground 8 off every
  arrow that came at the bot was blocked (the shield's block sound at the bot, its wear, no hurt), whether the shield was held up
  by hand or raised by the body's guard (section 3).
- **8v6's "no block in 79 reps" was its counter**, not the shield: it listened to mineflayer's `soundEffectHeard`, which names
  the 1.21.11 registry's sounds one off, so "item.shield.block" never came. bows3 counted the packet with `hearing.ts`
  `soundName` and saw its blocks (section 4).
- **What gets through a raised shield** (sections 3 and 5), in the drills and in the z20 traces (30 of 172 skeleton arrow hits
  with the shield "up"):
  - arrows steep from a ledge right above: the game reads where the arrow is as it strikes, across only, from the feet; an arrow
    that enters the top of the body's box reads as from behind about half the time (8v4's ledge, 5 up and 5.8 across: 4 of 20
    arrows through a shield held up facing it); 8 of the 30;
  - a raise too late: the arrow seen less than 5 ticks before it strikes (the bow's draw not seen: the bot walking with the
    skeleton out of its view, vanilla perception), or a reaction that raises it as the arrow is in flight;
  - a hand-over that lowers the shield and raises it again in the same moment (a fresh use, its 5 ticks again, the server's
    flags never down): the guard's shield as fight_shooters begins (this round's fix);
  - the melee defend facing the zombie or spider it fights while a skeleton shoots from the side (3 of the 30).
- **Most of the skeletons' harm comes with the shield down**: 92 of the 172 arrow hits and 135 of 253 health in fight_shooters
  alone, its kill phase (the owner's "then the fight"); a question for the owner (section 12).
- **The fix** (`shield.ts` `shieldHoldKnobs.on`): a shield the guard holds up as fight_shooters is chosen stays up, and the
  fight takes it as its own as it begins, not lowered for the fight to raise it again 20 ms later. In the drill's walk across
  the skeleton's line (12 reps a case an arm, servers 7 and 8): the line's 37 such churns and their 2 hits gone (0 and 0); the hits
  otherwise within the noise (ledge 19 against 19, level 36 against 40), fights as long; 8v4's `wait` within the noise; no death;
  every neighbour passed (section 9).

## 1. The case

- **8v6** (branch `rework/phase-8v6`, `docs/phases/8v6.md`, open point 2): in 79 reps of 8v4's drill (`besideBlaze8v4.itest.ts`,
  a skeleton on a ledge, a blaze, the bot in full iron with a shield in the off hand) no shield block sound reached the bot; in a
  probe 7 of the skeleton's hits came with the shield up and the bot facing it, 1.4 each.
- **9z's open point** ("Arrows through the raised shield"): in bridge1 the first arrow hurt in the block phase with the shield up.
- **Against that**, bows3's drill counted blocked crossbow bolts (7 in `mix`, 1 in the walk).
- **The owner's word (2026-12-05):** find out whether the raised shield blocks a skeleton's arrows at all, and fix
  it if it does not. His rules rest on it: "the shield up until the arrow strikes, then the fight", "the shield toward the
  shooter", three shields in the Nether; skeletons, pillagers, crossbow piglins, blazes.

## 2. What a 1.21.11 server needs for a block

The game's rules (as the 1.21.11 game behaves) for a living entity's block, the shield's `blocks_attacks` component and an
arrow's hit:

1. **The use**: the entity uses the item (its living flags, entity data 8: bit 1 using, bit 2 the off hand), and the use has run
   at least the item's block delay: the shield's `block_delay_seconds` 0.25, 5 ticks.
2. **One use**: a `use_item` sent again while the use runs changes nothing (a use under way is not begun again); a release
   and a new use start the 5 ticks again. Both in one tick, the server's flags never show the shield down.
3. **The angle**: the hit's source position within 90 degrees of the head's yaw (`horizontal_blocking_angle`), read across only:
   the view vector of pitch 0 and the head's yaw against the way from the entity's feet to the source, its height dropped. For an
   arrow the source is the arrow itself where it strikes: the arrow is set to the hit's point before it hurts.
   An arrow steep from above that enters the top of the box strikes 0 to 0.3 from the middle across, toward the shooter or past
   the middle: about half of those read as from behind.
4. **Never blocked**: an arrow with piercing; a damage type in the component's `bypassed_by`.
5. **The look the server has**: the movement packets' yaw (mineflayer steps it toward `bot.entity.yaw` at 3 rad/s unless the
   look is forced; every look of the shield's code is forced) and the `use_item` packet's own rotation (mineflayer sends
   `bot.entity.yaw`). `cosmetics.ts` keeps the exact look while an item is used, so nothing is smoothed with the shield up; it is
   off in the server tests.

The skeleton on easy: it draws 20 ticks, shoots, waits 40: an arrow every 3 s, 1.6 blocks a tick (8 off: 5 ticks in the air).

## 3. The mechanism on the server (`arrowShield2.itest.ts`, the line)

The field: stone in the sky by day, barriers round it, lit, spawning off, difficulty easy, the vanilla profile; the bot in full
iron, a shield in the off hand, an iron sword; a skeleton through `summonArmed` (fire-resistant, held at its place by Slowness
and a tp back), set on the bot. Counted each rep: the arrows shot, the hits, the server's use at each hit (the bot's own living
flags as the server sent them) and how long it had been up, the blocks (the block sound at the bot, from the packet), the shield's
wear, the yaw sent to the server, a spectator's view of the bot's head (`SHIELD2_WATCH=on`).

| Place | Mode | Reps | Arrows | Hits | Hits with the use up 300 ms or more | Blocks |
| --- | --- | --- | --- | --- | --- | --- |
| level, 8 off | open (never raised, facing it) | 1 | 10 | 7 | - | - |
| level | hold (raised once, held, facing it) | 3 | 26 | 0 | 0 | 11 |
| level | guard (`guardWithShield` at a shot coming) | 2 | 15 | 0 | 0 | 3 |
| level | step (`guardStep`, as beside a program) | 1 | 10 | 0 | 0 | 5 |
| ledge, 4 up, 8 across | open | 1 | 10 | 5 | - | - |
| ledge | hold | 2 | 20 | 1 | 1 | 3 |
| ledge | guard | 1 | 10 | 1 | 0 | 3 |
| ledge | step | 1 | 11 | 0 | 0 | 3 |
| ledge5, 5 up, 5.8 across (8v4's) | open | 2 | 20 | 15 | - | - |
| ledge5 | hold | 2 | 20 | 4 | 4 | 3 |
| ledge5 | guard | 2 | 20 | 6 | 5 | 6 |

(The first probe counted no block at all: it counted 8v6's way. The arrows neither hitting nor blocked missed: with every sound
logged, `SHIELD2_SOUNDS=on`, each arrow that came at the bot gave the block sound and then the arrow's hit beside the bot; the
others struck the floor elsewhere.)

- On level ground and from a ledge 4 up, the shield held up blocks; the guard's raise at the draw seen (a second before the shot)
  is in time. The spectator saw the bot's head 0 to 1 degrees off the skeleton; the server's flags were 3 (using, the off hand).
- From 8v4's ledge the hits through the raised shield came with the use up 0.3 to 4 s and the bot facing the skeleton (0 degrees,
  the spectator's 1): the steep arrows of section 2, point 3. Nothing a player does with the shield changes that; stepping back
  out from under the ledge does.
- 8v4's drill on the line (`besideBlaze8v4`, the arm `line2`, 2 reps a case): `wait` 3 skeleton hits, all with the use up 300 ms
  or more, 7 blocked; `cover` 8 hits, 4 of them up 300 ms or more, 10 blocked.

## 4. Why 8v6 counted no block, and bows3 did

8v6's drill listened to `bot.on("soundEffectHeard")`: mineflayer names a sound given by id with `registry.sounds[id]`, and
minecraft-data 1.21.11 numbers that registry from 1 where the protocol does from 0, so every name is its neighbour's
(`hearing.ts` `soundName`, 12f's finding, reads `sounds[id + 1]`). "item.shield.block" never came, whatever blocked. bows3's drill
(`crossbowPiglinBows3.itest.ts`) reads the packet with `soundName`: its blocks are real. This round's drill and 8v4's drill now count
the same way (`besideBlaze8v4.itest.ts`, and the arms of section 8).

## 5. The z20 traces: the skeletons' arrows by the shield and the reaction

All six z20 runs (snap-58b554ce), the hurt records of an arrow from a skeleton, stray, parched or bogged (`hurt.shield` is the
client's flag at the damage event, the server's use since 15l's `useSlow.ts`):

| Shield | Reaction | Hits | Health |
| --- | --- | --- | --- |
| down | fight_shooters | 92 | 134.7 |
| down | none (a program, or between) | 13 | 19.3 |
| up | fight_shooters | 11 | 14.8 |
| up | none | 11 | 16.6 |
| down | flee_group, flee | 17 | 25.6 |
| up | defend | 6 | 8.2 |
| no shield | defend and others | 9 | 12.8 |
| down | defend, others | 11 | 18.2 |
| up | creeper_blast, break_spawner | 2 | 2.8 |
| all | | 172 | 253.0 |

The 30 "up" hits, by what the trace shows round each (the trace keeps no raise and no look):
- 8 steep or close: the skeleton within 1 across, or 30 degrees or more above or below (z20a 333.2, z20c 116.9 and 117.3 from
  3 below, z20d 267.1, 405.3, 503.8, z20g 57.3, 92.8);
- 11 at a hand-over: within 0.3 s of a reaction's start or 0.7 s of its end (z20c 357.8, 373.2, 428.2, 428.3, 445.8; z20d 33.8,
  61.8, 485.6; z20e 45.7, 46.3; z20g 55.4): a raise as the arrow flies, or a lowering and a raise again;
- 3 in a melee defend (a spider, two zombies) with a skeleton shooting from elsewhere (z20a 242.6, 303.5, 341.0): the shield
  faces the mob fought (`fightMeleeWithShield`);
- 4 in fight_shooters 0.8 to 1.5 s after its start, the skeleton level or 18 degrees up (z20a 39.0, 80.0; z20c 220.3 among three,
  331.3), each start cutting `mc.gatherFood`: not explained from the trace (no raise or look kept), not seen in the drills;
- 4 others: z20e 102.4 (fight_shooters 7.3 s in, 2.1 across), z20e 103.4 (beside a walk 3.2 s after a creeper's blast), z20c
  428.2 (a defend at a skeleton 2.5 off among three), z20f 32.5 (a defend at a skeleton 12.6 off, 11.9 s in).

## 6. The code: how the shield is raised, held, lowered and faced

- `guardStep` (beside a program: `reflexes.ts` `shieldBeside` every tick and at each projectile's move; the fights' own guard
  steps): up while a shot comes (`shotComing`: an arrow perceived in flight on a course within 1.5 of the body, a bow drawn seen,
  a blaze's burst due), faced to it (`faceShot`, a forced look), raised only where the hand is not up already (one use held across
  ticks), down after its quiet time (0.5 s, 1.5 s among two shooters or more).
- `guardWithShield` (the guard reaction between programs): the same, lowered at its end.
- `fightShooters` (fight_shooters): up at each round's start toward the nearest skeleton, held through the block phase (an arrow
  struck, or 0.7 s with nothing drawn and nothing in the air, or 4 s), faced to the arrow, the bow drawn or the nearest; down
  for the kill phase until it is dead (8v); down at its end.
- `fightWithShield` (the defend at a shooter in reach): up while a shot comes, faced to the shot (5x); down to strike.
- `fightMeleeWithShield` (the defend at a melee mob): up between its strikes, faced to the mob fought.
- `letGo.ts` (13p): up in the wait for the program to let go, toward the mob; down at the wait's end.

What the drill's walk mode (the reflexes on, a program walking across the skeleton's line) showed on the line, with every raise
and lowering logged with its caller:
- **The hand-over churn.** The guard raised the shield beside the walk for the skeleton's draw; fight_shooters began (the program
  cut); at the next tick `shieldBeside` lowered the guard's shield (`endGuard`, the reaction is one that keeps no guard beside it)
  and the fight's block phase raised it again 20 ms later: a fresh use, its 5 ticks again, with the server's flags up all along.
  Once or twice in every two reps (section 8: 37 in the line's 24 walk reps, none in the fix's).
- **The raise too late beside a walk.** Walking with the skeleton 100 degrees or more off the look, the draw is not seen (the
  vanilla profile's view); the guard raises at the arrow seen, 50 to 250 ms before it strikes: hit with the use up 200 ms. A
  player facing away does not see the draw either.
- **The facing beside a walk.** The pathfinder's look (unforced, 3 rad/s toward the way) and the guard's forced turn to the shot
  each tick: the yaw sent was 17 to 38 degrees off the skeleton at the blocks seen; within the 90 degrees.
- **The kill phase.** Each round's block phase ends once an arrow has struck or after 0.7 s with nothing drawn and nothing in
  the air; the kill phase runs with the shield down, and the skeleton's next arrow (3 s after its last) hits there unless it is
  dead by then.

## 7. The change

`shield.ts` `shieldHoldKnobs = { on: true }` (off: the line 01b60278), with two pieces:
- `guardAtReaction(reaction, on)` (pure): for fight_shooters "keep", for every other reaction that keeps no guard beside it "end".
  `reflexes.ts` `shieldBeside` lowers the guard's shield for such a reaction only on "end". Kept, the shield is still the guard's
  while the fight waits for the program to let go (13p's wait): should the fight not begin (another reaction first), whatever
  ends the guard lowers it as before.
- `takeGuardShield(bot, on)`: `fightShooters` takes the guard's shield as it begins (`forgetGuard`, before its first raise). Its
  block phase finds the shield up and raises nothing; its kill phase and its end lower it as before.

The first version (the first series of section 8) forgot the guard's shield in `shieldBeside` as fight_shooters was chosen; it
left the shield up by nobody should the fight not begin, hence the second. No other path changed; no model-facing text changed.

## 8. Line against fix

Every series on servers 7 and 8 at once, the arms' order turned between them (`SHIELD2_ARMS=line,fix` on one, `fix,line` on
the other), 6 reps a case an arm all told; no rep failed, no death. Counted per rep (the drill's `SHIELD2 rep` line): the arrows
shot, the hits, the hits with the server's use up and up 300 ms or more, the blocks (the block sound at the bot), the churns (a
raise within 150 ms of a lowering, the drill's wrap of `activateItem`/`deactivateItem`), the lowest health.

**Series 1, the first version of the fix** (`arrowShield2.itest.ts`, `SHIELD2=level,ledge SHIELD2_MODES=reflexes,walk`, 3 reps a
case an arm on each server):

| Case | Mode | Arm | Reps | Arrows | Hits | Up | Up 300 ms+ | Blocks | Churns | Lowest |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ledge | reflexes | line | 6 | 4 | 1 | 1 | 1 | 1 | 0 | 18.6 |
| ledge | reflexes | fix | 6 | 4 | 0 | 0 | 0 | 1 | 0 | 20 |
| level | reflexes | line | 6 | 38 | 9 | 0 | 0 | 23 | 0 | 18.6 |
| level | reflexes | fix | 6 | 42 | 13 | 0 | 0 | 22 | 0 | 18.6 |
| ledge | walk | line | 6 | 65 | 7 | 6 | 2 | 16 | 15 | 18.4 |
| ledge | walk | fix | 6 | 64 | 13 | 13 | 5 | 19 | 0 | 18.4 |
| level | walk | line | 6 | 46 | 18 | 3 | 1 | 5 | 3 | 18.4 |
| level | walk | fix | 6 | 56 | 24 | 5 | 0 | 6 | 0 | 18.4 |

(`reflexes`: the bot standing between programs, the reflexes on; on the ledge the skeleton is mostly killed in the first fight.
Every level `reflexes` hit came with the shield down: the kill phase, or between fights.)

**Series 2, the fix as committed** (`SHIELD2=level,ledge SHIELD2_MODES=walk`, 3 reps a case an arm on each server):

| Case | Mode | Arm | Reps | Arrows | Hits | Up | Up 300 ms+ | Blocks | Churns | Lowest |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ledge | walk | line | 6 | 65 | 12 | 9 | 3 | 13 | 15 | 18.4 |
| ledge | walk | fix | 6 | 62 | 6 | 6 | 3 | 23 | 0 | 18.6 |
| level | walk | line | 6 | 58 | 18 | 3 | 0 | 12 | 4 | 18.4 |
| level | walk | fix | 6 | 51 | 16 | 2 | 0 | 6 | 0 | 18.4 |

**The walk, both series together** (12 reps a case an arm):

| Case | Arm | Arrows | Hits | Up | Up 300 ms+ | Blocks | Churns | Hand-over lowerings | Hits within 0.4 s after one | fight_shooters starts, seconds |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ledge | line | 130 | 19 | 15 | 5 | 29 | 30 | 42 | 2 | 79, 129 |
| ledge | fix | 126 | 19 | 19 | 8 | 42 | 0 | 0 | 0 | 80, 133 |
| level | line | 104 | 36 | 6 | 1 | 17 | 7 | 16 | 0 | 42, 166 |
| level | fix | 107 | 40 | 7 | 0 | 12 | 0 | 0 | 0 | 43, 166 |

(A hand-over lowering: `endGuard` from `shieldBeside` within 1 s of fight_shooters' start. The line's two hits after one, both in
series 2 on the ledge: the arrow 30 ms after the fight's raise again, the use 27 ms old; and one 10 ms after the lowering, before
the raise again.)

The hits by what held the bot and who raised the shield last (the drill's log, both series):

| Case | Arm | fight_shooters, down | fight_shooters, up, by the fight | fight_shooters, up, by the guard | program, down | program, up, by the guard |
| --- | --- | --- | --- | --- | --- | --- |
| ledge | line | 1 | 4 | 2 | 3 | 9 |
| ledge | fix | 0 | 4 | 2 | 0 | 13 |
| level | line | 27 | 1 | 3 | 3 | 2 |
| level | fix | 29 | 0 | 5 | 4 | 2 |

- **The churn is gone**: 37 in the line's 24 walk reps, none in the fix's; with it the line's hits at the hand-over (2).
- **Hits through the raised shield otherwise unchanged within the noise.** The fix's extra "up" hits on the ledge are the guard's
  raise beside the walk (a program running, the guard's `guardStep`: 13 against 9), the raise too late of section 6 (the draw not
  seen with the skeleton off the look), where the walk happened to be when the skeleton drew; the fix does not touch that path.
- **The kill phase**: on level ground 27 and 29 of the 36 and 40 hits came in fight_shooters with the shield down (question 1).
- **Fights not longer**: fight_shooters' starts and seconds the same in both arms (above; `reflexes` mode: ledge 6 and 13 s in
  both, level 34 and 112 s line, 35 and 108 s fix).
- No death; the lowest health 18.4 in both arms.

**8v4's `wait`** (`besideBlaze8v4.itest.ts`, `BESIDE8V4=wait`, the arms `line2` and `fix2`, 3 reps an arm on each server, server 7
`line2,fix2`, server 8 `fix2,line2`; all pass, no death):

| Arm | Reps | Hits | By the skeleton | Up | Up 300 ms+ | Blocked | Lowest | Programs cut |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| line2 | 6 | 37 | 17 | 17 | 17 | 23 | 18.2 | 18 |
| fix2 | 6 | 37 | 20 | 18 | 13 | 29 | 13.2 | 24 |

- The skeleton's hits here are the steep arrows of 8v4's ledge (5 up, 5.8 across; section 3): up 300 ms or more, the bot facing
  it or the blaze. The fix changes nothing there, as the drill shows within the noise.
- **The fix2 low of 13.2** (server 7, rep 3): the guard's shield faced the blaze beside a program when the skeleton's arrow came
  from behind (160 degrees off); fight_shooters began and ended at once ("the other rules now", the blaze 6 off), lowering the
  shield, and the blaze's next fireball hit with the shield down and set the bot on fire (about 5 health in all). The same path in both arms (the fight's end
  lowers the shield in the line too); in the line's rep 3 no skeleton arrow came at that moment. Not the fix.
- 8v4's drill on the line before the fix (`b1`, 2 reps a case): `wait` 3 skeleton hits, all up 300 ms or more, 7 blocked;
  `cover` 8 skeleton hits, 4 up 300 ms or more, 10 blocked, lowest 15.4.

## 9. Neighbours on the fix

On the fix, under the lock, servers 7 and 8 (one chain each; logs `n7-*.out`, `n8-*.out`). Every job passed; no death
except one in blazeRest18j, whose bot carries no shield (below). The fight lengths against the rounds' own records (one rep a case
there and here, the game's dice):

| Job | Result | Fights |
| --- | --- | --- |
| `skeletons8v.itest.ts`, its 15 defaults, `SKEL8V_EXPECT=after` | 15 of 15 passed, all alive; wallscannot too (failed on rep 1 in 8v3's and 8v4's checks): walled in, both killed by 65.8 s, alive at 1.5 | all dead by: night1 8.2 s (8v: 5.7), night2 12.6 (11.9), night3 21.2 (19.6), night5 27.2 (30.7), day2 14.4 (10.4), cave3 17.9 (18.9), up1x2 11.7 (10.3), up2wallx2 20.5 (10.4), up2stepx2 14.8; the lowest 18.2 to 18.6 |
| `crossbowPiglinBows3.itest.ts`, `BOWS3=x2,mix,walk BOWS3_ARMS=fix`, 2 reps | 6 of 6 passed, all alive; x2 lowest 14.5, 18.6 (5 bolt hits, 1 with the shield up), mix 16.4, 17.5 (1 hit, 10 blocked), walk 20, 20 | every piglin killed: x2 by 15.9 and 10.3 s (bows3's fix: 10.1 to 18.1), mix by 8.1 and 14.9 s (7.2 to 15.2); walk: one killed at 22.6 s, the other rep shot nothing |
| `shieldMixed18j.itest.ts`, 1 rep | 2 of 2 passed: the shield of mixed planks made in 1.2 and 4.4 s | - |
| `cycleStart8v3.itest.ts`, `CYCLE8V3_ARMS=fix`, 1 rep (walk) | passed; alive, lowest 18.4 | the goal at 5.8 s, no cycle start, 1 held, no cut (8v3's fix: 6.9 to 27.7 s) |
| `outpost17a.itest.ts`, 1 rep (single) | passed; alive at 14 from 17 (no shield in the case) | the pillager killed at 3.5 s (17a's fix: 3.8 to 4.8 s) |
| `pillagerDune13w.itest.ts`, 2 reps | 2 of 2 passed, alive, lowest 17, 4 hurts each (a bare bot: the flight) | - |
| `blazeRest18j.itest.ts`, 2 reps, then 4 more | 6 of 6 passed the test's check; rep 1 of the first two died (fireballed at health 3 after three flights, 12.6 s), the others alive, the lowest 4.9, 8.8, 2.1, 8.8, 8.8 | - |

- **Fights**: no longer and no shorter than the rounds' own records beyond their spread; most skeleton cases start their fight at
  the first tick, before any guard raised the shield, so the fix acts in few of them.
- **blazeRest18j**: its kit is z18b-s2's at the death, full iron and no shield; the reactions were flee and take_cover only (no
  guard, no fight_shooters), so neither piece of the fix is reached. 18j's record had the fix 10 of 10 alive with no fireball;
  here 5 of 6 alive, fireballs in 4 of 6 (the flight's "no rest in their fire" and take_cover's way out of sight). Not this round's;
  an open point (section 11).

## 10. Checks

- `npx tsc --noEmit -p .`: clean (on the round's code as committed).
- The unit suite (`npx tsx --test --test-concurrency=1 "src/**/*.test.ts"`, once, on the round's code, 44.7 min beside the
  neighbours' jobs): 4,327 of 4,329 passed, 2 skipped, none failed; among them the new `guardHandOverShield2.test.ts`, 3 of 3.
- The server tests: the drill `arrowShield2.itest.ts` (sections 3 and 8: every rep passed, no death) and 8v4's drill with its
  new arms (section 8: 12 reps, all passed); the neighbours of section 9, all passed.
- No eval run, no model call; no model-facing text changed.
- **The merge of main `43ad260b`** (8v6, 19d8, 19d9; the coordinator's word; merge commit `60959897`), resolved as section 11
  says: `reflexes.ts` main's import lines plus `guardAtReaction`; `besideBlaze8v4.itest.ts` both sets of arms (`held` and `fix6`
  with `heldCoverKnobs`, `line2` and `fix2` with `shieldHoldKnobs`), both knob saves and restores, both sets of outcome fields and
  log parts, the blocks of every arm counted from the packet (8v6's `soundEffectHeard` listener removed). `shieldHoldKnobs` off in
  `held` and `fix6` (as 8v6 measured them), `heldCoverKnobs` both off in `line2` and `fix2` (as this round measured them); each
  rep's `====` line names all three. On the merged tree: tsc clean; the unit tests of the 89 files that import `shooterFight`,
  `shield` or `reflexes` (`guardHandOverShield2`, `heldCover8v6`, `shooterFight`, `shield` among them) 551 of 551.
- **The smoke on the merged tree** (`BESIDE8V4=wait`, 1 rep an arm, not a measurement; server 7 `held,fix6`, server 8
  `line2,fix2`; logs `smoke-7.log`, `smoke-8b.log`): every arm ran and counted, no death.

  | Arm | Hits (skeleton) | Skeleton's with the use up 300 ms+ | Blocked | Facing away (8v6) | Lowest |
  | --- | --- | --- | --- | --- | --- |
  | held | 10 (0) | 0 | 0 | 0 | 18.4 |
  | fix6 | 1 (1) | 0 | 4 | 0 | 18.6 |
  | line2 | 9 (4) | 4 | 6 | 4 | 17.5 |
  | fix2 | 6 (1) | 0 | 0 | 1 | 18 |

  In `line2` the guard held the shield up 30 s facing the blaze, the skeleton on its ledge about 145 degrees behind: of its
  arrows 4 were blocked and 4 hit, alternately, 3 s apart. The steep arrows of section 2, point 3, the other way round: an arrow
  that enters the top of the box past the middle reads as from the side the bot faces.

## 11. Open points

- **The four fight_shooters hits up 0.8 to 1.5 s into the fight** (section 5), each cutting `mc.gatherFood`: not explained (the
  trace keeps no raise and no look; the drills never showed it). A trace line at each raise and lowering of the shield (its caller
  and the yaw sent), as the drill logs them, would tell the next time.
- **The hand-over at a shield phase's end** (fight_shooters, the defend, the guard reaction, 13p's wait): each lowers the shield at
  its end, and the guard beside the next program raises it again if a shot still comes (z20d 33.8: the defend ended "out of
  reach", the arrow 0.4 s later through the raised shield). Left up for the guard instead, it would block; but between programs
  nothing would lower it if no shot came, and with the shield up a meal cannot start (the server's one use at a time). Not
  changed: a question (section 12).
- **A fight that begins with the guard's shield up** (`fightWithShield`, `fightMeleeWithShield`: their own `raised` false) may strike
  with it still up until the guard's quiet time lowers it (the guard runs beside the defend, which keeps no `activity.fighting`).
  A player's client drops an attack while an item is in use; the server takes it. Not measured, not changed.
- **9z's bridge1 arrow** not taken up again (9z's drill not run): its first arrow in the block phase fits the raise too late of
  section 6, not checked.
- **8v6's drill edits** and this round's both change `besideBlaze8v4.itest.ts` (its sound counting): a conflict at the merge;
  keep this round's `soundName` count. 10h2 (merged since) and 8v6 also touch `reflexes.ts` and `shooterFight.ts`; this round's
  lines there are one condition in `shieldBeside` and one call at `fightShooters`' start.
- **The merge with main `43ad260b`** (8v6, 19d8, 19d9 merged since this round's base; `git merge-tree`, nothing touched): two
  conflicts, `shooterFight.ts` merges clean.
  - `reflexes.ts`: the imports only (8v6 added `COVER_STOOD_MS` to the `./farBlaze` line): take main's two lines and add
    `guardAtReaction` to the `./shield` import.
  - `besideBlaze8v4.itest.ts`: 8v6's arms `held` and `fix6` (`heldCoverKnobs`) and this round's `line2` and `fix2`
    (`shieldHoldKnobs`) side by side in the same places: keep both sets of arms, both knob saves and restores, both sets of
    outcome fields and both helpers (`offLook`, `offYaw`); for the blocks keep this round's count (the `sound_effect` packet by
    `soundName`, the `entity_metadata` listener for the server's use), not 8v6's `soundEffectHeard` (section 4). This round's
    measurements ran on its base `01b60278`, without 8v6's `heldCoverKnobs.answerHit` on. Resolved so in the merge commit
  `60959897` (section 10).
- **blazeRest18j on this line** (section 9): 5 of 6 alive with fireballs in 4, against 18j's 10 of 10 with none. Its bot has no
  shield, so this round's code is not reached; something between 18j and 01b60278 (or the game's dice) changed the rest after the
  flight. Not looked into here.
- **8v4's `cover` case** was run on the line only (section 3); the fix's arms ran `wait` as the brief asked.

## 12. Questions for the owner

1. **The kill phase**: 92 of the 172 skeleton arrow hits in z20 (135 health) came in fight_shooters with the shield down, the kill
   phase's chase and blows. The rule of 2026-11-17 for blazes and skeletons reads: the shield up as long as a projectile flies at
   the bot, the attack when nothing is fired at it; an arrow seen in flight from 8 off is too late for the shield's 5 ticks, so in
   time means at the draw (a second, in view while chasing). Should the kill phase raise the shield at a draw seen and strike after
   the arrow (as `fightWithShield` does in reach), or stay "then the fight" until it is dead (8v)?
2. **The block phase's quiet end**: it ends 0.7 s after nothing drawn and nothing in the air (8v), often just before the next draw,
   so the kill begins with 2.3 s to the next arrow; waiting until an arrow has struck (the rule's words) gives the kill 3 s. Keep 8v's
   quiet end?
3. **A shield phase's end with a shot coming** (section 11): leave the shield up for the guard where a program follows?
4. **The melee defend with a skeleton about**: the shield faces the zombie or spider fought, the skeleton's arrow from the side
   comes through (3 of z20's 30 "up" hits). Face the shot while one is in the air (and the melee mob's blow unblocked then), or
   keep the shield on the melee mob?
5. **Beside a walk, a skeleton out of the view**: its draw is not seen, and an arrow seen in flight from 8 off is 5 ticks or
   less from the bot: the guard's raise is never in time (section 8's walk mode: the hits there). Keep the shield up beside a walk
   while a skeleton known to shoot at the bot is about (a shot every 3 s; the walk at a fifth of its pace), or as now?
6. **Steep arrows from a ledge right above** are not blocked half the time whatever the bot does with the shield (the game's rule).
   Step back from under a skeleton on a ledge (more across, a flatter arrow) before the block phase?

## Handoff (2026-12-05)

Written before a pause; the WIP commit `993b147c` holds the code, the tests and this record as they
stood. **Since done**: the unit suite ended (section 10), the checks are filled in and committed; the round is finished
and reported; nothing runs. Scratch: the session's scratchpad `shield2/` (`<scratchpad>\shield2`).

**Measured so far** (all on the fix as committed unless named; every job passed, no death except blazeRest18j's, which has no
shield):
- The cause: the raised shield blocks (section 3; 8v6's counter was mineflayer's sound names off by one, section 4). What gets
  through: steep arrows from right above, raises too late (the draw not seen), the hand-over churn (the fix), the melee defend's
  facing (sections 5, 6).
- Line against fix, the drill's walk, 12 reps a case an arm (section 8): churns 37 against 0, hits within 0.4 s of a hand-over
  lowering 2 against 0; hits ledge 19 against 19, level 36 against 40 (noise: the guard's late raise beside the walk); fights as
  long (fight_shooters seconds 129/133, 166/166). `reflexes` mode, 6 reps: ledge 1 against 0 hits, level 9 against 13 (all with
  the shield down).
- 8v4 `wait`, 6 reps an arm: line2 17 skeleton hits (all up 300 ms+), 23 blocked, lowest 18.2; fix2 20 (13 up 300 ms+), 29
  blocked, lowest 13.2 (blaze fire after fight_shooters ended at once; the same path in both arms).
- Neighbours (section 9): skeletons8v 15/15, bows3 x2/mix/walk 6/6, shieldMixed18j 2/2, cycleStart8v3 1/1, outpost17a 1/1,
  pillagerDune13w 2/2, blazeRest18j 6/6 passed with 1 death (no shield in its kit: not this round's path).
- `npx tsc --noEmit -p .`: clean.

**Running**: only the unit suite, `npx tsx --test --test-concurrency=1 "src/**/*.test.ts"` in the worktree, output
`shield2/unit.out` in the scratchpad (an `exit N` line at its end when done). No server job runs; servers 7 and 8
are free.

**Left, step by step**:
1. When `unit.out` ends: check `exit 0` and that no test failed (`grep -n "^✖\|^not ok" unit.out`; the totals in the `ℹ` lines
   near the end). Re-run a known flake alone if one failed (cosmetics.test.ts, letGo13p.test.ts, lavaHandover10z.test.ts).
2. Replace `@@CHECKS@@` in section 10 with: tsc clean; the unit suite's totals; the new unit test `guardHandOverShield2.test.ts`
   3 of 3; the server tests of sections 8 and 9.
3. Commit on `rework/phase-shield2` with a `shield2: ` subject (the WIP commit may stay; a follow-up commit is enough).
4. Report to the coordinator: the cause, the change, the tables of section 8, the checks, the commits, the open points (section
   11) and the questions (section 12).

**Recommendation**: merge the fix. It is narrow (one condition in `reflexes.ts` `shieldBeside`, one call at `fightShooters`'
start, behind `shieldHoldKnobs.on`), removes the hand-over churn the drill shows, and changes nothing else within the noise; the
bigger harm from skeletons is the kill phase with the shield down (question 1), which is the owner's call, not this round's.
`besideBlaze8v4.itest.ts` conflicts with 8v6's edits of the same file: keep this round's `soundName` count.

## The coordinator's review

The review ran in detached review trees:
- review L: `main` `c3d79cdb`'s code (review K: up to 11n2) with this branch merged (`--no-ff`). This branch had merged main
  `43ad260b` in itself (`60959897`: the round resolved its conflict with 8v6 in `reflexes.ts` and `besideBlaze8v4.itest.ts`),
  so review L merged without a conflict;
- review M: review L with 10z2 merged, for the unit suite.

- `npx tsc --noEmit` clean on the review tree.
- The unit suite on review M (`--test-concurrency=1`): 4,363 tests, 4,361 passed, 0 failed, 2 skipped.
- `arrowShield2` walk mode (`level`, `ledge`), 3 reps a case an arm, servers 7 and 8, the arms turned each rep:
  - no death in either arm, lowest 18.4;
  - churns: the line 13, the fix 0 (the round's fix);
  - hits: the line 14, the fix 19, all on the ledge or the level's one first arrow. On the ledge, 9 against 13: the steep
    arrows from right above, which the round's report shows pass a raised shield.
  - blocks: 21 against 22.

  Together with the round's 12 reps the ledge stands at 28 against 32. That is within the noise and harmless (lowest 18.4 in
  both), and is the round's question 6 (a skeleton on a ledge right above).
- `besideBlaze8v4` `wait`, `line2` and `fix2`, 2 reps each (server 7): no death; hits 17 against 13, by the skeleton 8 against 7.
- `skeletons8v` (`SKEL8V_EXPECT=after`): 15 of 15. `crossbowPiglinBows3` x2, mix, walk: 12 of 12.
- `blazeRest18j`, 3 reps (server 8): the drift the round saw is there without this round too. Review K's tree (no shield2) had
  fireballs in 1 of 3, lowest 4.2. With it, fireballs in 1 of 3, lowest 6.2. No death in either. It is pre-existing, not this
  round's (its bot carries no shield).
- The owner's rules kept: the shield up until the arrow strikes, then the fight; the shield toward the shooter. No model-facing
  text changed. No eval.
- The owner's questions 1 to 6 are put to him (with recommendations), open when merged.
- Merged.
