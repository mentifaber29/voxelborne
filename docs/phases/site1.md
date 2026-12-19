# Round site1: a building site's rules

The owner's rules for a building site, 2026-12-08, after the beach village (the words are in
[`store1.md`](store1.md)): a building's chests stand on top, nothing is gathered near the building ground, and nothing
in or directly beside water. store1 was the part code alone decides for the build's own supply. This round is the
rest: where the model's programs gather and where they set a chest. The owner on 2026-12-08: "make the building site
rules".

## The case

`runs/2026-12-08_agent_{Dieter,Leo,Sara}.jsonl`, the settlement on "the area from (133, 33), 34 blocks east
and 34 south".

- **Gathering.** Nearly all of it was `mc.collect` from where the agent stood, on the site. Sara's
  `mc.collect('sandstone', 40, { maxDistance: 20 })` ran five times with a reach of 20 to 24 ("mined 41, collected
  sand 71, sandstone 40"), twice with "reflex surface: running out of air": the sandstone lay under the waterline.
  All three took sand with a reach of 24 to 48 (`mc.collect('sand', 120, { maxDistance: 32 })`), Dieter dirt and
  sandstone by 64 and 100. Leo's `mc.digDown(61, { maxSteps: 8 })` began at (134.5, 61, 39.4), on the settlement's
  own ground.
- **Chests.** The world's memory knows five at the site: (132, 64, 27), (138, 64, 27), (140, 64, 32), (132, 63, 34),
  (143, 64, 42), set by `mc.place('chest', ...)` and `mc.placeNearby('chest')`, each by whoever needed one where it
  stood, plus a leaving chest of each sub-agent.

Nothing in the code or in the words said where to gather or where a chest goes. The buildings' own boxes, roads and
walls were closed to programs already (w17, w23, ct19: `src/body/keepClear.ts`); the ground between them was not.

## The change

`src/body/siteRules.ts` holds the decisions, pure; `src/body/api.ts` asks them with the bot. Each rule has a knob
(`siteRulesKnobs`).

- **A site** is what `keepClear.ts` knows: a planner's plots, buildings, roads and walls, and from this round an
  agent's own designs and builds (`BuildTools.keepSite` in `src/build/agentTools.ts`: told at `design_structure` and
  `build_structure`; a build that is complete `stands`: only the gathering keeps away, its ground is free for a
  chest again). `nearSite(x, z, margin)`: the site a column lies on or within the margin of, at any height.
- **gather.** `mc.collect` leaves out every block within 16 columns of a site (`GATHER_MARGIN`), for every agent of
  the process once a site is known, as the buildings' guard holds for every agent. The rule is asked inside the
  block search (`CollectOptions.leaveOut`, mineflayer's `useExtraInfo`), so the 64 nearest are the nearest of what
  is left, and the bot walks off the site by itself when sand lies within its reach beyond the margin. When nothing
  is left the `not_found` says how many were left out, why, and the nearest ground off the site (`offTheSite`).
  `mc.digDown` and `mc.stripMine` do not begin within the margin (`cannot_dig`).
- **water.** In building work (a task that builds or a part of one: `siteTidy` or `isBuildingTask`) `mc.collect`
  leaves out a block water touches on a face, and says so. Building work only: a survival task's clay and the food
  run's stone are taken as before.
- **chests.** In building work a chest, trapped chest or barrel a program sets (`mc.place`, `mc.placeNearby`) is
  refused on ground planned for a building, in or right beside water (against the block it would stand on too), under
  a full block (below ground, under a roof) and in a pit (ground over its level on all four sides within three).
- **oneStore.** And refused when a store stands within 16 blocks (`STORE_REACH`; the supply reads 24) and the new
  chest is not within 2 blocks of it: a site has one store, its chests side by side. A store is a chest or barrel
  that is on top, not a building's own (a guarded box) and not shut (store1).
- The leaving chest of a sub-agent (`src/body/stash.ts`) is the code's own (`codeChests`) and no rule asks: it
  stands beside the bot for it to find again.
- **Said to the model** (`SITE_RULES_SAID`): in `plan_settlement`'s answer, a district's (`plan_district`) and the
  planning step's hint for a settlement, two sentences on where to gather and where the store goes. The refusals say
  the rest.

`mc.mine` at a named position is not held: it takes a block out of a doorway and a chest up again.

## Measured

`src/body/siteRules.itest.ts`, on a test server: a strip of beach in the sky, 61 by 13, sand three deep; a hut's plot
9 by 9 in its middle (told as a planner's plot is), a pool three by five near the west end; the bot with a shovel and
chests, its task building work. Each case with the knobs off (the line) and on.

| Case | Line | Fix |
| --- | --- | --- |
| gather: `mc.collect("sand", 12, { maxDistance: 40 })` from the plot's middle | 12 mined, all 12 of the plot's own ground, 13 s | 12 mined, none within 16 of the plot: all at 21 blocks east of its middle, the bot walked there; 30 s |
| shore: `mc.collect("sand", 30, { maxDistance: 2 })` on the pool's bank | 10 mined, 3 of them the bank's (the pool ran into the holes) | 7 mined, none the water touches; "3 left where they are: in building work nothing is dug in or right beside water" |
| short: `mc.collect("sand", 4, { maxDistance: 12 })` from the plot's middle | 4 mined from the plot | `not_found`: "865 left where they are: nothing is gathered within 16 blocks of a building site (fisher-hut) ... the nearest ground off it is about (8736, 8600)"; nothing dug |
| chests: one beside the bot, one eight blocks on, one on the plot, one on the pool's bank | four chests standing | one: the second "a store stands 7 blocks from ... already", the third "ground planned for fisher-hut", the fourth "in or right beside water" |
| shaft: `mc.digDown` on the plot; a second chest right beside the first | | `cannot_dig`: "no shaft is dug there"; the second chest set |

9 of 9. No model read any of these words yet.

## Tests

- `src/body/siteRules.test.ts` (8): the margin round a site at any height, a building that stands; what `mc.collect`
  leaves out for a task that builds and for one that does not; water against a face; the nearest ground off a site
  and the `not_found`'s words; Leo's shaft; a chest's cover and a pit; a chest's refusals in order with the beach
  village's own chests; the knobs.
- `src/body/siteRules.itest.ts`: above (`npm run test:file -- src/body/siteRules.itest.ts`).
- The unit tests of the touched files (keepClear, stash, agentTools, packageTools, townTools, the request snapshot):
  69 of 69; the snapshot is unchanged (the build tools are not in it).
- `npm test`: 5,088 of 5,097; the five that fail are the ones that failed before the round (three of `src/supervisor`
  that expect Windows paths, `lavaHandover10z`, and `vines19f5` case 126, which passes alone).
- `src/build/shutChest.itest.ts` 2 of 2 and `src/build/agentTools.itest.ts` 3 of 4 beside it. The one that fails there
  fails without this round too, twice the same: "the hut, built in the background" ends "70 placed, still to do: place
  3", each "no oak_planks for oak_planks beyond the wood kept: no crafting table is carried" (`buildHands.ts`, 19g4's
  rule, 38dd6a71): the test gives the hut's planks to the block and no table. Not changed here; whether a build keeps
  the table's wood back is the owner's to say.
- `npm run typecheck` clean.

## Open

- **No run with a model.** The refusals and `SITE_RULES_SAID` are model-facing text. What a builder does with them
  (where it goes to gather, whether it keeps one store or fights the refusal) needs a building task in survival
  with a model, which costs money: after the owner's go, and small.
- `mc.mine` cell by cell near a site is not held (Leo took coal by `findBlocks` and `mc.mine`).
- The margin is a constant (16) at any height: an ore under a site is left too, and a builder in a town walks past
  its wall to gather. The owner named no distance; a model's choice with this default would be the next step.
- A chest inside a building of the agent's own is refused as under a roof in building work (a building's own chest
  is its design's). The leaving chest goes wherever its bot stands.
- A site is the process's memory: a start forgets the agent's own builds; a planner's plots come back with the plan.
- The site's ground is the plots, roads and walls with the margin, not the settlement's whole area as it was asked
  for: in a loose plan a corner of the area can lie beyond every margin.
