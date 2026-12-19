# clean1: the modules that rebuild a rule of the game, written anew from a description of their behaviour

2026-12-19. The owner, before the repository is published (translated): "Best so that the same function is kept, but
not copied one to one." Then: "But make sure that after the rewrite the function and everything is kept, nothing
breaks, and I can put it into the repo without trouble." And on a difference: "Equality not reached is no option. If
it concerns only tests, that is fine and it can be taken out, but for normal gameplay all functionality must be kept."

## The case

A few modules rebuild a rule of the game to the last bit: where a biome border runs, which cells lava takes next, how
much of a body a crystal's blast reaches, how a boat moves, and the tests' model of a player's box among full cubes.
Their callers were made and measured with every rounding of them, so none of them may answer otherwise by a bit. They
are written anew from a description of their behaviour alone, so that the public repository holds the project's own
writing of them, and they behave exactly as before.

## The way (a clean room)

For each module two agents worked through files only:

1. The describer read the module and its callers and wrote a description of its behaviour: the contract (exports,
   types, what a caller passes), every rule in words with worked examples, and what a caller can meet at the edges
   (roundings, ties, NaN and infinities, the order in which a callback is asked). No line of the old code and none of
   its comments went into the description. It also made a harness that feeds old and new the same seeded random and
   edge inputs and compares their results, their thrown errors and every call of a callback, bit for bit; the harness
   ran old against old first, with no difference.
2. The writer, who never saw the module, its tests or its records, wrote the new module from the description alone and
   asked its questions in writing; the describer answered them from the old module's behaviour.
3. The describer ran the harness, old against new, with a million random inputs for each export and the edge cases,
   and looked for text the new file shares with the old one. A lasting test (a digest test) feeds every export a fixed
   seeded set of inputs and holds the SHA-256 of all that comes back, is thrown and is asked; its digests were taken
   from the old module, so it passes on the new one only where every answer is the same.
4. At the integration the new file took the old one's place, or the functions left a larger file for a file of their
   own that the larger one re-exports, so that no importer changed. An export whose name named a thing of the game got
   a name of its own, and every caller changed with it. Comment phrases that had come through the description were
   reworded.

The descriptions, the harnesses and their logs are not in the repository: they spell out the old code's behaviour at
length. The digest tests are, and say how they were made.

## The modules

| New file | What it does | In place of | Cases, old against new | Differing | Digest test |
| --- | --- | --- | --- | --- | --- |
| `src/body/blastExposure.ts` | how much of a body a crystal's blast reaches, and the blast's damage | the same functions in `crystalCover.ts`, which re-exports them | 2,612,860 | 0 | `src/body/blastExposureClean1.test.ts` |
| `src/body/lavaSpread.ts` | which cells lava takes in its coming flow, and whether lava comes into a cell | the same functions in `portalPocket.ts`, which re-exports the two it exported | 3,205,672 | 0 | `src/body/lavaSpreadClean1.test.ts` |
| `src/body/biome.ts` | the biome at a block, with the jitter of the sample point the game uses | the whole file | 6,026,026 | 0 | `src/body/biomeClean1.test.ts` |
| `src/body/testing/vanillaStep.ts` | the tests' model of a player's box moving among full cubes in one tick | the whole file | 8,000,699 | 0 | `src/body/testing/vanillaStepClean1.test.ts` |
| `src/body/boatMotion.ts` | a boat's tick: what it stands on or floats in, its friction and lift, its move among the blocks | the same functions in `boatPhysics.ts`, which re-exports them and keeps the ride planning | 8,139,619 | 0 | `src/body/boatMotionClean1.test.ts` |

Each count is the random inputs (a million for each export) and the edge cases together; the boat's also holds rides of
200 ticks in its callers' worlds and the callers' own ways in, and compares every NaN by its bits (79,023, none differ).
The harnesses' edge cases were tried on purpose-made wrong copies of the old code: the lava harness's, for one, finds each
of seven copies with one rule changed by the edge cases alone.

Names of their own: `bodyExposure` (`blastExposure.ts`; `crystalCover.ts`, `crystalHand.ts`, their tests and 11f.md
with it), `hashStep` (`biome.ts`; `biome1.test.ts` and biome1.md), `collideMove` (`vanillaStep.ts`; no caller outside the
file), and in `boatMotion.ts` `floorFriction`, `boatMedium` with its type `BoatMedium` (the statuses), the state's
`turnRate`, `waterLine` and `blockedSideways` and the block's `speedScale` (`boatPhysics.ts` re-exports them under these
names; `boatDrop.ts`, `boatWater.ts`, `mount.ts`, their tests, 7m.md and mount2.md with them). The status strings stay.
Inside the new files: `flowSides` (`lavaSpread.ts`), `STEP_FACTOR` and `STEP_ADDEND` (`biome.ts`).

## Outside the contract

The new modules answer otherwise than the old ones only for inputs that no caller passes, and the owner's rule keeps
them so: normal play and every test answer the same.

- `vanillaStep.ts`: of 119 probes outside the declared types, 47 differ: an axis that is none of x, y and z (the old
  took it as z, the new throws), shapes that are no array (a set, an object with a length), a whole argument null or
  undefined where the old never read it, and a callback that changes the box while it is asked. The tests pass plain
  data and callbacks that only read. The harness's own inputs outside the types (a number made undefined or null),
  160,000 of them, all answer the same.
- `biome.ts`: the order in which the world's height and its lowest block are read; only a getter, or a lowest block
  whose conversion changes the height, sees it. Mineflayer's `bot.game` holds plain numbers.
- `blastExposure.ts`: getters, proxies and symbols for a width; none is passed.
- `lavaSpread.ts`: how often the lookup is asked for a cell, which the contract leaves free; no answer differs.
- `boatMotion.ts`: a scan without end, which only two odd values at once (an infinite or huge place or speed with a NaN
  or a second such value) or a block's speed factor of Infinity can start. Neither module returns and every cell asked
  until then is the same, but the old one kept every solid shape it was handed and grew until the process died out of
  memory, where the new one runs on in constant memory. A caller's world answers null outside the loaded chunks, so
  there such a scan ends at its first cell.

## Text in common

The new files share with the old ones the lines the contract fixes (signatures, type declarations, imports, the values
of constants), the plain form of a few rules the description states, and some plain local names. Seven comment phrases
of four to six words that had come through the descriptions (four in `lavaSpread.ts`, three in `biome.ts`) were reworded
at the integration; in `boatMotion.ts` sixteen of four to seven words, and a sentence that read as if the game's own
arithmetic had been known. Its code shares with the old file the contract's lines and 25 short statements made of the
contract's names and the description's rules (half the box's width, a guard for a cell not loaded, the speeds carried
over). No comment and no name in the new files names a thing of the game's own.

`vanillaStep.ts` asks its callback in the same order and as often as before and computes the bounds of a scan once,
where the old file read them again at every step: 2.4 to 5 times faster on scans of millions of cells.

## Checked

- For each module: the harness, old against new (the table); the digest test on the new file; the new file's typecheck
  with the project's settings. Where the integration changed more than the file (the blast, the lava, the biome's
  export) it was rehearsed on a copy of `src` first.
- `npm run typecheck`: clean. The digest tests, `walk1.test.ts`, `biome1.test.ts`, `crystalCover.test.ts`, the
  crystal and end-bow tests and the 16 test files that import `portalPocket.ts` and the modules round it: all pass.
- The boat: the harness at full count; the renamed module, through a shim that swaps the old names, in quick mode; the
  digest test recomputed under the new names from the old code through the same shim; the typecheck; the 13 test files
  that import the boat's modules and the digest test: 109 of 109.
- The whole unit suite in the round's Windows checkout, before the boat: 6,226 of 6,257 pass. Of the 26 that fail,
  17 fail the same way on the code of before the publication's rounds in that checkout (its line ends, its shell, its
  load), and 9 pass when their files are run alone. The run on the public copy is in pub1.md, section "The public
  copy".
- The digests hold two messages of the engine (a property read on null) besides the tests' own errors, and the boat's
  none; they are worded so in every Node of the project's range. A digest takes every NaN as one value; the boat's
  harness compared their bits on the round's machine. The digest tests ran on Node 24 only.

## Not tested

- The server tests of the touched topics: `portalPocket22c.itest.ts`, `crystalHand11f.itest.ts`, `walk1.itest.ts`, and
  the 17 that import the boat's modules, `boatDrop.itest.ts` and the riding tests among them (no Docker on the machine
  of the round).
- The digest tests on Node 22 were not run in the round; clean1c below has the CI's run of them.

## clean1c: the digests on Node 22

The CI ran on the public repository for the first time (2026-12-19, Linux, Node 22): of the five digest tests, four
files passed and one test of the fifth failed, `boxAt` of `vanillaStepClean1.test.ts`. Not the module: the test's own
inputs. Its generator of any number multiplied by `10 ** n` for n from -8 to 8, which Node computes when the test runs,
and that power is not the nearest double for every n on Node 22 as it is on Node 24, where the digests were written.
`boxAt` is the one export whose inputs come from that generator. The powers are written out as literals now (`TENS`),
which every Node reads the same. On Node 24 the literals equal the powers bit for bit, so the test passes there with
the digest unchanged: the inputs are the ones the replaced file was measured with. The other powers in the digest
tests are powers of two.
