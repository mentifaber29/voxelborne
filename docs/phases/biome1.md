# biome1: the client knows the biome at a block, as a player's F3 screen does

2026-12-15. Asked by the coordinating session for the owner: every whole run of the cloud reads "biome ," in its F3
line; find why and let the bot know the biome where it stands, in the overworld and the Nether, from the client's own
data (no command).

## 1. The case

- The F3 line of the observation (`src/brain/render.ts` `f3Line`, the `vanilla` profile's; `f3Info` in
  `src/body/perception.ts`) says `biome ,` in every whole run read: 137 of 137 F3 lines of
  `runs/cloud/tobycm1/vb-tobycm1-01-toby/run-01.jsonl`, 345 of 345 of `runs/cloud/tobycm7/vb-tobycm7-18-toby/run-01.jsonl`,
  the Nether's lines among them.
- The same empty name reached every other reader of a block's `biome`:
  - `gatherFood.ts` `biomeHere` (24d2, the owner's word of 2026-12-08: a desert is left for green ground before the
    food is gathered): the biome was "" in every run, so the desert was known only by barren ground in sight;
  - `warpedForest.ts` `lookForWarped` and `pearlHunt.ts` `inForest` (the warped forest by its biome at the feet): only
    the warped blocks in sight ever noted a forest;
  - `view.ts` (the image of the bot's view: the Nether's fog colour by biome): always the default red.

## 2. The cause

prismarine-block 1.22.0 (the version in `package-lock.json`) builds its `Biome` class with
`require('prismarine-biome')(registry.version)`: the version object, not the registry. prismarine-biome takes anything
that is not a string for a registry and reads `registry.biomes` from it, which the version object has not, so every
block's `biome` is `{ id, name: "" }`, whatever the chunk says. (prismarine-block 1.23.0 and prismarine-biome 1.4.0
exist on npm; a new dependency would change `package-lock.json` and the cloud's image: not taken.)

The data itself is there: the chunk's biome ids (`bot.world.getBiome`, 0 for a chunk not loaded) and the registry the
server sends in the configuration phase (`bot.registry.biomes`, every entry with its name: minecraft-protocol answers
`select_known_packs` with none, so the server sends the entries whole).

## 3. The change

- `src/body/biome.ts` (new): `biomeAt(bot, at)` names the biome as the F3 screen does. The game does not take the cell
  the block lies in: it picks one of the eight cells round the block's position, by a hash of the block's position and
  the world's hashed seed, which jitters the sample point. That is the game's rule as it behaves in 1.21.11, and it is
  rebuilt here (`zoomedCell`, `hashStep`); the hashed seed is the login's (`src/core/worldSeen.ts`, watched for every bot
  of `connectBot` since 21h; the test arena watches it now too). The cell's height is held to the world's as the client
  holds it. Without a hashed seed known it takes the block's own cell; a chunk not loaded is "". `biomeAtFeet(bot)` is
  the same at the feet.
- The readers: `f3Info` (the F3 line; "unknown" where no chunk is loaded), `biomeHere` (24d2, now exported for the
  test), `lookForWarped`, `inForest`, `view.ts`. Each read the block's `biome` before.
- `src/body/testing/arena.ts`: the arena's bot watches the login's hashed seed (`watchWorldSeen`), as an agent's does.

No setting and no knob: the line had no biome at all, and nothing was measured against an empty name.

**Model-facing text.** The F3 line (only in the `vanilla` profile, the whole run's) now says `biome plains,` where it
said `biome ,`, and the view's image in the Nether has its biome's fog colour. The 24d2 desert rule and the warped
forest's biome now act where they never did. No eval with the real model was run: that waits for the owner's go.

## 4. Tests

- `src/body/biome1.test.ts` (unit): 14 positions each in two worlds (the hashed seeds of tobycm7-18's world and of the
  tests' world) with the cell the game picks for them, checked against the game for this round (nothing of the game in
  the repository); the generator's steps; the name from the registry; the height held to the world's (a world of 384 to
  y 316); the block's own cell without a hashed seed.
- `src/body/biome1.itest.ts` (a test server, the tests' seed):
  - `agrees`: at places `locate biome` finds (desert, jungle, snowy slopes, frozen ocean; warped forest and soul sand
    valley in the Nether), 75 cells round the bot each, the client's name asked of the server
    (`execute if biome <cell> <name>`);
  - `desert`: a grass floor in the sky whose biome was set to desert while the bot was away: `biomeHere` and the F3
    line say desert, `desertNow` holds with no barren ground in sight;
  - `warped`: netherrack over the Nether's roof set to warped forest: the F3 line names it, `lookForWarped` notes a
    forest at the feet from the biome alone.

## 5. Results

All on test servers of the tests' seed on 2026-12-15.

- `biome1.itest.ts`, 3 of 3. `agrees`: 450 cells, none the server says otherwise (a first run with the block's own
  cell, before the zoom was built, had 7 of 75 wrong at the desert's edge by a river). The places: desert at
  (-3520, 3808) with river and wooded badlands round it, jungle (2720, -6048), snowy slopes (-4256, -3744), frozen ocean
  (160, -9224), warped forest (-1712, 2000), soul sand valley (2224, -1808). The block's own `biome.name` was "" at every
  one: the cause, seen.
- `biome1.test.ts`, 5 of 5: all 28 reference positions as the game picks them (and 92 of 92 in the round's own check
  against the game).
- The drills of the readers whose behaviour the biome can change, the fix's code:
  - `netherPearls7t.itest.ts` `seen`, `wall`, `ledge` (the warped forest's pearl hunt): 3 of 3 (107 s, 31 s, 42 s).
  - `onLand24d2.itest.ts` desert part, arm `fix`, three reps of 180 s (`LAND24D2_RUNS=desertx3`), 1 of 1: off the sand at
    95 s from the edge and at 73 s from the sand, ending on green ground; from deep in the desert not out in its time, as
    in 24d2's own drill; no death. Under the fixture the tests' world is deep ocean (read for this round at five places
    of it), so the drill still weighs the eyes' rule alone: biome1 changes nothing there.
- `npm run typecheck` clean. `npm test`: 6,080 of 6,090; failing the five known on this Mac (28c3, 28c4, boxControl,
  programs, supervisor.test) and `lavaHandover10z`, which passed alone (2 of 2).

## 6. Open

- The F3 line's word changed for the model, and the desert rule and the warped forest's biome now act: an eval with
  the real model (a whole run's start in the vanilla profile) waits for the owner's go.
- The client takes no biome change of a chunk it holds (mineflayer reads no `chunks_biomes`): a `fillbiome` near the
  bot is not seen until the chunk is sent again. Only commands change biomes; nothing of a survival run does.
- A bot connected outside `connectBot` and the arena (the tools' own bots) watches no hashed seed and takes the block's
  own cell: right inside a biome, off by up to a cell at its edge.
