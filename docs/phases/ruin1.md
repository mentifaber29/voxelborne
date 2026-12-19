# ruin1: an ocean ruin is neither a stronghold nor a monument

2026-12-15. The owner's words (translated): "A ruin must not count as a monument, because that would wrongly set up a
no-go zone. It must not be taken for a stronghold either."

## 1. The case

`vb-tobycm7-18-toby` (batch tobycm7, code `a90867c5`, `z1-complete-minecraft`, Toby, gpt-6-luna; world seed
-4335884263419397911), read from its trace and its ServerReplay recording (`runs/cloud/tobycm7/vb-tobycm7-18-toby/`,
the findings in `analysis/befund.md` there). The triangulation was right: the start's column (1316, -140), the
stronghold's bricks there from y -11 to 13 under the sea bed at y 47, its portal room at (1352..1356, 2, -102..-98).

1. 159.0 min: `mc.findStronghold` stood on the sea over the column; its staircase stopped at every spot ("every direction
   is blocked here: water"). No way down from open sea (not this round's).
2. 161.57 min: fleeing drowned, the watcher (`strongholdSight.ts`) noted `stronghold_seen` chiseled_stone_bricks at
   (1381, 34, -202), 58 off, from (1340, 61, -171): an ocean ruin, 90 blocks from the column (the game's
   `underwater_ruin/big_brick_2`, its chest and suspicious gravel beside it). In the recording the brick has kelp_plant
   on three sides and no block named `water` beside it, so `wetAt` read it dry, and a dry stone brick at y 40 or lower is
   a stronghold's. Every later `findStronghold` went "to the stronghold seen" (57 to 128 off it), never to the column.
3. The same ruin holds 6 prismarine and 2 sea lanterns. `monumentNear` read every chunk section whose palette holds one of
   those as an ocean monument; its zone was the chunk's box widened by the elders' 50: x 1326..1442, z -258..-142. Every
   goTo toward the ruin ended 55 to 64 short at that edge ("the end (1381, -202) lies in an ocean monument's reach"), the
   dive at 177.91 min was moved to (1326.5, 36, -201.5). No guardian was ever seen; no prismarine bricks or dark prismarine
   are in the recording's 270 by 270 blocks round it.
4. The run ended at its 3 hours (180 min) with 10 eyes and 12 empty frames: the End was out of reach anyway (two eyes
   lost to throws below ground, the pearl hunt stopped at 12; pearl1).

## 2. The facts the rules rest on

- **The ruin's bricks** (the recording at 1700 s into one of its pieces; `wet.cjs`, `scanall.cjs` in the run's `analysis/`):
  319 stone bricks in the ruin's cluster (y 26 to 41). 142 have a block named water beside them, 150 water as the game
  counts it (`holdsWater`: kelp, seagrass, a bubble column, anything waterlogged). The other 169 lie in stone, gravel and
  the ruin's own bricks: no water beside them, and no open face either (none can be seen; through walls they can, in
  the open profile). Water straight above them: with 8 blocks 11 stay dry, with 9 none. Every ruin brick with an open
  face is wet by its sides.
- **The stronghold's bricks** (the same piece, chunks 78..84 by -13..-6, y up to 40): 17,476, of them 517 wet by their
  sides (a flooded cave cuts it). Dry with water straight above within 12: 14,469 (with 16: 13,556); of the 2,137 within
  16 across of the column, 1,163. The top right under the column, (1316, 13, -141), has the flooded cave's water 14 above
  it: dry up to 13. So the reach above is 12.
- **Ocean ruins' monument blocks** (the game's 48 `underwater_ruin` templates of 1.21.11, counted by a scratch script,
  `ruins.cjs`; nothing of them in the repository): at most 9 (`big_mossy_2`: 7 prismarine, 2 sea lanterns; `big_brick_2`, the run's,
  8); the small ones 0 or 1 sea lantern; the warm ones up to 4 sea lanterns. A cold ruin is big with 0.3, then a cluster
  with 0.9 (`worldgen/structure/ocean_ruin_cold.json`) of up to eight small ones: 17 at most. Ocean ruins of two
  structure starts lie chunks apart. Run 18's own recording has a second ruin with 6 of them (chunk (3, -15), y 48 to 55).
- **A monument** (the tests' world's, mon1's, at (3936, 11456), read on a test server, `monumentRuin1.itest.ts`): 13,569
  of these blocks in 16 chunks, 372 the fewest in one chunk, 1,867 the most.

## 3. The change

- **Stronghold** (`src/body/strongholdSight.ts`): `wetAt` takes water as the game counts it (`holdsWater` of
  `breathing.ts`) in the brick itself and on its six sides, and water within `WET_ABOVE` (12) straight above it. Only
  the nearer candidates are asked (the look into the column costs blocks). Knob `strongholdSightKnobs.wet`
  (`RUIN1_WET=off`: the line).
- **Monument** (`src/body/monument.ts`): a section whose palette holds a monument's block has those blocks counted cell
  by cell (up to `MONUMENT_LEAST`, 64, a section); the chunks holding them that touch, at a side or a corner, are one
  find; a find of fewer than 64 is no monument. Its guardians count as before. A palette that keeps a block no cell holds
  any more (dug, washed away) is no find. A real monument's box is the same as before (its chunks all touch, a thin one at
  its edge with them). Knob `monumentKnobs.count` (`RUIN1_COUNT=off`: the line).

No model-facing text changed.

## 4. Tests

- `src/body/strongholdSightRuin1.test.ts`: the run's blocks as the recording has them. The brick taken for the
  stronghold, the one `findStronghold` looked at again at 169.96 min (mossy, in gravel, kelp on its top) and one sunk into
  the sea bed (kelp 9 above): a stronghold's by the line, wet now. The stronghold's corridor wall and its top under the
  column stay dry. Seagrass, a bubble column, kelp, a waterlogged stair beside or the stair itself waterlogged: wet.
- `src/body/monumentRuin1.test.ts`, on prismarine-chunk columns: the run's ruin's eight blocks give the line's box and
  the zone the run's boats stopped at (x 1326 to 1442, z -258 to -142), and nothing now; a cluster's 17 over three chunks
  nothing; a monument's box as before with a thin corner chunk in it, and a ruin four chunks off it left out; a guardian
  seen as before; a palette with no cell left nothing.
- `src/body/monumentRuin1.itest.ts` (a test server, the tests' seed): the monument's box with the count the same as
  without; the seed's stronghold under the sea, seen from z11f-s5r2's place inside it in both profiles by the line and
  the fix; five ocean ruins made by the game's `place structure minecraft:ocean_ruin_cold` in the sea south of e3's
  stronghold (three with monument blocks: at most 16 within any five chunks round one). The line read a monument's zone
  at every one of them and a stronghold from over three of them (vanilla 3, open 1, all on bricks at y 36 to 39); now no
  monument, no zone, no stronghold, in both profiles.
- The server tests of the topic, the fix's arm: `stronghold12e.itest.ts` (`rule`, `sight`: the seed's stronghold under
  the sea still seen and kept, the STRONGHOLD line, the portal room from the sighting) and `monumentMon1.itest.ts`
  (`site`, part 1 `end` by boat and swimming: the goTo to the monument's middle ends out of the elders' 50). Results in
  section 5.

## 5. Results of the server tests

All on test servers of the tests' seed on 2026-12-15, the fix's arm unless named:

- `monumentRuin1.itest.ts`, 3 of 3 (twice; the stronghold part in the second run only):
  - the monument (3936, 11456): 13,569 blocks in 16 chunks (372 to 1,867 a chunk); its box x 3904..3968, z
    11424..11488, y 32..64, the line's and the fix's the same;
  - the stronghold from (3679.5, -14, 11376.4): of its 4,273 bricks within 24, 4,187 dry by the fix's rule and 86 wet;
    the look's find the same in both arms and profiles (cracked_stone_bricks at (3679, -15, 11376));
  - five cold ocean ruins (41 to 911 bricks, 0 to 16 monument blocks): the line read a monument (box and zone, 132 to
    148 wide) at every one, also at the two with no monument block (the zone of a neighbour's chunks), and a stronghold
    over three (vanilla 3, open 1); the fix none of either.
- `stronghold12e.itest.ts` `rule` and `sight`, 2 of 2: the goTo from y -31 up through the stronghold kept it and said
  the STRONGHOLD line (by Eye Spy, inside it), and `mc.findStronghold()` reached the portal room in 466 s with no eye
  thrown and no death.
- `monumentMon1.itest.ts` `site` and part 1 (`end`, boat and swimming, one rep each), 2 of 2: the monument known as
  before (its box, 12 guardians, 2 elders), the goTo to its middle ended 82 and 84 off it, out of the elders' 50, no
  guardian hit.
- Unit tests: `npm test` 6,075 of 6,085; the six failing are the five known on this Mac (28c3, 28c4, boxControl,
  programs, supervisor.test) and `lavaHandover10z`, which passed three times alone (the server tests ran beside it).
  `npm run typecheck` clean.

## 6. Open

- No way down for a start's column under open sea (pondStart needs dry ground within 16; mon1's dive and tunnel only in a
  monument's zone): the run stood over its column at 159 min and found none. Not this round's.
- A ruin's brick that lies deeper than 12 under water straight above it and touches none is still a stronghold's in the
  open profile (seen through walls); none in the run's ruin.
- A ruin whose chunk touches a monument's is part of that monument's find, as before.
