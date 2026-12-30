# pass1: past an ancient city, for every task

Round of 2026-12-20, on the branch `mode1-deep-dark` (a test phase: nothing of it is in `main`). Unlike the task modes
of that branch this round changes what every task's body does, at one place: in an ancient city's zone.

## 1. The case and the owner's word

mode1b's `ac3-city-pass` (a walk to a place 340 blocks off with an ancient city on the straight line; no task mode, on
purpose) showed what 15k's zone does for a task that is not about the city:

- The body's line, a plain `mc.goTo`: 4 of 4 warnings and a warden. The walk's goal lay outside the circle round what had
  been seen of the city, so nothing refused it, and the walk went through the city as through any cave.
- With a model: it planned a way round too near the middle, was warned, was offered `{ city: true }` by the refusal's
  words, passed it on every walk from then on, and died at the warden.

The owner, 2026-12-20 (translated): "everything about the behaviour in the city has to be gone at: no action of the body and no reflex
may trigger what is wrong there. Passing by has to work too."

## 2. The rule

`src/body/cityPass.ts`. Where 15k's zone holds for the bot (the knob on, the task not one of the deep dark's mode, whose
model sneaks by its own calls):

**A program's `mc.goTo` in a city's zone is the sneaking walk.** (`passCities`, called from `mc.goTo` in `api.ts`.)

- While the body stands in a city's zone (15k's circle round the middle of what was seen, below its top), the walk is
  mode2's `sneakTo`: the sneak key held, on no sculk sensor or shrieker, no sprint, no jump over a gap, no tower.
- Unlike the mode's `mc.sneakTo` it digs and sets blocks on the way, but none within a sculk sensor's hearing: 9 blocks
  along each axis of any sensor within 48 (`sneakMovements` with `heardAt`, the pathfinder's break and place rules).
- A plain walk is stopped where the body comes to stand in a zone and goes on sneaking; out of the zone by 3 blocks the
  body stands up and walks as ever. A walk has 24 such legs at the most.
- A walk meant into a city (`{ city: true }`) is sneaked the same way.
- The crouch lasts as long as the walk (`crouchClock` in `sneakWalk.ts`). mode2's crouch ends by itself after three
  minutes, which is meant for the time between two calls of a program; it ran through a walk too, and a walk of more than
  three minutes went on upright on the sneaking walk's plan (section 3, runs 2 and 3: both warnings).
- A step up one block that the pathfinder stands before is the walk's own (`stepsUp`; a diagonal one too, the jump
  pressed from beside the step: run 7): forward and a jump toward the point the pathfinder looks at, the sneak key held. The pathfinder's look ahead walks with the keys as they are and
  reckons a jump for 20 ticks; with the sneak key down that falls short, it lets go of forward and the body stands until
  "no progress for 12 s" (runs 4 and 5). In the game a crouching body jumps up a block it walks against (run 6).
- A sneaking leg that got 4 blocks or more and then stood is begun again where it stands, 8 times a walk at the most
  (`legAgain`): the pathfinder's plan was a part of the way, and at such a plan's end it plans no further (runs 8 to 10).
  A leg ends there after 12 s in which the pathfinder has no plan it walks and digs and builds nothing (its longest
  thought is 10 s).
- Where the sneaking walk has no way on (a leg that got nowhere: 30 s within 3 blocks of one place, 12 s with no plan,
  or its own error), and no sculk sensor is
  within 14 blocks, no calibrated one within 22 and no shrieker within 6, a stretch of 16 blocks is walked as ever,
  stopped where one of them comes that near; 8 such stretches a walk. With one that near the walk fails, and its error
  says where the body stands in the zone, how far its rim is, and that the way is round the city or over it.
- The result has `sneaked: { blocks, seconds, city }`.
- 15k's refusals stay: a goal in the zone is refused unless the model says `{ city: true }`. One thing is added: a place
  a walk of the bot was sneaking toward in the last ten minutes is the walk's to go on to (`headedFor`). A zone grows
  with what is seen of the city, and section 3's first run was refused the last 21 blocks of its way for that.

**The body's chores, its bed and its meal wait on a city's ground.** (`reflexes.ts`; in every task, the deep dark's too.)

- The chores 16k holds while a warden is known (`WARDEN_CHORES`: cooking, gathering, picking up, the gear's chores,
  a spawner broken, logs and gravel fetched, the dig out) wait while the body stands on a city's ground
  (`cityFootprint`: the zones whatever the knob and the mode say). Each of them digs, sets or walks as ever.
- The night's bed is not begun there.
- The body's own meal waits there while a sculk sensor is in hearing of it (9 blocks; a meal is heard as a step is),
  unless it is needed: the bar at 6 or under, or the health at the flight's. This stands beside 16f's hold of a meal in
  a warned shrieker's reach, with the same two outs.

Knobs: `cityPassKnobs.quiet` (`PASS1=off`: the walk as before the round), `cityPassKnobs.chores` (`PASS1_CHORES=off`),
`cityPassKnobs.again` (`PASS1_AGAIN=off`: a leg that stood ends the walk)
and `sneakKnobs.stepUp` (`PASS1_STEP=off`). They are for a measurement, no settings. The trace has `city_pass` records:
each sneaking leg's start and end (with the steps up it took by itself), and where and why a leg had no way on.

What it does not do: go round a city (a walk that begins outside a zone whose circle its goal is beyond is planned
by the pathfinder as before: 15k's step cost in the zone); change `leave_shriekers`, `quiet_away` or any other reaction;
change what the model is told of a zone (`cityZoneText`, `cityRefusal`).

## 3. Measured

`ac3-city-pass` with the `script` agent (a plain `mc.goTo` to the place and nothing else), the tests' seed, the city at
(-13616, -2560), a new world each run. A new world of that seed has other sculk sensors and shriekers than the last, so
two runs are two cities' worth of sensors on the same walls.

The line is mode1b's (`docs/phases/mode1b.md`): the plain walk, 4 of 4 warnings and a warden. With the rule, in the
order the round went:

| run | what was new | warnings | the walk | end |
| --- | --- | --- | --- | --- |
| 1 | the sneaking walk in the zone, digging out of the sensors' hearing | 0 | crossed the city sneaking; slow beyond it; a `defend` (a zombie) cut the program 21 blocks from the place, and the next `mc.goTo` was refused: the zone had grown over the place | gave up, 540 s, 21 blocks short |
| 2 | the stall watch, stretches walked as ever (clearance 12, 20, 5), `headedFor` | **1**, at 323 s | the place reached in 376 s; upright from about 276 s on, two falls of 4 caught with a block | at the place, warned |
| 3 | clearance 20, 28, 6; the legs traced | **1**, at 483 s | no stretch as ever was taken; the leg that was warned had begun at 296 s, dug down 7 blocks from 458 s and went on at 2.5 to 3.4 blocks a second (a sneak is 1.3) | at the place, warned |
| 4 | the crouch as long as the walk | 0 | all of the city sneaked; stood before a step in the cave beyond it until "no progress for 12 s", a sculk sensor within 20 | failed, 444 s, 69 blocks short |
| 5 | the stall's state traced | 0 | the same, at another step: only the sneak key held, the pathfinder with a path, nothing dug or built; a sculk sensor 14 blocks off | failed, 395 s, 42 blocks short |
| 6 | the step up as the walk's own | 0 | one sneaking leg from the zone's rim to the place | **at the place, 522 s** |
| 7 | nothing (run 6 again) | 0 | stood before a step up that lay diagonally, 1.80 from the feet: `stepsUp` took one within 1.75 | failed, 403 s, 45 blocks short |
| 8 | a diagonal step up too (`UP_WITHIN` 2.2, the jump from 1.25) | 0 | stood 30 s at one place in the cave beyond the city, a sculk sensor 12 blocks off | failed, 346 s, 70 blocks short |
| 9 | the walk's state at a stall traced | 0 | the same, 7 blocks from run 8's place: the pathfinder with no plan it walked, only the sneak key held, a sensor 13 off | failed, 374 s, 67 blocks short |
| 10 | the pathfinder's last plans traced | 0 | the same place: its last plan "partial", 40 points, walked to its end 57 s later and none after it. No sensor near this time: a stretch of 16 blocks as ever (the first since run 3), then sneaking again | **at the place, 511 s** |
| 11 | a leg that got somewhere and stood is begun again (`legAgain`); 12 s with no plan end a leg | 0 | one new leg, in the city's middle, where the pathfinder had planned six times in a second, each plan one point long, and stood | **at the place, 457 s** |
| 12 | nothing (with run 11, one command) | 0 | one sneaking leg from the rim to the place | **at the place, 374 s** |

Runs 8 to 10 are one cause too: a plan that is a part of the way. The pathfinder walks such a plan to its end and plans
no further there; a program's plain walk has its own legs for that (`walkLegs.ts`), the sneaking walk had none. Since
run 4 no run was warned (nine runs); since run 11's change two of two reached the place.

In runs 11 and 12 the body fell 4 blocks at one place of the cave beyond the city, (-13468, -46, -2592), and set a
block under itself in the fall, as it does anywhere (1 health lost). No warning followed in either.

Runs 2 and 3 are one cause: the crouch's clock. In run 3 the leg began at 296 s, the clock ran out at 476 s and the
shrieker warned at 483 s; in run 2 the first leg began at 85 s and the body was upright from about 276 s. Neither
warning is the stretch walked as ever, which run 3 never took. Run 10 took one, with the clearances as they are now
(14, 22, 6), and was not warned: one stretch.

Not measured: the knob off on the same day (mode1b's line stands for it), and the holds of the chores, the bed and the
meal, which have unit tests only.

## 4. With the model

`ac3-city-pass` with claude-haiku-5-5, one run (the code as of run 6): **passed in 647 s with 25 model calls, no
warning, no death.** It does not measure the rule: the body never stood in a city's zone. The model planned a way
round ("pick a route that skirts the city"), walked 35 blocks toward a point north of the city until its program's 90 s
were over, got "no path" for a way up through the rock, and built itself up a column of 187 blocks to the surface in a
dozen programs (gravel fell on its head near the top, and the body dug itself free), walked over the mountain, slept a
night in a bed the body set there, and reached the place's column on the surface. The task's own words ask to keep out
of the city. mode1b's run of the same scenario and model died in the city.

## 5. Tests

- `src/body/cityPass.test.ts`: what a city's zone is for the pass, the chores held on a city's ground and nowhere else,
  the walk as before with the knob off or in the mode, the sneaking walk's dig rules with and without the sensors'
  hearing, the place a walk was headed for, the meal's hold, which leg is begun again.
- `src/body/sneakWalk.test.ts`: the crouch's clock while a walk is in flight, which step up is the walk's own (run 7's
  diagonal one among them).
- `src/body/ancientCity.test.ts` and `src/body/bastion.test.ts` hold 15k's refusals as they were.

## 6. Open

- A model has not walked the rule: its one run went over the surface (section 4). What it does with the walk's error
  ("no sneaking way on ... go round the city or over it") is not seen.
- The stretch as ever was taken once in twelve runs. Its clearances (14 blocks from a sculk sensor, 22 from a
  calibrated one, 6 from a shrieker) rest on that one stretch and on mode2's measure of what a sensor hears (8 blocks).
- The fall of 4 with a block set under the body happens inside the zone as anywhere. It was not heard in two runs; a
  sensor nearer that place would hear the block.
- The chores', the bed's and the meal's holds have unit tests only: no server test, and no run stood long enough on a
  city's ground at night or hungry to show them.
- The knob off was not run the same day: mode1b's line (4 of 4 warnings, a warden) stands for it.
- A walk that begins outside a zone and whose way the pathfinder lays through it is stopped only where the body comes
  to stand in the zone; the plain leg up to there digs and builds as ever, and how near the city's first sensors that
  comes was not measured.
- A sneaking walk is slow: 370 to 520 s for the scenario's 340 blocks, 280 of them sneaked. A program's own time limit
  (120 s unless it asks for more, 600 s at the most) cuts such a walk, and the next `mc.goTo` goes on sneaking from there.
- The pass's legs are counted, not timed: 24 legs, 8 stretches as ever and 8 new legs a walk at the most, each ending
  after 12 s without a plan or 30 s at one place.
- One city, one seed, easy difficulty. A warden already out, a city entered from above, and two bots were not tried.
- `cityFootprint` is the zone, a circle; the city's own ground is smaller. The chores wait in the whole circle.
