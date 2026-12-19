# Round lavaedge1b: a step aside before the pearl

The owner's word of 2026-12-13, on lavaedge1's open point "a pearl for a corner touch": "yes, he should just take a step
aside and not throw a pearl at once".

## 1. The case

tobycm1 run 40 (the Nether, 130.3 min) burned to death standing still on its dry floor of nether wart blocks, its box 0.0004
inside a lavafall's cell by a corner (lavaedge1, `docs/phases/lavaedge1.md`). Since lavaedge1 the body's reading of "in lava"
is the server's, so escape_lava begins there. Its first way with a pearl carried is the pearl (10x, the owner's word of
2026-11-26: "just always throw a pearl at once, that is the safest"). On run 40's place lavaedge1's fix threw a pearl in every
rep, where a step of a hundredth of a block takes the box off the lava's cell.

## 2. The change

`src/body/lavaEscape.ts`:

- `asideCell(lookup, pos, onGround, dimension)` (pure) names the body's own cell (lavaFeet's) when a step to its middle gets the
  body off the lava. All of these must hold:
  - the body is on the ground;
  - the cell's middle is clear of lava by the server's rule (`lavaTouchCell` with the rule on: the box at the middle is 0.2 off
    every cell beside);
  - a block that is no lava is under that middle;
  - no lava runs into the cell (`lavaRunsIn`).
- `lavaRunsIn` is lava over the head's cell, or lava with a run left on a floor beside the feet's or the head's cell. In a world
  at rest such lava has already run, so this is lava let in a moment ago. It is not `lavaWillReach`'s estimate, which counts all
  lava within its run, run 40's lavafall too (it falls on down its hole and runs sideways nowhere).
- `planWays` puts the way `aside` first, before the pearl, when `aside` is given. escapeLava gives it from `asideCell`.
- The way's walk (`stepAside`) presses forward toward the middle, with no jump and no sprint, up to 1 s, and lets go within 0.25
  of the middle (goToCell jumps while in lava, an edge's lift, and is not used here). Then the body must be out and standing
  (`outAndStill`).
- A step that does not get the body out is a failed way at that place, as every way is, so the next round of the same escape
  throws the pearl.
- Every other case is as 10x has it, with the pearl first:
  - feet in a lava cell;
  - in the air;
  - a floor of lava under the middle;
  - lava running in.
- The knob is `lavaAsideKnobs.step` (`LAVA_ASIDE=off`: no step aside, the pearl first as in lavaedge1).

Burning outside lava is untouched. The owner's limit for lavaedge1 (no new flight in the blaze cage or in walls) holds: the step
aside is a way of escape_lava, which only a body in lava by the server's rule, or an unanswered lava hurt at lava, begins.

## 3. Tests and measurements

Unit tests:

- `src/body/lavaEdge1b.test.ts`, 4 tests:
  - run 40's stand: the touch by the rule, the middle clear, the own cell named;
  - no step aside in the air, with the knob off, in a lava cell, over a floor of lava, with lava let in beside or over the head;
  - a pool's edge whose run is spent and run 40's lavafall: nothing runs in;
  - the ways: `aside` then `pearl`, and without it the pearl first.
- The 15 unit files that call `planWays` (10x, 10o2, 14v, 6z, 17g, 11e, 12s, 12u, 9o, 10o, 24b3, lavaEdge1, portalPocket,
  lavaEscape, this round's): 111 of 111.
- `npx tsc --noEmit` clean.

Server drill: `src/body/lavaEdge1.itest.ts`, run 40's place laid in the Nether, run 40's kit with 8 ender pearls and Resistance
III. The drill now counts the pearls thrown and asserts, with the knob on, a step aside and no pearl in the fix's stand. The
two arms ran one after the other on test server 1, 3 reps each:

| stand, the fix of lavaedge1 | in lava | lava hurts | fire hurts | lost | pearls | how out |
| --- | --- | --- | --- | --- | --- | --- |
| `LAVA_ASIDE=off` (10x's pearl) | 0.51, 0.49, 0.42 s | 1, 1, 1 | 10, 10, 10 | 6.8, 6.8, 4.8 | 1, 1, 1 | a pearl |
| the step aside | 0.31, 0.30, 0.30 s | 1, 1, 1 | 10, 10, 10 | 4.8, 4.8, 4.8 | 0, 0, 0 | "stepped aside to the middle of (1600, 70, 1600)" |

- With the step aside, the body is in the cell's middle 0.3 s after the stand began. escape_lava then walks on "clear of the
  lava's run" to (1603, 70, 1603), as it does after the pearl's landing.
- The one lava hurt (the stand's first tick) sets the body alight for the game's 15 s in both arms. The fire's hurts are the
  same, and so is "still burning (no water bucket, no water to step into, no meal to eat)".
- lavaedge1's line (both knobs of lavaedge1 off) is the same as before: 9.03 to 9.06 s in the lava standing, 6.46 to 6.5 s
  walking, no reaction.
- The walk's fix rests 0.215 off the column's row, never in the lava, with no escape.
- The walled drills (fire set, fire after lava, fire beside the lavafall) are alike in both of lavaedge1's arms with the step
  aside on: no escape_lava, no flight, no pearl, the same hurts as in lavaedge1.

## 3b. The other escape drills

With the step aside on, on test server 1 (lavaEscape and lavaDrill11j in the A/B's second run, the rest after it): 12 files,
73 tests, none failed.

- lavaEscape.itest 8 of 8, lavaDrill11j 6 of 6.
- deltaLava11e 14 of 14: walk-b and walk-c never in the lava, the escape out in under 2 s.
- forestLava10x 1, lavaExit17g 4 (20 skipped by its arms), lavaFall10w 6, lavaFall12s 3, lavaLoop6z 4, lavaPearl10o2 1.
- lavaPearl14v 16 (the seas, out by a pearl as before), lavaShore9v 5, ledgeFall10o 5.

None of them is a corner touch on a dry floor, so none took the step aside; their ways are as before.

## 4. Open

- **Magma.** A body at a magma block's rim in the deltas (11e's place) steps aside onto its magma. There `off_magma` takes over,
  as it does for any body that stands on magma. The pearl went to a landing away from it. Whether the step and off_magma cost
  less than the pearl's 5 hurt at that place is not measured.
- **No run with a model** and no whole run. Run 40's place was laid by command; no other corner touch was drilled.
- **The fire after.** The step aside takes the body out of the lava within a few ticks, but the one hurt of the first tick has
  already set it alight for 15 s. That is the game's rule and the same with the pearl. Putting the fire out stays
  put_out_fire's work (water, a meal), unchanged.
