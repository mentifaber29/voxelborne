# Round frame1: a Nether portal's frame is not dug

The owner, 2026-12-08, to benny1's run 18 that gave up in the Nether for a frame block that was missing:

> can you check why an obsidian block was missing at benny 18? he can really only have dug it out,
> why?

and, to the fix that was put to them (mc.pillar and mc.mine never dig the obsidian of a portal's frame):

> yes, fix that, but explicitly only for the obsidian portal frame

## The case

`vb-benny1-18-benny-r2` (the cloud's batch benny1, the commit `36263b50`, the world of clara1's run 18),
a whole run that ended `gave_up` after 275 minutes with no death.

| Minute | What happened |
| --- | --- |
| 65 | Into the Nether; the game set the portal at (4, 98, -70) on a ledge, the plane x = 4, the inside z -71 and -70, y 98 to 100. |
| 170 to 193 | With six blaze rods and 14 pearls back for food. `mc.goTo({x: 4, z: -70})`, no height, ended at (4, 41, -70) and then (4, 76, -70): the portal's column, 22 below it. `mc.enterPortal` found no way up ("no path from (4.4, 76, -69.5)", 420 s). |
| 193.7 | The model: "portal's up in the sky here, building a little rock elevator", `mc.pillar(22)`, in the column straight under the bottom row's block (4, 97, -70). |
| 193.9 to 196.0 | Feet at 95, the obsidian over the head. The pillar's cap (12p: a block over the head is dug as mc.mine digs it) dug it with a wooden pickaxe: 125 s, no drop. The portal went out with it. The pillar went on and set netherrack at (4, 97, -70) and (4, 98, -70). The program ran into its 180 s. |
| 197 | The model took the opening for built shut, mined the netherrack at (4, 98, -70) and used flint and steel: fire, no portal. |
| 198 to 275 | Two casts at lava lakes (`mc.castPortal`: water does not stay in the Nether), walks back, no other portal in sight, the food gone. Minute 271: "The frame is missing obsidian at (4,97,-70), where netherrack is." `finish` with success false at 275. |

The model set the pillar where it did without knowing what was over it; nothing in the body kept the
frame. `capRefusal` (pillar.ts) refuses a block that cannot be dug and one with sand or gravel on it,
and the cap's dig allows a block that drops nothing unless it is an ore.

## The change

`src/body/portalFrame.ts`: an obsidian block of a Nether portal's frame is never dug.

**What a frame is** is the game's own rule for a portal that lights. In an upright plane along x or
along z: an inside 2 to 21 wide and 3 to 21 high of cells that hold nothing (air, fire, the portal's
blocks), with obsidian under it, over it and at both its sides. `portalFrameOf(lookup, cell)` is pure:
for the obsidian at `cell` it takes each empty cell the block would border (over it, under it, beside
it along the axis), goes down to the inside's bottom row and along it to its low end, measures width
and height as the game does, and answers the frame when it is whole and the block is one of its
blocks.

- The four corners are no part of a frame (the game lights one without them): dug as any obsidian.
- A frame that is out but whole is kept as a lit one: a ghast's fireball puts a portal out and
  leaves the frame, flint and steel light it again. The refusal says which it is.
- A ring with a gap is no frame: a ruined portal, a cast not finished, a frame with a block in its
  inside. Its obsidian is dug as before. So is every other obsidian (the owner's word: the frame only).

**Where it holds**, as the spawn point's floor is kept (6e):

- `vanilla.ts`, the hook under every dig (`raw.dig`): refused with `cannot_dig`, whoever digs (a
  program, a reflex, the pathfinder's step). The event `portal_frame_kept` goes into a run's trace.
- `blocks.ts` `digOne`: the same refusal before any walk and before a pickaxe is made for the block.
  mc.mine, mc.collect and mc.pillar's cap come through here; the pillar's error is then "a block above
  the head stops the pillar after N: obsidian at (...): not dug (obsidian at (...) is a block of the
  Nether portal whose inside begins at (...): a frame is never dug ...)".
- `nav.ts`: `portalFrameBreakCost` among the pathfinder's dig rules, so that no walk plans a dig of it.

`portalFrameKnobs.keep` off is the line before.

The refusal's words are new text for the model; no line of the system prompt or of the API
reference changed.

## Tests

- `src/body/portalFrame.test.ts` (5): a lit portal along x and along z (the ten frame blocks kept,
  the four corners not); the run's portal and block, and the run's state after it (netherrack in the
  row: nothing kept); out but whole, fire in the inside, a gap in the top row, a block in the inside,
  crying obsidian at a side, the sizes (1 wide, 2 high, 21 by 21, 22 wide, 22 high); a portal 3 by 4;
  a floor and a wall of obsidian; the refusal, the pathfinder's rule and the knob.
- `src/body/portalFrame.itest.ts` (3, a test server made for it, 2026-12-08), a frame as the game
  builds one in the sky arena, its bottom row 3 over the floor:

  | Case | The rule on | The rule off (the line before) |
  | --- | --- | --- |
  | The run's: the bot under the bottom row of a lit portal, `mc.pillar(5)`, a diamond pickaxe | error after 1 block, the reason said; the frame whole, the portal lit | the block dug, the portal out |

  and on a frame that is out but whole: `mine` of a side block refused, `bot.dig` of the bottom row
  refused by the hook, the pathfinder's rule 100 for both and 0 for a corner; the corner dug with the
  frame still kept; with a block of the top row taken away the side block dug.
- `npm run typecheck` clean. `npm test`: 5058 of 5070 pass, 8 fail, none in what this round touches:
  four that fail on this machine as before (`lavaHandover10z`, `boxControl` "the state", `programs`
  "the guard and taskkill", `supervisor` "stop and remake") and four path plans that ran into their
  time under load (the owner's game and another session's test server ran beside it); the three files
  of those four alone: 46 of 46.
- The server tests of what the rule lies under, on a test server: `castPortal.itest.ts` (5 of 5:
  the frame cast and lit three ways, and the same lake by mc.obsidian with a frame built of the ten
  mined), `climb12p.itest.ts`'s pillar (a cap of stone every fourth block dug, 20 of 20 up) and
  `spawnCell.itest.ts` (4 of 4, the hook's other rule).

## Open

- Why the bot stood under its portal is not touched: `mc.goTo` to a column with no height ends on
  the ground under a portal on a ledge, and `mc.enterPortal` then finds no way up 22 blocks.
- A frame is kept only while it is whole. Once a block is gone (a creeper cannot do it, the bot's own
  dig could until now) the rest is obsidian as any.
- A run with the model was not made for it.
