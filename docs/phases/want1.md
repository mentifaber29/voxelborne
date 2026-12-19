# want1: the raw iron the body smelted in the model's blind spot counts for mc.stripMine (and the armour, the night)

Round of 2026-12-16, from the owner's two questions after watching the recording of tobycm9's run 13 (the batch's run that
killed the dragon). On `main` at 472524dd, in the shared checkout beside other sessions' work (near1). No commit of anything
but this round's files and hunks.

The owner's questions (German, 2026-12-16), in short:

1. After `mc.castPortal` the bot was 7 iron short of its Nether reserve and dug down again, as intended; but it found iron
   again and again, well over 7, and kept searching. What kept it going, where the 7 came from, and whether the model or the
   code knew when it had enough.
2. Early in the run: does the bot gather all the iron before it makes armour, or does it make and wear each piece as soon as it
   has the iron? In the second or third night it stood on the surface and waited out the night, not dug in, though the owner
   thinks it had the iron for full armour.

Files: `src/body/smeltWindow.ts` (new: `smeltWindowKnobs`, `noteBodySmelt`, `unseenSmelt`, `smeltedUnseen`),
`src/body/craftWindow.ts` (`viewAtOf`), `src/body/cook.ts` (the body's raw iron into and back out of its furnace noted),
`src/body/stripMine.ts` (`withUnseenSmelt`, its line in the result's `met`, the call back at once when nothing is short), the
unit tests `src/body/want1.test.ts` (new), the server test `src/body/want1.itest.ts` (new), this record, the roadmap's entry, a
line in AGENTS.md.

## 1. Where the data is

- Trace `runs/cloud/tobycm9/vb-tobycm9-13-toby/run-01.jsonl` (minutes below are its `t` / 60000): `state` records every 5 s
  with the inventory and the armour worn, `brain_tool` with each program's code and result, `strip_mine` lines, `cook_watch`,
  `night_watch`, `reaction_start`/`end`, `plan_now`. The run: success at 10211.5 s, no death, 343 model calls.
- The model's programs and the results they read, as the model read them (the `brain_tool` records).

## 2. Question 1: the iron after the portal

### 2.1 Where the 7 came from

At 50.84 min `mc.castPortal` lit the portal at (-791, 63, -482), with 3 iron ingots and no raw iron carried, the full iron
armour, an iron pickaxe and sword, 3 shields, a water bucket and a flint and steel. The Nether's gate (`netherKit.ts`, 14s3/16b:
10 ingots kept for new pickaxes and a sword) said "you have only 3 of 10 iron ingots ... mine it, mc.stripMine({ want: { iron:
7 } }), then smelt it". The gate counts ingots; `mc.stripMine`'s want counts what is carried, raw iron (`caves.ts` `CARRIED`,
`stillShort`; the reference and the pack say so: "counts of what is carried (raw ore or the ore itself)").

### 2.2 What the bot did from there

| min | what | raw iron / ingots after |
| --- | --- | --- |
| 51.03 to 52.23 | `mc.stripMine({ want: { iron: 7 } })`: the stair stopped at y 42 | 0 / 3 |
| 52.32 to 53.64 | `mc.digDown` to y 16 | 0 / 3 |
| 53.85 | `mc.stripMine`: inventory full, back at once | 0 / 3 |
| 54.0 to 58.1 | up, blocks set down to make room, a stair down again, `mc.stripMine` 137 s: inventory full, no iron | 0 / 3 |
| 58.46 | the model's plan step "Reach 10 iron ingots for the Nether entry kit", `done_when` iron_ingot 10 or more | |
| 60.10 to 61.97 | `mc.exploreCave({ want: { iron: 7 } })` (cut by the standstill watch), two `mc.collect("*iron_ore")` | 6 / 3 |
| 62.23 to 62.46 | `mc.stripMine({ want: { iron: 7 } })`: 13 s, "a perch", 1 raw iron short by its own count | 6 / 3 |

The model's next answer (turn 69, 62.457 to 62.507) was right on what it saw: 6 raw iron and 3 ingots, so one more raw iron
for its 7 (and the 9 + 1 ingots for the gate's 10); it wrote `mc.goTo` back to its tunnel and `mc.stripMine({ want: { iron:
7 } })` again.

### 2.3 The blind spot

Between the result the model read (62.457) and its program's start, the body's cook watcher began between programs (62.498,
`cook`, "6 raw food carried": the iron budget's raw iron counts as cooking for the watcher), dug its crafting table back, made a
furnace and put the 6 raw iron in with 1 coal (62.600), held the model's program for its load (10g: the program waits for the
reflexes), took out 6 ingots (63.626) and dug the furnace back (63.659). The program began at 63.666 with no raw iron and 9
ingots. The want still said 7 raw iron carried, and 14s2's floor was 1 (10 - 9 ingots), so the call looked for 7 more:

| min | the strip mine's line | raw iron after |
| --- | --- | --- |
| 64.49 | on in the tunnel of before at (-775, 16, -522), east | 0 |
| 65.66 | mined iron ore at (-756, 17, -522): 1 raw iron | 1 (enough: 9 + 1 = 10) |
| 65.83 | a vein of 2 | 3 |
| 66.30 | a vein of 3 | 6 |
| 66.75 | a vein of 8 | 14 |
| 66.77 | "found: all of it is carried" | 14 |

Then the model smelted all 14 (turn 70, 143 s): 23 ingots, against the gate's 10; the plan's step held at 69.23 and the bot went
into the Nether at 71.32. After the portal the bot dug 20 raw iron for the 7 the gate named; the last call alone dug 13 more than
it needed, 66 s of digging after the first iron and the smelt of 13 more.

So nothing of the model's counting was wrong, and nothing of the gate's: the body changed what the call counts (raw iron) in the
model's blind spot, after the model had counted. This is the case of 14s3 (the owner's word there: leave out what the body did
between the state the model saw and its request) for a want instead of a craft. A clear fault, and the round's change (section 4).

### 2.4 What it is not

- Not the ore search's or the vein's rule: every vein was taken whole (the owner's rule), and the call stopped at its want.
- Not the gate or the plan: both counted ingots, 3 of 10, then 9 of 10, then 23 of 10. At 124.86 min the gate said 9 of 10 and
  `want: { iron: 1 }` again, as it should.
- Not 14s2's floor: 1 at the program's start.

## 3. Question 2: the armour and the nights

### 3.1 The iron and the armour, piece by piece

From the `state` records (the inventory and the armour worn every 5 s) and the programs:

| min | what | raw iron | ingots | armour worn |
| --- | --- | --- | --- | --- |
| 13.55 | `mc.stripMine({ want: { iron: 32 } })` at y 17: "iron: 32 asked; on till 46 raw iron are carried: the kit's iron still to make and the 10 ingots kept ..." (14s2's floor) | 0 | 0 | none |
| 14.61 | first raw iron | 1 | 0 | none |
| 14.95 | a chestplate's worth (8) | 8 | 0 | none |
| 18.20 | enough for the whole set by the budget's order (to the helmet, 31) | 22 | 0 | none |
| 18.72 | the second call, `want: { iron: 12 }`: "on till 46" | 22 | 0 | none |
| 22.04 | | 39 | 0 | none |
| 23.67 | the call ends for its time, 39 of 46 | 39 | 0 | none |
| 23.81 | the model's `mc.gatherFood` (64 meals, 540 s): up to the surface, chickens and berries until 25.6 | 39 | 0 | none |
| 25.90 | the cook watcher puts the 39 raw iron in a furnace at (-76, 68, -501); the bot stands there | 0 | 0 | none |
| 30.34 | night begins: `night_watch` "night at the surface, no armour to speak of (stone_sword, armour 0)" | | | none |
| 32.42 | 39 ingots taken out at once; the food gathering ends at 32.79 ("time", 21.8 of 64 meals) | 0 | 39 | none |
| 32.79 to 32.85 | early_gear makes a shield | | | none |
| 32.85 to 32.96 | the model's program: iron helmet, chestplate, leggings, boots, a sword, a bucket, a flint and steel, `mc.wearArmor()` | | | full iron (Suit Up) |
| 32.96 to 33.02 | early_gear makes the iron pickaxe | 0 | 5 | full iron |

So the bot gathered all of the iron first (14s2's floor: the kit's iron and the reserve, 46 raw, "taken along at the first
mining", the owner's rule), took it to the surface raw, smelted the 39 in one load and made the whole set at once. Nothing was
made piece by piece: underground no furnace was set (the calls came back to back), and the body's early_gear (7f/7p) makes armour
only of ingots, between programs.

Why the bot stood at the furnace for 7 minutes, into the night, without armour: the model's `mc.gatherFood` judged that the time
left was for cooking (`gatherFood.ts` `judgeGather`: the time left under the cooking's time and its slack) because
`cookingAtHand` counts what the body cooks, and that is `rawCarried`, the raw iron of the iron budget included: 39 raw iron and 3
chicken were 42 "raw" to cook, 420 s of a furnace against about 432 s left. So the food gathering waited out its time at the
furnace while the iron smelted, and `cookAll` stops at night only with danger near and the bot not in full gear. Had the ingots
been taken out as each was done and the pieces made as their iron came (the budget's order), the chestplate would have been on
at about 27.9 min, the boots 28.6, the leggings 30.2, the helmet 31.1 (night at 30.34). The rules involved are the owner's
(when armour is made, the reserve taken along first, the food gathering's cooking): not changed here, asked (section 6).

### 3.2 The second night at the surface

The first night (10.3 to 19.4 min) the bot was underground (`mc.digDown` at 10.47). The second night began at 30.34 with the bot
at its furnace on the surface (section 3.1), with no armour until 32.96. From 32.96 to 39.97 it had the full iron armour, an iron
sword and a shield, and the model chose to wait: "Filling the water bucket while I wait out the night; then one more food sweep
at dawn": `mc.wait` of 240, 220, 100 and 60 s on the surface, cut by skeletons and creeper blasts that did nothing of note. The
night watch said "night at the surface in full gear ... as by day" (`caution.ts` `cautionFor`: full gear at night is as by day;
no rule digs a bot in during programs, and `nightWatch.ts` only writes the trace). The FOOD AHEAD line said "Get the food early, by
day at the surface". The third night (50.67) the bot slept in a bed (the sleep reflex, 50.84 to 51.03).

So the owner's picture is right for 30.34 to 32.96 (on the surface at night with the iron in the furnace and no armour worn) and
the rest of that night was in full armour, the model's choice. No rule held it on the surface; none dug it in.

## 4. The change

`smeltWindow.ts` (`smeltWindowKnobs.count`; off: the line): the body's cook watcher notes each raw iron it puts into a furnace
(`cook.ts` `fillStation`) and each raw iron of its own loads it takes back unsmelted (`holdWholeLoad`, `fetchLoad`), with the
time. The model's view is 14s3's (`craftWindow.ts`: a program's result, the brain's observation; `viewAtOf`). A program's
`mc.stripMine` with iron asked counts the body's puts less its takes since that view (never below 0; nothing before a first
view) as carried: the want's iron is the iron asked less those, raised to 14s2's floor as before (`withUnseenSmelt`). Every call
of the program counts them (all were written against that view); the next view begins anew. The call says it among its lines
(`met`, which the model reads): "iron: 7 asked; the 6 raw iron the body smelted since your last view count as carried: on till 1
raw iron are carried" (with the floor's words when the floor is higher). Nothing else wanted and nothing short then: the call
comes back at once ("found: all of it is carried"), no stair dug. Run 13's program would have stopped at 65.66 with its first
raw iron.

`mc.exploreCave` counts its want the same way and is not changed (section 6).

## 5. Tests and measurements

- `src/body/want1.test.ts`: run 13's numbers. The floor (7 at the view, 1 at the program's start); the line (want 7 stays 7);
  the fix (the 6 count: on till 1); the floor still wins where fewer ingots are carried (7); all of it smelted with the reserve
  in hand (iron 0); no iron asked (nothing counted); the book (puts and takes after the view, never below 0, none before a first
  view); the run's book (the view at 62.45, the 6 at 62.50: 6; the knob off: 0; the next view: 0).
- `src/body/want1.itest.ts` on a test server (`npm run test:file -- src/body/want1.itest.ts src/body/ironMine14s2.itest.ts`,
  test server 1, 2026-12-16): built rock at y 16 with 14s2's 11 veins of 5 iron ore east of a room for the furnace, run 13's
  kit at the view (6 raw iron, 3 ingots, the full iron kit, 13 coal, cobblestone, a table, food). A program's result (the
  view); the reflexes on with no program: the cook watcher made a furnace, smelted the 6 and packed up in 92 to 95 s (9
  ingots, no raw iron); the bot back in its cell facing east (the watcher turns it to the furnace: a first try without this
  dug its tunnel away from the veins for 299 s); the model's program `mc.stripMine({ want: { iron: 7 } })`. Two reps an arm:

  | arm | raw iron after | the call | veins | its iron line |
  | --- | --- | --- | --- | --- |
  | line | 10, 10 | 43 s, 43 s | 2 | none |
  | fix | 5, 5 | 18 s, 20 s | 1 | "iron: 7 asked; the 6 raw iron the body smelted since your last view count as carried: on till 1 raw iron are carried" |

  The line digs for 7 raw iron more (two veins here, four in the run); the fix stops after the first vein (taken whole, the
  owner's rule) with 9 + 5 = 14 ingots' worth for the gate's 10.
- `src/body/ironMine14s2.itest.ts` beside it (one rep an arm, `IRON14S2_REPS=1`): line 20 raw iron in 96 s, fix 50 in 237 s
  with 14s2's floor line word for word ("iron: 20 asked; on till 46 raw iron are carried: ..."); nothing smelted between
  view and call there, so the round changes nothing in it.
- The unit tests of the touched topic (`cook`, `craftWindow14s3`, `gatherFood`, `ironReserve14s`, `14s2`, `16b`, `smeltBack7x`,
  `smeltKeep`, `stripPlan`, `stripResume9p`, `want1`): 98 of 98.
- `npm run typecheck`: clean. `npm test` (6168 tests, the server tests running beside it): 9 failed, none of this round's.
  Five are the known ones (10z, 28c4 and the three supervisor tests with Windows paths); four were timings under load and
  pass alone: `jumps10c.test.ts` 21/21, `waterBridge13f.test.ts` 15/15, `vines19f5.test.ts` 10/10, `pathBudget.test.ts` 8/8.
- No eval run with the real model: no scenario starts where the case lies (section 6), and the ones near it
  (`p1-portal-from-iron-age` with its 13 ingots, `nt1-night-iron-armoured` and the raw-iron scenarios that end at their first
  call's count) would not reach it.

## 6. Open points (not changed here; the owner's)

- `mc.exploreCave` counts its want of iron in raw iron as `mc.stripMine` does and has the same blind spot; it was not seen in
  this run (its call came with nothing smelted between).
- Gold: the body smelts raw gold for the helmet (goldToSmelt) and `want.gold` counts raw gold; the same blind spot, not seen.
- The armour (section 3.1): all the iron first and one smelt, as 14s2's floor has it (46 raw before the first ingot). Whether
  the armour should come piece by piece as its iron is found (a furnace underground, the ingots out as each is done) is the
  owner's rule to decide.
- `mc.gatherFood` counts the iron budget's raw iron as food to cook (`cookingAtHand` through `rawCarried`) and waited out 7
  minutes at the furnace for it, into the night without armour. Whether the food gathering should count only food is the
  owner's word; it changes when the run's armour came.
- The second night: the model waited on the surface in full iron armour, by its own choice; the night's rules leave a bot in
  full gear as by day. Whether a night on the surface in full gear is wanted is the owner's word.
- The body held the model's program 70 s for its cook load (62.507 to 63.666, 10g's hold): as built.
- A task that wants raw iron itself (the evals `cv1-iron-fresh`, `sm1-iron-at-y16`, `nt1-night-iron-armoured`: "N raw iron
  in the inventory") is already worked against by the body's smelting between programs (the line: the cook watcher smelts the
  iron budget's raw iron whatever the goal says). With the round a call after such a smelt digs fewer raw iron than asked, so
  N raw are not carried at once after it. Bounded: the want is never below 14s2's floor, which stays above 0 while the body
  still smelts for the budget (the kit's iron and the reserve not in ingots yet), and once the body smelts no more a call
  counts nothing (the next view starts anew); at most a call or two more in such a task. Not seen: those scenarios end at
  their first call's count in the runs so far.
- No eval scenario starts where the case lies (the kit complete, the reserve short, raw iron carried and smelted by the body
  between the model's view and its next `mc.stripMine`); `p1-portal-from-iron-age` carries the 13 ingots. A scenario for it
  (the portal lit, 3 ingots and 6 raw iron) would check the model's reading of the new line.
