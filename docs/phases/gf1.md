# Round gf1: mc.gatherFood keeps to the surface, its walks do not go down into caves

## The owner's word (2026-12-07, translated)

"Also make sure the bot doesn't walk into caves in the gatherFood skill. Every time it comes upon a cave entrance it walks in
without a second thought and goes deep down, always just like server 1 right now. It is back outside, but still, a bot in
gatherFood should simply stay at the surface and not go deep into caves."

His standing rules beside it: food is gathered at the surface, early, in one go once the rest of the gear stands; no caves
without full gear, and caves only as the mining opens them; no world-fixed values.

## The cases

All are a leg of the call (`gatherFood.ts walkLeg`) whose end had no height: the `gather_food` leg note's `to` has `x` and
`z` only.

- **z22a** (snap-69573e66, test server 1, still running; trace read only):
  - The call of 99.61 min began at (969, 65, 134). Its first leg south ended at (969, 174) (no height either, on open
    ground). The second leg south, from (971, 81, 173) at 100.00 min, went to the column (971, 213) with no height.
  - The `state` records of that leg: down a slope to (976, 66, 178) at 100.17 min, then down into the ground: (980, 58, 188),
    (972, 46, 199), (975, 35, 210) at 100.42 min. That is 46 below the leg's start, and 51 under the top of the leg's column
    (84; the climb's goal was 85). The note at 100.44 min: "leg south to {x: 971, z: 213}, moved 61".
  - The call's next step was its climb from (972, 34, 212) to the surface: "climbed from 34 to 90", 50 s.
  - The world is live, so where the cave's mouth lies between (976, 66, 178) and (980, 58, 188) is not read.
  - The call of 111.40 min: a leg north from about (999, 73, 183) to the column (999, 163), no height. It went down to
    (998, 60, 170) by 111.83 min, and the call's next step climbed from (998, 54, 164) ("climbed from 54 to 75").
  - The other XZ legs of the z22 traces (z22b 14.38 min, z22c 8.89 min) lost 12 to 14 blocks of height. Their worlds are not
    read, so it is not known whether those legs went under cover or only down a slope. Every leg whose end had a height
    stayed within the band that end was chosen in.
- **z21c** (snap-4cf14b9f, 100.15 to 103.67 min; its world saved beside the trace and read here offline from a copy):
  - From (981, 68, 986) a leg south went to the column (981, 1026). That column lies under a mountain whose top is 118.
  - The way went in at a cave mouth 5 to 8 blocks east of the start (y 64 to 67) and on through the cave under the
    mountain. It stuck at pointed dripstone at (986, 50, 1031). The climb back up took 3 minutes through 66 blocks of rock.
- **z21e** (snap-4cf14b9f, 7.94 min): the same pattern, 28 down under a hill, and a climb of 35 s.

## The cause

`legEnd` (gatherFood.ts) first looks for open ground in sight in the heading's sector, within 8 of the feet's height; that
end has a height. With none in sight (woods, a hill, a mountain), it falls back to the column at 40 (or 20) along the
heading, checked only for water at its top (`dryColumn`), and returns `{x, z}` with no height. `mc.goTo` then walks to the
column (`nav.ts walkThere`, `GoalNearXZ`), and the goal is met in any cell of that column at any height. mineflayer-pathfinder
weighs a cell in a cave under the column like one on top of it. Under a mountain, the way down a cave mouth near the start is
far cheaper than the climb over the mountain, and the walk took it. Nothing in the call's walks weighed how far below the
surface a step lies:
- the plugin's drops and digs are free to go down;
- `bareCave.ts` (a cave walk refused out of full gear) applies only out of full gear or with no food;
- 9q's walk veto in `nav.ts` guards caves only by the trap's rules.

The call's other walks have the same opening:
- the walks to prey (`huntOne`: `wayTo`, the walk nearer, the fight's follow), to a plant (`mine`), to food lying
  (`runGoal`), and away from a hostile (`avoid`, an XZ goal again) set no limit on depth;
- prey, plants and food lying are chosen by sight alone, so a cow seen down a cave mouth was hunted in it.

## The change

### `src/body/gatherSurface.ts` (new)

- **Below the surface** (`belowSurfaceTest`, pure on a block lookup): a cell is below the surface when SURFACE_ROOF (3) or
  more full blocks that are no tree parts lie over its head (at y + 2 and up) in its column, or when it lies lower than
  OUTSIDE_FROM_Y (56).
  - The roof is `bareCave.ts`'s (ROOF_SOLID 3), and the tree parts are `caves.ts TREE`. So a cell under a tree, under a
    ledge of two, or under a house's roof is not below the surface.
  - The height is `caves.ts`'s: under 56 a cell under the open sky is a ravine's or a pit's floor.
  - Each column is read once from 64 over the walk's start down.
- **A walk's cell below the surface** (`walkBelowTest`, the test of the walks): a cell lower than 56, whatever it holds, or
  a cell below the surface by the test above that was open when the walk first looked at it (air, plants, water: a cave's, a
  ravine's, a tunnel's that is there) and that the call did not dig itself.
  - Rock above 56 that the walk digs through, and the cells the call dug before, are the bot's own stair, not a cave. The 6n
    server test found this (see "Tests and checks"): the bot climbs out of a sealed cell at the foot of a block of rock 11
    high by its own stair, and the only cheap way down to the chickens at the block's foot is that stair again, under 3 and
    more of rock.
  - The call's digs (`watchOwnDigs`): mineflayer's `diggingCompleted`, held for the call. The listener is put back at each
    physics tick when gone, as `fallLog.ts`'s is (13b): mineflayer-pathfinder's reset while it digs takes every
    `diggingCompleted` listener away (run 4 below lost the record so).
  - Each cell is judged once per walk, because the plugin plans again after every block it digs (its `blockUpdate`), and the
    cell just dug must stay the walk's own.
- **A leg's end at a column** (`surfaceEnd`): the cell over the column's top, with its height given, when that top is dry
  (no water, lava or sea plants) and within LEG_RISE (24) of the feet. This is the band the line's `dryColumn` read in.
- **`keepToSurface(ctx, work, say)`**: a walk of the call, started at the surface, kept there.
  - The plugin's step rule (one more entry in `exclusionAreasStep`, laid and taken back as `blocks.ts withNoWaterSteps`
    does): no move into a walk's cell below the surface (`walkBelowTest`). The rule is off while a reaction runs, because
    the reflexes' walks are their own.
  - The walk's veto (`nav.ts withWalkVeto`, after any veto the context already holds): every plan of the walk is read, and
    one with a cell below the surface is refused before a step of it. This covers a drop's landing, which the plugin does
    not weigh. The refusal is "unreachable", and its words go to the trace as a `gather_food` `surface` note.
  - A walk that starts below the surface (by the cover alone, `belowSurfaceTest`) is the line's: the climb up and the way
    out are not this round's.
  - Out of the overworld (the Nether is all under its roof) and with the knob off, the walk is as before.
- **The knob**: `surfaceKnobs.on`, default on; `GATHER_SURFACE=off` in the environment gives the line.

### `src/body/gatherFood.ts`

- The call holds `watchOwnDigs` from its start to its end, so the cells it digs (its climb's stair) are its walks' own.
- `legEnd`: with the rule on, a stand in sight that is below the surface is no end. The fallback column gets its height
  (`surfaceEnd`), and a column far over or under the feet, or under cover at its top, is no end. Then the heading is left
  for another, as a wet column was. The trace note says so: "no ground at the surface that way in reach".
- The leg's walk (`walkHeading`, split from `walkLeg` so a server test can walk one leg toward a heading given:
  `walkLegToward`) runs under `keepToSurface`. A refused way is the leg's `failed`, and the heading is blocked for that spot as
  before.
- Prey (`preyAbout(.., surface)`, the call's own looks: the choice in sight, the leg's stop for prey, the heading's view),
  plants (`forageInSight`) and food lying (`foodOnGround`) below the surface are not chosen. Prey gets `below` and
  `preyOrder` leaves it out.
- `huntOne(.., surface)`: in the call's own hunt, the way to the prey, the walk nearer and the fight run under
  `keepToSurface`. A prey that goes below the surface during the fight is left ("not followed in"), and the try is skipped
  like a failed one. wayFood.ts's `huntPrey` (13y) stays the line.
- `takePlant`, `pickUpFood` and `avoid` run under `keepToSurface`.
- The chickens' last hunt at the call's end (`chickens.ts huntChickens`, called from the call) runs under `keepToSurface`,
  and a chicken below the surface starts none. `chickens.ts` itself is not changed.
- Not touched:
  - the climb up at a step's start (`climbUp`, 6n, 6t, 21e);
  - the fetches of stone, logs and coal for the cooking (`collect`);
  - the step off a hurting block;
  - the reflexes.

### What the model reads

Nothing changed: no prompt line, tool, `mc` function or error text. The new words are trace notes only: `surface` notes
and the leg's `failed` note. The call's `stoppedBecause` reasons are as before.

## Measurements

### The place

`src/body/testing/fixtures/sites/gf1-z21c-mouth.json.gz`: z21c's saved world (snap-4cf14b9f), the box (955..1020, 40..125,
970..1045), read offline from a copy of its region files with `regionSite.ts` (58 states, 39,011 runs). Read from the same
copy:
- the start of the run's leg on the grass at (981, 69, 986);
- a cave mouth 5 to 8 blocks east of it, open at (986..989, 64..67, 986..988), and a second one at (996..1000, 71..75,
  988..989);
- the cave under the start and south under a mountain: 3,312 open cells under cover in the box, y 40 to 81;
- the leg's column (982, 1027) with its top at 118, and the half-length column (982, 1006) with its top at 102.

The world was saved after the run's later digs (open point 6). Outside the box the test server's own world lies.

### The server test (`src/body/gatherSurfaceGf1.itest.ts`)

Arms: `surfaceKnobs.on` off (the line) and on (the fix). Day, mobs off, the vanilla profile, the reflexes on. Kit: a stone
sword and pickaxe, cobblestone, a furnace, 8 coal, a crafting table, 4 logs.
- **leg**: from the run's start, one leg south as the call walks it (`walkLegToward`, heading 4, 45 s), the body's chores
  between programs held off (`holdIdle`) as inside the call's program.
- **prey**: from the open sky over the mouth at (986.5, 68, 985.5):
  - a cow down in the cave at (990.5, 64, 990.5), under 10 of rock, 7.5 off and in sight;
  - two cows on the open grass north at (980.5, 67, 978.5) and (984.5, 67, 977.5), 9.2 and 8.3 off;
  - all three still (NoAI). The program: `mc.gatherFood({ meals: 30, maxSeconds: 60 })`.
- Measured every 100 ms: the feet's lowest height, and the seconds below the surface (the round's own test,
  `belowSurfaceTest`: under three or more of rock, or under y 56), in the place and in all.

Run 2 (the line, and the fix with the first rule, every cell under cover refused), test server 3, 2026-12-07, 12 minutes,
3 reps an arm: 4 of 4 tests green. The fix arm again with the walks' rule on open cells (see "Tests and checks"): run 3 (the
call's own digs recorded, the listener not yet put back), test server 5, 12 minutes; run 6 (the final code), test server
1, 12 minutes; 3 reps each, 2 of 2 green each.

| Case, arm | Lowest feet | Seconds below the surface | Where it ended | Food got (kills) | Cave cow |
| --- | --- | --- | --- | --- | --- |
| leg, line | 49, 49, 49 | 28.8, 28.6, 29.0 | stuck at (986.1, 50, 1030.9), "no progress for 12 s"; moved 48 | | |
| leg, fix | 69 (no walk) | 0, 0, 0 | at the start: "no ground at the surface that way in reach", the heading left | | |
| prey, line | 64, 64, 63 | 12.4, 53.6, 9.8 | climbed out twice (64 to 76, 63 to 79); once stayed in the cave to the end, cooking there | beef 3, 3, 4 (cows 3, 1, 2) | killed 3 of 3 |
| prey, fix | 67, 67, 67 | 0, 0, 0 | on the grass by the cows | beef 3, 3, 4 (cows 2, 2, 2) | left 3 of 3 |
| leg, fix (run 3) | 69 (no walk) | 0, 0, 0 | as in run 2 | | |
| prey, fix (run 3) | 67, 67, 67 | in the place 0, 0, 0; in all 10.9, 0, 0 | rep 1 out of the place at (1022, 91, 970), reps 2 and 3 on the grass by the cows | beef 2, 6, 6 (cows 2, 2, 2) | left 3 of 3 |
| leg, fix (run 6, final) | 69 (no walk) | 0, 0, 0 | as in run 2 | | |
| prey, fix (run 6, final) | 67, 67, 67 | 0, 0, 0 | on the grass by the cows | beef 4, 3, 3 (cows 2, 1, 2) | left 3 of 3 |

- **leg**: the line walks the run's leg as in z21c, rep for rep. It goes in at the mouth east of the start, down through the
  cave, under the mountain to y 49, and sticks at (986, 50, 1031), the run's own place (pointed dripstone). The fix gives the
  leg no end that way: the columns' tops are 34 and 50 over the feet. No step is taken; the call takes another heading.
- **prey**: the line hunts the cow in the cave first, every rep (it is the nearest cow).
  Each rep spends 10 to 54 s under cover. Twice the call's own climb (6n) took the bot 12 and 16 back up; once it stayed in
  the cave to the end, cooking there. The fix leaves the cave cow and hunts the two on the grass, never below the surface.
  The food got is the same, 3, 3 and 4 beef each way: the line's extra cow only cost time.
  Most of each rep's last 30 s is the body's own cooking (the `cook` reflex at its placed furnace).

- **runs 3 and 6, the walks' rule on open cells**: the leg as in run 2. Run 6 (the final code) as run 2's fix: the cave cow
  left, the cows on the grass hunted, never below the surface; in rep 2 the call's 60 s ran out with one cow on the grass
  left (the body's cooking took the rest of the time).
- In run 3 the cave cow was left in all 3 reps and the two on the
  grass were taken. In rep 1 the call then walked legs east and north-east out of the place into the test server's own world.
  Its last leg, to (1040, 95, 945) and 21 over the feet, climbed from 76 to 91 in nearly one column at (1020..1022, 970..973)
  from 40 to 60 s. That is the plugin's stair dug up through a cliff toward the leg's end, under 3 and more of rock by the
  measure (10.9 s). It is no cave: the walks' rule refuses open cells under cover and allows rock it digs, and the feet were
  never lower than 67 (open point 9).

Run 1 (a first version of the test, test server 2, 3 reps an arm; not the final measurement):
- leg: without the hold, the body's chores between programs took the leg's walk over after 8 to 19 s. The line was already
  under cover in 2 of 3 by then (feet 59, 6.4 and 4.3 s below); the fix was the same as in run 2.
- prey: from the mouth's rim at (988.5, 66, 986.5). That start is under an overhang, so the call's own climb (6n) took the bot
  4 up first, and the cave cow was out of sight from there. Neither arm hunted it, and neither went below the surface in the
  place (line beef 2, 3, 4; fix 3, 3, 4). The start was moved to the open sky for run 2.

## Open points

1. **The cooking's fetches are not under the rule.** `collect` of 8 stone for a furnace, of logs, and of coal ore in sight
   (6o) walk as before. Coal ore seen in a cave mouth's wall could still draw the bot a few blocks in; collect's own rules
   (sight, `dryOnly`, 9q's cave guard) are all that hold it.
2. **The fight's follow has no veto.** `attack` follows with `GoalFollow`; its plans are not judged by the walk veto. The step
   rule still forbids moves into cells below the surface, and the watch in `huntOne` leaves a prey that goes below the
   surface within 100 ms. A drop's landing in a fight is therefore not refused before the step, only stopped after it.
3. **A start below the surface is the line's.** The walks of a call that begins under cover, or of a step that begins there
   after a climb that ended under an overhang of three or more, are not kept: the climb up is not this round's.
4. **Mountains give fewer ends.** A column whose top lies more than 24 over or under the feet is no end now; the line took
   it at any height. On a mountain's flank more headings are blocked, and the call may stop with "no way on" sooner there
   than before. In the measured place the run's leg south is left: its two columns' tops lie 34 and 50 over the feet.
5. **Ground under y 56 counts as below the surface.** A dry valley, a dried lake bed or a beach of a low world under 56 is
   no ground for the call's walks. That is `caves.ts`'s line, and it is rare in the generated worlds of 1.21.
6. **The measured place carries the run's own later digs.** z21c's world was saved at the run's end; the bot dug in it from
   86 to 137 min (a climb's shaft, filled with cobblestone, and the way it dug in the cave). The leg of 100.15 min met the
   world without the later digs.
7. **z22b and z22c.** Their XZ legs that lost 12 to 14 of height are not read against their worlds; a slope or a cave mouth
   is not known.
8. **The step rule's cost.** The plugin asks the rule for every cell of every move it weighs. Each column is read once per
   walk (some 80 lookups) and then kept in a map by number. The fix's walks in the measurement found their ways; the rule's
   cost on a long search is not measured by itself.

9. **A walk may dig through rock under cover.** The walks' rule refuses a cell under cover only when it is open (a cave's,
   a ravine's, a tunnel's that is there) and allows rock the walk digs, and the call's own earlier digs (its climb's stair).
   So the plugin's own stair up or down a cliff, under 3 and more of rock, is allowed above y 56, as it was on the line (run
   3, prey rep 1: 10.9 s in such a stair up to a leg's end 21 over the feet). A dug way that breaks into a cave stops at its
   open cells. Counting every covered cell refused the 6n test's way down from the top of a block of rock (its own climb's
   stair) and left the chickens at its foot.
10. **The record of the bot's own digs is the call's.** A stair dug by an earlier call, or by a program before the call, is
   open and under cover to the next call's walks, and refused. A call that climbed out and ended on a pillar's top, called
   again there, would not take its own stair down again. The open-ground legs and the drop-free ways still apply; no run has
   shown it.
11. **The 6o night test (in full gear, cows hunted at night) failed once** in the first neighbour run on the fix (stopped at
   night, health 7 of 20 with nothing that heals) and passed in the three runs after it: twice on the fix (runs 3 and 4) and
   once on the line (run 3). Not taken as gf1's.

## Questions

Each is taken with its recommendation (the owner's standing word).

1. **Should the cooking's fetches (stone, logs, coal) keep to the surface too?** Recommendation: not now. They are short,
   in sight, and the owner's rules for coal ("mine the coal too", ore by mining) want coal taken where it shows. Put them
   under the rule when a run shows a fetch going down a cave.
2. **Should a column more than 24 over or under the feet stay no end?** Recommendation: yes. The line's band was 24 too; a
   leg that must climb 50 is no leg of a food search but a climb of a mountain, and the open-ground ends in sight still
   give the call its ways. Measure it in the next z runs (the count of "no way on").
3. **Should `mc.goTo` itself refuse an XZ goal's cell deep under its column's top?** Recommendation: no, not in this round.
   The XZ goal is the model's own walk as well; the model may want a cave. The call's legs now give a height, which is
   the narrow fix of the owner's case.
4. **Should the bot's own digs be its walks' own beyond the call (open point 10)?** Recommendation: no, not now. The record is
   the call's, and nothing has shown a later call that needs an earlier one's stair. A longer record would need its own bounds
   (how long, how far), and a stair kept open for good is a hole like any other.

## Tests and checks

- `npm run typecheck`: clean.
- Unit tests:
  - `src/body/gatherSurface.test.ts`: 12 of 12 (the roof, the cover test, the walks' open-cell test, the call's own digs and
    the listener put back after the plugin's wipe, the way's first cell below, the leg's end, the feet's cell, prey below).
  - The unit files that import `gatherFood.ts` or `gatherSurface.ts`, and `chickens.test.ts` (19 files): 197 of 197.
  - The whole suite (`npx tsx --test --test-concurrency=1 "src/**/*.test.ts"`, the final code): 4,671 tests, 4,660 pass, 6
    fail, 5 skipped. None of the 6 is gf1's: `lavaHandover10z` and `vines19f5` are red on the base 69573e66 too (run on a
    copy of it); the two of `managers.test.ts` are this PC's known reds; `testServers.test.ts` fw1 and fw3 read the machine's
    lock directory, which other jobs hold. In the first whole run (before the walks' rule took open cells) `pathBudget` was red
    once under load and green alone.
- Server tests (each a job of its own behind the CPU gate, on a kept test server):

| Run | Code | Server | Files | Result |
| --- | --- | --- | --- | --- |
| neighbours | the first rule (every cell under cover refused) | 3 | `gatherFood`, `food8z`, `heal17d`, `floodClimb21e`, `seaFood20g2`, `neutrals7o` (one arm or case each) | 20 of 23 run green, 4 skipped by their switches; 3 red (below) |
| 3 | the open-cell rule | 5 | `gatherFood`, `food8z` (below), `gatherSurfaceGf1` (fix) | 15 of 16 run; 6n's below-ground test red |
| 3, line | `GATHER_SURFACE=off` | 5 | `gatherFood` | 13 of 13 |
| 4 | and the call's own digs | 4 | `gatherFood`, `food8z` (below) | 13 of 14 run; 6n's below-ground test red |
| 5 | the same, the call's notes dumped (not committed) | 1 | 6n's below-ground test, fix and line | fix red, line green |
| 6 | the final code | 1 | 6n's and 8z's below-ground tests; `gatherSurfaceGf1` (fix, 3 reps) | 4 of 4 (the chickens and the cows hunted at the blocks' foot; the gf1 table above) |

- Green in the neighbours' run and not touched by the later changes, which only allow more: 21e's shaft (fix), 8z's gap, big and
  count, 17d's day, hostile and night (fix), 7o's polar bears, 20g2's sea (fix), and in `gatherFood.itest.ts` the pasture, 30
  of rock, the batch left, raw meat with no station, the night falling, the owner's chickens, 40 meals with chickens, and 6o's
  armoured and bare skeleton, coal and cactus.
- The three reds of the neighbours' run:
  - **6n, "below ground: climbs to the surface first, then takes the chickens in sight"**, and **8z, "below ground, the same
    17 berries"**. Each test seals the bot in a cell at the foot of a block of rock 9 or 11 high on the sky field; the call
    climbs out by the plugin's stair and stands on the block. The way down to the chickens (cows) at the block's foot is that
    stair again, or a new one dug through the block, all under 3 and more of rock. The first rule refused every such cell:
    "no way there", then "no way on: every heading from here was blocked", on top of the block. The open-cell rule (run 3)
    let 8z's pass and refused 6n's way down its own climb's stair, open and under cover. The call's own digs (run 4) let it
    down late and without the chickens: the record had lost the listener to the plugin's wipe, and run 5's notes showed the
    leg's way refused at (12620, 206, 12598), a cell of the climb not in the record. With the listener put back (run 6) both
    pass: the bot goes down its own stair and kills the 2 chickens (the 2 cows), as the line does (run 5, line).
  - **6o, from 6p, "in full gear ... cows hunted at night"**: stopped by the night with health 7 of 20 and nothing that heals.
    It passed in runs 3 and 4 on the fix and in run 3 on the line (open point 11).
- The z runs themselves were not run in this round (no eval).

## The coordinator's review

The round's base was main `69573e66`. Main has since taken strip1, 21e3, the gate fix, dia1, nm1, 22e and 21g2 (`d3c422f0`), none of which touched the round's files. The review merged main into the branch (`b1d6215c`, no conflict) and checked the merged code.

- `npx tsc --noEmit` is clean on the merged code.
- Unit tests on the merged code: 391 of 391 across the 40 files that name `gatherFood`, `gatherSurface` or the chickens.
- Server tests on the merged code: one job behind the gate (test server kept).
  - **`gatherFood.itest.ts`, the whole file: 13 of 13.** The round ran the whole file on its final code only on the line (`GATHER_SURFACE=off`); on the fix it ran the two tests it had broken and then mended (6n, 8z below ground). This run is the whole file on the fix as merged. It includes:
    - 6n's "below ground: climbs to the surface first, then takes the chickens";
    - 8z's below-ground berries;
    - 6o's armoured and bare skeleton, the coal, the cactus and the night cows;
    - the chicken watcher.
  - **`gatherSurfaceGf1.itest.ts`, fix arm, 1 rep:**
    - prey: the cave cow left, 2 cows on the grass killed, 5 beef, never below 67, 0 s below the surface. Passed.
    - leg: the measure line is the fix's, as in the round's runs: "no ground at the surface that way in reach", no walk, at 69, 0 s below. The test itself was cut at its timeout of 400 s × reps. With one rep that budget also holds the site's first lay (an 81 KB fixture, a lay of the whole place), which the round's three reps did not feel. This is the drill's budget, not the code. The round's own runs at 3 reps passed.
- **Model-facing text:** none; the new words are trace notes.
- **Questions:** taken with the round's recommendations, by the owner's standing word.
  - The cooking's fetches stay outside the rule until a run shows one going down a cave.
  - "No end" for a column more than 24 off the feet stays; the next runs count "no way on".
  - `mc.goTo` keeps its XZ goal as it is.
  - The bot's own digs are remembered for one call only.
- Merged.
