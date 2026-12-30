# pass2: the body quiet beside a sculk sensor, on any ground

Round of 2026-12-21, on the branch `mode1-deep-dark` (a test phase: nothing of it is in `main`). Like pass1 this round
changes what every task's body does, at one kind of place: with a sculk sensor in hearing. The owner's word for it is
pass1's (2026-12-20): no action of the body and no reflex may trigger what is wrong at an ancient city.

## 1. The case

The first wave of a model's runs at four ancient cities ([`mode4`](mode4.md)): at one of them, city C, every run began
with warnings, whatever the task and however the model moved. The start stands there in sculk beside deepslate gold
ore, 97 and 170 blocks from the city's middle, with nothing of the city seen yet: on no city's ground, so pass1's holds
(the chores and the meal wait on a city's ground) did not hold.

- **The cook.** 0.3 s into the task the body's cook began by itself: the gold for a golden helmet (11s), four ores dug
  in 10.5 s. A sculk sensor heard the digs, a shrieker warned. The chore was cut only when the body heard that shriek.
- **The walk out of the reach.** 16f's answer to a warning is a walk out of the shriekers' reach, which walks while the
  warning's 10 s run (no second warning counts in them) and sneaks from then on. The 10 s were counted from the walk's
  own start. A walk begun later (each time a program ended in the warned reach the cook wanted to begin again, and 16f
  takes the body out first) so walked upright with the 10 s long over, and was heard: in the sand trap's run there the
  third and fourth warning came 0.6 and 0.8 s after such a walk began, and a warden with them, in a run whose model had
  sneaked every step.
- **The time-up's words.** A sneaking walk through a city's zone whose own time ran out was told as the last leg's
  error: "sneakTo ... did not finish within 1 s", followed by pass1's "Another way: round the city", after 195 blocks
  sneaked in 203 s with nothing in the way.

## 2. The change

`src/body/cityPass.ts`, `src/body/deepDark.ts`, `src/body/deepDarkWalk.ts`.

- **The chores and the meal wait with a sculk sensor in hearing, on any ground of the overworld.** `cityHoldsChores`
  (asked by the reflex tick for every chore of `WARDEN_CHORES`: cook, gather, pick up, the gear makers, dig out and the
  rest) names the sensor where pass1's city ground does not hold: a sculk sensor within 14 blocks, a calibrated one
  within 22, a shrieker within 6 (`sensorNear`, pass1's distances: the sensor's hearing and what a chore reaches), looked
  for once a second (`sensorHearsWork`). `cityHoldsMeal` holds the body's own meal wait so on any ground; a needed meal
  is let through as before. Knob: `cityPassKnobs.sensors` (`PASS2=off`: the line, a city's ground only).
- **The walk out of the shriekers' reach sneaks once the last warning's 10 s are over**, counted from the warning the
  body heard and not from the walk's start (`leaveSneaksAt`, `lastWarningAt`). A walk that begins right at a warning
  walks its first 10 s as before. Knob: `deepDarkKnobs.leaveFromWarning` (the same `PASS2=off`).
- **A sneaking walk whose time ran out says that** (`timeUpText`, a `timeout` error with the place, the city, what was
  sneaked and what is left): how many blocks it sneaked in how many seconds, how far the place still is, and that
  `mc.goTo` to the same place goes on from there with the time the rest needs. Model-facing text.

Nothing else of the body changed. Not held: a program's own calls, and the body's own fights. What the model digs, sets
or walks beside a sensor where no city's zone is known is done as asked (section 6).

## 3. Measured on a test server

`src/body/sensorsPass2.itest.ts`: the stand of the runs at city C rebuilt in the test arena (deepslate gold ore in the
bot's reach, a sculk sensor 4 blocks from the bot, a shrieker that can call a warden beside the sensor, the bot in iron
with an iron pickaxe and no golden helmet), the reflexes on, no program. The server's own count of the bot's warnings
before and after each probe:

| Probe | Knobs | What the body did | Warnings |
| --- | --- | --- | --- |
| the chores, the fix | on | nothing in 20 s; the four ores stand | 0 to 0 |
| the chores, the line | `sensors` off | the cook began, one ore dug; the shrieker warned; the leave walked out (within the 10 s) | 0 to 1 |
| the leave, the fix | `sensors` off, `leaveFromWarning` on | the cook wanted to begin in the warned reach more than 10 s after the warning; the leave sneaked (123 ticks sneaking, 10 walking) | 1 to 1 |
| the leave, the line | both off | the same leave walked (46 ticks walking, none sneaking) and was heard | 1 to 2 |

One run of each, in survival, on a new test server (the count starts at 0 there).

## 4. Tests

- `src/body/sensorsPass2.test.ts` (7 tests): the chores' wait by the kind and distance of what hears, not out of the
  overworld and not with the knob off, the city ground's own words kept; the look once a second; the meal on any ground;
  `leaveSneaksAt` and `lastWarningAt`; the time-up's words on the run's own numbers.
- `src/body/cityPass.test.ts`: pass1's meal test keeps pass1's line with the knob off.
- With `src/body/deepDark16f.test.ts` and mode4's five files: 87 tests, all passing; `npm run typecheck` clean.
- `src/body/sensorsPass2.itest.ts`: section 3.

## 5. What a sculk sensor hears of a player's own actions

Measured after the second wave on a test server (a scratch test, not in the repository): a sculk sensor alone, 4 blocks
from the bot, survival, the reflexes off; each action once standing and once with the sneak key held, the sensor's
clicks in the 3 s after it counted.

| Action | Standing | Sneaking |
| --- | --- | --- |
| nothing; the arm swung at nothing; the held item changed | no | no |
| a walk of 2 blocks | heard | no |
| a jump on the spot | heard | no |
| the shield raised for a second | heard | no |
| a blow with the sword on a mob | heard | heard |
| a golden apple eaten | heard | heard |
| a block dug by hand | heard | heard |
| a block set | heard | heard |
| a helmet put on, and taken off, by the inventory's click | heard | heard |
| an item thrown out | heard | heard |
| a chest opened and shut | heard | (the click opens nothing with the key held: mode2 lets the key up for it) |
| a hurt of 1 given by command | no | no |

One run of each. A mob's own blow on the bot was not measured (the hurt here is a command's).

## 6. The second wave, and what is open

The second wave of [`mode4`](mode4.md), 46 runs at five cities on this round's code: no run began with a warning (8 of
42 before, within 5 s of the start), 9 of 41 runs were warned at all (15 of 38), 15 warnings in all (30), no warden was
called unwanted (one before); the sand trap's runs are left out of these counts. The body's cook began three times in
the 46 runs (twice on the surface, once in a city) and drew no warning. Two walks out of a
warned reach began later than their warning (three in the first wave, two of them followed by a warning within 8 s):
one was followed by a warning, and had walked no step (it found no way out; the body had raised its shield at a
skeleton's shot 3 s before, and fell into a cave).

Open, each seen in that wave:

- **The body's fight beside a sensor.** At city C a zombie and a skeleton came at the bot at the stand; the body's
  reactions to them (`defend`, `fight_shooters`: the shield up, then blows) began 0.5 s and 2.6 s before a warning. By
  section 5 a shield raised by a standing body is heard and one raised sneaking is not, and a blow is heard either way.
  Nothing holds a fight before the first warning (16f holds it in a warned reach).
- **The model's own programs.** `mc.digDown`, `mc.mine` and a plain `mc.goTo` beside a sensor where no city's zone is
  known are done as asked, and nothing in the observation names the sensor. Three of the nine warned runs began so.
- **The pace of the sneaking walk.** 95 blocks in 385 s on one leg at city B, "no path" beside sensors and water at B
  and C: a way round a zone 148 blocks wide at that pace does not fit a run of 30 minutes (mode4, section 5).
- The time-up's words were read twice in the wave; both times the model called the walk again with more time, as they
  say. Whether it should rather be told to leave the zone upward is not measured.
- The sensor is looked for once a second within 22 blocks: a chore can begin in the second in which the body comes into
  a sensor's hearing. A sensor behind wool is deaf and holds the chores all the same.

