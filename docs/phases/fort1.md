# Round fort1: the fortress search in tobycm1 and tobycm2, run by run (analysis; no code changed)

On `main`, in the shared checkout. One test server (slot 1, made and removed by this round) for the ground truth: no eval
run, no model call, no change to the agent. Files: `tools/fort1/` (new: the tools of section 1; not in the published repository), this record, the roadmap's
entry. Scratch, not committed: the session's scratchpad (the per-run outputs of the tools, the line-of-sight queries).

**The owner's word (2026-12-13, after tobycm1 and tobycm2):** look in each run whether the fortress search is somehow
broken: whether he sees it and does not get there, or is even there and does not get in, or something else. But perhaps
there simply are no fortresses where he walks and he has bad luck, so do not assume that something is wrong.

**In short.** 48 stays in the Nether (33 of tobycm1, 15 of tobycm2), 2,726 minutes. 25 saw a fortress, 14 of them got 7
rods. No fortress was missed by the eyes: in every moment a fortress's brick was within 80 blocks and not seen, the
recording shows no open line to it (10 fortresses of 9 runs checked, 0 open lines), and the first open line in 09-r3
came at the minute the trace's watcher saw it. The 23 stays that saw none: in 12 the run ended within 35 minutes (death 8,
VM taken away 2, the model's spend limit 2); of the 11 longer ones, 7 had no fortress within 250 blocks of their arrival,
and in the other 4 the nearest lay 92 to 211 blocks off: the other way (09, tobycm2-25-r2), behind rock (tobycm2-08) or
passed at 101 (tobycm2-17). The largest cost in time is the owner's rule "what is
found first comes first": 20 of the 48 stays stopped the fortress search for a warped forest, 10 of them never searched
again before the run ended, and the other 10 searched again 27 to 83 minutes later (median 38); 7 runs ended at the time
limit with 12 to 16 pearls and no rod. One case where the search's answer led the bot astray: tobycm1-10-r2's fortress was
reported at the first brick seen, a pillar's foot on the lava sea (y 32), while the bot stood at the walkways' height
(y 48) and saw no brick at that height; the pack's "go up to it with `mc.goTo(at)`" took it down there, onto a gravel
block by a lava lake with no way on, and the model gave the run up 4 minutes later with 50 minutes left.

## 1. What was looked at, and how

Every run of the two batches whose bot stood in the Nether (33 of tobycm1, 15 of tobycm2; the data fetched under
`runs/cloud/<batch>/<vm>/`): its trace, its ServerReplay recording (the bot's own view, pieces of 30 minutes), its
`status.json` and its world's seed (`run-01.world.json`). The tools are in `tools/fort1/`; each file's header says how
to call it. In order:

1. **The trace** (`scan.py`): the Nether's spans from the `state` records (one every ~5 s), the route, the minutes by
   what ran, every `fortress_seen` with the program and reactions running then, the results of `findFortress` and of the
   spawner skills, the server's death line, how the run ended.
2. **The ground truth** (`regions.py`, `groundTruth.ts`): for each of the 44 seeds, a test server made from that seed (one
   slot, `claimTestServer`, peaceful, nobody joined), and `locate structure minecraft:fortress` from the middle of every
   placement region of the Nether's complexes within 432 blocks of the seed's routes (the structure set's spacing is 27
   chunks, 432 blocks, with one fortress or bastion in each region). From inside a region, locate's first ring is that
   region alone, so every fortress of the area is found. The fortress's bounding box is then read from the start chunk's
   NBT in the region files (`Children[].BB`). A first try that ran locate from points of the route missed fortresses
   (locate answers with the first ring that has any): tobycm1-10-r2's recording holds 742 bricks at x 367 to 399 that
   no box of that try owned. With the regions every recorded brick of all 48 runs lies in a box of the truth (0 left
   over), and 09-r3's box (x 415 to 633, z -743 to -510) is the area of its recorded fortress chunks.
3. **What the client had** (`recordedChunks.cjs`): every Nether chunk sent to the bot and when, and in the chunks that
   held fortress blocks the blocks with air or a fence beside them ("exposed": what eyes can see at all).
4. **What lay in sight** (`analyze.py`): for each fortress of the seed, the route's nearest approach to its box, when its
   first chunk came, and the nearest exposed brick to the eyes at a route sample after its chunk came. The Nether's fog
   ends sight at 80 blocks with the server's view distance of 10 (`sight.ts`: `min(render, 192) * 0.5`), and the
   watcher (`fortressSight.ts`, 10a) counts nothing farther.
5. **Whether a line of sight was open** (`losq.py`, `lineOfSight.cjs`): the Nether as the client had it at a moment (the
   chunks and the block changes after them), and a line from the eyes to each exposed brick, cell by cell (a cell with a
   collision box or lava hides), aimed at the brick's middle and at 8 points by its corners (`FORT1_AIM=corners`: the
   body's rays see a block by any part of it). Checked against the trace on 09-r3: the first open line to its fortress
   at 130.98 min, (473, 60, -643) from 83 blocks; the trace's `fortress_seen` at 131.0, (473, 60, -644) from 80.
6. **The class** (`classify.py`): the first that holds of: a fortress seen and 7 rods (ok); seen and rods taken, fewer
   than 7 (5); seen, never within 12 of it (3); reached, no spawner (4); a spawner, no rod (5); a stay under 10 minutes
   (6); bricks sent and within 80 of the eyes, not seen (2b); a fortress's chunks sent, none of its bricks within 80 (2a);
   no chunk of a fortress sent (1).

The minutes "by what ran" count each second of the stay once: a reaction of the body first (fights, the gold watch, the
room and gear chores), else the running program by its calls (`findFortress`; `findSpawner`, `blazeCage`,
`keepSpawner`; `pearlHunt`; walks: `goTo`, `bridge`, `pillar`), else the model's own time between programs.

## 2. Where the Nether's time went

All 48 stays, 2,726 minutes between their first and last `state` sample in the Nether (section 1's counting):

| What ran | Minutes | Share |
|---|---|---|
| `mc.pearlHunt` (and the endermen reaction) | 1,032 | 38 % |
| `mc.findFortress` | 673 | 25 % |
| walks of the model's own (`goTo`, `bridge`, `pillar`) | 247 | 9 % |
| other programs of the model | 233 | 9 % |
| the blaze skills (`findSpawner`, `blazeCage`, `keepSpawner`) | 149 | 5 % |
| the gold watch (`nether_gold`) | 106 | 4 % |
| the model between programs | 97 | 4 % |
| fights (defend, cubes, shooters, flights, cover) | 86 | 3 % |
| other reactions (room, gear, meals, portal, ...) | 103 | 4 % |

No run went back to the overworld for food or anything else: every stay is one span from the arrival to the run's end.
The runs had 180 minutes (`maxSeconds` 10,800); 25 of the 48 stays ended at that limit, 19 by a death, 2 when Google took
the VM away (no `run_end`, `status.json` "preempted") and 3 when the model's key reached its spend limit (`agent_error`,
429); 10-r2 was given up by the model.

`findFortress` was called 417 times: 271 were cut (240 by a reflex: defend 41, off_magma 33, fight_shooters 29,
endermen 25, fight_cubes 24, off_the_rim 15, the rest under 13 each; 28 by the standstill watch; 3 by the run's end), 59
stopped for time, 31 found, 27 stopped for a warped forest, and in 29 the reason is cut off in the result the trace keeps.
9a's memory carries the search over each cut, so a cut costs the reaction's time and a model turn, not the search's
ground.

## 3. The runs

Minutes by what ran (section 2's groups: Pearls with the endermen reaction; Other: the model, other programs, the other
reactions). Way: the route's length in the Nether from the `state` samples. Rods and pearls: the most carried.

| Run | Nether from (min) | Stay (min) | End | Fortress search | Pearls | Blazes | Fights | Walks | Other | Way (blocks) | Farthest from arrival | Rods / pearls | Class |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| tobycm1-01 | 139 | 41 | time limit | 16 | 5 | 11 | 1 | 5 | 3 | 1627 | 659 | 7 / 0 | ok |
| tobycm1-03 | 116 | 59 | died: burned to death | 0 | 53 | 0 | 1 | 3 | 2 | 2419 | 80 | 0 / 8 | 1 |
| tobycm1-04 | 65 | 115 | time limit | 46 | 35 | 0 | 13 | 10 | 11 | 4109 | 717 | 0 / 14 | 2a |
| tobycm1-05 | 75 | 21 | VM taken away | 0 | 2 | 0 | 0 | 7 | 12 | 329 | 132 | 0 / 1 | 2a |
| tobycm1-05-r2 | 68 | 112 | time limit | 24 | 47 | 6 | 5 | 7 | 23 | 5084 | 917 | 0 / 16 | 4 |
| tobycm1-07-r5 | 124 | 7 | died: tried to swim in lava to escape Piglin | 0 | 0 | 0 | 0 | 2 | 5 | 203 | 41 | 0 / 0 | 3 |
| tobycm1-09 | 62 | 56 | VM taken away | 5 | 27 | 0 | 1 | 3 | 20 | 2065 | 250 | 0 / 10 | 1 |
| tobycm1-09-r3 | 64 | 100 | spend limit | 35 | 24 | 5 | 2 | 18 | 16 | 5019 | 775 | 8 / 14 | ok |
| tobycm1-10 | 70 | 24 | VM taken away | 4 | 5 | 7 | 1 | 1 | 6 | 540 | 199 | 8 / 1 | ok |
| tobycm1-10-r2 | 72 | 58 | gave up | 11 | 34 | 0 | 1 | 3 | 9 | 2506 | 271 | 0 / 14 | 4 |
| tobycm1-11-r3 | 69 | 6 | died: withered away | 2 | 0 | 1 | 0 | 1 | 2 | 363 | 94 | 0 / 0 | 4 |
| tobycm1-13-r2 | 69 | 111 | time limit | 7 | 57 | 4 | 1 | 12 | 30 | 5315 | 1287 | 7 / 1 | ok |
| tobycm1-15 | 91 | 34 | VM taken away | 0 | 24 | 0 | 1 | 0 | 9 | 1292 | 231 | 0 / 9 | 2a |
| tobycm1-15-r2 | 98 | 9 | died: tried to swim in lava to escape Hoglin | 0 | 0 | 0 | 0 | 1 | 8 | 275 | 39 | 0 / 0 | 6 |
| tobycm1-16 | 100 | 80 | time limit | 53 | 2 | 8 | 3 | 7 | 7 | 3353 | 1124 | 7 / 0 | ok |
| tobycm1-19 | 65 | 13 | died: tried to swim in lava to escape Hoglin | 6 | 0 | 0 | 1 | 0 | 6 | 610 | 355 | 0 / 1 | 2a |
| tobycm1-21-r3 | 78 | 102 | time limit | 2 | 48 | 4 | 2 | 29 | 17 | 3797 | 809 | 7 / 14 | ok |
| tobycm1-22-r3 | 84 | 96 | time limit | 1 | 31 | 16 | 2 | 11 | 35 | 3665 | 725 | 10 / 0 | ok |
| tobycm1-23 | 65 | 115 | time limit | 10 | 77 | 9 | 1 | 6 | 12 | 5709 | 1295 | 7 / 9 | ok |
| tobycm1-24 | 75 | 22 | died: was doomed to fall by Enderman | 0 | 10 | 0 | 0 | 6 | 6 | 593 | 116 | 0 / 0 | 2a |
| tobycm1-26 | 89 | 17 | died: was slain by Blaze | 0 | 0 | 10 | 0 | 0 | 7 | 429 | 132 | 3 / 0 | 5 |
| tobycm1-27 | 68 | 112 | time limit | 0 | 65 | 8 | 4 | 14 | 21 | 5411 | 897 | 7 / 10 | ok |
| tobycm1-28 | 89 | 91 | time limit | 19 | 63 | 0 | 2 | 0 | 7 | 4605 | 427 | 0 / 12 | 2a |
| tobycm1-29-r2 | 158 | 22 | time limit | 0 | 20 | 0 | 0 | 0 | 2 | 1062 | 135 | 0 / 3 | 3 |
| tobycm1-30-r3 | 89 | 91 | time limit | 61 | 0 | 0 | 3 | 4 | 23 | 2734 | 1407 | 0 / 0 | 2a |
| tobycm1-32 | 46 | 134 | time limit | 72 | 27 | 0 | 5 | 4 | 26 | 4497 | 1046 | 0 / 15 | 2a |
| tobycm1-34 | 65 | 26 | died: tried to swim in lava | 17 | 0 | 0 | 0 | 2 | 7 | 564 | 262 | 0 / 0 | 2a |
| tobycm1-38 | 125 | 56 | time limit | 17 | 28 | 0 | 0 | 3 | 8 | 2233 | 306 | 0 / 9 | 1 |
| tobycm1-40 | 106 | 24 | died: burned to death | 0 | 15 | 0 | 1 | 2 | 6 | 1240 | 99 | 0 / 8 | 2a |
| tobycm1-41 | 163 | 6 | died: tried to swim in lava | 4 | 0 | 0 | 0 | 0 | 2 | 184 | 107 | 0 / 0 | 6 |
| tobycm1-42 | 78 | 2 | died: was slain by Piglin | 0 | 0 | 0 | 0 | 0 | 2 | 93 | 30 | 0 / 0 | 6 |
| tobycm1-45 | 117 | 17 | spend limit | 2 | 0 | 0 | 0 | 5 | 10 | 454 | 172 | 0 / 0 | 2b |
| tobycm1-47 | 107 | 28 | spend limit | 0 | 10 | 0 | 1 | 3 | 14 | 618 | 86 | 0 / 1 | 1 |
| tobycm2-01 | 127 | 53 | time limit | 6 | 25 | 6 | 2 | 6 | 8 | 1747 | 369 | 7 / 0 | ok |
| tobycm2-02 | 123 | 19 | died: was fireballed by Blaze | 14 | 0 | 1 | 0 | 1 | 3 | 878 | 397 | 0 / 0 | 4 |
| tobycm2-03 | 76 | 104 | time limit | 27 | 34 | 6 | 6 | 6 | 25 | 4202 | 1154 | 12 / 1 | ok |
| tobycm2-05 | 117 | 16 | died: tried to swim in lava | 0 | 2 | 4 | 2 | 3 | 5 | 485 | 49 | 7 / 0 | ok |
| tobycm2-06 | 169 | 11 | time limit | 3 | 0 | 3 | 1 | 2 | 2 | 793 | 194 | 2 / 1 | 5 |
| tobycm2-08 | 100 | 80 | time limit | 34 | 35 | 0 | 1 | 3 | 7 | 3310 | 1081 | 0 / 15 | 2b |
| tobycm2-10 | 70 | 53 | died: withered away while fighting Wither Skeleton | 21 | 0 | 6 | 2 | 3 | 21 | 2676 | 521 | 1 / 0 | 5 |
| tobycm2-17 | 76 | 105 | time limit | 40 | 44 | 0 | 4 | 8 | 9 | 4407 | 1246 | 0 / 16 | 2a |
| tobycm2-18 | 85 | 20 | died: tried to swim in lava | 17 | 0 | 0 | 0 | 1 | 2 | 541 | 318 | 0 / 0 | 2a |
| tobycm2-20 | 81 | 99 | time limit | 38 | 37 | 6 | 1 | 3 | 14 | 4671 | 1165 | 7 / 15 | ok |
| tobycm2-21 | 55 | 70 | time limit | 5 | 26 | 10 | 3 | 8 | 18 | 3099 | 432 | 7 / 14 | ok |
| tobycm2-23 | 59 | 23 | died: was slain by Blaze | 1 | 0 | 12 | 0 | 1 | 9 | 828 | 160 | 5 / 0 | 5 |
| tobycm2-24 | 59 | 65 | died: withered away while fighting Wither Skeleton | 2 | 0 | 6 | 5 | 17 | 35 | 2661 | 129 | 1 / 0 | 5 |
| tobycm2-25-r2 | 66 | 114 | time limit | 43 | 47 | 0 | 4 | 7 | 13 | 4992 | 1028 | 0 / 12 | 2a |
| tobycm2-26 | 66 | 110 | died: was doomed to fall by Hoglin | 8 | 73 | 0 | 3 | 9 | 17 | 7120 | 291 | 0 / 13 | 1 |

The classes: 14 ok, 5 class 5, 4 class 4, 2 class 3, 13 class 2a, 2 class 2b, 5 class 1, 3 class 6 (section 1, item 6).

## 4. The stays that saw a fortress (25)

| Run | Seen at (min) | After arrival (min) | Seen from (blocks) | Fortress from arrival (blocks) | What ran | Class | End |
|---|---|---|---|---|---|---|---|
| tobycm1-01 | 155.3 | 16.4 | 71 | 349 | mc.findFortress | ok | time limit |
| tobycm1-05-r2 | 163.6 | 95.1 | 33 | 784 | mc.findFortress | 4 | time limit |
| tobycm1-07-r5 | 124.2 | 0.5 | 63 | 0 | mc.goTo | 3 | died: tried to swim in lava to escape Piglin |
| tobycm1-09-r3 | 131.0 | 67.3 | 80 | 626 | mc.findFortress | ok | spend limit |
| tobycm1-10 | 75.2 | 5.7 | 30 | 124 | mc.findFortress | ok | VM taken away |
| tobycm1-10-r2 | 125.7 | 54.1 | 53 | 124 | mc.findFortress | 4 | gave up |
| tobycm1-11-r3 | 73.4 | 4.6 | 36 | 48 | mc.findFortress | 4 | died: withered away |
| tobycm1-13-r2 | 91.7 | 22.6 | 80 | 239 | mc.findFortress | ok | time limit |
| tobycm1-16 | 167.7 | 67.7 | 26 | 971 | reaction fight_cubes | ok | time limit |
| tobycm1-21-r3 | 81.7 | 3.7 | 29 | 0 | mc.findFortress | ok | time limit |
| tobycm1-22-r3 | 83.8 | 0 | 46 | 0 | mc.enterPortal (arrival) | ok | time limit |
| tobycm1-23 | 77.5 | 12.4 | 61 | 222 | mc.findFortress | ok | time limit |
| tobycm1-26 | 88.6 | 0 | 2 | 0 | mc.enterPortal (arrival) | 5 | died: was slain by Blaze |
| tobycm1-27 | 67.7 | 0 | 63 | 64 | between programs (arrival) | ok | time limit |
| tobycm1-29-r2 | 166.2 | 8.1 | 75 | 110 | mc.pearlHunt | 3 | time limit |
| tobycm2-01 | 136.7 | 9.3 | 76 | 180 | mc.findFortress | ok | time limit |
| tobycm2-02 | 139.3 | 16.0 | 76 | 243 | mc.findFortress | 4 | died: was fireballed by Blaze |
| tobycm2-03 | 114.8 | 38.3 | 38 | 872 | mc.findFortress | ok | time limit |
| tobycm2-05 | 117.3 | 0 | 2 | 0 | mc.enterPortal (arrival) | ok | died: tried to swim in lava |
| tobycm2-06 | 172.8 | 3.8 | 3 | 34 | mc.findFortress | 5 | time limit |
| tobycm2-10 | 98.2 | 27.9 | 55 | 76 | mc.findFortress | 5 | died: withered away while fighting Wither Skeleton |
| tobycm2-20 | 170.2 | 89.0 | 45 | 997 | mc.findFortress | ok | time limit |
| tobycm2-21 | 97.2 | 42.6 | 76 | 292 | mc.findFortress | ok | time limit |
| tobycm2-23 | 62.3 | 3.3 | 78 | 36 | mc.findFortress | 5 | died: was slain by Blaze |
| tobycm2-24 | 59.1 | 0.0 | 17 | 0 | mc.enterPortal (arrival) | 5 | died: withered away while fighting Wither Skeleton |

- **How far, how long, by which way.** Seen 0 to 95 minutes after the arrival (median 9), from 2 to 80 blocks; the
  fortress's box 0 to 997 blocks from the arrival (median 124). 5 were in sight at the arrival (the portal stood by or
  in a fortress), 17 were seen in `mc.findFortress`, one in the pearl hunt (29-r2), one in a fight with magma cubes
  (16), one in a walk of the model's (07-r5, half a minute after the arrival).
- **tobycm1-09-r3**, the comparison asked for: arrival at 63.7 min; the first call stopped for a warped forest at 66.2
  (walked 0), pearls until the search came back at 93.9 (14 pearls); 21 calls of `findFortress` from then on, 20 of them cut
  (17 by reflexes, mostly hoglins, endermen and a ghast; 3 by the standstill watch), the route north-east; seen in the
  21st at 131.0 from 80 blocks, (473, 60, -644), the fortress's box 626 blocks from the arrival, about 2,500 blocks
  walked in the Nether by then. The first open line in the recording is at 130.98, from 83 blocks.
  First rod at 136.0, 7 at 139.4. The fortress nearest its arrival, (-144, 160), 185 blocks south-west, was never
  approached: the route went north-east. The run ended at 163.8 at the model's spend limit, 8 rods and 14 pearls carried.
- **Seen, not reached (3).** tobycm1-07-r5: seen half a minute after the arrival, 63 off; died 6 minutes later in lava
  fleeing a piglin (pig1's case). tobycm1-29-r2: arrived at 158.1; the first thing was a warped forest; the fortress was
  seen in the pearl hunt at 166.2 from 75 (foundFirst true), and every observation after named it ("FORTRESS seen 3 min
  ago ... mc.findFortress() walks back there first"); the model stayed on the pearls ("I'm staying on the pearl hunt
  until the count is safe") until the time limit at 180.
- **Reached, no rod (4).** tobycm1-10-r2 (section 5). tobycm1-05-r2: seen at 163.6 after 95 minutes; from 167.3 13 minutes
  of `findSpawner` (11 calls, 10 cut by blazes, a skeleton and wither skeletons, the last by the run's end).
  tobycm1-11-r3: seen 4.6 minutes after the arrival; `findSpawner` from 73.7; at 74.6 a skeleton, a wither skeleton
  killed, then two skeletons and a wither skeleton beside it: `flee_group` found "no way away from them" and walled the
  bot in where it stood; "withered away" at 75.0. tobycm2-02: seen at 139.3 from 76, "fireballed by Blaze" at 142.5.
- **At the spawner, fewer than 7 rods (5).** 26 (3 rods, slain by a blaze), tobycm2-06 (2, arrived at 169, time limit),
  tobycm2-10 (1, withered by a wither skeleton), tobycm2-23 (5, slain by a blaze), tobycm2-24 (1, withered; seen at the
  arrival, `blazeCage` cut by fights from 75 to 108 minutes).

None of these is the search's: the search brought the bot to the fortress (or the arrival did), and what followed was
the fortress's fights, the time limit, or the pearls first. 10-r2 is the exception (section 5).

## 5. Where the search's answer led astray: tobycm1-10-r2's way onto the fortress

Same seed as tobycm1-10, whose search saw this fortress 5.7 minutes after the arrival and had 7 rods at 81.5.

- 80.4: the first call stopped for a warped forest after 158 blocks; pearl hunt; the search again from 117.6.
- 125.7: found. `findFortress` returned `{"found": true, "at": {"x": -87, "y": 32, "z": -179}, "distance": 53,
  "seenFrom": {"x": -104.1, "y": 48.5, "z": -131.6}}`: `at` is the first brick seen (`found` in `fortressSearch.ts`,
  `f.at`), here the foot of a pillar on the lava sea, while the bot stood at the walkways' height.
- 126.46: the model did what the pack "nether" says ("Found: save_place the fortress (at), then go up to it with
  mc.goTo(at, { range: 12 })"): `mc.goTo({x:-87,y:32,z:-179}, {range:12})`, "walking in by its own bridges and
  stairs". The walk took it down 16 blocks to the lava sea's shore and ended "no path from (-81.5, 32.9, -158.4) ... a
  lava bridge of 4 north ... the lava goes on past it".
- 126.77 and 126.80: `mc.findSpawner` from there, twice `stoppedBecause` "no way on": "onto the fortress by
  -86,-156: unreachable: onto the fortress's walkways by (-86, -156) at y 49 or higher: no path from (-81.5, 32, -158.4)
  (the pathfinder found no move from here)". The bot stood on a gravel block at (-82, 31, -159) by a lava lake, bricks
  2 blocks off at its own height; `off_floating_floor` began 11 times ("still on the floating floor: no floor that holds
  within 6 on foot"), two lava bridges and `mc.pillar` failed on the same click ("no block placed while standing on
  gravel at (-82, 31, -159) with nothing under it to hold it"), a ladder and a crafting table were tried.
- 130.04: `finish` with success false: "I could not get onto the fortress: the only foothold was unsupported gravel over
  a lava lake ...". The run ended `gave_up` at 130.1 with 50 minutes left, 14 pearls and no rod.

The cause: the found fortress is reported at the brick first seen, whatever its height, and the found result says
nothing of where to go on (it has no `next`, as the other results have); the pack sends the model to `at`. A fortress
seen from its walkways' height can be seen first at a pillar's foot by the lava sea. At 10-r2 nothing else was in sight:
lines from the bot's eyes between 125.3 and 126.2 reach bricks only at y 33 to 37 (2 and 8 of about 1,400 exposed within
80, at 125.7 and 125.8), none of the about 1,000 at y 48 or higher; so a pick of "the brick at the walkways" had nothing
to pick there. In the 25 stays with a sighting the first brick lay at y 32 to 76; under y 45 in three: 10-r2 at 32; 29-r2 at 36 (not
walked to, the pearls first); tobycm2-23 at 40, walked to with `mc.goTo(at, { range: 12 })` at 62.8, ending at
(33.5, 35.9, -107.5) on ground that led on: its spawner was found and 5 rods taken. So a low `at` is not always a dead
end; at 10-r2 it was.

What followed on the gravel (no way off a floating floor over lava, the pillar refused there, the task given up with
time left) is the body's and the loop's, not the search's: noted in section 7.

## 6. The stays that saw none (23)

- **No fortress within the server's view of the route (class 1, 5 stays).** 03 (59 minutes, the nearest fortress 502
  from the arrival, the route never more than 80 from the arrival: the warped forest at the arrival, 53 minutes of pearls, burned
  to death), 09 (56 minutes, the nearest 187 south-west, the route north-east: the first call stopped for a warped forest
  after 164 blocks, VM taken away at 118.6), 38 (56 minutes, the nearest 449), 47 (28 minutes, the nearest 344, spend
  limit), tobycm2-26 (110 minutes, the nearest 387, 73 minutes of pearls, fell by a hoglin).
- **Chunks of a fortress sent, none of its bricks within 80 (class 2a, 13 stays).** The near passes, nearest brick to the
  eyes: tobycm1-32 101 (in `findFortress`'s second leg, north at x 15 to 46, the fortress west of it), tobycm2-17 101
  (in its first leg, 4 minutes into the search) and 87 at 178.2, tobycm2-18 101 (in `findFortress`), 04 106 (in the pearl
  hunt), 24 115 (pearl hunt). In the rest no exposed brick came within 96. Of these 13, a fortress lay within 150 of
  the arrival in 4: 05 (132 north-west, the route north-east, pearls first, the VM taken away after 21 minutes), 19 (147
  south-west, the route north, died after 13 minutes), 24 (101 north-west, the route south, pearls first, died after 22
  minutes), tobycm2-17 (144 north-east, passed at 101 in the first leg, then 46 minutes of pearls). The other long stays
  had none within 250 but one: 04 (115 minutes, nearest 527), 28 (91, 426), 30-r3 (91, 253, in a basalt delta: 15
  `off_magma`, 13 `fight_cubes`), 32 (134, 281), tobycm2-25-r2 (114, 211 south, the route north-east, pearls first).
- **Bricks within 80 and not seen (class 2b, 2 stays), and the like in other classes.** The line of sight
  (`lineOfSight.cjs`) at every route sample with an exposed brick of a not-seen fortress within 96: tobycm1-45 (89
  samples, nearest brick 71, 0 open lines), tobycm2-08 (two fortresses 92 and 101 west of the arrival, passed at 66 in the
  pearl hunt at 129.8; 64 and 65 samples, 0 open), tobycm1-13-r2 (216 samples, nearest 30, 0 open), tobycm1-41 (37 samples, nearest
  49, 0 open; it died 6 minutes after its arrival), tobycm2-06 (98, nearest 29, 0 open; it had found the other fortress),
  tobycm1-05-r2, tobycm2-03, tobycm2-17, tobycm2-20 (2 to 25 samples at 84 to 93, 0 open). The fortresses were in the rock
  or behind it: 10 fortresses of 9 runs, no open line.
- **Short stays (class 6, 3).** 15-r2 (9 minutes, lava fleeing a hoglin), 41 (6 minutes, lava; the fortress 36 off,
  hidden), 42 (2 minutes, slain by a piglin).

Of the 48 arrivals 25 had a fortress within 150 blocks and 36 within 250. The search's first leg goes "the least searched
of the open ways in sight" and cannot know where a fortress is: in 41, 45, 19 and 24 it went the other way from one 36 to
147 off, as luck had it, and the runs ended soon after by death or the spend limit.

## 7. What could change (nothing was changed; the owner decides)

1. **Where to go on from a found fortress (one run, 10-r2).** The found result could carry a `next` as the other
   results do: when `at` lies well below the feet it was seen from (8 or more, as at 10-r2's 16), "call mc.findSpawner()
   from here: it gets onto the walkways itself; the brick seen lies N below, by the lava"; and the pack's line "go up to it
   with mc.goTo(at, { range: 12 })" could say the same for that case. Both are model-facing text. (A code pick of a
   walkway brick instead of the first seen would not have helped 10-r2: none was in sight, section 5.) Measured in two
   parts: on 10-r2's place laid from its recording (`replaySite.ts` at 125.7 minutes, the bot at `seenFrom`), reps of
   the line (`goTo(at)`, then `findSpawner`) against `findSpawner` from `seenFrom` on a test server, counted as on the
   walkways or not and minutes to the spawner in sight; and the model's next call after that found result, old words
   against new, in a series at that place (and at tobycm2-23's, where `goTo(at)` worked and must still).
2. **Pearls first (the owner's rule, not a defect).** "What is found first comes first" stopped the search in 20 of 48
   stays; in 10 it never came back, in the other 10 after 27 to 83 minutes. Same seeds: tobycm1-10 searched first and
   saw its fortress after 5.7 minutes; 10-r2, pearls first, after 54.1. 7 runs ended at the time limit with 12 to 16
   pearls and no rod, 6 others with 7 to 12 rods and 0 or 1 pearl. Of the 20, 3 got 7 rods (09-r3, tobycm2-20,
   tobycm2-21, each with 14 or 15 pearls too); of the other 28 stays, 11. A warped forest is met where it is met, so the
   two groups are not the same worlds and the counts do not compare one order with the other; the same seed (10 and
   10-r2) is the one pair. Whether to change the order, or to put the forest off only while the fortress search has had
   less than some minutes, is the owner's to say.
3. **Not changed, no evidence for it:** the eyes (no open line missed), the legs' 320 between passes (three near passes at
   101 in `findFortress` itself, 32, tobycm2-17 and tobycm2-18, all further than the fog's 80 from any brick), the cuts by
   reflexes (the memory carries the search over them).

Seen on the way, other rounds' if wanted: the standstill watch cut `findFortress` 28 times in 14 runs, each after 30 s
or more of the search standing (in the one looked at, 28 at 104.5, after two walks to its picks had failed); 10-r2's gravel block over lava with no way off (`off_floating_floor` 11 times,
`mc.pillar` refused standing on gravel with nothing under it); a give-up with 50 minutes left and no death went through (the loop holds a whole run's
give-up only while 60 minutes or more are left, `WHOLE_RUN_HOLD_LEFT_MS`); the fights at the fortress (section 4: 11-r3, 05-r2, tobycm2-02, -10, -23, -24).

## 8. Open points

- The exposed bricks are those with air or a fence beside them in the same chunk: a brick exposed only across a chunk's
  border is not counted, so a near pass may be a few blocks nearer than said.
- The line of sight is lines to each brick's middle and 8 corner points, not the body's 6,000 rays. Lines to the
  middle only found nothing at 10-r2's find (the watcher saw a brick at y 32); with the corners they found the low bricks
  it saw, and every check of section 6 was run again with the corners: still no open line. It found what the watcher
  found on 09-r3 and on tobycm2-10 (open lines at 87 to 94 at 79.0, beyond the fog; the first within 80 at 98.2, the
  watcher's `fortress_seen` at 98.2).
- `findFortress`'s `stoppedBecause` is cut off in some results the trace holds (the observation's 203 more characters),
  so 29 of 417 calls have no reason read; the trace's `fortress_search` lines have it.
- The class of tobycm1-05-r2 is 4 (on the fortress, no spawner found before the time limit), but 95 of its 112 minutes
  went to the search and the pearls before the sighting.
