# Round wdig1: a dig from the water stands on a placed block, else keeps its level

On main `70d8dd76` (dig1), in the main checkout. One server job at a time: test servers made by `npm run test:file` for each run
and removed after. Scratch, not committed: the server tests' logs `wdig1-smoke.log`, `wdig1-run.log` in the session's scratchpad.

In short:

- **The owner's word** (2026-12-12, translated): at or in water, best a block placed and stood on, its top at the water's surface
  or one block below it; otherwise no jumping while digging: sink with the target in the crosshair, and rise a little now and then.
- **The case**: tobyclara2's run 6-2 (`runs/cloud/tobyclara2/vb-tobyclara2-06-toby-r2/`). A coal ore dug from the sea, afloat: the
  bot sank 3.3 blocks in 7.5 s while the dig went on (dig1 gives such a dig up now; this round keeps it from sinking out).
- **Why**: the game digs five times slower with the eyes in water (no Aqua Affinity) and five times again off the ground. Afloat,
  a stone with an iron pickaxe takes 9.4 s instead of 0.4, and the body sinks meanwhile. Standing on a block whose top is one
  under the water's top cell, the feet are in that cell and the eyes over the surface: the dig is a dry one. 4o's readiness
  (`underwater.ts readyToWorkUnderWater`) swims the bot onto a floor when its eyes are under water: there the eyes stay in the
  water, five times slower.
- **The change** (`waterDig.ts`, in `blocks.ts digOne`: `mc.mine`'s and `mc.collect`'s dig of one block, before 4o's readiness):
  - the stand (`standCell`, `standForDig`): a throwaway block carried placed into the cell under the water's top in the bot's
    column, and the bot stood on it;
  - else the keel (`keelStep`, `withKeel`) while the dig goes on: no jump standing; afloat it sinks, and swims up a little when it
    has sunk 0.8 or the block nears the reach's end.
  - In water the dig's limit is the slowest pace (eyes in, afloat), since dig1 counts each tick's pace.
- **The knobs**: `waterDigKnobs.stand`, `.keel` (`WDIG1=off`: neither, the line `70d8dd76`; `WDIG1=keel`: the keel alone).
- **Measured** (section 3, 3 reps an arm; an iron pickaxe on stone, the bot put afloat at the water's surface):
  - a basin two deep: the line dug from the floor with its eyes in the water, 2.5 s; the fix stood on a placed block, 0.4 s
    (2.1 s with the stand, 2.6 for the line);
  - eight deep beside the wall, the wall's block at the water's top: line 6.6 s, sunk 3.3; fix stood, 0.4 s;
  - eight deep in the middle (no stand): line 6.6 s, sunk 3.3; fix kept its level within 0.8, 2.7 s;
  - dry: no change.

## 1. The rule

`standCell(blockAt, feet, target, standing)` (pure) gives the stand or null:

- the feet in water, and not a bot standing with its eyes out of the water (one-deep water: nothing to do);
- T, the water's top cell in the bot's column, at most two cells over the feet's (`RISE_CELLS`), with nothing solid over it;
- S = (x, T − 1, z), water with no shape, not the block to dig;
- the block within `STAND_REACH` (4.25) of the eyes as they will be on the stand (x + 0.5, T + 1.62, z + 0.5);
- **and seen from there past the stand itself** (`seenFrom`: points of the block's open faces, the line sampled every 0.05). A
  block of a wall under the stand's top beside it is behind the stand; the smoke run's first "deepWall" placed one there and the
  dig was refused "stone ... is in the way";
- a face to click under S or beside it: solid, not water, not a block that opens.

`standForDig(ctx, target, place)` (an action), with knob `stand`:

- needs a throwaway block carried (`STAND_BLOCKS`: cobblestone, cobbled deepslate, dirt, netherrack, stones; the most carried
  first, none that falls);
- holds jump (it swims up) until the body is out of S and the feet at T. Then `place` (blocks.ts's place with `stayPut` and
  `noLean`: vanilla.ts's rules, no walk); three bobs at most;
- lets jump go, waits for the ground and two ticks;
- says "stood on ... placed at (x, y, z) in the water, its top one under the water's top, to dig with the eyes out of the water".

The block stays (the owner's word names no taking back).

`keelStep(state, s)` (pure), applied each physics tick by `withKeel(bot, target, dig)` around the dig while the feet are in water
(knob `keel`):

- standing, or out of the water: no jump;
- afloat: the jump let go. It is held once the eyes are `SINK_BAND` (0.8) under where they were at the dig's start, or the
  block's nearest point is beyond `REACH_KEEP` (4.1), until the eyes are back within `RISE_TO` (0.15) of the start;
- the jump a walk's swim or 6i's treading left on is let go at the start;
- the look on the block is dig1's watch (`digWatch.ts`), each tick.

`blocks.ts digOne`: with the feet in water, the dig's own limit is the block's time with the eyes in water and off the ground
(`Block.digTime`'s slowest), plus 5 s. dig1 counts each tick's pace, so a dig begun standing that slows mid-way is not cut by a
limit reckoned for its start.

## 2. Not changed

- 4o's readiness under water (eyes under, the floor near) runs after the stand as before. With a stand the eyes are out of the
  water and it does nothing.
- Walks' digs, `mc.stripMine`, `mc.digDown` and the skills' own digs do not pass `digOne`: not covered.
- A stand only in the bot's own column: no swim to a better one.

## 3. Measured

`src/body/waterDig.itest.ts`, `WDIG1_REPS=3 npm run test:file -- src/body/waterDig.itest.ts`. The sky arena; an iron pickaxe and
16 cobblestone; `mc.mine` (blocks.ts `mine`, `pickUp: false`) on a stone; the bot put at the water's surface, feet at −1.2,
facing the stone. dig1 on in both arms. Each packet judged as in dig1 (the end's look on the block). The server's block read by
RCON on the run's own test server.

| Case | Arm | ok | mc.mine (ms) | dig, start to end (ms) | stand | jump ticks in the dig | lowest feet |
| --- | --- | --- | --- | --- | --- | --- | --- |
| shallow: water 2 deep, the stone in the wall at its floor's level | line | 3/3 | 2622, 2644, 2599 | 2485, 2518, 2471 | | 0 | −2 (the floor) |
| | fix | 3/3 | 2106, 2062, 2046 | 405, 403, 353 | 3 | 0 | −1 (on the stand) |
| deepWall: 8 deep, beside the wall, the wall's stone at the water's top | line | 3/3 | 6772, 6765, 6761 | 6622, 6619, 6610 | | 0 | −4.45, −4.47, −4.45 |
| | fix | 3/3 | 2092, 2106, 2051 | 401, 404, 400 | 3 | 0 | −1 |
| deep: 8 deep, in the middle, the stone 2.5 off (no face for a stand) | line | 3/3 | 6758, 6734, 6725 | 6620, 6612, 6611 | | 0 | −4.47, −4.47, −4.45 |
| | fix | 3/3 | 2894, 2871, 2862 | 2775, 2721, 2721 | keel | 8, 8, 8 | −2 |
| dry: the stone two ahead | line | 3/3 | 528, 552, 474 | 404, 404, 354 | | 0 | 0 |
| | fix | 3/3 | 524, 526, 551 | 404, 402, 399 | | 0 | 0 |

No ghost in any arm; every block gone on the server. One end off the block in "deepWall"'s line (6764 ms, feet −4.47): dig1's
end went out after a second tick run in the same go. That is round dig1b's.

The stand costs about 1.6 s (the swim up, the place, the landing). The deep keel sinks 0.8, then 8 ticks of jump bring it back;
its dig is afloat with the eyes out (five times the dry time), against the line's eyes in and afloat (25 times).

Unit: `src/body/waterDig.test.ts`:

- the stand two deep, standing on the floor with the eyes in, and none in water one deep;
- none in deep water with no face, nor when the stand would hide the block, nor out of reach;
- none far under the surface, under a ceiling, in the block's own cell, out of the water, or against a chest;
- the keel's band, its rise, its reach and none standing.

## 4. Model-facing text

`mc.mine`'s and `mc.collect`'s result field `underWater` (4o's words before) can now hold, first, "stood on `<block>` placed at (x,
y, z) in the water, its top one under the water's top, to dig with the eyes out of the water" (joined to 4o's by "; ").

## 5. Open points

1. Not seen in a game. 6-2's own place (the sea's depth there) was not read: with the floor more than two under the water's top
   in the bot's column it gets the keel, not the stand.
2. The stand's block stays in the water.
3. One cell only, the bot's column: a stand one column over that would see the block is not looked for.
4. The keel sinks and rises in place; a current that carries the body is not worked against.
5. The walks' digs, `mc.stripMine`, `mc.digDown` and the skills' own digs are as before.
