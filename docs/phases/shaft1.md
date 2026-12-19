# Round shaft1: out of a flooded pit

The owner, 2026-12-08, watching the beach village being built (three agents, survival):

> besides, he's stuck in a flooded niche right now and apparently can't get out of there [...] I
> thought he can basically swim against water

> he drowned, dieter is stuck there too and sara has already died as well. can't the bot handle such
> cases in its normal building behaviour? so should I rather fix the behaviour centrally?

> yes, start with point 1.

Point 1 of the answer: the way out of the water (`outOfWater` in `src/body/swim.ts`) learns the pit, and the build
hands use it as `mc.goTo` does. Points 2 and 3 (the hole is not made; `wait_build` tells a death) and the owner's rules
for a building site (chests on top, no mining near the site or by the water) are not this round's.

## The case

The run: `runs/2026-12-08_agent_{Dieter,Leo,Sara}.jsonl`. Times are Dieter's trace's seconds (Leo's own are
283 s less). The place: a beach, sand from y 59 to 63, sandstone under it, stone from 56.

| When | What |
| --- | --- |
| 1216 to 1222 | Dieter's foundation sets dirt at (151, 61, 41) and (151, 62, 41) and sand at (151, 63, 41), over a water hole at (151, 59 to 60, 41). |
| 1294 | Leo's supply walk to the chest at (153, 59, 41), under the beach by that water: "no progress for 12 s at (151.5, 59, 42.5)". He stands in the hole, the sand banks three and more over him. |
| 1303 to 1320 | His builder's walk to a spot of its build digs a stair down and west out of the hole, seven blocks to (150, 56, 41). The hole's water runs in after him. |
| 1320 to 1713 | 85 spots asked for, all on the land. For each the hands swim to the spot: "cannot swim there: no way through the water to there", 4.5 s a time, from (150, 56, 41). His model waits in `wait_build`. He drowns at 1713, at the pit's floor. |
| 1676 | Dieter falls into the same pit on his own chest walk. Seven doors carried: the air reflex gives him air from them. |
| 1785 to 1925 | Six `mc.goTo` to the land: "no path from (150.3, 57.2, 41.5); and swimming: cannot swim there: no way through the water to there". `mc.pillar(7)`: "the feet are in water". |
| 1899 | His model mines the two dirt over (151, 60, 41) by hand, 14.5 s. Then `goTo` to (151, 61, 41), to (151, 62, 41), to the cell beside, to the nearest land, and `mc.pillar(3)` from a dry ledge: out at 2007. |

## The cause

Neither the walk nor the swim leads out of such a pit: the pathfinder plans no move up through water ("found no move
from here"), the swim's plan goes through water and along level ground only. For that `mc.goTo` has the way out of the
water (6m, `walkOutOfWater` in `src/body/nav.ts`: `outOfWater`, then the walk again from the land). Three holes in it,
and one beside it:

1. **It looked round the bot's own cell.** A step to dig is looked for no more than two cells over the bot's feet
   (`stepToDig`), a step to set in the bot's own column (`setStep`). At a pit's floor, three and more under the water's
   top, both find nothing, and nothing brought the bot up first.
2. **No step under sand.** `stepToDig` refused a bank with sand or gravel over the step's two cells, and where the
   step's own cells were sand it dug the lower one, let the upper one fall into it and took the upper one's empty cell
   for done. A beach's pit has no other bank.
3. **Water with no air over it.** Under Dieter's own foundation the pit's water had no top: nothing to swim up to and
   no bank at all. Nothing dug the lid (the air reflex opens a roof one block thick over the bot's own column, 10s; this
   one was two).
4. **The build hands never asked for it.** With the eyes in water, or with no walk from water, they swim to their spot
   and give it up when the swim has no way; a spot on the land was given up 85 times from the same cell.

## The change

`src/body/swim.ts`, `outOfWater`, each part with a knob (`pitKnobs`), in this order when the swim's plan finds no dry
stand from where the bot is:

- **The lid** (`pitKnobs.lid`, `lidToOpen` pure, `openLid`). The water the bot is in has no air over any of its cells
  (all of it looked at, 600 cells at most: more is a flooded cave and the air reflex's) and over one of its top cells
  stand one to three blocks with air over them: full blocks that can be dug, none that falls (sand over a lid would
  come down the water onto the bot), none with water or lava beside it. The thinnest such lid, the nearest of those.
  It is dug from below as a player would: from the floor under it while its block is in reach from there (standing,
  the dig under water takes five times the dry time; afloat 25 times), else pressed up under it. Not begun when the air
  is short for the swim there and the first dig (then the air reflex's ways come first, and the next call finds the
  air). After the first block the head has that block's cell of air; a later block the air is short for from the floor
  is dug from there.
- **Up to the water's top** (`pitKnobs.top`, `waterTop`, `upToTheTop`): the nearest cell of water with air over it that
  the swim reaches, afloat there with the eyes out. The looks for a step are then made from the water's top, where
  they were written for.
- **A step under sand** (`pitKnobs.falling`, `stepToDig`'s `falls`, `digStepOpen`): a bank with up to six blocks of sand
  or gravel over the step's cells is a bank to dig into, where nothing that falls and no water or lava is over or
  beside them. The step's two cells are dug afloat, the lower one first and again each time something has come down
  into it, until both are open. A bank where nothing comes down is taken before one where something does.

The step itself is as before (6m): the wall's two cells over the water's top level dug, the block under them a stand one
over the water, which the swim climbs out onto. From there the walk goes on, on dry ground, with its own digs and its
tower.

`src/body/buildHands.ts` (`buildHandsKnobs.outOfWater`, `outOntoLand`): with the bot's box in water and the block's
cell not, `outOfWater` toward it, asked in the two places where the hands gave up before: a spot that neither the walk
nor the swim reached (`arrive`: Leo's pit, spots found and none reached), and no spot found at all (`place`: from a
shaft one across the hands' own reckoning of where a walk leads finds none; the server test's case). Then:

- **On to the land.** Out of the water is a dry step in the pit's wall. From there the walk toward the block's cell,
  with its own digs and its tower, as goTo's walk goes on; the spots are planned again from where it ends.
- **The way out stays dug.** The hands put back what a walk dug on the way. The step and the lid would be put back
  from in the pit (the first run of the test: out on the step, no spot, the two blocks of the step put back at the
  build's end, the bot in the water again; and Leo's builder went down into the pit after his respawn to put back the
  stair). What is dug while getting out is logged as `dug_way_out` and left.
- Where no way out was found it is not asked again from that cell for half a minute (a pass asks for a hundred spots).
  The hands' trace has `out_of_water` with what was done.

Not changed: the air reflex (see Measured), `mc.pillar`'s refusal in water (its message already names the way: a dry
cell first), the walk's and the swim's own plans, and what `mc.goTo` says when there is no way out either.

## Measured

`src/body/floodedPit.itest.ts`, a test server, survival, the reflexes on. Each pit laid in the sky by command, the bot
at its floor with a builder's kit (a stone pickaxe, 16 dirt; no door, no shovel), one `mc.goTo` to the land six beside
the pit, the knobs off and on.

| Pit | Before (knobs off) | shaft1 |
| --- | --- | --- |
| stone: a shaft one across, water 5 deep, the rim three over it | "no path ... (the pathfinder found no move from here); and swimming: cannot swim there: no way through the water to there", at once | on the land in 11.6 s: up to the water's top, a step dug into the wall, out; lowest air 18/20 |
| sand: the same in a beach's sand | the same error | on the land in 32.5 s: the step dug, one sand over it dug as it came down; air 18/20 |
| lid: water 4 deep with an arm, two dirt over its top cell, air over them (Dieter's) | "no path ...; and swimming: cannot swim there: no way through the water to there" (the run's words) | on the land in 21.6 s: the two dirt dug from the floor, up to the water's top, a step dug, out; lowest air 7/20, no hurt |

The pits' second run (after the lid's later blocks were given the air of its first): 11.6 s, 17.3 s, 21.5 s.

**The build hands** (`src/build/floodedPitHands.itest.ts`, by look and click alone): a block of stone on the site, a
shaft one across in it with water 4 deep and three of air over it, the bot at its floor, three stone bricks to set on
the land beside.

| Hands | What |
| --- | --- |
| Before (the knob off) | "no spot to stand on" for the three, nothing placed, the build over in under a second, the bot in the pit's water |
| shaft1 | up to the water's top, a step dug into the wall, out, walked on to the land; the three placed, built in 9 s |

**The air reflex alone** (the lid pit, no program, no door, 75 s; the drill `idle` of the body's test, by
`FLOODEDPIT=idle`): at 14/20 the reflex dug a nook into the wall at the floor and closed it behind the bot with dirt,
"the water in it ran off, the air 6 to 19/20"; alive, no hurt. So under a lid the reflex has its air without this
round's way, and it was left as it is: the way out is the walk's and the hands'.

## Tests

- `src/body/floodedPit.test.ts`, four tests on worlds built in memory: from a shaft's floor no step is in sight and
  from the water's top there is, and the swim reaches that top; a step under sand (counted; not with water on or beside
  the sand, not under a dune; the knob off: none; a side where nothing comes down before one where something does);
  the lid of Dieter's pit from the trace's cells (the two dirt, the floor under them in reach); no lid that is too
  thick, falls, has water beside it, is obsidian or lies over a flooded cave, and a deep column's lid afloat.
- `src/body/water6m.test.ts`: its gravel case says both lines now (none with the knob off, a step with one to come
  down).
- `src/body/floodedPit.itest.ts`: above, 3 of 3 (`npm run test:file`, a test server made for it).
  `src/build/floodedPitHands.itest.ts`: 2 of 2.
- The water's server tests that were there, as a cross-check on a test server: `drownStuck8f`, `swimRiver13f`,
  `floodShaft11q`, `floodClimb21e` and `src/build/water.itest.ts`: 23 of 23.
- `npm run typecheck` clean. `npm test`: 5066 of 5074 pass; four fail, none of this round's and all known: three of
  `src/supervisor` (Windows paths, on macOS) and `lavaHandover10z`.

## Open

- Not seen in a game: the owner's agents run the code of before until they are started again.
- Out of the water is not out of the pit. The bot ends on a dry step in the pit's wall, and the walk goes on from
  there with its own means. In the drills (stone, sand with dirt carried; the hands in stone) it got to the land every
  time. In the run Dieter's `goTo` from a dry ledge in the sand pit still had "no path" (the walk digs no block under
  sand, and no tunnel beside water), and `mc.pillar(3)` got him out. A dry pit of sand with no helper block carried is
  not covered, for `mc.goTo` or for the hands.
- The hands leave the step and the lid dug, and what the walk on from the step digs too: a hole in the ground beside a
  build stays where a pit was.
- A shaft whose walls cannot be dug on any side (water or lava behind all four, obsidian) has no step; nor is one
  filled up from below. Neither was in the run.
- A lid is dug only over water of a pit's size with air over the lid within three blocks. Under more rock the door's
  air and the air reflex's pockets are what there is, as before.
- The first block of a lid is dug with the eyes under water. By hand, afloat (the water under the lid deeper than the
  reach from its floor), a block of dirt takes 19 s: more than a breath, so that lid is not begun without a shovel
  or a door's air first.
- The hole is still made (the owner's rules for a building site come next): the supply walk to a chest under the
  beach, the builder's walk that digs down from a water hole, a foundation set over water a bot may be in.
- `wait_build` still says "running" while its builder drowns.
