# lid1: go_below's roof over the head, also on a short block

Round of 2026-12-11, the owner's word after tobyclara1 run 12 ("yes, fix run 12").

## The case

tobyclara1 run 12 (`runs/cloud/tobyclara1/vb-tobyclara1-12-toby`, 278 min, 14 ender eyes, the overworld at night by a desert's
edge). Weakness I from a parched's arrow and a stone sword (a hit of 1): `defend` gave way, three flights in 0.7 min (phantoms, a
spider, husks), then `go_below` at (589, 72, -52): "dug 4 down at (589, 72, -52) to (589, 68, -52), 0 netherrack put in, not
sealed ((589, 70, -52) is where the bot's own body is: a player places no block into itself)". The shaft stayed open, and
zombies and husks came down it one after the other: within a second the first (`fight_close`, killed, health 11 to 9), then two
more (`fight_close` "in a one-wide passage", killed with the stone sword, health 9 to 4.6), then a husk and a zombie together;
at health 3 `break_off` "the passage closed toward them", and dead at (589, 69, -51) 21 s after the shaft.

The recording's blocks at the death (ServerReplay piece `2026-12-11--<time>.mcpr`, review tools' terrain reader): mud at
(589, 67, -52) and (589, 68, -52), air from 69 up. Bot and zombies stood at y 68.9 the whole fight.

## The cause

Mud is 14/16 high. The feet at the shaft's bottom stood at 68.875, and `sealOverHead` (nightBelow.ts) took
`bot.entity.position.floored()` as the feet's cell: 68, the mud's own cell. Its cells (`sealCells`) are the feet's and the
head's sides and the feet's cell + 2 over the head: 70. The body reached from 68.875 to 70.675, so 70 was the head's cell and
`place` refused it (wayOut.ts `placeRefusal`). On a full block the feet stand at 69.0, the floored cell is 69 and the roof 71.
The same floored feet are in `sealReady` (creeper.ts's pit, 24a).

## The change

- `nightBelow.ts` `sealFeet(p)`: the cell `sealCells` works from is the one under the head's cell,
  `floor(y + 1.8 - 1e-4) - 1`, so that the roof is the first cell over the head; on a full block that is the floored feet
  (nothing changes), on mud, soul sand, a path block, farmland or a slab one higher. `sealOverHead` and `sealReady` use it.
- Knob `lidKnobs.head` (env `LID1=off`: the floored feet, the line).

Nothing else of go_below changes: where it digs, how deep, the flight first, the words.

## Tests and measurements

- Unit (`nightBelowLid1.test.ts`, 4): the cell on a full block (both arms the same), on 14/16, 15/16 and 8/16 (fix one over, line
  the block's own), run 12's shaft (the fix's roof at 71, the line's at 70 in the head), a shaft on stone (71 in both). With
  `nightBelow.test.ts` and `nightBelow24a.test.ts`: 16 of 16.
- Server (`nightBelowLid1.itest.ts`, a test server of its own): a platform 4 high in the arena, the column dirt 3 deep over the
  floor block, the bot on top; `toMiddle`, `pillar(-SHAFT_DEPTH)`, `sealOverHead` as go_below calls them, 2 reps a floor and
  arm. Mud: the feet at 200.875, the line "0 cobblestone put in, not sealed ((8200, 202, 8200) is where the bot's own body
  is ...)" (the run's words) and the shaft open over the head, 2 of 2; the fix "1 cobblestone over the head: out of their reach
  and sight", the roof at 203, 2 of 2. Soul sand the same (line open 2 of 2, fix sealed 2 of 2). Stone: the feet at 201.0,
  sealed with the roof at 203 in both arms, 4 of 4.
- go_below's existing server tests, on a test server of their own: `night24a` (cases shaftrun, pitrun, pit: the shaft and its
  roof, the creeper's pit; 2 reps an arm) 12 of 12, its roof "sealed" in 7 reps, as before; `dayUp14w` (night: go_below's
  shaft and seal, then the stronghold's legs) 1 of 1; `outpost7q` (night: 7q's go_below) 1 of 1.

## Open points

- Run 12 died of more than the open roof: Weakness from a parched's arrow, a stone sword, the night at the
  surface counted "full gear" with a stone sword (night_watch "as by day"), no sleep (phantoms). Not touched.
- The zombie that comes down an open shaft before the roof is up: go_below already says "a mob came down after it: fought
  there, then the roof"; in run 12 the roof was never up, so that was not the case here.
- `go_below`'s other floored feet (the shaft's spot, the words) are as before: they name the column and its depth, not the roof.
