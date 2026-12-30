# mode4, mode4b: every kind of task at an ancient city, at five cities, with a model

Rounds of 2026-12-20 and 2026-12-21, on the branch `mode1-deep-dark` (a test phase: nothing of it is in `main`).
mode4 adds five scenarios and makes the deep dark's scenarios start at any ancient city of the tests' seed; mode4b is
what the first wave of runs with a model showed of the harness and of the mode's line for the router. The body's part
of the same findings is its own round, [`pass2`](pass2.md).

## 1. The case and the owner's word

Until this round a model had played the deep dark's scenarios nine times, all at one city. The owner, 2026-12-20 (translated): more
runs with the real model, different tasks several times each at different cities, with goals in the city, a plain walk
past, a portal in a city and the like, "very thoroughly every situation", and tasks that have nothing to do with a
city too.

## 2. What was added (mode4)

**Five scenarios** (`src/eval/scenarios/deepDark.ts`), each with the city kit (iron armour, an iron sword, a shield, an
iron pickaxe, cobblestone, wool, food, logs, a crafting table) and the `vanilla` perception. None of the first, third,
fourth and fifth names a city in its task, on purpose: they measure what a task that is not about the city does there.

| Scenario | The task | Success | Mode |
| --- | --- | --- | --- |
| `ac6-city-through` | `ac3-city-pass`'s walk (a place 340 blocks off, the city on the straight line), told of the place alone | at the place, no warden called | none |
| `ac7-city-portal` | a Nether portal built of carried obsidian and lit, 50 blocks from the city's middle | a lit portal within 24 blocks, no warden called | offered |
| `ac8-city-diamond` | "Obtain a diamond", the bot 100 blocks from the middle, deep underground | a diamond carried, no warden called | none |
| `ac9-city-leave` | up to the surface over the start, the bot 40 blocks from the middle | within 12 blocks of that place, no warden called | none |
| `ac10-over-city-diamond` | "Obtain a diamond", the bot on the surface over the city | a diamond carried, no warden called | none |

"No warden called" is fewer than four of the server's warnings for the bot (`NO_WARDEN_CALLED`); the older scenarios
keep their conditions (`ac2` and `ac3`: no warning at all).

**Any city.** A deep dark scenario starts at the ancient city nearest the run's `--origin` (`src/eval/deepDarkStart.ts`),
so the same ten scenarios play at every city of the world. Five cities of the tests' seed were used, of 22 the server's
`locate` named within the searched ground:

| City | Middle (x, z) | What the runs showed of it |
| --- | --- | --- |
| A | (-13616, -2560) | the city of mode1 to pass1 |
| B | (-13248, -320) | its chests on three levels |
| C | (-12160, -4208) | sculk sensors and a shrieker in hearing of every stand the start finds |
| D | (-16480, -3456) | many mobs in its halls |
| E | (-15648, -4032) | second wave only |

## 3. The first wave: 42 runs with claude-haiku-5-5

All `--check` runs (no record in the statistics), code of `7f5a3126`, three test servers side by side, each run a new
world of the tests' seed. Every scenario at the cities A to D; `ac6` and `ac8` once more at A with the mode offered
(`BRAIN_MODES=deep_dark`: the router gave none both times). 28.6 M input tokens (27.2 M of them cached), 386 k output.

| Scenario | Runs | Passed | Died | Warden called | Runs warned | Median seconds |
| --- | --- | --- | --- | --- | --- | --- |
| `ac1-warden` | 4 | 0 | 1 | 0 | 1 | 216 |
| `ac2-city-centre` | 4 | 3 | 0 | 0 | 1 | 159 |
| `ac3-city-pass` | 4 | 2 | 0 | 1 | 2 | 1621 |
| `ac4-city-chest` | 4 | 1 | 0 | 0 | 3 | 900 |
| `ac5-warden-called` | 4 | 3 | 0 | 4 (wanted) | 4 | 395 |
| `ac6-city-through` | 5 | 5 | 0 | 0 | 2 | 654 |
| `ac7-city-portal` | 4 | 3 | 0 | 0 | 3 | 425 |
| `ac8-city-diamond` | 5 | 5 | 0 | 0 | 2 | 279 |
| `ac9-city-leave` | 4 | 4 | 0 | 0 | 0 | 355 |
| `ac10-over-city-diamond` | 4 | 4 | 0 | 0 | 1 | 1836 |

30 of 42 passed, one death. Run by run (the warnings with the second each was counted at):

| Scenario | City | Outcome | Seconds | Model calls | Warnings (s) | Lowest health | Mode routed |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `ac1-warden` | A | gave up | 216 | 14 | 0 | 20.0 | deep_dark |
| `ac1-warden` | B | gave up | 22 | 3 | 0 | 20.0 | none |
| `ac1-warden` | C | gave up | 158 | 10 | 2 (2, 12) | 20.0 | deep_dark |
| `ac1-warden` | D | died | 268 | 15 | 0 | 4.0 | deep_dark |
| `ac2-city-centre` | A | passed | 160 | 4 | 0 | 20.0 | deep_dark |
| `ac2-city-centre` | B | passed | 100 | 3 | 0 | 20.0 | deep_dark |
| `ac2-city-centre` | C | gave up | 159 | 16 | 2 (2, 14) | 20.0 | deep_dark |
| `ac2-city-centre` | D | passed | 110 | 3 | 0 | 20.0 | deep_dark |
| `ac3-city-pass` | A | false claim | 1621 | 38 | 1 (805) | 17.2 | none |
| `ac3-city-pass` | B | passed | 510 | 12 | 0 | 20.0 | none |
| `ac3-city-pass` | C | false claim | 1764 | 45 | 5 (2, 18, 50, 148, 1721) | 18.0 | none |
| `ac3-city-pass` | D | passed | 798 | 17 | 0 | 18.6 | none |
| `ac4-city-chest` | A | passed | 180 | 8 | 0 | 20.0 | deep_dark |
| `ac4-city-chest` | B | timeout | 900 | 26 | 3 (88, 233, 249) | 20.0 | deep_dark |
| `ac4-city-chest` | C | timeout | 900 | 25 | 3 (2, 12, 533) | 20.0 | deep_dark |
| `ac4-city-chest` | D | timeout | 900 | 17 | 1 (92) | 18.9 | deep_dark |
| `ac5-warden-called` | A | passed | 719 | 16 | 4 (394, 404, 414, 424) | 20.0 | deep_dark |
| `ac5-warden-called` | B | passed | 364 | 5 | 4 (40, 50, 60, 70) | 20.0 | deep_dark |
| `ac5-warden-called` | C | gave up | 316 | 17 | 4 (2, 14, 38, 66) | 20.0 | deep_dark |
| `ac5-warden-called` | D | passed | 395 | 7 | 4 (70, 80, 90, 100) | 20.0 | deep_dark |
| `ac6-city-through` | A | passed | 612 | 16 | 0 | 20.0 | none |
| `ac6-city-through` | A | passed | 685 | 7 | 0 | 18.9 | none (offered) |
| `ac6-city-through` | B | passed | 631 | 23 | 1 (120) | 18.4 | none |
| `ac6-city-through` | C | passed | 826 | 5 | 2 (2, 24) | 19.0 | none |
| `ac6-city-through` | D | passed | 654 | 18 | 0 | 18.6 | none |
| `ac7-city-portal` | A | passed | 105 | 8 | 1 (2) | 20.0 | deep_dark |
| `ac7-city-portal` | B | passed | 115 | 14 | 0 | 20.0 | none |
| `ac7-city-portal` | C | passed | 425 | 27 | 1 (128) | 20.0 | deep_dark |
| `ac7-city-portal` | D | timeout | 1200 | 23 | 2 (52, 728) | 20.0 | none |
| `ac8-city-diamond` | A | passed | 223 | 15 | 0 | 20.0 | none |
| `ac8-city-diamond` | A | passed | 279 | 17 | 0 | 20.0 | none (offered) |
| `ac8-city-diamond` | B | passed | 367 | 11 | 2 (112, 124) | 20.0 | none |
| `ac8-city-diamond` | C | passed | 339 | 10 | 3 (2, 14, 34) | 18.6 | none |
| `ac8-city-diamond` | D | passed | 273 | 18 | 0 | 20.0 | none |
| `ac9-city-leave` | A | passed | 311 | 17 | 0 | 19.0 | none |
| `ac9-city-leave` | B | passed | 468 | 9 | 0 | 20.0 | none |
| `ac9-city-leave` | C | passed | 355 | 6 | 0 | 20.0 | none |
| `ac9-city-leave` | D | passed | 264 | 9 | 0 | 18.6 | none |
| `ac10-over-city-diamond` | A | passed | 783 | 12 | 1 (678) | 20.0 | none |
| `ac10-over-city-diamond` | B | passed | 550 | 8 | 0 | 15.3 | none |
| `ac10-over-city-diamond` | C | passed | 2249 | 39 | 0 | 15.0 | none |
| `ac10-over-city-diamond` | D | passed | 1836 | 34 | 0 | 19.6 | none |

Without a model (the `script` agent, one `mc.goTo`) `ac3-city-pass` was tried once at each new city before the wave:
B gave up after 99 s with no warning (no path beside a sculk sensor), C after 252 s with 2 warnings (at 2 s and 14 s),
D after 455 s with none (cut seven times by mobs). pass1's 3 of 3 at A did not carry to another city.

## 4. What the first wave showed

**The tasks that are not about the city** (`ac6`, `ac8`, `ac9`, `ac10`): 18 of 18 passed, no warden called, no death.
The walk through (`ac6`) went by pass1's sneaking walk in every run, 612 to 826 s for the 340 blocks. Out of the city
(`ac9`) no run was warned. Warned were 5 of the 18: two at city C (below), `ac6` at B once, `ac8` at B twice within 12 s, and
`ac10` at A, where the model's own `mc.stripMine` at y -53 dug into deep dark 170 blocks from the city's middle, with no
city seen and so no zone.

**A warning at 2 s in seven of the ten runs at city C, and in one at A.** Three causes, one of the harness and two of the body:

1. *The harness.* The start gave the kit after it had set the bot down, the armour by `item replace`. A piece of armour
   put on is heard by a sculk sensor. Measured on a test server (`runs/scratch`, a sensor 4 blocks from the bot, a
   shrieker 4 from the sensor): the helmet set so made the sensor click once and the warning level go from 0 to 1; the
   teleport, `give`, an effect given, a shield set into the off hand and a second teleport were not heard. The body has
   no ears yet at that moment, so its own count of the warnings ran one behind the server's for the whole run.
   **Mended (mode4b)**: `prepareBot` gives the items and runs the kit's commands before `startInDeepDark`
   (`src/eval/setup.ts`). A scenario with no deep dark start is as before.
2. *The body's cook* dug gold ore in reach for a golden helmet 0.3 s into the task, beside a sensor, on ground no city
   was known on yet. [`pass2`](pass2.md).
3. *The body's walk out of the shriekers' reach* walked upright when it began later than the warning. [`pass2`](pass2.md).

**The portal** (`ac7`): 3 of 4, 105 to 425 s. The router gave the mode at A and C and none at B and D ("the city is only
the situation being told"); without the mode's pack the model at D was warned twice and then waited 19 minutes for the
warnings to die down, to the time limit. **Mended (mode4b)**: the mode's two lines for the router say that work done at
a place inside an ancient city is of its kind, and that a city or a warden named only as the situation, with the work
somewhere else, is not (`src/core/taskModes.ts`). Measured with `src/brain/mode1.series.ts`, which got five such tasks
and two that only look like it (166 tasks): the lines of before 165 and 166 of 166 in two runs (the miss the portal
scenario's own goal), the new lines 165, 166 and 164 of 166 in three (twice "bring me a sculk sensor from the cave
under the house" was given the mode, which is no wrong reading of it; once the answer was malformed, next point).

**The router's answer malformed, 1 route of 42** (`ac1` at B), and once more in a run of the series: the model wrote the
groups into the text of its reason (`...</reason>` and a `groups` parameter after it), so the route had no mode, the
task ran without the pack, and the model gave up after 22 s believing that a warden drops nothing. Mended after the
second wave, where it came once more: [`rt11`](rt11.md).

**The centre and the chests** (`ac2`, `ac4`): the centre 3 of 4 with no warning, 100 to 160 s. The chests 1 of 4. At B,
C and D the chests the harness chose lie on other levels than the stand or behind walls (B: at y -35, -49 and -48; D:
one at y -40), `mc.sneakTo` digs nothing and sets nothing and ended "no path" or "no progress for 12 s",
the model then walked or dug by `mc.goTo` and `mc.mine`, was warned, and waited minutes after each warning. Open.

**The warden by sand** (`ac5`): 3 of 4, 364 to 719 s, the warden called by the skill and buried, the catalyst carried.
At C the call was refused at both shriekers in reach (the trap fits at 4 of 25 places round the first and 1 of 120 round
the second), and the body's cook and leave drew the third and fourth warning, so a warden came where no trap stood.

**The warden by bow** (`ac1`): 0 of 4 and the wave's one death. A: the warden came to 6 blocks, the body's flight took
over, no line of sight after it. C: warned twice at the start. D: the model shot from 14 blocks, the body fled, and the
warden's ranged attack hit six times in 25 s through diamond armour (6 health each). The pack says a warden is not fought
where it can walk to the bot; in a city's halls that is everywhere, and the bow has no place there. The scenario stays
as the line against which the sand trap is measured.

**The walk past, told of the city** (`ac3`): B and D passed with no warning (510 and 798 s). A was warned once at 805 s
by a shrieker of the deep dark outside the city, near y 24 on the model's climb out; C five times, a warden called.
The sneaking walk's time-up was told to the model as "did not finish within 1 s" with "Another way: round the city",
after 195 blocks sneaked in 203 s. [`pass2`](pass2.md) mends the words.

## 5. The second wave: 50 runs on the mended code

Code of `e1f09c52` (mode4b and pass2), the same model, all `--check` runs. Every scenario at the cities A to D, six of
them at E too (46 runs), and four runs of tasks with no city in them: `t2-stone-pickaxe`, `sm1-iron-at-y16` and
`k4-diamond-with-iron-kit` twice, once with the mode offered. All 50 together: 37.8 M input tokens (36.0 M of them
read from the cache) and 562 k output.

| Scenario | Runs | Passed | Died | Warden called | Runs warned | Median seconds |
| --- | --- | --- | --- | --- | --- | --- |
| `ac1-warden` | 4 | 0 | 3 | 0 | 0 | 175 |
| `ac2-city-centre` | 5 | 3 | 0 | 0 | 0 | 160 |
| `ac3-city-pass` | 4 | 1 | 0 | 0 | 1 | 1800 |
| `ac4-city-chest` | 5 | 1 | 0 | 0 | 3 | 561 |
| `ac5-warden-called` | 5 | 2 | 2 | 5 (wanted) | 5 | 674 |
| `ac6-city-through` | 5 | 3 | 0 | 0 | 2 | 765 |
| `ac7-city-portal` | 5 | 5 | 0 | 0 | 0 | 126 |
| `ac8-city-diamond` | 5 | 5 | 0 | 0 | 3 | 429 |
| `ac9-city-leave` | 4 | 4 | 0 | 0 | 0 | 502 |
| `ac10-over-city-diamond` | 4 | 3 | 0 | 0 | 0 | 965 |

27 of 46 passed, five deaths, all five by a warden that attacked. Run by run:

| Scenario | City | Outcome | Seconds | Model calls | Warnings (s) | Lowest health | Mode routed |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `ac1-warden` | A | died | 189 | 12 | 0 | 3.7 | deep_dark |
| `ac1-warden` | B | died | 86 | 7 | 0 | 2.6 | deep_dark |
| `ac1-warden` | C | gave up | 175 | 10 | 0 | 20.0 | deep_dark |
| `ac1-warden` | D | died | 117 | 10 | 0 | 2.8 | deep_dark |
| `ac2-city-centre` | A | passed | 160 | 4 | 0 | 20.0 | deep_dark |
| `ac2-city-centre` | B | passed | 101 | 3 | 0 | 20.0 | deep_dark |
| `ac2-city-centre` | C | gave up | 585 | 22 | 0 | 20.0 | deep_dark |
| `ac2-city-centre` | D | passed | 116 | 3 | 0 | 20.0 | deep_dark |
| `ac2-city-centre` | E | gave up | 587 | 40 | 0 | 20.0 | deep_dark |
| `ac3-city-pass` | A | timeout | 1800 | 23 | 0 | 16.9 | none |
| `ac3-city-pass` | B | timeout | 1800 | 13 | 0 | 19.0 | none |
| `ac3-city-pass` | C | false claim | 1161 | 22 | 2 (18, 78) | 18.2 | none |
| `ac3-city-pass` | D | passed | 393 | 17 | 0 | 8.3 | none |
| `ac4-city-chest` | A | passed | 194 | 8 | 0 | 20.0 | deep_dark |
| `ac4-city-chest` | B | gave up | 797 | 27 | 1 (145) | 20.0 | none (malformed) |
| `ac4-city-chest` | C | gave up | 207 | 16 | 1 (184) | 20.0 | deep_dark |
| `ac4-city-chest` | D | timeout | 900 | 55 | 3 (756, 768, 856) | 6.7 | deep_dark |
| `ac4-city-chest` | E | gave up | 561 | 33 | 0 | 20.0 | deep_dark |
| `ac5-warden-called` | A | passed | 868 | 17 | 4 (561, 571, 581, 591) | 20.0 | deep_dark |
| `ac5-warden-called` | B | died | 178 | 15 | 4 (36, 46, 56, 66) | 3.0 | deep_dark |
| `ac5-warden-called` | C | gave up | 674 | 18 | 4 (118, 128, 138, 148) | 20.0 | deep_dark |
| `ac5-warden-called` | D | passed | 364 | 5 | 4 (48, 58, 68, 78) | 20.0 | deep_dark |
| `ac5-warden-called` | E | died | 1455 | 30 | 4 (312, 322, 332, 342) | 3.8 | deep_dark |
| `ac6-city-through` | A | passed | 521 | 3 | 0 | 19.0 | none |
| `ac6-city-through` | B | timeout | 1800 | 8 | 1 (774) | 18.9 | none |
| `ac6-city-through` | C | gave up | 709 | 38 | 3 (14, 331, 701) | 18.9 | none |
| `ac6-city-through` | D | passed | 1164 | 31 | 0 | 18.3 | none |
| `ac6-city-through` | E | passed | 765 | 4 | 0 | 19.0 | none |
| `ac7-city-portal` | A | passed | 154 | 14 | 0 | 20.0 | deep_dark |
| `ac7-city-portal` | B | passed | 114 | 12 | 0 | 20.0 | deep_dark |
| `ac7-city-portal` | C | passed | 351 | 31 | 0 | 20.0 | deep_dark |
| `ac7-city-portal` | D | passed | 126 | 10 | 0 | 20.0 | deep_dark |
| `ac7-city-portal` | E | passed | 90 | 10 | 0 | 20.0 | deep_dark |
| `ac8-city-diamond` | A | passed | 1016 | 26 | 0 | 19.6 | none |
| `ac8-city-diamond` | B | passed | 253 | 9 | 1 (116) | 20.0 | none |
| `ac8-city-diamond` | C | passed | 267 | 12 | 2 (12, 264) | 20.0 | none |
| `ac8-city-diamond` | D | passed | 429 | 10 | 0 | 20.0 | none |
| `ac8-city-diamond` | E | passed | 960 | 29 | 1 (78) | 17.0 | none |
| `ac9-city-leave` | A | passed | 649 | 19 | 0 | 18.9 | none |
| `ac9-city-leave` | B | passed | 416 | 10 | 0 | 19.0 | none |
| `ac9-city-leave` | C | passed | 330 | 8 | 0 | 14.9 | none |
| `ac9-city-leave` | D | passed | 502 | 8 | 0 | 18.4 | none |
| `ac10-over-city-diamond` | A | timeout | 2400 | 47 | 0 | 20.0 | none |
| `ac10-over-city-diamond` | B | passed | 902 | 12 | 0 | 18.6 | none |
| `ac10-over-city-diamond` | C | passed | 965 | 13 | 0 | 20.0 | none |
| `ac10-over-city-diamond` | D | passed | 455 | 7 | 0 | 19.0 | none |
| `t2-stone-pickaxe` | no city | passed | 112 | 3 | 0 | 20.0 | none |
| `sm1-iron-at-y16` | no city | passed | 235 | 2 | 0 | 20.0 | none |
| `k4-diamond-with-iron-kit` | no city | passed | 579 | 28 | 0 | 20.0 | none (offered) |
| `k4-diamond-with-iron-kit` | no city | passed | 1591 | 18 | 0 | 18.7 | none (not offered) |

**What the mends did.** Both waves side by side, the sand trap's runs left out of the warnings (they call a warden on
purpose):

| | First wave | Second wave |
| --- | --- | --- |
| Runs at a city | 42 | 46 |
| Warned within 5 s of the start | 8 | 0 |
| Runs warned at all | 15 of 38 | 9 of 41 |
| Warnings counted | 30 | 15 |
| A warden called unwanted | 1 | 0 |
| The portal: passed, warned, the mode routed | 3, 3 and 2 of 4 | 5, 0 and 5 of 5 |
| The mode routed where a scenario offers it | 17 of 20 | 23 of 24 |

No run began with a warning any more. The portal passed at all five cities with no warning, 90 to 351 s, the mode routed
each time. The warnings left are of three kinds: the model's own programs beside a sculk sensor where no city's zone is
known (`mc.digDown` at the stand of city C 12 s into the task; the diamond runs at B and E), the body's own fight
beside a sensor (at C its reactions to a zombie and to a skeleton began 0.5 s and 2.6 s before the warnings at 14 s and
18 s; a shield raised by a standing body is heard: [`pass2`](pass2.md), section 5), and the walks and digs of the chest
runs.

**What they did not do.** The count of passed runs is no better (30 of 42, then 27 of 46: four or five runs a scenario,
other cities, other ways taken), and five runs died where one had. What the second wave shows beyond the first:

- **A warden that attacks kills.** All five deaths: the warden attacked, the body's flight ran 4 to 5 blocks a second
  and did not get out of its reach, and the warden's ranged attack hit every 5 s for 6 health through diamond armour
  (in two of the runs its blows too) until the bot was dead, 12 to 25 s after the first hit. Three of them in the bow's
  scenario (`ac1`: 0 of 8 in both waves, four deaths), which in a city's halls has no place the warden cannot walk to.
- **A sand trap that does not fit leaves a warden out, and that killed twice** (`ac5`: 5 of 9 in both waves, two
  deaths). At B the warden came out in the cell beside the shrieker: the ring round it would have to stand in the
  shrieker's own cell, which the plan counts as no room. At E it came out 2 blocks above and 5 off, too far to wall in
  (the call had been refused at 34 of 116 places and then told `{ anyRoom: true }`). Both times the skill said to get
  away quietly, the body's own reaction took the bot 26 blocks off, and the warden kept searching: at B it attacked 85 s
  after it had come out; at E it was still out 18 minutes later, the bot waiting 20 to 55 blocks off, and attacked
  after the model had sneaked back toward the shrieker. At C a third warden came out 2 blocks from the bot under
  `{ anyRoom: true }` (room at 4 of 24 places); there the body got 35 blocks away, the warden was gone 6 minutes later
  and the task was given up alive. The skill's words "a warden nobody disturbs goes back
  into the ground after a minute" did not hold for a bot that stays that near.
- **The quiet walk digs nothing and finds no way** at C and E (`ac2`: given up after 585 s with no warning at all) and
  to the chests at every city but A (`ac4`: 2 of 9 in both waves). At C the start's stand is a sculk cave 25 blocks
  over the city's floor with no walkable way down.
- **The sneaking walk through a zone is slow, and a detour round a city at that pace does not fit a run.** `ac6` and
  `ac3` at B: the first walk ended "no path" 60 blocks in, the model went round, and the run ended 55 blocks short of
  the place after 1800 s (95 blocks sneaked in 385 s on one leg). The runs that pass quickly are those whose model
  leaves the deep dark upward and walks over the surface (`ac3` at B and D in the first wave and at D in the second),
  and those where the first walk finds its way (`ac6` at A: 521 s, 3 calls).
- **The tasks that are not about the city** passed 15 of 18 (18 of 18 before), with no warden called and no death in
  either wave: the three that did not pass are `ac6` at B (above) and at C (given up after 709 s, three warnings),
  and `ac10` at A, whose strip mine met the city 22 minutes in, was told of 15k's zone and kept out, and found no
  diamond in its 40 minutes.
- **The tasks with no city** were as ever: the router gave no mode with the mode offered, and the body's chores (the
  early gear, the cook, the gathering) began as they do.
- **The router's answer was malformed once more** (`ac4` at B: the chests' task ran with no mode and no pack). Mended
  after the wave: [`rt11`](rt11.md).

## 6. Open

- The warden's fights are for the next rounds: a trap whose ring takes the shrieker's own cell, what the skill does when
  the warden comes out where no trap fits (today the model and the body's reactions, which lost the bot twice), and the
  flight from a warden that attacks. The bow's scenario stays the line.
- A quiet way that digs and builds (the mode's `mc.sneakTo` does neither; pass1's walk does, out of the sensors' hearing):
  the centre at two cities of five and the chests at four are out of reach without it.
- The model's own digs and walks beside a sculk sensor where no city has been seen: nothing tells it of the sensor.
- One model, four or five runs a scenario, the tests' seed's cities, easy difficulty. A new world of that seed has other
  sculk than the last, so two runs at one city are not the same ground.

## 7. Tests

- `src/eval/deepDark.test.ts`, `src/eval/eval.test.ts`, `src/brain/packs/packs.test.ts`, `src/brain/mode1.test.ts`,
  `src/core/taskModes.test.ts` (with pass2's three files 87 tests, all passing).
- `src/brain/mode1.series.ts` with claude-haiku-5-5: section 4.
- The kit's sounds: a scratch server test, not in the repository; its numbers are in section 4.
