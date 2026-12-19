# Round pool1: the pool past 9 servers, view distance 10, a 2.5 GiB heap

Branch `rework/phase-pool1` from the line `c5905ec6`. Worktree `.worktrees/pool1` (`node_modules` a junction).
Code only: no server, container, lock or RCON was touched. What was read of Docker (`docker ps`, `docker stats`,
`docker info`, `docker logs`, and the containers' `memory.stat` in the `docker-desktop` distribution) only reads.

**The owner's word** (2026-11-29): "view distance to 10, more ram to 44gb and adjust the server heap accordingly too,
and then raise the servers so that it's used to the full, port scheme up and a docker restart with a correct hand-over of
the rounds, so that the ones begun can carry on afterwards". The coordinator's brief: the code's
limit 16 (12 at the switch, more when the queues need them), the heap about 2.5 GB.

**In short.** Servers 1 to 9 keep their ports; servers 10 to 16 are on a second range, game 25600 + n and RCON
25700 + n. `MAX_SERVERS` is 16. Every literal 1 to 9 of the supervisor, the forwarder's list, the shards and the eval's
probe take the pool's functions now. compose.yaml: `VIEW_DISTANCE` 10, `MEMORY` 2560M. The memory check counts
3.8 GiB a server (the heap and 1.3 GiB of the JVM's own, measured), so **a 44 GB VM holds 10 such servers by the
check, not 12**: see section 3 before the switch.

## 1. The port scheme

| Servers | Game port | RCON port | Examples |
| --- | --- | --- | --- |
| 1 to 9 | 25565 + n - 1 | 25575 + n - 1 | 1: 25565/25575, 9: 25573/25583 (as always) |
| 10 to 16 | 25600 + n | 25700 + n | 10: 25610/25710, 12: 25612/25712, 16: 25616/25716 |

- Servers 1 to 9 exactly as before: the lock files, the agents' memory directories (`127.0.0.1-25565`), the run
  statistics and the dashboard's labels hang on those ports.
- The second range is the coordinator's proposal, kept: on 2026-11-29 nothing on the PC listened between 25500 and
  25800 but the pool; Windows' excluded TCP ranges were 50000-50059 and 54417-56135, its dynamic range starts at 49152
  (Hyper-V's reservations come from there), so 256xx and 257xx stay clear across restarts; no compose file of this
  repository, of the pipeline's old checkout or of the Fabric mod names a port in 25600 to 25799; the project's own
  other ports are 8766 to 8780. The two bases are 100 apart, so the range holds servers up to 99 without a change.
- `pool.ts`: `poolServer`, `serverForGamePort` (both ranges, the round trip pinned), `serverForProject` (two-digit
  projects, no leading zero), and for the callers `isPoolNumber`, `poolNumbers`, `plainPoolNumber` (a number written
  plainly, for paths and container variables) and `POOL_NUMBER_PATTERN` (the lock jobs' texts).
- The box's forwarder listens on both ports of all 16 places (32 rules and the build planner's). It knows them from
  its image's copy of `pool.ts`: the image must be built again at the switch.

## 2. View distance 10

compose.yaml `VIEW_DISTANCE: "10"` (12 since 2026-11-25): the bot's client asks 12, the server sends 10, so it sees
160 blocks in the overworld and 80 in the Nether's fog (12 gave 192 and 96).

- The body reads the server's view distance at run time (`bot.game.serverViewDistance`: `sight.ts` renderDistance and
  viewDistance, `perception.ts`), and every look's cap (96 in fortressSight, fortressSearch, pearlHunt; 64 in obsidian)
  is a "most" taken with `Math.min` of it: nothing in the body states 12, nothing changed there.
- Model-facing text: the packs say the Nether's fog hides "all beyond about 80" (`packs/nether.md`), the reference
  `mc.nearestLand({ maxDistance = 160 })`: both were written at 10 and match it again. Nothing changed.
- `netherLook10f.itest.ts`, the "entry" case: z10a-s5's fortress lies 82 to 95 off the entry, in sight only at 12 (96),
  where the case was measured. Its asserts of the recognition and the gaze now hold only when the fog reaches 96; the
  look round is asserted always, and the fog is in the case's log line. Not run (no server for this round).
- Comments brought to the setting: compose.yaml's, `netherLook.ts`'s header (the pool is at 10 again), the 10f itest's,
  `fakeDocker.ts`'s, and `remake.test.ts`, whose cases are now the switch's own: containers made with 12, compose.yaml 10.
- What it means for play: z10a-s5's case (a fortress 82 to 95 off the arrival) is out of sight from the entry again;
  the bot sees it once it comes within 80. Server tests measured since 2026-11-25 ran at 12; one more that may lean on
  it is `walkLegs11t.itest.ts` siteH (a walk to 168 off, past 160). Neither was run.

## 3. The heap and the memory check

Measured on 2026-11-29, the nine Fabric servers with `MEMORY 2G`, 2 to 18 h up:

| | |
| --- | --- |
| Docker's VM | MemTotal 31.04 GiB (no `.wslconfig`: WSL's default, half the PC's 63.4 GiB), MemAvailable 2.30 GiB |
| one server | 2.74 to 3.29 GiB (`docker stats`; mean 3.03), all of it anonymous memory (`memory.stat`: file pages under 25 MB) |
| above the 2 GiB heap | 0.74 to 1.29 GiB, mean 1.04 (metaspace, code, the collector's tables, threads, Netty's buffers) |
| nine servers | 27.3 GiB; the box and its dashboard 0.33 GiB; the VM's own beside the containers 1.1 GiB |
| out of heap | servers 1 and 2, on 2026-11-28 (each in its log), `Java heap space` in fastutil's `Long2ObjectOpenHashMap.clone` (the chunk map's copy) while tests sent bots to far spots; both restarted minutes later |

The old figure, 2.8 GiB a server, was the vanilla server's (2.77 GiB after two days); Fabric's servers hold about
0.5 GiB more, and the check let 10 servers into a VM where 9 left 2.3 GiB.

New figures (`pool.ts`): `SERVER_HEAP_BYTES` 2.5 GiB (compose.yaml's `MEMORY "2560M"`; a unit test reads compose.yaml
and fails when the two differ), `SERVER_NATIVE_BYTES` 1.3 GiB (the measured high), `SERVER_MEMORY_BYTES` 3.8 GiB,
`DOCKER_HEADROOM_BYTES` 1.5 GiB as before (the VM's own 1.1 and the box's 0.3 measured). The messages of servers:up,
servers:status and the supervisor say the figures from the constants; the Control page says the supervisor's
`serverBytes` instead of a fixed 2.8.

What fits (a VM's MemTotal is about 2 % under its `.wslconfig` figure, as 31.04 is of 31.69; WSL reads "GB" as GiB,
an estimate until `npm run servers:status` prints the real figure after the restart):

| `.wslconfig` memory | MemTotal, about | servers of 3.8 GiB by the check | 12 need |
| --- | --- | --- | --- |
| (none, today) | 31.0 GiB | 7 | 47.1 GiB |
| 44GB | 43.1 GiB | **10** | 47.1 GiB |
| 48GB | 47.0 GiB | 11 | 47.1 GiB |
| 49GB | 48.0 GiB | 12 | 47.1 GiB |

So the owner's three numbers do not go together: 12 servers with a 2.5 GiB heap need about 47 GiB in Docker; 44 GB
holds 10 of them. At the mean use (3.54 GiB) 12 would still be 42.5 GiB beside the VM's own 1.4, over the VM. The
ways, for the owner's decision (none is taken here):

1. `memory=49GB`: 12 servers at 2.5 GiB; Windows keeps about 14 GiB for itself and the agents' processes.
2. `memory=44GB` and 10 servers at 2.5 GiB (one more than today, with the bigger heap).
3. `memory=44GB`, 12 servers and a smaller heap: 2G (as now: 3.3 GiB each, 12 fit, 41.1 GiB) or 2304M (3.55 GiB, 11
   fit). View distance 10 loads 441 chunks round a player against 12's 625 (29 % fewer), which is what ran out at 2G.
   A heap change is compose.yaml's `MEMORY` and `SERVER_HEAP_BYTES` together (the test keeps them so), and the figures
   the tests pin in pool.test.ts, servers.test.ts, supervisor.test.ts and review.test.ts.

Not done, not measured: the JVMs see the PC's 24 CPUs (the containers have no CPU limit) and size their collector's and
compiler's threads and glibc's malloc arenas for them, which is likely much of the 1 to 1.3 GiB above the heap; a CPU
limit per server or `MALLOC_ARENA_MAX` might shrink it.

## 4. Files

- `src/server/pool.ts`: the scheme, `MAX_SERVERS` 16, the helpers, the memory figures, `memoryRule`.
- `compose.yaml`: `VIEW_DISTANCE` 10, `MEMORY` 2560M, their comments.
- `src/server/servers.ts`, `src/supervisor/supervisor.ts`: the memory messages from the constants; the supervisor's
  state has `docker.serverBytes`, loops over `poolNumbers()`, `RESET_JOB` by the pattern.
- `src/supervisor/`: `activity.ts`, `boxControl.ts`, `cli.ts`, `http.ts`, `programs.ts` (also test:shards' file line),
  `rconLock.ts` (`SUPERVISOR_JOB`), `recordingKeeper.ts`, `runs.ts` (`MC_SERVER=` of a box run, the lock list, the
  clear), `settings.ts` (`serverNumber`), `types.ts`: no literal 1 to 9 left.
- `src/container/portForward.ts`, `src/eval/cli.ts`, `src/server/testShards.ts`, `src/control/registry.ts`,
  `src/control/types.ts`: the pool's functions.
- `pipeline/ui/src/supervisor/ControlPage.svelte`, `OverviewControl.svelte`: "of N up" from the pool's list, the
  figure from `serverBytes`, a server in the address any number the pool lists (the UI imports nothing of
  `src/server`: the image's UI stage copies only overlay, stats, control and supervisor).
- `src/body/netherLook10f.itest.ts`, `src/body/netherLook.ts`, `src/server/fakeDocker.ts`: section 2.
- Docs: `AGENTS.md` (section 4's commands and port table), `.env.example` (`MC_SERVER`), `docs/docker.md`.
- Tests: `src/server/pool.test.ts` (the scheme, the round trip, the numbers, the memory, compose.yaml's heap),
  `src/supervisor/pool1.test.ts` (the lock jobs, the checks and test:shards' line on servers 10 to 16), and the
  tests that pinned 9 or the old figures: `servers.test.ts`, `portForward.test.ts`, `supervisor.test.ts`,
  `review.test.ts`, `remake.test.ts`, `settings.test.ts`, `http.test.ts`, `runs.test.ts`, `runsHttp.test.ts`,
  `programs.test.ts`, `boxControl.test.ts`, `activityHttp.test.ts`, `runDescription.test.ts`, `stage6Http.test.ts`,
  `stage7Http.test.ts`, and the state fakes of `front`, `pairing`, `pairingReview`, `presetStart`, `thirdReview`.

Checks run: `npm run typecheck` clean; the unit tests with `--test-concurrency=4`, 2955 tests, 2953 passed, 0 failed,
2 skipped (as on the line); the dashboard (`pipeline/ui`: `npm ci`, `npm run check` 0 errors, `npm run build`). No
server test: nothing of this round may touch the servers.

## 5. The switch

The code must be on the line first: compose.yaml is read from the checkout whose code runs `servers:up` (the main
checkout), and the box's image is built from it.

1. Merge `rework/phase-pool1` into the line; the main checkout on it.
2. Rounds paused, every lock free (`npm run servers:status`), the box's runs ended; the supervisor stopped.
3. `.wslconfig` (`%USERPROFILE%\.wslconfig`, absent today):
   ```ini
   [wsl2]
   memory=44GB
   ```
   (or the figure section 3 leads to). Quit Docker Desktop, `wsl --shutdown`, start Docker Desktop.
   `npm run servers:status` then says Docker's size and how many servers fit.
4. The servers: `npm run servers:up -- <count>` from the main checkout, **not `docker start`**. A stopped container is
   made again by compose with today's compose.yaml (view distance 12 to 10, heap 2G to 2560M; its world stays);
   `docker start` would bring back the old one. Servers 10 to 12 are new: the first start downloads the server and
   the mods, and their worlds (`server-data-10` to `-12`) come from the seed. The count is refused when it does not
   fit (section 3). More servers later, up to 16: `servers:up` with a bigger count, no code.
5. The box: `npm run box:up` from the main checkout (with the box stopped it builds the image and starts it; a box
   that runs is left as it is, then `npm run box:down` first). Not `docker start voxelborne-box`: the old image's
   forwarder knows only servers 1 to 9.
6. The supervisor: started again from the main checkout (it lists 16 places, takes 10 to 16).
7. The rounds: code older than this round knows 9 servers (`MC_SERVER=10` is refused by its `parseServerNumber`, its
   eval and shards never look past 9). A round on servers 1 to 9 goes on as it was; a round given server 10 or up
   needs the line with pool1 merged into its branch first. Agents' memory for the new servers starts empty
   (`127.0.0.1-25610` and so on).

## The coordinator's review and the owner's choice (2026-11-29)

On a trial merge of `3ae53a90` with the line `8901f0fb`: tsc clean. Units 2962, 2958 pass, 2 fail, both timing tests under load: the cosmetics look and 6g's presenter. 13b's veinFloor13b ways also showed a ✖ line. All three pass alone on the line. No server test, since nothing here touches a running server.

The owner chose `memory=46GB` in `.wslconfig` and 11 servers at the 2.5 GB heap. Per server that is 3.8 GiB, with Windows keeping about 17 GB.

Merged into rework/phase-4; the switch follows (section 5).
