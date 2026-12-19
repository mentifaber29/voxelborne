# Round ct8: where two roads meet, neither undoes the other

Branch `claude/town-roads-states-49c132`, on top of ct7. The owner: "where two paths cross there
must be no error; if need be, one of the two blocks simply wins". Not pushed.

## 1. The case

The living quarter of the town run (`plan_c420a0d59a1febbd`), cell (361, 66, -1048):

- `road-gaestehaus-bankhaus`, a lane, has its band there at y 66: gravel in its package.
- `main-street-markt`, planned after it, has a band column there at y 65: air in its package (the
  headroom over its surface). Gravel is natural ground to the paver's headroom check, so the
  street was paved, not refused as in ct7's case.

The street's package stayed at "1 cell left" for half an hour. When the plan ended, the planner's
data shows the two acceptance packages take turns: the lane's "1 placed", then the street's
"1 dug". w23 had the same at a junction of the village (one road's acceptance removed two gravel
blocks of another).

## 2. Who set the gravel again during the build

The lane's builder. From the traces (`runs/2026-12-01_agent_Leo.jsonl`, `..._Marie.jsonl`;
the two clocks are 96.4 s apart):

| Leo (builds the street's package) | Marie (built the lane, no build running) |
| --- | --- |
| `dug_remote` 361,66,-1048, was gravel | `built_dug_through` 361,66,-1048, `pathfinder: false` |
| | 3.0 s later: `built_restored`, `paid: false`, `ok: true` |
| 11.9 s later: `dug_remote`, was gravel again | `built_dug_through`, 3.0 s later `built_restored` |
| the same twice more (184 s and 481 s later) | the same twice more |

`BuiltGuard` (`src/build/passThrough.ts`) keeps every block of the builds its bot finished and
puts back one that turns to air "whoever dug it", unless its own bot's build is running. Marie
stood forty blocks off; her guard took Leo's dig for a block dug through, waited its three
seconds and set the gravel again by command, without the item (`paid: false`). With nobody of
that process near, the cell held, which is why clearing it by hand worked.

## 3. The change

- **The planner** (ct7's change, which is this round's too): each column two roads share is the
  earlier road's alone (`pave(yield_to=...)`), so no cell is in two roads' packages. The street's
  package no longer names (361, 66, -1048); the lane's gravel there is what stands and what both
  acceptances find.
- **The guard** (`src/build/passThrough.ts`): only a dig the bot itself can have made is one it
  dug through. A built block that goes further than `OWN_DIG_REACH` (6 blocks) from the bot's eyes
  is another's work: it stays as they left it, the guard forgets the cell and the trace says
  `built_taken_afar`. This is the net for what the planner's order does not cover (a building's
  package over a road's cell, a later revision of a plan).

What changes with it: a block of a finished build that another bot's walk digs through, far from
the builder, is no longer set again by the builder's guard (it was, when the builder's chunk held
the cell). The walker's own guard knows only its own builds. Such a hole is the acceptance
round's to close (w17), as it was whenever the builder was out of sight.

## 4. Tests

- `pipeline/tests/test_planner_packages.py`
  `test_two_roads_that_cross_at_different_heights_name_no_cell_twice_and_both_stay_accepted`: a
  lane between two huts and a street across it one block up, through the orchestrator with agents
  as the world. Both road packages end `built`, no cell is in both, and each acceptance package,
  taken in either order and once more, changes 0 cells; both plots read "accepted ...: 0 set
  right". With `yield_to` taken out it fails at "no cell is in both roads' packages".
- `src/build/passThrough.test.ts` (new, 2): the run's cell with the builder forty blocks off (no
  command sent, `built_taken_afar`); a block the bot itself dug through and stepped past is put
  back as before.

`npm run typecheck` clean. The planner's package tests: 19 passed.

## 5. Open

- The guards of one team do not know each other's builds: a bot that digs through a house
  another bot built restores nothing. Not new.
- `src/build/remote.itest.ts` (a server test of the guard with the hands from afar) was not run:
  no server test beside the town's world.
