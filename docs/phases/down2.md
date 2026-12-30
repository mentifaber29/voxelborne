# down2: the way down from a hall's ceiling (18b's boat edge made in the floor, in the Overworld from a floor over a drop)

A round on the branch `mode1-deep-dark` (a test phase: nothing of it is in `main`). After mode9's runs the owner chose
"the way down" of the two open points named then: a body on a block of a hall's ceiling that no call gets down from
([`mode8`](mode8.md), section 5).

## 1. The case

Twice in mode8's runs from the old starts over a city (`MODE7=off`) the model aimed its walks at the city's depth, and
its `mc.digDown` came out in the ceiling of the city's hall:

| Run | Where the bot stood | What each call said |
| --- | --- | --- |
| `ac5` at C, second wave | (-12227, -24, -4222), on the ceiling's last layer (sculk at -25), 29 of air under it, in a stair one block wide its `mc.digDown` had cut | `mc.goTo(-12226, -50, -4226)`: "no way on land; no straight leg: nothing to go along; by boat: no edge with a drop of 4 or more within 10 blocks in sight"; `mc.digDown(-50)`: "every direction is blocked here: ... an open drop of more than 3 blocks below"; before that, at (-12226, -24, -4226), "on a perch with a fall of up to 31 blocks on 2 sides"; `mc.pillar(-1)`: "no solid column to dig down within 12 blocks"; `mc.mine` of the floor: "holds the bot up, with 29 blocks of air under it"; `mc.boatDown`: "no edge"; the water bucket poured under its floor: "occupied by sculk_vein". The model gave up alive after 364 s. |
| `ac5` at E, first wave | (-15722, -31, -4032), on sculk at -32, 10 of air under it | The same four answers; the bucket "cannot see a face to pour against". The model walked back to its start's cave and dug down elsewhere, 26 steps to the city's floor, and passed. |

The body has a way down from such a place: the boat (5t). A player who stands where the floor is whole round him digs it
out beside him, sets the boat at the hole's edge and drives into it. Round 18b built that (`src/body/boatHole.ts`, the
made edge), but only in the Nether.

## 2. The cause

`mc.goTo`'s way down by boat (5t, `nav.ts`) asks `boatDown` for an edge near: a floor block with an open cell beside it
over a drop and a stand behind it on floor of the same height (`boatDrop.ts` `findEdges`). In a stair one block wide
that comes out in a ceiling there is none: the stair's cells are cut into the rock, the floor round the bot is the
ceiling's whole last layer, and the drop is under it. Where `boatDown` finds none, goTo asks 18b's made edge
(`madeEdgeFits`), which is the Nether's alone: "a goal below in the Overworld is a cave's, under the cave rules". So the
error said "by boat: no edge", and no call of the model's could do more: `mc.mine` refuses the floor under the feet over
a fall, `mc.digDown` refuses a step over an open drop, `mc.pillar(-n)` needs a solid column. Every one of those is a
rule of the body's that keeps it from a fall, and each is right.

## 3. What was changed

- `src/body/boatHole.ts`: `madeEdgeFits` in the Overworld too, behind the knob `boatHoleKnobs.overworld` (`DOWN2=off`:
  the line), only where the bot's own floor block stands over open air of 4 or more down to ground (`dropUnderFloor`:
  a fluid, the world's floor or an unloaded column under it is not the rule's), for a goal 4 or more below at any
  distance across (the walk goes on from the drop's foot). Everything after that is 18b's as it is: the places for a hole
  within 8 at the floor's level, through at most 2 layers to open air, with room for the boat dug two high, at most 24
  cells; the ride planned with the boat's ticks and judged by `boatDown`'s rules; the cells dug with the body's own dig;
  then `boatDown` itself, which judges again by what the eyes see. In the Nether nothing changes.
- `src/body/dropBoat.ts` (down1): with no boat carried, a boat is crafted of the wood carried for goTo's way down where
  there is an edge near, and now also where goTo would make one (the same knob).

Nothing of the model's text: goTo's words where none can be made are 18b's ("; a boat edge made: ...").

## 4. Measured

- Unit tests (`src/body/boatHoleDown2.test.ts`): a hall of 29 of air under a ceiling with a stair cut into it, as at C.
  `findEdges` finds no edge there, the made edge lands on the hall's floor (a hole through the ceiling's layer, room for
  the boat, at most 24 cells); `dropUnderFloor` reads 29 there, 0 on the stair's top, nothing over water, lava, the
  world's floor or an unloaded column; the gate holds in the Overworld for a goal 4 or more below, across too, and not
  for a goal less than 4 below, on the stair's top, in the End or with either knob off; the Nether's cases as before.
  With the boat tests of 5t, 15e, 18b and down1: 48 of 48.
- A server test (`src/body/boatHoleDown2.itest.ts`, `DOWN2PROBE=sky,c,e`), the bot in the vanilla profile and the deep
  dark's mode, mobs off, one run of each:

  | Place | `DOWN2=off` | On |
  | --- | --- | --- |
  | A ceiling built in the sky, 29 of air under it, a stair cut in it | `unreachable` in 8 s, the runs' words ("by boat: no edge with a drop of 4 or more within 10 blocks in sight") | there in 33 s: a hole north of the floor block, 15 cells dug, a ride of 30, health 20 to 20, the boat back |
  | The same, the goal 13 across | | there in 68 s: 16 cells dug, a ride of 30, the walk on from the drop's foot |
  | The same, no boat carried | | there in 40 s: a boat crafted of 2 of the 8 logs (the table carried set down), 14 cells dug, a ride of 30 |
  | C's stair of the run, cut at the run's cells in the tests' world | `unreachable` in 28 s, the same words | there in 39 s: 16 cells dug, a ride of 30 to the hall's floor at -54, unhurt, the boat back |
  | E's place of the run | `unreachable` in 12 s, the same words | there in 47 s: 18 cells dug, a ride of 16.5 to -47.5, unhurt, the boat back |

  down1's own probe (`DOWN1PROBE=sky`, a ledge with an edge) as before: the line `unreachable`, the fix there in 16 s.
- Unit tests in all: 6386 of 6400; the ten that fail are the nine that failed before the round (clean1's four digests,
  28c3, 28c4, three of the supervisor's) and 10z, which passes alone (its timing).

## 5. With the model

Six runs with claude-haiku-5-5 on the round's first commit, two at a time, from the old starts over the city (`MODE7=off`),
`ac5-warden-called` twice and `ac2-city-centre` once at each of C and E, the kit of down1:

| Scenario | City | Outcome | Time | Calls | The way down, and what happened |
| --- | --- | --- | --- | --- | --- |
| ac5 warden | C | success | 364 s | 4 | None needed: a shrieker beside the start (-12253, -22, -4210), as in mode8's first wave. |
| ac5 warden | E | died | 686 s | 28 | **The made edge**: `mc.goTo` to the city's depth from sculk at -32, 12 cells dug, a ride of 18 to -49, health 20 to 20, the boat back. On the floor `mc.buryWarden` refused the shrieker's ground (room at 11 of its 32 places), and the warnings went on to the fourth there and again at another shrieker while the model gathered the city's wool: wardens came out 14, 20 and 7 off; the quiet way from the last ended with it attacking 4.9 off, the flight did not get away (two booms, two blows). The warden's case of mode5 ("a run that begins with the warden a few blocks behind does not get away"), not this round's. |
| ac2 centre | C | timeout | 900 s | 48 | Its `mc.digDown` came out on sculk at -33 over 15 to 20 of air, at (-12190, -33, -4240), another place than mode8's. `mc.goTo` for -48 made an edge there: its stone pickaxe (an iron one carried) broke in the dig, and the next cell's dig ended "digging deepslate did not finish within 6 s". Then a `mc.boatDown` and a `mc.goTo` toward -40: every ride "would come down at y -48, under y -46" (5t's lowest landing, 6 under the goal); its `mc.goTo` for -47 26 s later was answered with those two refusals, "looked at here less than a minute ago". Then `mc.mine`, the bucket, `mc.digDown`, `mc.pillar(-1)` refused as in mode8; alive at its end, no warning. Both causes mended (section 6). |
| ac2 centre | E | success | 588 s | 31 | Down by `mc.digDown` and walks; no boat. No warning. |
| ac5 warden | C | gave up | 1173 s | 32 | Its `mc.digDown` toward -50 heard three times by shriekers over the city (at -27, -36 and -38), the third with the bot at -39 in its stair; `mc.sneakTo` found no path on from there, the model waited out the warnings, and its walk back up drew the fourth; a warden came out, the body kept away from it; alive. mode8's open point ("`mc.digDown` is loud near the city"). |
| ac5 warden | E | success | 498 s | 9 | Down by boat from an edge in sight (5t), 22 to -51; a shrieker at -51, the warden buried. |

Three passed, two gave up alive, one died (of a warden, in the city). The made edge was asked for twice: once it went down,
once its making failed and its refusals were kept for a lower goal.

## 6. Two mends after the runs

- `boatHoleKnobs.digAgain` (`src/body/boatHole.ts`): a cell of the made edge whose dig ran out of time is dug once more (the
  next dig takes another tool). Only an `ActionError` "timeout" with the block still there.
- `refusalKnobs.byLowest` (`src/body/boatDrop.ts`): a refusal remembered (boatDown's, 5t, and the made edge's) holds only for
  a call judged with the same lowest landing (`landingFloor`: the caller's, else 6 under the goal's height, else the
  Nether's shore). goTo asks with its own; dropBoat's check (down1) asks as before. 5t's case for the memory (five walks of
  one search from one spot, the same goal) keeps it.

Both behind `DOWN2=off` with the rest. Measured on a test server at the sky's hall (`DOWN2PROBE=mend`), one run of each:

| Case | Knob off | Knob on |
| --- | --- | --- |
| A stone pickaxe with 2 uses left beside the diamond one | `unreachable` in 17 s: "a boat edge made: digging deepslate did not finish within 6 s" (the run's words) | there in 33 s, 15 cells dug, a ride of 30, unhurt |
| goTo for a goal 14 over the hall's floor, then within the minute goTo to the floor | the first refused (600 rides judged, all under its lowest), the second "(looked at here less than a minute ago)" twice | the first refused the same; the second there in 34 s, a ride of 30, unhurt |

The probes of section 4 run again with the mends: the same outcomes (sky 34, 69 and 40 s; C 39 s; E 47 s). Unit tests: the
refusal's rule (`refusalHolds`) in `boatHoleDown2.test.ts`; the boat tests 49 of 49; in all 6388 of 6401, the nine that
failed before the round failing.

## 7. A second wave after the mends

The same six runs on the mends' commit (`11b37a10`), two at a time, the same starts and kit:

| Scenario | City | Outcome | Time | Calls | The way down, and what happened |
| --- | --- | --- | --- | --- | --- |
| ac5 warden | C | gave up | 503 s | 14 | None needed: the shrieker beside the start. The warden walled in and buried 7.3 s after it came out, dead 264 s after the sand; the catalyst lay at (-12255, -22, -4214), under a wool of the ring. The fetch's three walks toward the stand beside it, from the hold 18 blocks off, ended 4 blocks nearer; the model's own `mc.sneakTo` there found no path, its `mc.goTo` was cut by a further warning, and it gave up alive with no catalyst. mode3's fetch, not this round's. |
| ac5 warden | E | success | 904 s | 25 | `mc.goTo` toward the city's depth from the floor at -29 to -31 was cut twice by the standstill watch (10k: 30 and 31 s without moving, in the walk's part of the call, before any boat was looked at; section 9). The third, for a goal straight below, found no way on land in 10 s and **made the edge**: 12 cells dug, a ride of 19 to -50, health 20 to 20, the boat back. Then the warden buried at a shrieker of the city, the catalyst. |
| ac2 centre | C | gave up | 261 s | 29 | No made edge asked for: `mc.digDown` stopped at -33 on a perch, `mc.pillar(-8)` and `mc.pillar(-9)` dug a shaft to -50; from its foot `mc.sneakTo` found no path, a few cells dug by `mc.mine`, given up. No warning. |
| ac2 centre | E | gave up | 536 s | 24 | After 300 s of `mc.sneakTo` with no path through cells not seen yet and two `mc.digDown` to -31: `mc.goTo` for -44 bridged four gaps of lava on that floor (5, 1, 1 and 1) and rode off an edge in sight (5t), 15 to -46, health 20 to 20. 2 s after the landing, the boat not yet broken, the shrieker at (-15674, -47, -4038), 7 blocks off, warned: ac2 fails at a warning, and the model gave up alive. |
| ac5 warden | C | gave up | 606 s | 40 | `mc.digDown` from the start to -50, heard once at -27; on the streets the shrieker reached gave room at 15 of 111 places; a second warning at another; given up alive. |
| ac5 warden | E | success | 662 s | 17 | `mc.goTo` from the floor at -31: no way on land, **the made edge**: 12 cells dug, a ride of 18 to -49, health 20 to 20, the boat back, 113 s for the call. The first shrieker's ground refused (4 of 32), a second's taken with `{ anyRoom: true }` (48 of 116): the warden buried, the catalyst. |

Two passed, four gave up alive, none died. The made edge was asked for twice, both at E, and took the bot down both times,
unhurt; an edge in sight once (E). At C no model asked goTo for the floor below (`mc.digDown`, `mc.pillar`, the shrieker
beside the start). Neither mend was called on: no dig of an edge ran out of time and no refusal was given.

## 8. Open

- The mends are measured on the server only: the second wave did not call on them.
- A goTo whose walk stands for 30 s or more before the boat is looked at is cut by the standstill watch (10k) and never
  gets to the boat or the made edge: twice in one run of the second wave at E; the model's third call went down. Not seen
  again in twelve replays, and what took the run's stand from 18 s to 30 is not known (section 9). 5t's order (the walk
  first) and the watch are as they were.
- The cells dug for the hole and the boat's room are dug by the body's own dig: a sculk sensor within its reach hears
  them. Whether one was in reach at C's and E's places was not looked at.
- A goal far across is gone down to first, wherever the made edge lands within 8 of the bot, and walked to from there.
- The ride lands on what lies below: the hall's floor, a street, a building's roof. 5t's judge refuses a way through lava,
  fire, a block, water or cobwebs and lava or fire round the landing; a landing beside a sculk sensor or a shrieker is
  not judged. In the second wave a ride off an edge in sight landed 7 blocks from a shrieker, which warned 2 s later.
- Not this round's: the sand trap's fetch from its hold. At C the catalyst lay under a wool of the ring, and no walk got
  back to the stand beside it.
- The room-only places (no layer to dig, only the room over a floor block at an open side) were not built: no measured
  case needed them.

## 9. The two cut calls replayed

No code was changed for this. The run's two cut calls of `mc.goTo` at E were made again without a model on test servers of
the same seed, from the run's start and from the two places it stood at, with the run's kit: call 1 to (-15660, -50, -4032)
four times, call 2 to (-15669, -50, -4020) eight times. The first replay had the reflexes off, the others on. Every path
search was logged by a scratch test (not in the repository).

- **No call was cut.** The watch was on in ten of the twelve; the longest stand was 18.1 s.
- **Call 1** went down by boat 4 of 4, unhurt. **Call 2** went down by boat 4 of 8. One of the others had 40 s asked for and ran
  out of time, two were interrupted by a shrieker's warning after lava bridges on the bot's level, and one ended "no path",
  its made edge dug and not reached.
- **What goTo does while it stands**: the search on foot, 10 s at most; the search with lava bridges, 6 s at most; a straight
  tunnel where one fits, with a search of its own; the boat only then. Together up to 18 s of standing.
- **The 10 s begin anew** whenever a block near the way changes or the walk gets stuck (the pathfinder drops its search and
  starts another). With the walk's own digs in between, the part on foot of call 2 took 32 to 61 s before it gave up.
- `mc.digDown(-49)` from the run's second stand took 42.5 s for 0 steps, as in the run (41.7 s): three searches one after the other,
  each out of its 10 s, two of them begun anew by the walk's digs.
- **The time asked for is not the cause**: a search's limit is fixed and does not follow `timeoutMs`. The run's stands of 30 s fit a
  search begun anew more often, but the trace does not record the searches, so this is a reading and not a finding.
- **Afterwards** ([`path1`](path1.md)): these replays of call 1 did not have the shrieker the run's body knew, and went another way.
  With it the walk passed the run's own cell, and the run's load there says that the walk's own search hung, no plan beside it.
