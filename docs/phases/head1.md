# Round head1: a dig of the block the eyes are in meets it, as the game's crosshair does

On main at `fb57958a` (keep1b), in the main checkout. The owner asked on 2026-12-13 (translated): "check 1 and 2 again by
reproducing them, and fix them". Item 1 of `runs/cloud/tobycm1.deaths.md` is this round; item 2 is strike1. The test servers were
made by `npm run test:file` for each run and removed afterwards. The logs (`head1-a.log`, `head1-b.log`) stay in the session's
scratchpad and are not committed.

In short:

- **The case**: batch tobycm1 (`z1-complete-minecraft`, code `23a2a30e`) had 26 deaths, and 11 of them were free_head's:
  - runs 12, 18-r2, 20, 35, 36, 39, 44, 46, 49 and 50 suffocated in sand or gravel;
  - run 48 drowned under ice, with the water's frozen top at its eyes.

  Each time the reflex fired every 0.25 s and ended at once with "cannot dig sand at (...): given up 0.0 s into the dig, it left
  the crosshair: the look could not follow it (0 degrees in a tick)". That happened 10 to 70 times, until the death. The usual
  way in was `mc.mine` of a cap under sand (run 46) or `mc.pillar` under gravel (runs 18-r2 and 44). In run 18-r2 the model's
  own `mc.mine` of the gravel at the head failed the same way. In run 48 the turn's words said 124 degrees, for the same cause.
- **The cause**: dig1 (`70d8dd76`, 2026-12-12) is the dig's watch (`digWatch.ts`). Each tick it asks whether the look meets the
  block (`aim.ts lookMeets`, which uses mineflayer's `bot.world.raycast`), and it gives the dig up when the look neither meets the
  block nor can be turned onto it. With the eyes inside the block, `blockSight` gives the eye point itself, so the turn is 0
  degrees. mineflayer's raycast never asks the cell it starts in: prismarine-world's `RaycastIterator.next()` steps before its
  first block. So no look met the block, and the watch gave the dig up on its first tick.

  The game counts that cell, as the 1.21.11 game behaves:
  - its walk of a ray through the blocks takes the cell the ray starts in first (the start nudged by -1e-7);
  - a block's shape gives an "inside" hit when the point a thousandth of the way along the ray lies inside the shape.

  So a player with its head in sand has the sand in the crosshair, whatever it looks at. xh1's record already noted that rule
  for the eye cell.
- **Why it was not caught**: dig1 ran only `digWatch.itest.ts`. `inWall8d.itest.ts` (the eye box across two netherrack cells)
  was not run after dig1. Run on today's main before this round, it failed 3 of 3 with the runs' words (lowest health 3.5 to 4,
  30 or 31 in-wall hurts). `headBlock7i.itest.ts` "ice" passed on main (1 rep): its basin has open water east of the bot, so
  the eyes got out of the ice cell. No test had sand or gravel come down onto the head.
- **The change** (`aim.ts`): in `lookMeets`, a dig's target (a block, not a place) whose cell holds the eyes counts as met when
  the point a thousandth of the block reach along the look lies inside one of its shapes (`insideShapes`, minecraft-data's
  boxes). This is the game's clip. A dig of any other cell, a place, and an attack read the look as before.
- **The knob**: `headDigKnobs.on` (`HEAD1=off`: the line, dig1 as committed).

## The callers checked

Every dig goes through vanilla.ts's `bot.dig` (`raw.dig`), so through `watchDig` with `lookMeets` as its hook:

- free_head's `digAt` (the head's cell, and the feet's after it);
- `digUnseenWall`: the cells round the eyes when the hurts come with the head looking free. Its cells are not the eye point's
  own, so they read as before;
- `mc.mine` at the head (run 18-r2);
- xh1's plant break and every other dig.

`sentLookMeets` (the re-aims before a dig) and the look-first net read the same function. All of them now meet the eye cell's
block as the game does.

## Model-facing text

None changed. free_head's line is the reflex's own as before ("head in sand at (...): dug the sand at the head, ..."). The words
"given up 0.0 s into the dig" no longer come in these cases.

## Tests

- `src/body/suffocation.test.ts` (one test more): with the eyes inside sand, four looks (up, down, level and a bearing) meet the
  sand's dig; a place there does not, the stone beside does not, and the knob off does not. `insideShapes` for slabs: a bottom
  slab with the eyes over it does not hold them, a top slab does.
- `src/body/head1.itest.ts` (new). It uses a stone mass hung in the sky, so there is no room beside the head and no step out, and
  it runs the reflexes against the knob off and on. When a rep's health falls under 8, the cells are cleared and the bot is
  healed by command, so no rep dies. Two runs: in the first, the sand and gravel drills failed in their setup, and only the ice
  drill was measured. The second (`HEAD1_REPS=2`) ran all three:

  | Drill (run) | Knob off (dig1 as committed) | Knob on |
  | --- | --- | --- |
  | sand (46): the sandstone cap mined from under it with `mc.mine`, 3 sand come down | rep 1: rescued at 13.8 s (lowest 7.3), 26 in-wall hurts, 50 digs given up, the run's words; rep 2: the sand missed the eyes (in-wall hurts with the head cell air, 8d's "dug 3 round the eyes"), no rescue | 2 of 2: "dug the sand at the head, then the sand at the feet", lowest 19, 4 and 5 hurts, no dig given up |
  | gravel (18-r2): the stone cap mined, then `mc.pillar(30)`, 3 gravel come down | rep 1: rescued at 14.2 s (lowest 7), 26 hurts, 50 given up; rep 2: as sand's rep 2 | 2 of 2: "dug the gravel at the head, then the gravel at the feet", lowest 19, 3 hurts each |
  | ice (48): on the bottom of water two deep at (.7, .7), its top frozen by command with the eyes in it | 3 of 3 valid reps over both runs: rescued at 27.8, 28.0 and 13.8 s, 110, 111 and 54 digs given up, 13 drowning hurts; a fourth started under 8 (the harness's fault, mended: the rescue's clear dropped the bot from its floor) | 4 of 4: "dug the ice at the head", lowest 18 to 20 (one rep swam up after it, out of air) |

- `src/body/inWall8d.itest.ts` with the fix: 3 of 3 (lowest 19, 2 hurts, "dug 2 blocks (netherrack, netherrack) at the head").
  On main before the round it failed 3 of 3, as above.
- `npm run typecheck`: clean in the shared checkout and on HEAD (aac05937) with head1's and strike1's files. `npm test` on that
  HEAD with the two rounds' files: 5,868 of 5,878 passed, 4 skipped. The 6 that failed fail on HEAD without them too (10z, 28c3
  and 28c4's timing, three of the supervisor's on Windows paths). In the shared checkout, with other sessions' work not
  committed yet, 26 failed: most of them at loading, because a new import of `wallBlocks.ts` in `clutchDrop.ts` closes a cycle
  with `pillar.ts` ("Cannot access 'PILLAR_BLOCKS' before initialization"). That is not this round's work.

## Not tested, open points

- The line's second reps of sand and gravel took another way: the sand did not stay at the eyes, and 8d's branch for the cells
  round them freed the bot. The cause of the difference was not read. Each drill reproduced the runs' words in its first rep, and
  the ice drill in all four.
- With the eyes inside block A, a dig of a block B beside it is still read past A (mineflayer's ray leaves A out), where the
  game's crosshair would meet A first. This round did not change that (`digUnseenWall` digs such cells, and 8d's order digs the
  eye point's cell among them). It is no death, but it is a gap in the rule.
- The fix was not seen in a run with a model. The ice drill sets the ice by command, whereas run 48's water froze by itself.
