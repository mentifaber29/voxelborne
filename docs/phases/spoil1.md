# Round spoil1: a build's spoils get a store of their own, and a full inventory is said as such

The owner's yes of 2026-12-15 to the second and third causes found in Toby's settlement run on pool
server 2 (`BUILD_SUPPLY=given`, peaceful), as they were proposed (translated): "The build's message says
'no room' when there is no room, instead of 'missing'. And a chest is set up for the spoils."

## The case

Toby built four foundations of a settlement. Their digs gave 768 dirt, 411 sand, 225 leaf litter and
28 gravel, and no chest stood near to take them: the supply's `storeSpoils` puts spoils into the
chests near and into nothing else. At the market hall the inventory had 3 free slots. The supply gives
what no chest holds by command (`BUILD_SUPPLY=given`) as far as free slots allow (3 kept for drops):
cobblestone 128 came, nothing more, and the build stopped at 195 of 930 blocks. Its words said:

> No chest near held: oak_stairs 173, ...; get it, or name the store with use_chests_at, and call
> build_structure again.

The blocks were the command's to give; only the room was missing. The model went looking for a store.

## The change

`src/build/supply.ts`, behind `supplyKnobs.setStore` (off: the line):

- **A store set for the spoils.** In `storeSpoils`, when spoils are left after the chests near and fewer
  than `STORE_SET_BELOW` (9) slots are free, the supply sets a chest: one carried, else one given by
  command (given mode only; nothing is crafted). Where: beside a store that stands near first (one store
  a site), then round the bot, then round the nearest ground no site holds (`nearestClear`), each spot
  from `chestSpots` and asked of `chestRefusal` (site1's rules: off what is planned, dry, under the open
  sky, not in a pit, beside the store within 16). The chest is read and the rest goes in. A store that
  could not be set is not tried again for 60 s. Trace: `supply_store_set`, `supply_store_none`.
- **No room said as no room.** In given mode, what the command would have given and the inventory had no
  room for is `SupplyResult.noRoom`, not `lacking`. `build_structure`'s words (`agentTools.ts`,
  `noRoomText`) then say: no room in the inventory for the rest of the build (the items, the free slots),
  what it is full of that the build does not need (the largest four), and the way on (put it into a chest
  beside the site, `mc.deposit`, then call `build_structure` again). A build that is short for want of
  blocks says "No chest near held" as before. Model-facing text.

## Tests

- `src/build/spoil1.test.ts` (unit): Toby's inventory (3 free, the spoils of the four foundations), a
  bill of oak stairs and cobblestone, the command answering and nothing coming: `noRoom` has the bill,
  `lacking` is empty, one chest asked for, not again at the next call; the knob off: the line (no chest
  asked for, the bill as lacking).
- `src/build/spoil1.itest.ts` (server, test server 1, 2026-12-15): a block of 96 cobblestone, given mode,
  no chest near, the inventory full of dirt 1,152, sand 640 and gravel 256 (3 free). Knob off: not
  built, "No chest near held: cobblestone 96". On: a chest given and set beside the bot, dirt 1,088 and
  sand 640 put away, 30 free, built in 6 s.
- `npm run typecheck`, `npm test` (as in peace1).

No eval with a model: the case needs a settlement in given mode.

## Open

- Not seen in a game or with the planner's packages. In survival (no given mode) a store is set only
  from a chest the bot carries; it crafts none.
- The no-room words were not put to the model.
- In the server test the gravel stayed in the inventory: the store's 27 slots took dirt 1,088 and sand
  640 (17 and 10 stacks) and were full, and with 30 slots free then no further store was wanted (a
  store is set only below `STORE_SET_BELOW`). At the next want a further chest is set beside the full
  one (one store a site), where the game may join the two into a double chest: not seen.
