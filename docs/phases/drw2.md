# Round drw2: a drowned in the sword's reach struck from the shore and on the way up for air

Branch `rework/phase-drw2` from main `d4cf1ddc` (drw1 merged), worktree `.worktrees/drw2` (`.env` copied, `node_modules` a
junction). Server tests with `npm run test:file -- --keep`, one job at a time behind the CPU gate (`tools/coordinator/gate.mjs`),
beside mon1, swim1, walk1, zone1 and rcl1. Scratch, not committed: the session's scratchpad `drw2/` (the job script `job.sh`, the
edit scripts `edits/*.py`, the trace reader `window.py`, the table `table.py`, the fixture views `cols.ts` and `top.ts`, the
copies of z23e's region files `region/r.0.0.mca` and `r.1.0.mca` and their big dump `z23e-big.json.gz`, the jobs' outputs
`runs/*.txt` and the per-tick samples `logs/<job>/`), and the wrapper `drw2ArmDrowned.itest.ts` of the re-run n3 (section 5),
written into the worktree for that run and deleted after it.

## 1. The case

The owner's word of 2026-12-08 (drw1's order):

> "he always lets himself get hit first before he strikes back himself. That is very dangerous behaviour, he can just strike
> quite normally, as he does otherwise, as soon as the mob is in reach"

drw1 built the strokes in the flight from drowned (`waterThreats.ts FlightStrikes`) and left two places where a drowned in the
sword's reach still struck at will (drw1's open points 1 and 2, taken as this round by the coordinator's review):

1. **At the shore, on land.** z23e (the line `bb0c2db4`, the wins archive's trace, 47.547 to 47.640 min, at night, full iron,
   the shield in the off hand, the iron sword held): the bot on a strip of sand one cell wide at (500.5, 63, 70.2) between a
   cliff and the sea, the water's top face level with the sand. Three `defend` reactions, "attacked by drowned from 0.8 blocks"
   (then 1.3, 1.3), each with the drowned's blow 14 to 120 ms after its start (20 to 18.9, 17.8, 16.6, the shield down), each
   stopped 0.6, 0.6 and 1.4 s later, "stopped: the drowned is back in the water: not gone after", no stroke made. The drowned
   was at (501, 63, 70.7), (501.3, 63.6, 70.5), (500.7, 63, 69.7): at the water's edge, its feet at the water's top face.
2. **The `surface` reflex strikes nothing.** z18c-s3 (the line of 2026-12-03, `snap-b04da667`): `surface` at 62.423 ("running
   out of air (8/20)", a swim of 2.1 s) with three blows of the drowned #12563 at the bot (62.427, 62.467, 62.511), and at
   62.885 (1.1 s) with two (62.898, 62.915). drw1's review, its `cornered` rep 1: 7 blows in the 11 s the `surface` reflex had
   the body, no stroke.

## 2. The cause

Read in the code of `d4cf1ddc`:

1. **The shore.** 6d's `waterThreats.ts drownedOutOfBounds` reads a drowned in the water as out of bounds while the bot is on
   land (and any drowned while the bot is in the water). Three places of `reflexes.ts` leave such a drowned alone: the answer to
   hits (base line 1121), the defend reflex's `nearestMelee` (2031) and its `attacker` (`intoTheWater`, 2046). A drowned the
   defend reflex does fight on land is fought under `boundedAgainstDrowned`, which stops the fight the moment the drowned reads
   as in the water again ("the drowned is back in the water: not gone after"). So a drowned in the water within the sword's
   reach of the bot on the bank is struck by nothing: in z23e the defend reflex began only when the drowned bobbed up with its
   feet at the water's top face (6d's `inWater` reads the cells of the feet and the eyes: out of the water then) and was stopped
   as it sank back, each time after its blow and before any stroke.
2. **The surface reflex.** `FlightStrikes` runs only inside `fleeDrowned`. The `surface` reaction (`underwater.ts
   breatheUnderWater` and `swimUp`) holds the body with no stroke, and while the bot is in the water no defend or answer to hits
   touches a drowned (6d). A drowned at the bot that rises for air strikes on its own cooldown.

## 3. The change

All of it behind `drownedReach.ts drownedReachKnobs = { shore: true, surface: true }`, both on by default;
`setDrownedReachArm(fix)` sets both together for the drill (the line: both off). drw1's `drownedStrikeKnobs` stay as they are
(on) in both arms.

- **`shore`: struck from where the bot stands at the water's edge** (`drownedReach.ts`).
  - `strikableFromShore(bot, entity)`: a drowned, alive, in the water or over it (its feet's or eyes' cell water, or water in
    the two cells under its feet: one a stroke knocked up out of the water is over it still), within the sword's reach and in
    sight (`vanilla.ts entityInReach`: from the eyes to its box), the bot not in the water (`shoreStrikeNow`, pure).
  - `drownedLeftAlone(bot, entity)` = 6d's `drownedOutOfBounds` but for one strikable from the shore. It takes the place of
    `drownedOutOfBounds` in the three places of section 2: the answer to hits, `nearestMelee` and `intoTheWater` (the
    `attacker`). Every other drowned is left alone as before: any while the bot is in the water, one in the water out of reach or
    out of sight.
  - `strikeFromShore(ctx, targetId)`, the stand: the keys let go (`clearControlStates`), nothing steers the bot; drw1's
    `FlightStrikes` started on its own switch (`on: () => drownedReachKnobs.shore`): the weapon taken into the hand once a
    drowned is within 8, the nearest drowned in reach struck on the weapon's cooldown, the look to it for the stroke and back at
    the next tick. It ends when none has been in reach for `SHORE_OUT_OF_REACH_MS` (2 s) with the one aimed at in the water
    ("out of the sword's reach in the water for 2 s: not gone after"), at once when none is in reach and the one aimed at is dead
    ("it is dead"), gone ("it is gone") or out on land ("it is out of the water and out of reach: left to the fight on land": the
    defend reflex's own fight on land takes it at its next tick), and when the bot is in the water ("the bot is in the water: no
    fight with a drowned there", 6d's). No walk, no key, no step toward the water: 6d's "never into the water" and "no chase" hold.
  - The defend reflex: a target strikable from the shore gets the stand in place of the fight (`defendFight`); a fight at one on
    land that `boundedAgainstDrowned` stopped as it went back into the water, still in reach, goes on as the stand, its words
    after the bound's ("stopped: the drowned is back in the water: not gone after; struck from where it stands ..."). One gone
    back into the water out of reach ends as before.
  - The answer to hits: one strikable from the shore gets the stand in place of `mc.attack`'s fight (which walks to its target).
- **`surface`: drw1's strokes beside the way up** (`besideTheWayUp`). Both starts of the `surface` reaction in `reflexes.ts` (the
  air running out or a bubble column pulling down, and 7i's watchdog of drowning hurts) wrap their way
  (`breatheUnderWater(ctx, () => swimUp(ctx, trail))`, untouched) in `besideTheWayUp(ctx, way)`: `FlightStrikes` started beside
  it on its own switch (`on: () => drownedReachKnobs.surface`), stopped when the way ends.
  - The way keeps the body: the strokes steer nothing, the look is off the way for one tick a stroke (drw1's look back).
  - No stroke while the hand is held: the hand's lock (a door set, a door's dig, an equip: `underwater.ts` and `doorAir.ts` take
    it), an item in use, and besides them the pathfinder's own dig or block set (`pathfinderHolds`: `bot.targetDigBlock`,
    `pathfinder.isBuilding()`, `isMining()`; the swim's plan may dig or build without the hand's lock).
  - The jump the way holds is held on through a stroke (`keepJump`): `shield.ts strike` on the ground with a mob to spare in
    the sweep's reach jumps itself and lets go of the jump after the stroke (`letGoOfJump`), which would let go of the way's
    jump too.
  - Its words after the way's, when it struck: "; struck N time(s) at a drowned in reach on the way up[, M killed]".
- **`waterThreats.ts`**: only what `FlightStrikes` needs to be started elsewhere: `FlightStrikesOptions` (`on`, `heldBesides`,
  `keepJump`) as a fourth argument of its constructor, read in its tick. Without options (the flight, `fleeDrowned`) it is
  drw1's as it was: the switch `drownedStrikeKnobs.flight`, the hand's lock and an item in use, the jump as `strike` leaves it.
  The flight's legs untouched (swim1's).
- **Kept**: drw1's flight strokes and its cornered fight (untouched, the same class); the trident rules (19a, 14n: the trident
  flights are read before the defend reflex in the tick; a drowned with a trident out of reach is left alone as before, one in
  reach is struck from the shore like any); 7s's zombie window on land (the stand strikes drowned only; `shield.ts` untouched);
  the shield rules (no shield between the strokes, drw1's word on the zombie kind: a drowned dies of strokes); flee first (5r's
  group flight is read before the defend in the tick and cuts a defend that holds the bot; a stand is a defend: `FIGHTS`, cut at
  `fleeAt`).
- **The heal rule** (heal before fighting; low health: no melee): the stand starts only where the defend reflex or the answer
  to hits would fight, and both are reached only above `fleeAt` (the low-health branch before the defend reflex in the tick; the
  answer to hits flees at low health, `low` before `shore`); a stand under way is cut at `fleeAt` like any defend (`FIGHTS`). It
  goes to no fight: it strikes a mob that is at the bot already, in reach, from where the bot stands, and never steps toward it.
  In the `surface` reflex the strokes come at any health, as drw1's in the flight: the way up is the reaction, the strokes only
  answer a drowned already in reach, and no stroke holds the way (section 4.3: the same rise on both arms).
- No line of the prompt, of a tool or of an error code. `breathing.ts`, `underwater.ts`, `shield.ts`: not touched.

## 4. Measurements

### 4.1 The drill

`src/body/drownReachDrw2.itest.ts`, the reflexes only (no program), `vanilla` perception, difficulty `easy`, `doMobSpawning`
off, the drowned summoned with nothing in their hands (tag `drw2`), the run's kit (iron armour, the shield in the off hand, the
iron sword, an iron pickaxe, food, blocks, doors). The arms: `DRW2_ARM=line` sets `drownedReachKnobs.shore` and `.surface` off
(main after drw1), `fix` leaves the defaults (both on); drw1's `drownedStrikeKnobs` on in both. The cases (the file's header
has them in full):

- `shore1`: the water arena's west shore at midnight, the bot on the grass at the water's edge, one drowned in the one-deep
  water of the beach 1.0 off. 30 s.
- `shore2`: the same and a second drowned in the two-deep water 2.5 off, in the sword's reach.
- `z23e`: z23e's own place (the fixture `drw2-z23e-bank`, read from the run's world), the bot where the run's stood, a drowned
  where the run's struck from (1.1 off), at night. 30 s.
- `cornered`: the `surface` reflex in 8f's hole with no way out (`drownStuck8f.itest.ts` `NO_WAY_OUT`), the bot at the foot of
  the water, held with the reflexes off until its air is 6 of 20, then a drowned 1.7 off beside it and the reflexes on; the
  iron pickaxe held (the run's). 20 s.
- `corneredsword`: the same with the stone sword held from the start (added after `cornered`, see 4.3).
- `deep`: the same in the lake's open deep water, the bot 5 under the water's top face, a drowned 2.0 off. 20 s.

Blows are the server's damage events whose cause is a drowned (`sourceCauseId - 1`), drowning (`DROWN_TYPE_ID`) apart.
A stroke is a `bot.attack` at a drowned that went through. "Before the reflexes' first tick" is a blow at 0.0 s, before
anything of either arm could act.

Jobs and servers (each pair line then fix):
- m1, all five cases: the line on test server 3, the fix on test server 1.
- m2, `cornered` and `deep` 6 more each: both arms on test server 3.
- m3, a variant `corneredhit` (a blow before the reflexes start): dropped, see 4.3.
- m4, `corneredsword`: both arms on test server 1.

### 4.2 The shore (6 reps an arm, every rep alive, 0 s in the water in every rep of both arms)

| Case | Arm | Blows (by rep) | Blows before the first stroke | At 0.0 s | Strokes | Kills | Lowest health (min / mean) | Farthest from the start |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| shore1 | line | 6 (1/1/1/2/0/1) | 5 | 0 | 29 | 6 | 18.9 / 18.9 | 4.0 |
| shore1 | fix | 3 (1/0/1/1/0/0) | 3 | 3 | 23 | 6 | 18.9 / 19.4 | 3.2 |
| shore2 | line | 12 (1/2/2/2/2/3) | 6 | 0 | 63 | 11 | 18.9 / 18.9 | 4.1 |
| shore2 | fix | 0 | 0 | 0 | 48 | 12 | 20.0 / 20.0 | 0.0 |
| z23e | line | 18 (2/3/5/1/2/5) | 2 | 2 | 25 | 2 | 18.8 / 18.9 | 18.5 |
| z23e | fix | 1 (0/1/0/0/0/0) | 1 | 1 | 20 | 3 | 18.9 / 19.8 | 0.4 |

- **The fix:** the first stroke at 0.3 s in every shore rep, the reflexes' first tick. Its only blows (shore1 3, z23e 1) came
  at 0.0 s, before that tick. It never stepped into the water. It stood where it was, 0.0 off in 13 of 18 reps; a knock moved
  it up to 3.2 (shore1 rep 1).
- **The line:**
  - It took its first stroke at 2.3 to 4.6 s at the arena's shore and at 0.8 to 1.0 s at z23e, each after the drowned's
    first blow at 1.0 to 1.1 s.
  - At z23e it played the run's case again: a `defend` "drowned 0.7 blocks away", then "stopped: the drowned is back in the
    water: not gone after". Then a `flee_drowned` "hit by a drowned ..., on land" walked it inland, 10.7 to 18.5 blocks in
    five of six reps.
- **Before the count:** one line rep of shore1 (rep 5) was hit before the count began (18.9 at the first sample). That blow is
  in neither column.
- **Kills:** about the same (the line's flight strokes and the defend reflex's fight on land kill too). The fix's come from
  where the bot stands.

### 4.3 The surface reflex: blows, and whether a stroke slows the rise

`deep` (open water, 12 reps an arm, m1 and m2):

| Arm | Blows (all in the `surface` reaction but two) | Strokes in `surface` | First stroke | Time to air | Rise in the first 0.6 s | Lowest air | Lowest health |
| --- | --- | --- | --- | --- | --- | --- | --- |
| line | 12 (1 each rep, at 2.4 to 4.4 s) | 0 | 4.3 to 4.6 s (`flee_drowned`, in the air) | 1.5 s (1.5 to 1.5) | 1.55 to 1.56 | 4 | 18.9 |
| fix | 0 | 12 | 0.3 s | 1.5 s (1.4 to 1.5) | 1.38 to 1.56 | 4 | 20.0 |

The strokes cost the rise nothing in open water: the same time to air and the same rise in the reaction's first 0.6 s (one fix
rep 1.38, the rest 1.55 to 1.56). The line's drowned struck the bot once in every rep (on the way up, or as it lay at the face).

`cornered` (8f's hole with no way out, the iron pickaxe held, 12 reps an arm, m1 and m2):

| Arm | Blows | Drowning hurts | Strokes | Kills | Lowest health (min / mean) | Stalled (to air over 9 s) | First stroke |
| --- | --- | --- | --- | --- | --- | --- | --- |
| line | 50 (2/9/2/2/2/2, 5/3/3/1/8/11) | 23 | 43 | 6 | 8.1 / 16.7 | 5 of 12, one with no air in 20 s | 4.1 to 20.1 s, mostly `flee_drowned` |
| fix | 12 (1 each rep) | 55 | 61 | 12 | 18.0 / 18.1 (18.0 in 11 reps, 18.8 in one) | 11 of 12 | 1.0 s every rep |

- **What the rise depends on.** The time to air is decided by when the drowned's first blow lands, not by the strokes.
  - In this hole a blow while the bot rises at about 1.0 s knocks it sideways under the stone at (-16256, 28, 13180). There
    `underwater.ts swimUp` (the jump alone) stays "still under water" for 9 s. The second `surface` then gets out by the
    swim's plan (2 blocks, 0.5 s).
  - A blow at 0.0 s, while the bot still lies at the foot, knocks it up the column instead: air in 0.6 to 0.7 s.
  - Across both arms:

    | First blow | Line, stalled | Fix, stalled |
    | --- | --- | --- |
    | at 1.0 to 1.1 s | 10 of 10 (with `corneredsword`'s line) | 11 of 11 |
    | at 0.0 s or before the count | 0 of 7 | 0 of 1 |

  - The one line rep whose first blow came after it was in the air (2.7 s) rose in 1.4 s.
- **The rise is the same in both arms.** In the reaction's first 0.6 s, with no knock yet, it is 0.92 to 1.05 blocks in both
  (m2).
- **Why the fix's stroke is no earlier here.**
  - The pickaxe in the hand costs one cooldown. The sword is taken at the first tick (0.3 s), and its first stroke can come
    only at 1.0 s, with the drowned's own first blow (drw1's point 4: the swap is a player's).
  - So with the pickaxe held the fix neither prevents the knock nor causes it.
  - The arms differ in how often the drowned struck at 0.0 s: line 6 of 12 (one of them just before the count began), fix
    1 of 12. That blow comes before either arm acts: the same kit, the same summon, and the reflexes are started only after
    the count begins, their first tick at 0.3 s. So the difference is the drowned's own timing.
  - Given no blow at 0.0 s, the first blow fell at 1.0 to 1.1 s in 5 of 6 line reps (the sixth at 2.7 s, after the air) and
    in 11 of 11 fix reps.
- **What the fix changes in the hole.**
  - The strokes: 2 to 11 blows a rep on the line, 1 on the fix.
  - Lowest health: 8.1 and 9.5 on the line in the two longest stalls (mean 16.7), 18.0 or 18.8 in every fix rep.
  - Every drowned killed (12 of 12; the line 6).
  - The drowning hurts are the stall's (the fix stalled more often, as above).

`corneredsword` (the stone sword held from the start, 6 reps an arm, m4, test server 1), the same hole without the swap:

| Arm | Blows | Drowning hurts | Stalled | Time to air | Lowest health (min / mean) | First stroke |
| --- | --- | --- | --- | --- | --- | --- |
| line | 22 (2/3/3/7/1/6) | 26 | 5 of 6 | 9.9 to 14.7 s, one 0.6 s (blow before the count) | 13.0 / 16.1 | 3.4 to 19.4 s |
| fix | 1 (at 0.0 s, rep 3) | 0 | 0 of 6 | 1.3 to 1.4 s, one 0.7 s (the 0.0 s blow) | 18.8 / 19.8 | 0.3 s |

- **The fix:** the stroke at the first tick (0.3 s) knocks the drowned off before its blow at 1.0 s. No knock, no stall: the
  bot is in the air in 1.3 to 1.4 s, as the unknocked line rep of `cornered` (1.4 s). Its rise in the first 0.6 s was 1.05 to
  1.19 blocks, the same as the line's reps with no knock yet (1.05 to 1.19).
- **The line:** every rep with the blow at 1.0 to 1.1 s stalled (5 of 6). The sixth was hit before the count began, knocked up,
  and reached the air in 0.6 s.

So a stroke does not slow the rise. Where it comes before the drowned's blow it saves the bot from the knock, and with it from
the stall. The stall itself is `swimUp`'s under a roof (open point 1).

`corneredhit` (m3, the line only):
- What it was: the drowned's blow before the reflexes start, as in drw1's `cornered`.
- Why it was dropped: that blow lifted the bot to the air in every rep (lowest air 4 to 6, no stall in the three that got to
  `surface`), so the case measured nothing of the way up. It is not in the file.
- The fix's job of m3 ran no test: the case was gone by then.

### 4.4 The heal rule in the drill

- `fleeAt` is 8 here: the run's kit, one drowned, nothing that raises it.
- No fix rep came near it. The fix's lowest was 18.0, so no stand started below it and none was cut by it.
- One line rep came down to 8.1, just above it: `cornered` rep 2 of m1, a stall with 9 blows and no stroke in the `surface`
  reaction.
- What holds it is the order of the tick and the answer to hits (section 3), and the unit tests of `drownedReach.test.ts`.

### 4.5 Blows before the count

Three reps had a drowned's blow between the summon and the count's start, read from the per-tick samples (health under 20 at
the first sample). All three are on the line, none on the fix:
- shore1 rep 5 (m1),
- `cornered` rep 4 (m2),
- `corneredsword` rep 5 (m4).

They are in no blow column. In the hole each lifted the bot up the column: those two reps reached the air in 0.6 to 0.7 s, and
they are counted with the 0.0 s blows in 4.3.

### 4.6 The neighbours

One rep of the fix each, and 6d's cases again on both arms: section 5.

## 5. Tests

- `npm run typecheck` (`npx tsc --noEmit -p .`): clean.
- `src/body/drownedReach.test.ts` (new, 5 tests), with drw1's `drownStrikeDrw1.test.ts` and `waterThreats.test.ts`: 22 of 22.
  - The pure decisions: `shoreStrikeNow`, the bot in the water, out of reach, out of sight, not a drowned; `shoreStandEnd`'s
    five ends.
  - `FlightStrikes`' options on a fake bot: `on` off strikes nothing; `heldBesides` holds the stroke; `keepJump` gives the
    way's jump back after `strike`.
  - `besideTheWayUp`: the way's outcome kept and the strokes' clause after it.
- The full unit suite once (`npx tsx --test --test-concurrency=2 "src/**/*.test.ts"`, 22.7 min): 5,052 tests, 5,044 passed,
  5 skipped, 3 failed.
  - `managers.test.ts`, two tests: the known red on Windows.
  - `pathBudget.test.ts` "a planning loop's turn": a timing assertion ("the next window has room") under the suite's load. It
    passed 8 of 8 alone, three times.
- The drill (section 4): every rep of both arms alive, 0 s in the water at the shore.
- The neighbours, one rep of the fix each, test server 1:
  - **n1:** 39 tests, 32 passed, 6 skipped (the cases the env leaves out), 1 failed. Files:
    - `drownStrikeDrw1.itest.ts` (`DRW1_ARM=fix`: `open1night`, `open2night`, `z24a`, `cornered`)
    - `drowned.itest.ts`
    - `shoreDrowned13a.itest.ts`
    - `drownStuck8f.itest.ts`
    - `tridentDodge19a.itest.ts` (fix)
    - `tridentFight19a.itest.ts` (its `flight` arm)
    - `tridentFlight14n.itest.ts` (fix)
    - `water6i.itest.ts`
  - **What n1 showed:**
    - drw1's four cases: all alive. Blows 0, 0, 0 and 1 (`cornered`, in the water). drw1's flight struck at 0.3 to 0.4 s in
      the three open cases. `cornered` is drw1's flight in 8f's hole (the drowned 4 off), not the `surface` reflex.
    - The stand at work in the neighbours:
      - 6d's "a drowned without a trident walking up": "the drowned is back in the water: not gone after; struck from where it
        stands ...", 0 hurts, never into the water.
      - 13a's `edge` (four defends after its flight out; the three whose ends its line shows are stands) and `corner` (two
        stands). Its `attack` made none (its flight only). All alive, out of the water.
      - drw1's `open2night` on land after its flight out: one stand, 2 strokes, the drowned killed. Before it, a fight on land
        stopped by 6d's bound ("the drowned is back in the water: not gone after") with no stand after it: the drowned was no longer
        strikable from the shore.
    - The tridents:
      - 19a's `swim`, `far` and `shore`: alive, 10.7, 11 and 7.5; `shore` starts at 6.
      - 19a's fight, the `flight` arm: alive, 17.5.
      - 14n: alive, lowest 5.
      - Each flown from or walled off as before.
    - 8f's four cases: green. 6i's twelve places: green.
  - **The red one** is 6d's "deep water at night, two with tridents ...: out onto the west shore": "no fight".
    - What happened: alive, out of the water and inland (local x 3.5, on the grass, 6 from the water). In the watch's last
      second a drowned stood 1.2 off on land, and the defend reflex began at it ("drowned 1.2 blocks away; stopped: reflexes
      stopped").
    - Why it is not drw2's: a drowned on land is the defend reflex's on both arms (6d's own "walking up" case). The stand needs
      one in or over the water. A drowned 1.2 off a bot 6 from the water stands on the grass, so no drw2 line was on that way.
    - The re-run (n3, both arms, `DROWNED_REPS=4`, all five of 6d's cases, through a scratch wrapper that sets
      `drownedReachKnobs` from `DRW2_ARM` and loads `drowned.itest.ts`; not committed):
      - line 14 of 14, fix 14 of 14, the case 4 of 4 on each arm;
      - the line made no stand; the fix made one, in the "walking up" case.
  - **n2:** 55 tests, 54 passed, 1 failed. Files:
    - `breathing.itest.ts`
    - `underwater.itest.ts`
    - `airPocket.itest.ts`
    - `lowWater7e.itest.ts`
    - `breathFlood12f.itest.ts`
    - `doorOnDoor21e2.itest.ts` (fix)
  - **What n2 showed:** the `surface` reflex's own server tests, its starts wrapped by `besideTheWayUp`, with no drowned in
    them. There `FlightStrikes` takes no weapon and strikes nothing. Green:
    - A, B and C of `underwater.itest.ts`: the swims, the doors, the bubble columns, the kelp;
    - `airPocket.itest.ts`' own but one: the pockets under a ceiling, the flooded tunnel, the head in a block, and "a drowned
      with a trident in the water" (4 of 4, swum or walked away from);
    - 7e's seven;
    - 12f's two;
    - 21e2's three.
  - **The red one** is `airPocket.itest.ts` 21e, "the same with 14s's climb by hand under way: the climb closes the water's
    way over its head itself, the air kept".
    - What happened: 14s's `dig_out` climb stopped for the air, the `surface` reflex swam the bot up, and the least air was 6.
    - Why it is not drw2's: the line's, as mon1's record found it (`docs/phases/mon1.md`, on main since mon1's merge, its
      open point 12). It failed the same there on the line with every mon1 knob off, and no drowned is in it.

## 6. Model-facing text

No line of the prompt, a tool's description or an error code changed; the request snapshot is unchanged. What the model reads
in a reflex's line changes so (on purpose: the next turn should know the bot fought the drowned where it stood, and not plan a
fight of its own at it):

- `defend` and `answer_hit` at a drowned in the water in reach from dry land: the outcome is now "struck from where it stands
  at the water's edge, never into the water: N stroke(s) at a drowned (or at K drowned) in reach[, M killed]; `<end>`", the end
  one of "out of the sword's reach in the water for 2 s: not gone after", "it is dead", "it is gone", "it is out of the water
  and out of reach: left to the fight on land", "the bot is in the water: no fight with a drowned there". Before: the answer to
  hits never started at such a drowned; the defend reflex never started at it, or ended "stopped: the drowned is back in the
  water: not gone after".
- `defend` whose fight on land the 6d bound stopped as the drowned went back into the water, still in reach: "stopped: the
  drowned is back in the water: not gone after; struck from where it stands at the water's edge, ..." (the bound's words kept
  first; before, the reaction ended with them).
- `surface`: when it struck, one more clause at its end: "; struck N time(s) at a drowned (or at K drowned) in reach on the way
  up[, M killed]". Its own words (`underwater.ts`) are unchanged.

## 7. Open points, each with a recommendation

1. **`underwater.ts swimUp` stalls under a roof after a knock.**
   - What: in 8f's hole a drowned's blow while the bot rises knocks it sideways under the stone beside the air column. The
     jump alone then rises no more, and the `surface` reaction ends "still under water" after 9 s. The second `surface` finds
     the air by the swim's plan in 0.5 s (2 blocks).
   - Where: 21 of 21 reps with the blow at 1.0 to 1.1 s, both arms (section 4.3). The line meets it as often; drw2 neither
     causes it nor mends it. The fix only spares the knock where its stroke comes first (`corneredsword`).
   - Recommendation: a narrow round on `underwater.ts` (or swim1's follow-up). When the jump's rise stops under a block with
     the air within the swim's plan's reach, take the swim's plan at once and do not wait out the reaction. Measure it with
     this drill (`DRW2=cornered`; both arms stall there today).
2. **The swap to the sword costs one cooldown.**
   - What: with the pickaxe in the hand, the first stroke comes at 1.0 s, together with the drowned's first blow.
   - Recommendation: keep. It is a player's swap (drw1's point 4), and the weapon is taken at the first tick already.
3. **drw1's own flight takes neither of the new options.**
   - What: `fleeDrowned`'s `FlightStrikes` takes neither `heldBesides` (the pathfinder's own dig or block set) nor
     `keepJump`. They are this round's, for the `surface` way only.
   - Recommendation: opt the flight into both when swim1 (which owns the flight's legs) is merged, with drw1's drill
     (`drownStrikeDrw1.itest.ts`) as the measure. Not here: the flight's legs are swim1's.
4. **The low-health branch is untouched.**
   - What: below `fleeAt` the branch reads its own `readMelee`. What it does with a drowned at hand in the water is as on the
     line, and no rep of the drill came there (lowest 8.1).
   - Recommendation: nothing now. The heal rule's `lowNoMelee` comes first there; take it up only on a run's evidence.
5. **A blow before the reflexes' first tick cannot be struck first.**
   - What: the drill's blows at 0.0 s (shore1 3, z23e 1 on the fix).
   - Recommendation: nothing. Its first tick is the earliest any reflex acts.
6. **After a blow during a stand, 6d's flight on land comes first in the tick.**
   - What: 6d's flight on land ("hit by a drowned ..., on land", `waterThreat`) is read before the defend reflex in the tick.
     A blow during a stand from a drowned that has drifted out of reach would hand the bot to that flight inland.
   - Not seen: no fix rep of the drill had a blow during a stand.
   - Recommendation: keep (flee first). Look at it only if a run shows a stand broken off so.

## 8. Files and lines

- `src/body/drownedReach.ts` (new): the header (the cases, the knobs, what is kept, the heal rule); `drownedReachKnobs`,
  `setDrownedReachArm`, `SHORE_OUT_OF_REACH_MS`, `shoreStrikeNow` (pure), `overWater`, `strikableFromShore`, `drownedLeftAlone`,
  `ShoreStandView`, `shoreStandEnd` (pure), `strikeFromShore`, `pathfinderHolds`, `besideTheWayUp`.
- `src/body/drownedReach.test.ts` (new): the pure decisions, `FlightStrikes`' options and `besideTheWayUp` on a fake bot.
- `src/body/drownReachDrw2.itest.ts` (new): the drill of section 4.
- `src/body/testing/fixtures/sites/drw2-z23e-bank.json.gz` (new): z23e's bank (488 56 58 to 514 70 82), read offline from
  copies of the wins archive's region files `r.0.0.mca` and `r.1.0.mca` (`regionSite.ts`).
- `src/body/waterThreats.ts`: `FlightStrikesOptions` (new, before `FlightStrikes`); `FlightStrikes`' doc comment (one sentence),
  its constructor's fourth argument `options`, and in its tick the switch (`on`), the hand's other hold (`heldBesides`) and the
  way's jump held on through `strike` (`keepJump`). The flight's legs and `fleeDrowned`: not touched.
- `src/body/reflexes.ts`, every line touched (line numbers of the branch):
  - 77 to 78, the imports: `drownedOutOfBounds` no longer imported from `waterThreats.ts`; `besideTheWayUp`,
    `drownedLeftAlone`, `strikableFromShore`, `strikeFromShore` from `drownedReach.ts`.
  - 1122 to 1125, the answer to hits (`onHurt`'s unanswered hits): `drownedLeftAlone` in place of `drownedOutOfBounds`, and
    `const shore = strikableFromShore(bot, entity)` (two comment lines).
  - 1146 to 1147, inside its `answer_hit` reaction after the enderman's line: `if (shore) return strikeFromShore(ctx,
    entity.id)` (one comment line).
  - 1947 to 1948, the `surface` reaction's start (the air running out, a bubble column): its way wrapped in `besideTheWayUp`
    (one comment line).
  - 1955, the `surface` reaction's start of 7i's watchdog (drowning hurts unanswered): the same wrap.
  - 2038, the defend reflex's `nearestMelee`: `drownedLeftAlone` in place of `drownedOutOfBounds`.
  - 2053 to 2055, its `intoTheWater` (the `attacker`): the same (two comment lines).
  - 3326 to 3335, the defend reaction's start: a target strikable from the shore gets `strikeFromShore` in place of the fight
    (two comment lines; the Weakness bound stopped after it as below).
  - 3349 to 3351, the defend fight's `catch`: a fight the 6d bound stopped, the drowned still strikable from the shore, goes on
    as the stand (two comment lines).
  Nothing else of `reflexes.ts`; zone1's lines and the rest of the defend reflex as they were.
- `src/body/breathing.ts`, `src/body/underwater.ts`, `src/body/shield.ts`, `src/body/flightStall.ts`: not touched.

## 9. Test servers

Every server test ran with `npm run test:file -- --keep`, one job at a time behind the gate. Each job took the first free
kept test server. No job of the round holds either now. Test server 3 is the round's kept server: up, no job on it. Test
server 1 was taken by another round's job (rcl2's `test:file`, on 2026-12-09) after drw2's last job on it had ended.

- **Test server 3** (game 127.0.0.1:25803, RCON 127.0.0.1:25903, `server-data-test-3/`): the smoke job, m1's line, and both
  arms of m2.
- **Test server 1** (game 127.0.0.1:25801, RCON 127.0.0.1:25901, `server-data-test-1/`): m1's fix, m3, both arms of m4, the
  neighbours (n1, n2) and the re-run of 6d's case (n3).

## The coordinator's review

The round's base was main `d4cf1ddc` (drw1 merged). The review checked the branch as committed (`1d6d0738` after the merge), then merged main `db55e7e4` into it. main had added zone1, rcl1, mon1 and walk1. `reflexes.ts` merged on its own, with no conflict.

- `npx tsc --noEmit` is clean.
- **Unit tests:** `reflexes.ts` is central, so the whole suite ran at concurrency 2: 5,103 tests, 5,096 pass, 5 skipped, 2 fail. The 2 are the known Windows reds of `src/brain/town/managers.test.ts`.

### The code read
- **`reflexes.ts`:** only the lines the record's section 8 names.
  - 6d's `drownedOutOfBounds` becomes `drownedLeftAlone` in the answer to hits, `nearestMelee` and `intoTheWater`. It differs only for a drowned strikable from the shore: in the water or over it, in reach and in sight, with the bot not in the water.
  - The answer to hits gives such a drowned `strikeFromShore` after the low-health flee, the blaze cover and the enderman.
  - The defend start gives it the stand in place of the bounded fight. A fight that 6d's bound stopped with the drowned still strikable goes on as the stand.
  - Both `surface` starts are wrapped in `besideTheWayUp`.
- **`drownedReach.ts`:**
  - **The stand:** clears the keys, takes no step, and runs drw1's `FlightStrikes` on the cooldown. It ends 2 s after the last drowned in reach, at once when the target is dead, gone or out on land, and when the bot is in the water.
  - **The way up:** the strokes beside it hold off while the hand is held (the lock, an item in use, the pathfinder's own dig or build), and the way's jump is kept.
- **`waterThreats.ts`:** `FlightStrikes` takes options as a 4th argument. drw1's flight passes none and is unchanged.
- **Model-facing text:** only the reflexes' outcome lines ("struck from where it stands at the water's edge, never into the water: ...", "; struck N times at a drowned in reach on the way up").

### Server test
`drownReachDrw2.itest.ts`, `DRW2=shore1,z23e,corneredsword,cornered DRW2_REPS=2 DRW2_ARM=fix`, behind the gate, on test server 3 (the round's kept server; it stays up). 8 of 8 tests pass.

| Case | Review (fix, 2 reps) | The record's fix arm |
| --- | --- | --- |
| shore1 | 0 blows, 4 strokes, 1 kill, first stroke 0.3 s, 0 s in the water, did not move | 3 blows (all at 0.0 s), first stroke 0.3 s |
| z23e | 0 blows, 3 strokes, the stand ended "out of the sword's reach in the water for 2 s: not gone after", did not move | 1 blow (at 0.0 s), stood |
| corneredsword | 0 blows, air in 1.4 and 1.3 s, lowest air 4, 1 kill | 0 stalls, air in 1.3 to 1.4 s |
| cornered (pickaxe held) | 1 blow at 1.0 s with the first stroke, then `swimUp` "still under water" for 9.1 s, air at 10.0 and 10.2 s, lowest air -1, 5 drowning hurts, lowest health 18.0, 1 kill | stalled 11 of 12, lowest 18.0 |

The `cornered` stall is the line's too. The record's section 4 shows the knock at 1.0 s stalls 10 of 10 on the line and 11 of 11 on the fix. It is `swimUp`'s under a roof, not this round's.

One `MaxListenersExceededWarning` (25 `physicsTick` listeners) showed in `cornered` rep 1. The same warning stands in earlier rounds' logs (19d's), so it is not new here. No listener is left behind: `FlightStrikes.stop()` runs in every `finally`.

### Open points
All are taken with the round's recommendations, by the owner's standing word.
- **Point 1** (`swimUp` stalls under a roof after a knock; drw1's point 3 is its neighbour, the walk to land in 8f's hole letting go of the jump) is a candidate round. It is started after swim1 is merged, since swim1 works in `underwater.ts` and `swim.ts`. Measure it with `DRW2=cornered` and drw1's `cornered`.
- **Point 3** (drw1's flight opted into `heldBesides` and `keepJump`) goes with that round.
- **Points 2, 4, 5 and 6** are kept as recommended.

Merged.
