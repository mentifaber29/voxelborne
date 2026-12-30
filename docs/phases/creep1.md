# creep1: the stronghold's walks past a creeper

Round of 2026-12-19, on `main`, after [web1](web1.md). The cause was found in [door3](door3.md), section 4b; the owner, asked
whether the web's cut and the creeper's rule are to be mended: "Mend both" (translated).

Files: `src/body/strongholdSearch.ts` (`creeperWayKnobs`, `CREEP1=off` the line; `creeperStep`, used by `insideWalk`),
`src/body/creep1.test.ts` and `src/body/creep1.itest.ts` (new), `AGENTS.md`, this record, the roadmap's entry.

## 1. The case

Within 7 blocks of a creeper the body knows of no walk in the stronghold had a move: "the pathfinder found no move from here", and
the search marked the places, and the doors, as not to be reached. In a red run of `stronghold14x` that was some 25 walks in 4 s,
the way to the portal room among them. The creeper stood behind a wall.

## 2. The cause

12e (2026-11-27) made a step near a creeper cost 40 more in the stronghold's walks (`CREEPER_STEP_COST`), meant as dear and not as
forbidden. The pathfinder asks for that cost for each cell of a move and adds the answers up: 3 for a step forward, a jump up or a
drop, 4 for a diagonal, 5 or 6 for a diagonal up. It leaves out every move over 100. At 40 a plain step was 121, so each one was
out.

## 3. The change

A step near a creeper costs 10 more for each answer. A plain step is then 31, the dearest move (a diagonal up) 63, and a web cut
on the way (44 more with a sword) still fits under the 100. A way round the creeper is still taken where there is one; where there
is none, the walk goes past it.

Unchanged: the creeper's reach of 7 blocks, the price of a stand beside one when the search chooses where to go (80, so the places
away from it come first), and every reflex: from a creeper within 6 the bot runs, in sight or not, and a fusing one is met as
before.

## 4. Tests and measurements

Unit tests (`creep1.test.ts`, on the pathfinder's own moves): one way past a creeper is taken (at 40: none); every plain step
beside it is a move (at 40: 0); a way round is still taken; no move goes over 100; a web in the way past a creeper is still cut.

`creep1.itest.ts` on a test server, the real stronghold at (-12880, -6528), from the doorway at (-12892, 36, -6532):

| 30 s of `mc.findStronghold`, a creeper 4.2 off behind the wall, the reflexes off | line | fix |
| --- | --- | --- |
| walks that found no move | 3, 3 | 0, 0 |
| the farthest the bot came | 7.3, 7.3 | 39.4, 39.4 |

(door3 counted 46 and 45 such walks at 40 from this doorway; why there were more then was not looked into.)

What 12e's price was for (one arm of its drill went back to one creeper 77 times in 15 minutes), measured with the reflexes on:

| | line | fix |
| --- | --- | --- |
| a creeper that does not move in the crossing before the doorway, 45 s | 7 walks with no move, 2.6 far, 2 reactions | 0, 26.7 far, none |
| a live one in the same place, 45 s | 2 with no move, 49 far, 2 reactions | 0, 49 far, 1 reaction |
| a live one behind the next door, 60 s, two runs | no such walk, 87 and 71 far, no reaction | the same, 67 and 63 far, no reaction |

No run went back to the creeper, and none lost more than 0.4 health.

The whole search, `stronghold14x.itest.ts` (arrival, fix, 15 minutes a run instead of the test's 25), with web1 and this round:
the portal room in 3 runs of 4, after 184, 523 and 755 s; the fourth did not find it in 904 s. In none of the four did a walk find
no move, and in none did the search stand at a web in the library. The fourth was cut 13 times by the stronghold's mobs and lost a
minute and a half to eight walks that stood still (below). With the creeper's cost alone at 20, before the two rounds, 2 runs of 2
were red (door3).

## 5. Open

- The sea at the stronghold's library, door3's third cause: a bot that surfaces through the open water there does not get back in.
  Not part of this round. Two of the four runs surfaced there, 2 and 3 times, and were "out of the stronghold" as often; both got
  in again and found the room, after 755 and 523 s.
- A walk that begins at the foot of a ladder stands there until "no progress for 12 s": 6 times in the red run, at the ladders
  (-12945, 30, -6488) and (-12956, 30, -6488), and 15 times at the first in a run of 2026-12-18, before both rounds. `mc.goTo`
  from either place does it every time, with `WEB1=off` and `CREEP1` at 40 too; with the first ladder taken out the same walk is
  there in 4.8 s. The cause was not looked into. (Mended since: [ladder1](ladder1.md).)
- Not seen in a run with a model.
