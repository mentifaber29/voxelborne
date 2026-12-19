# Round gap1b: a flight's drop of 4 the clutch catches with a block is let through

On main after pig1 (`43d8542f`), in the main checkout beside other sessions. A follow-up round
of gap1's open point "run 02 and 17e's fall rule".

The owner's answer of 2026-12-13 on tobycm1 run 02: "Yes, 4 blocks are quite normally possible, because he places a block
before landing and so takes no damage." That is 17e's own exception ("unless he places a block under himself while falling"),
which until now held only for a drop the walk had planned.

## The case

tobycm1 run 02 (Toby, night, no armour, a stone sword, the hunger bar at 4, health 9). The last seconds:

| Before the death | What happened |
| --- | --- |
| −5.1 s | `flee`: "health 9/20 with zombie 3.1 blocks away" |
| −4.9 s | `lava_guard`: "at 414.35,121.00,-899.73 on the ground (speed 0.054): forward would fall 4.0 in a flight, more than it may (3), at 414,117,-900 in 11 ticks; every key let go, sneak held" |
| −4.4 s | the zombie's hit at the rim, 9 to 6.5 |
| −3.5 s | the fall all the same (its blows), 6.5 to 5.5; walls planned in the pit, the zombie in it |
| 0 | dead, the zombie's hits in the walls |

Read from the run's recording: the bot stood on the canopy of two oaks (leaves at y 120). The drop went from the leaves' rim
onto coarse dirt (top 117): a fall of exactly 4. It carried 1 cobblestone and 57 terracotta. Its flight's plan had no clutch
drop (no `clutch_drop` record), so 17e's exception did not apply.

## What the fall break needs

- **The fall reflex (`fallBreak.ts`)** acts only with a water bucket, and only on a fall that takes 2 or more
  (`ACT_FROM_DAMAGE`, a fall of 5 and deeper). A fall of 4 takes 1, so the reflex never acts on it. A water bucket therefore
  lets nothing through here.
- **The block in the fall is 10j's clutch (`clutchDrop.ts`).** It sets the block on the floor under the drop, so a fall of 4
  ends on the block as a fall of 3, with no harm. Before this round it was armed only by a take-off in the walk's plan.
- **What the clutch needs.** Each condition is taken from its planner (`clutchMove`) and its body part:
  - a block to place;
  - the cell on the floor free to take it: replaceable, no liquid, no entity's box in it (the server refuses a block into a
    mob);
  - a floor with a full top to set it on;
  - the body over the drop's column (the arming gives up beyond 1.6 blocks);
  - a fall the block brings to 3 or less;
  - health over `CLUTCH_MIN_HEALTH` (a missed block's fall).
- **The owner's conditions.** "Lava not under it" is added: no lava under the floor's top, and none beside the landing at the
  feet or the head.

## The change

- **`clutchDrop.ts`**:
  - `flightDropCatch`, pure, decides from the conditions above. It answers null (the clutch catches it) or the reason it does
    not.
  - `catchDropsWithABlock` registers a catcher with nav (`setFlightDropCatcher`). The lava guard asks it for a flight's fall
    that it would hold for 17e (`over: "flight"`).
  - When the catcher answers yes, the drop becomes a take-off of the clutch's own: armed as a planned one is, the step off
    announced (`expectStepOff`, `noteClutchBlock`). The window is `FLIGHT_TAKE_OFF_MS` (1.5 s, the planned drop's 2.5) and is
    taken back at once when the take-off is given up or the body lands.
  - The block is the walk's (`getScaffoldingItem`), else the walls' (`wallBlocks.ts`, 12n: a player clutches with any full
    block it carries).
  - The guard's trace gets one line each way: "a flight's drop of 4.0 at (x, y, z) let through: `<block>` placed in the fall
    (gap1b)", or "... held: `<reason>` (gap1b)", the latter once in 10 s.
  - The walls' block is read with a lazy `require`. A static import closed a cycle (wallBlocks → pillar → nav → walkOn →
    clutchDrop), and 26 unit test files failed to load in the shared checkout until it was taken out.
- **`lavaGuard.ts`**: `GuardOptions.flightDrop`. In `settle`, a vetoed decision whose touch is a flight's fall over its limit
  (`over === "flight"`) is given its keys when `flightDrop(cell, fall)` says the clutch catches it. Everything else of 17e is
  as it was:
  - the limit of 3;
  - a step off announced (7);
  - every other harm;
  - a fall of 4 with nothing to place, a mob in the cell, lava, or no floor.
- **`nav.ts`**: `setFlightDropCatcher` and the guard's option.
- **Knob**: `flightClutchKnobs.on` (`GAP1B=off`: the line, the flight's drop held as 17e had it).

## Tests

- **`src/body/gap1b.test.ts`** (2 tests): run 02's drop is caught (a fall of 4 and of 3.5). Each of the conditions holds it with
  its reason: off, a fall over 4 (a jump's height on top), no block, a mob, a liquid, a cell that takes no block, no floor,
  lava, health, off the column.
- **`src/body/gap1b.itest.ts`** on a test server made for it (`npm run test:file -- src/body/gap1b.itest.ts`), at run 02's own
  place. The place is the fixture `gap1b-tobycm1-02-rim`, read from the run's recording 0.6 s before the flight
  (`replaySite.ts`) and laid where it was.
  - **Setup**: the bot where the flight began, at night, health 9 and the hunger bar at 4 (no regeneration, no sprint), vanilla
    perception. The zombie stands 3.1 off on the leaves, and the skeleton that shot the bot before is held where it stood, with
    no AI.
  - **What the reflexes do**: the reaction is `flee_group` (the zombie and the skeleton at night with little armour), where the
    run's was `flee` (low health). The guard holds the same move: "forward would fall 4.0 in a flight ... at 414,117,-900 in 11
    ticks".
  - **Result**: 12 of 12 passed in the run of 2 reps with asserts, on the code before the step off's window was taken back
    early; the last run on the final code is below.

  | Case | Arm | Reps | What happened |
  | --- | --- | --- | --- |
  | `block` (1 cobblestone, 30 terracotta) | line | 2 | held at the rim (the run's line); 12 s held there, never down, no block |
  | `block` | fix | 2 | let through at +278 and +267 ms; cobblestone placed 5 ticks into the fall, landed on it (y 118, a fall of 3), health 9 to 9, no fall's hurt; then walled in where it landed |
  | `terracotta` (30, none of the walk's blocks) | fix | 2 | the same with terracotta (the walls' block) |
  | `none` (nothing to place) | line, fix | 2 + 2 | the flight never stepped to the rim (no guard line, no let-through), "no blocks to wall in with", the fight with the zombie; the same in both arms |
  | `mob` (a sheep without AI in the landing's cell) | fix | 2 | held: "a flight's drop of 4.0 at (414, 117, -900) held: a mob in the landing's cell (gap1b)" |

  On the way, two runs on a platform built in the arena did not reproduce the flight:
  - by day with a full hunger bar, the bot healed to 20 and defended (22e's fight on against one zombie);
  - at night, the platform read as "a pocket of 55 cells", so the bot walled in.
  Hence the run's own place.
- **Final runs** (1 rep of each case, on the final code: the lazy read of the walls' block, the window taken back): 6 of 6, twice.
  The second run is after the skeleton was given its bow through `summonArmed` (bows2's guard: the first summon was bare).
  - The line held at the rim.
  - The fix placed cobblestone, and in the next case terracotta, 5 ticks into the fall and landed on it, health 9 to 9.
  - With nothing to place, neither arm went to the rim.
  - The sheep's case was held with its reason. In the second run it then went as run 02 went: held at the rim, the zombie's
    hit there (+4.6 s, 9 to 6.5), walls begun on the leaves, "fell 4 off its stand", a fall's hurt (6.5 to 4.5).
- **Nearby unit tests**: all pass.
  - The clutch and the guard: `clutchKey26b`, `clutch11f`, `noMove10j`, `caveFlight17e`, `lavaGuard`, `lavaGuardLip1`,
    `nav`.
  - The 15 files that load `pillar.ts`, `wallBlocks.ts` or `clutchDrop.ts`.
  - bows2's guard (`spawnHandGuard.test.ts`).
- **`npm run typecheck`**: clean.
- **`npm test`** (with no test server up): 5896 tests, 7 failing.
  - Of this round, one: bows2's guard, for the drill's bare skeleton. Mended since, and the guard passes.
  - None of the other six is this round's:
    - `lavaHandover10z` (escape_lava 168 ms after the cut against its 150; alone 3 of 3 with gap1 on and 3 of 3 with
      `GAP1=off`);
    - `vines19f5` (its 10 tests pass alone);
    - `offLoop28c4` (a timing);
    - three of `src/supervisor` (the machine's state, as in gap1).

## Open

- **No water bucket.** The fall reflex acts from a fall that takes 2, so a water bucket carried lets no drop of 4 through. A
  fall of 4 with only a bucket is held as before.
- **The step-off window.** While the step off is announced (1.5 s at most, taken back at the landing or when given up), the
  guard's flight limit is 7, as for a planned clutch. A flight that turned away inside that window could take another drop up
  to 7; at the column the arming holds the body to the take-off.
- **The case with nothing to place.** At run 02's place the flight did not go to the rim at all. The held branch with no block
  is drilled only in the unit test; the `mob` case shows the guard holding live.
- **Only one drop and one place.** Only the fall of 4 from leaves onto coarse dirt was drilled. A drop of 3.5 (a slab's rim)
  and a block that is not in the hotbar (equipped from the inventory) are read, not drilled.
- **The zombie's hit at the rim.** In the drill the zombie on the leaves mostly did not reach the bot within the line's 12 s.
  Once (the sheep's case, held) it did, and the run's end followed.
