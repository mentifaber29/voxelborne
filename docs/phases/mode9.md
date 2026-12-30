# mode9: the body at rest before the ring's wool

A round on the branch `mode1-deep-dark` (a test phase: nothing of it is in `main`). The owner's word after mode8's second
wave, asked whether the trap's first wool or the way down from a hall's ceiling comes first: the wool.

## 1. The case

mode8's second wave ([`mode8`](mode8.md), section 4b) lost two bots to the sand trap, at cities A and D, the same way:
the warden came out where the trap fitted, the body walked from the shrieker to the ring's first stand, and the ring's
first wool came back "had no effect; the position still holds air". The try failed with the warden out, and the bot died
of it. The build's lines in the traces (`bury_trap`, mode7):

| City | At the stand (its cell) | Body there | Body 2.2 s later, the wool refused | The wool's cell |
| --- | --- | --- | --- | --- |
| A | (-13665, -51, -2562) | -13664.50, -2561.50 | -13664.24, -2561.44 | (-13664, -51, -2562) |
| D | (-16564, -51, -3487) | -16563.51, -3486.48 | -16563.37, -3486.72 | (-16564, -51, -3488) |

At the stand the body was clear of the wool's cell (0.2 between them); where it stood at the end it reached 0.06 (A) and
0.02 (D) into it, and the server sets no block where a player stands.

## 2. The cause

The move is the walk's own. The build walks to its first stand at a sprint (`toCell` in `src/body/sandTrap.ts`, as the
first stand has to be reached fast), and the walk is done once the body is 0.2 or less off the stand's middle, on the
ground, whatever its pace (`walkToCell` in `src/body/fireWayOut.ts`). Its keys are let go there, and the body coasts on
along the walk's line: on stone a walking pace keeps 0.546 of itself a tick, about 0.26 blocks in all.

- At A the body came from the shrieker at -13668.68, -2562.37: the walk's line pointed (0.98, 0.20), and the move after the
  stand was 0.26 at (0.97, 0.22).
- At D it came from -16564.50, -3484.75: the line (0.50, -0.87), the move 0.28 at (0.50, -0.86).
- In each of the five builds with lines in mode8's two waves (C and E in the first, A, B and D in the second) the body
  moved 0.2 to 0.28 on after every stand, in its walk's direction (z at B's first stand -336.40 to -336.65, at C's
  -4212.44 to -4212.62, at E's -4059.60 to -4059.36). Where the line went on into a cell of the ring the wool was
  refused (A and D); at the other stands it led away from the cells the ring set there.

mode5's check (`clearOf`: the body walked back to its own cell's middle where it reaches into the wool's cell) looked at the
body at once, at the stand's middle, before the coast. The click went out, and the body was in the cell by the time the
server read it.

## 3. What was changed

`clearOf` waits until the body is still before it looks (`atRest`: on the ground at under 0.01 a tick, 600 ms at the most;
a walking pace comes under it in 6 ticks, and what it coasts on from there, 0.012, is under the check's own slack of
0.03). A body that came to rest reaching into the cell is walked back to its own cell's middle, as mode5 does, and the
build says so in its lines (`clear of ...`). A body already still waits for nothing. Knob `bury.settle`, `MODE9=off` the
line. Nothing of it reaches the model. `forTests` gives a server test the build's walk to a stand and its wool.

## 4. Measured

`src/body/sandTrapMode9.itest.ts`, on a test server: the build's own walk to the first stand at a sprint and its wool
(`forTests`), on the arena's stone floor, the bot in survival mode, no warden and no reflexes. The ground of A and D as the
traces have it, the knob off (the line) and on in turns; where the body stood at the stand and at rest, given from the
stand's corner:

| Ground | Line: wool set | Line: at rest | With the knob: wool set | With the knob: at rest |
| --- | --- | --- | --- | --- |
| A, D from the floor | 8 of 8 | A 0.70, 0.54; D 0.61, 0.30 (each at the cell's edge) | 8 of 8 | the middle, walked back each time |
| A, D from a half block (the shrieker's height) | 8 of 8 | A 0.70, 0.54; D 0.56, 0.40 | 8 of 8 | A walked back to the middle; D clear, no walk |
| The same with the thread held 70 ms every 200 ms | 9 of 12 | as above where it was set; the 3 refused at 0.78, 0.55 (A twice) and 0.67, 0.20 (D) | 12 of 12 | the middle where the body came to rest in the cell (7 of 12) |

- The coast is there in every try: the walk ends within 0.2 of the stand's middle (under load up to 0.18 past it) and
  the body comes to rest 0.22 to 0.28 on along its line, at A's ground on the edge of the wool's cell.
- On an idle thread the line sets its wool all the same (16 of 16): the click is read before the body reaches the cell, or
  it stops on the edge. A real run's thread is not idle: in the half minute of the build at A the trace has event-loop
  stalls up to 69 ms (`loopMaxMs`, `loopP99Ms` 75). Held for 70 ms every 200 ms, the walk's let-go comes late, the body
  is past the middle at its walking pace, and it comes to rest 0.07 to 0.10 into the cell: the line's three refusals have
  the runs' words ("placing white_wool at ... had no effect; the position still holds air") and rest where A's body
  rested (-13664.24, -2561.44 is 0.76, 0.56 from A's stand's corner; the arena's 0.78, 0.55).
- With the knob every wool was set (28 of 28): a body that came to rest reaching into the cell was walked back to its
  own cell's middle (0.47 to 0.50 from its corner) before the click. It costs the walk back where one is needed (0.6 to
  0.8 s more for the walk and the wool at A's ground: 1.7 to 2.0 s against 1.0 to 1.2 s) and the wait for rest elsewhere
  (D's: 0.86 to 0.97 s against 0.59 to 0.73 s). The warden stands in its cell 11.1 s (mode3); the ring closed by 3.3 s in
  mode8's builds.

The whole skill with the knob on, mode6's probe `skill` (`src/body/sandTrapMode6.itest.ts`: one call of `mc.buryWarden()` on
the arena's ground "hall", the ground readied, the reflexes on, the bot in survival mode), twice: both wardens came out at
the same place, both were walled in and buried (the ring closed 3.7 and 3.8 s after the warden came out, the sand landed at
7.5 s; mode8's builds 3.1 to 4.1 and 6.4 to 7.7 s), both died (268 and 273 s after the sand) and both catalysts were picked
up, with no health lost and no reaction of the body. The coast is in the build's lines there too (0.25 after the second
stand); it led away from the wool's cells each time, and no wool needed a walk back. That run shows the knob costs the
trap nothing where the coast does no harm; it does not show the mend at a city.

## 5. With the model

Ten runs of `ac5-warden-called` with claude-haiku-5-5 after the owner's word (runs with the model next), each of the
five cities twice, from the scenario's start at the city's depth (mode7: -47 to -50), the round's code, as check runs:

| City | First run | Second run |
| --- | --- | --- |
| A | passed, 395 s, 5 model calls | passed, 400 s, 6 |
| B | passed, 362 s, 4 | passed, 371 s, 4 |
| C | passed, 394 s, 4 | passed, 410 s, 5 |
| D | died, 179 s, 7 | passed, 380 s, 6 |
| E | passed, 907 s, 15 | given up alive, 644 s, 34 |

8 of 10 passed. Eight builds of the trap, each walled its warden in and buried it, and the eight wardens died: 60 wools
of the ring set, none refused. The ring closed 3.4 to 5.0 s after the warden came out and the sand landed at 7.2 to
8.5 s (mode8's builds: 3.1 to 4.1 and 6.4 to 7.7 s; the warden stands in its cell 11.1 s). The check walked the body back
once, at E's first run: after the walk to the first stand it came to rest at -15634.66, -49.94, -4023.19, reaching into
the ring's upper cell at (-15635, -49, -4023), the case of A and D; walked back to its middle, the wool was set. In
mode8's second wave the same scenario from the same starts (A, B, D) had passed once in three, with two deaths of the
refused wool.

Not of the wool:

- **The death at D (first run): a second warden during the retreat.** The warden came out at (-16520, -46, -3449), 5
  over the shrieker's floor and too far for the trap. The retreat (mode5) took the body about 29 blocks west, where it
  waited, still, 14.6 blocks from another shrieker at (-16549, -45, -3465). That one shrieked (what set it off is not in
  the trace), and with the bot's warnings at 4 it called a second warden, which came to the waiting body and struck three
  times in 2.2 s with nothing answering. The retreat watches the trap's own warden alone (`leaveWarden` in
  `src/body/sandTrap.ts`: the call's entity, whose attack ends the phase), so the phase "away" held the reflexes back from
  the second one until the net of three unanswered hits cut the program; 16k's flight began at 3.1 blocks with 7 health,
  and the bot died 1.6 s later.
- E's first run failed a try as well (the warden came out at (-15631, -46, -4021), 4 over the floor); the retreat took the
  body 34 blocks off, the warden went back into the ground 65 s later, and the next try at the same shrieker buried a
  warden. No health was lost.
- E's second run gave up alive: the shriekers it reached gave the trap room at 2 of 56 and 7 of 40 places, and with
  `{ anyRoom: true }` at the second the call found no way onto the shrieker, 6 over the body.

## 6. Open

- The second warden during the retreat (section 5): the retreat's wait is chosen by its distance from the trap's warden
  alone, and only that warden's attack hands the body back to its reactions. One death in ten runs.
- A warden that comes out over the shrieker's floor, out of the trap's reach: twice in ten runs (5 and 4 above, D and E).
- E's ground gives the trap little room at the shriekers a walk reaches (mode6's count).
- The refusal of the line was brought about with a thread held by a timer; what held a run's thread at A and D at the
  click (the vanilla profile's sight, the reflex tick, a model call's answer being read) is not read off the traces.
- The walk to a stand is not changed: it still ends 0.2 off the middle at a walking pace and coasts, and the check makes
  up for it. Every wool of the build goes through the check (the raised side's too, set from the perch, whose walk is the
  precise one and ends still); the block set under the feet at the last corner and the sand do not, and were not looked
  at for the coast.
- mode6's two wools "the server did not set, the warden in its cell" and mode7's one at E had no lines of the build in
  their traces: that they were the same coast is likely, not shown.
