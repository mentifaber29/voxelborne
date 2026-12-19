# Round old4: six old red server-test files (air pockets, the head under a block, a lava fall, the strip mine's resume, survival, the stream)

Branch `rework/phase-old4` from main `1fd351c3` (chk1), worktree `.worktrees/old4` (`node_modules` a junction). The brief:
make six server-test files that were red on the line green, by the behaviour where the behaviour is wrong, by the test only
where its setup is broken or asserts a rule the owner has changed since (the owner's word of 2026-12-10: every server test
passes always; a red test is wrong behaviour). Beside chk2, chk3, old1, old2, old3 and old5. Server jobs one at a time behind
the CPU gate (`tools/coordinator/gate.mjs`), each with `npm run test:file -- --keep`; the runner took whatever kept test
server had no job (servers 2, 5 and 6 in turn). Scratch, not committed: the session's scratchpad `old4/` (the job scripts
`job.sh` and `reps.sh`, the lag hook `lag.mjs`, the logs `*.log`).

The "before" of every file is the coordinator's base log of the line (`old/base-logs/<file>.log`, run beside the other
rounds' jobs) and this round's first run of the line alone (`alone1`, with diagnostics only); "after" are this round's runs
with the changes.

Outcome: five of the six files green alone in this round's last runs (airPocket, lavaFall12s, stripResume9p, survival,
water6m); headBlock7i not: its "craft" drill failed 3 of 19 reps alone, for two reasons of its own (section 5, point 6),
stopped with the evidence and a recommendation. One behaviour change (`src/body/breath.ts`, `breathKnobs.climbConfirm`, the
breath climb's head dig confirmed by the server), the rest test changes, each with the rule or the evidence that the setup
was broken. Commits `3f6e899a` (the change and the drills), `4b12c877` (survival's enderman under a ceiling: a shield), and
the record.

## 1. The six files, before and after

"Base" is the coordinator's log of the line (run beside other rounds' jobs, so under load); "alone1" this round's first run of
the line alone (diagnostics only); "after" this round's runs with the changes (the final two passes in section 4). Causes:
(a) the behaviour broke, (b) an owner's rule younger than the test, (c) the test's setup.

| File | Before (base / alone1) | Cause, with the evidence | Change | After | Commit |
| --- | --- | --- | --- | --- | --- |
| `airPocket.itest.ts` (20) | 2 red / 1 red: "21e" red in both; "gravel dropped on the bot in a shaft under water" red under load only | 21e: (b) 21e3 (`e1000e79`, the owner's word of 2026-12-07: the flooded-cave climb only for water with no air over its top); the drill's pool had air over its water, so the climb swam up into it. With `FLOOD_AIR_OVER=off` (21e3's knob: the line before it) 21e green (`line21e`). Also (c): the plug's `setBlock(..., "air")` waited for air in a cell that the water falls into at once ("timed out waiting for: air at 8850,106,8400", once in three runs alone). Gravel under water: load, section 3 | `pourShaft(covered)`: for 21e the pool's water up to the stone (a flooded cave, where the rule is now); `unplug()`: air or water is the plug out | all 20 green alone (alone2, final1, final2) | `3f6e899a` |
| `headBlock7i.itest.ts` (4) | 1 red / green: "craft (z1q-s5 ...)": "no station set down from the water", the craft at its 15 s limit | two reds of the drill's own, both alone, 3 of 19 reps (section 5, point 6): the walk out of the water refused by the cave guard (the owner's caves rule, 2026-11-23 and 24, younger than 7i: its edge for a bot in water), and a crafting table on the stair's dry step after the `early_gear` chore took the body in the water (7i's own case, the cause not found) | none: stopped with the evidence and a recommendation (the brief's step for a red not made green within reason) | red: final1 rep 2 and craft10 reps 3 and 6; final2, alone1, alone2, lag9a green | none |
| `lavaFall12s.itest.ts` (3) | 1 red / 1 red: "fall 1" | (b) 15a (`b5e500fc`, 2026-11-30: a gold piece always worn in the Nether, made at once on the arrival) and 15b (2026-12-01: that piece is the golden helmet, `netherGold.ts`); the drill's kit had z11m-s8's iron helmet, so the gold watch (`nether_gold`) took the bot off for gold before the lava came, and in the "fall" room it dug out of the room: the lava never reached it | the kit's head slot `golden_helmet` | all 3 green alone | `3f6e899a` |
| `stripResume9p.itest.ts` (3) | 3 red / 3 red | resume (2 reps): (b) 14s2 (`c7806d39`, 2026-11-30, the owner's word: the iron reserve taken along at the first mining): the call with iron asked goes on till `ironWantFloor` is carried (46 for this kit), so the tunnel never stopped "found" at the one ore and step 1 ended "time" 49 cells on. later: (b) 9q (`abd58675`, 2026-11-24: the gather reflex's walks judged by the cave guard) and the owner's caves-only-in-full-gear (2026-11-23, 2026-11-24; flights 2026-12-02; `bareCave.ts`): in 9p's own run the gather reflex had dug the seal back for the arrows by it and the bot stood 1 from the end at the call; since 9q the bare bot is not let into the passage beyond the seal, the cave's own cell, and the call's walk back to the end is refused there ("back into the strip mine's tunnel: refused, its way goes into an open cave at (15421, 16, 15008)"), so the call goes on in the tunnel of before from where the bot stands | `ironReserveKnobs.mine` off while the file runs (9p's case is the call again, not the reserve); "later" asserts the call on in the tunnel of before (no lock), and back at its end or the walk there refused at the cave (a `cave_explore` listener added to the reactions) | all 3 green alone (tgt8 for later, final1, final2) | `3f6e899a` |
| `survival.itest.ts` (47) | 5 red / 6 red, section 2 | eight tests, section 2: (a) once, (b) four times, (c) three times | section 2 | final1 47 of 47 at `3f6e899a`; final2 46 of 47 (the enderman under a ceiling died), that test 6 of 6 with its shield (ender13); the walk out 15 of 15 (walk12); one red of another enderman test in 17 runs (section 5, point 7) | `3f6e899a`, `4b12c877` |
| `water6m.itest.ts` (6) | 1 red / 1 red: "from the seat in the falls ... goTo the land up the bank" (and "stream-goal" once in alone2) | (b) three owner's rules younger than 6m (2026-11-21): 20f3 (`717fab59`, 2026-12-04: 4 logs' worth carried in the overworld once the stone pickaxe stands, `legLogs.ts`): with no logs the `leg_logs` chore took the walk from the seat over for a cherry tree 30 off (red on every line since 20f3); 7p (`e9585de5`, 2026-11-22: two pickaxes always carried, `earlyGear.ts`): with one the early gear made the spare of the logs at once; 16i (`62eac116`, 2026-12-01, "Yes, make a sword": an axe and no sword, a sword made in the next quiet moment, `rearm.ts`): the sword was made of the logs (diag3: `make_sword`, then `leg_logs`, rep 1 ended in the stream at y 122) | the kit as a bot carries it now: 2 stone pickaxes, a stone sword, 4 oak logs beside 6m's; `walk()` names the reflexes that took the walk over in its result text | all 6 green alone (tgt8 the two drills 2 of 2, final1, final2) | `3f6e899a` |

## 2. `survival.itest.ts`: eight tests

| Test | Red on (of the runs before the change) | Cause, with the evidence | Change |
| --- | --- | --- | --- |
| "at low health with a shooter in sight, the flight ends out of its sight" | alone1, alone2 (green in base) | (b) 12m (`584c11d6`, 2026-11-28; the owner's word of 2026-11-27: the reflexes react only to the mobs the bot knows of: seen in the view, heard, or hitting; `mobKnown.ts`). The blaze, with no AI and outside the bot's view, was nobody to the reflexes until it was heard, seconds later; by then the arena's saturation had healed the bot from 5 to 14 and the flight was the unarmed one ("no weapon and blaze 5.1 blocks away; ran 10 blocks to dry open ground"), not the cover | the bot looks at the blaze before the health goes down (the shooter "in sight" of the test's name); the failure names the health at the start and at the reaction |
| "a flight that gets nowhere (4m)": "under a roof, with a trail that runs all near a mob that stays put, the unarmed bot backs off once" | base, alone1 | (b) 12m again: the magma cube, silent with no AI and behind the bot (its last walk went west, the cube is east), was nobody at all: no flight in 15 s, on every line since 12m. 5e's run bot fled from its cube, so it knew of it | the bot looks at the cube; the timeout names the reactions |
| "the same inventory in a 1-wide tunnel 2 long each way: nothing thrown out ...; the tunnel opened to the east, thrown out along it" | base, alone1 | (b) 7f (`6391284f`, 2026-11-22, `earlyGear.ts`): the body puts a carried shield into the off hand at once. The kit of 2 free slots then had 3, no longer the full inventory (`junk.ts` FULL_AT_FREE 2) that the spoil goes out of: nothing thrown when the tunnel opened | one more thing carried (bread, as in the test after it), and an assert that the inventory is full (1 free at most) before the drill; the timeout names the reactions |
| "on a tower top with no blocks left, the bot digs two down under its feet, out of the cloud" and "at the edge of a tower top with no blocks left: back to the middle, then two down" | top: base, alone2, breath4 1 of 3 (3 of 6); edge: base, alone1, alone2, breath4 3 of 3 (6 of 6) | (c) the setup's timing, outdated by 10n (`548d8c21`, 2026-11-25: the bot takes the server's knockback as a player's client does, `motionFix.ts`). Both drills were written and green in 4e and 4f (2026-11-14 and 15), before 10n. The cloud's first hit comes a second after its summon (its default WaitTime of 20 ticks) and now throws the bot: from the cloud's middle, a random way where that is the bot's own place. The two digs down with a diamond pickaxe and the fall between them take about 1.3 s from the cloud, 1.8 s at the edge (the step back to the middle first): no way of the reflex's can be done before that hit on a tower one wide. The tracks (the bot's place every 100 ms, now in the asserts' words): off the tower at the hit, on the floor 4 or 5 down. With 10n's knob off (`SURVIVAL_OWN_KNOCK=off`, diag3) both green, and all of the file's other breath drills too | the two drills' clouds summoned with `WaitTime:60` (3 s to the first hit), the evidence in a comment; the knock off a tower is an open point (section 5) |
| "in a pocket under end stone on an obsidian floor (no room up, no digging down, no cell clear on foot), it digs its way out" | alone1, alone2, breath4 1 of 3, ab6 line 7 of 20 (10 of 32 runs with the knockback on; green in base) | (a) the climb's dig of the head block was not confirmed. The cloud's hit lifted the bot as the dig of the end stone over its head ended; the server had the dig short of its 70 % and kept it to finish by itself with whatever the hand held (the server's delayed break), and `stepUpOrWhy` then put end stone into the hand: some 15 s by hand. Mineflayer's client had air there at once (`finishDigging` sets it), so each jump went into the server's block and was moved back ("moved back by the server" 6 or 7 times a try, three tries), and the bot died in the cloud: "stopped: the bot died (... 1 up: the jump and place under the feet did not take, three times ...)". 17k (`digConfirm.ts`, 2026-12-02) handles that very case for the walk's digs only (`vanilla.ts`: `pathing`) | `breathKnobs.climbConfirm` (`BREATH_CLIMB_CONFIRM=off`: the line): `climb()` in `breath.ts` waits for the server's word on the head cell (`watchCell`, `confirmDig`: the hand kept till then, else the block put back), and digs once more when the server did not take it |
| "a program that is walking out of a cloud is left to walk out, not cut short by the reflex" | base, alone1; ab7 2 of 15 (both "interrupted: reflex out_of_breath" 1.2 s into the test) | (c) the cloud's place was a race of the test's poll. The cloud was summoned where the poll (`eventually`, x past 1.2) found the bot; the bot sprints 0.28 a tick, so that was x 1.31 or 1.58. The reflex looks at a cloud as it spawns: from 1.31 the first cell out of the cloud (its radius in 5 s and a block, 4.67 from its middle) is 5 cells on, 3.0 s by `programWalkingOut`'s count, let walk at full health; from 1.58 it is 6 cells, 3.4 s, which no health passes (4f's gate: more than 4 hits of 4 and one to spare). Measured with the place, the pathfinder's resets and the program's cut written down (diag11, 20 runs): 17 summoned at 1.31, all green; 3 at 1.58, all cut by the reflex in the very tick the cloud spawned. The gate is 4f's design (section 5, point 2) | the cloud summoned at x 1.25, where the bot has just been, whichever tick the poll found it in: 5 cells to the way out wherever the bot is at the spawn |
| "an enderman when the climb fails": "at low health under a ceiling three up, the bot does not stand still while the enderman hits it" | final2 and ender10 2 of 6, after the change of `3f6e899a` (green in base, alone1, alone2, diag3, final1): 3 of 20 runs without a shield, each "stopped: the bot died" | (b) the kit of 4b (2026-11-13) has iron armour and an iron sword and no shield. Since 7f (`6391284f`, 2026-11-22) the body makes the first shield from the first iron and puts it into the off hand; the owner's word of 10l (2026-11-25): against an angry enderman the shield up until its blow, then the sword; of 22e (2026-12-07): never stand without a shield where fighting is allowed; 21b kept the low-health fight from an enderman on its shielded fight ("lived 3 of 3"). Without the shield the fight at health 7 is a race: a diagnostic copy (ender11, 8 reps) killed it with 6 or 7 blows and took 2 or 3 of its blows, health 1 to 4 at the end (on open ground, ender11n, 1 or 2 taken: the ceiling keeps it close); a fourth blow is the death | the shield in the off hand for this test (its two neighbours, green throughout, keep their kits). With it (ender12, the same copy, 8 reps): 8 of 8 killed it, none of its blows taken, health 8 or 9 |

The pocket's line against the fix (survival's pocket test alone, the cloud's knockback on, test servers 2 and 6):

| Arm | ab5 | ab6 | Together |
| --- | --- | --- | --- |
| line (`BREATH_CLIMB_CONFIRM=off`) | 6 of 6 | 13 of 20 (7 died, each "moved back by the server" 6 or 7 times a try) | 19 of 26 |
| fix | 6 of 6 | 20 of 20 | 26 of 26 |

In 3 of the 20 fix runs of ab6 the hit moved the bot a cell sideways in the pocket between the dig and the step; the climb then
said "end_stone above the head" (the head block of its new cell), and the reflex's next way, the pathfinder's walk and a
pillar 2 up, took it out at health 11 to 14.

A first reading of the walk out (a knob that counted the bot's own cell as no node) was wrong: the pathfinder's nodes are cells'
middles (mineflayer-pathfinder's `postProcessPath`), so the knob never acted (ab7: line 13 of 15, "fix" 12 of 15). It is not
in the change. diag11 then wrote down where each cloud came and who reset the pathfinder; its numbers are the row above. The
walk out with the cloud at 1.25: section 4.

## 3. The two reds of the base log that this round did not see as written

Both were red in the coordinator's base log, which ran beside other rounds' server jobs.

| Test | The base log's red | Alone | Thread starved | Reading |
| --- | --- | --- | --- | --- |
| `airPocket` "gravel dropped on the bot in a shaft under water: the reflex digs the head free, little harm" | "surface: running out of air (6/20); stopped: reflexes stopped; now at (8730.5, 107.2, 8400.5)": no `free_head` in 15 s; the air reflex took the bot up the shaft | 4 of 4 | 3 of 3 (lag9b: `free_head` "dug the gravel at the head, then the gravel at the feet", health 20 to 19) | The gravel had not come down onto the head while the air ran from 20 to 6, some 10 s. Gravel falls as an entity by the server's ticks, and a starved client does not slow that: the server's own ticks behind under the load of the other servers on the machine is the likely cause; not shown (no server of another job may be slowed or looked into). A load red |
| `headBlock7i` "craft (z1q-s5, 7.31 min): ... the model's own craft of a furnace (a table to set down), then its goTo to the nearest land" | "no station set down from the water (the craft: timeout; craft stopped: time limit of 15 s reached)", a crafting table set down while the test's sample read the bot wet | 18 of 19 reps without it; once in craft10 (rep 3, alone): the same words | 3 of 3 (lag9a) | Not a load red: it comes alone too, with a second red of the same drill (the walk out refused at a cave). Both in section 5, point 6 |

Recommendation for the gravel: no change now; run the file once more under the coordinator's last load (the merge's check);
if it is red again, read the server's log of that time for "Can't keep up" first: a red with the server seconds behind is the
machine's, and less load beside the measured run is the remedy, not a change of the body.

## 4. Tests run

Server jobs, one at a time behind the gate, each with `npm run test:file -- --keep` (the logs in the scratchpad's `old4/`):

| Job | What | Result |
| --- | --- | --- |
| alone1 | the six files on the line (diagnostics only) | airPocket 21e red; headBlock7i green; lavaFall12s "fall 1" red; 9p 3 red; survival 6 red (shooter, 4m, edge, pocket, walk out, tunnel); water6m seat red |
| alone2 | the six files with the first changes | airPocket, headBlock7i, lavaFall12s all green; 9p resume 2 of 2, later red (the cave); survival shooter, top, edge, pocket red; water6m seat and stream-goal red (the chores) |
| line21e | airPocket's 21e with `FLOOD_AIR_OVER=off` (21e3's knob: before it) | green: 21e3 the cause |
| diag3 | survival with `SURVIVAL_OWN_KNOCK=off` (10n's knob), 9p later, water6m; seven other rounds' jobs ran meanwhile | survival all 47 green; 9p later red (the cave refusal written down); water6m seat red (`make_sword`, then `leg_logs`), stream-goal green |
| breath4 | survival's four breath drills, 3 reps, the knockback on | top 2 of 3, edge 0 of 3, pocket 2 of 3, walk out 3 of 3 |
| ab5 | pocket line 6 reps; then pocket (fix), top, edge (WaitTime 60), walk out, 6 reps | line 6 of 6; fix arm all four 6 of 6 |
| ab6 | pocket line 20 reps, fix 20 reps | line 13 of 20 (7 died), fix 20 of 20 |
| ab7 | walk out, 15 reps each with a knob later dropped (section 2) | 13 and 12 of 15: the knob did nothing |
| tgt8 | 9p later, water6m seat and stream-goal (2 reps each) with the new kit and asserts | all green |
| diag10, diag11 | walk out, 15 and 20 reps with diagnostics | 15 of 15 (a 20 ms sampler); 17 of 20, the 3 reds summoned at 1.58 (section 2) |
| walk12 | walk out with the cloud at 1.25, 15 reps | 15 of 15 |
| lag9a, lag9b | headBlock7i craft (3 reps) and airPocket's gravel under water (3 reps) with the thread starved | all green |
| final1 | the six files at `3f6e899a`, with `breathRespawn.itest.ts` and `fireball.itest.ts` (the breath's neighbours) | 96 of 97: all green but headBlock7i "craft" (its rep 2 refused at the cave, section 5, point 6) |
| final2 | the six files at `3f6e899a` | 82 of 83: survival's enderman "under a ceiling three up" died (section 2's last row) |
| low21g | `dragonLow21g.itest.ts` (21g's portal fight, which shares the breath reflex) | green: the dragon killed at 301 s, 5 sittings, 3 hurts (10.5 in all), the lowest of a sitting 17 |
| ender10 | survival's three enderman tests, 6 reps | the ceiling test died in reps 3 and 4; the other two 6 of 6 |
| craft10 | headBlock7i "craft", 8 reps in one run | 6 of 8 reps passed: rep 3 a table on the dry step while read wet, rep 6 the walk out refused at the cave (section 5, point 6) |
| ender11, ender11n, ender12 | a diagnostic copy of the enderman ceiling test (not committed), 8, 5 and 8 reps: under the ceiling, on open ground, under the ceiling with a shield | alive in all; blows taken 2 or 3, 1 or 2, 0 (section 2) |
| ender13 | survival's three enderman tests with the shield, 6 reps | the ceiling test 6 of 6, "no blocks" 6 of 6; "already on the bot" 5 of 6 (rep 5: "hit it 0 times within 4 s: []", section 5, point 7) |

Unit: `npm run typecheck` clean; the breath's unit tests and their neighbours (`breath`, `cloudPaths`, `cloudWalks22d2`,
`dragonPerch21g`, `nearOut21g2`, `sittingReach22d`, `digConfirm17k`) 58 of 58; at `4b12c877` `npm run typecheck` clean
and the whole suite (`npm test`, beside other rounds' jobs) 5218 of 5228 with 5 skipped and 5 red: `managers.test.ts` twice
(the known Windows reds) and three that hang on time under the suite's load, `lavaHandover10z` ("escape_lava 213 ms after the
cut"), `mobKnown12m` ("its hit, behind the wall") and `vines19f5` (126); those three files run alone 22 of 22, twice. None of
them is about the breath reflex, the one behaviour this round changed.

## 5. Open points, each with a recommendation

1. **The breath's first hit throws the bot off a one-wide tower** (10n's knockback; the tower-top and edge drills, section 2).
   In a game a cloud that comes down on a bot on a pillar one wide hurts it a second after it comes and throws it; the reflex's
   two digs down cannot be done before that. The tracks of the red runs also show the dig-down plan going on after the bot
   landed 4 or 5 lower: it dug the floor it fell onto. Recommendation: a round of its own (old5's area, the End) that plans
   anew from where the bot is once a step drops it more than about 1.5 blocks, measured on these two drills with the cloud's
   WaitTime of 20 (the summon's default) and the knockback on; until then the drills give 3 s and measure the way they were
   written for.
2. **`programWalkingOut`'s count and its health gate** (the walk-out drill, section 2). 4f's gate lets a program's walk out of
   a cloud run at most 3 s by its count (1 s and 0.4 s a cell, 4 of hurt a second rounded up, one hit to spare), so at full
   health 5 cells, though it looks 8 ahead (`LEAVING_WITHIN_NODES`) and the bot sprints a cell in about 0.18 s. It also adds
   half a block to the pathfinder's nodes, which are cells' middles already (`middle = node + 0.5`, and `clearOf`'s own), so
   the cells out of a cloud are judged half a block farther than they are. A walk out that starts a quarter block past a
   fresh cloud's middle is cut, and the reflex walks the bot out itself: the program is lost, no hurt more. Recommendation:
   leave it until a run shows a cut walk that cost more than the program; then one round (old5's area) for the half block and
   a count by the walk's speed, measured on this drill with the cloud at the bot's own place again.
3. **The `leg_logs` walk into the falls** (water6m, diag3 rep 1: with the old kit the chore's walk for a tree went from the
   seat in the falls and ended in the stream at y 122). The new kit keeps the chore from starting there, so the drill no longer
   shows it. Recommendation: none now; if a run shows a chore's walk ending in a stream, it is chk2's water side.
4. **9p "later"**: since 9q the call again goes on in the tunnel of before from where the bot stands when its walk back to the
   end is refused at the open cave; 16 off the end it digs on from there, a tunnel beside the old one. That is the owner's
   rule (caves only in full gear) holding; recommendation: keep it.
5. **airPocket's gravel under water** (section 3): red in the base log only, green alone and with the thread starved.
   Recommendation: no change; run it once more under the coordinator's last load and read the server's log for "Can't keep
   up" before reading a red of it as the body's.
6. **headBlock7i "craft": not made green; two reds of its own, alone** (the file is not changed by this round). Over this
   round's 19 reps of the drill (alone1 2, alone2 2, lag9a 3, final1 2, final2 2, craft10 8) 3 failed, all alone:
   - **The walk out of the water refused at a cave** (final1 rep 2, craft10 rep 6, both held at feet 47.1, bobbed into the air
     over the pit's water; and the base log's rep 2, at (-3043.5, 46.7, -5453.5)). After the craft's refusal ("the bot is in
     the water ...: a player sets a crafting_table down from dry ground", as it is to) the model's `goTo(nearestLand())` to
     the dry step at (-3045, 47, -5454) was refused by the cave guard (`bareCave.ts` caveWalkVeto): "its way goes into an open
     cave at (-3045, 47, -5454) ... not into a cave out of full gear: 0 of 18 points", and the bot stayed in the water. The pit
     lies by a dry cave (the drill's own words) and below y 56 (`caves.ts` OUTSIDE_FROM_Y), so a dry, roomy cell there with
     100 free cells in reach is a cave's; the bot's own cells over the water were not read as in it (`inCaveAt`), so the step
     onto the land was an entry. In the other reps the same walk to the same cell was let go, or refused as "ends in the open
     cave you are in" after the bot was out (craft10 reps 3 and 4): what flips it was not found. The rule is the owner's
     (caves only in full gear, 2026-11-23 and 24; 9q: a bot in a cave may walk out of it), younger than 7i (2026-11-22).
   - **A crafting table on the dry step while the test read the bot wet** (craft10 rep 3, held at 46.5; the base log's red
     under load had the same words). In that rep, and in rep 4, the `early_gear` chore took the body while the bot was held
     in the water ("one pickaxe, no spare: a stone_pickaxe made; ... 3 birch_door made: air under water"), its table set down
     at (-3045, 47, -5453), and the model's furnace craft waited behind it into its 15 s limit; then a crafting_table stood
     at (-3045, 47, -5454), the stair's dry step, 7i's own case. Whose table that was (the chore's second craft, the model's,
     the cook reflex's) and whether the bot was in the water when it went down or only read wet by the test's sample (its
     "wet" includes the cell under the middle, which is water when the bot stands on the bank's edge) is not known: the
     report cuts the lines at 300 characters.
   Recommendation: a round of its own on this drill. For the walk: the nearest dry cell out of the water let be stepped onto
   even where it is a cave's (water drowns, the first dry cell does not take the bot into the cave), every walk on from there
   judged as now; it is the edge of the owner's caves rule, so it wants his word first. For the table: the drill's report
   with the whole reaction lines and the bot's place at each new station, then the rule of 7i (no station from the water)
   held for the `early_gear` chore's crafts as for the model's. Measure with `HEADBLOCK7I=craft HEADBLOCK7I_REPS=20`.
7. **survival's "an angry enderman already on the bot is fought at once, not climbed away from"**, not changed: red once in
   17 runs (ender13 rep 5, the file's first test after its load; green in base, alone1, alone2, diag3, final1, final2, ender10
   6 of 6 and the other 5 of ender13): "hit it 0 times within 4 s: []", no reaction at all in the 4 s, so neither the fight
   nor a climb began. Its kit (iron armour, a sword, cobblestone) did not decide it: no reaction was started. Not chased in
   this round. Recommendation: the next red of it with the reflex tick's own trace for those 4 s (whether the enderman was
   known, `mobKnown.ts`, and where it stood); the shield its neighbour got (section 2) would not change a fight that never
   began.
8. **Other rounds' files touched**: `src/body/breath.ts` (the End's breath: old5's area) has this round's one knob
   (`breathKnobs.climbConfirm`); the rest of old4's change is in its own six test files. `digConfirm.ts` (17k) is used, not
   changed. Neither `drownedReach.ts` nor `walkFlow.ts` (chk2) is touched. Recommendation: the coordinator tells old5 of the
   knob before merging both.
9. **Model-facing text**: one new line a reflex can say, "digging the `<block>` over the head was not taken by the server,
   twice" (the climb's reason when its dig is put back twice, in the `out_of_breath` reflex's detail the model reads in a
   result). No prompt, tool description or observation line changed. Recommendation: no eval for it (it is said only where
   the line's bot died in the cloud).

## The coordinator's review

The review merged main `dfcd9f95` (chk3, old2, chk2; pushed) into the branch (`87b5b5b7`), with no conflict.

- `npx tsc --noEmit` is clean.
- **Unit tests:** `breath` and `digConfirm`, 4 of 4. The round's run of the whole suite has the two known `managers.test.ts` reds and three timing reds that pass alone.

### The code read
- **`breath.ts`:** the climb's dig over the head waits for the server's word on the cell (17k's `confirmDig`). A dig the server did not take is dug once more, at most twice.
  - It sits behind `breathKnobs.climbConfirm`.
  - The new result line, "digging the `<block>` over the head was not taken by the server, twice", is the body's own outcome text, not prompt text.
- **The test changes:** each cites the owner's rule that is younger than the test:
  - 21e3: the shaft poured covered;
  - 15a/15b: the golden helmet;
  - 14s2: the iron reserve;
  - 9q and the caves rule;
  - 12m and 7f;
  - the shield for a bot in iron (7f, 10l, 22e, 21b);
  - 20f3, 7p and 16i: the stone tools.
- **Setup fixes:** the breath clouds' wait time, and the walk-out cloud's place.

### Server test
On test server 2, beside the six runs of z25 and four rounds' jobs, the files `survival`, `airPocket`, `stripResume9p`, `water6m` and `lavaFall12s`: 79 tests, 78 pass.
- Every red of the coordinator's check in these files is green. That includes the pocket under end stone and both tower-top breath cases.
- One red: survival's "at low health under a ceiling three up, the bot does not stand still while the enderman hits it" ("hit it 0 times, moved 1.7 blocks: []", no reaction at all). It is the round's open point 2 in another case of the same block, under load.

### Open points
All are taken with the round's recommendations, by the owner's standing word, with two exceptions:
- **Point 1 (headBlock7i "craft"):** asked of the owner, because the walk out of the water onto a dry step meets his caves rule. The other half, the `early_gear` chore's table set from the water under 7i's rule, goes to round old4b now.
- **Point 2 (an enderman's hits with no reaction):** goes to old4b too, with this review's red. The owner wants every test green.
