# Round xh1: no hit and no dig through grass, flowers and the like (the crosshair meets outlines)

On main `8971e414`, in the main checkout. One server job at a time: test servers made by `npm run test:file` for each run and
removed after. Scratch, not committed: the session's scratchpad `gen/` (the generator `outline_gen.py` and `emit_ts.py` that
turn the list of the game's outline shapes into `outlineShapes.ts`, the offset check `offset_check.cjs`), the server tests'
logs `xh1-smoke.log`, `xh1-run.log`, `xh1-low.log`.

In short:

- **The owner's word** (2026-12-12, translated): "he may only hit or dig what he is looking at right now, in his direct line of
  sight". The case: animals hit through grass.
- **Why**: vanilla.ts's reach rule reads sight with mineflayer's `world.raycast`, which meets collision shapes only. Grass,
  flowers, crops, saplings, vines, torches and the like have no collision shape in minecraft-data, so a ray to a chicken in grass
  was "free" and the hit went through the grass. The same for a dig behind a plant.
- **The client** (as the 1.21.11 game behaves, section 1): the crosshair meets the outline shape of a block, not its collision
  shape. An entity is taken only when it is nearer than the block met. A left click on a block starts breaking it; a plant of
  hardness 0 breaks at once on the click.
- **The change**: an outline table of the 1.21.11 game (`outlineShapes.ts`, 251 blocks) and the rule (`crosshair.ts`)
  under `bot.attack` and `bot.dig` in `vanilla.ts`, and under aim.ts's look-first net
  (`lookMeets`). A hit whose line meets an outline first is turned to a part of the target no outline stands before; with none,
  the click breaks the plant (no hit); with something not a plant in the way (a torch, a rail, a sign) the hit is held. A dig
  aims at a point no outline stands before; with none, the plant is dug first; anything else refuses the dig.
- **The knob**: `crosshairKnobs.on` (`XH1=off`: the line, 8971e414).
- **Measured** (section 4): in the six cases of the server test the line sent 42 hits and digs through grass, the fix none;
  every fight and dig done in both arms, about as fast (a plant's break costs a click). Where the target stood out of the grass
  the fix turned the look (12 of 12 a direct caller's hits) and broke nothing.

## 1. What the 1.21.11 client does

- The client's pick of what the crosshair is on: a ray that meets blocks by their outline shape and meets no fluid, up to the
  block reach; then the entities along the same ray, and an entity is taken only when its distance squared is less than the
  block hit's.
- A block has a collision shape and an outline shape. Grass, flowers and the like have an empty collision shape and an
  outline (short grass 0.125 to 0.875 across, 0.8125 high; tall grass the whole cell, both halves).
- A ray that starts inside a shape meets it at once (at the start point, as an inside hit).
- A left click: on an entity the attack; on a block that is not air the start of breaking it, which breaks the block at once
  when the break's progress reaches 1 at the start (a plant of hardness 0).
- The button held: on a block the break goes on, else it is cancelled (the progress lost). Held on another block, the break
  starts there and the old one is cancelled. This is round dig1's.
- The XZ offset of some blocks (flowers, mangrove propagules, bamboo saplings, eyeblossoms): the outline is set off in its cell
  by a hash of the block's x and z, at most 0.25 each way. `offsetXZ` in `crosshair.ts` matches the game's offsets at 16
  positions per block exactly. Short grass and ferns have no offset in 1.21.11 (older versions had one).

## 2. The outline table

`outlineShapes.ts`: every block whose collision shape is empty in some state and whose outline is not, at (0, 0, 0) and 16
other positions. States of one shape are folded: one box list; a table keyed by the fewest properties that decide the shape;
or a base with one part per property value, unioned (vines, glow lichen, fire, redstone wire,
moss carpet's top), with a table beside it for the few states the union does not give. Each union was checked against every
state on a 32 grid. The shapes came with four decimals; the values are snapped to 1/64 (the largest change 1.5e-4: 0.3438 is
11/32). 62 distinct entries, 251 names, 24 KB. The numbers are facts of the game's shapes; no file of the
game is in the repository (AGENTS.md section 13).

`crosshair.ts outlineOf` gives a block's boxes only when its state has no collision shape by minecraft-data (`block.shapes`
empty): a closed fence gate, snow of two layers or more and the like stay the raycast's.

Left out (`LEFT_OUT`): the cobweb (20e4 and 20e6 keep their own rule for digs; a hit through a web is an open point), the
portals' planes (`nether_portal`, `end_portal`, `end_gateway`: the dragon's fountain and a portal's piglins, not measured),
powder snow and the structure void.

## 3. The rule

`crosshair.ts`:

- `outlineOnLine(blockAt, from, to, skip)`: the first outline on a line, cells walked in order (Amanatides-Woo), a start inside
  one met at once.
- `plantClick(name, hardness)`: a click breaks the block on the way: plants and the like (`PLANT`: grass, ferns, flowers,
  saplings, mushrooms, crops, sugar cane, kelp, seagrass, vines, lichen, roots, petals, dripleaf, moss, coral, snow, fire, ...)
  of hardness 0.2 or less. Never a torch, a rail, a sign, a button, a lever, redstone wire or a tripwire: their break is not the
  rule's to make.
- `planHit(eyes, box, asked, reachPoint, outline, free, breaks)`: the hit's line (the look asked when it meets the target within
  3, else the reach rule's point). No outline before the target's box: as asked. Else the first point of nm1's grid on the box
  (`boxPoints`, nearest to the asked one first) whose line is free of collision shapes and outlines: the look turned there. Else
  the plant broken, or the hit held.

`vanilla.ts`:

- `bot.attack` (`crosshairHeld`, before nm1's `sparingSwing`): `turn` turns the look at once (forced, as nm1's `turnTo`; aim.ts's
  net writes it before the hit); `break` digs the plant with the body's own `bot.dig` (its look on it) and makes no hit;
  `held` makes no hit. Neither is an error: `bot.attack` returns as after a hit (nm1's held hit), and the caller's next swing
  hits. With the shield up, or a plant's break still going on, the hit is held without a new break. Each is counted
  (`crosshairReport`) and written to the trace (`crosshair_plant`, trace-only: runner.ts).
- nm1's seam (`free`, in `bot.attack` and 28a's `blowHeldAt`): no outline on the line either, so a point turned to past a mob to
  spare is past grass too.
- `bot.dig` (`digPast`, after 20e4's `pastWebs`): the sight's line meets no outline (the target's own cell not counted): as
  before. Else another point of the block with no outline and no web before it (`digPast` counts it). Else the plant dug first
  (`bot.dig` on it), then the block read anew; a plant still there after its dig refuses. Else refused. A block with no
  collision shape of its own (grass, a flower) is met on its outline: the middle of one of its boxes (a flower's offset box,
  not its cell's middle). The aim point (`steepPoint`, 4l's `gazeFreePoint`) is the sight's own when an outline stands before
  it (the look straight down through the grass the bot stands in); the re-aim loop reads outlines too.
- Placing is not changed (open point 2).

`aim.ts lookMeets` (the look-first net and `sentLookMeets`): a dig's or a hit's ray that meets an outline first does not meet
the target; a block of that kind is met on its outline (a dig of grass is now met at all). A place's click (`block_place`,
`sentLookMeets(..., place = true)`) is read as before.

## 4. Measured

`src/body/crosshair.itest.ts`: the sky arena on a floor of grass blocks, an iron sword (an iron pickaxe for the dig). Every
packet the server gets is judged as the client's crosshair would meet it, with the look and position last written: a hit
(`use_entity`, attack) or a dig's start and end (`block_dig` 0 and 2) is "on" the target first, "through" an outline before it,
or "off". Three reps an arm, `XH1_REPS=3 npm run test:file -- src/body/crosshair.itest.ts` (pigLow on its own run after, `XH1_CASES=pigLow`).

| Case | Arm | Done | Time (ms) | Hits on / through | Digs on / through | Plants left | xh1 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| chicken in short grass (combat.ts attack) | line | 3/3 | 3214, 3241, 2762 | 0 / 6 | 0 / 0 | 3 | |
| | fix | 3/3 | 2310, 4089, 3257 | 3 / 0 | 6 / 0 | 0 | broken 3 |
| pig in tall grass | line | 3/3 | 3955, 3973, 4003 | 0 / 9 | 0 / 0 | 6 | |
| | fix | 3/3 | 2917, 3854, 3916 | 6 / 0 | 6 / 0 | 0 | broken 3 |
| pig in short grass, its back free | line | 3/3 | 2964, 3922, 4085 | 9 / 0 | 0 / 0 | 3 | |
| | fix | 3/3 | 3917, 4180, 3984 | 9 / 0 | 0 / 0 | 3 | |
| pig behind short grass, a direct caller's look at its lower front (bot.attack) | line | 3/3 | 2614, 2611, 2609 | 0 / 12 | 0 / 0 | 3 | |
| | fix | 3/3 | 2615, 2610, 2615 | 12 / 0 | 0 / 0 | 3 | turned 12 |
| cow behind tall grass | line | 3/3 | 3859, 3859, 4869 | 0 / 9 | 0 / 0 | 6 | |
| | fix | 3/3 | 3803, 3980, 3851 | 6 / 0 | 6 / 0 | 0 | broken 3 |
| stone behind tall grass (bot.dig) | line | 3/3 | 518, 520, 536 | | 0 / 6 | 6 | |
| | fix | 3/3 | 693, 689, 675 | | 12 / 0 | 0 | dug first 3 |

The fix's digs "on" in the fights are the plants' own breaks (a start and an end each). The pig in short grass stands out of it
(0.9 against 0.8125): combat.ts's own aim (the reach rule's nearest point, on its back) was free in both arms, so the fix had
nothing to do there.

Unit: `src/body/crosshair.test.ts` (the offset against the game's positions, outlines by state, the line's walk, the plant
rule, a hit's plan); aim.ts's, nm1's and the vanilla.ts users' unit tests pass as before.

## 5. Model-facing text

Two new refusals of `mc.mine` and every dig (`cannot_dig`):

- `cannot dig <block> at (x, y, z): the <name> at (x, y, z) is before it in the crosshair (a click meets it first)`: something
  not a plant (a torch, a rail, a sign) before every point of the block.
- `cannot dig <block> at (x, y, z): the <name> at (x, y, z) before it in the crosshair is still there`: a plant dug first that
  did not go.

The trace's `crosshair_plant` lines are the trace's only (runner.ts's list), not the model's.

## 6. Open points

1. A hit through a cobweb: the web is left out (20e4/20e6's own rule covers digs only). A player's click meets the web first.
2. Placing: a player's click with a block meets a plant first; on a replaceable one (grass) the block goes into the plant's cell,
   which is where the bot's place puts it too; on one that is not (a flower) the block goes beside the flower, where the bot's
   place against the face behind it differs. Not changed: the place's checks read collision shapes as before.
3. Using a block (`activateBlock`, a chest, a door) behind a plant: the use's sight is the raycast's as before.
4. An entity before a block takes the crosshair (a mob between the bot and the block it digs): not read for digs.
5. Blocks whose outline is larger than their collision shape (snow of two layers and more, soul sand, mud, honey, a fence's post
   is 5w's): only the empty-collision states are in the table.
6. A plant's break in place of a hit takes a click: the caller's next swing hits (a sword's charge later). In the fights measured
   the time to kill was the same within the reps' spread; a fight against a mob that hits back was not measured.
7. Hits held for a torch, a sign or a rail before every point of the target: the caller's fight goes on, the hit is not made
   until the bot or the mob moves. Not seen in a run.
8. Portals, powder snow and the structure void are left out; the dragon's fountain was not measured.
