# iron1: the iron reserve topped up once before the lava search; no iron at the Nether's gate; 4 more at the first mining

Round of 2026-12-16, on `main` at 122b51a4 (worktree `.worktrees/iron1`, branch `iron1`), while the owner's paid run pc4-02
played on test server 2: its trace was not touched, and the traces of pc4-04 and pc4-06 were only read.

## 1. The owner's word

2026-12-16, in full: "yes, reserve before the lava search. also there should then be no gate at the nether portal any
more. he should just gather the reserves together before that and enter the nether with what's left. also, at the
beginning where he collects a lot of iron for the first time, just raise the amount by 4, so that he has a bit more right
at the beginning. only if he then has fewer than 10 before the lava search should he top up again, but then just go
through".

Three changes, read so: (1) before the lava search, once, a bot with fewer than 10 iron tops it up to 10 and then goes on
("just go through": nothing asks for the iron again); (2) the Nether's gate asks for no iron any more (14s3's iron part goes;
the rest of the gate stays); (3) the first big mining of iron takes 4 more.

## 2. The case

Two PC runs of pc4-tobycm10 (`z1-complete-minecraft`, 2026-12-16, line 122b51a4, vanilla perception,
`runs/pc4-tobycm10/pc4-04/` and `pc4-06/`), read from their traces' `state`, `brain_tool`, `strip_mine` and `reaction_start`
records. Both made the kit at the first mining, spent the reserve on the way to the lava, lit a cast portal with 0 ingots,
were held at 14s3's gate (the reserve's 10 ingots), went back up for iron and were not in the Nether when the two-hour rule
stopped them at 120 min.

**pc4-06:**

| min | what |
| --- | --- |
| 13.1, 20.9 | the first strip mines: "iron: 26 asked; on till 46 raw iron are carried" (14s2's floor: kit 34, sword 2, reserve 10) |
| 36.2 | 39 raw iron carried; the model smelts 39 at 42.9 |
| 43.1 to 43.5 | the kit: the body's early_gear makes a shield, a pickaxe, the chestplate and the boots, the model's program the rest and an iron sword; 3 ingots left at 43.6 |
| 58.9 | the lava search's first call: `mc.digDown(-54)` from y 27 with 3 ingots and 0 raw iron (the iron set worn, 3 shields, an iron pickaxe and sword, a water bucket, a flint and steel) |
| 61.9, 65.0 | `mc.digDown(-54)` again; at y -54 at 67.2 |
| 67.4 | early_gear makes a spare iron pickaxe of the last 3 ingots: 0 ingots from 67.5 |
| 67.4 to 85.5 | `mc.castPortal()` six times, then `mc.stripMine({ want: { lava: true } })` finds a lake at 85.5 |
| 86.6 | the portal lit; the PORTAL line: "you have no iron ingots for new pickaxes and a sword: the body does not go into the Nether without the full set"; 2 raw iron carried |
| 87.4, 90.3 | the reflex `out_of_portal` steps the bot out of the portal twice ("without the full set: no iron ingots for new pickaxes and a sword"); 25 records name the iron in all |
| 91.8 | `mc.stripMine({ want: { iron: 10 } })` ("on till 13"): back up for iron, at it from 103 to 110 min; not in the Nether by 120 min |

**pc4-04:**

| min | what |
| --- | --- |
| 23.8 | the first strip mine (want 46 on the floor) |
| 39.5 | 35 raw iron and 5 ingots |
| 45.4 to 45.6 | the kit: 21, then 13, then 9 ingots; 7 at 48.4 |
| 55.8 | the lava search's first call: `mc.digDown(-54)` with 7 ingots (the iron set worn, one shield, an iron pickaxe and sword, a bucket and a water bucket) |
| 59.4 to 66.4 | `mc.exploreCave({ want: { lava: true } })` ("no cave in sight"), `mc.stripMine({ want: { lava: true } })` twice |
| 63.7, 70.1, 72.7 | 5, 2, 0 ingots (shields: 5 at 84.7; the inventory full at 70.8 to 73.6) |
| 84.7, 85.2 | `mc.castPortal()`, lit; the PORTAL line names "no iron ingots for new pickaxes and a sword" (one record) |
| 94.5 | `mc.stripMine({ want: { iron: 10 } })`: back up for iron; 10 ingots at 104.3; not in the Nether by 120 min |

So each run spent the last 33 to 35 minutes before the two-hour stop, from its lit portal on, on the 10 ingots and the way
up to y 16 and back. Where the reserve went is not this round's (the model's extra shields, a second bucket, the body's spare
iron pickaxe: open points).

## 3. The changes

All in `src/body`, each with a knob of `iron1Knobs` (`ironReserve.ts`); `IRON1=off` gives the line for all three.

### 3.1 4 more at the first mining (`iron1Knobs.more`)

`ironBudget.ts` `ironWantFloor` (14s2's floor of every `mc.stripMine` with iron wanted) adds `firstMiningMore(all)`:
`IRON1_MORE` (4) while a piece of the set's armour is still to make, else 0. A fresh start: kit 34 (armour 24, 3 shields,
a bucket 3, a flint and steel 1, the iron pickaxe 3) + the sword's 2 + the reserve's 10 = 46 on the line, **50** with the fix
(not "46 instead of 42": the brief's first numbers were wrong, and the coordinator corrected them).

**How "first" is decided** (`armourToMake`): a helmet, chestplate, leggings or boots of iron, diamond or netherite (worn or
carried, as `kitNeeds` counts them) is missing. The armour is 24 of the kit's 34 and made once a life, so the first mining is
the mining before it. Not chosen: `kitNeeds(all).iron > 0`, which counts the shields to 3 too, so a broken or given-away
shield would bring the 4 back long after the first mining. A death that took the armour makes the next mining a first one
again (the owner's rule: a respawn is a fresh start). `IRON_RESERVE` stays 10. The strip mine's note says it, so that the
words add up to the number: "on till 50 raw iron are carried: the kit's iron still to make, 4 more at this first mining and
the 10 ingots kept for new pickaxes and a sword, less the ingots carried" (`stripMine.ts` `floorWords`).

The cook watcher's smelt (`ironToSmelt`) and the room's reserves (`roomReserves.ts`) are not given the 4: they stay raw
iron until the reserve's ingots are spent (then `ironToSmelt` smelts them as the reserve's). Narrow on purpose (open point).

### 3.2 The top-up before the lava search (`iron1Knobs.topUp`, new `ironTopUp.ts`)

**How "before the lava search" is decided.** The model's first call (`api.ts`, so a body's own call never starts it) of:
`mc.stripMine` with `want.lava`, `mc.exploreCave` with `want.lava`, `mc.castPortal()`, or `mc.digDown(y)` with y below the
iron's band (-24: `caves.ts` `BANDS.iron.low`), in the overworld. The last is the packs' "mc.digDown(-54), then
mc.castPortal()" (`packs/obsidian.md`), and both runs began their lava search so; it is the last place on the way down where
iron is mined well (at y -54 iron is the small blobs only).

**What it does** (`topUpBeforeLava`), once a bot: with fewer than `IRON_RESERVE` iron carried (ingots, raw iron and iron ore
together: the body smelts the raw), it runs the strip mine's own iron mining first, `mc.stripMine({ want: { iron: 10 - ingots
} })` as bound for the model (the site rule, the cave guard; its level y 16; 14s2's floor applies as to every iron mining, so
a kit part still short is mined too), then the call goes on as asked. Its words to the model are the reflex event
`iron_reserve`; the trace has `strip_mine` lines beginning "iron1:".

**When it is not asked** (`topUpPlan`, pure): the knob off; not an End run (iron1b, section 8: not marked); done before; not in the overworld; after the bot's first way into
the Nether (`netherEnteredOf`: marked, the top-up is the way to the first portal's); a piece of the set's armour still to make
(the first mining's floor mines the reserve with the kit; not marked); 10 or more carried (marked: the check is made once, at
the lava search's first call); less than 120 s of the calling program's time to give it (not marked: the next call).

**"Just go through":** the mark is set when the top-up's strip mine ended by itself (returned or failed) or when the check found
10 or more. A top-up cut from outside (a reflex, a stop, a death, the program's limit) is no try: the next lava call goes on
with it (the strip mine remembers its tunnel), at most 3 starts. Nothing else asks for the iron again.

**Time.** The body does not move a program's time limit, so the program's end is noted at its start (`calls.ts`
`noteProgram(bot, code, ends)`, `programTimeLeft`; `body.ts` passes `Date.now() + timeoutMs`). The top-up gets the time left
less 60 s, at most 300 s (the strip mine's own call). After it `mc.castPortal` and `mc.exploreCave` get their `maxSeconds`
fitted to the time left less 15 s (`fitSeconds`), `mc.stripMine` for lava too and with `fresh: true` (its own stair down from
where the iron's tunnel left the bot, not on in the iron's tunnel at y 16), and `mc.digDown` goes on from where it is.

### 3.3 No iron at the Nether's gate (`iron1Knobs.noGate`)

`ironReserve.ts` `ironGateOf()` is 0 with the knob on. 14s3's iron part of `netherKitCheck` then adds nothing: no
`missing_kit` for iron at `mc.enterPortal`, no `out_of_portal` step for it, no iron in the PORTAL line, and `iron.short` is 0
for `deathWatch.ts` and `render.ts`, whose lines are then as without the gate. The rest of the gate is unchanged (armour,
sword, pickaxe, shield, food, boat). The gate's iron could be taken out alone: it is one block of `netherKitCheck` behind
`ironGateOf`.

**Where the reserve's number is still used** (unchanged): the strip mine's floor (14s2), the cook watcher's smelt
(`ironToSmelt`, 16b), the spare pickaxe's hold-back (`earlyGear.ts` `sparePickaxePlan`), the room's reserves
(`roomReserves.ts`), `pickaxePlan.ts` `COBBLE_IRON_ENOUGH` (20d2), and now the top-up.

## 4. Model-facing lines changed

- New: the reflex event `iron_reserve`, "before the lava search (mc.digDown), once in the run: 3 iron carried (ingots and raw),
  under the reserve's 10 for new pickaxes and a sword; the rest mined first, mc.stripMine({ want: { iron: 7 } }) at its level,
  in N s: M carried now (`<the strip mine's stop>`). The lava search goes on; the iron is not asked for again in this run."
- Changed: the strip mine's floor note at the first mining adds ", 4 more at this first mining" (and its number is 4 higher).
- Gone (knob on): the gate's iron words, "no iron ingots for new pickaxes and a sword" / "only N of 10 iron ingots ..." with
  their "Make first: ... mc.stripMine ... mc.smelt ..." in `missing_kit`, the PORTAL line and `out_of_portal`.
- Not changed: the packs and the prompt never named the gate's iron (read: `packs/nether.md`, `packs/obsidian.md`,
  `apiReference.ts`). No eval run was made (none allowed in this round): what the model does with the event is not seen.

## 5. Tests and measurements

**Unit tests** (`src/body/iron1.test.ts`, 11 tests, on the two runs' inventories): the first mining's floor 46 on the line and
50 with the fix for pc4-06's and pc4-04's first strip mines, the note's words; "first" by the armour (a piece short, diamond
counted, a golden helmet not); after the kit the floor as the line's (pc4-06 at 58.9 min: 7; pc4-04 at 55.8: 5, two shields'
iron and the reserve's 3); the top-up's plan for pc4-06's 3 ingots (want 7, 300 s) and pc4-04's 7 (want 3), none on the line,
and each reason not to (done, the Nether, after the Nether, the armour to make, 10 carried counting raw, too little time); the
fitted seconds; the entries; the gate with pc4-06's and pc4-04's kits at their lit portals: refused on the line ("no iron
ingots for new pickaxes and a sword", short 10), in with the fix, the rest of the gate still refusing a kit with no shield
and no boat; the action once (the strip mine asked `{ want: { iron: 7 }, maxSeconds: 300 }`, the event's words, nothing the
second time), a cut from outside no try, a failed strip mine the answer, the line nothing, the Nether marking it.

The 14s2, 14s3 and 16b unit tests are pinned on the line's knobs and pass as before (19 tests). The other touched files
(cook, food8z, foodAhead19j, goldHelmet11s, ironArmour7p, ironHelmet7v, ironReserve14s, ironSword12x, netherFirstFood19j2,
netherKit, want1, blackstonePick25b2, stripPlan, apiReference, brain/deathWatch): 162 tests, all pass.

**Server test** (`src/body/iron1.itest.ts`, `npm run test:file`, test server 1 made for it, one rep of each arm; pc4-06's kit
at its lava search with 3 ingots, in 14s3's built rock at y 16 with 4 veins of 5 iron ore east, real ground under y 9):

| case | arm | seconds | iron before, after | end | the event |
| --- | --- | --- | --- | --- | --- |
| `mc.stripMine({ want: { lava: true }, maxSeconds: 30 })` | line | 68 | 3, 3 | the stair at y -4, its time out | none |
| | fix | 86 | 3, 13 (10 raw) | the top-up 59 s ("found: all of it is carried"), then the lava's own stair at y 6, its time out | `iron_reserve` |
| `mc.digDown(-54)` | line | 193 | 3, 3 | y -40, "digging deepslate did not finish within 6 s" | none |
| | fix | 167 | 3, 13 (10 raw) | the top-up 62 s, then the stair on down to y -13, the same error | `iron_reserve` |
| `mc.enterPortal()`, 0 ingots | line | 1 | | `missing_kit`: "no iron ingots for new pickaxes and a sword. Make first: 10 iron ingots ..." | |
| | fix | 9 | | in the Nether | |

So the reserve costs about a minute at y 16 where the veins are near (two veins of 5 met the want of 7), and the call goes on
after it. The stair's error in both dig arms is the line's own: pc4-06's `mc.digDown(-54)` calls at 58.9 and 61.9 min ended
the same way ("digging stone / deepslate did not finish within 6 s"); not this round's (open point).

`netherGate14s3.itest.ts` with its knobs pinned (`GATE14S3=gate`, one rep): the line in, the fix refused with 14s3's words, as
before. `ironMine14s2.itest.ts` was not run: with veins of 5 the floor's 46 and 50 both take 10 of its 11 veins (50 raw iron),
so its numbers do not tell them apart.

`npm run typecheck`: clean. `npm test` (once, under the coordinator's lock 16, `--test-concurrency=2`): 6196 tests, 6187 pass, 4 fail: `managers.test` twice (known on Windows),
`lavaHandover10z` (known under load; passes alone) and this round's own `iron1.test.ts` "the top-up acts once", a slip of the
test's clock under load (the program noted with 360 s left gave the top-up 299 s, not 300): it now notes 400 s and passes
alone with the other two files.

## 6. What else the changes touch

- The eval scenarios that give 10 or 13 iron ingots for 14s3's gate (`n0-enter-nether`, `k5-blaze-rods-and-back` and the
  three like it): the iron stays (the reserve carried in); a comment says the gate no longer asks for it. With 10 or more the
  top-up does not run there. Since iron1b only a task the brain marks as an End run (its goal names the dragon) tops up: a
  short scenario of the cast or the Nether is no End run and never does.
- A diamond descent (`mc.digDown(-58)`) before the lava search is an entry too: the top-up then comes there, once, still before
  the first portal.
- The server tests that measure the cast, the lava's lakes and a stair at a dungeon set `iron1Knobs.topUp = false` (as
  14s3's tests set the gate off): `castHelper18i`, `castMountain14b`, `castPour12u`, `castReal13m`, `lakeWant11z`,
  `zombieDungeon8p`. The 14s2, 14s3 and 16b tests are pinned on the line's knobs (`netherGate14s3.test.ts` and `.itest.ts`,
  `ironReserve14s2.test.ts`, `ironReserve16b.test.ts`).
- A deep first entry (the bot already below y -24 at its first lava call, e.g. a `mc.castPortal()` at y -54 before any
  descent) climbs to y 16 by the strip mine's own walk first: a minute or two more, once.

## 7. Open points

- What the model does with the event `iron_reserve` and with a top-up that takes most of its program: not seen with a model.
- The digDown entry gives the stair only the time left after the top-up (60 s of a 360 s program): the stair may be cut by the
  program's limit and called again.
- The 4 more stay raw iron while the reserve's ingots are in hand (the cook watcher smelts to the reserve); they are smelted
  when the ingots fall under it. Whether they should be ingots at once is the owner's.
- Where the reserve went in pc4-04 and pc4-06 (the model's extra shields, a second bucket, the body's spare iron pickaxe at
  67.4 min in pc4-06) and `mc.digDown` making a spare: not this round's.
- A top-up at the strip mine's level from a place where the strip mine finds no iron in its 300 s marks the reserve done with
  less: the bot then goes in with what is left, by the owner's "just go through".

## 8. iron1b: the top-up only in an End run

The owner's word of 2026-12-16 (translated from German), after the round: the top-up before the lava search applies only in
End runs (`isEndRun(bot)`, `bowLock.ts`). There it stays exactly as built: `mc.castPortal`, `mc.stripMine` and
`mc.exploreCave` with lava wanted, and `mc.digDown` below y -24. In ordinary tasks (`npm run agent`, anything where `isEndRun`
is false) there is never a top-up. Changes 2 (no iron at the gate) and 3 (4 more at the first mining) are not touched.

**The change.** `TopUpView` has `endRun`, read from `isEndRun(bot)` (set by the brain at a task's start when the goal names
the dragon, `brain/endRun.ts`, and by tests). `topUpPlan` skips with "not an End run" right after the knob and marks nothing,
so a bot whose End run is set later still gets its one top-up. Such a skip writes no trace line (every lava call of an
ordinary task would). `ironTopUp.ts`, its header and `iron1Knobs`' words, the comment in `api.ts` and the row in `AGENTS.md`
say it.

**Tests.** `iron1.test.ts`, 13 tests: the plan with no End run for pc4-06's 3 ingots and pc4-04's 7 ("not an End run", no
mark); with no End run `topUpBeforeLava` at each of the four entries (`mc.castPortal`, `mc.stripMine`, `mc.exploreCave`,
`mc.digDown`) mines nothing, says nothing, marks nothing and writes no trace line; the End run set after that, the next entry
mines the one top-up; the End-run plan as built (want 7, 300 s). The action tests' fake bot is an End run unless said.
`iron1.itest.ts` sets the End run for the strip and dig cases (it set none before, so its fix arms would have found no
top-up), resets it before each test (the gate's food asks 40 meals on an End run's first way in, 19j), and has a third arm
for the strip case, "ordinary": the fix's knobs and no End run. Rerun once with `npm run test:file` (test server 2, made for it): 7 of 7
pass. Strip as an End run: line 68 s, iron 3 to 3; fix 85 s, 3 to 13 (the top-up 58 s); "ordinary" (the fix's knobs, no End
run) 72 s, 3 to 3, no event, the lava's stair to y -14. Dig as an End run: line 199 s, 3 to 3, y -50; fix 169 s, 3 to 13, y
-13 (both with the line's "digging deepslate did not finish within 6 s"). The gate: line `missing_kit`, fix in the Nether.
`npm run typecheck`: clean. `npm test` was not run again: only the iron1 files changed, beside comments in `ironReserve.ts`
and `api.ts` and the row of `AGENTS.md` (`guide.test.ts` and `setupSkill.test.ts` pass with it).
