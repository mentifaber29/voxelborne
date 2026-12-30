# AGENTS.md

The map of this repository, Voxelborne, for coding agents: what the project is, how it is built,
where each thing lives and how changes are made and checked. People start with
[README.md](README.md) and the guide in [guide/](guide/README.md), which says how the project is
used. The Python side has its own file, [pipeline/AGENTS.md](pipeline/AGENTS.md);
read it before changing anything under `pipeline/src` or `pipeline/tests`.

**Setting the project up for a user.** When a user has just cloned the repository and asks to have
it set up, installed or started for the first time ("Make it work"), read the setup skill,
[.agents/skills/setup/SKILL.md](.agents/skills/setup/SKILL.md), and follow it: it looks first and
changes nothing without the user's yes. The rest of this file is for changing the project.

## 1. The project

Voxelborne is an autonomous agent for Minecraft: an LLM plays the game (Java Edition 1.21.11)
through a [Mineflayer](https://github.com/PrismarineJS/mineflayer) bot. A freshly spawned bot gets a task in plain words, up to "Kill the ender dragon", and works on
it with no human input: it plans, writes short JavaScript programs against a library of game
actions, reads what happened and decides the next step. Beyond that one task it takes any task a
player could be given, alone, in a team of agents, or together with players in the game's chat.

- TypeScript on Node.js 22 or newer, run through `tsx` (nothing is compiled to `dist/`).
- The agent plays in what answers at the game port. For a user that is by default a singleplayer
  world of their own, opened to LAN (round lan2); the project's own Minecraft servers run in Docker
  (`compose.yaml`), in offline mode, and are where the evals, the tests and nearly all runs so far
  were made.
- The models are reached over their APIs: OpenAI, Anthropic, Google, OpenRouter, or any server
  that speaks one of their formats.
- The directory `pipeline/` is a second, optional part of the same repository: a Python service
  that drafts buildings with an LLM, a settlement planner, and the Svelte dashboard that the agent
  uses too.

Status (December 2026): alpha, a hobby project. Each stage of the game passes as its own
eval scenario (tools up to diamond, the Nether and blaze rods, ender pearls, the stronghold, the
dragon fight). A whole run from an empty inventory, with no human input, has killed the ender dragon
at least 54 times so far (as of 30 December 2026); in the newest measurement (four Claude models,
eight hours a run) 12 of 24 whole runs finished the game (`guide/benchmarks/`). Building, teams,
sub-agents and chat work and are less tested.

## 2. Architecture

```text
            task in words (CLI, queue, chat, eval scenario)
                               |
  model API  <------>  BRAIN  src/brain            one conversation per task (or per milestone)
                        |  tools: run_program, update_plan, observe, finish, memory, talk, ...
                        v
                       BODY   src/body             one program at a time
                        |  program.ts   node:vm sandbox; every call crosses as JSON
                        |  api.ts       the `mc` library: about 50 actions and looks
                        |  vanilla.ts   reach, sight and look rules of a survival player
                        |  reflexes.ts  reactions that take the body over (flee, fall, lava, ...)
                        v
                    Mineflayer bot  <------>  Minecraft: a world opened to LAN, or a server (Docker)

  around it:  src/eval (scenarios, runner, traces)   src/control (dashboard service)
              src/server (server pool, locks, RCON)  src/container (the agent in Docker)
              src/build + pipeline/ (building)       src/stats, src/overlay, src/supervisor
```

One turn of the brain (`src/brain/loop.ts`, class `Brain`):

1. The model is asked with the conversation so far and the tools.
2. Its tool calls run in order. `run_program` hands code to the body; `update_plan` keeps the plan
   with a checkable `done_when` condition for each step that has one (a plan whose last step has
   none states a `criterion`); `finish` ends the task.
3. The body runs the program in the sandbox. Each `mc.*` call is an action on the bot. Reflexes,
   a death, the standstill watch or the time limit can interrupt it.
4. The result goes back to the model as text: outcome, logs, the events since the program began
   (damage, death, reflex reactions, chat), and a compact observation (`src/brain/render.ts`).
5. Conditions of the plan are checked in code against a world snapshot (`src/core`), not by the
   model's word. When the context grows past a threshold it is compacted into a summary.

Two rules shape the whole design:

- **The model decides, code checks.** An eval run's success is a condition evaluated on the world,
  never a claim of the model, and so is every plan step that has a `done_when`. A task of
  `npm run agent` counts as finished on the model's `finish` with success true; a last step whose
  check never held is written into the journal.
- **Only what a survival player can do.** The bot is never an operator and never uses an operator's
  or a cheat command; the commands every player has, such as a whisper (`/tell`), are a player's
  and the bot uses them. Reach, line of sight and where a block can be clicked are enforced below
  every action (`src/body/vanilla.ts`). Something a player could not do is a bug even when the
  server allows it. Commands over RCON belong to the test harness and to the build aids named in
  section 8.

## 3. Repository map

| Path | What it is |
| --- | --- |
| `src/brain/` | The agent loop and everything the model touches: tools, prompt, plan, memory, compaction, task queue, chat, teams, sub-agents, model clients, knowledge packs. |
| `src/body/` | The bot's body: the sandbox, the `mc` library, perception, player rules, pathing, every game skill and all reflexes. About 2,150 files with their tests, in one flat directory plus `testing/`. |
| `src/core/` | Conditions that code can check (`conditions.ts`) and the world snapshot they run on (`worldState.ts`); the switch for non-player aids (`vanilla.ts`); the task modes (`taskModes.ts`, section 5). |
| `src/eval/` | The eval harness: scenarios, the runner, agent adapters, traces, the arena. |
| `src/server/` | The pool of local Minecraft servers, the per-server lock, the RCON client, the server-test runners. |
| `src/control/` | The control service: live agents over HTTP and Server-Sent Events on 127.0.0.1, settings, the spending budget. It serves the dashboard page. |
| `src/container/` | The agent in a container ("the box"): `npm run box`, the port forwarder. |
| `src/build/` | The building side in TypeScript: schematics, the order a survival player builds in, the executor, the planner's world API. |
| `src/stats/` | One statistics record per eval run, the store, the figures of the dashboard's Runs page; the published benchmark series (bench1: `benchmark.ts` the format, its check and its figures, `benchmarkExport.ts`). |
| `src/overlay/` | The HUD, "what the agent does now" and the chat's last lines (ov3; in the game's font, read from the client jar as the icons are: `gameFont.ts`, ov3b) as a pure function of a trace; the replay; a boss's health bar, read from a recording's packets (`bossBars.ts`, ov6); the overlay laid over a video exported from ReplayMod (`npm run overlay`: `video.ts`, its pure half `videoPlan.ts`, the browser without a window and ffmpeg in `headless.ts`). |
| `src/supervisor/` | An optional process on the host that reaches Docker for the dashboard's Control page (start, stop and reset pool servers, launch runs). |
| `src/up.ts` | `npm run up`: takes what answers at the game port (a singleplayer world opened to LAN, or a server), starts the project's own server when nothing does, then the agent, the dashboard and (building on) the build pipeline together. |
| `packs/` | Knowledge packs: facts and helper programs for kinds of tasks, as Markdown the agent reads on demand. |
| `profiles/` | The personalities the project ships: `<Name>.md` for each named agent and `_default.md` (section 5). |
| `guide/` | The guide for users: one Markdown page per topic, read on GitHub as they are, and the VitePress site made from them (`guide/.vitepress/`, a package of its own). Section 11 has its rules. |
| `pipeline/` | Python: the `/v1` inference service and the settlement planner. `pipeline/ui/`: the Svelte dashboard. |
| `src/cloud/`, `cloud/` | Runs in the cloud, one VM per run: `npm run cloud` (the PC's side, through Google's CLI) and the scripts that run on a VM (`cloud/vm/`); `cloud/run.env.example` is the form of the key file, `cloud/profiles/` three test personalities for `--profiles`. |
| `tools/cloud/` | `watch_batch.py`: watches a batch of runs in the cloud from the PC (section 7). |
| `tools/coordinator/` | `lockrun.ts` (run a command under a server's lock), `gate.mjs` and `cpuprobe.mjs` (wait for an idle machine before a measured run). |
| `docker/`, `compose.yaml`, `compose.agent.yaml` | The server's compose file, the box's compose file and image. |
| `.env.example`, `llm-providers.example.json` | The few settings a start needs set, with their comments (every other one has its default in the code and its row on `guide/reference/settings.md`); the format of own model providers. |
| `.agents/skills/setup/` | The setup skill for a user's coding agent (doc2), in the Agent Skills format: `SKILL.md`, the order and the rules of a first setup, and `scripts/look.mjs`, the look at what a machine has (it changes nothing and prints no key). Its rules are in section 11, under "A change to what a first start needs". |
| `.github/workflows/` | `build.yml` (typecheck and unit tests, started by hand) and `guide.yml` (the guide's site to GitHub Pages; it runs only in a public repository). |
| `LICENSE`, `THIRD_PARTY_NOTICES.md` | MIT; the notices of prismarine-physics and mineflayer-pathfinder, whose code a few files write again. |
| `docs/` | Development records: the rounds' records, plans and the long reference; see section 12. |

Generated or local, never committed: `node_modules/`, `runs/` (traces), `memory/` (the agent's
memory), `server-data*/` (worlds), `.env`, `llm-providers.json`, `structures/`,
`pipeline/.venv`, `pipeline/src/settlement_planner/service/static/` (the built dashboard),
`guide/node_modules/` and the guide's built site (`guide/.vitepress/dist`, `cache`).

## 4. Commands

```bash
npm install
cp .env.example .env            # set a model key; MC_EULA=TRUE too for every server the project starts itself (pool, eval, tests)

npm run server:up               # pool server 1: game port 25565, RCON 127.0.0.1:25575 (npm run up starts it itself when none answers)
npm run servers:up -- 4         # servers 1 to 4 (at most 16); servers:status, servers:down

npm run up                                      # in what answers at the game port: a singleplayer world opened to LAN (lan2) or a server, else the project's own server (up1); the agent in the box with its dashboard (sw2); building on: /v1 and the planner too
npm run up -- --server 2                        # the same at port 25566: a world opened to LAN there, or pool server 2
npm run up -- -- --goal "Obtain a diamond."     # what follows the second -- goes to the agent
npm run agent -- --goal "Obtain a diamond."     # the agent as a process on this PC: only with AGENT_RUNTIME=node (or inside the box)
npm run agent -- --add "Craft a stone sword."   # queue a task; --list, --cancel <n>, --resume
npm run agent -- --bot Alex --bot Sam --owner Ada   # a team in one process
npm run agent -- --bot Emma --beside --goal "..."   # one more agent process on a server an agent holds (a town's site manager)

npm run eval -- --list                          # scenarios and agents
npm run eval -- -s t1-wooden-pickaxe -a brain   # one eval run on a server of its own; -n runs, -p side by side
npm run eval -- -s ... -a script --check        # a check of the harness: no record in the run statistics
MC_SERVER=3 npm run eval -- -s ... -a brain     # the same on pool server 3 as it is (no server made)

npm run box:up                                  # build the image, start the box and its dashboard (npm run up does it itself)
npm run box -- npm run agent -- --goal "..."    # any command above, inside a container

npm run cloud -- run --bots Anna,Leo            # whole runs in the cloud, a VM for each (section 7): setup, image, run, status, start, again, more, fetch, sweep, delete, ssh

npm run typecheck                               # tsc --noEmit
npm test                                        # unit tests, no server
npm run test:body                               # all server tests, on a test server made for the run
npm run test:shards                             # the same, spread over several test servers (--servers <count>)
npm run test:file -- src/body/x.itest.ts        # one or more test files, the same way; --keep leaves the server up
npm run test:servers                            # the test servers that exist; -- clear removes the ones no job holds
npm run stats -- remove <id or label>           # takes a run out of the statistics (-- list shows them)
npm run stats -- export --set <id> [<source>]   # runs into a series of the site's Benchmarks pages (bench1); publishes nothing
npm run overlay -- <video> --trace <run-NN.jsonl> --replay <recording.mcpr>   # the overlay laid over a video exported from ReplayMod: runs/overlay/<name>.mp4 (ov2; needs ffmpeg and Chrome, Chromium or Edge)

cd guide && npm ci && npm run dev               # the guide's site at http://localhost:5273 (npm run build: the dead-link check too)
```

`npm run agent -- --help` and `npm run eval -- --help` print the full usage; the texts are the
`USAGE` constants in `src/brain/cli.ts` and `src/eval/cli.ts`.

Ports, all on 127.0.0.1 except the game ports:

| Port | Service |
| --- | --- |
| 25565 + n - 1 | Game port of pool server n for n 1 to 9, open to the LAN |
| 25575 + n - 1 | RCON of pool server n for n 1 to 9 |
| 25600 + n | Game port of pool server n for n 10 to 16 (server 10: 25610), open to the LAN |
| 25700 + n | RCON of pool server n for n 10 to 16 (server 10: 25710) |
| 25800 + t | Game port of test server t, 1 to 12 (section 7), open to the LAN |
| 25900 + t | RCON of test server t |
| 8770 (next free up to 8779, then any free one) | Dashboard of an agent process (or of `npm run control`), or of the box; an eval run's dashboard takes any free port |
| 18770 | The planner's one world API, served from the first building agent's bot: published by the box (`BOX_WORLD_API_PORT`), or the first free one from there on the PC. Since eyes1 only for what has no channel (section 8) |
| 8780 | Supervisor |
| 8766, 8767, 8768 | Build pipeline: `/v1` service, world API, planner |
| 5273 | The guide's site while its pages are worked on (`npm run dev` in `guide/`) |

Settings are environment variables, read from `.env`; a variable set in the shell wins, but a key
or a password does not reach the agent in the box that way (section 9). Every setting but the few a
start needs has its default in the code, so `.env` holds only what a user sets (round env1, the
owner's word: `.env` is no list of flags). `.env.example` has the few lines a start needs set: the model's
provider and key, and the two lines of the project's own server. Every setting a user changes is
on the guide's page `guide/reference/settings.md`, by topic, and a line added to `.env` sets it (a
test holds the example to its few lines and the page's rows to the code); knobs of development
that only a test or a measurement sets are in the code alone. The ones met most often:

| Variable | Default | Meaning |
| --- | --- | --- |
| `MC_SERVER` | 1 | Which pool server a command uses; sets both ports. An eval run without it makes its own server (section 7). |
| `MC_SEED` | empty | The seed of a pool server in normal use; empty is a random world (also for the supervisor's new world and reset, 21h). Not the tests' seed, which is fixed in the code and only the tests' and the eval's short scenarios'. |
| `EVAL_KEEP_WORLDS` | 10 | How many of the whole runs' worlds stay beside their traces under one output directory; `all`. |
| `EVAL_WORLD_SEED` | empty | The seed of every whole run's new world, to play one world again; empty is a seed drawn for each run (section 7). |
| `EVAL_RECORD` | off | `players`: a whole run's server records its bots with ServerReplay, one file a run beside the trace (rec3: never in pieces; section 7). |
| `MC_USERNAME` | Toby | The bot's name (`--bot` overrides). |
| `BRAIN_PROVIDER` | openai | `openai`, `anthropic`, `gemini`, `openrouter`, `compatible`, or an entry of `llm-providers.json`. |
| `BRAIN_MODEL` | per provider | The model; required for `openrouter` and `compatible`. |
| `MC_PERCEPTION` | open | What the agent perceives: `open` or `vanilla` (section 6). |
| `AGENT_RUNTIME` | docker | Where the agent of `npm run up` and `npm run agent` runs: `docker` (the box) or `node` (a process on the PC, only when set by hand; section 9). |
| `BRAIN_BUILD` | off (`npm run agent`, `npm run up`), auto (eval) | The switch of the whole building part: `off`, `auto` (the build tools for a building task) or `on` (section 8). |
| `MC_VANILLA` | strict | `build-assist` allows the build aids of section 8. |
| `BRAIN_OWNERS` | every player (`npm run agent`), none (eval) | Players who may give the agent tasks and orders in chat. With a name only the named may (own1). |
| `BRAIN_PERSONALITY` | on (`npm run agent`), off (eval) | Every agent has a profile and chats in its voice, in the language it is spoken to in (section 5). |
| `BRAIN_PLAYER_HITS` | on (`npm run agent`), off (eval) | A real player's hit is struck back once and answered in chat; hits that come thick make that player a foe for five minutes (section 5). |
| `BRAIN_STUCK` | body (`npm run agent`), watch (eval) | The stuck check. `body`: a chore of the body that circles waits; where a model's calls keep failing the same way with nothing changed is only written to the trace. `on`: a second look (one short call of the model) then advises the model too. `watch`: the model's part only in the trace (section 5). `off`: nothing is looked at. |
| `BRAIN_MULTIAGENT` | on (`npm run agent`), off (eval) | Sub-agents; the planning step decides task by task whether one is split. An owner's "use N agents" is kept: a plan with fewer is asked about once more (ct32, sub2); said in chat, it is read from the owner's own words, which go with the task (sub3), and from their lines to a running task before a planning step (sub4). Sub-agents asked for with no number are one, 2 agents in all (sub5). |
| `BRAIN_MAX_AGENTS` | 5 (`npm run agent`), 4 (eval) | Agents in the game at once in a process, roots and sub-agents. |
| `BRAIN_AGENT_NAMES` | the names with a profile but the roots' (`MrBob`, `Toby`) (`npm run agent`), none (eval) | The sub-agents' names, before `<root>_s<n>`. |
| `BRAIN_AGENTS_PER_PROCESS` | 4 | The most agents one process of a team holds; larger teams go on in worker processes. |
| `BRAIN_MAX_PROCESSES` | by team size and cores | The most processes of one team; 1 keeps a team in one process. |
| `BRAIN_TOWN_MANAGERS` | 2 | A town's site managers that build at once, each a process of its own; 1: the first starts none. |
| `BRAIN_MEMORY_DIR` | `memory/` | The agent's persistent memory. |
| `CONTROL_PORT` | 8770 | The dashboard's port (an agent process's; an eval run takes any free one); `0` any free one, `off` for none. |

## 5. The brain (`src/brain`)

| File | Role |
| --- | --- |
| `loop.ts` | `Brain.run()`: the turn loop, limits, compaction, the hold on a give-up after a death. |
| `tools.ts` | The core tools: `run_program`, `update_plan`, `observe`, `finish`, and the memory tools `save_place`, `save_note`, `save_helper`, `recall`. |
| `prompt.ts`, `apiReference.ts` | The system prompt. `apiReference.ts` holds one line per `mc` function and error code. |
| `render.ts` | A program's result and the observation as compact text for the model. |
| `plan.ts` | The plan: at most 20 steps, each with a `done_when` condition or null; a plan whose last step has none has a `criterion`. |
| `brainBody.ts` | The seam to the body (`BrainBody`); tests use `testing/fakeBody.ts`. |
| `config.ts` | The `BRAIN_*` variables of the provider, the model, the memory, the owners and the team read and checked; providers and their default models. The other `BRAIN_*` settings (sub-agents, router, personality, stuck check, building, ...) are read in the modules they switch. |
| `cli.ts`, `agent.ts` | `npm run agent`; `TaskAgent`, the agent that stays between tasks. |
| `director.ts` | `--director`: one fresh context per milestone, with shared memory. |
| `idle.ts` | What the agent does while it waits for a task (shelter at night, a little wandering). |
| `deathWatch.ts`, `deaths.ts` | After a death: what was lost, where, and how long the items last. |
| `llm/` | The model clients behind one interface (`types.ts`, `clients.ts`), retry, the fake client of the tests. |
| `cacheWarm.ts` | warm1: the provider's cache of a task's conversation kept alive while a tool runs (Anthropic's 5 minutes: the last request again, of no output, shortly before they end); `llm/warmCheck.ts` checks it against the API. |
| `memory/` | Places, notes, helpers and chest contents on disk; the digest that goes into a context. |
| `tasks/` | The queue of tasks, the plan files and the journal. |
| `talk/` | Chat with players: who is heard, owners' orders, the agent's public status lines. |
| `team/` | Several agents with one board of shared tasks. |
| `spawn/` | Sub-agents: the planning step that decides a split, the hive that runs them; a team's worker processes (`workers.ts`, `workerSide.ts`, `channel.ts`, `processes.ts`). |
| `packs/library.ts` | Reads, lists and matches the knowledge packs in `packs/`. |
| `router.ts`, `routerClient.ts` | The task router: one short model call before a task's first turn chooses its optional tool groups (`TOOL_GROUPS`) and task modes, reads the number of agents its owner asks for and says whether the task is a run for the dragon (rt1); the rules of before as its fallback. |
| `stepRouter.ts` | rt2: the knowledge packs of the plan step an agent starts on, one short call of the router's model a step; rt5: that call's two marks for the body (after ore, after magma cubes) and the short call for a held give-up. |
| `stuck.ts`, `stuckAdvice.ts`, `stuckReplay.ts` | The stuck check's part for the model: the watch of a task's calls, the second look, and the check run over existing traces (`stuck.series.ts` asks the real model). |
| `navigator.ts`, `roomAdvisor.ts`, `look.ts` | Small side requests: a route choice from images, what to drop from a full inventory, a look through the bot's eyes. |

Tools the working model can get, by condition:

- Always: `run_program`, `update_plan`, `observe`, `finish`, `save_place`, `save_note`,
  `save_helper`, `recall`.
- Whenever the body can speak (every agent that talks): `say`, `take_task`, `order`; with teammates
  `share_task`; with the watch of players' hits (pvp1, `npm run agent`): `regard_player`; with an
  owner (cancel1): `cancel_task`, and the `order` then has two more kinds, `mount` and `dismount`
  (mount1, `ORDER_SEAT`).
- With `BRAIN_MULTIAGENT=on` (the default of `npm run agent`; `AGENT_SPAWN_DEFAULTS` in
  `src/brain/spawn/settings.ts`, an eval run's stay `SPAWN_DEFAULTS`): `plan_split`, `message_agent`, `wait_agents`, `close_agent`,
  `list_agents`.
- In the `vanilla` profile with images on: `look`.
- For a task about building (`BRAIN_BUILD` not off; `design_structure` only with `PIPELINE_V1_URL`): `design_structure`, `build_structure`,
  `build_status`, `wait_build`, `build_stop`, `build_take_down`, `use_chests_at`, and with a planner
  `plan_settlement`, `work_packages`, `take_package`.
- For a town in districts (the group `town`, with a planner; never for a sub-agent): `plan_town`,
  `plan_district`, `message_manager`.

Which of these a task gets beyond the fixed ones is the task router's word (`src/brain/router.ts`,
round w10): one short model call when a task starts, for a root agent and for every sub-agent's part
(a part is told the task it is a part of). It names groups of `ROUTER_GROUPS`: the task modes (below) and those of `TOOL_GROUPS` (today `building`,
`settlement` and `town`) and the number of agents the owner asks for: out of the task's words and, for a
task taken in chat, out of the owner's own lines it was made of (`QueuedTask.said`, round sub3: the goal is
the chat model's sentence for them and may leave the number out). The same call says whether the task is a
run for the ender dragon and what it asks for in the End beyond the kill (round rt1, `dragon_run`, `end_stay`:
the loop tells the body, `isEndRun` in `src/body/bowLock.ts`; the English word lists of `src/brain/endRun.ts`
decide only where the router was not asked, failed or did not say). Before a planning step the hive asks it
once more with what the owner wrote in chat since (`Hive.readAsked`, round sub4; since rt4 before a context and a
re-plan too, and a sub-agent's part has the model's number): a number of agents is read
by the model, and by the pattern `agentsAsked` (English words, since en1) only where no model is asked or its call failed. An answer whose reason holds a piece of the call itself (a field written into its text, the groups then empty: seen with a small model, rt11, `reasonLeaks`) is asked once more. Code holds the answer to the list, keeps
the switches above it (`BRAIN_BUILD=on|off`), and falls back to the goal's words
(English ones since en1, `src/build/goals.ts`) when the call fails or `BRAIN_ROUTER=rules`; an eval run asks the router as
`npm run agent` does (round rt3; before it an eval was on the rules unless `BRAIN_ROUTER=model`
was set, and `BRAIN_ROUTER=rules` gives such a run). The tool list is chosen once and stays for the task, so the
cached prefix stays too. `src/brain/router.series.ts` measures the router against labelled tasks
with the real model (208 of 208 on 2026-11-30 after ct4; before it 205 of 205 in two of three runs, gpt-6-luna,
1.4 s a call; 220 of 220 in two of four runs on 2026-12-08 after sub3, 219 in the others; 228 of 228 three times after sub4; 233 of 233 twice and 232 once after site5b, the miss a fighting stand at a spawner, a text of the line; 236 of 236 three times after site5c; after rt1, on 2026-12-13, 281 tasks with 2, 3, 4, 0, 0 wrong in five runs, none of them a dragon flag, and the instructions of before 1, 3, 1, 1, 3 of 238 the same day; after rt3, with every scenario's goal in it, 310 tasks with 0, 0, 1 wrong; after rt4, with parts of tasks that name a number, 321 with none wrong four times; after sub5, with sub-agents asked for with no number, 335 with 0, 0, 0, 1 wrong, the one a group of an older case); run it after changing its instructions, a group or its model.

Things to know before changing the brain:

- **Tool schemas are strict**: every property is required, an optional one is `null`, and
  `additionalProperties` is false. How the OpenAI client builds a request is pinned byte for byte
  in `llm/openaiRequests.snapshot.json` (four fixed requests with two test tools of its own); a
  change to the client changes that snapshot, a changed tool does not.
- **The system prompt has a budget.** `apiReference.test.ts` fails above 9,300 tokens (characters
  divided by four). Cut something old before adding something new.
- **Model-facing text is behaviour.** A reworded prompt line, tool description, error message or
  observation line changes what the agent does. Change it on purpose and measure it with an eval,
  not as a tidy-up.
- **Limits** (round lim1, `src/brain/loop.ts`): a loop that is given nothing ends at `DEFAULT_LIMITS` (300 turns, 30 M
  tokens, two hours); an eval run gives its scenario's budget; `npm run agent` gives `OWNER_LIMITS`, none at all, to
  its agents and their sub-agents, and the spending budget of the dashboard's settings (`src/control/budget.ts`,
  `llm.limit`) is what ends a task.
  A limit of none is null, never Infinity: the limits cross to worker processes as JSON.
- **The stuck check** (rounds stuck1 to stuck3, `src/core/stuck.ts`; the owner's words after lim1: an agent has to
  notice by itself that it is stuck, and hard work that gets somewhere must never be cut). Two parts behind one
  switch, `BRAIN_STUCK`, and neither ends a task or a program. The model's (`src/brain/stuck.ts`): of a task's last 8
  calls, 3 that failed the same way (a program's status, error code and failing action; another tool's error line)
  with the bot within 6 blocks of where it was and its inventory the same. Interrupted programs are no rounds, and a
  call that ended well never counts, so waits and looks never do. Then the second look (`stuckAdvice.ts`): one call
  of the task's model beside the task, shown the goal, the step, those calls and the situation only, answers `advise`
  (go on, another way, ask the owner, leave the step); the advice ends the third call's result, "go on" and a call
  that gave no answer say nothing, and code says nothing of its own (stuck1's paragraph there changed nothing for
  the better when asked of the real model: stuck2). The body's (`src/body/reactionLoop.ts`): a chore with a gate in the
  reflex tick (`WARDEN_CHORES`) that begins 6 times in 5 minutes for the same reason within 16 blocks waits for 10
  minutes or until the bot is 32 blocks off, and says so once as the event `loop_hold`. `body` for `npm run agent` and
  its worker processes (stuck4, the owner's word: the body's part acts, the model's part only writes `brain_stuck` to
  the trace until runs show what the advice is worth; `on` arms it); `watch` for an eval run: the trace's
  `brain_stuck` says what the model's part saw (the body's `reaction_loop` reaches no trace: section 14) and nothing
  else happens. The rules were read off traces and are measured on them:
  `npx tsx src/brain/stuckReplay.ts <traces>` runs the same code over `brain_tool` and `reaction_start` records, and
  the runs that reached their goal have to stay at no finding. The second look's instructions (`STUCK_SYSTEM`) and
  its note are model-facing text: measure a change (`npx tsx src/brain/stuck.series.ts` asks the real model at
  places of whole runs; it costs a little money). A reaction of the body that is no chore and begins again and again
  with nothing changed is not this switch's: rloop1's net (section 6) acts in an eval run too.
- **Memory on disk** is per world (round 21h, `src/brain/memory/worlds.ts`), under
  `BRAIN_MEMORY_DIR/world-<hashed seed>/` (`-2`, `-3` for a world remade from the same seed):
  `places.json`, `containers.json` shared by the world's agents; `sites.json`, the ground kept clear
  (site2, `src/brain/memory/sitesFile.ts`: what `src/body/keepClear.ts` holds, by owner, written by the process
  that entered the world and put back at its start, so a building's box stays closed after a restart);
  `builds/<bot>/`, the plan of each build of the bot's own as a `.schem` by name and place (site5,
  `src/build/ownPlans.ts`: what `build_take_down` takes down after a restart);
  `agents/<bot>/knowledge.md` (written by the agent) and `profile.md` (written by its owner);
  `queue.<bot>.json`, `plans.<bot>/`, `journal.<bot>.json`, `board.json`, `nether.<bot>.json` (the
  bot's first way into the Nether: the Nether's food gate is 16 from then on, 19j3; counted only in
  a world whose advancements say so, 19j4). The world is told by what its client is sent at the
  join, no command: the login's hashed seed and the world's age (`src/core/worldSeen.ts`), so
  `npm run agent` joins first and opens the memory then. `worlds.json` in the memory directory
  lists the known worlds and each server's last one; the queue commands (`--add`, `--list`, ...)
  go to that one before a bot has joined. A world that is not the server's last one takes along that
  one's tasks given for the next join (21h3, `CarryRule` in `src/brain/memory/worlds.ts`: never begun,
  not made of a player's words in the game, added since an agent was last seen there; queue and
  board); every other open task is its world's and goes on when an agent is in that world again
  (until 21h3 all open tasks followed: a bridge begun in a singleplayer world went on in pool server
  1's world at the same port). An old `<host>-<port>/` of before 21h becomes the directory of the world
  it was written in, or is moved aside as `<host>-<port>.aside-<time>` with a note; nothing is
  deleted. The memory directory itself holds what is no world's: `helpers.json`, the helpers the
  agents saved, shared by every world (21h2, the owner's word: they go with the agent into each
  world; `src/brain/memory/helpersFile.ts`; the helpers of the worlds' own files of before are
  gathered into it once, of one name the newest, the rest in `helpers.aside.json`, each old file
  kept as `helpers.json.migrated`), the dashboard's `settings.json` and the spending ledger
  `budget.json`. Eval runs use a fresh temporary directory, so a short run and a whole run start
  with no helper; a resumed run (`--resume`) gets its old run's.
- **Personality and chat** (round chat2, `src/brain/personality.ts`, `src/brain/talk/voice.ts`): with
  `BRAIN_PERSONALITY` on, every agent has a profile (its owner's `profile.md`, else
  `profiles/<Name>.md`, else `profiles/_default.md`), and everything it says in chat is in that
  voice and in the language it was spoken to in: a chat turn's answers (the profile and the
  language rule go into the turn's message, never into the system prompt), the status lines (the
  `chat` field's description asks for the profile's way of writing; their language, the owners'
  latest words to the agents of the process, stands under the profile in each context's first
  message too, chat3: the field alone did not hold a sub-agent with an English goal and profile
  to it; chat6: the latest line with the lines before it until they are twenty words, since one
  short line was read as Turkish in some starts; chat7: the rule has the model read the language
  off the quoted lines alone and name it first, and says that it may be the instructions' own,
  since chat3's words, made for an owner who writes another language than the instructions, turned
  an English task typed at the command line into German and French lines; a task typed there is
  quoted as its owner's words, and with no owner's words at all there is no rule and the lines
  follow the goal's language), and the lines its code writes
  (acks, reports, failures: one short model call each puts the line into the voice, on
  `BRAIN_ROUTER_MODEL` when one is named; the code's own line is said when the call fails or takes
  longer than six seconds). A code line for another agent stays as written: `CODE_LINE` in
  `src/brain/talk/desk.ts` knows them by their fixed words. An eval run has the setting off: no
  profile in any context and every chat text as before chat2, word for word, so the scenarios that
  wait for "Got it" and "Done" hold. A process that never read the setting (a unit test, a series
  file) is as before chat2.
- **Owners** (round own1, `src/brain/talk/desk.ts`): an owner may give tasks and orders (stop, come,
  give), call a task off in chat (round cancel1, `cancel_task`: the queue's cancel, as `--cancel`; the running task stops,
  a waiting one never starts; "stop" stays the order wait; the tool and its words in the heard lines' intro only where
  there is an owner, so an eval run's requests are as before; `cancel1.series.ts` measures it), gets the reports, and is whom `mc.give` hands items to. `npm run agent` with no owner named
  (`BRAIN_OWNERS`, `--owner`) takes every player on the server as one (`everyone`); a name keeps it
  to the named. An agent is never an owner: the bot itself, its teammates and every agent known by
  name (a hive's members, told to its worker processes too; a town's other site managers). The agents
  of the other agent processes on the same server are its teammates while they play, and their
  sub-agents agents (round ag2, section 7). An agent of another process that nobody named and that
  has no seat at the server (another machine's, an eval's) is a player to it. `BRAIN_LISTEN=auto` then hears every line
  while one player is online with the agents, and only lines to it once a second one is there. An
  eval run with no owner has none, as before. What the agent's code tells an owner outside a model's
  answer (a task's end, "Taken from the board", an order's failure) it tells only one who is on the
  server (round own2, `Talker.away`): the command line (`cli`, the default of `--by`) and the
  dashboard are no players, so a task from there has no line in the game and no call of the voice,
  and an owner who has left is not whispered to.
- **For whom a line is** (round chat4, `src/brain/talk/addressee.ts`): an owner's public line that
  names a sub-agent is nobody's until one ruling says for whom it is: one short call of the small
  model for the whole team (`Hive.addressees`; a worker process asks over the channel), told the
  line and the agents it can be for with what each works on. "give leo your pickaxe" is the
  root's, "leo bring me a pickaxe" Leo's. Only the agents named get the line and have their
  program cut. The line after, with no name, from the same player within two minutes is ruled on
  too (it goes on with that talk, or it is the leader's); without such a talk a sub-agent takes
  no unnamed line of an owner. When the model is away `ruleByWords` decides (a name the line
  begins or ends with is spoken to, a name inside it is the leader's). A whisper is the one
  agent's as ever. `HiveOptions.rulings`: on for `npm run agent`, off for an eval run. The
  instructions (`ADDRESSEE_SYSTEM`) are model-facing text: measure a change against labelled lines.
- **A line to the whole team** (round rt6, `src/brain/talk/teamLine.ts`): whether a player's public line
  that names no agent is spoken to a team's agents (`--bot` twice, agents beside each other) is one
  short call of the small model, once for a line and the agents of the process; the words
  (`TEAM_WORDS`) are the net. The ear asks only where the answer changes
  something (`ChatDesk.asksTeam`): the leader for a line it does not hear anyway, a member in a talk
  with the writer. `TaskAgentOptions.teamRulings`: on for `npm run agent` and, since rt9, for an
  eval run: wherever the router is asked (`chatRulingsOn` in `src/brain/router.ts`;
  `BRAIN_ROUTER=rules` gives the words). `TEAM_SYSTEM` is
  model-facing text: `src/brain/talk/rt6.series.ts` measures it on labelled lines (40 of 40 four
  times on 2026-12-13); in an eval only `w25-team-chat-unnamed` asks it.
- **A promise in chat** (round rt7, `src/brain/talk/promise.ts`): whether a chat answer to an owner
  only promised an action, and so gets the second call for the action itself, is one short call of
  the small model after the answer was said; the English words are the net.
  `TaskAgentOptions.judgePromises`: on for `npm run agent`, its sub-agents and worker processes, and
  since rt9 for an eval run (the same switch as the team's line).
  `PROMISE_SYSTEM` is model-facing text: `src/brain/talk/rt7.series.ts` measures it (30 of 30 four
  times on 2026-12-13).
- **An answer beside the work** (round chat5, `src/brain/talk/beside.ts`): a task has one conversation,
  and a line is read at its next turn. With `TaskAgentOptions.answerBeside` (on for `npm run agent`,
  off for an eval run, where an owner's line cuts the running program as before) an owner's line
  that comes while a tool runs gets one call of the task's own model at once (`Brain.beside`): the
  task's request as it stands, the running call answered "still running", then the lines. The
  talking tools it calls are run and the work goes on; the task's next turn gets a note of what was
  said, and its conversation never holds the call. When it calls any other tool there, that tool is
  not run: the model has to act, so the program is cut and a tool that waits is woken
  (`ToolHandler.wake`, class `Waker`: `wait_build`, `work_packages`, `plan_district`; `wait_agents`
  ends with the body's interrupt), and the lines go to the next turn as before. A call that fails
  cuts too. A stop wakes the waits as well. `besideIntro` is model-facing text: measure a change.
- **What a chat turn knows** (rounds gear1 and mem1, `TaskAgent.facts` in `src/brain/agent.ts`,
  `src/brain/talk/lately.ts`): a chat message holds the talk with that player and the facts, and
  nothing else of the agent's state, so what is not in the facts the agent denies. The facts name
  every kind it carries and what it wears and holds; the tasks that ended lately with when and what
  each came to (the journal's after a start); and the last 15 minutes of what happened: the body's
  reactions with their outcome, the server's lines, deaths (`Lately`, 14 lines at most). The facts
  and `latelyHead` are model-facing text: measure a change against labelled lines.
- **What the body does now** (round sync1, `src/body/bodyNow.ts`): what the body does by itself is
  said to the model while it does it, and only then: a reflex's reaction (why, its seconds so far, its
  limit, the call it cut), a long step inside a call that registers itself (`stepDoing`; today two
  steps of the End kit in `mc.enterPortal`, the flint made of gravel and the mining for the towers,
  each of which also says itself as an event at its start and at its cut), the idle routine's
  dig-in and dig-out while their program runs (`routineDoing`), and its night hole while the bot
  is in it. One line after Health in the
  observation (so in every program's result, a cut one too) and after the `doing` line of a chat turn's
  facts (so in an answer beside the work, chat5). With the body doing nothing every request is as
  before, byte for byte. No setting: `bodyNowKnobs.said` (on) is the knob for a measurement. The
  readers of `reactingOf` get what they got. The lines are model-facing text:
  `src/brain/talk/sync1.series.ts` asks the real model at the round's places of real games.
- **A player's hits** (round pvp1, `src/body/playerFoe.ts`, `src/brain/talk/hits.ts`): with
  `TaskAgentOptions.playerHits` (on for `npm run agent`, `BRAIN_PLAYER_HITS`; off for an eval run,
  where a player is nothing to the body, as before) the body counts each real player's hits by
  name; never an agent's (the bot, a teammate, a known agent). A hit is struck back once where the
  bot stands, with what it holds, beside a program that goes on (`strikeBack` in `reflexes.ts`; no
  reaction, no cut). Four hits within half a minute (`FOE_RULES`) make the player a foe for five
  minutes, each further hit beginning them anew: `kindOf` in `observe.ts` then says "hostile" for
  that player (`EntityInfo.player` has the name, `name` stays "player" for the reflexes' tables), so
  every reflex that answers a hostile mob answers it; a foe's hit counts as a mob's where the
  reflexes ask whose a hit was (`isMob`), and nothing else in them knows of players. A player that
  died and came back under its entity id is no dead body any more (`trackDeaths` in `threats.ts`,
  for every bot). A foe is one no longer when its time is over, it died, the bot died, or the model says
  so. Each hit is a `struck` event; the ear (`ChatDesk`) makes the first one, and the one that makes
  a foe, a line of that player (`HeardLine.hit`), so that it is answered where a spoken line is: a
  chat turn while the agent waits, a call beside the work while a tool runs (chat5), the task's next
  turn. The model says a line and may overrule the body's count with `regard_player` (foe or
  friend), a tool only such an agent has. `HIT_GUIDE` and the tool's description are model-facing
  text: measure a change against labelled cases.
- **Knowledge packs** (`packs/*.md`): front matter with `id`, `title`, `for`, optional `names`,
  `goals`, `when`, `dimension`, `before`, `scenarios`; then the facts; then optional
  `## Helper <name>` sections with a `js` block. The agent sees the list and reads a pack whole
  with `recall`. `src/brain/packs/packs.test.ts` loads every pack and runs its helpers; it holds
  the list of the packs' ids and fails for a pack whose `scenarios` names none or one that does not
  exist, so a new pack names the scenarios that measure it and joins that list (and, where its
  words match a scenario's goal, the table of marks in the same file).
  Which packs fit is said per plan step (round rt2, `src/brain/stepRouter.ts`): one short call of the
  router's model when the step worked on changes names the step's packs from their `for` lines; the
  ones not in the conversation yet end the tool result that changed the step, and the digest marks
  them after a compaction. `goals` and `before` are the net (a failed call, `BRAIN_ROUTER=rules`);
  `dimension` stays code's mark. The instructions are model-facing text:
  `src/brain/stepRouter.series.ts` measures them on labelled steps (69 of 69 three times on
  2026-12-13); run it after changing them or a pack's `for` line. The same call says two things of
  the step for the body (round rt5): whether its work is after what lies in the ground
  (`src/body/oreSearch.ts`: the ore search kept to `mc.stripMine`) and after magma cubes
  (`src/body/smallCubes.ts`); the body reads the title's words only without a model's word
  (`stepMarksOf`). A give-up held in a whole run is judged by one short call of the same model
  (`judgeGiveUp`: over what lies underground or not). 86 steps and 21 give-ups in the series
  since, none wrong four times.
- **Task modes** (round mode1, `src/core/taskModes.ts`; the owner's word of 2026-12-20: the agent is to
  learn more kinds of task than the run for the ender dragon, other bosses first, each in test rounds
  as that run was, with knowledge and skills that are there for that kind of task alone, and without
  changing what the agent does in any other task). A task mode is that bundle for one kind of task:
  an entry of `TASK_MODES` with the router's three lines (what it adds, which tasks are of its kind,
  which only look like it) and the words of the net. Every mode is offered to the task router for
  every task, as one more group beside `TOOL_GROUPS` (`ROUTER_GROUPS`), so the model's one call before a task's
  first turn says whether the task is of that kind; its id is then among the route's groups, and
  three things read it there: a knowledge pack with `when: <id>` is the mode's alone (listed in the
  digest, offered to the step router and given by `recall` only in a task that has the mode:
  `packClosed` in `src/brain/packs/library.ts`); the loop tells the body the task's modes at its
  start (`setTaskModes`, `src/body/taskMode.ts`, as it tells the End run's mode) and takes them back when
  the task's run ends (mode14: the body then has the rules of every task), and a rule of the
  body that a mode changes reads that behind a knob of its own; and a factory of tools can ask
  `routed(route, "<id>", ...)` as for a tool group. There is no switch: the router alone decides (round
  mode13, the owner's word of 2026-12-29: a mode belongs to what the agent does by itself and is not to be
  switched on first; until then `BRAIN_MODES` named the modes that were offered). A task that is given no mode has
  no line of any in its context, no pack and no rule of the body (`src/brain/mode1.test.ts` holds that). What a scenario names
  (`Scenario.modes`) is the kind its task is of: the label the router's series hold the answer to, and what the
  agent `script`, which asks no router, puts the body into. With `BRAIN_ROUTER=rules` the rules route as a routing of
  their own (`RulesRouter`), the modes' words among them, with phrases that only hold such a word left out (`apart`: a
  wither skeleton is no wither). The run for the ender dragon is older and wired by hand (rt1's
  `dragon_run`, `isEndRun`); it stays as it is. The first mode is `deep_dark` (an ancient city
  entered, a warden fought): its pack `packs/deep_dark.md`, its scenarios `ac1-warden`,
  `ac2-city-centre`, `ac4-city-chest`, `ac5-warden-called` and `ac7-city-portal` (section 7; `ac3-city-pass`, a way
  past a city, and mode4's `ac6-city-through`, `ac8-city-diamond`, `ac9-city-leave` and `ac10-over-city-diamond`, whose
  tasks say nothing of the city, have no mode on purpose: they measure what every task does there), three rules of the body: 15k's ancient city zone
  is off for the task (`cityZoneOn` in `src/body/ancientCity.ts`, the knob `taskModeKnobs.cityOpen`); since mode11 the first
  two warnings of a sculk shrieker change nothing of what the body does and the third, the last before the one that brings
  a warden, does what every warning does in any other task (`carefulFrom` in `src/body/taskMode.ts`, `taskModeKnobs.warnings`),
  and a storage call opens a chest unheard, with wool it sets by itself, or not at all (`src/body/chestShield.ts`,
  `taskModeKnobs.quietChests`; a chest no wool can make quiet is opened for one warning below the third); 16k's
  answers to a warden are unchanged; and two skills: `mc.sneakTo`
  (mode2, `src/body/sneakWalk.ts`: a walk with the sneak key held, on no sculk sensor or shrieker; the body stays
  crouched after it until a call that needs it upright, and looks into a chest in reach from the crouch; since mode11 it
  gets down a ladder, takes a step up the plugin stands before and, with no way as it is, plans once more with the wool
  carried for steps and bridges and with digs where no sculk sensor hears them) and
  `mc.buryWarden` (mode3, `src/body/sandTrap.ts`: the warden killed by sand in one call; the body stands on a sculk
  shrieker until its fourth warning brings a warden, walls it in with wool while it comes out, sets three sand over
  its head, holds it from 18 blocks off until it has suffocated and fetches the catalyst; while the call runs, and
  between two calls while the warden is buried, the reflex tick ends after what saves the bot's life:
  `src/body/trapPhase.ts`; since mode5 a warden that comes out right beside its shrieker is taken too, the shrieker
  a side of the ring under a wool, and after a try that failed with a warden out the same call sneaks the body out of
  its smell and waits there until it is back in the ground, then says how that ended; since mode6 the call readies the
  ground first: the places a warden comes out at counted one a column as the game takes them, and a carpet, which is
  none and is heard by no sensor, laid on every one where the trap would not fit that a stand the body walks to sees).
  A mode's skill has its line in `MODE_SKILLS` of `src/brain/apiReference.ts`, which no task's
  reference and no prompt holds: the model reads of it in the mode's pack alone. The mode's lines
  for the router are model-facing text: `src/brain/mode1.series.ts` measures them on labelled tasks
  (151 of 153 with claude-haiku-5-5 on 2026-12-20, mode1b; 153 of 153 after mode2; 166 tasks since mode4b, which made
  work done at a place inside an ancient city of the mode's kind: 166 of 166 three times on 2026-12-21, after rt11).
  The second mode is `iron_golem` (golem1: an iron golem built and beaten): its pack `packs/iron_golem.md`, its scenarios
  `ig1-golem-built` and `ig2-golem-met`, one rule of the body (the golem of the bot's own hands and the one its skill
  fights are not run from: `golemLetBe` in `src/body/golemPhase.ts`, the knob `golemPhaseKnobs.letBe`) and one skill,
  `mc.fightGolem` (`src/body/golemFight.ts`); its labelled tasks are in
  `src/brain/golem1.series.ts` (115 of 115 three times with claude-haiku-5-5 on 2026-12-29). In the mode the chores also leave the
  golem's iron alone, and the bot stays in the hole a call was cut in (golem1b).
  The third mode is `wither` (wither1: the wither summoned deep below ground and killed by an iron golem the bot mends):
  its pack `packs/wither.md`, its scenarios `wi1-wither` and `wi2-nether-star`, one skill, `mc.fightWither`
  (`src/body/witherFight.ts`), under which the reflexes stand back but for what saves the bot's life
  (`src/body/witherPhase.ts`); its labelled tasks are in `src/brain/wither1.series.ts` (120 of 120 with
  claude-haiku-5-5 on 2026-12-29, all three modes offered). One golem since wither1b, the owner's word; the parts of a
  second are the reserve the call builds by itself.

## 6. The body (`src/body`)

The flow of one program:

1. `body.ts` (`Body.runProgram`) waits until reflexes and a death's recovery have let go, then
   calls `executeProgram`.
2. `program.ts` wraps the code as an async function in an empty `node:vm` context with code
   generation from strings off. Inside are only a frozen `mc`, `log`, `console` and the saved
   `helpers`. No `require`, `process`, files, network or timers. Every call crosses the boundary
   as JSON text. Limits: 120 s by default, 600 s at most.
3. `api.ts` defines `McApi`, the typed list of everything a program can call, and binds each
   function to the action modules. Errors are `ActionError` with stable codes (`errors.ts`), for
   example `unreachable`, `missing_tool`, `cannot_place`, `lava_nearby`.
4. The action modules call Mineflayer. `vanilla.ts` patches the bot's own methods, so the player
   rules hold for programs, reflexes and the pathfinder alike.
5. The result is the outcome (`ok`, `error`, `timeout`, `interrupted`), the logs, the events
   since the start (`events.ts`), an observation (`observe.ts`), and the death if there was one.

The `mc` library, by family (names in `program.ts`: `SYNC_NAMES`, `ASYNC_NAMES`):

| Family | Functions |
| --- | --- |
| Looking (synchronous) | `observe`, `inventory`, `findBlocks`, `blockAt`, `nearbyEntities`, `recipes`, `toolsFor`, `nearestLand` |
| Moving | `goTo`, `bridge`, `pillar`, `digDown`, `boatDown`, `enterPortal`, `breathe`, `mount`, `dismount`; a task mode's: `sneakTo` |
| Blocks | `mine`, `collect`, `place`, `placeNearby`, `useOn`, `stripMine`, `exploreCave` |
| Items | `craft`, `smelt`, `equip`, `wearArmor`, `eat`, `useItem`, `chestContents`, `deposit`, `withdraw`, `give`, `trade` |
| Fighting | `attack`, `shoot`, `smashCrystal`; a task mode's: `buryWarden`, `fightGolem`, `fightWither` |
| Whole skills | `castPortal`, `obsidian`, `findFortress`, `findSpawner`, `blazeCage`, `keepSpawner`, `pearlHunt`, `findStronghold`, `gatherFood` |
| Other | `wait`, `sleep`, `chat`, `whisper` |

What can interrupt a program, all but its time limit through `Body.interrupt`:

- **Reflexes** (`reflexes.ts`): a tick every 250 ms reads the danger and may start a reaction
  that takes the body over: flee, defend, escape lava, get out of fire, surface for air, meet a
  creeper's blast, dig in, cook, about eighty in all. A reaction runs with its own time limit, is
  recorded as a `reflex` event, and the model reads it in the next result.
- **The fall break** (`fallBreak.ts`): a water bucket or a block under a fall, on physics ticks.
- **A death**, and the recovery after it.
- **The standstill watch** (`standstill.ts`): a program whose bot stands still without a declared
  wait is cut, and the model is told.
- **The brain** (section 5): an owner's line or hit, a task or an order that comes, a stop, a
  parent's message to its sub-agent.
- **The time limit** of the program.

**A reaction that circles waits** (round rloop1, `src/body/reactionLock.ts`; the owner's word of 2026-12-14 after two
runs of the cloud that ended in a reaction beginning again and again, each start cutting the model's program: 556
`free_head`s on a boat's top, 27 `defend`s at a hoglin across a gap; a net for that, and nothing wanted in it). A
reaction is found circling when four things hold together: it began 5 times over 90 s for the same reason at the same
mob; every reaction of the body in that time began within 2 s of the end of the one before, so no program had the
body; and nothing changed from the first of those starts to the latest: the bot within 2 blocks, its health and all it
carries the same, no hurt, no blow on the shield, no blow dealt, the mob where it stood. It then waits: `takeOver`
begins it no more and the tick ends there (nothing lower in the tick begins in its place), the programs have the body,
and the body says so once as the event `loop_hold` (`lockWords`: model-facing text). The hold is over after 5 minutes,
when the bot is 3 blocks off, and at once when the danger acts: any hurt, a blow on the shield, less health, lava,
fire, no air, its mob moved 1.5 blocks, or another hostile mob within 8 blocks that was not there. The trace has
`reaction_lock` and `reaction_lock_end`. It is on for every bot, an eval run's too; the knob is `RLOOP1=off|watch`
(`lockKnobs.mode`), no setting, and a server test whose line is a reaction circling for more than 90 s sets it. The
rule was read off traces and is measured on them, as the stuck check is: `npx tsx src/body/reactionLockReplay.ts
<traces> --quiet` runs the same class over `reaction_start`, `reaction_end`, `state`, `vitals` and `hurt` records, and
the runs that killed the dragon have to stay at no finding (none in 14 on 2026-12-14; 9 of the 308 other whole runs,
each read as a reaction that circled). Change a number of `LOCK_RULES` only with that count.

Below every movement, whoever steers, `lavaGuard.ts` simulates the next ticks and holds the keys
back before a touch of lava or a deadly fall. In water one deep with lava in reach it presses no
jump (the body walks on the floor) and holds sneak when it lets the keys go (lip1); a body left in
a run of water that carries it to lava walks out of it by itself (`runLip.ts`: the reaction
`leave_run`, and a program's walk that begins there leaves the run first).

Perception has two profiles (`perception.ts`), chosen by `--perception`, else `MC_PERCEPTION`,
else the scenario, else `open`:

- `open`: `findBlocks` and `nearbyEntities` see everything in the loaded chunks, through walls.
- `vanilla`: only what is in sight from the bot's eyes within the view distance; a block out of
  sight reads as `unseen`; the observation adds what was heard and what the F3 screen shows.
  The whole-run scenarios use it.

Reflexes react only to mobs the bot knows of (seen or seen just before, heard with a line of
sight, hitting it, in the sword's reach, a creeper's lit fuse, a blaze's fireball at it) in both
profiles (`mobKnown.ts`); a warden heard is known with a wall between too (mode5).

All bots of a process share its one thread. Two things keep that thread from filling (round w12,
after ten sub-agents stuttered in one):

- `pathBudget.ts`: with more than one bot in the process, the path searches together compute in a
  share of each 50 ms window, a slice of 15 ms at most, and the rest is the bots' ticks. The share
  is what the measured load leaves (`src/core/processLoad.ts`). A process with one bot is not
  touched. A planning loop that runs search slices back to back waits with `pathTurn()` between
  them, never with a zero timeout.
- `src/core/processLoad.ts`: the thread's busy share over the last half minute. A process at 80 %
  or more takes no further sub-agent (the hive's spawn and the planning step's pool), whatever
  `BRAIN_MAX_AGENTS` allows: the limit is the machine's, measured.

A team larger than one process carries runs in several (round mp1; `npm run agent` only, an eval
run's team stays one process):

- The hive stays whole in the main process (`src/brain/spawn/hive.ts`: members, messages, waits,
  the planning step, limits). A sub-agent is started either as a bot of that process, as before, or
  in a worker process: a child process (`workerMain.ts`, forked; the same container in the box, no
  port) that holds the bot's body and the agent's loop (`workerSide.ts`).
- Which: `processes.ts`. A process holds `BRAIN_AGENTS_PER_PROCESS` agents (4); the main one fills
  first, then a worker each, up to `BRAIN_MAX_PROCESSES`; a process measured 80 % busy takes none,
  and a spawn is refused only when every process is. A team of four or fewer never starts a worker.
- For the hive a remote member is a `JoinedBody` with `remote` set (`workers.ts`): its body is a
  mirror of what the worker tells (place, health, inventory, the agent's state and plan steps, at
  most 250 ms old, and told before anything the hive acts on; deaths and heard lines as events),
  its agent a handle over the channel. The spawn tools of an agent in a worker are answered by the
  hive; the loop fetches their news, context and finish hold through `ToolHandler.prepare`, which
  only such a handler has.
- Files cross as they are (queue, memory, spawn records, the budget's ledger: each under its lock;
  the plans are their agent's process's). The registries of a process (`src/body/keepClear.ts`, the
  package holds and settlements of `src/build/packageTools.ts`) pass their changes on to the
  team's other processes. A sub-agent's trace file is written by the main process from the records
  its worker passes on; `<stamp>_processes.jsonl` beside it has each process's load and lateness.
- A worker that dies is told to the hive as its members gone, the way a lost connection is. A main
  process that is gone ends its workers: their bots leave.

To see where a running agent's time goes: `kill -USR1 <pid>` opens Node's inspector on
127.0.0.1:9229 of the machine the process runs on (in the box: inside the agent's container,
through `docker exec`, on a port the box does not publish; Windows has no SIGUSR1), and a CPU
profile over it names the functions (each process of a team has its pid
in the console's "worker process" lines and in the processes record).

Where things are, by topic (each row names the files to open first):

| Topic | Files |
| --- | --- |
| Core | `body.ts`, `program.ts`, `api.ts`, `context.ts`, `errors.ts`, `events.ts`, `observe.ts`, `bodyNow.ts` (what the body does now, said to the model, sync1), `listenerRoom.ts` (how many listeners an event of a bot may have before Node warns of a leak, set once and first; its test counts the body's, lis1) |
| Perception | `perception.ts`, `sight.ts`, `hearing.ts`, `mobKnown.ts`, `view.ts`, `riders.ts` (a rider where its vehicle is, one that got out where it walks; 6a, seat1), `biome.ts` (the biome at a block as the F3 screen names it, from the chunk's ids, the registry the server sent and the login's hashed seed: a block's own `biome` is empty on 1.21.11; biome1) |
| Riding | `mount.ts` (into a boat or a minecart, onto an animal, as a player's click; the seat kept up while it rides along, what a program and the reflexes may do seated; mount1; a carried saddle put on a tame horse, donkey or mule first, by a click with the saddle in the hand; mount4), `steer.ts` (`mc.goTo` from a first seat the bot steers from: a boat on water rowed, a saddled horse ridden, the bot still seated at the end; mount2), `horseRoute.ts` and `horseRide.ts` (a horse's way over the ground, its jump up a rise (mount3), and its physics and packets as the rider's client has them), `boatDrop.ts` and `boatWater.ts` (the body's own boat rides; `rowSeated`: the boat sat in); a boat in a walk's way is gone round (`boatWallKnobs` in `nav.ts`: the server lets no player into a boat someone sits in) |
| Player rules | `vanilla.ts`, `aim.ts`, `gaze.ts`, `noPlaceZone.ts`, `climbRule.ts` |
| Chat | `talk.ts` (a line, a whisper, the server's limits), `chatSeen.ts` (the signed lines a client says it has seen, kept as the game's client keeps them: the library's own list ends a bot's connection where a player with an account plays, lan1) |
| Pathing | `nav.ts`, `walkOn.ts`, `doorWalk.ts` (a door or gate a hand opens is a way: opened by the walk, shut again behind the bot; w16, door3), `walkLegs.ts`, `jumps.ts`, `drops.ts`, `dropBoat.ts` (no way on land to a goal 4 or more below and no boat carried: one crafted of the wood carried for goTo's boat, in the overworld; down1), `boatHole.ts` (18b's boat edge made in a floor where none is: a hole dug, the boat set at its edge; in the Nether for a goal straight below, in the overworld from a floor over a drop of 4 or more: down2), `edge.ts`, `pathBudget.ts`, `iceDrift.ts`, `blockSpeed.ts`, `speedAttribute.ts`, `digConfirm.ts`, `crouch.ts` (through a gap only a crouching body fits, 1.5 high: a slab under the feet or over the head; the crouching box in the physics, the pose's height and eyes, shift let go before a drop; crouch1), `vines.ts` (climb plants and ladders in a walk; no step that pushes the body against a wall at a ladder's foot, where it climbs: ladder1) |
| Digging and collecting | `blocks.ts`, `vein.ts`, `descend.ts`, `stripMine.ts`, `oreSearch.ts`, `findBlocks.ts`, `fellTree.ts`, `treeLog.ts` (a tree's log or a building's, site4) |
| Crafting, smelting, food | `crafting.ts`, `cook.ts`, `food.ts`, `gatherFood.ts`, `knowledge.ts`, `mealStart.ts` (no meal of the body begun with a hostile the bot knows of in the sword's reach, which the meal's own cut would end at once: the swap to the food lowered the shield and restarted the blow's charge in the pearl hunt's fights; meal1), `smeltWindow.ts` (the raw iron the body's cook watcher smelted since the model's last view counts as carried for a program's `mc.stripMine` want of iron, as 14s3's `craftWindow.ts` leaves out the body's crafts; want1) |
| Inventory and chests | `items.ts`, `junk.ts`, `makeRoom.ts` (room in a full inventory, the model's word on what goes; since throw1 what it named and the bot picked up again is thrown again without it), `storage.ts`, `respawnSlot.ts` (the hotbar slot after a death, 18f), `shieldWood.ts` |
| Gear gates | `earlyGear.ts`, `netherKit.ts`, `pickaxeFirst.ts`, `bareCave.ts`, `headGear.ts`, `ironTopUp.ts` (in an End run the iron reserve topped up to its 10 once, before the lava search, by the strip mine's iron mining; the Nether's gate asks for no iron since; iron1, iron1b), `woodReserve.ts` (the wood always carried: never under 32 planks' worth, the first gathering and each restock 26 logs; in an End run a whole log kept for sticks until the first way into the Nether; 6c, 18j, wood1) |
| Fighting | `combat.ts`, `shield.ts`, `shooterFight.ts`, `archery.ts`, `creeper.ts`, `witch.ts`, `pillagers.ts`, `parched.ts` (shooters, Weakness), `cubeFight.ts`, `smallCubes.ts`, `playerFoe.ts` (a real player's hits, pvp1) |
| Reflexes and flight | `reflexes.ts`, `threats.ts`, `walls.ts`, `pillarUp.ts`, `settle.ts`, `standstill.ts` (a program's digs counted again after a reset of the pathfinder took the watch's listener away: star1), `wallGap.ts`, `reactionLoop.ts` (a chore that circles waits, stuck1), `reactionLock.ts` and `reactionLockSigns.ts` (any reaction that begins again and again with nothing changed waits, rloop1), `wallsBeside.ts` (the hold in the flight's walls beside the reflexes, a side over a drop counted, wall3), `handOver.ts` (a reaction that ends with the threat at the bot in the open hands over to the tick at once, the program held for it, the shield kept up; not in the blaze cage, in walls or in a skill's own fight; gap1), `ownCell.ts` (a flight that was not possible, held by the cave lock or shut in by walls, with a hostile mob of any kind but the warden's few that attacks the bot in its own cell: that mob fought first where the bot stands, the flight not begun or cut while walls stand round it; a creeper fusing there with no run out struck by the creeper reaction; cell1), `coverBack.ts` (take_cover with no spot out of the shooter's sight and no wall: its walk back the way it came never toward the shooter, another shooter or a known hostile mob, the way back only as far as it keeps from them, else one leg away, else no walk; its wall from the middle of the block the bot stands on where its body reached into the wall's cell; cover1) |
| Falls, lava, fire | `fallBreak.ts`, `lavaGuard.ts`, `lavaEscape.ts`, `lavaFlow.ts` ("in lava" by the server's rule, lavaedge1), `lavaHurts.ts` (a lava hurt of the server's that nothing answers, the body still at lava: escape_lava; lavaedge1), `lavaComing.ts` (a step back from lava running toward the body, flow1), `fireWayOut.ts`, `burnMeal.ts`, `hurtingBlock.ts` |
| Water | `underwater.ts` (no air door's spot diagonally behind a corner no body gets past: `cornerShut`, corner1), `swim.ts`, `airPocket.ts`, `breathing.ts`, `doorAir.ts`, `waterThreats.ts`, `runLip.ts` (out of a run of water that carries the body to lava, lip1), `currentCorner.ts` (in running water no diagonal step past a closed corner, where the current holds the body: two straight ones; star1), `seaRise.ts` (the climb to the surface under the open sea: the bed opened over the head, one of sand or gravel from the column beside, and up through the water; a flooded cave's water not; rise1) |
| Nether portal | `castPortal.ts`, `castSite.ts`, `lavaLakes.ts`, `obsidian.ts`, `bucketFill.ts`, `portal.ts`, `portalFrame.ts` (a frame's obsidian is never dug, frame1) |
| Nether travel | `arrival.ts`, `boatDrop.ts`, `lavaBridge.ts`, `ghastDodge.ts`, `ghastBridge.ts` (a ghast met on a lava bridge one block wide: faced, its fireballs hit back; span1), `netherLook.ts`, `netherGold.ts`, `ceilingGold.ts`, `boatHole.ts` |
| Fortress and blazes | `fortressSearch.ts`, `fortressAccess.ts`, `spawnerSearch.ts`, `blazeCage.ts`, `cagePlan.ts`, `blazeRest.ts` |
| Ender pearls | `pearlHunt.ts`, `endermen.ts`, `endermanGroup.ts`, `warpedForest.ts`, `angerLeft.ts` (an enderman made angry and lost keeps the hunt's walks off deadly edges, anger1), `nearEnderman.ts` (a calm one within 24 walked to and struck, its eyes not needed; one in a group taken as one alone; a hurt of the last 10 s holds no hunt at full health; the bot's own edge or lava holds back only a look at a far one, and the hunt steps off first; near1) |
| Stronghold | `strongholdSearch.ts`, `strongholdPlan.ts`, `strongholdWalk.ts`, `strongholdDoor.ts` (a wooden door in the search's way gone into and so opened by the walk; an iron one, one with water beside it and one the walk does not get into dug; door2), `silverfish.ts`, `seaStart.ts` and `seaHole.ts` (a start's column under open sea with no land near: a hole in the bed dug from a door's air and roofed, then the tunnel down; no door carried, one made at a table set on the bed; sea1) |
| Dragon fight | `dragonFight.ts`, `dragon.ts`, `dragonCharge.ts` (the hole against its charge, 11r; none whose bottom lies in its breath: `chargeSite`, breath1), `crystalHand.ts`, `crystalShot.ts`, `breath.ts`, `endStoneHold.ts` (no end stone dug by the model's `mc.collect` while the towers' blocks carried reach the tallest tower left and 32, tower1) |
| Peaceful | `peace.ts` (peace1: on a server that says peaceful no FOOD lines for the model, no cooking by the body, no food hunt on the way, no early pocket, no night hole of the idle routine; with mobs everything as before) |
| Caves and night | `dayUp.ts` and `topWait.ts` (the stronghold search from below ground: up to the surface before a throw and a leg, at night too; with a piece of the gear or of the health missing walled in under the top until day or until it is made good; no food asked for; rise1), `caves.ts`, `bareCave.ts`, `caveFlight.ts`, `spawners.ts` (a mob spawner put out of action; a dig at a cave spider spawner that failed for its place tried again at once from beside it, nest1), `nest.ts` (two or more cave spider spawners within 32 of each other that the bot has had in sight: none broken, their reach left at once, stairs and walks kept out, `mc.goTo` and `mc.mine` into it refused; `mc.keepSpawner` is the way in; nest1), `webCut.ts` (out of a cobweb with the sword or shears: before the fight with three or more mobs at hand, or when the cut is short; nest1), `nightBed.ts`, `respawnNight.ts`, `deepDark.ts`, `deepDarkWalk.ts` (16f's two quiet walks; the sneak key let go for a step down to every side, the way's next point read as the cell's middle it is, no diagonal step past a corner, and the quiet way from a warden started within 25 blocks every way and ended at 27: mode5), `wardenFlight.ts`, `wardenRun.ts` (from a warden that attacks within 24 blocks: to a place out of its boom that it cannot walk to, looked for again after every leg, else on away at a sprint, never past it and with nothing dug, until it no longer attacks and is 27 blocks and one more for each point of its anger behind, or for 90 s, the next program waiting for the run's end; mode5), `shelterHole.ts` (the night hole the idle routine names, hole1; while the bot sits in it the chores between programs wait, hole2) |
| Task modes | `taskMode.ts` (the task's modes as the brain told them, and the rules of the body a mode changes, each behind a knob: in `deep_dark` the ancient city zone of `ancientCity.ts` is off; mode1); `sneakWalk.ts` (`mc.sneakTo`, the deep dark's skill: the quiet movements with the sneak key held, a step down by a jump with the key held, no step onto a sculk sensor or shrieker; the key the walk's own, since the game saves up a walked step while a sneaking body is in the air and takes it when the key goes up: a saved step spent out of the sensors' reach, the body crouched until a call that needs it upright (the gate of `calls.ts`, set by this walk alone), a chest in reach opened from the crouch; mode2; the key up for the slide down a ladder, `slidesDown`, one that is heard only with no other way, and the second plan with wool and unheard digs, `woolMovements`, `BUILT_PULL`: mode11); `chestShield.ts` with its pure half `chestShieldPlan.ts` (a storage call at a chest in the mode: which sculk sensors with a shrieker behind them hear its lid, the fewest blocks of wool in the lines between them, set crouched; refused with too little wool, and at three warnings where a sensor is left; mode11); `sandTrap.ts` with its pure half `sandTrapPlan.ts` and `trapPhase.ts` (`mc.buryWarden`, the deep dark's kill: the trap round the cell a called warden comes out in, planned from three corners, the wool set over sculk veins by the skill's own click, the sand by one too, the hold out of the boom's reach, and the phase under which the reflexes stand back; mode3; a shrieker as a side of the ring and the retreat after a failed try, `leaveWarden`: mode5; where a called warden comes out, one place a column, `spawnCellOf`, and the ground readied with carpets before the call, `readyGround`: mode6; the body still before a wool's check, its coast after the walk to a stand over, `atRest`: mode9) |
| Iron golems (a task mode) | `golemBuild.ts` with its pure half `golemPlan.ts` (`buildGolem`: the T of iron blocks laid flat, the head last; `healGolem`: an ingot gives 25 health back; both know of no fight and serve any mode), `golemFight.ts` with `golemHole.ts` and `golemStrike.ts` (`mc.fightGolem`: the bot's own golem, which never strikes back, on open ground, any other from a hole one wide and two deep), `golemPhase.ts` (which golem the reflexes let be, in the mode `iron_golem` alone); golem1 |
| The wither (task mode `wither`) | `witherFight.ts` with its pure half `witherPlan.ts` and `witherPhase.ts` (`mc.fightWither`: a room dug out of solid rock at y 0 or lower, the wither's T and an iron golem by `golemBuild.ts` (two with `{ golems: 2 }`), the last skull, the birth waited for round the corner, then behind the golem with an ingot each time it cracks until the wither is dead, and the nether star, spoil thrown out first when no slot is free; the reflexes stand back but for what saves the bot's life; wither1) |
| Ancient cities, every task | `ancientCity.ts` (15k: the zone round a city seen, what is refused and told), `cityPass.ts` (pass1: a program's `mc.goTo` in a city's zone is the sneaking walk, which digs and sets blocks only out of the sculk sensors' hearing, and a walk that comes into a zone goes on sneaking; on a city's ground the chores a warden holds, the night's bed and, in a sensor's hearing, the body's meal wait; pass2: the chores and the meal wait with a sculk sensor in hearing on any ground of the overworld, and 16f's walk out of a warned shrieker's reach sneaks once the warning's 10 s are over, counted from the warning: `leaveSneaksAt` in `deepDark.ts`; mode12: a fight beside a spawner is no longer cut for breaking it while that chore is held: `spawnerKnobs.heldAsked`) |
| Villages and animals | `villagers.ts`, `trade.ts`, `outpost.ts`, `chickens.ts` |
| Hands for building | `buildHands.ts`, `pillar.ts`, `placed.ts`, `tidy.ts` (helper blocks taken down: at a build's end, before a builder leaves, a tower from its top; ct35; at a building task's end, where the site's rule ends too: hole2, `TaskAgent.leaveSite`), `keepClear.ts`, `siteRules.ts` (a site's ground: nothing gathered near it, where a chest stands; site1) |
| Looks and idling | `cosmetics.ts`, `wander.ts` |

Conventions of this directory:

- **Flat, one topic per file.** A pure half that decides (`cagePlan.ts`, `stripPlan.ts`,
  `strongholdPlan.ts`) often sits beside the half that acts (`blazeCage.ts`, `stripMine.ts`,
  `strongholdSearch.ts`). Keep decisions pure so a unit test can reach them without a server.
- **A file opens with why it exists** (a new one always; some of the oldest core files, `body.ts`,
  `program.ts`, `reflexes.ts`, `nav.ts`, `observe.ts`, `blocks.ts`, have no such header): the run
  and death that led to it, the rule it keeps.
  Read that header before changing the file. Many gameplay rules are deliberate decisions of the
  project's owner (what to carry into the Nether, when to flee and when to fight, no caves without
  armour, never dig by hand); a change that breaks one is a regression even when tests pass.
- **Knobs**: a module exports an object such as `flightKnobs` whose fields switch a behaviour, so
  a server test can measure the old line against the fix on the same server.
- **Fix narrowly.** A death is fixed for its case, with the evidence from its trace, not by a new
  general mechanism.

## 7. Eval harness, servers and locks

`src/eval`: `cli.ts` (`npm run eval`), `runner.ts` (one run: a fresh spot in the world, the kit
by RCON, the agent, the checks, the trace), `scenarios/` (the registry: `index.ts` and the files
beside it), `agents/` (who plays), `arena/` (repeatable fights, `npm run arena`).

- A **scenario** is a goal in words, a setup, a success condition (`src/core/conditions.ts`) and
  a budget of seconds and model calls. Ids carry a family prefix: `t` tools, `k` kits, `d` deaths,
  `s` spawn starts, `n` Nether, `e` pearls and stronghold, `g` the End fight, `r` real quantities
  (`p1-portal-from-iron-age` is r1's portal leg), `w` tasks, chat and teams, `nt` night, `p` and
  `q` sub-agents, `f1` the fortress arena, `f2` the water arena, `bw` building, `v` riding, `c`
  cooking and a flooded cave, `cv` caves against mining, `o` coasts, `sm` the ore search below
  ground, `a` bow and arrows, `b` a block placed, `ac` the deep dark (an ancient city, a warden;
  mode1; each starts at the ancient city nearest the run's `--origin`, mode4), `ig` the iron golem (golem1), `wi` the wither
  (wither1), and `z1-...`, the whole runs
  (`z1-dragon-from-nothing`; `z1-complete-minecraft`, the same in a player's words; `z1-first-100`,
  its first 100 minutes). A prefix and number can repeat; the full id is the name.
  `npm run eval -- --list` prints them all.
- **Agents** (`src/eval/agents/index.ts`): `brain` (the agent), `director` (the same with one
  context per milestone), `script` (hand-written programs, no model: shows what the body can do),
  `smoke`, `idle`.
- **Output**: `runs/<time>_<scenario>_<agent>/run-NN.jsonl`, one JSON record per line (model
  calls, programs, events, checks), and `summary.json`. Every run also serves a dashboard and
  saves one record to the statistics (`src/stats`, by default in
  `~/.cache/voxelborne/run-stats.jsonl`). Not a check run (round fw3): `--check` (or `EVAL_CHECK=1`)
  and the agents that test the harness itself (`selfTest`: `smoke`, `idle`) leave none; the trace's
  `run_start` says `check`, so a backfill from traces skips it too. `npm run stats -- remove` takes
  out a run that got in. A check run can be given its scenario's task in other words (`EVAL_GOAL`,
  round rt8: the start, the success condition and the budget stay), to see how a goal's wording is
  read. Since path1 a trace says a walk's long path searches (`path_search`, `src/eval/searchLog.ts`: one record a goal, where
  they came to 2 s or more or the walk was stuck twice; it only listens).

`src/server`: `servers.ts` (the pool), `lock.ts` (one lock per server, in
`~/.cache/voxelborne/locks`), `testServers.ts` (the test servers), `testBody.ts` and `testShards.ts`
(the server-test runners), `ensureServer.ts` (the server of `npm run up`), `agentSeats.ts` (the agent
processes of a server and their agents, ag2).

- **The server of `npm run up`** (round up1, `src/server/ensureServer.ts`). Before anything else is
  started, `npm run up` looks whether a server answers at the game port the agent will join
  (`MC_SERVER`, `--server`; default 25565). One that answers is used as it is, the pool's or the
  user's own; a pool server that is still starting is waited for, and one that ran out of heap
  (it takes connections and no player) is refused with the command that starts it again. When
  nothing answers, the pool server of that number is started as `npm run server:up` and
  `servers:up` do and waited for. It is refused in red, with nothing started, when `MC_EULA` is not
  `TRUE` in `.env` (nobody accepts the EULA for the user), `RCON_PASSWORD` is missing, Docker does
  not answer, one more server does not fit into Docker's memory, or the place is not this PC's
  pool (another `MC_HOST`, ports outside the pool). A server is never stopped by it: the world
  stays up when the command ends, as the box does. Not with `--mode agents --no-agent` (no bot
  joins); an eval and the tests make their own servers, as below.
- **A singleplayer world is a user's usual place** (round lan2, the owner's word of 2026-12-11). The
  guide and the setup skill have the user open a world to LAN at the game port before the start
  (25565; 25566 with `--server 2`, beside pool server 1), and the start takes it as any server
  that answers: no EULA, no RCON password and none of a server's memory is asked for then. The
  code does not tell such a world from a server of the user's own and does not wait for one: with
  nothing at the port and `MC_EULA=TRUE` the pool server is started as before, and one more line
  says that a world opened to LAN there would have been used; without the EULA the refusal names
  both ways, the world first. That the game lets the bot in and keeps it is lan1's
  (`src/body/chatSeen.ts`). The project's own servers stay what the evals, the tests, the build
  aids and every run that is measured use: nothing of this round changes them.

- **Test servers** (round fw1, `src/server/testServers.ts`). The server tests and the eval do not
  run in a world somebody keeps. Their runner makes a server for itself and removes it afterwards:
  slot t of 1 to 12, compose project `voxelborne-test-<t>`, data in `server-data-test-<t>/` of the
  main checkout, ports 25800 + t and 25900 + t. The slot's lock is held from before the server is
  made until it is gone. A server is made only when one more fits into Docker's memory beside the
  pool and test servers that are up. A runner never touches a server it did not make.
  - **A job killed outright** (round fw3; `kill -9`, the terminal gone): each claim of an eval or a
    test runner starts a guard beside it (`src/server/testServerGuard.ts`), a detached process
    whose only tie to the job is a pipe. The job says `released` into it when it gives the server
    back; a pipe that closes without that word means the job is gone, and the guard does the job's
    part (`clearAbandoned`): the runs' containers of the box stopped (they carry the label
    `voxelborne.test.slot=<t>`), the server down, a whole run's world kept beside its trace with a
    note `aborted`, the data deleted, the lock tidy. It says what it did in
    `~/.cache/voxelborne/test-servers.log`. No guard with `--keep`, and none for the supervisor.
    What is left all the same (the guard killed too) is cleared by the next claim or by
    `npm run test:servers -- clear`; both keep a whole run's world where the claim wrote down
    (`if-gone.json` in the server's data). A slot on which a labelled container still runs is
    nobody's to claim or clear, whoever holds its lock.
  - **Server tests** (`test:body`, `test:shards`, `test:file`): a new world of the tests' seed
    (`TEST_SEED` in `src/server/pool.ts`: the recorded places and the tests that use real places
    of that world need it; it is not a setting), difficulty `easy`. Every runner runs the files
    one at a time and sets `easy` again before each (`startDifficulty` in `testBody.ts`, round
    old1): a file that needs another difficulty sets it itself and puts it back. A test file started on its own
    (`tsx --test x.itest.ts`) is refused unless its port is a test server's (`loadEvalConfig`).
  - **An eval's short scenarios**: one test server per lane with the tests' seed; the start by
    command as before (`prepareBot` in `src/eval/setup.ts`: a random spot, the kit).
  - **A whole run** (`freshWorld` on the scenario: the `z1-...` ones): every run gets a server
    with a world of a random seed that nobody has loaded. The bot joins at the world's spawn as a
    player does (`joinAsPlayer`): no command sets it down, clears it or sets the time. The seed is
    in the trace (`fresh_world`), and when the run is over the world is moved beside the trace
    (`run-NN.world`, `run-NN.world.json`), the newest `EVAL_KEEP_WORLDS` under one output root.
    `EVAL_WORLD_SEED` names the seed instead (round seed1): the same land, structures and spawn for
    every run and for a later one again, each still on a server and in a world of its own made
    new. What a seed does not fix (mobs, weather, the dragon's moves) differs from run to run.
    With `EVAL_SPAWN_CHECK=on` (round biome2, `src/eval/spawnBiomes.ts`; the owner's word) the biomes within 64
    blocks of the spawn are read by the client's names (biome1) before the agent starts: a world whose ground there is
    more than two in three ice, snowy mountains, desert, jungle or badlands (biome3) is thrown away (its server and data, no statistics,
    no model call) and the run gets a new server with a new seed, five worlds at most, the last one played. Each try is
    a `spawn_biomes` record, and `fresh_world` names the world played. Off for a local eval unless set.
  - **A server that is named** (`MC_SERVER` set, `MC_PORT` or `RCON_PORT` in the shell, another
    `MC_HOST`, `--resume`) is used as it is, the way every eval ran before fw1.
  - **In the box** (round fw2, `src/eval/boxRuns.ts`): `npm run box -- npm run eval -- ...` starts
    the eval's own command on the PC, which makes the servers as above, and each run
    (`src/eval/worker.ts`) in a container of the box; the box still has no Docker. The run gets
    its task and gives its result as files under `runs/`, so `--out` lies there. The box's
    forwarder passes on the test servers' ports; a box started before fw2 is told to be renewed.
    With a server named the whole command goes into the box, as before. An eval started in a
    container directly (no `npm run box`, no docker program) runs on the pool server the old way.
  - **From the dashboard's Control page** (round fw3, `src/supervisor/ownWorlds.ts`, `runs.ts`):
    an eval's form has World, "a new world" by default. The supervisor is then the half that
    reaches Docker: it claims a test server, starts the run's container with `EVAL_GIVEN_SERVER`
    (and `EVAL_GIVEN_SEED` for a whole run; `givenServer` in `src/eval/ownServers.ts`) and the
    slot's label, and removes the server when the container has ended, a whole run's world kept
    beside its trace. A supervisor that starts again takes its running runs' servers over
    (`resumeOwn`). A whole run is one run per start; a request without `world` (a preset of
    before, the tests) means a pool server as it was. The server tests need no box: no model
    answers there.
  - **A whole run recorded** (round rec1, `src/server/replayRecording.ts`). With `EVAL_RECORD=players`
    the server the eval makes for a whole run records every player who joins, the run's bots, from the
    bot's view: ServerReplay's own config is written into the new data directory before the server's
    first start (third way of `docs/plans/replay-bot-view.md`: no command, nothing to stop).
    The release waits until the mod has packed what it recorded, and
    whoever keeps the world keeps the recording and the server's log beside it:
    `run-NN.replay/players/<uuid>/<time>.mcpr` (ReplayMod's format) and `run-NN.server.log`. Not for a
    short scenario, a named server or a run of the Control page.
  - **One recording a run** (round rec3, the owner's word of 2026-12-16). A run is recorded as one file
    from the bot's join to its leaving and never in pieces. Until then a recording could be cut
    (`EVAL_RECORD_PIECE`, the cloud's 30 minutes, so that a VM taken away left the pieces before); each
    piece after the first began as a new join of the player, so a video made of them lacked about half a
    second of the game at every seam, every piece wanted its own camera path and render, and a piece that
    began in a boss fight had to be given the boss bar it lacked (rec2, `replayPieces.ts`: removed with
    the pieces). The setting is no longer read, the mod's config never restarts a recording, and the
    cloud's `--record` is `on` or `off`. The price is the owner's choice: a server that is killed leaves
    no recording of its run.
- **Runs in the cloud** (round cloud1, `src/cloud`, `cloud/vm`, `docs/plans/cloud-runs.md`). One VM per
  run on Google's Compute Engine, a Spot VM unless `--standard`: the Minecraft server in Docker and the
  agent as a process beside it (the VM is the sandbox there, so no box), the run an eval as above with
  the server and the new world the eval makes itself.
  - `npm run cloud -- image` makes the VMs' image (Docker, Node, the server's image, the packages;
    `cloud/vm/setup-image.sh`). It holds no code that changes and no key: each run fetches the
    committed code (`git archive HEAD`, in the bucket under `code/<commit>.tar.gz`), so the image is
    made again only when its parts change.
  - `npm run cloud -- run --bots A,B` starts a batch: a VM per bot, each a whole run
    (`z1-dragon-from-nothing` unless `-s`) with the bot's personality (`BRAIN_PERSONALITY=on`,
    `BRAIN_CHAT=on`, the name as `EVAL_BOT_USERNAME`; `--no-personality` for a plain eval) and
    recorded as one file (`--record`, on unless `off`; rec3). Each run's world has a seed of its own, drawn
    on the PC and written into its job (`EVAL_WORLD_SEED`; round seed2), so a batch's worlds can be
    played again: `--seeds-of <batch>` gives a new batch that batch's seeds, run by run (24 runs of
    one personality, then 24 of another in the same 24 worlds; `again` keeps a run's world too),
    and `--seed <n>` one seed for every run. A drawn seed's run judges its spawn (biome2: `EVAL_SPAWN_CHECK` in its
    job, unless `--any-spawn`): the VM's status names the world played, and `status`, `again` and `--seeds-of` go by
    it. A name may stand several times in `--bots`, and a batch
    that the project's quotas do not hold (instances, addresses, cores, the disks' `SSD_TOTAL_GB`)
    is refused before its first VM. A VM is told its run as metadata (the job: no
    secret), and **the model's key reaches it over SSH only**: the key file on the PC
    (`~/.config/voxelborne/run.env`, `CLOUD_KEY_FILE`; form: `cloud/run.env.example`; it holds
    `MC_EULA=TRUE` too) is copied to each VM when its run is started (`cloud/vm/start.sh`) and is
    never in an image, the bucket, metadata or the repository. `--env` refuses a name that reads
    like a secret.
  - On the VM `cloud/vm/run.sh` runs the eval and copies to the bucket
    (`gs://<bucket>/runs/<batch>/<vm>/`): every minute the trace, the summary, the eval's console,
    and the server's log; at the run's end the recording (one file, packed only when the bot has
    left: a VM taken away leaves none; rec3), the world's seed (`run-NN.world.json`) and the run's record of the statistics too.
    The world as the run left it goes only with `--world` (packed, `run-NN.world.tar.zst`; round
    world1), and nothing else of the VM does: its disk is deleted with it. `status.json` there says
    where the run is. At a shutdown (the VM taken away, its time limit, a delete) it has about 30
    seconds: the status and the trace go first. A run has five hours (`--hours`, `CLOUD_HOURS`;
    never more than its scenario's budget): the eval ends it in order then (`EVAL_MAX_SECONDS`,
    `cappedBudget` in `src/eval/stages.ts`: a timeout with the trace closed). The VM ends an eval
    that is still there half an hour later, and Google deletes the VM 45 minutes after that
    whatever happens (`--max-run-duration`). When its run is over the VM deletes itself if the role
    for it exists (`npm run cloud -- setup --self-delete`: one permission, bound to each VM on
    itself); else `npm run cloud -- sweep` or the time limit removes it.
  - `status <batch>` tells the runs apart (running, done with the outcome, preempted, gone without
    a word, held), `again <batch>` starts the lost ones on new VMs (`...-r2`) with the same code
    (`--standard`: on VMs that are not taken away), `fetch <batch>` copies the data to
    `runs/cloud/<batch>` (from there `npm run stats -- backfill` and the overlay's replay of a
    trace work as for a local run). A run that ended, by a death too, is never started again. A
    batch's statuses that cannot be read are refused, not read as none: every run that is over
    would look like one to start anew (round hold1).
  - `run --hold 6,14` writes those runs into the batch without starting them and `start <batch>
    [numbers]` starts them later (a second batch beside the last runs of a first, 24 VMs being the
    most); `--code-of <batch>` runs the commit that batch ran, so that two batches to compare run
    the same code. `tools/cloud/watch_batch.py <batch>` watches a batch from the PC: lost runs
    started again, VMs that stay swept, held runs started when another batch's run of the same
    number is over.
  - A batch kept going (round keep1, the owner's word of 2026-12-13: all 24 running all the time, each
    new run in a new world): `more <batch> [count]` adds runs numbered on (25, 26, ...), each with the
    job of one of the batch's first runs in turn (bot, profile, code, scenario, limit, settings) and a
    new seed; `watch_batch.py <batch> <minutes> --keep 24 --until <time>Z` calls it whenever fewer runs
    than that are going (a lost run counts as going: `again` starts it in its own world) and adds none
    after that time.
  - The owner's two-hour rule (round keep2, 2026-12-13): `watch_batch.py ... --cull 120` judges each running run once,
    two hours after its start. It goes on with 7 blaze rods, 12 ender pearls (eyes counted) or in the End. Any other run
    is stopped: its VM and its files in the bucket are deleted, and its status is written `done` with the outcome
    `culled`, so it is never started again and the keep adds a new run for it. `--share <other batch>` counts that
    batch's runs going toward `--keep` (a batch of new code beside the last runs of an older one).
  - A batch let run out (round keep3, the owner's word of 2026-12-14): `--no-again` starts no lost run again; its
    status is written `done` with the outcome `lost`, and the watch ends when the other runs are over.
  - Settings: `CLOUD_PROJECT`, `CLOUD_ZONE`, `CLOUD_BUCKET`, `CLOUD_SERVICE_ACCOUNT`, `CLOUD_TAG` (the
    machines' network tag, `run-vm`, which the firewall rule for SSH names), `CLOUD_MACHINE`, `CLOUD_DISK_GB`,
    `CLOUD_HOURS`, `CLOUD_KEY_FILE`; unset, they follow Google's CLI's project (`<project>-runs`,
    `run-vm@<project>`). The project opens no port of a VM: SSH goes through Google's tunnel
    (`npm run cloud -- ssh <vm>`). Its `--dashboard` forwards port 8770, where nothing on the VM answers: an
    eval's dashboard takes any free port, and the VM does not build the page.
- **One job per server.** The agent, an eval run and the test runners take their server's lock
  themselves. `tools/coordinator/lockrun.ts` runs any other command under a pool server's lock (a
  series file, a scratch tool).
- **Whose lock.** A lock is looked into only on the machine that wrote it. Which machine: its own
  id where it has one (macOS, whose hostname changes with the network; `src/core/machine.ts`,
  ct44), else the hostname (a container: the box's). An agent ends in order on Ctrl-C, SIGTERM and
  SIGHUP and gives its lock back; `npm run up` waits for it (`src/upStop.ts`).
- **Agents beside each other.** `npm run agent -- --beside` joins a server that an agent process
  holds, with no lock of its own (`seatBeside` in `lock.ts`; round ct3): a town's site managers are
  a process each, and the first one starts the others so. Never beside an eval or a test run. Launch on the Control page
  starts an agent so where an agent plays (round ag1, `refuseServer` in `src/supervisor/runs.ts`): with a name of its own
  and no recording; an eval or arena run there, or an agent where an eval plays, stays one run per server.
  A lock a killed run of the box left behind (a process of the box holds it, and no run container of the box is, or may
  be, on the server) is no agent to sit beside: the start clears it, looked at again at that moment, and goes on as on
  a free server (round ctl7, `clearLeft`; the list's `boxLocks[].startClears` tells the Launch form). A run's container
  shares the box's processes, so a stop of the box before its runs kills them outright with their locks:
  `npm run box:down` and the Box card's Stop refuse while runs are in the box (the card also while a process of the
  box holds a server's lock) and, forced (`npm run box:down -- --force`), stop the runs first; Docker Desktop's stop
  of everything does not.
  Agents beside each other are teammates while both play (round ag2, the owner's word: `src/server/agentSeats.ts`). Each
  agent process of `npm run agent` keeps a file of its own beside the server's lock
  (`server-<host>-<port>.agents/<pid>-<token>.json`, written every 5 s, looked into as a lock is) with its agents, its
  sub-agents in the game and its status lines of the last minute, and reads the others'. Their agents are its agents'
  teammates (`TaskAgentOptions.serverMates`: the world's board, `mc.give`, the desk's rules for teammates; read anew at
  each heartbeat, `agent_mates` in the trace), their sub-agents agents and never owners, and their status lines are said
  to nobody as the process's own are (chat1, once for each agent that hears one). A line the `say` tool says to a
  teammate is a whisper, whatever the model asked (5d: teammates talk in whispers, and a public line names nobody to
  one). An eval run has no seat.
- **Never open RCON to a server another job holds.** Vanilla RCON shares one reply buffer between
  connections, and the replies mix. A job of several processes shares one connection through
  `src/server/rconRelay.ts`.
- The pool's worlds live in `server-data/` (server 1) and `server-data-<n>/`; a test server's in
  `server-data-test-<t>/` until it is removed. The servers are Fabric by default with pinned mod
  versions (`compose.yaml`); `MC_SERVER_TYPE=VANILLA` gives the plain server.

## 8. Building (`src/build`, `pipeline/`)

- `src/build` reads and writes Sponge `.schem` files, compares a structure with the world
  (`diff.ts`), orders the work as a survival player can do it (`order.ts`), lists the materials
  (`materials.ts`) and executes it through the body's `buildHands.ts`. The tools for the model are
  in `agentTools.ts` and `packageTools.ts`.
- `pipeline/src/building_inference` is the `/v1` service: an LLM drafts a building as JSON, code
  turns it into a `.schem`. `pipeline/src/settlement_planner` plans a settlement and hands out work
  packages. Both are optional: without them the agent builds from the structure library.
  `npm run pipeline:setup` makes the Python environment (Python 3.12 or newer);
  `npm run up` starts everything together.
- **The switch** (round sw1, `src/build/buildSwitch.ts`). `BRAIN_BUILD` is the switch of the whole
  building part. For `npm run agent` and `npm run up` it is off unless set (`AGENT_BUILD_DEFAULT`): a
  design is a long answer of a large model and a settlement is dozens of them, real money that
  nobody is to spend without having meant to. Off, the agent has no build tools, and a task the
  router gives a building group (without a router: the goal's words) is not worked at all
  (`TaskAgentOptions.closedGroups`): it ends before its first turn as given up, a red line on the
  console says why, and the agent says in the game's chat at once that building must be switched
  on (in its voice and the asker's language, chat2); the first agent says the same once when it has
  joined (sw1b), so that whoever plays reads it in the game and not only on the console. Without that it would put the house up by
  hand in dozens of programs with no design to check against. `npm run up` then starts neither
  `/v1` nor the planner. With `auto` or `on` it starts both and gives the agent their addresses
  (`PIPELINE_V1_URL`, `PIPELINE_PLANNER_URL`, `AGENT_WORLD_API_PORT`), in the box as on the PC. An
  eval run with nothing set is `auto`, as before. The Control page's form for an agent starts at off.
  An agent launched there with Build tools not off gets what `npm run up` gives its agent (round ctl6, the
  owner's word of 2026-12-15; before, the form sent `BRAIN_BUILD` alone and the agent had the build tools
  with no design service and no planner): before the run's container the supervisor starts `/v1` and the
  planner on the PC unless they answer already and waits for them (`Programs.ensureBuildServices` in
  `src/supervisor/programs.ts`, the step `run-services`; the planner with the agent's bot as its world,
  `ProgramArgs.world`), and the run is given the three addresses (`buildServiceVariables` in
  `src/supervisor/runDescription.ts`). The field says so in red under its help (`OptionSpec.warn`, drawn by
  `OptionField.svelte`). The services are the supervisor's programs: their cards under Services show and
  stop them, and they end with the supervisor, not with the run. An eval or arena run is as before.
  Which models the two services work with is chosen there too (round bmod1, the owner's word of 2026-12-15): the
  form's Design model and Layout model with their providers (`designModel`, `designProvider`, `layoutModel`,
  `layoutProvider`: the run's own fields, never the agent's) and the same fields on the /v1 and planner cards under
  Services. A chosen one is started as `PIPELINE_DRAFT_MODEL`/`_PROVIDER` and `PIPELINE_PLANNER_LLM_MODEL`/`_PROVIDER`
  in the service's environment, which wins over `pipeline/.env` (`serviceModelEnv` in `src/supervisor/programs.ts`);
  empty is the file's, which the cards show. A service that answers already keeps the model it was started with, and
  the run's start says so when another was chosen. No key goes with the choice: the services take theirs as before
  (`pipeline/.env`'s, else the agent's `.env`'s `OPENAI_API_KEY` and `ANTHROPIC_API_KEY`: `pipelineEnv` in
  `src/build/pipelinePaths.ts`, section 9).
- **Whose bots read a settlement's ground** (round eyes1, `src/build/worldEyes.ts`, the planner's
  `service/world_relay.py`; the owner's word of 2026-12-15: every agent that builds reads its own ground).
  The planner calls no agent. A settlement an agent asks for (`plan_settlement`) names a channel,
  `agent:<name>@<world>` (`agentChannel`; `world_channel` of the planner's `POST /settlements`). The world is
  the name the process's memory has for it (eyes1b, `processWorldKey` in `src/core/worldSeen.ts`:
  `world-<hashed seed>`, `-2` for a second world of that seed; the hashed seed alone is the same on every
  pool server, which are made from one `MC_SEED`), and the login's hashed seed where a process keeps no
  memory by world (an eval run). The planner leaves every question about that settlement's ground under it: the
  first survey, each draft's look, a resurvey. The agent's process fetches them by a long poll and answers
  from its own bot and the bots of its process that lend theirs (its sub-agents, `lendEyes`), with the code
  that serves the world API. So two agents of one planner, in one world or on two servers, each have their
  own ground read, and nothing of it needs a port into an agent. This is the way a town's district has had
  since ct1; before eyes1 every other settlement was read through the planner's one world API
  (`PIPELINE_PLANNER_WORLD_API_URL`), which the first agent with `AGENT_WORLD_API_PORT` served: a second
  agent's ground was read from the first one's bot, wherever that stood. An agent that goes on with a
  settlement of before (`heldPlan`, w11) answers under the channel that settlement was asked for with, and
  leaves alone one whose channel names another world; `work_packages` lists no package of such a
  settlement either (`ofThisWorld`: a package's box is numbers that fit any world). The one world API stays for what has no channel: a
  settlement made on the planner's own page, one of before the round, `npm run world-api` and the admin
  mode; a port for it that another agent holds no longer ends `plan_settlement`. `PackageToolsOptions.eyes`
  (false: as before the round) is a test's knob, no setting.
- **Only the task's own settlement** (round own3, the owner's word of 2026-12-15: an agent never takes up a plan
  of another world or one lying about; it does the task it was given). Asked for a fishing village, an agent
  whose `plan_settlement` had failed three times was listed the packages of a beach village of another world
  that the planner still held, and built one. Where an agent knows its world, `work_packages` shows the
  packages of the settlements its process asked for or went on with and of settlements whose channel names
  this world, and nothing else (`thisWorld`, an allow-list: a settlement with no channel names no world);
  `heldPlan` goes on with no settlement that names no world, and a task that asks for its packages with no
  settlement (`goOn`, w11) goes on only with one asked for under its own agent's channel. The planner's POSTs
  whose answer is its model's work (the survey, the composition, roads, the release, a town) are waited for
  with no limit of the agent's side (`PlannerClient.callLong`, through `node:http`: Node's fetch ends after
  five minutes): the composition took 30 to 39 s, the client gave up at 30 s, and the tool dropped the
  settlement under the planner's hands. Every other request keeps its 30 s.
- **A finish while the settlement is not built** (w5b, fin1; `PackageTools.holdFinish`). A successful
  finish of the agent that asked for a settlement is held while the planner has it not ended, up to
  three times, and told to go on with `work_packages`. The hold names the way out for a task that
  asked for the plan alone, and a finish called again with none of the planner's and build tools
  called between is let through: whether the task is the plan alone is the model's to read
  (`PLAN_ALONE`: model-facing text, measured in `docs/phases/fin1.md`; a task to build never took it
  there).
- **A wall round a settlement** (round swall1, the owner's word of 2026-12-15: a wall is bound to nothing like a
  town, it is chosen). `plan_settlement` has `wall` (null, or the block, the blocks to the wall walk from 4 to 12,
  and the sides with a gate: none named is every side); the tool's description says the wall is the planner's and
  not the architect's (model-facing text: `src/build/swall1.series.ts` asks the working model at the two tasks of
  that day, 10 of 10 with a wall where one was asked for and 0 of 10 where not). The planner keeps the choice with
  the settlement (`service/settlement_wall.py`; no new geometry: a town wall's line over the one rectangle), tells
  its composition that the wall is code's, keeps buildings off the border and a way from each gate, and lays the
  pieces as `wall` plots at `POST /plans/{id}/wall`, which the tool asks after the roads and before the release
  (the release lays a missing one itself). The tool's first square is 12 blocks wider for it (`WALL` in
  `src/build/packageTools.ts`: the planner's numbers, held by a test on each side); its answer says the wall in one
  line and its pieces come as work packages after the buildings. A planner that lays none is said in the notes,
  never passed over. The planner's page has the same choice in New settlement, and a Wall button. A town's
  districts are as before: their wall is the town's.
- **An entrance the ground does not give** (round door1, from the same village: three plans in a row were refused
  at their release, each for one large building whose main entrance the composition had fixed to a side no road
  reaches there). Before the roads `plan_settlement` gives such a building the choice of its side back (the
  planner's `auto`: a side a road reaches, a dry one first) and says in its notes where the door is now; one that
  no side of is reached is left out and said, as a building that found no place is. The planner and its release
  are unchanged. The three refused plans, replayed through the planner's service, are released with all ten
  buildings (`docs/phases/door1.md`).
- **Materials.** A design keeps to blocks a survival player comes by while building unless told
  otherwise: no silk touch blocks (coral, ice, ores), nothing unobtainable, nothing priced at a
  boss or a monument. The agent's own designs are `survival` unless `BUILD_MATERIALS=any`. A
  settlement's buildings follow their plan's switch on the dashboard ("Rare blocks"), which starts
  off when agents build and on in admin mode. The drafter refuses a design that names such a block
  (the pipeline's `draft/block_policy.py`, with the lists of `src/build/materials.ts` and one of its
  own); a sea lantern or an end rod is set as a lantern (or glowstone) instead.
- **States.** A draft's block states are held to the states the block has (ct9): the drafter's
  validator checks the model's answer against a table made from this side's minecraft-data
  (`src/build/blockStatesExport.ts` writes the pipeline's `draft/block_state_table.py`; its test fails
  when they differ, and the command to write it again is in the file). The builder's own drop of
  a property the game does not have (`src/build/diff.ts` `holdable`, ct6) stays as the net for a
  structure that did not come from the drafter.
- **Towns.** More buildings than one settlement holds are planned in districts (rounds ct1 and
  ct2, `docs/plans/town-districts.md`): the planner names the districts in one small model answer
  and lays them out side by side with a gate on every shared edge; each district is an ordinary
  settlement with a **site manager**, an agent process of its own with its own sub-agents.
  `src/build/townTools.ts` has the three tools; `src/build/worldEyes.ts` fetches the planner's
  questions about a district's ground and answers them from the manager's bots, so no agent opens
  a port and the planner knows no agent's address (since eyes1 every agent's own settlement is read
  so: above). Site managers share only the planner (which
  district is whose, their messages, the ground's questions): keep it so, because a manager's
  process may run on another machine. A district's packages are its own team's. The agent that
  asked for the town starts the other site managers as child processes (`src/brain/town/managers.ts`,
  ct3: names and cores dealt out, ended in order with it, waited for when its own task ends); one
  started by hand with the same goal sentence does the same work. A town's site managers are
  never sub-agents (the tools' split hint says so to the planning step, ct4). The asker passes its
  owner's task on to all of them as a message once the town is planned, and starts them again
  when its own task is taken up again (ct12). How many builders the owner asked for every manager
  is the town's (`plan_town`'s `builders`), read there by each manager's hive as the owner's number
  (`ToolHandler.askedAgents`, ct32), and a district's own store is the planner's to tell
  (`groundSaid`): a manager's planning step once took another district's chests for its own. A town can have a wall (ct19, ct20): the town call
  decides it, the planner lays one closed line round all districts when the last one is planned,
  and each district's towers and stretches are `wall` plots and packages of that district, on its
  own ground, so no cell is two districts'. No district plans or builds a wall piece of its own,
  and nothing digs through the wall: it has gates. How close the buildings stand is one of three
  levels the planner's models choose (ct21: `dense`, `normal`, `loose`; `DENSITIES` in
  `src/build/packageTools.ts` is the planner's table, kept the same by a test on each side); a
  district may be a rectangle (ct22); and a building's footprint is whatever fits it (ct23): a
  task that caps every building at one size gets a town of boxes. `src/brain/town/town.series.ts`
  runs two of them on a pool server with no model, `townBuild.series.ts` with a model (ct4's run:
  it costs money).
- **A site's rules** (round site1, `src/body/siteRules.ts`; the owner's word after the beach village, 2026-12-08: its
  builders took their sand from between their own plots and set five chests over the site). Three rules, each with a
  knob (`siteRulesKnobs`): nothing is gathered within 16 blocks of a site (`GATHER_MARGIN`: `mc.collect` leaves those
  blocks out inside its search and says so when nothing else is left, with the nearest ground off the site;
  `mc.digDown` and `mc.stripMine` do not begin there), in building work (a task that builds or a part of one; round
  chk3, the owner's word of 2026-12-10: site1 held it for every agent of the process once a site was known, and a
  survival task's gathering near a site is as before site1, `siteRulesKnobs.gatherBuildingOnly`); in
  building work `mc.collect` leaves out what water touches; and in building
  work a chest or barrel a program sets stands on dry ground under the open sky, not in a pit, not on ground planned
  for a building, and within two blocks of the store that already stands within 16 (one store a site). A site is
  what `src/body/keepClear.ts` knows: a planner's plots, buildings, roads and walls, and since this round an agent's
  own designs and builds (`BuildTools.keepSite`; one that is complete `stands`: only the gathering keeps away). Since
  site2 a site is the world's, not the process's: the world's `sites.json` (section 5); since site3 an agent's own
  build closes its box from its start as a settlement's building does (`own`, refused in words of its own). The
  planner's answer, a district's and the planning step's hint say the rules (`SITE_RULES_SAID`): model-facing text.
- **Taking an own build down** (round site5, the owner's word: a begun build is to be torn down too). Every build
  `build_structure` starts keeps its structure (`src/build/ownPlans.ts`, the world's `builds/<bot>/`); a planner's work
  package keeps none and no site of the agent's own (`LibraryEntry.planned`: the plan's sites hold it). `build_take_down`
  runs a build of air where the build set a block (`takeDownStructure`: its ground and water stay) through the same
  machinery, digs top down as a player with helper columns taken down, puts what it dug into a chest near (site5c: that
  only, capped at what the bot carries beyond its start; the supply keeps a crafting table and the body's 4 logs' worth of
  wood, `supplyKnobs.keepWood`, before and after every build), and once
  nothing of it stands frees its ground and box, drops the plan and tells the guard of finished builds
  (`BuiltGuard.forget`) that its blocks are no build's. Stopped, the box stays closed and a call again goes on. A build of
  before site5 has no plan: the tool frees its sites at once and says to take it down with `mc.mine`.
- **A build's spoils** (round spoil1, `src/build/supply.ts`; the owner's yes of 2026-12-15 after Toby's settlement stopped
  at 195 of 930 blocks with 3 free slots and no chest near). What a build digs goes into the chests near; with spoils left
  and fewer than `STORE_SET_BELOW` (9) slots free the supply sets a store of its own: a chest carried, else one given
  (`BUILD_SUPPLY=given`), where site1's rules let a store stand (`chestRefusal`), beside the store that stands first.
  What the command would have given and had no room for is said as no room, with what the inventory is full of
  (`SupplyResult.noRoom`, `noRoomText`: model-facing), not as "No chest near held". `supplyKnobs.setStore`: the knob.
- **Build aids** that a player does not have (exact block states by `setblock`, placing from
  afar, materials given by command, the planner's admin mode) act only with
  `MC_VANILLA=build-assist` and only in a building task. Every survival run stays `strict`.
  The aids send commands over RCON, one connection a process. Several agent processes on one
  server (a town's site managers) send through one relay instead (`src/server/rconRelay.ts`,
  `BUILD_RCON_PORT`, round ct5); `src/brain/town/townSide.ts` holds it for a town's run and puts
  each work package's materials into chests beside its site. Placed from afar every cell is set
  `strict` (no neighbour updates); a pane, bars, a fence and a wall whose sides the structure
  leaves to the game are set once more at the build's end, not strict, so that they join (ct15).
- `pipeline/ui` is the dashboard for all of it. It imports types and pure functions from
  `src/control`, `src/stats`, `src/overlay` and `src/supervisor`, so a change there can break
  its build. Build it with `cd pipeline/ui && npm ci && npm run build`; the image of the box
  builds it itself.

## 9. The container and the safety model

The model writes code that this project runs. Two layers stand between that code and the host:

1. **The sandbox** (`src/body/program.ts`): an empty `node:vm` context. It keeps accidents away.
   Node does not call `vm` a security boundary, and neither does this project.
2. **The box** (`compose.agent.yaml`, `docker/agent.Dockerfile`, `src/container/box.ts`):
   `npm run box -- <command>` runs the same command in a container as an ordinary user, with a
   read-only file system, no Linux capabilities, no Docker socket (of an eval, the part that plays;
   the part that makes its servers stays on the PC and runs no program of the model: section 7). Mounted from the host are only
   `.env` (read-only), the memory directory and the budget's ledger (by default the same one),
   `runs/`, the lock and statistics directory, `structures/`, `llm-providers.json` and the
   Minecraft client's jar (read-only, for the dashboard's item icons). The Minecraft servers stay on the host, as a user's
   singleplayer world opened to LAN does (it is reached at a pool server's game port); a port
   forwarder keeps every address the same inside.

**The box is the agent's place by default** (round sw2, `src/core/runtime.ts`): `AGENT_RUNTIME` is
`docker` unless it is set to `node` by hand. `npm run up` starts the box itself (a box that runs is
left as it is; one that lacks a port this start needs is renewed when no run is in it, and else
the start is refused) and the agent in it, a one-off container named `voxelborne-up-agent-<pid>`.
After a change `npm run up` alone is enough (round up2): the agent's container is built from the
checkout at every start, and a running box whose forwarder and dashboard are of another commit
than the checkout (`boxBehind` in `src/container/box.ts`: the commit the image wrote down, read
from the containers) is renewed when no run is in it; with a run in it the box is left and a note
says so.
When Docker does not answer it says so in red and starts nothing: it never falls back to the PC.
`npm run agent` on the PC is refused with `docker` and names the way into the box; inside a
container (`AGENT_IN_BOX`, set by `compose.agent.yaml`, or Docker's `/.dockerenv`) the setting is
not asked. The queue's commands (`--add`, `--list`, `--cancel`) start no agent and work anywhere.
An eval run, the tests and the series files are a developer's own commands and are not held.
With building on, the box reaches `/v1` and the planner on the PC (`BOX_OUT_PORTS`, default
`8768 8766`); the ground of an agent's settlement is read by the agent itself, which fetches the
planner's questions over that same way out (eyes1, section 8). The planner's one world API, for what
has no channel, is the first building agent's bot behind a port the box publishes on 127.0.0.1
(`BOX_WORLD_API_PORT`, 18770).

What the box does not protect: the network is open (the model's API, and the host's own ports
through `host.docker.internal`, RCON among them); the agent process holds the model key; a
program that got out could read and write the mounted directories. Use a model key of its own
with a spending limit.

Rules that follow for any change:

- No secret in the repository or in an image. Keys live in `.env` only (the build services' own,
  when they have any, in `pipeline/.env`; the cloud's in the key file of section 7, outside the
  repository); `.dockerignore` lets named paths into a build and nothing else, and
  `src/container/box.test.ts` keeps it so.
- `npm run box` passes on by itself only the variables the agent reads, and never one whose name
  ends in `KEY`, `KEYS`, `TOKEN`, `SECRET` or `PASSWORD`; a variable named with `-e NAME` is passed
  on purpose (prefer it to `-e NAME=VALUE`, which puts the value on the command line). The build
  services (`pipelineEnv`) get none of the starting process's variables with such a word anywhere
  in its name; only when `pipeline/.env` sets no model key of its own (`MODEL_KEYS` in
  `src/build/pipelinePaths.ts`) do they get the agent's `OPENAI_API_KEY` and `ANTHROPIC_API_KEY`,
  read from its `.env`. The planner reads those two names from its environment only, never from
  `pipeline/.env`: one of them written there leaves the planner with no key unless
  `PIPELINE_PLANNER_LLM_API_KEY` is set there too. The settings whose names only read so
  (`PIPELINE_MAX_CONCURRENT_JOBS_PER_KEY`, the drafter's `..._TOKENS`) are named in
  `src/core/plainSettings.ts` and passed on (ct11); a new one of pipeline/ is added there or to its
  list of secrets, and a test fails until it is.
- Services bind to 127.0.0.1 and check the `Host` header. Only the game ports are open to the
  LAN, and the servers run in offline mode: anyone in the LAN can join under any name. Do not
  expose them to the internet. A singleplayer world opened to LAN is the game's own to open: it
  listens on every interface too and lets in a player whose account it could not check (lan1), so
  the same holds there, and the guide's Safety page says it for both.
- A service on 127.0.0.1 is reached by the browser on the same PC: a page of any site can send it
  requests, and a page whose name is pointed at 127.0.0.1 (DNS rebinding) can read the answers. So
  every service answers only under its own names (`Host`) and takes no write from another site's
  page (`Origin`): the dashboard, the supervisor, and since sec1 the world API, which serves no
  page and so refuses every request a browser marks as a page's (`worldApiRefusal` in
  `src/build/worldApi.ts`). Since sec2 the pipeline's two services too (`BrowserGuard` in
  `pipeline/src/building_inference/api/browser_guard.py`, the planner's as well): their names
  are a loopback one, the address a connection came in on and those of `PIPELINE_ALLOWED_HOSTS`
  and `PIPELINE_PLANNER_ALLOWED_HOSTS`; the planner's own page, the dashboard's dev server and a
  link followed to it pass, a frame does not; FastAPI's docs pages are off in both (scripts from a
  CDN in the service's own origin). A new service does the same.
- The box is tried on Docker Desktop (Windows, macOS). On Linux `host.docker.internal` does not
  reach ports published on 127.0.0.1; that path is untested.

## 10. Tests

| Kind | Files | Run | Needs |
| --- | --- | --- | --- |
| Unit | `src/**/*.test.ts` (about 940) | `npm test` | nothing; the brain runs on a scripted model and a fake body |
| Server | `src/**/*.itest.ts` (about 650) | `npm run test:body`, `npm run test:shards`, `npm run test:file -- <file>` | Docker with room for one more server (the runner makes it) |
| Series | `src/**/*.series.ts` | by hand, the command is in each file's header | most a model key and no server (a little money); some a pool server (`townBuild.series.ts` a model key too; `chatSeen.series.ts`: a singleplayer world opened to LAN, its player typing); `vines19f2` to `vines19f4` neither; some measure traces that are not in the repository; minutes to an hour |
| Eval | scenarios | `npm run eval` | Docker with room for one more server, or a named pool server; for `brain` and `director` a model key, and it costs money |
| Python | `pipeline/tests` | `pytest` in `pipeline/` | the venv of `npm run pipeline:setup` |

- Server tests build what they need in an arena in the sky over RCON (`src/body/testing/arena.ts`)
  or lay a recorded piece of a world into it (`src/body/testing/fixtures/sites/*.json.gz`, made
  by `dumpSite.ts` and `regionSite.ts`, and by `replaySite.ts` from a run's ServerReplay recording at a time).
- A test named after a round (`piglinPair12r.test.ts`, `piglinPair12r.itest.ts`) pins that
  round's case; keep it with the code it guards.
- CI (`.github/workflows/build.yml`) starts from Actions → CI → Run workflow (on the branch chosen there). It runs
  `npm ci`, the typecheck and the unit tests on Node 22.
- A test that waits for something that does not hold the event loop (a timer the code unrefs, the looks' thread, a
  child's exit) imports `src/core/testing/keepLoop.ts` (pub12): Node 22 ends the file's process otherwise and cancels
  that test and every test after it in the file; Node 24 does not, so the fault shows only in the CI.
- Text files are checked out with LF line ends on every system (`.gitattributes`, pub11): some unit tests
  compare a file's text with what the code writes and fail in a checkout with CRLF.

Before handing in a change: `npm run typecheck` and `npm test` always; the server tests of the
touched topic for a change in `src/body`; an eval run of a fitting scenario for a change in what
the model reads. Say which of these ran and what they showed.

## 11. How to add things

- **An `mc` function**: the method with its doc comment on `McApi` in `src/body/api.ts`; its
  binding in `createApi`; its name in `SYNC_NAMES` or `ASYNC_NAMES` in `src/body/program.ts`; its
  line in `src/brain/apiReference.ts`. The compiler fails while one of them is missing. Then a
  unit test and a server test.
- **A reflex or guard**: a module with a pure decision function and a knobs object; wired into
  `tick()` of `src/body/reflexes.ts` through `takeOver` or `preempt`; a unit test of the decision
  and a server test that measures with the knob off and on.
- **A tool for the model**: a strict `ToolDefinition`; handled behind a `ToolHandler`
  (`src/brain/toolHandler.ts`) passed to the brain as an extra, the way the build and sub-agent
  tools are. A tool that waits for something that goes on by itself takes its wait from a `Waker`
  and its handler offers `wake` (chat5).
- **A group of tools for some tasks only**: one entry in `TOOL_GROUPS` (`src/brain/router.ts`): what
  it adds, which tasks need it, which only look like it. The router's instructions, its answer's
  schema and the checks are made from the list; no word list. The factory that offers the tools asks
  `routed(route, "<id>", ...)`, as `taskToolsOf` in `src/build/agentTools.ts` does. Add labelled
  tasks for it to `src/brain/router.series.ts`, tasks that must not get it among them, and run it.
  Without the model (`BRAIN_ROUTER=rules`, a call that failed) `routeByRules` gives only the groups
  it names: add its words there when the group must work without the model.
- **A knowledge pack**: a Markdown file in `packs/` in the format of section 5.
- **A task mode** (a kind of task with knowledge, skills and rules of the body of its own; section 5):
  one entry in `TASK_MODES` (`src/core/taskModes.ts`), offered to the router for every task from then on (mode13: no switch), so it
  goes in when its scenarios pass and the router's series hold. Its knowledge is a pack with `when: <id>`; a skill only it needs is an `mc` function as any other
  whose line is in `MODE_SKILLS` of `src/brain/apiReference.ts` and not in the reference every task
  reads: the pack tells the model of it, in the table's words (a test holds both; mode2); a
  rule of the body it changes reads `inTaskMode(bot, "<id>")` (`src/body/taskMode.ts`) behind a
  knob, so a server test measures the line against it. Its scenarios name it (`Scenario.modes`) and
  start where the task plays (`src/eval/deepDarkStart.ts` is the deep dark's). Add labelled tasks,
  tasks that must not get the mode among them, to a series as `src/brain/mode1.series.ts` and run
  it and the router's own (`router.series.ts`), whose instructions every mode makes longer. What a mode changes must change nothing for a task without it: a unit test holds each such
  place to what it was.
- **A model provider**: for an API in a known format, an entry in `llm-providers.json`, no code.
  A new built-in one: `LLM_PROVIDERS` and `PROVIDER_DEFAULTS` in `src/brain/config.ts`, a case in
  `src/brain/llm/clients.ts`, a client that implements `LlmClient`, and its key in `PROVIDERS` of
  `.agents/skills/setup/scripts/look.mjs` and in the setup skill's table (`src/core/setupSkill.test.ts`
  fails until both have it).
- **A condition**: the union member and its case in `evaluate` in `src/core/conditions.ts`; if
  the model may use it in a plan, its schema in `CONDITION_SCHEMA_DEFS` and its case in
  `parseCondition` in `src/brain/plan.ts` (`src/brain/tools.test.ts` lists the types and fails
  until the new one is there; give it an example there too, so the parser is tried on it), and a
  line in the prompt.
- **A scenario**: an entry in `src/eval/scenarios/index.ts` or a file beside it. A whole run from
  nothing sets `freshWorld` (its own world of a random seed, no start by command); a scenario that
  needs a kit or a place does not.
- **An eval agent**: implement `AgentAdapter` (`src/eval/agents/agent.ts`) and register it in
  `src/eval/agents/index.ts`.
- **A setting**: read it in the module that owns it (the model's, the memory's and the owners' in
  `src/brain/config.ts`), give it a default in the code that works with nothing set, and document it on
  `guide/reference/settings.md`, in its topic's table. It gets no line in `.env.example` (round
  env1, the owner's word: `.env` is no list of flags): that file holds only what a start needs
  set, and `src/core/guide.test.ts` fails when it grows a line or when the page has a row whose
  variable the code does not name. If the box must pass it on, check the prefixes in
  `src/container/box.ts`.
- **The name of the agent nobody named** (`Toby` since toby1; `Dieter` before): `DEFAULT_BOT_NAME`
  in `src/brain/spawn/settings.ts` and a profile `profiles/<Name>.md`. `src/core/guide.test.ts`
  names the pages that say the name and fails until they follow; `src/brain/spawn/spawn.test.ts`
  keeps the profile files, the sub-agents' names and that name apart and complete. A user's own
  `.env` may name the bot (`MC_USERNAME`) and wins, so a new default does not reach a setup that
  names one; and an agent's memory, its queue and its player in a world go by its name.
- **A benchmark series** (round bench1): `npm run stats -- export` writes `guide/benchmarks/data/<id>.json` from stores,
  traces and folders of any machine; the site's build checks each file and reckons every figure from it
  (`src/stats/benchmark.ts`), so no page and no component holds a result, and none is made up. By hand go into a file
  only `evidence`, `note`, `code` and `pricesAsOf`, and `prices` where the project's table has none. The
  first ones are of round bench2 (its record is private), one series for each version of the code and model; a run whose model's account had no money left (`no_credit`) does not
  count. `--aim fast` marks a series that looked for a fast run (bench3, the owner's word): a short limit and slow runs
  stopped, so it stands on `guide/benchmarks/fast-runs.md`, with no comparison to and no common table with the series that
  were made to finish the game; picked runs (`--selected`) have no rate and stand after the complete series.
  The newest stand on top (bench5, the owner's word): series (`byNewest`), a series' runs and the comparisons.
  A new field gets its check in `seriesProblems` and its row in `guide/benchmarks/data.md`; the file is public, so it takes nothing that names a machine, a person or a time of day.
  What the site's build imports from `src` may need no package (the workflow installs the guide's alone; a test holds
  it). The `Benchmark...` tags registered in `guide/.vitepress/theme/index.ts` are the only ones a page may have.
- **A page of the guide, or a change to one**: the pages are `guide/*.md` and
  `guide/reference/*.md`; a new one gets its line in the sidebar (`guide/.vitepress/config.ts`)
  and in the contents of `guide/README.md`, which is the site's first page. They say how the
  project is used, in few words: how it is built stays here. A page has to read on GitHub and on
  the site alike, so pages link to each other by relative paths with `.md`, and a file outside
  `guide/` is named in code font and never linked (on the site it would lead nowhere). Every
  command, flag, setting and default a page names is checked against the code before it is
  written; `src/core/guide.test.ts` holds the commands, the settings and the links with their
  headings to it, and `npm run build` in `guide/` fails at a dead link. A code span stays on one
  line: the site reads a line that begins with `<name>` as HTML, whatever backticks stand round
  it, and its build fails (the test holds that too). A changed command, flag or default changes
  its page in the same round.
- **A change to what a first start needs** (a requirement, a line of `.env`, the world the agent
  joins, what `npm run up` says or refuses): `guide/getting-started.md` and the setup skill
  (`.agents/skills/setup/`, doc2) say the same thing, the page to a person and the skill to that
  person's coding agent, so both change in the same round. The skill's rules are the owner's and
  stay: it looks before it changes anything, every step waits for the user's yes, the Minecraft
  EULA and the model key are the user's own, the world is the user's to choose and to open in the
  game (lan2: the skill touches no world and nothing of the user's Minecraft), and the container
  is kept. Its text is instructions for an agent: reword it on purpose, not as a tidy-up. The
  first way of both is the singleplayer world opened to LAN, the second the project's own server
  (lan2); what they say of the game's screens was read in the game and is held by no test, so it
  is read there again when the game's version changes. `scripts/look.mjs` runs before `npm install`, so it is plain Node with
  no package, and it repeats three things of the code (a server's memory, the providers' keys, the
  ports); `src/core/setupSkill.test.ts` fails when they differ, and holds the skill's commands,
  settings and paths to the repository. The directory is `.agents/skills/`, the format's neutral
  place; a tool's own directory beside it would carry a brand in its name (section 13), so an
  agent that does not look there is led to the skill by the paragraph at the top of this file.

## 12. Rounds, records and names in the code

The project grows in small rounds. A round has an id (a counter and a letter, `8m`, `12r`; a
suffix digit marks a follow-up, `10o2`) or a themed one, a word and a counter (for example `w12`,
`ct24`, `rt6`, `nav1`, `ov3`, `stats1`, `ctl7`, `llm4`). One round is one change with its
evidence. "The owner" in this file is the project's maintainer, whose word decided many of its
rules; an agent's owner is a player who may give it tasks (section 5).

- Comments, test names and identifiers carry the id (`castLake9o`, `ghastDeadEnd9t`), and comments
  cite the round's record as `docs/phases/<id>.md`.
- Run labels such as `z11j-s4` name an eval run and its server; comments use them as evidence.
- Commit subjects start with the round: `12r: <what changed>`.

`docs/` holds these records; the code's comments, this file and a few printed texts cite them:

| File | Content |
| --- | --- |
| `docs/DEVELOPMENT.md` | The long reference: every subsystem in detail, all measurements, and the roadmap with an entry per round. A finished round adds its entry there. |
| `docs/phases/<id>.md` | A round's record: the case, the cause, the change, the tests and measurements, open points. |
| `docs/docker.md` | The box in full detail. |
| `docs/plans/` | Design plans: the box, the dashboard's Control page, runs in the cloud, recordings from the bots' view, a team over several processes, a town in districts. |

Records, comments, tests and commit subjects are written in English, without clock times and with nothing private in them (names,
accounts, home paths, addresses). The owner's words stand translated, and the text says so.

## 13. Name, licence and trademarks

- **Name.** The project is Voxelborne (since 2026-12-04); the package is `voxelborne`. The name
  stands where a thing is the project's face or needs a name of its own on a shared machine: the
  README and the docs, the dashboard's brand and titles, the cache directory `~/.cache/voxelborne`
  (with `-supervisor`), the compose projects `voxelborne-server` (server 1), `voxelborne-server-<n>`,
  `voxelborne-test-<t>` and `voxelborne-box` with
  their containers and image, a supervisor's runs `voxelborne-run-<id>` with labels
  `voxelborne.run.*`, the servers' MOTD. Everything else has a neutral name that says what the
  thing is: the directory `pipeline/`, its packages `building_inference` and `settlement_planner`,
  the settings (`MC_*`, `BRAIN_*`, `BUILD_*`, `PIPELINE_*`, ...), the dashboard's package
  `dashboard`. No earlier name of the project appears anywhere in the repository, the records
  included; do not bring one back. Two values are not names of the project and stay as they are
  because data was made with them: the world seed `mcagent-eval` (`TEST_SEED`; the tests' worlds and the
  recorded places of the drills) and the block namespace `mcagent:unseen` (a value inside stored
  structures and planner packages). Renaming a runtime name orphans the locks, the statistics
  and running containers; do not do it in passing.
- **Licence.** MIT (`LICENSE`). A new dependency needs a licence that allows this: MIT, BSD, ISC
  or Apache-2.0 are fine; anything with copyleft terms (GPL, AGPL, LGPL) is the owner's decision.
  Decided so far (2026-12-19): the packages under MPL-2.0 and PSF-2.0 that npm and pip only install are accepted
  (lightningcss in the dashboard's build; certifi, pathspec and typing-extensions on the Python side); the
  repository holds none of their files.
- **Minecraft is Mojang's trademark**, and its usage guidelines apply to what this repository
  shows the world:
  - "Minecraft" is never the name, the first word or the main part of the name of the project, a
    component, a page, a package or a domain. Use it only to describe, as in "an agent for
    Minecraft".
  - The README keeps the line "NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED
    WITH MOJANG OR MICROSOFT." Nothing may suggest that Mojang or Microsoft made, approved or
    support the project.
  - No file of the game enters the repository or an image: no jar, texture, sound, font, logo or
    official artwork. The dashboard's item icons, the font of the overlay's chat lines (ov3b) and
    the pictures and English title of the overlay's boss bar (ov6) are read from the user's own
    client jar at run time (`src/overlay/icons.ts`); the server
    software is downloaded by the server's image on the user's machine. Recorded pieces of generated worlds (block names in
    `src/body/testing/fixtures/sites/`) are test data of this project.
- **No provider's brand in a name.** "GPT", "Claude", "Gemini" and the like name models the agent
  can use. They are never part of the name of the project, a component, a directory, a package
  or a setting, but to say which provider's API it is for (`GEMINI_API_KEY`,
  `src/brain/llm/geminiClient.ts`), and nothing may suggest that a provider made or endorses the
  project.

## 14. Known gaps

- The setup skill (doc2) was rehearsed, not used: fresh agents were given "Make it work" on copies
  of the repository and held to reading (a fresh clone on a Mac beside a running server and box
  of the project, a pretended Mac with neither Node.js nor Docker, a user who pastes a key and
  says "do everything"; and for lan2's text two more, a user who opens their world without typing
  the port, and a user without the game who says "just accept it" of the EULA). The skill was
  mended after lan2's two, and the mended text was not rehearsed again. No machine was set up with
  it from nothing, `scripts/look.mjs` ran on macOS and, with Docker stopped, on Windows 11 (pub6),
  and nothing else of it was tried on Windows or Linux. A second copy of the project on one
  machine is only told to the user (the server, the box and the dashboard exist once on a
  machine); nothing makes two copies run side by side. One coding agent was tried, with three models; an agent that reads neither `AGENTS.md`
  nor `.agents/skills/` has to be told the file, as Getting started says. The ways to install
  Node.js and Docker that the skill names are other projects' and change without a test here
  noticing.
- The server of `npm run up` (up1) was tried by hand on macOS: a running pool server found and
  used, a pool server that did not exist started with a new world (healthy before the agent's
  container was started; no bot joined it), and the refusals against the real Docker (no EULA, no
  RCON password, another host).
  Not tried: a first start on a machine with no server image, Windows, and a server of one's
  own that is no container of the pool (covered by unit tests only). A singleplayer world
  opened to LAN at the game port is such a server (doc3, lan1): the game's built-in server lets a
  player in whose account it could not check, where a dedicated server in online mode refuses one
  (as the 1.21.11 game behaves), so a bot gets in there without offline mode. A bot of the project
  joined one and chatted with its player (lan1's series), and agents were started on one through
  `npm run up` and the box (lan2, below). A setting emptied in
  the shell (`MC_EULA= npm run up`) does not win over `.env`'s value; only a value does.
- The signed chat lines a bot says it has seen (lan1, `src/body/chatSeen.ts`) are kept for the bots of
  `connectBot`: the agents. The scripted player of the evals, the builder of admin mode, the arena's bots and the
  tools make their bots themselves and have the library's own list, which a whisper and the 21st signed line put
  wrong; they play on the project's servers, where no line is signed. The rule is the 1.21.11 server's; no other
  version was looked at. In a game it was seen once, on
  macOS, in a world opened to LAN with its player typing (`src/body/chatSeen.series.ts`, which needs the
  world's player at the keyboard): kicked at index 17 with the hook off, connected with it on, past 21 signed
  lines too. The checksum's refusal without the hook was not seen in a game. With an agent it was
  seen once (a start by that world's player: eight minutes, three lines of its player heard and seven of its
  own written, four of them whispers, no kick). A LAN world is a server only while its player has it open, and it has no console for the
  build aids.
- The singleplayer world as a first start's usual place (lan2) is a change of the documentation and of two texts
  of the start; what it rests on was tried on macOS only, at port 25566 beside pool server 1, through
  `npm run up -- --server 2` and the box: four starts on 2026-12-11 in one world, one by its player (orders and a
  task in chat) and three with a task from the command line (`docs/phases/lan2.md`: a report of the starts,
  checked against the traces and the game's log). Each joined within 10 seconds of the command with the image
  built, none was kicked, none died, the world's memory was known again each time and the world kept the bot's items between the
  starts; the longest task took six minutes (an iron pickaxe, 12 model calls), and the agent's containers took
  about 0.7 GiB of Docker's memory. Not tried: the default port 25565 with a world behind it (unit tests only; the
  code does not tell a world from a server there), a first start on a machine with no image, Windows and Linux,
  Docker with less memory than a server needs, a world left or closed while the agent plays (its connection ends,
  and a root agent whose bot lost its connection does not join again), the world opened again after the game was
  started anew, a night with mobs, a death, a task of hours, sub-agents and teams (how many players such a world
  takes was not read), building, the `vanilla` profile. One of the three tasks named "the nearest player" and was
  given up: the bot saw no player within the 64 blocks it asked for and looked no further. The world's own
  difficulty and game rules hold there and nothing reads them: the project's runs were made on easy. What the
  guide and the skill say of the game's screens (Open to LAN, Port Number, Allow Cheats, Make Backup, the chat's
  line with the port) was read on the 1.21.11 game's screens in English and is held by no test; what Allow Cheats gives a
  player who joins was not looked at, so both say to leave it off. `npm run up` waits for no world: with
  `MC_EULA=TRUE` in `.env` and the world not open yet it starts the project's server at the port (a line says so),
  and that server then holds the port until `npm run server:down`; a setup of before lan2 has that line. The
  setup skill's new text was rehearsed by reading only (see its own bullet above). The look asks this machine at
  the pool port of `.env`'s `MC_SERVER` (1 when none), as `npm run up` does: with `MC_HOST` set to another
  machine, or a port set in the shell, its world line says what holds for the default. 1.21.11 is not the game's
  newest version, and a world of a newer one is not to be loaded in it (the game's own warning); how the launcher sets a version up was not read and is not said.
- A box of an older commit (up2) is told by its commit alone: files changed since are in the agent's
  container (built from the checkout) and not in the dashboard and the forwarder until the next
  commit's start. Every commit renews the box at the next `npm run up`, whatever it changed. Tried on
  macOS; not on Windows.
- The two switches (sw1, sw2) were tried by hand on macOS without a model: the red refusals, the
  box renewed for its new ports, `/v1` and the planner answering inside the box, the way from the
  PC to a listener on the world API's port in the box, the agent's container started and ended by
  `npm run up`. Since then settlements were planned in the box with a model and the planner's
  questions answered by real bots there (eyes1, below), but nothing has been built there yet; nothing
  was tried on Windows. A box started before
  sw2 is renewed by the first `npm run up` with building on, which is refused while a run is in
  it. In the box the planner's port is the one named (`--planner-port`), never the next free one,
  and the dashboard's pipeline view knows 8768 only. `--mode admin` stays on the PC. A second
  agent in the box (a town's site managers are child processes of the first) shares the one
  published world API port; since eyes1 nothing an agent builds is read through it.
- The build services of an agent launched from the Control page (ctl6) were not started by a real launch:
  unit tests with a fake Docker and a fake starter, the form's field rendered from the real option, the
  box's ports read from a running box. No supervisor of the round's code ran, no service was started by
  it, no agent built with it. The services end with the supervisor while a run's container goes on: an
  agent that plays past its supervisor's end has addresses nothing answers at. The box has one port for
  the planner's one world API: a second run that builds is given the two addresses and no port (the
  review still shows that run the port). Since eyes1 that costs such a run nothing: its settlement is
  read through its own bots, on its own server. A planner that answers already is left as it is,
  whatever its one world API is (eyes1: a card's planner with no observer no longer refuses a launch).
  The port answering is what is waited for, 120 s, not `/v1/health`. An eval run from the page gets no
  services: its `.env` decides, as before.
- The task's own settlement only (own3) is unit tests: not seen in a game or with a model. A settlement made on
  the planner's own page has no channel and is shown to no agent that knows its world: agents cannot build one
  until the page names a world. An agent with no settlement of its own is still shown the open packages of other
  agents' settlements in its world (a teammate that helps), and the list does not say whose they are. A task
  taken up again goes on with its agent's unfinished settlement of the world, whichever task asked for it. A
  planner that takes connections and never answers holds `plan_settlement` until the task is stopped.
- A settlement's own wall (swall1) and the entrance mended before the release (door1) were not seen in a game:
  unit tests on both sides, the planner's test that builds a walled settlement through with its own world, the
  three refused plans of 2026-12-15 replayed through the planner's service, and the two models asked a few times
  (the working model for `wall`, the planner's for one composition). What a wall costs a survival agent is not
  measured (359 cells of line on that village's ground, two thick and five high: thousands of blocks of one
  material, after the buildings). A planner started before the round ignores the wall and the tool's notes say "no
  wall"; the planner and the agent are started anew together. The ground inside the wall is 12 blocks narrower: an
  area the task named is not widened. Where the line is water the wall stops at the bank, and every building
  stands inside it (no boathouse beyond). The model chose cobblestone at 5 high each time for that village. A
  building given another entrance side has its door where the ground gives it, which can be away from the square
  the composition had in mind; a building left out is planned nowhere else. The planner's page was checked by its
  type check and its build and looked at once in the browser against a planner with data of its own (a walled
  settlement on flat ground, its wall laid); a settlement made there is no agent's to build (own3).
- Every agent reading its own ground (eyes1) was tried once in a game, in the box on macOS on 2026-12-15
  (`docs/phases/eyes1.md`, section 6): two agents beside each other on a test server, 640 blocks apart, each
  asked the real planner for a settlement of two cottages (its drafter a hut, its one world API an address
  nothing answers at). Each survey held the gold pillar set at its own site (tops 79 and 99), every look of
  the builds came through the agent's own channel, and after the planner was started again the agents
  answered on by themselves. The same agent at the same place in a second world of that seed, on another
  test server, got a settlement of its own (eyes1b). Not tried: a settlement built (its packages were left
  open), the real drafter, a sub-agent's lent eyes, a launch from the Control page, `npm run up` itself, a
  team's worker process, Windows. Seen there: the planner's build slots
  (`PIPELINE_PLANNER_MAX_PARALLEL_BUILDS`, 6; 2 in the trial) were the planner's and not a settlement's, so
  the first agent's two buildings held both while their packages waited for a builder and the second
  agent's were not begun until the limit was raised. Since eyes2 the slots are shared among the agents whose
  settlements have plots to build (in turns, the one with the fewest at work next, as a town's districts
  are since ct3), and a settlement whose agent does not fetch its channel's questions is not tried and
  holds no worker (`_claim` in the planner's `service/orchestrator.py`; unit tests of the planner only, no
  game). An agent that is away keeps the slots of its buildings at work, and a settlement of the planner's
  own page is claimed oldest plan first as before. A settlement's ground is read by the process of the
  agent that asked for it, or of one that goes on with it: while none of them is in the game its drafts
  wait and the dashboard's resurvey is refused in words (before, both went to whoever held the port).
  Bots of a team's worker process lend no eyes, as for a district; a settlement of before the round has
  no channel and stays on the one world API. Two processes that answer under one channel (the asker and
  an agent that went on with its settlement) each get some of the questions; one of them far from the
  site answers "not loaded" and the planner asks again. Two worlds made from one seed are told apart by
  the memory's name for them (eyes1b); two memories (another machine's agent, a memory directory of its
  own) can still give two such worlds one name, and an eval run names a world by its seed alone. The box
  still publishes the world API's port and `npm run up` and
  a launch still give the agent `AGENT_WORLD_API_PORT`: only a settlement made on the planner's page or
  before the round is read through it. A second `npm run up` with building beside a first is still
  refused at the planner's port: the services are the first command's.
- The stronghold search's way through wooden doors (door2) was measured on a test server in three strongholds of the tests' seed,
  not seen in a run with a model. A fourth (`stronghold14x.itest.ts`) is mostly red for three causes older than the round
  (`docs/phases/door3.md`, section 4b): cobwebs that no dig cut since dig1 (mended by web1), no walk within 7 blocks of a creeper
  (mended by creep1), and a bot that surfaces for air through the sea beside it does not get back in (open). The walks
  that stood at the foot of its ladders until "no progress for 12 s" go since ladder1.
- The whole run is not reliable yet: of the 24 of 30 December 2026 (bench4, eight hours a run) 12 finished the game (6 of 17
  with claude-haiku-5-5, 6 of 7 with three larger models), 10 ended at their first death and 2 at the limit. A death is read in
  its trace and fixed for its case. No series with eight hours was made with the default model, gpt-6-luna (its last with five
  hours: 6 of 24 on 12 December).
- Task modes (mode1 to mode4b) are a structure with three modes (`iron_golem` and `wither` have entries of their own below); `deep_dark` is in a test phase, made on the branch
  `mode1-deep-dark` and in `main` since 2026-12-29 (offered to the router for every task since mode13, with no switch). One model played it, claude-haiku-5-5: the deep dark's ten scenarios in
  two waves at five ancient cities of the tests' seed, 42 and 46 runs, four or five a scenario (`docs/phases/mode4.md`).
  Of the mode's own, both waves together: the portal in a city 8 of 9, the centre 6 of 9 (`mc.sneakTo` found no way in
  at two cities), the chests 2 of 9 (on other levels than the start, or behind walls, at four cities), the sand trap 5 of
  9 with two deaths, the bow 0 of 8 with four deaths. A warden that attacked killed the bot each time (five deaths in the
  second wave): the body's flight did not get out of its reach. The pack's words are measured by those runs alone. A new
  world of the tests' seed has other sculk sensors and shriekers than the last (a city's blocks are the same), so a
  run's count of warnings is no fixed line and two runs at one city are not the same ground. A chest with a sensor and a
  shrieker near it warned at every opening until mode11, whose storage calls set wool in the lines first (section 5; mode10's five
  runs of the chests: 1 passed; mode11's five, and five more on its final code: 10 passed, no warden, 0 to 2 warnings each; one of D's chests was a dungeon's,
  which the scenario leaves out since mode12). `mc.sneakTo` sets and digs only where no way
  leads on as it is; a chest high over the floor (city A's at y -37, 12 over it) it did not reach in 94 s, its second
  search out of time, and reached in 117 s in a run that gave it 300; the slide down a ladder is heard as a walked step is; the game's saved step (section 6, `sneakWalk.ts`)
  stays saved until the body stands up, and `standUp: "heard"` is the careful word. The crouch between a program's calls
  is new and little tried: `mc.place` under it, the three minutes after which it ends by itself, a container that is no
  chest. After the last run with the model the crouched `mc.withdraw` was mended and measured in the arena only. Without a
  model: the plain walk to the centre drew 3 of the 4 warnings each run, and the warden was
  killed 3 of 3 with a bow from the place 16k's flight found, where it could not follow; in a city's halls, where a warden
  walks everywhere, the model's bow killed none in 8 runs. The body's
  reactions to a warning and to a warden cut the mode's programs as they cut every task's, and walk (`leave_shriekers`),
  but while `mc.buryWarden` has the body. A `## Helper` of a mode's pack
  would be offered to every task (the deep dark's has none). With `BRAIN_ROUTER=rules` a sub-agent's part is
  routed by the rules too. Where no model routes a task (`BRAIN_ROUTER=rules`, a router's call that failed) a mode's words alone
  give the mode, whatever the sentence says of them (pub18): "keep out of the ancient city" gets the deep dark's mode, and with
  it the city's zone off; "an iron golem farm" and "wither skulls" get theirs. The body is told a task's modes at the
  task's start and has none again when the task's run ends (mode14: before, it kept them until the next task's start, and an agent that waited after a task of the deep dark had the city's zone off); measured on a test server at one city in peaceful and seen in one run with a model, two tasks one after the other (`src/eval/taskEndMode14.itest.ts`): the moment a deep dark task ends inside a city with warnings counted, from which the body walks out of the warned shriekers' reach as in every task, was not seen in a game, and a task stopped and taken up again has no mode between the two (the iron kept for a golem is the chores' then). A player's warning level stays on a named server from run to run. The start of the scenarios
  found a floor at the first side it tried: the room it cuts where there is none ran in no game. Until mode7 it took the
  nearest floor at any height, and at two of the five cities (C and E) that was a cave of its own 17 and 27 blocks over
  the city's depth with no walkable way down; since mode7 a floor at the city's depth (-36 or deeper) from which a walk
  without digging reaches the city's shriekers comes first (C's east side, E's west), and the runs of mode4 to mode6 at C
  and E were made from the cave over the city. A task that begins over a city has to aim its walks at the city's depth:
  since mode8 the pack tells the model the heights (the streets at -50, the same in every world). In its 14 runs every
  run that went into the city aimed there; from the old starts over the city 4 of 7 got down, and the ring's first wool
  of the sand trap was refused twice with the body moved into its cell, both deaths (`docs/phases/mode8.md`). The move
  was the body's own coast after its walk to the stand, 0.2 to 0.3 on along the walk's line, and the check had looked at
  the body before it; since mode9 the check waits until the body is still (on a test server under a held thread the
  line was refused 3 of 12 times, the check that waits 0 of 12). Ten runs of `ac5-warden-called` with claude-haiku-5-5
  after it, each city twice from its depth: 8 passed, 60 wools of eight rings set and none refused (one walk back, at E),
  one bot dead of a second warden called by another shrieker near the retreat's wait, which watches the trap's own
  warden alone (`docs/phases/mode9.md`).
- The wither (wither1, `src/body/witherFight.ts`, the task mode `wither`) is in a test phase. Measured on test
  servers in natural rock at y -30 without a model (`docs/phases/wither1.md` has every fight): one golem mended, the default since
  wither1b, killed it in every fight on easy, normal and hard with no death, two golems too; with claude-haiku-5-5 every check run
  passed with no death (section 9 of the record has the counts). Not mended: the wither straight over golems that stand in the birth
  blast's hole (it lives when the time is over, and so does the bot).
  The star: a full inventory (wither1b) and a corner against a current (star1, `src/body/currentCorner.ts`, a walk's fault anywhere)
  had left it lying; a star still in sight when the call ends is the next call's, which goes for it alone.
  Not tried: a second player near, another seed, a model on normal or hard, a kit it has to gather or a fight that fails.
  Nothing gets the skulls. The wither digs 15 to 35 blocks through whatever stands there and can open lava or a cave. A
  wither left alive after a failed or cut fight stays: a call summons its own and takes up no other; one cut before the
  last skull leaves its soul sand and iron standing. The skill reads no dimension: in the Nether and the End it refuses for the
  height and says to dig down to y -30, which only the overworld has; the pack does not name the overworld either.
- The warden's kill by sand (mode3, `mc.buryWarden`) is in the same test phase. Measured in an arena
  on a test server (seven wardens called by the skill, seven dead, six catalysts picked up; the seventh's loss mended)
  and in the tests' seed's city: without a model the fourth run reached the kill, with four wardens called in it (two
  came out where the trap had no room, one was called by a walk past another shrieker with the warnings at 4), no death
  and no health lost; with claude-haiku-5-5 one run, passed in 424 s with 9 calls, the warden where the trap fit, and then nine at five
  cities (mode4): five passed, two given up alive, two dead. The
  trap wants level full blocks for 2 round the place a warden comes out at, three free corners to stand on and 5 of air:
  the best of a city's shriekers asked gave that at one place in two. The call counts the places and refuses under one
  in two unless told `{ anyRoom: true }`; a warden that comes out with no room fails the call at once, and the body's own
  reactions take it away. That is not enough: in mode4's second wave a try that failed left a warden out three times,
  and the bot died of it twice (the warden came out in the cell beside the shrieker, which the ring cannot take, and 2
  above and 5 off under `{ anyRoom: true }`); a warden stayed out 15 minutes with the bot waiting 20 to 55 blocks off. While the call has the body, and between two calls while a warden is buried, the reflex tick
  ends after what saves the bot's life (lava, fire, air, its head in a wall, a fall): another mob's hit there is answered
  by nothing. Easy difficulty, one seed, five cities; hard, a second player near and a warden somebody else called were not
  tried. The trace of `ac5-warden-called` has neither the trap's place nor the warden's health.
- The iron golem's mode (golem1, `mc.fightGolem`) is in a test phase of its own. Measured on
  test servers, easy, an iron sword, and with claude-haiku-5-5 in eleven check runs, all passed, none dead: the first six lost up
  to 38.8 health in one (a slope: the golem had walked up to the hole), the five after the mends none (golem1b,
  `docs/phases/golem1.md`, section 6). Not tried: normal and hard, several golems, villagers or other mobs about (the reflexes answer
  those and cut the call), a village's streets, where the hole a natural golem is fought from may find no ground of full blocks.
  Which golem is the bot's own is the process's memory: a golem another player built, or its own of before a start, is fought from
  the hole, and a golem a player built comes to no player, so that call ends in a timeout (read in the code, not tried). The
  weapon is asked for after the golem is built.
- The way past an ancient city for every task (pass1, `src/body/cityPass.ts`) is in the same test phase. Measured without a model in one city, the tests' seed's, by `ac3-city-pass` with a single `mc.goTo`: twelve
  runs as the round went, none warned since the fourth (nine runs), and the place reached in the last three, 374 to
  511 s for 340 blocks; of the ten runs before the last change six ended short of it (the zone grown over the place, a
  step up the pathfinder stood before, a plan that was a part of the way), each mended since. With a model (mode4's two waves at five cities): the walk told of
  no city (`ac6-city-through`) passed 8 of 10 (521 to 1164 s), the sneaking walk walked in every run, and with no warden called;
  the walk told to keep out and be warned by none (`ac3-city-pass`) 3 of 8, each of the three by going up and over the
  surface. The sneaking walk is slow at other cities (95 blocks in 385 s on one leg) and ends "no path" beside sensors and
  water: a way round a zone 148 blocks wide at that pace did not fit a run of 30 minutes twice. The stretch walked as ever where no sculk
  sensor is near was taken once. The holds of the chores, the bed and the meal on a city's ground have unit tests
  only. A sneaking walk of that length needs a program's time limit asked for (it is cut at 120 s else, and the next
  `mc.goTo` goes on sneaking). Inside the zone the body still breaks a fall of 4 with a block set under itself, heard
  by a sensor that is near enough (none was in two runs). The knob off was not run the same day: mode1b's line stands
  for it. A warden already out, hard difficulty and another seed's city were not tried; a city come to from above was
  (`ac10-over-city-diamond`: 7 of 8, one run warned, by its own strip mine in deep dark 170 blocks from the city's middle).
- The body quiet beside a sculk sensor (pass2, `src/body/cityPass.ts`, `src/body/deepDark.ts`) is in the same test phase.
  Measured on a test server at one stand built in the arena, the knobs off and on, one run of each
  probe, and by mode4's second wave (no run began with a warning; 8 of 42 before). Not held: the body's own fights
  beside a sensor (a shield raised by a standing body is heard, a blow is heard sneaking too: `docs/phases/pass2.md`,
  section 5) and a program's own digs and walks where no city's zone is known, of which nothing tells the model. The
  hold looks once a second within 22 blocks, in the overworld; a sensor wrapped in wool holds the chores all the same.
  In deep dark with no city a task that mines there has no coal dug, nothing cooked and nothing picked up by the body
  within a sensor's hearing: seen in no run.
- The warden's cases (mode5, `src/body/wardenRun.ts`, `src/body/sandTrap.ts`, `src/body/deepDarkWalk.ts`,
  `src/body/mobKnown.ts`) are in the same test phase. Measured on test servers, each knob off and on
  (`MODE5=off` is the line of all): the trap beside its shrieker to the sand set, the skill's retreat (27 and 43 blocks,
  the warden back in the ground 65 to 72 s after, no health lost), the quiet way at three cells of real cities where it
  had stood, a warden behind a wall, and the run in a corridor of barriers (134 blocks in 24 s with the warden 34 to 36
  behind and no boom, where 16k's flight took 4 booms and 7 blows in 40 s). With claude-haiku-5-5 two waves, 19 runs: on
  the round's first half the sand trap killed 1 of 5 and the bow 0 of 5, and three bots died (five of nine in mode4's
  second wave), each death read and mended for its case; on the mended code the sand trap killed 2 of 4 and lost no bot
  (three tries failed with a warden out, the retreat took the body away from each with no health lost), and the bow
  killed 0 of 5 and lost one: the model shot from 33 blocks with no place the warden cannot walk to, the warden attacked
  7 s later, and a run of 79 s through caves found none. The bow has killed no warden in 18 runs of two rounds: a stand
  before the first shot is not built. Not measured on a server: the run's end by the warden's anger. A run that begins
  with the warden a few blocks behind does not get away (the warden is as fast as the sprint), and at a dead end the
  warden has the bot: nothing in the run digs. A warden that searches follows a body that sneaks from it, and the quiet
  way is stopped for a waiting program every 20 s. The run from 24 blocks, the quiet walks' rules and the warden heard
  through a wall are every task's.
- The ground readied for the sand trap (mode6, `src/body/sandTrap.ts`, `src/body/sandTrapPlan.ts`) is in the same test
  phase. Where a called warden comes out was measured in an arena (one place a column, the highest
  with room; 9 wardens in 49 tries with one place left), and that a carpet laid, dug or walked on is heard by no sculk
  sensor, at one sensor. The readying was measured in an arena on one ground of a hall's wall, slabs, blocks and a
  sensor (the line refused it at 40 of 92; 41 carpets in 25 to 29 s, the places left all behind the wall, where no stand
  is; with the round's last mends 11 kills in 12 calls, no health lost) and counted at every shrieker of five real
  cities without the body (26 of 162 gave the trap its room before, 64 would once readied). With claude-haiku-5-5 ten
  check runs of `ac5-warden-called` at four cities in two waves: 6 of 7 passed at A, B and D, none of 3 at E (twice no
  way from the start down to the city's floor), no death and no health lost; of ten wardens the trap called six were
  killed, the four failed tries all before the mends (a wool on a carpet's top, a stand on a ladder). A wool of a ring
  that the server did not set, the warden in its cell, was seen twice before them and is not explained. What is left are
  the other floors within 6 of a shrieker that no stand sees: a ledge over the eyes, a floor under a wall; nothing
  pillars up to one. The carpets stay where they are laid. A carpet clicked over a sculk vein was not measured; C was
  not run.
- The router's second request after a malformed answer (rt11) answers one fault, seen with one model (a field written
  into the reason's text, the groups empty); the other short calls of the small model read their answers as before.
- Runs in the cloud (cloud1) were tried on 2026-12-08 with runs that ask no model (the agent `idle`,
  Spot VMs `e2-custom-4-8192`): the image made, runs started, the copies every minute, a VM deleted in
  mid-run (it said `shutdown` within seconds and left its trace and, before rec3, the whole pieces
  of its recording), that run started again by `again`, a run ended in order at its time limit with the
  world packed, `fetch` and `sweep`. With a model one short run (m1, 216 seconds, five model calls,
  a profile of `--profiles`): its first VM was taken away by Google a minute after its start and
  said so, `again` started it anew, the second ran to its end with the server's tick at 10 ms and
  deleted itself (the role of `setup --self-delete`). The first whole batches ran the same day
  (hold1: 24 runs of one personality at once, each in a world of its own, then the same worlds
  again with another): the server kept its ticks for hours (10 ms), 8 GB held, a recording's piece
  of 30 minutes (before rec3) is about 24 MB, three of the 48 runs killed the dragon (two of the first batch, one
  of the second) and 38 died. **Spot VMs were taken away far more often than planned**: 49 times in
  sixteen hours (27 of them in the first seven, on 24 VMs), each run started again from nothing, and
  no run that was ever taken away succeeded. Not built: a run
  taken up where its VM was taken away; a watch command (the watcher is a script,
  `tools/cloud/watch_batch.py`).
  Google's Compute Engine only and x86 only;
  a batch past the project's quotas is refused before its first VM (section 7), but not when they
  cannot be read, and `again` asks none. An eval that the VM has to end from
  outside (still there half an hour after its time limit) ends as `harness_error` with no end in
  its trace. The dashboard knows nothing of a batch.
- On a Linux host the eval's own servers need the user who runs the eval to be user 1000: the
  server's container (itzg/minecraft-server) writes its data as 1000, and the eval moves the world out
  of that data and deletes the rest (cloud1's first runs failed at their end with `EACCES`). The
  cloud's image makes its `runner` that user; nothing sets the container's user on another Linux
  machine. Docker Desktop (macOS, Windows) maps every file to the PC's user.
- A whole run's recording (rec1) is made only on the server an eval makes itself: a named server,
  a run of the Control page and `npm run agent` record nothing. What hours of a travelling bot's
  recording weigh and cost the server's tick is not measured. One piece was opened in ReplayMod so
  far (a cloud run's first half hour) and a minute of it exported as a video (ov2).
- One recording a run (rec3) is unit tests and a typecheck: no run was recorded with it, on a PC or in the
  cloud. Not tried: how long the mod takes to pack hours of recording when the bot leaves (the release waits
  ten minutes at most, and what is not packed by then stays as the mod's unfinished files), what ReplayMod
  does with a recording of three to five hours (loading, jumping about, memory), and a cloud run's last copy
  of such a file. A run whose server or VM is killed leaves no recording: the mod's unfinished files are on
  the VM's disk, which is deleted, and are not copied. A cloud run ended from outside half an hour after its
  time limit may leave none either. A recording of before the round that is in pieces stays in pieces, and
  the tool that mended a piece's boss bar (rec2) was removed with them in rec3.
- The overlay laid over a video (ov2, `npm run overlay`) was run on that one minute, on macOS with
  Chrome: the overlay follows the picture by 1 to 5 frames there. Not tried: Windows (the code looks
  for Edge and ffmpeg there, no run was made), a later piece of a recording, a video played fast or
  cut, a recording that stood paused (warned about, not corrected). The encoder is nearly all of
  its time: an hour of 1080p60 is reckoned at 25 to 75 minutes by the preset (from the one real
  minute and a made-up half hour on a Mac that was not idle; no hour was rendered), one video a call. It draws the root bot's overlay only, with the system's fonts, and the item icons
  need the client jar on the machine that renders.
- The chat's lines in the overlay (ov3) come from the trace's `chat` records, which only an eval's
  runner writes: a trace of `npm run agent` and an agent's live overlay page show none. The
  root bot's lines only; tried on one render of 12 seconds on macOS (the first line a frame before
  it is in the replay viewer), on no whole piece and not on Windows. In the game's font where the
  machine that renders has the client jar (ov3b), else in the system's; a character outside the
  jar's bitmap pictures (the game's unifont) is in the system's font, and a line has no colours of
  its own.
- The boss bar in the overlay (ov6) is read from the recording: only `npm run overlay` with `--replay`
  and no `--trace-start` draws it (the sync from the recording places its packets), so a replay of a
  trace and an agent's live overlay page show none. Only the dragon's bar was seen, in three picture
  runs of ten seconds each; a wither's or a raid's bar and several bars at once were not looked at,
  and a notched bar gets no notches. The bar's pictures and its title's English name need the client
  jar on the machine that renders: without one the bar is drawn in its colour and the title is its
  key's last word. That run's recording held no experience packet, so no XP bar is drawn; the hearts
  and the food stay the overlay's own symbols.
- Test servers (fw1) need Docker, which the box has not: an eval started with `npm run box` gets
  its servers from its half on the PC (fw2), one started from the Control page from the supervisor
  (fw3); the server tests do not run in the box at all (no model answers there). A preset cannot
  start an eval in a new world yet (Launch can), a whole run from the page is one run per start,
  and the page has no switch for `--check`. After a hard kill a box run's two files
  (`run-NN.task.json`, `run-NN.result.json`) stay beside the trace, and a killed test runner's test
  processes end when their server is gone, half a minute later. A run of the page in a new world
  of the tests' seed that ended while its supervisor was away leaves its server to the next claim.
  The Control page still
  asks for pool servers for its two test programs and leaves them untouched: the number chosen is
  the number of test servers made. The series files (`*.series.ts`) that need a server still run on pool servers. A
  whole run in a world of its own cannot be taken up again with `--resume`: its server is gone
  (the world is beside the trace). A short scenario that starts on a place of the tests' seed
  (`n5-boat-down`, the arena on its natural ground, `NETHER_START_AT`) runs only in the tests'
  world: on a named server with another world it is refused in words (`src/eval/testWorld.ts`, 21h).
- The agent's memory per world (21h) knows a world by its hashed seed and age on the servers it was
  seen on: a world copied to another server is a new one there, and the same seed remade on the
  same server is told apart only by its age (younger than last seen). An owner's `profile.md`
  follows its bot into a world where it has none (from its last world), never over one with text.
- Riding (mount1, `src/body/mount.ts`) is getting in or on, riding along and getting off; steering (mount2,
  `src/body/steer.ts`) is `mc.goTo` from a boat's first seat on water (rowed) and from a saddled horse, donkey or mule
  (ridden), the bot still seated at the end. Nothing else is steered: a second seat, rails and a bare animal's own walk
  carry it, and from those and from a boat on land `mc.goTo` gets off and walks. A ridden horse takes no water: its way
  goes over dry ground with steps of one block and gaps three wide. It jumps up a rise (mount3, `horseJump` in
  `src/body/horseRoute.ts`: as high as its jump strength carries, the charge as the 1.21.11 game reckons it) only
  straight at it from two columns off over level ground, onto a top two columns deep and as wide as the horse, with
  room to the jump's height: no jump over a fence, a gap or a wall one block thick, none up a slope whose steps of two
  follow each other column by column, none on a horse whose strength the client was not told. Short of the place the call
  fails with what stops it and the model decides; nothing brings a vehicle left behind after the bot. While the body
  rides, the reflexes begin only what saves its life, as in its own boat: a mob's hit is answered when the ride has
  ended. The pace of a ridden horse is the library's physics with the horse's speed (the game takes that attribute as
  the ridden speed, mount3; its push in the air was not built), a rider's room is reckoned (three blocks over the ground on the way's own columns), and camels, pigs and striders
  are not built. A saddle the bot carries is put on by `mc.mount` (mount4: a tame, grown, bare horse, donkey or mule that nobody else rides; the click as the 1.21.11 game takes it,
  measured on a test server with a horse and a donkey, the knob off and on); it is never taken off again, a horse's armour is not put on, and nothing tames a horse but the
  model's own mounts again and again. Measured on a test server (a second player's boat rowed, a minecart on powered
  rails, a tame and a wild horse, a husk's hit; a saddled horse round a wall and up a step, water across its way, a boat
  with a second player in it rowed across a pond and against its bank) and with the real model in a series and three
  short eval runs (`v1-into-a-boat`, `v2-chat-get-in`, `v3-ride-to-a-place`; `v4-ride-up-a-terrace` for the jump); not seen in a game with a person, and no
  whole run has it. Seated, the body does not eat by itself and its seat's height on an animal is a reckoning. Why a
  click seats nobody (no saddle, too young, full) the game does not say and the error does not know. A plan step cannot
  name `riding` as its condition (the harness's only, as `nearColumn`). The chat scenarios with an owner get the order
  with its two new kinds: none of them was run again; an owner's "come" to a bot on a horse now rides there, which no
  series asked of the model. An owner's "follow me" to a bot in a boat rows after them and gets out at the bank where
  they went ashore (follow1c, `followKnobs` in `src/brain/talk/orders.ts`; a server test), the boat broken and taken
  along when nobody else sits in it (follow1d: `mc.dismount({ take: true })`, an option the model's reference does not
  name); on a horse whose way ends the bot stays seated short of its owner.
- A real player's hits (pvp1) were tried on a test server against a second player that stands and
  punches with nothing in its hand, and not watched in a game with a person. A foe is fought by the
  rules a mob with no entry in the reflexes' tables gets: its armour, its bow and its speed (a
  player runs as fast as the bot: a flight gains little) are not read. The one blow back is struck
  only when the player is in reach as its hit comes or within 2.5 s after with the hand free: an
  arrow from afar and a hit while the bot digs go unanswered (said once). The reflexes' own words
  call a foe "player", not by its name. The foes are the process's memory: a start forgets them.
  An agent of another process that nobody named is a player here too, but for the agents beside it on its server
  and, where every player is an owner, their sub-agents (ag2). What a foe drops when it
  dies is picked up as a mob's drops are.
- The building site's rule (w16: helper blocks taken down) ends with its building task (hole2): the helper blocks
  about are taken down once by code then, for 45 s at the most, and what is left after that (it was not safe, the time
  was over, an order or a task cut it) stays standing for good; the list of placed blocks is the process's memory, so a
  start forgets them too. While it tidies the agent answers lines and neither works nor idles. Measured on a test
  server in peaceful with one tower of three (8 s); a site with many helper blocks was not timed, and nothing of it was
  seen in a game or with a model. An eval run's building task tidies at its end too. In the hole the idle routine dug
  for the night every chore between programs waits (hole2: no gear made, nothing cooked, picked up or gathered there)
  until the morning, a flight or an owner's word; a hole a model's own program dug is not named to the body and holds
  nothing.
- The owner's rules for a building site (site1, section 8) were measured on a test server without a model: what the
  model does with the refusals (where it goes to gather, whether it keeps to one store) is not seen in a run yet. Not
  held by code: `mc.mine` at a named position near a site (a model that looks for blocks itself and mines them cell by
  cell), the leaving chest of a sub-agent (beside itself wherever it stands), and a chest inside a building of the
  agent's own, which is refused as "under a roof" in building work. The margin of 16 blocks is a constant, at any
  height: an ore under a site is left too.
- The ground kept clear in the world's `sites.json` (site2) holds what an agent of `npm run agent` named since the
  round: buildings that stood before it are known only once a building task holds their settlement again (the planner
  is not asked at the start: it holds other worlds' settlements too). An agent's own build closes its box (site3), and
  only `build_take_down` of the agent that built it takes it down (site5); a team's worker process keeps its builds'
  plans in its memory alone, so after a restart such a build is only freed, and another agent cannot take it down. A house a player built himself is known to no code; since site4 its
  logs are told from a tree's by what stands at them (`src/body/treeLog.ts`: a crown the world grew, or planks, glass and
  the like): `mc.collect` leaves them out, a walk goes round its wooden walls. A house of stone, earth or sand, a cabin of
  logs alone and a house a tree's leaves touch are not told; `mc.mine` at a named log takes it. A site of a plan that was given
  up stays in the file until its owner names it anew; nothing takes one out by hand but an edit of the file. A team's
  worker processes write nothing themselves (their main process writes what they relay); `--beside` processes and a
  town's site managers each write their own owners. A world changed under a running process (a bot that joins another
  world) keeps writing into the first world's file.
- `npm run typecheck` uses about 2.5 GB of heap (pub18). Node sizes its heap by the machine's memory: with 16 GB it has 4,144 MB
  and the typecheck passes, as on a public runner of the CI; in a container of 7 GB it has 2,096 MB and the typecheck ends "heap
  out of memory". `NODE_OPTIONS=--max-old-space-size=4096` gives it the room. The agent itself runs through `tsx`, which checks no types.
- The spending budget counts a call whose prompt is over 100,000 tokens at the model's `long` prices where its price has them
  (llm5, `costOf` in `src/control/price.ts`): of the list's models claude-haiku-5-5, five times each price (before the round the
  count came to about 70 % of the cost over the published whole runs). Unit tests, and five real calls of that model whose count
  agrees with a reckoning from the provider's own token counts (`src/control/llm5.series.ts`); the count follows the provider's
  price page, and no bill was compared. The step is at 100,000 tokens for every model; a model of another provider with other
  steps is counted at one price until its entry gets `long`. The dashboard's Settings page edits a model's input, cached and
  output price; the cache write's and the long prompt's are kept as `memory/settings.json` has them. A settings file saved
  before the round has its own list of models: it gets the list's `long` when it is read, and not the prices of the three
  models the round added (claude-fable-5-2, claude-opus-5-6, claude-sonnet-5-6).
- A task of `npm run agent` has no limit of turns, tokens or time of the code's own (lim1, the owner's word): the
  budget in the dashboard's settings ends it. With no budget set nothing but its finish or a stop does (said
  in red at the start); a task that goes in circles spends until then (the stuck check below ends nothing). An eval
  run keeps its scenario's budget.
- The stuck check's part for the model is armed nowhere by default (stuck4): `npm run agent` only writes into the
  trace where a second look would have been asked, and a model that fails the same way turn after turn is noticed
  there alone. It is measured on traces, on a test server and with a model in a series, never in a game: the second look at places of whole runs (17 answers, all "another way", most of them fitting the place by a
  reader's judgement) and the working model's next answer with its note (8 of 14 begin with what the advice names,
  none repeats the failing action). The second look is told the names of `mc`'s functions and that the agent can
  do nothing else (stuck3: before, it advised dropping items, and once the working model wrote `mc.drop` after it;
  0 of 14 answers since); the names say what exists, not when a skill fits. No place of slow work that gets somewhere
  was asked, so "go on" is untried. It is a narrow net by design: on the 97 whole
  runs of 2026-12-08 it speaks in 10 of the 94 that did not reach the dragon's death and in none of the three that
  did. The circles in those runs
  often begin a few turns after it spoke, when the other way fails too and the inventory differs by a block: not
  found. It sees a failure that
  repeats, not an agent that goes in circles with calls that end well (walks there and back, a build that stands
  still behind `wait_build`: the build's own code circled in the beach village, twenty walks to a buried chest), and
  not a chore outside `WARDEN_CHORES` (`room`, `junk_out`) or two reactions that are no chores. A chore held is held
  by its name for every reason. The holds are the process's memory. With no task running, a chore held is only an
  event in the trace and among a chat turn's facts: nobody is told in chat.
- The net under a reaction that circles (rloop1) was measured on traces and on a test server, not with a model: what
  the model does with the event's words is not seen. A held `defend` no longer keeps the shield toward a mob in reach
  that has not struck for 90 s: its first blow can land before the hold ends (in one of the nine runs found, such a mob
  did strike 40 s later). Everything below a held reaction in the tick waits with it while its reason stands (a chore
  up to 5 minutes; a hurt, lava, fire, the air and a mob coming near end the hold). Not found: a circle that changes
  something each time (a hit on a mob that heals, a hurt each round, two places more than 2 blocks apart), three or
  more reactions taking turns, and one with programs of more than 2 s between the starts. stuck1's `reaction_loop`
  record reaches no trace (no listener forwards it).
- No meal of the body begun with a hostile in the sword's reach (meal1) was measured on a test server with one enderman held
  still in reach and the hunt's fight; not in a whole run. While a hostile stands in reach the body eats nothing, as before (a
  meal begun then was cut at the next tick), and a needed meal no longer ends a turn toward a sound there (27d). The run's
  blows through the shield the meal lowered are not in the drill: its enderman hurt the bot in neither arm. The pearl hunt
  still calls a kill whose fight a reaction or a stop cut "not killed" (the trace's record and the model's line; the hunt's
  own count of the dead is right).
- Near endermen walked to and struck (near1) were measured in a warped forest box in the Nether's sky (a pair, one with
  its eyes behind a beam, one 9 off from a pit's rim, one 30 off from it, one behind a fence), with the knob off and on;
  in tobycm9's run 13 forest laid into the test world (near1b: four endermen on its real floor, the line 2 and 3 of 4 in
  150 s, the fix 4 of 4 twice); with the model in two e1 runs (the open profile and the vanilla one), not in a whole run.
  The walk is the pathfinder's follow on foot (no block placed), given up after 4 s and 0.6 s a block, 3 s with the
  enderman no nearer, or 6 s out of sight: such a one is looked at from there where its eyes are in sight and the bot's
  place allows a look, else left a while as an unkilled one is. A walk that ends at an edge or by lava strikes no first
  blow there ("no first blow from here") and leaves the enderman; no stand is looked for beside it. The step off before a
  look is the hunt's only: the End run's watcher still holds at the bot's own lava or edge. A group of angry ones and a
  calm one while another is known angry are held as before (10u). The near limit is 24 since near1c (16 before); an angry
  one is still walked to within 16 only (13i).
- The End's blocks (tower1) were measured on test servers (the portal's place in the sky arena, the junk reflex, the hold
  on end stone on the real island), in a series that replays one run's answers, and in two g3 runs; the kit at a real
  portal was not seen with a model (the e4 run timed out before it). The kit digs a shortfall only from 16 blocks
  (tower1b, the owner's word), and the gate takes fewer short; none where the pickaxes make the gate's way (tower1c: the
  blocks short are end stone in the End, whose uses with 2 stone pickaxes are reckoned, not measured); it takes no brick
  when none lies farther than 2 from the frames within 16, and the model's own `mc.collect` of bricks after a refusal of
  the gate is not kept off the portal.
  The hold on end stone is the `mc.collect` of programs (a saved helper's too): `mc.mine` of a cell and the body's own
  digs are not held. In the one g3 run that has it the model was refused once (89 carried) and
  built on; whether the words hold over a whole run, where a tower cut by the dragon costs more, is not seen.
- The boat crafted for goTo's way down (down1, `src/body/dropBoat.ts`) was measured on a test server at a ledge in the sky and a
  perch set in city E's cave, the knob off and on. It is crafted only where
  goTo's walk found no way, of the wood carried (no tree walked to), in the overworld, with an edge in sight; a model that
  never asks goTo for the floor below gets none. The deep dark's kits carry a boat and a water bucket since. goTo's error
  where the craft made no boat was not asked of a model. From a floor over a drop with no edge near (a stair that comes out
  in a hall's ceiling) goTo digs 18b's boat edge in the overworld too (down2, `src/body/boatHole.ts`), and down1 crafts a
  boat for it: measured on a test server at a ceiling built in the sky and at the places of two runs at cities C and E;
  in six runs with claude-haiku-5-5 it took one run down and failed in one (a pickaxe that broke in its dig, a refusal kept
  for a lower goal: both mended since, on the server only); in six runs after the mends it took both runs that asked for it
  down (at E, unhurt), and neither mend was called on. A goTo whose walk stands 30 s before the boat is looked at is cut by
  the standstill watch and never gets to it (seen twice in one run; in replays only on
  an overloaded machine, 3 of 4: path1). On a quiet one the boat came after 15 to 16 s of standing, half of the watch's 30, and
  the watch knows nothing of a boat still to come. Up to 24 cells are dug near the bot for it, which a sculk sensor near hears; a goal far across is gone
  down to first, wherever the made edge lands within 8 of the bot.
- The way up from deep below at night (rise1) was measured on a test server at sites built by command, not seen in a run with a
  model. It is `mc.findStronghold`'s: `mc.gatherFood` at night still answers "night" from below, and a model that walks by itself
  down there is not held. Two parts of it are every climb's to the surface (`mc.gatherFood`'s, the descent kit's, `dig_out`'s): the way
  through a sea's bed, and a stage straight up with a pickaxe where a stage's walk stopped. A way below of the same night (`go_below`) keeps 14w's rule: gone below with the gear whole it stays until
  day, with a piece missing that piece is made again below. After a climb that failed no other is tried for two minutes, wherever
  the bot is by then (14w's). The way through a sea's bed (`seaRise.ts`) is taken only with no dry ground within 12 blocks or no way
  to it, not under ice, not deeper than 40 blocks, not in an ocean monument's reach; drowned were not in the drill.
- A nest of cave spider spawners (nest1) was measured on a test server in one cave taken from a run's recording, in full iron with a
  shield and an iron sword; one short run with a model left the nest at once and kept away, and a task whose place lies in a nest was not
  tried. The flight after a web's cut (`flee_group`) still runs into dead ends and webs there: 2 of 24 dead from the web, 8 of 8 before. The refusals are `mc.goTo`'s and `mc.mine`'s, and `mc.collect` leaves out what lies in a nest; for `mc.exploreCave` and the skills with walks of their own a nest
  is only dearer ground, and the body's `leave_nest` cuts them where they stand within a spawner's reach. A spawner counts once the eyes have had it: the bot goes for the first one before it sees the second. A single
  spawner among many spiders is mostly not broken: the bot flees them first; pressed on through their bites it died in 7 of 18.
- No hole against the dragon's charge into its breath (breath1, `chargeSite` in `src/body/dragonCharge.ts`) was measured on a test server with a
  real dragon's charge over a summoned cloud (the line 2 of 3 dead and one at 2 of 14 health, the fix 3 of 3 unhurt), not in a run. The dragon
  touched the bot in none of those reps, so what the blocks set in the hole's place are worth against a blow is known only from the
  runs (23 times, no death, one throw of about 60 blocks with 2 of 6 blocks set).
- No air door's spot behind a shut corner (corner1, `cornerShut` in `src/body/underwater.ts`) was measured on a test server in the drowning's
  shaft laid from the run's recording (the line 3 of 3 dead as in the run, the fix 3 of 3 in the air after 9.1 s with 12 to 14 health), not in a
  game. The door is still refused there ("the block is still water"): the bot lives because it swims on, not by a door. Only a corner of
  two whole solid blocks counts as shut, and only the first step's: a swim that is stopped for a door shortly before the air is as before.
- The way out of a flooded pit (shaft1) ends on a dry step in the pit's wall, and the walk goes on from there with
  its own digs and its tower: a dry pit of sand with no helper block carried still has "no path" (the walk digs no
  block under sand). No step where no wall can be dug (water or lava behind all four), and a lid is dug only over
  water of a pit's size with air within three blocks over it. Not seen in a game yet.
- A run of water at a lava's lip (lip1) and the fire after the lava (burn1) were measured offline in the bot's own physics
  and on a test server at sites built by command, not seen in a game or in a run with a model. The jump is left out only
  for a body that wades with lava or a deadly fall in the guard's reach: anywhere else the walk's jump in water one deep
  and the idle treading (6i) lift it off the floor as before. `leave_run` walks water one deep and dry floor within 12
  blocks, steps up a bank one high, and covers lava at the floor's level or one under it, 6 cells at most: no way through
  deeper water, none that digs; with no way the model is told once a minute and the guard's sneak holds the body at the
  lip. A walk leaves such a run first only where it begins in one: planned again inside it under the open sky, the
  plugin's way out is a block beside the run and a jump onto it, which a wading body does not get, and the walk ends "the
  way runs into lava". What refused the three walks of Toby's death of 2026-12-11 (`src/body/runLip.ts`) is not
  rebuilt (the cave round his lake is not known); his last step into the lava came once in three reps of the test's
  line. After the meal put_out_fire still walks toward water
  it cannot step into directly.
- `mc.place` takes no block state; exact states exist only in the build hands.
- A program that loops without ever calling `mc` blocks the process: the sandbox's own timeout
  covers only the code before the first `await`.
- `pipeline/` was written beside a separate Fabric mod and still names it in places; on a vanilla
  server the mod's part is `npm run world-api` and the admin backend in `src/build`.
- The supervisor and parts of the dashboard's Control page assume one setup:
  Docker Desktop with a local server pool. An agent launched there beside another (ag1) was tried once in a game (two
  agents on pool server 3, the lock handed over when the first was stopped); since ag2 the two are teammates.
- A start that clears the lock a killed run left (ctl7) has unit tests against the recorded Docker only: no start of
  the real supervisor cleared one. A server's own actions (stop, settings, a reset, a check) still count such a lock as
  in use until a start or Running's button has cleared it, and the lock of the supervisor's own step is not a start's
  to clear. The form is the dashboard's build, which the supervisor serves from the PC and does not build itself
  (`npm run build` in `pipeline/ui`): an older page still refuses by itself. A process put into the box by hand
  (`docker exec`) is in no list of the supervisor's: its lock would read as left behind.
- Agents beside each other as teammates (ag2) were tried in a game on pool server 3 with two agents of the box, each
  launched from the Control page: Leo waiting, Emma asking him whether he carried a crafting table as her task. Her status
  line cost him nothing, her question one call, his answer came as a whisper and her task finished (7 model calls in
  all). Not tried: three or more processes, sub-agents of one beside another, a town's site managers (the first now has
  the others as teammates too), a board task taken by an agent beside, two machines (a seat is looked into only on the
  machine that wrote it; another machine's agent stays a player). A task that began while its agent was alone learns of a
  teammate who joined only from the lines it hears, labelled so: the team's section and tools of a context are chosen at
  its start. A joiner is known as an agent at once and as a teammate within about ten seconds (the seat's 5 s and the
  heartbeat's). With owners named, the sub-agents of the processes beside are players. The dashboard shows no board
  for such a team, and each process lists its own agents only. The same words said again within the minute after a
  status line are words of their own, whoever says them.
- A team's worker processes (mp1) are `npm run agent`'s: an eval run's team and several root agents
  (`--bot` twice) stay in one process. The dashboard shows a worker's agents as the main process's;
  each process's load is in `<stamp>_processes.jsonl`, not on the page. Workers do not separate a
  team's agents from each other more than one process did (one container, one user).
- A town's wall (ct19, ct20) was planned by the real model and built in a world once (ct24: 48
  pieces round four districts, every column standing). It is laid only
  when every district is planned, so a town built in turns gets it last and its first districts
  are open again then. Nothing leads up to the wall walk, where water cuts the line the wall
  stops at the bank, and a gate with no main street found to it at any width stays closed (ct24:
  two of four; since ct30 a street narrower than the town's is laid before a gate is given up).
- A town in districts (ct1 to ct24): one small town of two districts was built by two site
  managers with a model in survival (ct4, huts of the test drafter, materials in chests); two towns
  of fifty buildings in four districts were built and accepted in full with the real drafter and
  the build aids on 2026-12-01 (ct13: four site managers, 15 bots, 36 minutes; ct24: dense, large
  and angled buildings, a wall, 90 minutes). In ct24 every dense district outgrew its first
  ground, no main street joined two districts, and on a slope a neighbour's foundation failed a
  building's ground check until the ground was put back by hand (`docs/phases/ct24.md`, section 4);
  ct30 to ct37 mend these against the run's stored data, with no run since: neighbours' work
  never fails a plot's stage, and a plot that fails all the same is tried again by the planner and
  then given up without holding its district or the town.
  A small town of 2026-12-03 (town5-s7, two site managers, six buildings, a wall) was built and accepted
  in 23 minutes with no build failed, and its two districts ended walled apart with no gate between
  them: the heart had been set anew away from its neighbour. Mended in ct51 and built again the same
  night (town6-s7, 8 minutes): one wall, a gate and a street between the districts.
  None with the real drafter in survival, and none in the box. A root agent whose bot lost its
  connection does not join again (ct6: seen in that run, started again by hand); its process goes
  on without a bot. A first manager started again starts the others again (ct12), but for one
  whose process runs with its bot out of the game. The dashboard shows each manager's process and no view
  of the town. The ground is known for the first ring of districts round the heart when they are
  named, not beyond. A stop wakes a tool that waits (`work_packages`, `wait_build`, chat5); one
  that works (`build_stop`, the planning step, `plan_town`) is not cut, so a site manager told to
  stop may still be ended by force after 25 s.
- A work package short of single cells its builder could not set (at most one in a hundred, each with
  an error of its own) is reported built with the cells said, and its building is accepted so (ct48,
  the owner's decision after town4-s7: a smithy one cell short held its district's five streets for
  good). A package short of more than that, or of materials, is handed back as before and holds what
  waits for its box.
- `mc.observe` in the `vanilla` profile holds the thread for 100 to 150 ms a call (the sight
  rays), and a reflex tick sometimes as long: the longest stretches left after w12.
- The crouch through a gap of 1.5 (crouch1, `src/body/crouch.ts`) was measured in memory and on a test server, not seen in a
  game or with a model. Only the four sides, no dig and no block on the way, no jump while crouching, no diagonal and no
  crawl. The pace of a forced crouch (shift let go, the standing box not fitting) is the sneak's, taken from the game's
  behaviour.
- mineflayer-pathfinder sets the speed to zero at a walk's stop (not a player's move; kept on
  the owner's word, round 17b3 discarded); the slide during a walk on ice is replanned (17b2).
