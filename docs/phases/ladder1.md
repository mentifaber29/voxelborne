# ladder1: a walk at a ladder's foot

Round of 2026-12-19, on `main`, after [creep1](creep1.md), which had found the fault and left it open (section 5). The owner,
asked whether it is to be mended next: "Mend the ladder" (translated).

Files: `src/body/vines.ts` (`vineKnobs.ladderCorner`, `vineKnobs.ladderFoot`, `LADDER1=off` the line; `cornerOffClimb`, used by
`noClimbTraps`; `ladderFootNodes`, `aimAtLadderFeet`), `src/body/nav.ts` (the latter's call), `src/body/testing/planWalk.ts` (the
tests' walk takes the same aim), `src/body/ladder1.test.ts` and `src/body/ladder1.itest.ts` (new), `AGENTS.md`, this record, the
roadmap's entry.

## 1. The case

In the stronghold of the tests' seed at (-12880, -6528) a walk that began in a ladder's lowest cell stood there with no key held
until "no progress for 12 s": 15 times at (-12944.3, 30, -6487.5) in a run of 2026-12-18, 6 times at two ladders in a red run of
`stronghold14x`. `mc.goTo` from either place does it every time.

## 2. The cause

In the game a body in a climbable climbs when it pushes against a block, and it does so standing on the floor in the ladder's
lowest cell too. The pathfinder plans and aims there as if the ladder were an ordinary cell. Two of its steps fail on that. It
holds a key only where its own simulation of the next step gets there; where none does it holds none, plans the same again after
3.5 s, and the stuck watch ends the walk.

1. **Out of the ladder's cell round the corner.** The first step of the plan was a diagonal from the ladder through the doorway
   beside it, past the corner of the wall the ladder hangs on. The box meets the corner and the body climbs. The cell beside the
   ladder, through which the box has to pass, is two high there: the floor of the loft lies over it, with a hole for the ladder.
   After 0.2 of climbing that floor holds the body in the ladder's column, and it climbs to the loft. Swept in memory over the
   heights of the three columns, the three walls a ladder can hang on there and a vine: a level diagonal fails exactly where the
   own column is open over the head and the cell beside has its lid at two, whatever lies over the goal; with the lid at three it
   goes.
2. **Into the ladder's cell from beside.** The plugin aims at the top of a block where a node is "in" one. A ladder is a block to
   it, so the aim is the ladder's top: one over the floor, 0.2 off the middle toward the wall. Walking along the wall the body
   steers into the edge of the ladder's slab. From 25 starts round the middle of the cell beside, a step into the ladder's cell
   stood still in 7; a walk past it stood in 1 and climbed over a block up the ladder first in 18.

The second was not known before; the scan below showed it. With a loft over the ladder it ends the walk the same way.

## 3. The change

1. A diagonal out of a climb cell (a ladder's, a climb plant's) is no move where a corner is solid, the own column open two over
   the feet and the cell beside lidded there (`cornerOffClimb`). Two straight steps go round the corner, 0.6 of a step more. Every
   other diagonal stays.
2. The node of a ladder's foot (a floor under it, the ladder two high or more) is aimed at that floor, in the middle of what the
   slab leaves free. The cell's own middle was tried first: it is 0.01 off the slab's edge, along which the body slid so slowly
   that 10 of 95 walks at one ladder were planned anew once. The holds up the ladder and the way down keep the plugin's aim.

## 4. Tests and measurements

Every short walk round the foot of a ladder, in memory: the body's own plan from each stand within 2 blocks to each other one, up
to 13 starts each (those in the ladder's slab, where no body stands, left out), walked as the plugin walks it and planned anew at
each stall (two scratch tools, not in the repository). "No progress": four stalls in a row. The
blocks are the server's, read from three places of the tests' seed.

| no progress, of the walks by the ladder's foot | ladders | line | fix |
| --- | --- | --- | --- |
| (-12880, -6528), the case's stronghold, on the floor | 3 | 103 of 750 | 0 of 714 |
| (-5472, -816), a stronghold | 3 | 93 of 585 | 0 of 561 |
| (5648, 768), a stronghold and the trial chambers by it | 5 | 151 of 936 | 0 of 900 |
| the three again, to and from the floors above and below (not every pair of them: the time) | 11 | 793 of 7,016 | 0 of 8,133 |

In the line 54 of the 1,125 walks on the floor that began in the ladder's cell stood still, 53 of the 396 into it and 240 of the
750 past it: past it is the commonest by far.

Unit tests (`ladder1.test.ts`): the two rules; the plan from the foot to the doorway, the diagonal in the line and round the
corner in the fix; from where the bot stood the line finds no key and the fix gets there from 15 starts; along the wall past the
foot and into it the fix stays on the floor where the line stands or climbs; up the ladder from beside its foot.

`ladder1.itest.ts` on a test server, in the real stronghold:

| walk | line | fix |
| --- | --- | --- |
| from the first ladder's foot through the doorway | no progress for 12 s | 4.9 s |
| from the second's | no progress for 12 s | 2.2 s |
| along the wall past the third's | no progress for 12 s | 1.7 s |
| up the first to the loft | 2.7 s | 2.7 s |
| from the loft back down | 1.7 s | 1.6 s |

The whole search, `stronghold14x.itest.ts` (arrival, fix, 15 minutes a run): the portal room in 3 runs of 3, after 167, 559 and
589 s, and no walk in them stood for 12 s. (creep1, the day's earlier round: 3 of 4, after 184, 523 and 755 s, the fourth with
eight walks that stood.)

Neighbours, all green on test servers: `vines19f3`, `vines19f4` and `vines19f5` (the climbs up and down vines and ladders),
`doorWalk`, `strongholdDoor` at (5648, 768). The
typecheck is clean. All unit tests: 6,262 of 6,271 pass, 5 fail, none by this round: `28c4` and one each of `boxControl`, `programs`
and `supervisor` were red before it, and `28c3`, which measures times, is red now and then (alone three times each with the round
and without it: once red, twice green in both).

## 5. Open

- A ladder of one block alone keeps the plugin's aim: the point is the one for standing on its top too.
- A diagonal step up out of a ladder's foot round a solid corner stood still in the sweep from 3 of 15 starts, the ones 0.2 off
  the middle away from its goal. No walk round the 11 ladders above stood at one. Left.
- Two other places where walks of the wooden door drills stood, (-5471.3, -24, -818.9) and (-12946.3, 30.2, -6502), have no
  ladder: the first is the drill with flooded doors. Not looked into.
- Not seen in a run with a model.
