# Round rcl2: mc.gatherFood's walk back to a furnace load left behind brings its food (rcl1's open point 1)

Branch `rework/phase-rcl2` from main `7f2b3f00` (rcl1 merged), worktree `.worktrees/rcl2` (`.env` copied, `node_modules` a
junction). Server tests with `npm run test:file -- --keep`, one job at a time behind the CPU gate (`tools/coordinator/gate.mjs`),
beside mon1, swim1, walk1, drw2 and held1 (none of them in `cook.ts` or `gatherFood.ts`). Logs in the worktree, not committed:
`smoke1.log` (the drill's first job, one rep of `cut` an arm), `drill-cut.log` (the measured job: `cut` and `cut60`, three arms),
`drill-leave.log` (`leave` and `death`), `drill-final.log` (one rep of `cut` and `cut60` an arm on the final code), `neigh.log`
(the neighbours on the fix), `unit-touched.log`, `unit-all.log`, `gate.log`.

## 1. The owner's rules that hold here

- **7x (2026-11-22, the header of `cook.ts`):** a smelt or a cook cut short by a flight is not left behind unless going back is
  critical for the bot's life.
- **10g (2026-11-25):** "Cooking waits until it is done and takes everything, the furnace included."
- **rcl1 (2026-12-08):** a load let go with `leaveLoad: true` or left at a death is never walked back to (`fetchable`).
- **24d2:** `mc.gatherFood` stays on land. The Nether food gate of 40 is unchanged.

## 2. The case

rcl1's open point 1 (`docs/phases/rcl1.md`, sections 3 and 5.2): in rcl1's drill, a load not let go 100 blocks off (`cut`) was
walked back to by `backToLoad`, about 98 blocks, and brought nothing: 0 meals from the furnace in 16 of 16 reps at 100 blocks,
on both of rcl1's arms (its 6 beef left in the furnace, the furnace standing). The review's `cut` rep 2 the same.

In the runs' traces (66 whole runs under `~/.cache/voxelborne/coordinator/snaps` and `wins`, 290 calls of `mc.gatherFood`) the
walk back beyond 48 came once: **z18c-s3 at 35.07 min** (main of 2026-12-03). A creeper's flight took the bot 58 blocks from the
furnace with the model's 9 raw iron; the next `mc.gatherFood` walked back for it (`backToLoad`, distance 58), the watcher set the
load aside 0.7 s later (`cook_watch {left}`), and a second creeper cut the call 3 s in. The case is rare; the load it loses is
whatever the flight left, iron here.

## 3. The cause

- `reclaimLoad` (`cook.ts`, called at `mc.gatherFood`'s step) makes the load the one under way, and `backToLoad`
  (`gatherFood.ts`) holds on to that load and walks to its station.
- The cook watcher's next tick (`cookWanted`, every 250 ms, also beside a program) sets a load under way more than LEFT_AT (48)
  off aside with the loads left behind: "A load far behind ... is no longer under way". It does so 0.1 to 0.3 s into the call
  (`cook_watch {left}` in every line rep).
- At the station `cookAll` asks `cookLoad(bot)`: none under way, no raw carried, so it ends at once (`cooked: {meals: 0}`), and the
  call goes on to hunt. Its fetch again after 60 s (`fetchAgain`) takes the load up once more and walks back again, for nothing:
  1 of 4 line reps at 100 and 3 of 4 at 60, running up to 14 s past the call's time.
- Within 48 (6n's own test, `gatherFood.itest.ts`, runs with the reflexes off) the watcher never moves the load, so nothing
  showed it.

Confirmed on the server: the line arm of section 5 (0 meals from the furnace in 8 of 8 reps, the load `left` at 0.1 to 0.3 s).

## 4. The change (behind `walkBackKnobs.atStation` in `cook.ts`, on by default; `WALK_BACK_RCL2=off`: the line)

The brief offered two ways; both were built behind one knob and measured line against each (commit `b8d8b6f6`,
`walkBackKnobs.way`: `station`, `hold`, `off`):

- **station** (kept): the load `backToLoad` walked to is taken up again as the load under way once its station is at hand.
- **hold**: the watcher's LEFT_AT move leaves alone the load `backToLoad` is walking to (a hold set before the walk and let go
  at its end).

Both brought the furnace's 6 of 6 meals and dug the furnace back in 16 of 16 reps, within 0.1 s of each other (section 5.2).
**station is kept** because it acts at the station only:

- the watcher's tick, which runs every 250 ms in every run, is untouched;
- no hold has to be let go on each way the walk can end (an abort, a reflex, the safety stop); a hold left behind would keep a
  far load under way, and `cookAll` starts no station of its own while one is (rcl1's section 4);
- on `UNREACHED` (10g) and a walk stopped for danger the load stays where the watcher put it, as on the line.

The `hold` way and its drill arm are in `b8d8b6f6` only; the second commit (`be741f4f`) took them out.

What the final code does:

- `cook.ts`: `walkBackKnobs` (new), `takesUpAtStation(under, load, on)` (new, pure: the knob on, no load under way, and the load
  still `fetchable`), `takeUpAtStation(bot, load)` (new: the load out of `book.left` and made the load under way, with a trace
  note `cook_watch {back, by: "gatherFood", atStation: true}`; one under way already, or another one, is left as it is).
- `gatherFood.ts`, `backToLoad` only: once the station is at hand (`atHand`, after the walk), `takeUpAtStation(bot, load)`, then
  `cookAll` as before. `cookAll`'s wait (10g) then holds the call at the station until the load is done, takes everything out
  and digs the body's furnace back (`fetchLoad`, `packStation`).

Kept as they were: `reclaimLoad` and rcl1's `fetchable` rule (a load let go or left at a death is never walked to, and
`takesUpAtStation` asks `fetchable` again), the watcher's LEFT_AT move, 10g's wait and `UNREACHED`, the between-programs fetch
within FETCH_FAR and its safety checks (`backDanger`, `judgeCook`), `LOAD_BACK_WITHIN` (160), 24d2's `onLandKnobs`, the Nether
gate.

### Model-facing text

No fixed words change: no result line of `mc.gatherFood`, no COOKING line words, no prompt or tool text; the request snapshot is
unchanged. What the model reads differs only in what happens: after a call that walked back beyond 48, `mc.gatherFood`'s result
counts the furnace's food (`cooked`, `meals`; in the drill `stoppedBecause: "target"` at 57.6 s instead of `"time"` at 90), and
the COOKING line no longer names that load as left behind, since it was taken out and the furnace dug back.

## 5. Measurements

### 5.1 The drill (`src/body/reclaimRcl2.itest.ts`, new)

rcl1's drill (`reclaimRcl1.itest.ts`) with its site and rep: a pasture in the sky (grass, barriers, light blocks), x 17391 to
17541, z 17387 to 17413, by day, the reflexes on (as in a run), the vanilla profile, the book of chunks cleared. Each rep: the kit
(a stone sword and pickaxe, 2 furnaces, 4 coal, 6 beef, saturation); `mc.gatherFood({ meals: 6 })` cut at 12 s (the carried
furnace set down near X0, the 6 beef in it); the case; three cows 18 to 24 beyond the bot; `mc.gatherFood({ meals: 6,
maxSeconds: 90 })`. Arms in turn rep by rep on one server.

- `cut`: the load not let go, the bot set 100 off by command (rcl1's control). `cut60`: the same at 60 (beyond LEFT_AT still).
- `leave`: the program's walk `mc.goTo(X0+100, { leaveLoad: true })`. `death`: the load marked as the death listener marks it,
  the bot set 100 off. Both must stay at 0 walked back.

Per rep: `backs` (`backToLoad` notes), `toward` (blocks walked toward the furnace before the first kill, or in the call when
none), `reachS` (the `backToLoad` note to the bot within 5 of the furnace), `backS` (the note to the batch's `cooked` note after
it), **`fromFurnace`** (cooked food taken out of that furnace: `cook_watch {fetched}` at its place), `kill` (s to the first cow's
drop), meals at the end, stop, the call's s, **`dug`** (the furnace gone from its place and both furnaces carried at the batch's
`cooked` note).

### 5.2 Line against fix, and the way not kept (`drill-cut.log`, test server 2, 2026-12-09, 34 minutes; 4 reps an arm, no rep lost)

Means over the 4 reps; code of `b8d8b6f6` (line: `off`, fix: `station`, hold: `hold`).

| Case, arm | backs | toward | reachS | backS | from the furnace | kill | meals | stop | s | dug back |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cut (100), line | 5 in 4 | 97.7 | 17.3 | 17.5 | **0** | 43.3 | 2.3 (0 to 3) | time 4 | 92.5 (87.5 to 104.3) | 0 of 4 |
| cut, **fix** | 4 in 4 | 100.2 | 17.3 | 57.6 | **6** (6 of 6 each) | none | **6** | target 4 | **57.6** | **4 of 4** |
| cut, hold | 4 in 4 | 100.4 | 17.4 | 57.6 | 6 | none | 6 | target 4 | 57.6 | 4 of 4 |
| cut60, line | 7 in 4 | 57.8 | 10.1 | 10.4 | **0** | 28.6 | 3.5 (3 to 4) | time 4 | 90.2 (87.3 to 97.9) | 0 of 4 |
| cut60, **fix** | 4 in 4 | 60.2 | 10.2 | 60.4 | **6** (6 of 6 each) | none | **6** | target 4 | **60.5** | **4 of 4** |
| cut60, hold | 4 in 4 | 60.4 | 10.2 | 60.4 | 6 | none | 6 | target 4 | 60.5 | 4 of 4 |

- **The line** (all 8 reps): the load `left` by the watcher 0.1 to 0.3 s into the call, the walk of 58 to 98 blocks to the
  furnace, `cooked: {meals: 0}` 0.2 s after arriving, then the cows hunted (first kill at 43 s from 100, 29 s from 60) and their
  beef cooked in the second furnace; the rep's furnace still standing with its 6 beef. Its fetch again after 60 s walked back a
  second time in 1 of 4 reps at 100 (at 83 s) and 3 of 4 at 60 (72 to 83 s), for nothing again.
- **The fix** (all 8 reps): the same walk, the `left` at 0.1 to 0.3 s, then `back ... atStation` 0.2 s after arriving (17.5 s
  from 100, 10.4 s from 60); `cookAll` waited for the load to be done (until 50.1 s from 100, 51.0 s from 60: 33 and 41 s at the
  station), took out the 6 cooked beef, dug the furnace back (3 s), and the call ended at its target of 6.
- **hold**: no `left` note on the walk; the same food, times and dig to 0.1 s (fetched at 49.1 to 50.2 s from 100, 51.0 to 51.1
  from 60).

### 5.3 Neither `leave` nor `death` is walked back to, on the final code (`drill-leave.log`)

Test server 3 (the first free slot then; 2 had been taken by another round's job 6 s before), 2026-12-09, 29 minutes,
code of `be741f4f` (line: `atStation` off, fix: on), 4 reps an arm, no rep lost.

| Case, arm | backs | toward | from the furnace | kill | meals | stop | s | furnace standing |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| leave (100, `leaveLoad`), line | **0** in 4 | 0 | 0 | 5.8 (4.7 to 6.3) | 5 (4 to 6) | time 3, target 1 | 79.3 | 4 of 4 |
| leave, fix | **0** in 4 | 0 | 0 | 6.2 (4.7 to 8.3) | 5.8 (5 to 7) | time 2, target 2 | 88.7 | 4 of 4 |
| death (100), line | **0** in 4 | 0 | 0 | 5.6 (4.5 to 6.1) | 5 (4 to 6) | time 3, target 1 | 79.6 | 4 of 4 |
| death, fix | **0** in 4 | 0 | 0 | 5.4 (4.3 to 5.7) | 6 (5 to 7) | target 3, time 1 | 83.6 | 4 of 4 |

- No walk back to a load let go or left at a death, on either arm (rcl1's `fetchable` in `reclaimLoad`, unchanged): the call went
  for the cows at once and cooked them in its own carried furnace; the let-go or the death's furnace stays with its load, as the
  owner's rule has it. In the `death` reps the load was still under way at the call's start and rcl1's set-aside took it off
  (`cook_watch {setAside, why: "death"}`, 7 of 8 reps); `takeUpAtStation` was never reached (no `atStation` note).

### 5.4 The final code (`drill-final.log`, one rep an arm)

Test server 1, 2026-12-09, 6 minutes, code of `be741f4f`: the reduction to one way changed nothing the drill sees.

| Case, arm | backs | from the furnace | kill | meals | stop | s | dug back |
| --- | --- | --- | --- | --- | --- | --- | --- |
| cut (100), line | 1 | 0 | 46.6 | 0 | time | 89.0 | no |
| cut, fix | 1 | 6 | none | 6 | target | 57.6 | yes |
| cut60, line | 2 | 0 | 28.5 | 3 | time | 82.8 | no |
| cut60, fix | 1 | 6 | none | 6 | target | 60.5 | yes |

### 5.5 What the walk back costs against what it brings

The brief's question: whether a walk back over some distance costs more than it brings (the food in the furnace against the
blocks walked and the time).

- **The walk.** 5.7 to 5.9 blocks a second (99 blocks in 17.3 s, 59 in 10.2 s): the call's reach `LOAD_BACK_WITHIN` (160) is
  about 28 s.
- **The wait at the station** is the load's own cooking time left (33 s and 41 s in the drill; at most COOK_HOLD_MAX_MS, 90 s,
  for a load the body starts between programs). Raw food the call hunts instead needs the same 10 s an item in a furnace at the
  call's end (`cookAll`), so the wait is not a cost of the walk.
- **What it brings.** The whole load (the body places a station for PLACE_MIN, 3, or more; 6 in the drill; at most 9 for a load
  started between programs; a model's smelt any count, iron in z18c-s3), the furnace (8 cobblestone, or a stone fetch the call
  would otherwise make) and the fuel left.
- **What the time would bring hunting.** In the drill, the call with the walk back gave 6 meals in 57.6 to 60.5 s; the line's
  call, hunting three cows set 18 to 24 blocks off, gave 2.3 to 3.5 in 90 s. In the runs (the 290 calls of section 2, 907 min):
  4.2 food items a minute, 14.3 s and 30.5 blocks an item before cooking (the median call 2.7 a minute; 32 calls of more than
  30 s got nothing).
- So a walk back at the reach's end, 160 blocks (28 s), and the 28 s back out to fresh ground costs what about 4 items of hunting
  cost, and brings 3 to 9 items already cooking plus the furnace; at 60 to 100 blocks (10 to 17 s each way) about 1.5 to 2.5. The walk
  back pays at every distance within 160 for any load the body places a station for. **Recommendation: keep LOAD_BACK_WITHIN at
  160** (6n's, unchanged here).

### 5.6 The neighbours, on the fix

One rep of each on the fix (`neigh.log`, 2026-12-09, 38 minutes; `REPS10G=1`, `GF1_ARMS=fix GF1_REPS=1`), code of `be741f4f`. The
runner took the first free slot, test server 1 (127.0.0.1:25801, kept with no job): 41 tests, 39 green, 2 red.

| File | Green/red | Of note |
| --- | --- | --- |
| `src/body/smeltBack7x.itest.ts` | 5/0 | 7x's fetch of a load left by a flight (z1y-s7's iron), the danger that stays, the walk that takes the load first, a death mid-smelt |
| `src/body/loot10g.itest.ts` | 6/0 | 10g's cooking, among them "mc.gatherFood with a load left in a furnace it cannot get to: no standing there waiting for it" (`UNREACHED`) |
| `src/body/gatherFood.itest.ts` | 13/0 | 6n's "a batch left in its station (the call cut while it cooked, the bot 50 blocks off): the next call walks back for it": 6 meals, `target` at 59.9 s (the reflexes off there: the load stays under way, `takeUpAtStation` finds it so) |
| `src/body/food8z.itest.ts` | 4/0 | |
| `src/body/gatherSurfaceGf1.itest.ts` | 2/0 | the fix arm, one rep each |
| `src/body/cook.itest.ts` | 9/2 | the two red ones are the line's (rcl1's open point 5, `docs/phases/merge-build.md` 5.2): "only the wood reserve's planks for fuel: nothing burnt; four planks beyond it cook four beef" and "a furnace made of 8 cobblestone at a table placed for it (of planks beyond the reserve), the table taken back"; both the cook reaction's between programs, neither reaches `backToLoad` |

## 6. Checks

- `npx tsc --noEmit`: clean (on `be741f4f`).
- `src/body/reclaimRcl2.test.ts` (new, 4 tests): the knob's default; the pure `takesUpAtStation` on both arms (set aside on the
  walk: taken up; still under way or another under way: left; the line: not; a load let go, the death's or an empty one: never);
  `takeUpAtStation` on a book (`noteSmeltLeft`, `releaseBodyLoad`): the load out of the loads left behind and under way, named
  once by `loadNotes`, again a no-op; the line leaves none under way; a let-go load is not taken up.
- The unit tests of the files that import `cook` or `gatherFood` (26 files with `reclaimRcl2.test.ts`, plus
  `standstill10k.test.ts` and `spawnHandGuard.test.ts`; `unit-touched.log`, on `be741f4f`): 241 of 241 green.
- The whole unit suite once, `npx tsx --test --test-concurrency=2 "src/**/*.test.ts"` (`unit-all.log`, on `be741f4f`, 22
  minutes): 5,067 tests, 5,060 green, 5 skipped, 2 red: `src/brain/town/managers.test.ts`'s two, red on Windows on the line
  (`docs/phases/merge-build.md`).
- The drill (section 5): every job green (`cut` and `cut60`: walked back on every arm, the fix's and hold's 6 meals from the
  furnace and the furnace dug back in every rep; `leave` and `death`: no walk back on either arm).
- The neighbours (section 5.6): 39 of 41 green; the 2 red are `cook.itest.ts`'s two of the line.

## 7. Open points, each with a recommendation

1. **The `hold` way is not in the final code** (section 4): it measured the same as `station`. Recommendation: keep it out; if
   a later case needs the load under way during the walk itself, it is in `b8d8b6f6` with its drill arm.
2. **`LOAD_BACK_WITHIN` stays 160** (section 5.5): the walk back pays within it. Recommendation: keep.
3. **The trace still says `left` on such a walk** (`cook_watch {left}` 0.1 to 0.3 s in, then `back ... atStation` at the
   station): the watcher's move is unchanged, so the trace reads as a set-aside and a take-up. Recommendation: accept; the
   `atStation` note tells the two apart.
4. **While the load is set aside on the walk, the watcher's `back` look sees it** (within FETCH_FAR, fetchable): beside a
   program it cuts only walks of `goTo` or `collect`, never `mc.gatherFood` (its calls in flight are `gatherFood`), so nothing
   acts on it during the call. Recommendation: accept.
5. **The drill's simplifications** (rcl1's): `cut` and `cut60` set the bot off by command, not by a flight; a flat field, three
   cows, no mob, by day; the call's target 6, so the fix's call ends at the furnace and what it would hunt after is not measured
   in the drill (section 5.5 takes the runs' rate). Recommendation: accept.
6. **`cook.itest.ts`'s two red tests** (section 5.6): red on the line before this round and the one before (rcl1's open point 5,
   `docs/phases/merge-build.md` 5.2), the cook reaction's fuel and table rules; `takeUpAtStation` has one caller, `backToLoad`.
   Recommendation: as rcl1's, leave them to the round that takes up merge-build's list of tests red on the line.
7. **The jobs ran on three kept servers** (2, then 3, then 1): each time the runner took the first free slot, a server left up
   with `--keep` and no job on it, as the brief allows. Recommendation: none needed.

## 8. The kept test server

Test server 1 (game port 127.0.0.1:25801, RCON 127.0.0.1:25901), a world of the tests' seed, left up with `--keep` for the
coordinator: the last jobs of the round ran on it (`drill-final.log`, the neighbours). The jobs before ran on test server 2 (the
smoke job and the measured `cut` and `cut60` drill; another round's job took it right after the drill and holds it) and test server 3 (`leave` and
`death`), both left up with `--keep` as well. On each of the three the drill's pasture is still in the sky: x 17391 to 17541, z
17387 to 17413, y 198 to 214, its barrier shell and light blocks (the floor's grass and the air inside cleared at each rep's
start and at the drill's end). Nothing else of the round is on them; the neighbour tests on 1 used their own arenas.

## 9. Commits

- `b8d8b6f6` rcl2: the two ways behind `walkBackKnobs.way` (`station`, `hold`, `off`), the drill `reclaimRcl2.itest.ts` with its
  three arms, the unit tests `reclaimRcl2.test.ts`: the code measured in section 5.2.
- `be741f4f` rcl2: the way not kept taken out; `walkBackKnobs.atStation`; the drill and the unit tests on the boolean knob.
- The commit after it: this record.

## The coordinator's review

The round's base was main `7f2b3f00`. The review merged main `5f59406c` into it (`94e800c3`); main had added mon1, walk1 and drw2. Neither `cook.ts` nor `gatherFood.ts` had changed on main, and the merge gave no conflict. The remote's 22 commits, merged beside this as mrg2, touch neither file either.

- `npx tsc --noEmit` is clean.
- **Unit tests:** 30 test files of the 42 modules that import `cook` or `gatherFood`: 258 of 258 pass. The round ran the whole suite once (5,060 of 5,067; the 2 reds are the known Windows ones of `managers.test.ts`).

### The code read
- **`cook.ts`:**
  - `walkBackKnobs.atStation`: on, and `WALK_BACK_RCL2=off` gives the line.
  - `takesUpAtStation`: pure. True with the knob on, no load under way, and the load still `fetchable` (rcl1's rule).
  - `takeUpAtStation`: moves that load from `book.left` back to under way, with a note.
- **`gatherFood.ts`:** one call, in `backToLoad` only, after the walk brought the station within reach, before `cookAll`.
- **Untouched:** the watcher's tick, `reclaimLoad`, 10g's wait and `UNREACHED`, the between-programs fetch with `backDanger`, and `LOAD_BACK_WITHIN`.
- **Model-facing text:** no word changes; only `mc.gatherFood`'s numbers change.

### Server test
`reclaimRcl2.itest.ts`, `RCL2_CASES=cut,cut60,leave,death RCL2_REPS=1 RCL2_ARMS=fix`, behind the gate, on test server 1 (the round's kept server; it stays up). 4 of 4 tests pass.

| Case | Review (fix) | The record's fix arm |
| --- | --- | --- |
| cut (100) | walked back 99.9 in 17.4 s, 6 meals from the furnace, the furnace dug back, the call 57.6 s, stop "target" | 6 every rep, 57.6 s |
| cut60 | walked back 60.2 in 10.2 s, 6 from the furnace, dug back, 60.5 s | 6 every rep, 60.5 s |
| leave | 0 walked back, the furnace left standing, first kill at 6.1 s | 0, left standing |
| death | 0 walked back, the furnace left standing, first kill at 5.7 s | 0, left standing |

### Open points
All are taken with the round's recommendations, by the owner's standing word.
- **Points 1 to 5 and 7:** kept as recommended. `LOAD_BACK_WITHIN` stays 160.
- **Point 6:** `cook.itest.ts`'s two tests are red on the line too. They go to the final check before z25, which runs every server test against the line.

Merged.
