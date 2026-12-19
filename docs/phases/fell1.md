# Round fell1: a trunk is cut from the ground as far as a player reaches, blocks only for the rest

The owner, 2026-12-07, after a run of the agent's (a birch grove at (130, 50), two dirt carried,
no axe; trace `runs/2026-12-07_agent.jsonl`): the bot built itself up with dirt at trees
whose logs it would have reached from the ground, and left the top log of two of them.

> for the tree felling, really only that should be fixed, that he can dig the logs from further away
> too. at the first two he would have reached them easily without helper blocks, [...]
> he can also dig upward like a normal, real vanilla player, and only when that no longer works does
> he need the helper blocks, as before

## The case

The felling rule (w15, `src/body/fellTree.ts`) ran for all six trunks of the run; three were left
unfinished:

- (130, 46) and (132, 52): "climbing on blocks of its own, 2 of them taken back; the rest stays:
  could not step up under the trunk: no blocks to step up on", with 6 and 13 logs carried.
- (135, 57): "15 of them taken back; the rest stays: the top of the trunk is more than 14 steps up":
  14 of its own logs set under itself in 6.5 s, the log never in reach.

The world's file afterwards: at (132, 52) one log at y 71 over ground at 64 (the seventh of seven,
4.38 from the eyes of a player standing in the trunk's place: in reach); at (135, 57) one log at
y 70 over ground at 62 (the eighth: one step needed).

## The cause

The reach was a player's already: from the trunk's place the rule digs up to six over the feet (seven
logs) with no block. What set the dirt was not the rule. A probe on a test server (two birches of 12
and 7 logs, two dirt, by hand, every set block printed with where the bot stood) showed it:

1. **The walk to a log's drop.** `pickUpNewDrops` (`src/body/blocks.ts`) looks at the drop 0.6 s
   after the dig and walks to its cell. The client hears an item's place about once a second, so the
   drop is still seen where the log was ("walk to drop at y 202.75 ... lies false" from feet at 200),
   and with blocks carried the pathfinder builds a tower in the trunk's place to stand there. That is
   the tower the owner saw. With no block carried the same walk fails and costs its time.
2. **No change to the trunk's logs.** Whether the steps are the trunk's own logs was decided once,
   on going under the trunk. With two dirt carried then (or in the drop's tower by then), the third
   step had no block, whatever logs were carried.
3. **Steps out of the trunk's place.** A drop's walk can leave the bot a cell or more beside the
   trunk; the rule then stepped up where it stood (the 14 logs at (135, 57)).

## What changed (all behind `fellKnobs.ground`)

- `src/body/oreDrops.ts` `dropRest`: where a drop seen in the air comes to rest, the floor under it.
- `src/body/blocks.ts` `pickUpNewDrops(..., falls)`: for a trunk's log (`digOne` passes
  `isTrunk(name)`) a drop not lying on a block is gone for at where it comes to rest, once; not
  taken there, it is looked at again where the client has it by then. Under the trunk that place is
  the bot's own cell: no walk at all.
- `src/body/fellTree.ts`: a step up only in the trunk's place (`inTrunkPlace`); out of it and the
  log out of reach, back into it first (`intoPlace`, the walk the rule had). Before each step: no
  block carried any more, the trunk's logs from there on.

No text the model reads changed.

## Checked

- Unit: `src/body/fellTree.test.ts` (the trunk's place), `src/body/oreDrops.test.ts` (`dropRest` on
  the probe's numbers).
- Server (`npm run test:file -- src/body/fellTree.itest.ts`, a test server of its own, 8 of 8):
  - "fell1": a birch of 12 logs with a grown crown, two dirt, by hand: no log left, no block set
    while one of the lower seven stood, five steps (two dirt, three of its own logs), back on the
    ground, nothing of its own left in the trunk's place.
  - the knob off, the same tree: dirt set with four of the lower seven standing, logs 9 to 11 left.
  - the six tests of w15 as before.
- Two more server tests that dig logs and pick their drops up (`mixedPlanks14d`, `room8j`): 12 of 12.
- `npm run typecheck` clean; `npm test` 4812 tests, 6 failed, none of this round: the four known ones
  (three Windows-path tests of `src/supervisor`, `lavaHandover10z` in the full run only) and two of
  `src/server/testServers.test.ts` that failed because this round's server tests held test server 1
  at the same time (16 of 16 alone, with and without the change).

## Open

- The landing place is used for a trunk's logs only. Any other block dug with blocks carried has the
  same walk to where its drop hangs (an ore's has its own rule, 7w).
- A drop that comes to lie on the crown's leaves is still walked to where it lies; with blocks
  carried that can be a tower beside the tree. Not seen in the probes.
- No run with a model since.
