# pub10: the game's behaviour in the project's own words

2026-12-19, for the public copy (pub1.md), on the owner's word that everything published is the project's own work
in its own words.

## The rule

What the game does is said in the project's own words, with the game's facts and numbers (a block's hardness, a mob's
reach, a tick's drag): "as the 1.21.11 game behaves", "measured on a test server", "checked in the game". No comment,
test or record names the game's internals, and no code of the game stands anywhere. The names of libraries, of the
protocol and of data stay: Mineflayer, minecraft-protocol, minecraft-data's packet and field names, `minecraft:stone`,
registry keys, NBT tags such as `NoAI` or `PersistenceRequired`. The features that read the user's own client jar at
run time (the dashboard's item icons, the overlay's font) stay as they are: they read the game's pictures. An
identifier of the project's own that carried a name of the game's internals got a name of its own, its callers with
it.

Some modules were written anew from a description of what they do (clean1.md).

## The way

A script listed every candidate by kind. Each list went to the agent of its part of the tree, which read every place
and changed it, or kept it with a reason (a library's name, a data name, a runtime feature, a false hit).

## What changed

About 840 places in about 320 files: comments, test titles, strings no code reads, the records and the docs. No
behaviour changed, and no number either: where a record had a measurement it is still there, and none was added.

| Part | Commit | Places | Files |
| --- | --- | --- | --- |
| `src/body`, files a to l | pub9c | 170 | 83 |
| `src/body`, files m to z, and `src/body/testing` | pub9d | 141 | 68 |
| the rest of `src/`, `tools/`, `packs/`, `profiles/`, `cloud/` | pub9 | 8 | 6 |
| AGENTS.md, the pipeline's state resolver, a pipeline test, a pack | pub10 | 13 | 4 |
| `docs/DEVELOPMENT.md` and the plans | pub9b | 31 | 2 |
| the records 10a to 19g2 | pub9e | about 170 | 55 |
| the records 19g3 to chat5 | pub9h | 159 | 58 |
| the records chat6 to zone1 | pub9f | 132 | 38 |
| what the last scans found | pub10c, pub9g | 13 | 9 |

Kept, each read: the libraries' names and their API (`bot.entity.onGround`, prismarine's `isInWater`), the protocol's
and minecraft-data's names (packets, fields, `minecraft:stone`, registry keys, NBT tags), a mod's published source
(ServerReplay's), the runtime features that read the user's own client jar (icons, the overlay's font), and plain
English words (`Box`, `onGround`, `pos`, `yaw`).

**Identifiers.** Eight of the project's own got names of their own, every caller with them, nothing else changed:
`inClimbableCell`, `columnSuffocates`, `cornerPush`, `SWIM_UP_DEPTH`, `SHIFTED_IN_CELL`, `floorSpeedFactor` and
`keepsBlocksOut` in pub10b, `aimCatches` in pub9g. The modules written anew have names of their own too (clean1.md).

## Checked

- `npm run typecheck` and the unit tests of the changed files after each commit.
- The round's script once more over every published text file of the last commit (3,512, the paths left out not among
  them): the hits the round's agents had read, less the old boat code's, and 13 new ones, read then (the libraries' API,
  sound ids, a tag, this record's own rule). What is left: the libraries' and the protocol's names, the world pieces
  read from the server's region files, the published source of a mod (ServerReplay's), the files of the project's former
  Fabric mod that w5 names, the client jar the dashboard and the overlay read at run time, and plain words. The modules
  written anew (clean1.md) were scanned with the rest.