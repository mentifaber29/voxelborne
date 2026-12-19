# wall3: walls at a drop are walls, the hold in them beside the reflexes, a knock never back to the mob's cell

Round of 2026-12-11, the owner's word after tobyclara1 run 13:

> it's not about behaving much differently while walling in. he should wall himself in as before; maybe when he gets
> knocked away, the original cell should not count as the place to wall in, but simply the current or next one, so not
> that he then keeps running back to the cell where the hostile mob is. and when the wall is finished, e.g. also when
> there is a side over a drop, he should still wait as before, but he should not block because of it and e.g. still
> react quite normally with all reactions, but still keep waiting, just not so that the walling in then blocks
> everything.

## The case

tobyclara1 run 13 (`runs/cloud/tobyclara1/vb-tobyclara1-13-toby`, 276 min, a Nether fortress, "Toby was slain by Wither
Skeleton" at (71, 64, -184)). From the death back:

- -20.67 s `defend` against a wither skeleton 2.3 away, cut 0.2 s later "a dangerous group near: 2 wither_skeleton".
- -19.72 s `flee_group` "3 wither_skeleton (nearest 3.1)": "plan: 4 to place, 0 held, can close; west over a drop, south 2 to
  place, north 2 to place"; -18.62 s "walled in where it stood (5 blocks placed)"; -18.61 s the reaction's end: "no way out
  through the terrain (a pocket of 1 cells shut in all round): walled in where it stood (5 blocks placed); ...; 3 still near
  (wither_skeleton 2.3, ...), no walls round it". The hold in the walls had ended at once.
- The model (its next turn read "The immediate group has cleared": the reaction's end words came while its program waited and
  never reached it) wrote `mc.wait(4000)`, then `mc.findSpawner`; the search's first work slice began with a dig: the north
  wall.
- -7.09 s `defend` (a wither skeleton 1.9 away), -4.88 s `flee_group` again: "plan: 1 to place, west over a drop, north 1 to
  place". A wither skeleton stood in the walls' cell itself, at (72.7, 64, -183.3). Its blows pushed the bot west to x 71.75, the
  rim of the drop (lava_guard and the edge hold kept it there); "knocked out of its cell to (71, 64, -184): back into its cell"
  three times in 3.3 s, each step into the skeleton with the shield down for it, a blow at each; dead, the body fell to
  (71, 59, -184).

## The cause

1. **The hold read the walls as eight solid cells.** `bunker` says "walled in" with a side over a drop (7d: no walker comes up
   a drop), but the flight's hold in its walls (`noWayEnd`), the reflexes' `sealedAround` and 11m's guard of the walls
   (`wallsToStayShut`) asked for all eight cells solid. With the drop side's two open the hold ended at once, nothing held the
   next program, and the guard did not keep the walls from the walk's dig.
2. **The hold was a reaction.** Where it did hold (walls of eight), the flight's reaction stayed under way for its 60 s, up to
   180 s (11m): no other reaction began meanwhile but the few that save a life (`HOLDS_IN_PLACE` cuts, lava, air), and a
   running flight is spared the cuts a standing reaction gets (magma, a hurting block, lava coming). The heal and the tick's
   meal did not run (the hold ate itself under 14).
3. **The knock's answer `back`** (8v5) walks into its old cell whatever stands there: run 13's skeleton stood in it.

## The change

- **The knock** (`walls.ts` `knockStepOf`, a fourth answer `near`, the default; `WALLS_KNOCK=back` is the line): the cell the
  body is in, else the nearest it can stand in round the body (`nearKnockCell`, `standsIn`: a full floor that is not magma, a
  campfire or lava, the feet and the head free, no hazard), never a cell a mob's box is in. The walls' own cell when it is that
  nearest (the step back to its middle, as before); else the walls are planned anew round the pick (as `anew`); none: no step.
  `bunkerNow`'s `knockedOut` passes the cells' read (its `mobAt`, the world's blocks).
- **A drop side counts** (`wallHold.ts` `wallDropKnobs`, env `WALL3=off` the line): `noWayEnd` registers the sides of its walls
  that the plan read "drop" (`setWallDrops`); such a side counts shut while its feet cell and the two under it are still open
  (`dropSideOpen`, the plan's drop; a block put under it opens it). 11m's guard reads with them (`shutRoundWithDrops`).
- **The hold beside the reflexes** (`wallsBeside.ts`, the same knob): `bunker`'s wait after the build ends once the walls stand
  (`endWhenShut`: no cell left to fill, every side closed or over a drop, no roof wanted); `noWayEnd` then registers the hold
  (`holdWallsBeside`: the cell, 11m's window, the time, its conditions) and the flight's reaction ends with "the hold in them
  goes on beside the reflexes (the next program waits for it)". The hold lasts as the old one did: while the group is within 6
  (or still coming, 10 s), 60 s, up to 180 s while two or more that strike stand at the walls or the window fought lately, and
  only while the bot stands in its cell with the walls shut (a drop side and the window counted).
  - The reflexes' `sealedAround` holds in those walls (`standsInHeldWalls`): no flight out of them, as from walls of eight.
  - The chores and the idle routines wait (`holds.ts` `holdIdle`, "the hold in its walls"); every reaction above them answers
    as with no reaction under way: the defend, the heal, the tick's meal, lava, fire, the shield.
  - The walls count as a roof for the tick (`walledShut`, as 8z's walls of eight under a roof: `sealedForTick`): a mob in the
    sword's reach is answered as ever, one beyond it is not chased. The drill's first try had the defend after a skeleton that
    had fallen into a pit beside the walls: it dug the bot out of them, down four blocks.
  - The hold's own work (`Reflexes.wallsBesideNow`, just above the chores, a reaction `walls_hold` of one piece when due and
    nothing else answers): wall1's fight with one that strikes inside the cell, old3b's roof and stair again, the meal under 14,
    11m's window (`windowDue`: a mob at a side's window, or the open window to shut); at the hold's end the window shut. A
    piece that came to nothing (a window round with no hit: a skeleton two cells beyond the window's corner, "out of reach after
    0 hits", picked again every 3 s in the drill) keeps the hold's work quiet 3 s (`WORK_QUIET_MS`).
  - `Reflexes.holdingWalls` is true while the hold is under way: a reaction in it is not stopped for a program.
  - A program waits for the hold (`body.ts` `heldWallsWait`, 190 s at most, and only while the reflexes run: stopped, nothing
    would end it) until the tick has said its end (5 s at most once its conditions are over: the tick says it when no reflex
    answers anything; in the drill it came 1.7 s late after a window's fight, and a program started 1.5 s after the end was cut
    by the window's shut), then for the reactions it left; what the hold came
    to is an event `walls_hold` among that program's events (it ended while the program waited, before its cursor). The words
    are those the flight's end said before: "N still round the walls (...): the walls stay shut while 2 or more that strike
    stand at them, no walk digs them out; stay in them (mc.wait 30 s) and look again" or "do not dig out while they stand
    there".
  - Not on magma: there the old hold keeps its sneak (`magmaSneak.ts`), and off_magma would take the bot out of its walls.
  - The brute's flight with its walls (old3b), break_off's and heal_up's walls (21b) are as before.

Model-facing text: the flight's end words when the hold goes on beside the reflexes, and the program's `walls_hold` event.

## Tests and measurements

- Unit (`wallsBesideWall3.test.ts`, 6): the knob's default; run 13's knock (`back` into the old cell, `near` into the cell the
  body is in, the walls planned anew round it); `near` back into its own cell when that is nearest, none when every cell is
  held, `back` without the cells' read; `standsIn` (magma, lava at the feet, a slab's floor, the head blocked); a drop side shut
  and opened (a block one or two under it, a dug wall, the gap's side); the hold's record (idle held, active, its conditions
  over, out of the cell, the knob off, its end words taken once). 8v5's test reads the default `near`. With the walls' unit
  tests (22e, 22e2, 22e3, 22e12, 7d, 8v5, 10m4, 11m, 12h, wall1, holds, the brute's walls, sync1): 79 of 79.
- `npm test`: 5530, 5 fail: three of `src/supervisor` (the same on HEAD), `lavaHandover10z.test.ts` (6 of 6 alone: its times
  under load), `packs.test.ts` ("a pack 'riding' that does not exist": the prompt line of another session's open mount1).
- Server (`wallsBesideWall3.itest.ts`, a test server of its own; arms `line` (WALL3 off, knock `back`) and `fix`, 2 reps each,
  60 s a rep): a room of stone in the arena, a pit three deep with lava on its floor west of the bot's cell (the walls' west
  side over a drop, as run 13's), run 13's kit, two wither skeletons held in two corners 4.2 off, `flee_group` as the reaction's
  body; then the reflexes, two wither skeletons with their AI at the east side, and the model's program queued as run 13's
  (`mc.wait(4000)`, a walk east through the walls; again after a cut, then `mc.wait(6000)` a turn).
  - Both arms: "no way out ...: walled in where it stood (7 blocks placed)", 6 of 8 cells standing (the drop's two open).
  - Line, 2 of 2: the flight's end "2 still near (...), no walls round it" (run 13's words); the walk began at 1.5 s and was cut
    by `flee_group` and `defend` again and again; walls opened by a program with a skeleton within 6: 2 and 2. No death in the
    minute (iron armour, easy; run 13's death came with the knocks back into the skeleton's cell).
  - Fix, 2 of 2: "a side over a drop counted shut; ... the hold in them goes on beside the reflexes"; the program waited the
    whole minute ("the program waited 60 s for the hold in its walls; it goes on beside it"), no wall opened by a program, no
    walk begun in the hold; meanwhile `defend` began in the hold once in each rep (a skeleton 3.3 and 2.6 off) and the hold's
    window had 5 rounds in each; alive at 20, no blow.
  - The drill's way there: a bridge with a lava basin under its rim went another way each rep (the flight's legs, fights, a
    fall); in its fix arm a `defend` after a skeleton that had fallen down dug the bot out of its walls (the roof rule since);
    a pit of air was walked into by the flight; a shaft one wide was no drop (the walls closed it); a program waited on past its
    rep with the reflexes stopped (the wait's `running` since); a window round on a skeleton out of reach every 3 s (the quiet
    since); a program started 1.5 s after the hold's end was cut by the window's shut (the wait for the said end since).
- The walls' existing server tests, on a test server of their own (`runs/wall3/regA.out`), 15 of 15:
  - `wallHold11m` (the tree, 2 reps): alive at 20 both, lowest 15.4 and 18.1, three skeletons killed, no walls: the flight
    fights the group before it walls in now, as the tree of 2026-12-04 did (`runs/itest_2026-12-04`: "walls at - s",
    three killed). The case does not reach the hold any more.
  - `wallHoldWall1` (off, on; 2 reps): the hold beside the reflexes in all four ("the hold in them goes on beside the
    reflexes"), the zombie in the cell killed in all four (4.1 to 5.1 s), alive, lowest 17.6 (off) and 20 (on). The line's arm
    (`insidePlain` off) kills it too now: the tick's defend answers a mob in the sword's reach in the walls.
  - `lowWalls8v2` (layout knock, `back` and `near`, 3 reps): alive 6 of 6, shut 6 of 6; `back` stepped into its old cell
    ("feet (7700, 160, 7694)"), `near` walled in again round the cell it was knocked to 3 of 3 ("then (7701, 160, 7694)",
    "(7699, ...)"); lowest `back` 1.3, 5.2, 5.2, `near` 5.2, 3.6, 5.2.
  - `caveShooters20a3` (fix, 3 reps): alive 3 of 3, lowest 13.1, 2.6, 9.9.

## Open points

- No eval run with a model (the words of the flight's end and the `walls_hold` event are new to the model).
- A drop side is open to shots: the hold beside the reflexes lasts as long as a hold in walls of eight did; a shot coming is met
  by the reflexes' `guard` (the shield up toward it) as with no reaction under way, and 11m's window stays shut while a shooter
  is in sight near. Walls of eight did not have the side open; before this round such walls were left at once.
- Events between programs still reach the model only through a program that waited for them (the flight's own end words during
  a program's wait, run 13's "3 still near", stay unread): the hold's words are now carried into the program that waited.
- 11m's window picks a mob up to 3.2 along a side beside the line (two cells beyond the window's corner), out of the sword's
  reach: a round that comes to nothing is quiet 3 s now, but still tried again (11m's rule, not changed here).
- The knock's `near` was measured on 8v2's knock layout only (3 reps); run 13's knock into the skeleton's own cell is a unit
  test, not a server drill.
