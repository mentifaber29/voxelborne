# Round store1: a chest that cannot be opened is no store

The owner's rules for a building site, 2026-12-08, after the beach village:

> for afterwards and in general it should be made sure that he always places chests on top for the buildings and also
> never mines resources near the building area, or rather not in or right next to the water either, as a general rule
> for builds

> currently the plan had disfigured the whole beach for it to get resources and also kept placing lots of scattered
> chests

This round is the part of it that code alone decides. Where the model sets its chests and where it gathers is said to
it in words; that part is open (below).

## The case

`runs/2026-12-08_agent_{Dieter,Leo,Sara}.jsonl`. A buried treasure of the world lay at (153, 59, 41), the middle
of its chunk, under four blocks of the beach's sand and 20 blocks from the building site. The build's supply
(`src/build/supply.ts`) takes every chest, trapped chest and barrel within 24 blocks of the bot, the build and the named
places for a store, nearest first. From 100 s on that chest was on every builder's list: "no progress for 12 s at
(153.6, 62, 41.6)", twenty `supply_unread` lines in Dieter's trace alone. The walks toward it ended in the water hole
beside it; the stair Leo's builder dug out of that hole became the pit he drowned in and Dieter was shut into (shaft1).

A chest with a full block over it does not open, for a player as for the bot (`withChest` says so after an open that
timed out, 8g). Nothing asked before the walk.

## The change

- `src/body/storage.ts`: `chestKeptShut(blockAt, p)`, pure: the block that keeps the chest at `p` shut, or null. A
  chest or trapped chest (never a barrel) under a full cube that is solid to the game, or with one over the other half
  of a double chest (the game's own rule for which side that is). Only what surely shuts it: glass, leaves, ice, a slab,
  a stair, a chest on it, a path, glowstone and the like do not, and a block whose shape is not known is not said to.
- `src/build/supply.ts`: such a chest is left out of the supply's list, a named place's too (no word opens it), and
  said once in the trace (`supply_shut`). `supplyKnobs.shutChests` off: the line before.

## Measured

`src/build/shutChest.itest.ts`: a chest in the floor three blocks from the bot with a block of sand on it, an open chest
seven blocks off, both holding the build's bricks, four bricks to set.

| | Line | Fix |
| --- | --- | --- |
| The buried chest | walked to first: "reach the chest at ...: no path ..." (`supply_unread`) | `supply_shut` once (sand), no walk |
| The build | built from the open chest, 3.1 s | built from the open chest, 1.8 s |

On the flat test ground the walk to the buried chest fails at once; under the beach it went into the hole.

## Tests

- `src/body/chestLid.test.ts`: the beach's chest under sand; what shuts a chest and what does not, from the blocks as
  the bot's library makes them; a barrel, a trapped chest, no chest; a double chest's other half on each side.
- `src/build/supply.test.ts`: the buried chest left out and said once, the open one tried, a named place, the knob off.
- `src/build/shutChest.itest.ts`: above, 2 of 2 (`npm run test:file`).
- `npm run typecheck` clean.

## Open: the owner's rules that are the model's to keep

- **Chests on top.** In survival the model sets a build's chests itself (`mc.placeNearby`) and names them
  (`use_chests_at`); nothing says where. The run set several, spread over the beach. To do: one store a site, on the
  ground at the site's edge, said in the build tools' words and checked in code where a chest is set for a build.
- **No gathering near the site, none in or beside water.** The foundations' bills were sand, and the builders dug it
  from the beach round the site. To do: a guard of the kind the planned buildings have (`keepClear`) round a
  settlement's area for the model's own digging, and words that say where to gather.
- Both change what the model reads and must be measured with a model (a building task in survival), which costs money:
  after the owner's go.
- A natural chest with air over it under a site (a mineshaft's, a dungeon's) is still a chest near. Not seen.
