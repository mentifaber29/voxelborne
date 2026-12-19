# Round ct5: a town with the build aids — one command line for the site managers, and the stores

Branch `rework/phase-4`, on top of the merge of ct1 to ct4 (`02b07cf0`). The owner, 2026-12-01: a
test run of the districts that tests the mechanics and not the buildings' quality or the gathering:
four site managers with three builders each, a town of four districts with ten buildings each in a
new world, the build mode on assist ("place blocks within a radius of 40 ... all materials should
stand ready in chests"), the drafter on the cheap model. Not pushed.

## 1. What the run needed that was not there

1. **Four processes that send commands to one server.** A site manager is a process
   (`src/brain/town/managers.ts`). With `MC_VANILLA=build-assist` each of them sends commands: every
   cell placed from afar is a `clear` and a `setblock` (`src/build/remoteHands.ts`), what no chest
   holds a `give`. `sharedChannel` (`src/build/stateSetter.ts`) keeps one RCON connection per
   process because vanilla RCON has one reply buffer for all connections; ct3 made the processes
   several. Measured on pool server 7, three clients at once, 60 commands each
   (`scoreboard players set`, the reply names its number): **77 of 180 replies wrong** (empty, or
   another client's). A `clear` that reads no "Removed" is a missing item to the hands.
2. **Materials in chests for buildings nobody knows beforehand.** ct4's run had the test drafter's
   hut, so its script filled four chests a district with what a hut takes. The real drafter's
   buildings come one by one while the district is built.

## 2. What was changed

| File | What |
| --- | --- |
| `src/server/rconRelay.ts` | A small RCON server on 127.0.0.1 that holds the one connection to the Minecraft server and sends every client's command over it, one at a time. Same password, a wrong one refused as the server refuses it; a connection the server closed is opened once more. Also a CLI: `npx tsx src/server/rconRelay.ts --server <n> --port <port>`. |
| `src/build/stateSetter.ts`, `.env.example` | `BUILD_RCON_PORT`: the build aids' commands of this process go to the relay at that port instead of the server's own RCON. A manager's child processes inherit it. |
| `src/brain/town/townSide.ts` | What stands beside such a run: it holds the relay, and it fills the stores over the same connection. Once a district is planned, two chests near its middle (tools, food, dirt, cobblestone, sand, gravel). Once a building's or a road's work package is handed out, its schematic's bill in chests beside its site: inside the district, two blocks off every plot, two off every road cell, off every package's box, every second column, no further than 12 blocks from the package's box (the supply looks 24 round the build). `--day` holds the day and the weather. What it stored is in `stores.json` of its folder, so a second start goes on. |

`BUILD_SUPPLY=given` stays on in the run as the net: a chest that came after the builder asked, or
that holds too little, is made up by command. The chests are used first.

## 3. Tests

- `src/server/rconRelay.test.ts`: three clients with twenty commands each at once against a server
  with one buffer: one connection, never two commands in flight, every reply its own; a wrong
  password; a closed connection; `BUILD_RCON_PORT`.
- `src/brain/town/townSide.test.ts`: where a chest may stand, which cells are nearest, a bill as slots.
- On pool server 7 through the relay: the same three clients, **0 of 180 wrong**, 91 ms for all.
- `npm run typecheck` clean; `npm test` 3,131 tests, the three known `src/supervisor` failures.

## 4. The run (2026-12-01, pool server 7)

A new pool server with its own world (`runs/_mkserver.ts`, seed `voxelborne-town-1`, 24 players).
Its spawn lay at a frozen sea between mountains; a dry plain was found by `locate biome` on a grid
and by reading heights by command (256 by 160 blocks, heights 63 to 76), and the world spawn set
there: (400, 66, -1050).

Started from the clean worktree at `e0e6b949`:

```
npx tsx src/brain/town/townSide.ts --server 7 --port 25981 --planner http://127.0.0.1:8768 --day
MC_SERVER=7 npm run -s agent -- --bot MrBob --add "Build a town in four districts here, its heart at x 400, z -1050: ... Use 4 site managers; each site manager builds its district with 3 builders. No material has to be gathered: ..."
MC_PERCEPTION=vanilla MC_VANILLA=build-assist BUILD_PLACE=remote BUILD_PLACE_RADIUS=40 BUILD_SUPPLY=given BUILD_RCON_PORT=25981 \
  BRAIN_MULTIAGENT=on BRAIN_MAX_AGENTS=4 BRAIN_MAX_PROCESSES=1 BRAIN_MAX_SPAWNS_PER_TASK=8 BRAIN_TOWN_MANAGERS=4 \
  BRAIN_TOWN_MANAGER_NAMES=Emma,Leo,Kate BRAIN_AGENT_NAMES=Sara,Anna,Jack,Simon,Laura,Peter,Marie,Tom,Nina,Paul,Lena,Finn \
  BRAIN_PLANNER_MODEL=gpt-6.2-sol BRAIN_CHAT=on PIPELINE_DRAFT_MODEL=gpt-6-luna PIPELINE_PLANNER_MAX_PARALLEL_BUILDS=16 \
  npm run up -- --server 7 -- --bot MrBob
```

Models: the agents and the router `gpt-6-luna`, the planning step of a split and the planner's own
calls (the town, each district's composition) `gpt-6.2-sol`, the drafter `gpt-6-luna` (the owner:
the run tests the mechanics). Sixteen profiles in the world's memory give every bot its manner.

What the first eight minutes showed:

| | |
| --- | --- |
| The town | planned 3 minutes after the start (two of them MrBob's way out of a cave, see below): 4 districts of 67 by 67 blocks, the market in the middle, craft east, farmers south, living west; the ground was told (no note) |
| The managers | Emma, Leo and Kate started by MrBob as processes, each took a district within 15 s and planned it within 80 s (compositions by `gpt-6.2-sol`) |
| The drafter | `gpt-6-luna`: about 25 s and 3,500 tokens out a building, cache hit rate 80 %; six at once (the `/v1` service's own limit); one building in five needed its one repair |
| Placing from afar | every package through the relay; a foundation of 95 cells in 5 s, the first buildings (485 to 546 cells) in 21 to 36 s each, every cell as wanted |
| Materials | the first three buildings had no ground for a chest (section 5, mended in the run); since then each building's bill stands in a chest beside its site; of the first 2,412 items the builds took, 1,703 came out of chests and 709 by command, none lacked |
| Memory | pressure normal with eleven players; Docker Desktop was started anew before the run (its machine held 16 GB from earlier servers, with one server up) |

After forty minutes: 38 of the 39 buildings the planner planned, 39 foundations and 29
roads built, the craft quarter built and accepted (19 acceptance packages), the other three
districts at 19 of 21, 19 of 20 and 10 of 21 plots; 57,000 commands through the relay; the memory
pressure normal throughout. What kept the town from ending, and what was mended for it, is round
ct6 ([`ct6.md`](ct6.md)).

## 5. Found in the run

1. **No ground for chests in a dense district.** A district of ten buildings is 67 blocks a side
   (21 by 21 a building, its ways included). With seven blocks asked free round every plot, three of
   the first four buildings found no column for a chest within reach. A foundation's box is the plot
   and one block, and further out the planner takes a block that is not terrain as it stands
   (`terraform.py`, "foreign"): two blocks off a plot is enough. A foundation gets no chest any
   more (a stack of dirt each took the ground the buildings' chests need). Changed in the run
   (`e637bbb9`); the side process was down for six seconds.
2. **A relay that is gone is asked hundreds of times.** In those six seconds one builder's trace
   has 909 `state_set_reconnect` lines: a command that fails is sent once more at once, and the
   hands try the cell again without a pause. One foundation ended with its digs refused and was
   handed out again; no other build failed of it. Not changed.
3. **The world spawn did not outlive a `docker stop`.** Set by command, answered, and gone after the
   container's restart ten minutes later: the first manager joined at the old spawn, in a cave under
   a frozen shore 1,300 blocks from the town's place, and was brought over by command. `save-all
   flush` after `setworldspawn` keeps it.
4. **The other managers do not know what the owner told the first one.** Their task is the one
   sentence of `managerGoal`: nothing of "three builders each" or of the chests. One took no
   builder at first, one told a builder to stock a chest with wood. The owner's note was sent to all
   managers through the planner's messages (`POST /api/towns/{id}/messages`, from "the town owner").
   A town's task should carry the owner's standing words to every manager.
5. `PIPELINE_MAX_CONCURRENT_JOBS_PER_KEY=16` in the shell did not reach the `/v1` service: the
   planner was told 6 and capped its drafts at 6.

## 6. Open

- The run's end: see ct6.
- The relay is started by hand (or by `townSide.ts`); `npm run up` does not start it.
- The box: a relay in the container beside the managers is the same process there, not tried.
