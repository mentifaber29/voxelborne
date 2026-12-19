# Round dig1b: the dig's look kept until its end is written

On main `70d8dd76` (dig1), in the main checkout, found while measuring wdig1. Test servers made by `npm run test:file` for each run
and removed after. Scratch, not committed: `dig1b-line.log`, `dig1b-fix.log` in the session's scratchpad.

In short:

- **The case**: wdig1's first measurement (`docs/phases/wdig1.md`, its line arm "deepWall": a dig afloat in deep water, the bot
  sinking). In 1 of 6 such digs dig1's end went out with a look off the block (6764 ms, feet −4.47). The server took it; the
  block broke.
- **The cause**: mineflayer's physics runs the ticks it owes back to back when its timer came late (`physics.js doPhysics`: a
  loop over the time gathered). dig1 wrote the end in a microtask after the tick that decided it and stopped keeping the look at
  once. A second tick run in the same go sent its movement packet before the microtask, with a look no longer kept, and the end
  followed it.
- **The change** (`digWatch.ts`): the end decided marks the dig "ending". A tick run before the end is written keeps the look (turned
  back onto a point seen, as during the dig; nothing counted, nothing given up). The microtask writes the end, then stops the watch.
- **The knob**: `digWatchKnobs.endKeep` (`DIG1B=off`: the line `70d8dd76`).
- **Measured**: wdig1's test with the event loop held 110 ms every 250 ms during each dig (`WDIG1_JAM=1`), sinking digs ("deepWall",
  "deep"), wdig1 off, 5 reps each: the line ended off the block 2 of 10 times, the fix 0 of 10.

## 1. Measured

`WDIG1_JAM=1 WDIG1_ARMS=line WDIG1_CASES=deepWall,deep WDIG1_REPS=5 npm run test:file -- src/body/waterDig.itest.ts`, once with
`WDIG1_END=line` (the end as `70d8dd76` wrote it) and once without:

| Case | End | ok | Ends off the block | Ghosts | Dig (ms) |
| --- | --- | --- | --- | --- | --- |
| deepWall (afloat by the wall, sinking 3.3) | line | 5/5 | 2 | 0 | 6586 to 6697 |
| | kept | 5/5 | 0 | 0 | 6586 to 6650 |
| deep (afloat in the middle, sinking 3.3) | line | 5/5 | 0 | 0 | 6645 to 6655 |
| | kept | 5/5 | 0 | 0 | 6593 to 6696 |

The jam makes the late timer common; without it the case came once in six digs. "Off" is the test's judge: the end's packet read
with the look and position last written before it, a ray to the block.

Unit: `src/body/digWatch.test.ts`, "dig1b": the fifth and sixth tick run in one go, the sixth's asked look moved off. With
`endKeep` the sixth tick sets a look before the end; on the line it sets none. One end in both.

## 2. Model-facing text

None.

## 3. Open points

1. The server takes an end whatever its look (its check is the progress), so the line's ends off broke their blocks. What this
   keeps is the rule that the crosshair is on the block at the end, as the client's would be.
2. Measured with a jam made by the test. How often the physics' timer comes late in a real run (a team in one process, the
   `vanilla` profile's sight rays) is not measured.
