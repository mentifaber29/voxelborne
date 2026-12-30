# Round corner1: no air door's spot diagonally behind a shut corner

2026-12-30, on `main`. The owner, after the deaths of the 24 whole runs of that day (translated): "Build both, but as narrow as possible
so that the bot's normal behaviour is influenced as little as possible, and see that it is all well covered by tests and itests." The
other of the two is `docs/phases/breath1.md`.

## 1. The case

tobycm15 run 02 (claude-haiku-5-5), 18306 to 18321 s of its trace. The bot had dug a shaft one wide down through an iceberg and swum in
the sea under it. Its air reaction began at 6 of 20 at (2071.3, 47.1, 246.7) with full health. It rose up the shaft, column (2071, 246),
whose air begins at y 63, and at y 59.2 turned aside. From then on it hung at (2071.3, 60.2, 246.7), the
jump key down, for 9 s until it had drowned.

## 2. The cause

The swim up to the air stops for a door where `doorSpot` (`src/body/underwater.ts`) names a place for one. It named (2070, 60, 247): two
cells of water in the ice, a floor of packed ice, the diagonal neighbour of the shaft's column. Both columns beside that step, (2070, 246)
and (2071, 247), are ice. `doorSpot` looks at the cell between for a spot two out and never for a diagonal one, so the bot pressed into
the shaft's corner toward a place no body gets to.

## 3. The change

`cornerShut` (pure) and one line in `doorSpot`, behind `doorCornerKnobs.corner` (`DOOR_CORNER1=off`: the line). A spot whose way starts
diagonally is left out when neither of the two columns beside that first step has room for a body: two cells on top of each other that are
no whole block, anywhere from the spot's floor up to one block over the bot or the spot. It holds for the spots two out behind the same
corner too, else the choice only moves one cell on.

Kept narrow:

- One of the two columns open: the spot as before.
- Only a whole solid block shuts. Kelp, a slab, a door, a fence, a cell not loaded: as before. (The plan had "anything but water and air".)
- Straight spots and the bot's own column are not looked at.
- Not built: no door stop of the swim shortly before the air. It would change swims that work today.

## 4. Measured

- **The decision** (`src/body/doorCorner1.test.ts`, the shaft read from the run's recording, `corner1-shaft`): 7 tests. In the shaft the
  pocket is no spot any more; at y 60.2 the answer is (2072, 61, 246), straight beside the column, where the sea runs in.
- **What else changes** (in the same file): every cell of four recorded places with water (this shaft, 21e2's flooded cave, 10s's ice, 14t's
  cave) asked at two reaches: 50,974 questions, 30,952 spots, 50 answers differ. Each of the 50 was a spot that a check of its own, the
  body's box moved along the straight way at every height, finds no way to.
- **On a test server** (`src/body/doorCorner1.itest.ts`: the shaft laid where it lies, the run's kit, air 6, health 20, the hunger bar's
  saturation spent as the run's was; 25 s a rep). The bot is let go at two heights, since the reaction has two ways up from there:

  | Let go at | Knob | Dead | First breath | Least health | At the corner |
  | --- | --- | --- | --- | --- | --- |
  | 47.3 (the run's cell) | off | 3 of 3, at 15.5 s (the run: 15.6 s) | none | 0 | 9.4 to 9.5 s at (2071.3, 60.2, 246.7), the run's place |
  | 47.3 | on | 0 of 3 | 9.1 s | 12 to 14 | never |
  | 46.6 (a cell lower) | off | 0 of 2 | 9.7 and 9.8 s | 11 | 3 s |
  | 46.6 | on | 0 of 2 | 9.6 s | 12 to 14 | never |

- **Why the height matters.** In the run's cell the swim up is planned at under 4 s and is the reaction's quick way. On it the line turned to
  the pocket three times one after another, 3 s each, until the reaction's 14 s were over. A cell lower the plan is over 4 s, another way is
  taken, the line turns to the pocket once and then gets out. So the corner costs 3 s each time and kills where it comes three times in a row.
- **The same replayed** without a server (the reaction's own code and the library's physics over the recorded blocks; no door can be set in
  it), two runs each: from 47.1 off hung to the end with 2 health left, on in the air after 8.8 and 9.9 s with 12 and 10; from 46.6 off after
  10.9 s with 8, on after 10.2 s with 10. (An earlier text of this record had one run each and took the hang for certain from any height.)
- The other unit tests of the water: 22 files with this one, 162 tests, passed.
- The door reaction's older server test (`src/body/doorOnDoor21e2.itest.ts`), unchanged: 5 of 5 passed, no death with its fix on.

## 5. Open

- **The door itself is still not set there.** With the knob on the spot is (2072, 61, 246), and in the three reps from 47.3 the server refused
  the door ("the block is still water"). The bot lives because it is no longer held at the corner and swims on to the air, not because of a
  door. Not looked into: it is a round of its own.
- With the knob on the bot still loses 6 to 8 health: it had begun its way up with too little air for it.
