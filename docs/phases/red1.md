# Round red1: two server tests red on main (gatherFood's "the target met", earlyGear7f's skeleton measure)

Branch `rework/phase-red1` from `main` at `346432df`. Worktree `.worktrees/red1` (`.env` copied, `node_modules` a junction).
Pool server 8, every server job under `tools/coordinator/lockrun.ts 8 "red1 ..."`, one at a time (two at most before the
coordinator's memory note). The bisect's steps each in a detached worktree of their own,
`.worktrees/red1-bisect-<n>` (the junction made with `mklink /J`, `.env` copied), removed after each step (the junction first
with `cmd /c rmdir`, then `git worktree remove`). No eval run, no model call, no world read. A test-only round: no file of the
body or the brain is changed. Scratch, not committed: the session scratchpad's `red1/` (`bisect-step.sh`, `line.txt` the first
parent line, every job's log, `boot.py` and `boot2.py` the threshold's bootstrap).

Files: `src/body/gatherFood.itest.ts` (the case carries the call's default target), `src/body/earlyGear7f.itest.ts` (the
skeleton measure's threshold, its default reps and the reflexes' end words per rep), this record.

**In short.**

- gatherFood's case was stale, not the body. It is red on the line since `9a8337a0` (2026-11-22, a direct commit on the
  line: "Food: gatherFood's target 64 at the first gathering", the owner's word of 2026-11-22). The case carried 40 cooked
  beef and called `mc.gatherFood()` with the default target; since that commit the default is 64 (`GATHER_MEALS`), so the call
  could never stop at "target" and hunted on to the program's 120 s. 9b's record had said so (its point 8). The case now
  carries `GATHER_MEALS` cooked beef: 3 of 3 alone, the whole file 13 of 13.
- earlyGear7f's measure is not a body fault and not bows1's. Its skeleton has had its bow since 7f (the summon's own
  `equipment:{mainhand:...}`; bows1 did not touch the file). 7f's "at most half" fit 7f's shield side, which stood behind the
  guard's shield for the 30 s (0, 0 and 0 lost). Since 8v the owner's block-and-kill cycle goes at the skeleton with the shield
  down for the kill. Over 16 reps a side on main the shield side lost 0.45 of what the bare side lost (35 against 77.5),
  close to the half. With 3 reps a side, "at most half" is red about 40 % of the time: the bare side takes 1 or 2 arrows, the
  shield side 0 to 2. Set by the measure: 6 reps a side by default, the shield side at most 0.8 of the bare side's. That is
  red 2 % of the time on the line's behaviour (bootstrap of the 16 reps), and a shield worth nothing is caught 88 % of the
  time. Under 3 reps a side the losses are printed, not judged.

## The owner's word (2026-12-05, question 128)

One round: find the merge since which `gatherFood` is red and repair it narrowly; measure the skeleton threshold anew.

- `gatherFood.itest.ts`, "the owner's word: the target met, the chickens in sight are killed all the same and their feathers
  picked up", runs into the program's 120 s. It is red on main, also with `LEG_LOGS_EVERYWHERE=off`. Bisect over main's
  first-parent line, that case only, under the lock on server 8. Then find the cause and fix it narrowly: the body behind a
  knob if the body regressed; if the test is stale against an intended change, bring the test up to date and say which change
  and why. His rules: `feedback-bow-arrows-chickens.md` (chickens always killed), `feedback-food-by-gap.md`.
- `earlyGear7f.itest.ts`, "the shield's side loses much less": bare 14 lost, shield 8.5 (20f3's review), and the margin is not
  met. Check whether bows1 armed its skeletons and whether the measure's premise still holds. Measure it with enough reps (6
  an arm at least), then set the test's threshold by the measure, or report what is wrong in the body.

## 1. gatherFood: the bisect

The case alone (`--test-name-pattern=chickens in sight are killed`), each step on server 8 under its lock, in a detached tree
at the step's commit with that commit's own test file (the file changed in the window only in 6u, 11l and bows1, never this
case). The line is `git rev-list --first-parent b820c114..346432df`, 652 commits. A README or DEVELOPMENT.md commit carries
the code of the merge just before it. "Case" is the call's time as the test prints it; "wall" includes the wait for the lock.

| Step | Commit | First-parent index | What | Case | Time (case) | Wall |
| --- | --- | --- | --- | --- | --- | --- |
| main | `346432df` | 652 | DEVELOPMENT.md: 19d4 (main, 2026-12-05) | **fail** (`timeout`) | 120.0 s | 135 s |
| 0 | `b820c114` | 0 | Merge 7o (2026-11-22) | pass, "target" | 6.4 s | 17 s |
| 1 | `8901f0fb` | 326 | DEVELOPMENT.md: 12v and 13n2 (11-29) | **fail** | 120.0 s | 132 s |
| 2 | `b30280db` | 163 | README: 10l2 (11-25) | **fail** | 120.0 s | 131 s |
| 3 | `33c48c7a` | 81 | README: 9d (11-24) | **fail** | 120.0 s | 132 s |
| 4 | `602aaeb7` | 40 | Merge 8j (11-23) | **fail** | 120.0 s | 132 s |
| 5 | `d94cf00f` | 20 | README: 8d (11-22) | **fail** | 120.0 s | 131 s |
| 6 | `47b9176d` | 10 | Merge 7q (11-22) | pass, "target" | 7.0 s | 19 s |
| 7 | `2129a8e6` | 15 | README: 7x (11-22) | **fail** | 120.0 s | 132 s |
| 8 | `9a8337a0` | 12 | Food: gatherFood's target 64 (11-22) | **fail** | 120.0 s | 132 s |
| 9 | `cf99c5d9` | 11 | README: 7q (11-22) | pass, "target" | 7.7 s | 21 s |
| 10, again | `9a8337a0` | 12 | (the coordinator's word: a red step under load once more) | **fail** | 120.0 s | 840 s |
| 11, again | `cf99c5d9` | 11 | (its good neighbour once more) | pass, "target" | 7.2 s | 321 s |

**The first bad commit is `9a8337a0`**, a direct commit on the line, not a merge: "Food: gatherFood's target 64 at the first
gathering (a stock for the whole run: the Nether's rods and pearls, the stronghold, the End), the gate stays 16". It records
the owner's word of 2026-11-22: `GATHER_STOCK` 32 to 56, `GATHER_MEALS` 40 to 64. The red is steady: every
step from it on timed out at 120 s, and every step before it passed in 6 to 8 s.

## 2. gatherFood: the cause

The case gives the bot 40 cooked beef (40 meals) and two chickens 6 and 9 blocks off, then calls `mc.gatherFood({})`, the
default target. `judgeGather` stops at "target" when the meals reach the target (`gatherFood.ts`). The call's last hunt
(`huntChickens`, the owner's "a call that ends at its target still takes the chickens in sight") comes after the loop.

- Before `9a8337a0` the default was `GATHER_MEALS` 40: the call stopped at "target" on its first step, took both chickens and
  returned in 6 to 8 s.
- From `9a8337a0` on the default is 64. Against 40 meals the call could never stop at "target". It hunted and walked its legs
  in the barrier field until the program's 120 s, so `status` was `timeout` and the result never came.

That is an intended change (the owner's 64 at the first gathering) against a test written for the old default, so the test
is stale. The body keeps the owner's chicken rule: on the updated case it killed both chickens and picked up their meat and
feathers each time (below). 9b's record (point 8, 2026-11-24) had diagnosed it so; the case has been listed as "the known
one" since 8j (8j, 8z, 9b, 10g, 10j, 10q, 13y, 14h, 14i, 17d, 20g2, 20f3). `LEG_LOGS_EVERYWHERE` plays no part: 20f3 is 13
days later than the first red.

## 3. gatherFood: the change

`src/body/gatherFood.itest.ts`, the case only: it gives `GATHER_MEALS` cooked beef (imported from `netherKit.ts`, 64 today)
instead of 40 and asserts `meals >= GATHER_MEALS`. It still calls `mc.gatherFood()` with no target: the model's usual call,
and a test that follows the default if the owner moves it again. The rest of the case is unchanged: "target", both chickens
killed, their meat picked up. 9b had suggested `gather({ meals: 40 })`; the default call keeps the case on what the model
calls. No knob: no behaviour changed.

| Run (server 8) | Line (the old case, main `346432df`) | Fix (the case carries 64) |
| --- | --- | --- |
| The case alone | 0 of 1 (timeout at 120 s), and every bisect step from `9a8337a0` on (8 of 8 red) | **3 of 3**: "target" at 64 meals in 8.2, 7.0 and 7.6 s; "killed 2 chickens, picked up 3 / 1 / 3 feather, 2 chicken" |
| The whole file (13 cases) | 12 of 13 in every record since 8j | **13 of 13** (747 s) |

## 4. earlyGear7f: bows1 and the premise

**bows1 did not change this file, and its skeleton was armed all along.** The A/B summons its skeleton with
`{PersistenceRequired:1b,equipment:{mainhand:{id:"minecraft:bow",count:1}}}` since 7f. That is the 1.21.5 form that bows1's
`spawnHand` writes too, so the skeleton has always had its bow. bows1's 16 drills were the ones whose summons with NBT gave
no hand. The measure shows the bow: the bare side's defend always starts "attacked by skeleton from 7.5 to 12.5 blocks" (an
arrow from afar), and with the cycle off the guard raised the shield 8 to 10 times a rep at "skeleton drawing at the bot".

**The premise moved with 8v (2026-11-24).** 7f measured the shield side with no cycle: the guard held the shield up at each
draw for the 30 s, the skeleton lived, and the shield side lost 0, 0 and 0 against the bare side's 6, 5 and 6.5. 8v (the
owner's word of 2026-11-23: "keep the shield up until an arrow hits, then sprint at one skeleton and kill it") made the shield
side go at the skeleton with the sword and the shield down (`shooterFight.ts`, `shooterKnobs.fight`). Each of its 16 reps on
main started `fight_shooters`, and the skeleton died in 16 of 16 at a cost of 0 to 2 arrows, taken in the kill phase.
`SKELETON_FIGHT=off` gives the line before 8v: the guard alone, 8 to 10 raises a rep, the shield's wear 8 to 20 a rep (2 to 5
arrows blocked), and the skeleton alive at 30 s in 5 of 6. The bare side, as ever: one arrow, the defend's chase, often a
second arrow on the way, the skeleton killed.

So the shield side now loses a little under half of what the bare side loses on average. That is close to 7f's "at most
half", and a 3-rep sum crosses it often. With the cycle off the share is about the same (0.41 over 6 reps): the guard alone
lets an arrow through in 2 of 6 reps (open point 2) and leaves the skeleton alive. What the cycle changed is the kill (16 of
16 against 1 of 6), not the share lost. 7f's 0, 0 and 0 over 3 reps did not show this spread. 14s2's review already found it red (shield 9 against 17.5, the line 8.5 against 15),
10t's 5 of 6 the same, and 20f3's 8.5 against 14.

## 5. earlyGear7f: the measure (server 8, main `346432df`; the fix's arm is the same code)

| Arm | Reps a side | Bare: lost per rep (sum), hits | Shield: lost per rep (sum), hits, wear | Shield / bare | Skeleton killed (bare, shield) |
| --- | --- | --- | --- | --- | --- |
| cycle on (the line), batch a | 8 | 5.5, 6, 6, 6, 6, 6.5, 6, 5.5 (47.5), 16 | 0, 3.5, 0, 2.5, 3, 5.5, 2.5, 3 (20), 7, wear 0 | 0.42 | 8, 8 |
| cycle on, batch b | 8 | 6.5, 3, 2.5, 3, 3, 3, 3, 6 (30), 10 | 0, 0, 3, 3, 3, 0, 3, 3 (15), 5, wear 4 | 0.50 | 8, 8 |
| **cycle on, both** | **16** | **77.5 (4.8 a rep), 26 hits** | **35 (2.2 a rep), 12 hits** | **0.45** | 16, 16 |
| `SKELETON_FIGHT=off` (before 8v) | 6 | 6, 3, 3, 3, 0, 5.5 (20.5), 7 | 0, 0, 3, 0, 0, 5.5 (8.5), 3, wear 84 | 0.41 | 4, 1 |
| the fix's whole file at its new default | 6 | 6, 6, 6, 3, 6, 5 (32), 11 | 3, 3, 3, 3, 3, 3 (18), 6, wear 4 | 0.56 | 6, 6 |

No death in any rep. In the fix's run the new end words show each shield rep as one round of the cycle: the block phase
ended at "1 arrow came" in 5 reps and "quiet" in 1, then the one hit in the kill phase ("hit 1 times"). The shield side's wear: an arrow under 3 damage wears no shield (vanilla's blocking; easy's skeleton
arrow is 2 to 3), as `shooterFight.ts` notes.

**The threshold by the measure.** I bootstrapped the 16 reps a side (`boot2.py`, 100,000 draws). For each setting below: how
often the line's behaviour is red ("false red"), and how often a shield side that loses like the bare side is caught:

| Reps a side | "At most half" (7f): false red | 0.8: false red | 0.8: a shield worth nothing caught |
| --- | --- | --- | --- |
| 1 | 39 % | 30 % | 77 % |
| 2 | 41 % | 11 % | 71 % |
| 3 (7f's default) | 40 % | 5.7 % | 79 % |
| 6 | 37 % | 1.9 % | 88 % |

So `EG7F_REPS` now defaults to 6 (the brief's 6 an arm) and the shield side may lose at most 0.8 of the bare side's
(`AB_SHARE`). Under 3 reps a side (`AB_JUDGED_FROM`) the sums are printed, not judged: the coordinator's quick
`EG7F_REPS=1` runs would be red 30 % of the time. The test's name is now "the shield's side loses less" ("much less" no
longer holds since 8v). Each rep now also prints the reflexes' end words (`ended`), with the cycle's rounds and how each
block phase ended. The case's time bound grows with the reps as before.

## 6. Checks

- `npx tsc --noEmit` clean (after each test edit).
- The unit suite once at the end, `npx tsx --test --test-concurrency=1 "src/**/*.test.ts"`, on the branch: 4,088 of 4,090
  passed, 2 skipped, 0 failed (37.0 min under the host's load). That is main `346432df`'s own count; no unit-loaded file is
  touched.
- Server, on the fix (server 8): `gatherFood.itest.ts` 13 of 13; the case alone 3 of 3. `earlyGear7f.itest.ts` whole at its
  new default 5 of 6: the measure green (18 against 32, 0.56). Red: the leather case "z1o-s1's inventory at 14.4 min ... the
  table taken back" (2 tables, not 1). This case is untouched by the round. Alone (`EG7F=leather`) it went 3 of 3 right after
  (both leather cases each time). Open point 3 says what happened.

## 7. Open points and questions for the owner

1. **The threshold is the owner's to confirm.** The shield side, by his block-and-kill cycle, loses about 0.45 of what the
   bare side loses against one skeleton at 10 (2.2 against 4.8 health a rep), and it kills the skeleton every time.
   Recommendation: keep the cycle; the measure's bar at 0.8 over 6 reps a side, as built.
2. **The line's guard with the cycle off lets an arrow through now and then.** "shield raised 1.3 to 1.4 s, 0 projectiles
   came at it, 1 bows drawn at it, 2.5 to 3 health lost" in 2 of 6 reps. It is the knob-off path only (the default is the
   cycle), so it is noted here, not changed.
3. **A second crafting table in the leather case (seen once, under load).** In the whole-file run the tunic's craft dug its
   table up, but the drop lay a block off "not picked up yet". The spare pickaxe's craft right after it then found "no
   crafting table near" and made a new one of 4 planks. Both were picked up later: 2 tables. Alone the case went 3 of 3.
   The drop on the ground is no "table a cut left standing" for 19g5's fetch. For the coordinator: whether the body's next
   craft should wait for or fetch the table's own drop (the owner's table rule of 19g4: a new table only when a craft needs
   one). Not this round's, not changed.
4. Questions for the owner: none beyond point 1. The gatherFood change follows his own word of 2026-11-22 (the target 64);
   his chicken rule holds on the updated case.

## The coordinator's review

The review ran on `main`'s code with 19h4, 20d3, 19g6 and 20f4 merged (the review tree `ff65d0e3`, equal to `main` outside
`docs/`) with 19d5, this branch and bows2 stacked (`--no-ff`) in a detached review tree. This branch merged without a conflict
(bows2 above it touches `gatherFood.itest.ts` and `earlyGear7f.itest.ts`' summons too: merged without a conflict).

- `npx tsc --noEmit` clean on the stacked tree; no unit-loaded file is touched.
- The unit suite on the stacked tree (`--test-concurrency=1`): 4,139 of 4,141 passed, 2 skipped, none failed (39.1 min, the three rounds together, with the other rounds running beside it).
- On the stacked tree (server 5, 1 run each, with bows2's armed summons and 19g6's table rule in): `gatherFood.itest.ts` 13 of
  13 (the "target met" case green again); `earlyGear7f.itest.ts` 6 of 6 at its new defaults: the skeleton measure bare lost
  5.5, 3, 5.5, 6.5, 6, 5.5 (32), the shield side 0, 0, 3.5, 3, 3, 3 (12.5), 0.39 of the bare side against the bar of 0.8, no
  death, the skeleton killed every rep; the leather case's table set down and taken back (one table, the record's open point 3
  not seen this time).
- Model-facing words: none (tests only).
- The owner's question 1 (the 0.8 bar) is put to him (with the recommendation to keep it); open point 3 (a table's drop on the
  ground and the next craft) goes to him with the table rule's questions.
- Merged.
