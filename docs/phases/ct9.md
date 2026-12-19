# Round ct9: an invalid block state never leaves the drafter

Branch `claude/town-roads-states-49c132`, on top of ct8. The owner: "with the invalid states there
must be no error either; that should really be handled by a validator that checks the llm
answers". Not pushed.

## 1. The case

The harvest hall of the town run (`ct6.md`, section 1): a draft placed `oak_planks` with
`"states": {"half": "lower"}`, the schematic carried `minecraft:oak_planks[half=lower]`, and the
server refused that cell ("does not have property 'half'") for half an hour, builder after
builder. ct6 made the builder drop such a property (`src/build/diff.ts` `holdable`). That is the
net; the state should not have been in the file.

## 2. The cause

The drafter had no way to know. By its own rule it holds no data of the game: block ids and
states pass through as written (`pipeline/AGENTS.md`, rule 11, "no finite block/state
vocabulary"). The validator checked the shape of a `place` cell's `states` and nothing else, the
resolver's first pass is still called `_drop_impossible_states` and only sorted them, and the
palette entry was formatted from whatever arrived.

## 3. The change

**Which block data: a table generated from `minecraft-data` for 1.21.11**, not the request's
palette. The palette of a request holds the blocks that happen to stand in the captured box, with
the states they happen to have: it cannot say that planks have no `half`. The table is 45 KB, 1,166
blocks over 115 distinct sets of properties.

| File | What |
| --- | --- |
| `src/build/blockStatesExport.ts` | Writes the table as a Python module from the minecraft-data the builder itself reads (`npx tsx src/build/blockStatesExport.ts`). `blockStatesExport.test.ts` fails when the checked-in module is not what it writes. |
| `pipeline/src/building_inference/draft/block_state_table.py` | The table (generated). |
| `pipeline/src/building_inference/draft/block_table.py` | `settle_states(block, states)`: the states as the block can hold them, and what was changed. A property the block does not have: taken off. The same half under its other name: rewritten (`lower`/`bottom`, `upper`/`top`), and `half` on a slab is its `type`. A value the property does not take: named with the values it does take. A block the table does not know (another namespace, a later version): every state kept. |
| `draft/dsl.py` | The validator settles the hints of every `place` cell. Taken off or rewritten: noted in `DraftDsl.state_notes`, no repair. A value the property does not take (`facing=up` on a ladder): a validation error on the first reply, so the one repair says what was meant; in the repair's reply it is taken off (`mend_states`), where the other way out was to drop the whole `place` op. |
| `draft/state_resolver.py` | The first pass does what its name says, on whatever the rasterizer produced, and counts it in the report ("draft states: 2x half=lower taken off ..."). |
| `draft/backend.py` | Every cell the draft writes is settled once more as its palette entry is formatted: no later pass can put a state back. A line there is a warning, since it names a pass that wrote a state its block cannot hold. |
| `draft/service.py` | Logs what the validator mended ("draft states, mended by the validator: ..."). |

Rule 11 of `pipeline/AGENTS.md` is rewritten for it: still no list of blocks a draft may use and
no substitution; the one table is of states, and a block it does not list is not judged.

The table is of the version the servers run and is applied whatever a request's data version
says: `validate_draft` does not know the version, and a block keeps its properties from version
to version with very few exceptions.

**The planner** checks no state and refuses none; a draft the validator mends is a draft like any
other to it. Nothing to change there.

## 4. "expected 3-12 roles, got 13"

One plot of the run failed for good with that after its one repair; retried by hand it was valid.
In the run's `inference.log`, 8 of the 25 repair calls were for 13 to 15 palette roles: a whole
second draft each (about 25 s and 3,500 tokens out), for a limit nothing downstream needs.

Neither a second repair nor an automatic retry: both pay for another whole draft to get a count
right that harms nothing. Changed instead: the prompt still asks for at most 12
(`MAX_ROLES`, its text and the cached prefix untouched), and the validator takes up to 16
(`MAX_ROLES_TAKEN`). More than that still goes to the repair, with the same message. It is one
constant; setting it to 12 gives the old rule back.

Seen in the same log and not changed: 11 of the 25 repairs were a block id written where a role
belongs (`"block": "minecraft:oak_door"` in a `place` cell). The repair mended every one but one,
whose op was dropped.

## 5. Tests

- `pipeline/tests/test_block_table.py` (13 new): the run's case (`half=lower` off planks), a
  stair's `half=lower` read as `bottom` with its facing kept, a valid state left as it is, a value
  the property does not take, `half` on a slab, an unknown block; the validator's notes and the
  rasterized result, the repair path (and a repair that says the same again: the value goes, the
  op stays), a mended draft with one provider call, 13 to 16 roles taken and 17 refused; the
  resolver's first pass; and the run's draft through the whole backend down to the `.schem`,
  every palette entry of which its block can hold.
- `src/build/blockStatesExport.test.ts` (2 new): the checked-in table is what minecraft-data says.
- The drafter's and the service's test files (`test_block_table`, `test_draft`,
  `test_draft_backend`, `test_block_policy`, `test_placement_rules`, `test_api`): 138 passed.

## 6. Open

- Not measured against the real model: how often a first reply now goes to the repair for a value
  its block does not take. In the run's log no draft was repaired or failed for a state.
- A block renamed since (`grass`, `chain`) is not in the table under its old name and passes
  untouched, as before; the builder's `current()` knows the new name.
- The `/v1` capabilities say nothing of the table's version.
