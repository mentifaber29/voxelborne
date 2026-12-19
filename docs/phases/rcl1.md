# Round rcl1: mc.gatherFood walks back only to a furnace load the body fetches back (the owner's order of 2026-12-08)

Branch `rework/phase-rcl1` from main `d7fce6f2` (24d2 and 24c4 merged), worktree `.worktrees/rcl1` (`.env` copied,
`node_modules` a junction). Server tests with `npm run test:file -- --keep`, one job at a time behind the CPU gate
(`tools/coordinator/gate.mjs`), beside mon1, swim1, walk1, zone1 and drw1 (none of them in `cook.ts` or `gatherFood.ts`).
Logs in the worktree, not committed: `unit-touched.log` (the unit tests of the files that import `cook` or `gatherFood`),
`smoke1.log` (the drill's first job, one rep of `leave`), `drill.log` (the measured job), `neigh.log` (the neighbours on the fix), `unit-all.log`,
`gate.log`.

## 1. The owner's order

"Yes, then fix it" (2026-12-08), on 24d2's open point 13: a furnace load the model let go with `leaveLoad: true` is still
walked back to by `mc.gatherFood`. His rules that stay (7x, 2026-11-22, the header of `cook.ts`; 10g, 2026-11-25):

- a load left behind by a flight, a reflex, a program cut or the time limit is fetched back unless going back is critical for
  the bot's life; 6n's walk back inside `mc.gatherFood` (a creeper's flight took the bot from its batch) stays;
- a walk with `leaveLoad: true` lets the loads go: the body says "not fetched back" (`packFirst`, `letLoadsGo`), and the
  COOKING line "left on purpose (leaveLoad)";
- after a death a load is named in the death line and not fetched from afar.

## 2. The case

24d2's drill (`docs/phases/24d2.md`, section 5.5 and open point 13; its logs `drill-b-1.log` and `drill-b-2.log` went with
its worktree): in the desert reps each rep after the first walked 74 to 231 blocks back to the furnace of the rep before at its
start (`backToLoad`), the whole 150 s of a rep in one; the drill's `letLoadsGo` between reps did not stop it, only
`forgetCooking` did.

## 3. The cause

- `fetchable(load)` (`cook.ts`) is `!letGo && !death && taken < count`. The between-programs fetch back (`judgeCook`'s `back`)
  and the cut of a walk going away (`cookWanted`'s `back`) keep to it since 7x.
- `reclaimLoad(bot, within)`, called by `mc.gatherFood` at each step (`gatherFood.ts`, `LOAD_BACK_WITHIN` 160), did not: it
  returned `book.load` whenever there was one (let go, the death's or empty, at any distance), and else took the nearest of
  `book.left` within 160 as the load under way, whatever it was. `backToLoad` then walked there.
- So the model was told "not fetched back", and its next `mc.gatherFood` walked back all the same; a load left at a death was
  taken up from 160 away.

Confirmed on the server (section 5, the line arm): with the model's `leaveLoad` walk of 100 blocks the next call walked 97 of
them back at once.

The drill showed a second thing, on the line and on the fix alike, for loads not let go as well (open point 1): with the
reflexes on, as in every run, a load taken up from more than LEFT_AT (48) off is set aside again by the cook watcher within
the next tick (`cookWanted`: "a load far behind is no longer under way"); `backToLoad` walks the whole way on its own copy,
and `cookAll` at the furnace finds no load under way and ends at once: the walk takes nothing (`smoke1.log`: `back` at 0 s,
the watcher's `left` at 0.2 s, 97 blocks walked, the batch's `cooked: {meals: 0}` at 17.3 s 3 blocks from the furnace, its 6
beef left in it).

## 4. The change (`src/body/cook.ts`, behind `reclaimKnobs.fetchableOnly`, on by default; `RECLAIM_RCL1=off`: the line)

- `reclaimChoice(under, left, distance, within, fetchableOnly)` (new, pure): the load under way when there is one and it is
  fetchable (at any distance, as 6n built it); else the nearest fetchable one of the loads left behind within `within`. With
  the knob off it is the line's choice to the letter (the load under way whatever it is, else the nearest left within reach).
- `reclaimLoad` (the same signature; `mc.gatherFood`'s call unchanged): what `reclaimChoice` says. A load under way that is
  not fetchable (let go, the death's, empty) is **set aside with the loads left behind** (`book.left`, newest first, at most
  4), as the watcher's LEFT_AT move sets one aside, with a trace note `cook_watch {setAside, why}`; the nearest fetchable one
  left within 160 is taken up in its place, if any.
- Why set aside, not left as the load under way (the brief's question):
  - `cookAll` (the call's batch) starts no station while a load is under way: `judgeWaitCook` looks only at that load, and
    out of reach it does nothing; with raw meat carried `cookAll`'s idle clock is reset by the load each slice, so the batch
    would wait out the call's time beside nothing. Set aside, the batch's own station is placed as for any batch.
  - The COOKING line names a let-go or the death's load the same way under way or left (`leftWords`: "left behind: ...; left
    on purpose (leaveLoad)" / "left at your death ..."), so its words stay; Known places (`loadNotes`) and the death line read
    both lists and keep it.
  - The cook reaction and `takeBackFor` (the model's `mc.smelt` of raw food) take a left load within FETCH_RANGE back as the
    load under way between programs (`cookWanted`'s "a load left earlier that the bot came back to"), as before; so near the
    furnace, between programs, nothing differs from the line (crafting.ts's `bodyCookingAt` included).
  - In a run a let-go load more than 48 off is set aside by the watcher already; the set-aside here acts only within 48 (the
    drill's `near` case) or with the reflexes off.
- `gatherFood.ts` is not touched: its `if (load && ...)` and `backToLoad` need nothing new.
- Kept as they were: 6n's and 7x's fetch of loads not let go (a fetchable load under way is still returned at any distance, the
  ones left within 160), 10g's wait at the station (`cookAll`) and `UNREACHED`, 24d2's `onLandKnobs`, the Nether gate of 40.

### Model-facing text

No result line of `mc.gatherFood` and no fixed COOKING words change. What the model reads differs only in what happens: no
walk back to a let-go or the death's load, so no `backToLoad` stretch in the call's walked blocks and time. One case of the
COOKING line: right after a call that set a let-go load aside within 48, while raw food is carried and the body found no way to
cook it, the line now says why ("... carried raw, not cooked: `<why>`"), which it held back while the let-go load stood as the
load under way; between programs within 24 of the furnace the watcher takes it up again and the line is the line's.

## 5. Measurements

### 5.1 The drill (`src/body/reclaimRcl1.itest.ts`)

A pasture in the sky like `gatherFood.itest.ts`'s (grass, barriers, light blocks over the floor), x 17391 to 17541, z 17387
to 17413, by day, the reflexes on (as in a run), the vanilla profile, the book of chunks cleared each rep. Each rep: the kit (a
stone sword and pickaxe, 2 furnaces, 4 coal, 6 beef, saturation); `mc.gatherFood({ meals: 6 })` cut at 12 s (the carried
furnace set down at the field's west end, the 6 beef in it: `gatherFood.itest`'s batch left in its station); then the case;
then three cows 18 to 24 beyond the bot and `mc.gatherFood({ meals: 6, maxSeconds: 90 })`. Line (`fetchableOnly` off) and fix
(on) in turn rep by rep on one server.

- `leave`: the program's walk `mc.goTo(X0+100, { leaveLoad: true })` (api.ts `packFirst`: `letLoadsGo`, as in a run).
- `near`: the same walk to X0+36 (within LEFT_AT: the let-go load is still the one under way when the call begins).
- `cut` (the control): the load not let go; the bot set 100 off by command (a plain walk would take the load first:
  `packFirst`'s pack before leaving).
- `death`: the load marked as `cook.ts`'s death listener marks it (`l.death = true`; a real death respawns far off), the bot
  set 100 off.

Per rep: `back` (a `backToLoad` note), `toward` (the blocks walked toward the furnace: its distance at the call's start less
the least before the first kill, or in the whole call when none), `backS` (the `backToLoad` note to the batch's `cooked` note
after it), `kill` (s to the first beef or leather picked up), meals and the items cooked at the end, the stop, the call's
seconds, and whether the furnace still stands.

### 5.2 Line against fix (`drill.log`, test server 2, 2026-12-08, 54 minutes; 4 reps an arm, no rep lost)

Means over the 4 reps (ranges in brackets where they matter). `back`: reps with a walk back; `toward`: blocks walked toward the
furnace before the first kill; `backS`: the walk back and the batch at the furnace; `kill`: s to the first cow; meals carried
at the end; s: the call; standing: the furnace still where it was after the call.

| Case, arm | back | toward | backS | kill | meals | stop | s | standing |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| leave (100, leaveLoad), line | 4 of 4 | 96.9 | 17.3 | 43.6 (42.8 to 44.4) | 0 | time 4 | 88.7 | 4 of 4 |
| leave, fix | **0 of 4** | **0** | none | **5.3** (4.5 to 6.1) | **5** | time 4 | 78.6 | 4 of 4 |
| near (36, leaveLoad), line | 4 of 4 | 35.1 | 46.6 | none (target met at the furnace) | 6 | target 4 | 46.6 | 0 of 4 |
| near, fix | **0 of 4** | **0** | none | **6.0** (5.5 to 6.3) | 5.5 (5 to 7) | time 3, target 1 | 80.8 | 4 of 4 |
| cut (100, the control), line | 4 of 4 | 97.7 | 17.5 | 43.7 | 2.3 (0 to 3) | time 4 | 88.2 | 4 of 4 |
| cut, fix | 4 of 4 | 97.8 | 17.5 | 44.2 | 0.8 (0 to 3) | time 4 | 89.0 | 4 of 4 |
| death (100), line | 4 of 4 | 97.8 | 17.6 | 41.8 | 3 | time 4 | 98.9 (88.2 to 104.2) | 4 of 4 |
| death, fix | **0 of 4** | **0** | none | **5.6** (4.3 to 6.9) | 4.8 (3 to 6) | time 3, target 1 | 79.2 | 4 of 4 |

- **The fix**: no walk back to a load let go (8 of 8 reps) or left at a death (4 of 4); the call goes for the cows in sight at
  once (first kill at 5 to 6 s against 42 to 44 s) and cooks them in its own carried furnace (`cook_watch` `start` where
  `wait`), 3 to 7 meals by the end. The let-go or the death's furnace stays where it was with its load (the owner's rule: let
  go, or the death's; the COOKING line names it).
- **The set-aside path** (`cook_watch {setAside}`): 4 of 4 `near` fix reps (the let-go load still the one under way at 36) and 2
  of 4 `death` fix reps (the watcher had not set the death's load aside yet at the call's start: `why: "death"`). In each the
  call's batch then placed its own furnace and cooked (`near`: 5, 5, 7, 5 meals); without the set-aside the batch would have
  waited beside nothing (section 4).
- **The control** (`cut`, a load not let go): walked back to in both arms, 4 of 4 each, 97.8 blocks, as 6n has it.
- **What the line's walk back brought**: at 36 blocks (`near`, within LEFT_AT) the line took the let-go load out at the
  furnace (6 meals, 46.6 s, the furnace dug back): the food the model had let go, against the owner's rule. At 100 blocks
  (`leave`, `cut`, `death`, the line; and `cut`, the fix) the walk of 97 to 98 blocks took **nothing** in 16 of 16 reps: the
  load was set aside again by the cook watcher 0 to 0.2 s into the call (`cook_watch {left}`, LEFT_AT 48; whether the call had
  taken it up from the loads left behind or found it still under way), and the
  batch at the furnace found no load under way (`cooked: {meals: 0}` at 17.3 to 17.6 s, 3 blocks from the furnace; its 6
  beef left in it, the furnace standing in 16 of 16). In 3 of 4 `death` line reps the call took it up once more after its 60 s
  (`fetchAgain`) and walked back again at 81 to 83 s, running 10 to 14 s past its time (98.9 s mean). Open point 1.

### 5.3 The neighbours, on the fix

One rep of each on the fix (`neigh.log`, test server 2, 2026-12-08, 41 minutes; `REPS10G=1`, `GF1_ARMS=fix
GF1_REPS=1`): 41 tests, 39 green, 2 red.

| File | Green/red | Of note |
| --- | --- | --- |
| `src/body/smeltBack7x.itest.ts` | 5/0 | 7x's fetch of a load left by a flight (z1y-s7's iron), the danger that stays, the walk that takes the load first |
| `src/body/loot10g.itest.ts` | 6/0 | 10g's cooking, among them "mc.gatherFood with a load left in a furnace it cannot get to: no standing there waiting" (`UNREACHED`) |
| `src/body/cook.itest.ts` | 9/2 | the two red ones are the line's: "only the wood reserve's planks for fuel ..." and "a furnace made of 8 cobblestone at a table placed for it ...", 9/2 on the line in `docs/phases/merge-build.md` 5.2 too; the cook reaction's, neither reaches `reclaimLoad` (open point 5) |
| `src/body/gatherFood.itest.ts` | 13/0 | 6n's "a batch left in its station (the call cut while it cooked, the bot 50 blocks off): the next call walks back for it" green: the walk back to a load not let go is kept |
| `src/body/food8z.itest.ts` | 4/0 | |
| `src/body/gatherSurfaceGf1.itest.ts` | 2/0 | the fix arm, one rep each (the leg and the prey at z21c's cave mouth) |

## 6. Checks

- `npx tsc --noEmit`: clean.
- The unit tests of the files that import `cook` or `gatherFood` (27 files with `reclaimRcl1.test.ts`, `standstill10k.test.ts` and
  `spawnHandGuard.test.ts`; `unit-touched.log`): 234 of 234 green.
- `src/body/reclaimRcl1.test.ts` (new, 9 tests): the pure choice on both arms (a load let go, left at a death, empty: not
  reclaimed on the fix, reclaimed on the line; one left by a flight within 160 reclaimed and at 161 not, on both arms; the
  nearest fetchable one passed a nearer let-go one; the same for the load under way: let go, the death's or empty set aside, a
  flight's left within reach taken up in its place, one not let go returned at any distance), and `reclaimLoad` on a book
  (`noteSmeltLeft`, `letLoadsGo`, the death event): set aside and still named by `loadNotes` and the COOKING line ("left on
  purpose (leaveLoad)"), the line's walk back with the knob off.
- The whole unit suite once, `npx tsx --test --test-concurrency=1 "src/**/*.test.ts"` (`unit-all.log`): 5,050 tests, 5,043
  green, 5 skipped, 2 red: `src/brain/town/managers.test.ts`'s two, red on Windows on the line (`docs/phases/merge-build.md`).
- The drill (section 5): 4 of 4 tests green (the fix not walked back in `leave`, `near` and `death`; the control walked back on
  both arms).
- The neighbours (section 5.3): 39 of 41 green; the 2 red are `cook.itest.ts`'s two of the line.

## 7. Open points, each with a recommendation

1. **6n's walk back beyond LEFT_AT takes nothing, with the reflexes on, for a load not let go too** (not this round's case;
   section 5.2, 16 of 16 reps at 100 blocks, the `cut` control on both arms among them): `reclaimLoad` makes the load the one
   under way, the cook watcher's next tick sets it aside again (`cookWanted`: beyond LEFT_AT, 48, "no longer under way"),
   `backToLoad` walks the whole way on its own copy and `cookAll` at the furnace finds no load and ends at once (97.8 blocks
   and 17.5 s for nothing; the call takes it up again after 60 s and walks back once more when it went off again). 6n's own
   test (`gatherFood.itest.ts`, the batch left 55 off) runs with the reflexes off and never met it. So in a run the 7x rule
   ("fetched back unless critical for life") holds through the between-programs fetch within FETCH_FAR only, and
   `mc.gatherFood`'s walk back beyond 48 is lost time. Recommendation: a round of its own (rcl2), narrow and behind a knob:
   the load `backToLoad` walks to is taken up again as the load under way once its station is at hand (or the watcher's LEFT_AT
   move keeps off a load `mc.gatherFood` is walking back to), measured with this drill's `cut` case (line: 0 meals from the
   furnace in 4 of 4). Not done here: the brief keeps 6n's walk as it is.
2. **A fetchable load under way is still walked to at any distance** (6n, kept): with the reflexes on the watcher sets one
   beyond 48 aside first, so in a run only the loads left within 160 count. Recommendation: keep.
3. **Within FETCH_RANGE (24) of a let-go load, between programs, the watcher takes it up again and its 6j fetch takes the done
   food out** (`cookWanted`'s "a load left earlier that the bot came back to", `judgeCook`'s fetch: neither asks `letGo`; the
   line's, untouched): a let-go load set aside by `mc.gatherFood` near the bot comes back as the load under way after the call.
   No walk from afar; a player by his furnace takes his food. Recommendation: keep.
4. **The drill's simplifications**: the death's load marked by its flag as `cook.ts`'s death listener marks it (no real death:
   the arena's bot respawns at its spawn point, off the field); `cut` and `death` set 100 off by command (a walk of the
   program's would take the load first); a flat field, three cows, no other mob, by day; the empty load (all taken) checked by
   the unit tests only. Recommendation: accept.
5. **`cook.itest.ts`'s two red tests** ("only the wood reserve's planks for fuel: nothing burnt; four planks beyond it cook four
   beef" and "a furnace made of 8 cobblestone at a table placed for it ..., the table taken back"; in the second the body cooked
   nothing: no event, no furnace made, the table still carried): red on the line before this round (`docs/phases/merge-build.md`
   5.2, 9/2 on both sides). Both are the cook reaction's (the reflexes on, no `mc.gatherFood`), and `reclaimLoad` has one
   caller, `mc.gatherFood`'s step (`gatherFood.ts`), so neither reaches the change. Recommendation:
   not this round's; leave them to the round that takes up merge-build's list of tests red on the line (the fuel and table rules
   of the wood reserve), with a line rep beside a fix rep there.

## 8. The kept test server

Test server 2 (game port 127.0.0.1:25802, RCON 127.0.0.1:25902), a world of the tests' seed, left up with `--keep` for the
coordinator; the smoke job, the drill and the neighbours ran on it, one after the other. The drill's pasture is still in the
sky there: x 17391 to 17541, z 17387 to 17413, y 198 to 214, its barrier shell and light blocks (the floor's grass and the
air inside cleared at each rep's start). Nothing else of the round is on it.

## 9. Commits

- `f2201092` rcl1: mc.gatherFood walks back only to a load the body fetches back (reclaimKnobs.fetchableOnly): `cook.ts`
  (`reclaimKnobs`, `reclaimChoice`, `reclaimLoad`), `reclaimRcl1.test.ts`, `reclaimRcl1.itest.ts`.
- The commit after it: this record, and the drill's `cook_watch` notes printed with `RCL1_NOTES=on` (`reclaimRcl1.itest.ts`,
  test output only).

## The coordinator's review

The round's base was main `d7fce6f2`. The review checked the branch as committed (`1950fe9e`), then merged main into it (`95f2d336`). By then main had drw1 and zone1, and the merge gave no conflict.

- `npx tsc --noEmit` is clean after that merge.
- **Unit tests:** 222 of 222 across the 25 files that import `cook` or `gatherFood`, `reclaimRcl1.test.ts` among them.

### The code read
- **All of it is in `cook.ts`:**
  - `reclaimKnobs.fetchableOnly`, on by default; `RECLAIM_RCL1=off` gives the line;
  - the pure `reclaimChoice`;
  - `reclaimLoad` on it.
- `gatherFood.ts` is untouched; `reclaimLoad`'s one caller is its step.
- **`fetchable`** is 7x's own test: not let go, not left at a death, something in it. The between-programs fetch and the walk's cut keep to it already.
- **A load under way that is not fetchable** is put with the loads left behind, as the watcher's `LEFT_AT` does (the book's cap of 4 is the same as there).
  - The batch's station is then free for a new load.
  - The COOKING line, Known places and the death line still name it.
- 6n's and 7x's walk back to a load not let go is unchanged, and so are 10g's wait and `UNREACHED`.

### Server test
`reclaimRcl1.itest.ts`, `RCL1_ARMS=fix RCL1_REPS=2 RCL1_CASES=leave,cut,death`, behind the gate. It ran on test server 2 (the round's, kept with no job; it stays up).

| Case | Rep | Walked back | Toward the furnace | First cow | Meals | Furnace standing |
| --- | --- | --- | --- | --- | --- | --- |
| leave (100, `leaveLoad`) | 1 | no | 0 | 6.1 s | 5 | yes |
| leave | 2 | no | 0 | 6.3 s | 6 | yes |
| cut (control) | 1 | yes | 97.6 | 43.1 s | 3 | yes |
| cut | 2 | yes | 97.8 | 45.4 s | 0 | yes |
| death (100) | 1 | no, set aside | 0 | 6.3 s | 7 | yes |
| death | 2 | no, set aside | 0 | 5.7 s | 0 | yes |

These agree with the record's fix arm.
- No walk back to a load let go or left at a death.
- The control still walks back.
- `death` rep 2 ended the 89 s with no meal cooked. Its first cow fell at 5.7 s; the record's four reps had 4.8 meals on average. The review did not trace why; it is a sample of one.

### Model-facing text
None of `mc.gatherFood`'s result lines changed. The COOKING line has one new case: a let-go load within 48 set aside, with raw food carried and no way found to cook it, now says why. The request snapshot is unchanged.

### Open points
All are taken with the round's recommendations, by the owner's standing word.
- **Point 1** (beyond 48 blocks the flight's walk back takes nothing, because the cook watcher sets the reclaimed load aside again at once) is a bug from before this round, seen in 16 of 16 reps of both arms. It is a candidate round `rcl2`. The review's `cut` rep 2 shows it again (0 meals after walking 98 back).
- **Points 2 to 5** are kept as recommended.

Merged.
