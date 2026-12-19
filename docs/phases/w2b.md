# Round w2b (Windows): the hands' fixes after the settlement run

A follow-up to [w2](w2.md)'s hands, after [w5b](w5b.md)'s settlement run on
`rework/windows-parallel`. In run 3 of `bw5-settlement` one house, `stone-cottage`, took five takes
of its package and 52 of the run's 78 model calls. The owner asked for the open points to be fixed
first, and decided how blocks with states are placed from now on.

## 1. What went wrong in run 3

Read from the run's trace (`runs/2026-11-18_settlement-run_s5/` in the w5 worktree) and
the planner's stored packages:

- **The roof's eave stairs and the door: "no spot to stand on".** For example,
  `oak_stairs[facing=east,half=bottom]` at the west eave, against the up face of an
  `oak_slab` or the west face of an `oak_plank`. A stair faces the way the player looks, so it
  wanted a spot west of the eave, in the air beside the wall. The door, `facing=south`, wanted the
  bot north of it, inside the house. Each take built a few more of them from wherever the bot
  happened to stand, and the fifth finished.
- **The water bucket empty.** The settlement lay by a lake: each package's box (the terraform
  envelope, 39×64×38) holds about 2,250 water cells. A build that poured one of them back (the
  water a dig or a column had disturbed) had an empty bucket for the rest. At 598 s the model
  filled it again from the lake inside the next house's box, a cell of that package's target,
  which the next build then had to pour back. The fall reflex never fired in this run; the bucket
  was emptied by pours alone.
- **What the 78 calls went to.** The planner's composer made one call and the drafter one per
  house: the plan and its designs are stored in the planner and were never made again. The 78
  were the agent's own turns. Before the first package came 6. The foundations took 3 and 7,
  `gable-cottage` 8 and the road 2. **`stone-cottage` took 52**, with 29 programs of the model's own
  between the takes. Every call carries the whole context, which grew from 15,000 to 86,000
  tokens: 3.7 million input tokens, 98 % of them cached.

## 2. The owner's decision

> A block with states is not placed the way a vanilla player would have to, so that the facing
> and the rest come out right: that is too hard and needlessly complicated. The agent places it
> like any other block, but the block must then be exactly as the schematic says, with all its
> states.

So: a plain click from any side and with any look, the item used up as for any block; then that
one cell is set to the schematic's exact state by a server command. Looking and clicking for the
state (w2's `placing.ts`) stays as the way when no command is available.

## 3. What was built

| file | what |
| --- | --- |
| `src/build/stateSetter.ts` (new) | `setblockCommand`: `execute in <dimension> run setblock x y z <the whole state> replace`; a name, property or dimension that is not plain letters, digits and underscores is refused, so a schematic cannot put more than a state into the command. `commandStateSetter` over any command channel. `stateSetterFor(bot)`: RCON on the bot's own server, taken from the port the bot is connected to (an eval run picks its pool server itself), password `RCON_PASSWORD`; it connects at the first use, is `unref`'d, and closes after a minute idle. `BUILD_SET_STATE` (on by default, off) |
| `src/build/placing.ts` | `plainWays`: every face a click with the item places something against (below, the four sides low and high, a ceiling), no look needed, the double slab's and candles' extra clicks kept. `setsByCommand`: not for beds (the head goes where the look points) and per-face blocks (vine, glow lichen, sculk vein, resin clump: one item per face) |
| `src/body/buildHands.ts` | **Placing.** With `setState`, a block with states is planned with the plain ways first; w2's stating clicks are used only once no plain click has a spot. A block without states goes as in w2. After the click, a block of the same item (a wall torch from a torch) that is not in the target's state is set by command and read back from the world. A command that fails switches the rest of the build to look and click. A door is placed from outside the box where a spot there exists. **Water.** `pour` fills an empty bucket first, and again after the pour, at a water source that fills itself again once scooped (two sources beside it, a floor or a source under it), so the build's own water stays. **Digging.** A spot to dig from must pass mine's own sight test, and the walk goes nearer when none does. A block is never dug through a wall that holds water or lava back. Beside water the drop is left for the pass end, because mine's pick-up swims after it and opens the wall in between. The pass end's gathering leaves drops in water alone. **Tools.** Every dig uses the fastest carried tool that makes the block drop, and so does the pathfinder's own digging while a build runs. Gathering's rule spares iron and diamond tools where a bare hand makes a block drop, so the kit's diamond shovel lay unused for dirt |
| `src/server/rcon.ts` | `unref()` |
| `src/build/blockState.ts`, `blockData.ts` | `exactState`: the state a placed block is set to so that it is exactly the schematic's, or null (finding 8). `BlockData.defaults`: a block's default state from minecraft-data, which is what a bare name in a schematic means |
| `src/build/execute.ts` | after the last pass, `hands.exact()`; the report says how many were set (`n set to their exact state`) |
| `pipeline/src/building_inference/draft/interpreter.py` | `roof_gable`'s cap, ridge and gable ends never a stairs id without states (finding 7): `flat_cell` |
| `src/build/agentTools.ts`, `packageTools.ts` | the setter for the bot's server, passed to the hands of every build |
| `src/build/testing/buildTest.ts` | the server tests set states through the site's RCON; `directional: true` for look and click alone |
| `src/build/settlementRun.ts` | `/v1` and the planner from this repository's `pipeline/` (its `.venv` and the owner's `pipeline/.env`, where the owner set every model to gpt-6-luna), no longer from the pipeline's old checkout, whose `.env` still says gpt-6.1-sol and gpt-5.6-sol; the main checkout's `.env` found from the main checkout as well as from a worktree |
| `packs/building.md` | never fill a bucket at water inside a build's box |
| `src/build/fixtures/stone-cottage.schem` | run 3's `stone-cottage`, cut from its package to the house (9×7×7) |

## 4. Findings while testing

1. **The bottom slab's face.** The first plain ways clicked a side in its middle. Beside a bottom
   slab only the low half of the face is there, so the cottage's ridge slabs between slabs and a
   roof's rim of slabs found "no block to click". Sides are now clicked low and high.
2. **A pond's ring dug through, twice over.** Watched cell by cell during the pond test:
   - The hands judged a dig spot by "a click from here sees a face". mine judges by a face point
     within 4.5 and digs what lies between. The hands now pick spots by mine's own test, and never
     dig through a block that holds water back.
   - Even from a good spot, the dig's drop fell into the water and mine's pick-up swam after it,
     opening the ring between (the body's pick-up does that by design, 4o2). Beside water the drop
     is now left for the pass end, and the pass end leaves drops in water alone.
3. **The door from inside.** With any look allowed, the cheapest spot for the room's door was in
   the room: the bot shut itself in and dug through the wall. A door is now placed from outside the
   box when it can be.
4. **Stating clicks first, then plain?** Tried and dropped. The cottage's roof then found no spot
   92 times, took three passes, 383 s, and a caught fall left water. Plain first: no spot never,
   one pass, 167 s. Blocks without states still go exactly as in w2 (planks, cobblestone), which
   kept the room test's order.
5. **The diamond shovel lay unused** (the owner saw it on server 7). The body's tool choice spares
   iron and diamond tools where a bare hand makes a block drop, which is right for gathering and
   wrong for a build with the kit. Builds now dig with the fastest tool.
6. **A tunnel under the house, dug by the bot itself** (run 4, section 6). Gathering drops at a
   pass end walked to each drop with the pathfinder free to dig. A drop that had fallen into a hole
   beside the site took it 12 blocks down through the rock. Since then, drops are picked up by
   walking only: the pathfinder's `canDig` is off while the hands pick up, after a dig as at the pass
   end. A drop more than two below the feet is left.
7. **A roof full of stairs** (the owner, looking at cottage-one's package in a viewer).
   cottage-one's roof box was two layers high over a footprint 8 wide. The drafter's DSL
   (`roof_gable`, `building_inference/draft/interpreter.py`) caps a roof that runs out of height
   with a flat layer. It wrote that layer, and an odd span's ridge row, as `solid_cell(block)`: for
   a stairs role, a stairs id without states. The run's cap was 54 bare spruce stairs at y 74. A
   viewer draws a bare stair as vanilla's default, a bottom stair facing north. The bot placed them
   facing whichever way its click gave, since the schematic asked for none, and the game shaped the
   corners between them. The cap and the ridge now take the gable's full block where the roof is
   stairs and the gable is not, else the roof's stairs upside down (`half=top`, flat on top). A
   gable end of a stairs role gets upside-down stairs whose full side faces out. No stairs id
   without states is written any more (two pytest cases).
8. **The game reshapes stairs after they are set.** A stair's `shape` (straight, inner or outer
   corner) follows its neighbours, so setting the next stair reshapes the one before, whatever the
   command had set (RCON on server 7: three stairs in a row, the middle one became `inner_left`).
   The build's comparison counts shape, hinge and a pane's sides as the game's, so nothing put the
   drafter's own shapes back. After the last pass, every block the hands placed is now set to
   exactly its target state by `setblock ... strict`, which updates no neighbour (1.21.11 has the
   mode), and the hands wait until the bot's world shows it. Every written property counts. A
   bare name means the block's default, as a viewer draws it, for what a placement decides plus a
   stair's shape and a door's hinge. Snow, a leaf's distance and a pane's sides stay the game's.
   Only the blocks the bot placed are touched, never the captured ground around them.

## 5. Tests

- `npm test`: 589 tests, 587 passed, 2 skipped (w1's contract tests); typecheck clean. New:
  `stateSetter.test.ts` (5: the command, nothing but a state in it, the server's answers, the
  setting and the bot's server, the exact state with block defaults) and one in `placing.test.ts`
  (plain ways, not by command).
- `pytest` in `pipeline/`: 519 tests, 518 passed, 1 failed (w0's road test, unchanged); two new
  roof cases in `test_draft.py`.
- **Server tests, all on the final code** (servers 1 to 4 and 6):

| file | result | notes |
| --- | --- | --- |
| `build.itest.ts` | 10 of 10 | the state test twice: by command 39 s (one stair set to its exact shape at the end, then every block exact), by look and click 55 s; **the stone cottage: 315 placed in 166 s, one pass, 33 states set by command, 14 set to their exact state at the end, then every block exactly as the drafter wrote it (shapes included), 0 helpers, no "no spot"** (in w5b's run 3 the same house took five takes); the pond: one cell poured, the bucket refilled at the pond, the ring never touched, every dirt dug with the diamond shovel, 11 s; a dirt item sealed in a box of stone two blocks from the wall: left there, the stone untouched (with digging left on, the same test fails: the stone is dug); tower, walled in, lawn, too few blocks, pool as before |
| `buildMoves.itest.ts` | 10 of 10 | 672 s; the room with a door 38 s (the door last, from outside) |
| `agentTools.itest.ts` | 3 of 3 | |

## 6. The settlement run again

**Expectations, written before the run.** `bw5-settlement` through `settlementRun.ts` on server 7.
Every model is now gpt-6-luna: the agent's, the composer's and the drafter's.

- **Each package in one take.** No "no spot to stand on" for stairs, doors or slabs. A build whose
  box holds water pours and refills from the pond and leaves it as it was.
- **Calls and time.** About 25 to 35 model calls (run 3: 78) and 20 to 35 minutes (run 3: 33).
  Input tokens 1 to 1.5 million, nearly all cached.
- **Risks.**
  - Luna as composer and drafter may make other buildings: larger, or with a block that is not in
    the chests even though the prompt lists them.
  - A dig refused because the block is seen only through a wall that holds water back is new. It
    can leave a cell for a second take.
  - The model may still take water from inside a box, although the pack now says not to.

**Run 4: stopped at 2,424 s, not finished.** It ran with the code of section 3 as it stood
before findings 3 to 5: the plain ways first for every block, and no fastest tool.

| what | value |
| --- | --- |
| plan | `plan_settlement` with the model's own words: "Two small cozy cottages with spruce plank walls, cobblestone foundations and oak-log accents, glass windows, spruce doors and lanterns; a straight gravel road". Luna drafted two cottages of 8×7×9 and a road |
| packages | cottage-one's foundation built in 178 s (12 placed, 100 dug). Cottage-one itself: 321 placed in its first take (912 s, six passes), 2 in its second (263 s), **158 to 161 cells left** |
| states | 20 set by command, all 20 as wanted (spruce stairs, oak logs); no "no spot" for a stair or a door |
| calls | 86 (6 before the first package, 18 in the foundation, 62 in the cottage), 4.06 million input tokens (3.83 million cached), 30,025 output |

**What stopped it: a tunnel the bot dug itself** (first read as natural caves; the planner's stored
captures and package targets all have stone and diorite there). The package is the terraform's
whole box, 38×74×39 cells from y 45 to 118, so any change in it is work.

1. At the end of the foundation package (188 to 212 s), the pass end's gathering went for a drop
   in a hole beside the site. The pathfinder dug from y 68 down to y 56 at (19932, -10036), just
   outside the box.
2. From there the model's walk back to the chests (219 s on) tunnelled west under the house, along
   z -10036 to -10037 at y 56 to 61. The build's rules were released by then.
3. The building package's diff saw that tunnel as stone to place: 84 missing at its first report,
   158 to 161 cells left. Sealed in rock, no spot reached them, and the cells at y 65 to 69 on the
   slope fared little better.
4. The model then wanted the 161 stone. The chests hold cobblestone, not stone, so it
went gathering, against the pack: a furnace, iron ore smelted, shears crafted. It made 64 programs
in all, most of the 62 calls of the cottage. The run was stopped there and its services with it.

Against the expectations: the stair, door and slab problem of run 3 did not come back, and the
buildings' own blocks went in. The run failed for a reason the expectations did not name: the
bot's own tunnel, inside a package that is the whole terraform box. Finding 6 fixes the dig. A
package that carries only the cells the planner changes is with the w5 session (w5c).

## 7. Not verified

- **No settlement finished on the final code.** Run 4 is on the code before findings 3 to 6. The
  cottage server test is the real drafter's house on flat ground.
- **A package is the whole terraform box.** Whatever changes in it, a bot's tunnel or a creeper's
  hole, becomes work. With the w5 session (w5c): only the cells the planner changes.
- **The state setter outside the pool.** It finds RCON from the bot's pool port. A server outside
  the pool needs `MC_PORT` and `RCON_PORT` set.
- **Beds and per-face blocks** still go by look and click alone (`setsByCommand`), as tested in w2.
- **The fastest tool** wears the kit's diamond tools; nothing repairs or replaces them.

## 8. Changed lines outside my files

- `src/server/rcon.ts`: `unref()` (5 lines).
- `pipeline/src/building_inference/draft/interpreter.py` (+40 −10) and `pipeline/tests/test_draft.py` (+40): the gable roof's flat parts. The draft DSL's documentation already said "the ridge stays a full block"; the code did not do it for stairs.
- `src/build/packageTools.ts` (w5's): the setter for the bot's server (5 lines).
- `src/build/settlementRun.ts` (w5b's): the pipeline from this repository's `pipeline/` (5 lines).
- `README.md`, `.env.example`: `BUILD_SET_STATE`. `packs/building.md`: one line.

None of the Mac's files (`src/body/blocks.ts` and `tools.ts` stay as they are; the hands work round
their pick-up and their tool choice).
