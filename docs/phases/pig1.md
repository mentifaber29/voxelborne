# Round pig1: a piglin group with crossbow piglins in it, fought; a way the bot does not get along, given up

On `main`, in the shared checkout. Test servers only (`npm run test:file`, at most two up across the sessions, the memory
pressure looked at before each job). No eval run, no model call. Scratch, not committed: the session's scratchpad
(`chain1.sh`, `chain2.sh` the chained jobs, `logs/` every job's log, `look07.ts` the fixture's look).

Files: `src/body/piglinPair.ts` (the knobs and the pure reads), `src/body/shooterFight.ts` (the held way), `src/body/reflexes.ts`
(the wiring: two comment lines, the low-health stand, the guard's cut), `src/body/pig1.test.ts` (new, unit),
`src/body/piglinPair12r.test.ts` (two old asserts with the knob off), `src/body/pig1.itest.ts` (new, the group drill),
`src/body/pig1held.itest.ts` (new, 07-r5's place), `src/body/testing/fixtures/sites/pig1-07r5-delta.json.gz` (new), this record.

**The owner's word (2026-12-13, after tobycm1):** make the piglin group safer, as in run 42's death; fighting three shooters
would be best: always block, sprint in, fight them as skeletons are fought.

**In short.** In the full kit a group of up to three piglins with crossbow piglins in it is fought now, not run from (run 42
ran from one and died). At low health in that fight a piglin with a sword near is stood against with the shield, not walled
from or run from; and the guard's shield toward a crossbow gives way to a piglin with a sword at hand. On run 42's group at
its health (c1, 14): the line 1 dead of 10 and 1 group of 10 killed; with all three 0 dead of 5, 3 groups of 5 killed, 13 of 15
piglins. At 20: 0 dead of 6, every group killed in 9.5 to 15 s, lowest 9.7. 07-r5's endless cycle ends as "held" now: at its
place 37 s of the cycle and 3 bolts hit in three reps, against 117 s and 21 hits (17 with the shield down) on the line.

## 1. The case: tobycm1 run 42

`vb-tobycm1-42-toby`, 79.3 min, "slain by Piglin" 4 blocks from the portal. Kit: full iron with an iron helmet (no gold worn,
so the piglins are hostile), an iron sword, a shield. Two piglins with golden swords at hand, one with a crossbow 5.3 off.

- The defend's shield fight ran 20 s and struck nothing for 15 of them (strike1's case, another session's), and the bolts
  hit with the shield turned away.
- It ended at 13.8. At 8.85 `flee_group` began: "3 piglin (nearest 1.6); weight 2.5 of 2". The piglins kept pace with the
  sprint, and the bot died on the way.

**The cause in this round's part.** 12r's rule (`piglinPair.ts`, z11l-s5) fights up to three piglins in the full kit, but only
piglins with swords: any shooter in the group read made it one to run from (`piglinGroupFights`'s `shooters === 0`). A
crossbow piglin counts 0.5, two at hand 1 each: 2.5, at or over the need of 2 under 14 health. So the group was run from, and a
piglin runs as fast as the bot.

## 2. The case: tobycm1 run 07-r5 (the endless cycle)

A crossbow piglin out of reach on foot across a basalt delta, lava at (65, 91, 96) between the bot and it. `fight_shooters`
(8v's cycle, bows3's for crossbow piglins) ran its rounds at (65, 92, 95) from 7763 to 7806 s: the walk's `step_held` ("sprinting
it would miss its landing; walked") held the bot at one spot while the pathfinder said it moved. `killOne`'s "stood" end
waits for the pathfinder to stop, so every round ran out at its 8 s ("long"), the shield down: six bolts hit (15.7 to 8.5), and
two of the model's programs were "held up". 9z's mark ("out of reach on foot") had been there before and was deleted when
take_cover moved the bot and the re-ask found a way. The arrow that knocked it off a rim after this is section 3 of the deaths
summary and was left alone (the owner's word).

## 3. The change

Each behind a knob of its own, so the line and the fix run on the same server:

- **Crossbow piglins in the group** (`piglinKnobs.crossbows`, `PIG1=off` for the line): in the full kit, a group of up to
  three piglins with crossbow piglins among them is fought, not run from. A brute is always run from (`ALWAYS_FLEE`); any other
  kind in the group, a fourth piglin within 16, or less than the full kit keep the flight. What fights them is as before: the
  sword piglins by the defend and the shield rule at hand, the crossbow piglins by bows3's cycle once no sword piglin is near
  (the cycle's own `othersNear`). The order was not changed: the ones at hand first.
- **A way held where the bot stands** (`heldWayKnobs.cycle`, `PIG1_HELD=off`): in `killOne`, with the way planned, not in
  reach, no dig, the pathfinder moving and the bot within 0.5 of where it was for 2.5 s (LOST_MS), the round ends "held"
  and the target is marked out of reach (9z's mark, with the way read again only once the bot or the target moves 2). The
  cycle then leaves it (take_cover and the rest as for any shooter out of reach).
- **The stand at low health** (`piglinKnobs.standLow`, `PIG1_STAND=off`): see section 5.
- **The guard gives way** (`piglinKnobs.guardYields`, `PIG1_GUARD=on`; off by default): see section 5.

## 4. The measure

`src/body/pig1.itest.ts`: a flat Nether floor high in the test server's Nether (netherrack 41 by 41, barriers round it), run 42's
kit (the iron pieces at their wear, an iron sword, a shield in the off hand and two more, 12 cooked porkchops, 64 cobblestone,
40 netherrack, a water bucket, an iron pickaxe), food 17 (the bar under 18: no regeneration), vanilla perception, the reflexes
on, no program. The piglins summoned with their weapons, the crossbow ones 6 to 7 west, the sword ones 4.5 west 2.5 to each
side, angered by a blow of 0.5 "by" the bot. 60 s a rep. c1: one crossbow piglin, two with golden swords (run 42's); c2: two and
one; c3: three crossbow piglins. Health 20 or 14 (run 42's at the defend's end: 13.8). The arms' order turned every other rep.
One `PIG1` line a rep (`lowest` from the health at every physics tick; `bolts` the arrows that came within 3, `hit` those that
hurt, with the shield up or down; `blocked` the shield's sound), `PIG1 SUM` an arm's.

The arms: **line** (`crossbows` off: before pig1), **fix** (`crossbows` on), **stand** (and `standLow`), **guard** (and
`guardYields`; all three on: what is committed). The rounds 29a, 29f and 29d came into `main` (29f touches
`flee_group`'s refuge pick); the c1 jobs marked "before" ran before it, the rest after.

**c1, run 42's group, health 14:**

| Arm | Reps | Dead | Lowest | All three killed | Piglins killed |
| --- | --- | --- | --- | --- | --- |
| line, before 29f | 4 | 0 | 5.4, 5.1, 9, 6.5 | 1 (50.7 s) | 5 of 12 |
| line | 6 | **1** | 7.6, 6.5, 5.4, 5.1, 0, 9 | 0 | 4 of 18 |
| fix, before 29f | 4 | 0 | 4, 1.5, 5.4, 11.5 | 1 | 9 of 12 |
| fix | 11 | **2** | 4.3, 5.1, 0, 11.5, 11.5, 0, 4, 4, 6.5, 4, 4.9 | 5 | 24 of 33 |
| stand | 5 | 0 | 5.1, 10.1, 5.1, 3.7, 7.9 | 2 | 12 of 15 |
| guard | 5 | 0 | 5.1, 6.5, 6.5, 6.1, 5.4 | 3 (35 to 47 s) | 13 of 15 |

The line's flight ran the whole minute in most reps ("3 piglin (nearest 1.5); weight 2.5 of 2", again every 14 s, 82 bolts
in 6 reps); its death was run 42's (rep 5: 42 s of flight, 6 blows, 5 with the shield down). The fix's two deaths are section 5's.

**c1, health 20:**

| Arm | Reps | Dead | Lowest | All three killed |
| --- | --- | --- | --- | --- |
| line, before 29f | 4 | 0 | 12.2, 12.2, 13.6, 11.1 | 4 (10.8 to 23.3 s) |
| fix, before 29f | 4 | 0 | 8.9, 13.6, 16.1, 4.7 | 3 |
| fix | 6 | **1** | 12.2, 10, 12.5, 0, 3.9, 11.1 | 4 |
| stand | 6 | 0 | 8.9, 13.6, 11.1, 6.4, 5, 2.2 | 4 |
| guard | 6 | 0 | 11.1, 13.9, 9.7, 12.5, 13.6, 12.5 | 6 (9.5 to 15 s) |

At 20 the group is under the need (2.5 of 3) and the line fights it too; the fix differs from it only once the health is under
14. The line's four reps here ran before 29f and none after.

**c2 (two crossbow piglins, one with a sword) and c3 (three crossbow piglins), after 29f:**

| Case | Arm | Reps | Dead | Lowest |
| --- | --- | --- | --- | --- |
| c2, 20 | line | 3 | 0 | 15.9, 14.7, 13.6 |
| c2, 20 | fix | 3 | 0 | 12.9, 14.7, 10.9 |
| c2, 14 | line | 3 | **1** | 7.9, 6.5, 0 (the flight: 9 bolts with the shield down, none killed) |
| c2, 14 | fix | 3 | 0 | 12.6, 7.6, 11.5 (all three killed in 15 to 35 s) |
| c2, 14 | stand | 3 | 0 | 8.7, 10.1, 7.6 |
| c2, 20 | guard | 3 | 0 | 15, 15, 14.7 (all three killed in 11.6 to 18.5 s) |
| c2, 14 | guard | 3 | 0 | 10.1, 9, 8.7 (all three killed in 11.9 to 17.9 s) |
| c3, 20 and 14 | line and fix | 12 | 0 | 9.9 to 17.5; all killed in every rep, 13.5 to 20.6 s |

Three crossbow piglins alone weigh 1.5, no group in either arm: bows3's cycle fights them as before.

**12r's piglins with swords, the stand on** (`piglinPair12r.itest.ts` pig2, pig3, pig2low, 3 reps each): 9 of 9 alive, every
piglin killed; pig2low (health 10) lowest 5, 5, 2.5, where 12r's record has 2.5 to 7.5.

**07-r5's place** (`pig1held.itest.ts`): the delta laid from 07-r5's recording (`pig1-07r5-delta`, 9775 cells, under a lid),
the bot at (65.5, 92, 95.3) with 07-r5's kit at health 16, a crossbow piglin at (66.5, 91, 101.4) angered, a program that only
waits, 40 s, `heldWayKnobs.cycle` off and on, 3 reps:

| Arm | Dead | Lowest | `fight_shooters` | Bolts hit (shield down) | Piglin killed |
| --- | --- | --- | --- | --- | --- |
| line | 0 | 14.1, 7.2, 16 | 117 s (the whole 40 s each; "it held up the next program" five times) | 21 (17) | 0 of 3 |
| held | 0 | 14.9, 20, 13.5 | 37.4 s | 3 (2) | 2 of 3 |

On the line every round stood where 07-r5's did and ran out at 8 s; rep 2 fell to 7.2 and ran. With the fix each first round
ended "held" 5.4 to 6 s in, take_cover set two blocks out of its sight, and the cycle came back when the piglin moved and killed
it (two reps; in the third it stayed out of sight).

Unit tests: `pig1.test.ts` 6, `piglinPair12r.test.ts` 4 (two old asserts now with `crossbows` off), the cycle's (besideBlaze8v4,
cycleStart8v3, heldCover8v6, piglinBolts, pillagers, shooterFight, skeletonNoWay18d, skeletonReach9z, weak17c2) 58 of 58.
`npm run typecheck` clean. `npm test` on the shared tree: 5807 of 5834; the 23 that failed are none of this round's
(section 7).

## 5. At low health in the fight, and the guard

**The stand** (`standLow`). In c1 at 14 the flee mark (12 with two near) cut the defend after the first blow, and the
low-health branch fought the piglin at hand (fight_close) and killed it, at 7 or so. The fix's two deaths came next:

- rep 3: the second sword piglin 2.9 off, beyond 21b's WALLS_BEYOND (2.5): the roofed walls were begun, and it struck three
  times in the 2.7 s they did not close (7 to 0).
- rep 6: it stood 3.4 off, out of the sword's reach: the low-health flight from it ran, it and the crossbow piglin's bolts kept
  on the bot 27 s (7 to 0).
- In the reps where the second came within reach first, the fight at hand killed it, 3 of 3 alive.

A piglin keeps pace with the bot's sprint (the line's flights: "within 2.1 of them on the way") and is at the bot before walls
close, as 21b's enderman (NO_WALLS_FROM: its walls 2 of 3 dead, its shielded fight 3 of 3 alive). So, in the group that the
full kit fights (`piglinToStand`: every hostile about a piglin, three at most, the full kit), at low health a piglin with a sword
within PIG_STAND_FROM (8) is stood against with the shield (loneFast.ts `standAgainst`: facing it with the shield up, no step
toward it, the shield rule once in reach). The crossbow piglin left alone keeps the shooters' rules (the flight at 7.5, the
walls at critical health), and those healed the bot in the reps that came to it.

This goes against 21b's word ("heal first, no melee at low health, the walls first where they can be had") for this group, in
the way 21b itself did for the enderman: the walls cannot be had with a piglin near. The owner's answer (2026-12-13): "pig1 can
stay as it is"; the stand stays on, 21b's exception as the enderman's (`PIG1_STAND=off` gives the line).

**The guard** (`guardYields`). The guard (the shield up toward a crossbow's draw, up to 6 s) does not start with a mob at hand,
and while it ran the two sword piglins came and struck the bot from the side: at 20, health 20 to 10 by 6.5 s in most reps of
the fix and the stand, and the fight began there (the fix's death at 20: walled in at 8 with a piglin 2.7 off, 3 blows). Now a
guard under way gives way to a hostile piglin with a sword at hand (the defend's 3.5, in sight), the defend at the next tick.
With gold worn the piglins are neutral and not read.

## 6. Order

The ones at hand first, as before: the sword piglins by the defend and the shield rule, the crossbow piglins by the cycle once no
sword piglin is near. The shield took most bolts while the bot fought the sword piglins (c1's guard arm: 30 blocked, 11 hit in 5
reps at 14). The crossbow first (sword piglins left out of the cycle's "others") was not built and not measured.

## 7. Open

- **The held end is the cycle's, for every shooter it fights** (skeletons and pillagers too); it was measured on 07-r5's crossbow
  piglin only. The cycle's unit tests are unchanged and pass.
- **No run with a model.** The drills are a flat floor and one recorded place. A rim, lava or a fortress bridge round the fight
  was not measured: the stand holds the bot where it stands (section 3 of the deaths summary is the owner's to leave).
- **The line at 20 after 29f** was not run again; its four reps ran before.
- **A fourth piglin, or a brute, coming during the fight**: the group read changes and the flight starts at its tick, as before;
  not measured.
- **c1 at 14 is still costly**: lowest 5.1 to 6.5 with the guard arm. The first blow at 14 puts the bot at 12, the flee mark with
  two near, so the whole fight runs in the low-health branch. A higher start or a later mark was not looked at.
- **One rep of the stand's job did not start** ("at the start" timed out after a 133 s rep); the drill now sets the bot again
  until it is there.
- **The shared tree's `npm test`**: 23 failures of other rounds' half-done work. Most are one import cycle
  (pillar.ts, nav.ts, walkOn.ts, clutchDrop.ts, wallBlocks.ts: "Cannot access 'PILLAR_BLOCKS' before initialization"), the new
  link the uncommitted `wallBlock` import in `clutchDrop.ts`; also `lavaHandover10z.test.ts` (fails alone too) and the long
  timing tests `vines19f5`, `offLoop28c3`/`28c4` under the suite's load.

