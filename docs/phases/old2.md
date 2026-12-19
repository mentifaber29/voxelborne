# Round old2: old red server tests of inventory, crafting, cooking, trading and healing

Branch `rework/phase-old2` from main `1fd351c3`, worktree `.worktrees/old2` (`.env` copied, `node_modules` a junction). Server
jobs one at a time behind the CPU gate (`tools/coordinator/gate.mjs`; with one exception, section 3.4), each
`npm run test:file -- --keep <file>` (the runner took whichever test server was left up with `--keep` and free: 1 to 8 over the
round). Scratch, not committed: the session's scratchpad `old2/` (`base1.log`, the first job on all eight files; the jobs' logs
`m-*.log`, `a-*.log`, `r-*.log`, `unit-all.log`; the edit scripts `patch_*.py`; the job scripts `job.sh`, `job2.sh`,
`chain*.sh`).

The brief: eight files red on main and on the line `7f651a3b` in the coordinator's run on 11 test servers at once
(2026-12-09). The owner's word of 2026-12-10: every server test must pass; a red test is wrong behaviour; a test is changed only
with evidence that its setup is broken or that it asserts a rule the owner has since changed, and the rule is cited.

## 1. The files

Before: alone is `base1.log` (all eight files in one job on main `1fd351c3`); under load is the coordinator's run on 11 test
servers at once on the line `7f651a3b` (2026-12-09; its logs in the coordinator's `base-logs/`). After: each file alone twice (`a-<file>-1.log`,
`a-<file>-2.log`, each its own job behind the gate). Not re-run under the coordinator's load (one job at a time here); each job
here ran beside up to five other rounds' jobs on their own test servers (at one look test servers 1 to 6 were held by old1, old3,
chk3, chk2, old5 and this round), the gate's idle reading at the start 56 to 92 %.

| File | Before alone | Before under load | Cause | Change | After alone | Commit |
| --- | --- | --- | --- | --- | --- | --- |
| `body.itest.ts` | 5 of 91 red | 5 of 91 red (the same 5) | (a) "steps aside": 7i's refusal before the walk; (b) the other 4: 19g's table kit | `placeAside.ts` in `place()` (knob `PLACE_ASIDE`); a table in two kits, two cases read the table's take-back | 91 of 91, twice | `914f92c4`, `9c05b963` |
| `cook.itest.ts` | 2 of 11 red | 3 of 11 red (those 2 and the walk case) | (b) the reserve of 32; the walk case: load-dependent, (a) under it: the walk to a drop beside ended at once | 32 and 36 planks; `dropWalk.ts` in `cook.ts` (knob `DROP_WALK`) | 11 of 11, twice (the walk case green both times) | `01835780`, `9c05b963` |
| `woodReserve.itest.ts` | 1 of 1 red | 1 of 1 red | (b) 7p's spare pickaxe, 8a's doors | a stone pickaxe and 3 doors in the kit, 832 deepslate | 1 of 1, twice | `9c05b963` |
| `upgrade7a.itest.ts` | 1 of 6 red | 1 of 6 red | (c) no room advisor (the table's drop left lying); then (b) the quiet moments before the sword, 12x's iron budget makes it | a stand-in room advisor; 150 s; the kit's iron counted; either chore's sword | 6 of 6, twice with the final file (`a-up-4`, `a-up-5`) | `9c05b963` (a comment's words in the record's commit) |
| `ironArmour7p.itest.ts` | 1 of 1 red | 1 of 1 red | (b) the reserve of 32, 19g's table, 8a's doors took the fuel | 13 logs, a table and 3 doors in the kit | 1 of 1, twice (8 points at 256 and 257 s of 390) | `9c05b963` |
| `trade.itest.ts` | 4 of 9 red | 4 of 9 red | (b) the reserve of 32 | 24 logs, 8 kept | 9 of 9, twice | `9c05b963` |
| `heal9b.itest.ts` | 3 of 4 red | 3 of 4 red | (b) 21b's heal_up cuts the call at low health | the call again after a cut, the cows counted in the yard | 4 of 4, twice | `9c05b963` |
| `lakeWant11z.itest.ts` | 1 of 6 red | 1 of 6 red | (b) 14s2's iron floor | the floor off for "stripiron" (`LAKE11Z_FLOOR=on` keeps it) | 6 of 6, twice | `9c05b963` |

## 2. Each file

### 2.1 `body.itest.ts` (five tests)

All five were red alone too (`base1.log`), the same five that merge-build's record lists for both its sides (section 5.2: "five
in every rep").

- **"steps aside when asked to place where it stands": (a) behaviour.** `mc.place` at the cell the bot stands in is refused
  before any walk: "(8200, 200, 8200) is where the bot's own body is: a player places no block into itself". The refusal is
  7i's (`50b646c9`, wayOut.ts `placeRefusal`, record item 6: "checked before the walk and again at the click"). Its cases were
  the water's (z1p-s2's furnace at a pool's bottom, z1q-s5's table on the one dry step out of a pit). Before the walk it refused
  the body's own cells on dry ground too, so `place()`'s own walk aside (`standsInside()`, `GoalPlaceBlock`, which never ends in
  the position; round 1's case) never came. A player steps aside and places; the check at the click (from where the walk left
  the bot) is what keeps a block out of the body. The rule's code does more than the rule: the bug. The fix
  (`src/body/placeAside.ts`, `placeAsideKnobs.stepAside`, `PLACE_ASIDE=off` the line): before the walk, the feet's or the head's
  cell in the column the feet stand in, not on the way up out of the water (`wayUpCells`) and not with `stayPut`, gives way to
  the walk aside; the click's check is untouched. In the water nothing changes (the way up is refused before the walk as in
  7i), nor in the box's other column (bunker's and the cast's own-body refusals of 22e3, 18i and 20a4 are in a cell beside the
  feet's column).
- **"adds up different wood types ..." and "smelts ore in a nearby furnace ...": (b) outdated rule.** Both give 4 planks and no
  table: "cannot craft stick: no crafting table is carried, so the last 4 planks' worth of wood is kept ..." and "no fuel for 2
  item(s) ... (no crafting table is carried, so the last 4 planks' worth ...)". The owner's word of 2026-12-03 (19g, `81af6c69`,
  tableKit.ts): a table is always carried; with none carried 4 planks are kept for one and may serve nothing else. The kit
  predates it: a crafting table given, as a run carries one.
- **"placeNearby puts a block on free ground within reach": (b).** It read the table after the program and found air: since 19g
  a table the program places is taken back after its use, at the program's end at the latest (crafting.ts `placeKept`, the
  same word: "the model's too"). The block is now read inside the program, the take-back's station event and the table carried
  again are asserted.
- **"a program calls helpers, and placing a work block is reported": (b).** The `placed` event (memory's note of a work block)
  is given only for a table left standing since 19g ("Memory hears of it only then"); the table taken back gives none. The
  helper places a furnace now, which stays where it was put and is reported as before.

### 2.2 `cook.itest.ts` (three tests)

- **"only the wood reserve's planks for fuel ..." and "a furnace made of 8 cobblestone at a table placed for it ...": (b).** The
  wood reserve is 32 planks' worth since `5a062593` (the owner's word of 2026-11-28: "raise the limit to 32 planks";
  woodReserve.ts `WOOD_RESERVE_MIN`). That commit moved the unit tests' amounts by its 12 planks; these two server cases were
  written by 6j on the reserve of 20 and kept 20 and 24 planks. Alone: "4 beef carried raw, not cooked: no fuel ... planks or
  logs beyond the wood reserve's 32 planks' worth". Now 32 and 36 planks, the assertions on 32.
- **"a walk sent right after the body put a load in ...": load-dependent, and (a) behaviour under it.** Green alone in every
  job here. Red in the coordinator's run on 11 servers: "the furnace dug, but its drop lies at (8188, 200, 8200), not picked up
  yet". The trace note of that dig (`base-logs/cook.log`, `cook digs`): `mineMs` 3745, `missedDrops` 1 (mine() looked for the
  drop before it came: 6l's case), the drop seen at x 8188.21, the bot at 8189.7: 1.49 off, out of `inPickupReach`'s 1.4 and of
  the game's reach. digBack then walked to it with `GoalNear(the drop's cell, 1)`, which ends on the drop's cell and on each of
  the six beside it: the bot stood in one, so every walk ended where it began until `DROP_BACK_MS`, and the furnace was left
  lying. The same walk is in `pickUpDropped` (the later pickup of a drop left lying). The fix (`src/body/dropWalk.ts`,
  `dropWalkKnobs.into`, `DROP_WALK=off` the line): where the walk of range 1 would end where the bot stands, it goes into the
  drop's cell (range 0); every other walk to a drop as before. Measured on the real code path of a drop left lying
  (`dropWalkOld2.itest.ts`, section 3).

### 2.3 `woodReserve.itest.ts`: (b)

"oak_planks kept: 14 !== 20". Alone the quiet moment made a spare stone pickaxe (2 sticks; 7p, the owner's word of 2026-11-22: a
spare pickaxe always carried) and 3 oak doors of 6 planks (8a, `3d122867`, the owner's word: doors give air under water; with
none carried and the wood beyond the reserve). 6c's kit (`9932593d`) predates both. A stone pickaxe and 3 oak doors given, as a
run carries them, and two stacks less of cobbled deepslate (832) so that the inventory is still down to 2 free slots.

### 2.4 `upgrade7a.itest.ts`, "z1m-s1's inventory at 86 min ...": (c) setup

The early gear's spare pickaxe (20f2, `bf7ef1e9`: not refused for room) set the table down, which freed its slot, made the stone
pickaxe into that slot, and at the take-back the table's drop found no room: "dug it up, but its drop lies at ..., not picked up
yet". The pickup of a drop with no slot asks for room (blocks.ts `roomForDrop`, 8j): in a run the brain's room advisor answers;
the test has none, and with no model the body throws nothing (8j, 20f2's net: "Never with no model at all"). With no table the
sword was never made. The setup a run has: a stand-in room advisor (descentKit20g.itest.ts's, the plain spoil, the fewest first,
two kinds a request) for this test.

With the table back, two more of the owner's later rules showed (`a-up-1.log`, `a-up-2.log`), both (b):

- The quiet moments before the sword: the room asked at no free slot (20f2), the early gear's bucket of 3 ingots (12a's one
  bucket of the cast, `BUCKETS_KEPT`, in 7a's own "kit still missing") and the spare stone pickaxe (7p), the raw gold smelted
  (cook, 11s). The sword came after them, past the case's 25 s (`a-up-1.log`: no sword at 25 s, the cook still smelting). Now
  150 s (the whole case took 88 s alone), and the ingots asserted as 11 less the sword's 2 less the kit's iron things made
  (the bucket's 3): 6.
- The maker: since 12x (`82d2da7c`, 2026-11-28, ironBudget.ts item 9, z11t-s4) the iron budget's quiet moment (`early_gear`,
  before `better_sword` in the tick) makes the iron sword once all the rest of the kit is there; here it did ("early_gear: the
  iron budget (8 iron ingots): an iron_sword (2) made"), and the assertion on the `better_sword` event failed alone. 7a's sword
  of iron to spare is now asserted made by either chore.

### 2.5 `ironArmour7p.itest.ts`: (b)

0 armour points in 390 s: 6 of the 20 raw iron smelted, then no fuel. The kit (7p, `e9585de5`: 10 logs and 8 planks, 48 planks'
worth) was made for the reserve of 20. Since then: the reserve of 32 (`5a062593`), the table carried (19g; with none the quiet
moment made one of 4 planks), the doors (8a: 3 made of 6 planks). Those took 10 planks and the raised reserve 12 of the 28 the
fuel had. The kit as a run has it now: 13 logs, a crafting table, 3 oak doors.

### 2.6 `trade.itest.ts` (four tests): (b)

"1 emeralds short: 3 more logs (24 sticks) beyond the 32 planks' worth kept as the wood reserve": 6h's cases (`c8ef0524`) gave
21 logs for 16 to become the 128 sticks with 5 kept, the reserve of 20. The reserve of 32 keeps 8: 24 logs, 8 kept.

### 2.7 `heal9b.itest.ts` (three tests): (b)

Each call was cut: "the program was interrupted: reflex heal_up: health 13/20, no mob within 12: held to heal up to 18 before
walking on" (after the first cow's raw beef at 4.9 and 5.6 s; at once with the control's cooked beef). 21b (`1c9f6f84`, K1, the
owner's word of 2026-12-06: low health is healed when no mob is near, "he can't keep running around from reflex to reflex")
cuts a walking program at low health once there is something to heal on. 9b's cases read one call's own result. Now they call
again after a cut, as the model does (the file's own zombie case already did), and count the cows hunted in the yard; the dusk
case asserts the first cow killed before the call's dusk (gatherFood.ts `DUSK`, 12,000). What 9b pins holds as it was: no call
stops on "low health", the cows are hunted, the control heals to 16 within 40 s.

### 2.8 `lakeWant11z.itest.ts`, "stripiron": (b)

"stopped: time, short: iron 3 of 39": the call mined on to 39 raw iron ("on till 39 raw iron are carried: the kit's iron still
to make and the 10 ingots kept for new pickaxes and a sword"), 14s2's iron floor (`c7806d39`, the owner's word of 2026-11-30:
the iron reserve taken along at the first mining; stripMine.ts `withIronFloor`). 11z's case is the lake counted and the call on
for the ore alone; the place holds a few ores. The floor off for this case, as stripMine9k.itest.ts has it (`STRIP9K_FLOOR`);
`LAKE11Z_FLOOR=on` keeps it.

## 3. Measurements

### 3.1 The place (body.itest.ts, "steps aside when asked to place where it stands")

The case is fixed (the bot at the arena's middle, the cell its feet stand in), not random; three reps an arm all the same.

| Arm | Job | Result |
| --- | --- | --- |
| line (`PLACE_ASIDE=off`) | `m-line-1.log` (the whole file) | red: "(8200, 200, 8200) is where the bot's own body is: a player places no block into itself"; the other 90 green |
| line | `m-line-2.log` (the whole file) | red, the same; the other 90 green |
| line | `m-line-3.log` (the case by name) | red, the same |
| fix (`PLACE_ASIDE=on`) | `m-fix-1.log` to `m-fix-3.log` (the case by name) | 3 of 3 green, 1.3 s each |
| fix | `a-body-1.log`, `a-body-2.log` (the whole file) | 91 of 91 twice |

The line runs of the whole file are also the file's other 90 cases with the knob off: no case of the file needs the change but
this one.

### 3.2 The walk to a drop (`dropWalkOld2.itest.ts`, `a-drop-1.log`)

The drill lays the cook walk case's place as the trace had it: a furnace item of the body's own (`noteDropped`) 1.49 west of
the bot, in the cell beside the bot's, still; the reflexes on (the pickup of a drop left lying, `pickUpDropped`, the same walk
as digBack's); picked up within 20 s or not.

| Arm | Reps | Picked up | Moved |
| --- | --- | --- | --- |
| line (`dropWalkKnobs.into` off) | 3 | 0 of 3 | 0 blocks each (the walk ended where it began) |
| fix | 3 | 3 of 3, in 0.4 s each | 0.13 blocks each |

`cook.itest.ts`'s walk case itself: green alone in every job here (`base1.log`, `a-cook-1.log`, `a-cook-2.log`), as before the
change; red only under the coordinator's load, which this round did not make (one job at a time).

### 3.3 What the updated cases read now

- `heal9b.itest.ts` (`a-heal-1.log`, `a-heal-2.log`): deadlock: the first call cut by heal_up after 4.6 and 6.9 s, the second
  hunting 2 cows, 3 hunted in the yard, health at least 13; dusk: the first cow at 10,939 and 10,956 (dusk 12,000), the call's
  end "night"; food: 16 health at 3.6 and 3.5 s (the case's bound 40), all 3 cows hunted; zombie: green, as before.
- `ironArmour7p.itest.ts`: the first ingot at 125 s, 8 armour points at 256 and 257 s, 40 planks' worth of wood at the end
  (the reserve 32).
- `lakeWant11z.itest.ts` "stripiron": 38.6 s, "found: all of it is carried", 3 raw iron (before: 238.3 s, "time", "iron 3 of 39").
- `upgrade7a.itest.ts` z1m: the sword made by `early_gear`'s iron budget after the room, the bucket and the spare, and the
  raw gold smelted; 6 ingots left (11 less the sword's 2 less the bucket's 3), the table carried again. The wait for the sword
  took 88.0 and 86.8 s (`a-up-4`, `a-up-5`; the case's bound 150 s).
- `woodReserve.itest.ts`: 2 free slots to 19, all spoil thrown, 88 planks' worth kept.
- `trade.itest.ts`: 128 sticks from 24 logs, 8 logs kept, the three pen reps green.

### 3.4 How the jobs ran (for the record)

- The first line job of the place (`m-line-1.log`) ran from a chain script that I stopped (`chain1.sh`); its shell lived on.
  To stop its next job I killed the gate process under it, and the job script went on to the test without a gate pass:
  `m-line-2.log` ran ungated (the gate's last reading before it, idle 62.7 %). The same orphan script then started a third line
  job, beside this round's next chain's own `m-line-3` job (two gate passes, a second before it and a second after): two of this
  round's jobs at once for about three minutes, the orphan's on test server 8 (made new by it), until I killed its process
  tree. Both wrote into `m-line-3.log`; the summary of that log is the chain's job (the case by name). From then on the
  jobs ran from `job2.sh`, which runs no test when the gate fails.
- `--test-name-pattern` given to `npm run test:file` after the files goes to the test files as their argv (testBody.ts passes
  the rest after the files), so `m-line-1` and `m-line-2` ran the whole file; `NODE_OPTIONS=--test-name-pattern=...` does what
  was meant (`m-line-3`, `m-fix-*`).

## 4. Files

- `src/body/placeAside.ts` (new): `placeAsideKnobs`, `stepsAside` (pure). `src/body/placeAsideOld2.test.ts` (new, unit).
- `src/body/blocks.ts`: `place()`, the refusal before the walk (lines 1423 to 1430) and one import. **old4's topic (digging) may
  touch this file**; the change is these lines only.
- `src/body/dropWalk.ts` (new): `dropWalkKnobs`, `dropWalkRange` (pure). `src/body/dropWalkOld2.test.ts` (new, unit),
  `src/body/dropWalkOld2.itest.ts` (new, server drill).
- `src/body/cook.ts`: the two walks to a drop (digBack, pickUpDropped) and one import.
- The eight test files.

No model-facing text changed: no prompt line, tool description or error text. The place refusal's words stand as 7i wrote them
(they are said where they were, at the click, and before the walk in the water).

## 5. Tests

- `npm run typecheck` (`tsc --noEmit`): clean, after each change.
- Unit, the touched files and the place's neighbours: `placeAsideOld2.test.ts`, `dropWalkOld2.test.ts`, `headBlock7i.test.ts`,
  `bunkerMiddle22e3.test.ts`, `noPlaceZone.test.ts`, `wallRoof13n.test.ts`: 38 of 38.
- Unit, the whole suite once (`npx tsx --test --test-concurrency=2 "src/**/*.test.ts"`): 5,232 tests, 5,225 pass, 2 fail, 5 skipped, 20.6 min (`unit-all.log`). The two are the known reds of `managers.test.ts` ("the site managers are started once ...", "a manager whose process ends badly ..."); no timing flake this time.
- Server, one job at a time behind the gate (`npm run test:file -- --keep <file>`):

| Job | Files | Result |
| --- | --- | --- |
| `base1.log` | the eight | 111 pass, 18 fail (section 1) |
| `m-line-1..3`, `m-fix-1..3` | body.itest.ts | section 3.1 |
| `a-wood-1`, `a-wood-2` | woodReserve.itest.ts | 1 of 1, twice |
| `a-up-1` | upgrade7a.itest.ts (the advisor, 25 s) | 5 of 6: no sword at 25 s |
| `a-up-2` | upgrade7a.itest.ts (90 s) | 5 of 6: the sword made, by `early_gear` |
| `a-up-3` | upgrade7a.itest.ts (90 s, either chore) | 6 of 6 |
| `a-up-4`, `a-up-5` | upgrade7a.itest.ts (the final file: 150 s, either chore) | 6 of 6, twice |
| `a-trade-1`, `a-trade-2` | trade.itest.ts | 9 of 9, twice |
| `a-drop-1` | dropWalkOld2.itest.ts | 6 of 6 (section 3.2) |
| `a-heal-1`, `a-heal-2` | heal9b.itest.ts | 4 of 4, twice |
| `a-lake-1`, `a-lake-2` | lakeWant11z.itest.ts | 6 of 6, twice |
| `a-iron-1`, `a-iron-2` | ironArmour7p.itest.ts | 1 of 1, twice |
| `a-body-1`, `a-body-2` | body.itest.ts | 91 of 91, twice |
| `a-cook-1`, `a-cook-2` | cook.itest.ts | 11 of 11, twice |
| `r-head7i-1` | headBlock7i.itest.ts (old4's, red on the base: "craft") | 3 of 4: "craft" red with the base line's words ("no station set down from the water (the craft: timeout; craft stopped: time limit of 15 s reached)", as `base-logs/headBlock7i.log`): the place change leaves it as it was |

## 6. Open points

1. **Under the coordinator's load the files were not run again** (one job at a time here). The walk case of `cook.itest.ts`
   was red only there; its cause is measured on the drill, the case itself green alone before and after. Recommendation: the
   coordinator's next run of all server tests on many servers (as chk1's) shows it; if the walk case is red again, the trace
   note of the dig (`cook digs`) now says `into: true` where the new walk was taken, and the drop's distance says whether it is
   the same case.
2. **`blocks.ts` is old4's topic (digging) too.** The change is one import and the refusal before the walk in `place()` (lines
   1423 to 1430). Recommendation: merge in either order; on a conflict keep both, the old2 lines are the refusal's `if` alone.
3. **Without a model the z1m case leaves its table lying** (20f2's spare pickaxe takes the table's slot, 8j throws nothing with
   no advisor), and the sword waits for it. No run is without a model; the eval's `script` agent is. Recommendation: leave it
   (20f2 and 8j are the owner's word); if a script agent ever needs it, a round that counts the carried table's slot in the
   spare pickaxe's room check.
4. **heal_up costs the model a turn** where `mc.gatherFood` meets low health with food at hand (1 to 2 cuts per heal9b case).
   21b's K1 is the owner's word ("he can't keep running around from reflex to reflex"). Recommendation: no change; if whole runs
   show many such turns, a round to let `gatherFood` wait for the heal itself.
5. **Kept test servers.** With `--keep` the runner reuses any test server left up and not held; this round's jobs ran on test
   servers 1 to 8 as they came free, each left up for the next. This round made one of them, test server 8 (the orphan job of
   3.4, 127.0.0.1:25808); it is left up, held by no job (at the round's end; `npm run test:servers` has no way to clear one slot, and
   `clear` would take other rounds' kept servers too). Recommendation: the coordinator clears the kept servers with
   `npm run test:servers -- clear` when no round's job runs.
6. **`headBlock7i.itest.ts` "craft" stays red** (old4's file and topic), with this round's place change as without it, in the
   same words (the craft runs into its 15 s with no station set down from the water). In the water the refusal before the walk
   stands as 7i wrote it (`stepsAside` is false for the way up), so the change cannot be its cause. Recommendation: old4's;
   nothing here.

## The coordinator's review

The review merged main `32296236` (chk3) into the branch (`641540ad`), with no conflict.

- `npx tsc --noEmit` is clean.
- **Unit tests:** `placeAsideOld2`, `dropWalkOld2`, `headBlock7i` and `noPlaceZone`, 14 of 14. The round's run of the whole suite has only the two known `managers.test.ts` reds.

### The code read
- **`blocks.ts` `place()`:** 7i's refusal before the walk gives way only where `stepsAside` holds:
  - the feet's or the head's cell in the column the feet stand in;
  - not on the way up out of the water (`wayUpCells`);
  - not with `stayPut`.

  The click's check after the walk is unchanged, so no block goes into the body. The owner's rule (no block into the bot's own feet while standing) holds: the bot steps out first, as a player does.
- **`cook.ts`:** `digBack` and `pickUpDropped` walk into the drop's cell only where `GoalNear(cell, 1)` would end where the bot stands. Every other walk is as before.
- **Knobs:** `PLACE_ASIDE` and `DROP_WALK`. No model-facing text changed.
- **The test changes:** each cites the owner's later rule:
  - the wood reserve of 32 (`5a062593`, 2026-11-28);
  - 19g's table carried and taken back;
  - 21b K1's heal first;
  - 14s2's iron floor;
  - 7p's spare pickaxe and 8a's doors.

  Each keeps what the test was written for. `heal9b` still asserts no wait for health that cannot come, and the cows hunted before the dusk.

### Server test
On test server 5 (kept), the files `body`, `cook`, `dropWalkOld2`, `heal9b` and `woodReserve`: 113 tests, 113 pass.

### Open points
All are taken with the round's recommendations, by the owner's standing word. Point 1 (the cook walk under the load of many servers) is checked by the next all-servers run.
