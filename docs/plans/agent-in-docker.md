# Plan: the agent in a Docker container

Status: built on 2026-11-24, see [docs/docker.md](../docker.md) (how to use it, what it shares, what was
measured and checked). What was built, against the list below:

- 1, 2, 3, 4: `docker/agent.Dockerfile`, `compose.agent.yaml` (a project of its own, not an entry in
  `compose.yaml`: the pool's servers are started from that file, and nothing of the box may touch them),
  the volumes, the hardening. Differences to the plan: `.env` is mounted as a file instead of `env_file`
  (as variables of the process, `.env`'s ports would win over `MC_SERVER`, src/server/pool.ts), and the
  agent keeps `MC_HOST=127.0.0.1`: a port forwarder in the box (`src/container/portForward.ts`) passes the
  pool's ports on to the PC, so lock names, the world's memory directory and every label stay as they
  are. Two files of the agent were changed: the run statistics' store appends under its lock, because an
  append is not kept whole on a directory shared into Docker Desktop (src/stats/store.ts), and the shared
  files' lock names its machine, so that the PC and the box no longer take each other's lock for a dead
  process's (src/brain/memory/files.ts).
- 5: one container per command (`npm run box -- ...`), all in one network and process namespace, so the
  dashboards list each other and a lock's holder can be checked, as on one PC.
- 6: not done. `npm run box -- ...` works from a checkout and from a snapshot; `lockrun.ts` and the
  snapshot runs still start processes on the PC.
- 7 (`isolated-vm`), the egress allowlist and the key proxy: not done.
- Checked on server 9: an eval scenario and `npm run agent` from the box, the dashboard with them, the
  `look` images; and the PC and the box writing one ledger and one statistics file at once. Open: the
  same scenario on the PC beside it, two agents on one board, Linux. Runs on the PC from snapshots older
  than the lock's change still judge locks the old way (docs/docker.md, "Differences to know").

The plan as it was written:

Goal: the agent process (brain + body, `npm run agent`, eval runs, the
control dashboard) runs in a container, so that the model's programs (JavaScript run in `node:vm`, `src/body/program.ts`)
stay away from the host even if they ever broke out of the sandbox. Behaviour in the game does not change: the agent is a
Node process that talks to the Minecraft servers over the network, in a container as on the host.

## Why

- Today only the Minecraft servers run in Docker (`compose.yaml`); the agent runs directly on Windows.
- The model's code runs in a `node:vm` context with an empty global object: no `require`, `process`, files, network or
  timers, all crossing as JSON text, `eval`/`new Function` off (`codeGeneration: { strings: false, wasm: false }`), time
  limits. Good against an accidental mess, but Node says `vm` is no security boundary. A container makes a break-out
  land in the container, not on the PC. Relevant above all once other players can write chat or signs the model reads
  (prompt injection).

## What to build

1. **Dockerfile for the agent** (e.g. `docker/agent.Dockerfile`)
   - `node:26-bookworm-slim` (Node 26, as on the PC).
   - `npm ci` (dependencies are pure JS: mineflayer, mineflayer-pathfinder, openai, vec3, dotenv; check the view
     renderer of 5g `src/body/view.ts` for native needs; install what it needs, if any).
   - The dashboard page: `npm ci && npm run build` in `pipeline/ui` at image build time.
   - Run as a non-root user; `WORKDIR /app`; the code copied in (or a read-only bind mount of the checkout for
     development).
2. **compose.yaml entry `agent`** (or a separate `compose.agent.yaml`)
   - Same network as the `mc` services.
   - `MC_HOST` / `RCON_HOST` set to the server's service name (both are read in `src/eval/config.ts`; default
     `127.0.0.1` stays for the host); `MC_SERVER` picks the pool server as now. Check every place that builds
     `127.0.0.1` itself (the pool, lockrun, the pipeline's planner URL `PIPELINE_PLANNER_URL`).
   - `env_file: .env` for the model keys (never baked into the image).
   - Ports: `127.0.0.1:8770:8770` for the dashboard (`CONTROL_PORT`), only on localhost.
3. **Volumes (what must outlive a container)**
   - The world memory and profiles (`knowledge.md`, `profile.md`, the team's `board.json` in the world folder).
   - `~/.cache/voxelborne/` → at least `run-stats.jsonl` (`RUN_STATS_FILE`), `locks/` (server locks, shared with
     the coordinator's tools on the host), `control/` (`CONTROL_REGISTRY_DIR`).
   - `runs/` (eval traces).
   - Everything else read-only.
4. **Hardening of the container**
   - `user:` non-root, `read_only: true` with `tmpfs` for `/tmp`, `cap_drop: [ALL]`, `security_opt: [no-new-privileges:true]`.
   - Never mount the Docker socket; no `privileged`.
   - Network: only the Minecraft network and outbound HTTPS to the model API (an egress allowlist if wanted).
   - Known rest: code that broke out of `vm` could read the API key inside the container. If that matters, a small
     proxy container for the model calls holds the key instead.
5. **Several agents**
   - One process with several bots (`--bot A --bot B`, `--multiagent`): one container covers all.
   - Agents in separate processes (`BRAIN_TEAM`): one container each from the same image, sharing the world folder
     (board, memory) as one volume.
6. **The coordinator's tools**
   - `tools/coordinator/lockrun.ts`, the snapshot runs (`git archive` + `start-run.sh`) and `npm run eval` would start
     a container per run (`docker compose run --rm agent npm run eval -- ...`) instead of a host process; the locks
     stay files in the shared `locks/` volume, so host jobs and container jobs see each other.
   - Itests (server tests) can stay on the host or move too; decide when doing it.
7. **Optional, stronger isolation of the programs themselves**: `isolated-vm` instead of `node:vm` (a real V8
   isolate with its own heap limit). More work in `program.ts`; only if the container is not enough.

## Checks when doing it

- `npm run agent` in the container on one pool server: joins, plans, runs programs, the dashboard on localhost:8770.
- One short eval scenario in the container and the same on the host: same outcome class, trace and run-stats record
  written to the volumes.
- The view images (5g `look`) render in the container.
- A program trying `require`, `process`, `fetch`, `globalThis.constructor` gets nothing (a unit test exists for the
  sandbox; add one run inside the container).
- Two agents in two containers see the same board.

## Effort

About half a day to a day, most of it the image (native bits for the renderer, the UI build) and the coordinator's
run tooling. No change to the agent's behaviour.
