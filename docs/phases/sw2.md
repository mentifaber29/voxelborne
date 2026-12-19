# Round sw2: the agent in the box by default, everything behind `npm run up`

The owner, 2026-12-08:

> yes, build everything in behind npm run up. the agent as a docker box should be the standard; if
> this is not possible or doesn't work, a red error message should come, and there should be a
> switch in the env vars that by default is set so that docker is used for the agent, but you can
> also set it to pure node so that the agent runs there. so if you want to run the agent in node
> only, you have to set this manually first before it works; this is to prevent you from just
> running an agent on your pc without knowing. [...] do I then actually still need npm run
> box:up ? probably not any more.

## The change

- **The switch** (`src/core/runtime.ts`): `AGENT_RUNTIME` is `docker` unless set to `node`.
- **`npm run agent` on the PC** is refused with `docker`, in red, with both ways named (`npm run
  up`, or `AGENT_RUNTIME=node`). In a container it is never asked (`AGENT_IN_BOX`, which
  `compose.agent.yaml` sets, or Docker's `/.dockerenv`). The queue's commands start no agent and
  work anywhere. The series files that start the agent as a process set `node` themselves.
- **`npm run up`** (`src/up.ts`) with `docker`:
  1. Docker is asked (`docker version`). No answer: a red text, exit 1, nothing started.
  2. The box: one that runs with the ports this start needs is left as it is; one that lacks a port
     is renewed when no run is in it, and else the start is refused in red (a restart would cut
     that run's network); none: started, its image built from the checkout.
  3. With building on (sw1): `/v1` and the planner on the PC, the planner's budget address the
     box's dashboard, its world the agent's bot at `BOX_WORLD_API_PORT`.
  4. The agent: `docker compose run` of the box's `agent` service with `npm run agent -- <args>`,
     named `voxelborne-up-agent-<pid>`, given `MC_SERVER` and, with building on, the two services'
     addresses and its world API port. It has the terminal; Ctrl-C ends it in order. Should
     docker's own process be gone first, the container is stopped by its name.
  The box stays up when `npm run up` ends. So `npm run box:up` is not needed for the agent any
  more; it stays for `npm run box -- <command>` (an eval in the box) and for the box alone.
  With `node` everything is as before sw2.
- **The box's ports** (`compose.agent.yaml`): out to the PC `8768 8766` by default (the planner's
  and the design service's); into the box the dashboard's and the world API's (`BOX_WORLD_API_PORT`,
  18770), which is published on the PC's 127.0.0.1. The forwarder writes the ports that come in
  into its ready file too, by which a box of before is told.

## Tried by hand (macOS, Docker Desktop 29.8, no model)

- `npm run agent` on the PC: the red refusal, exit 2; `--list` works.
- `npm run up` with no `docker` on the PATH: the red text, exit 1, nothing started.
- `BRAIN_BUILD=off npm run up -- --no-agent`: the running box left as it was, nothing else started.
- `npm run up -- --no-agent` with building on: the box of before (no way out for 8766, none in for
  18770, no run in it) renewed; `/v1` and the planner started; from a container of the box
  `http://127.0.0.1:8766/v1/health` and `:8768/api/health` answer 200; a listener on
  127.0.0.1:18770 in the box answers a request from the PC with the Host header kept; Ctrl-C ended
  the two services and left the box up.
- `npm run up -- -- --list`: the agent's container started in the box, printed the queue of the
  box's memory, ended; `npm run up` stopped the services and left with 0.
- `AGENT_RUNTIME=node BRAIN_BUILD=off npm run up -- --no-agent`: the dashboard on the PC as before.

## Tests

- `src/core/runtime.test.ts` (5): the switch, the refusal and where it is not asked, the text for a
  missing Docker, the compose file's mark and ports against the forwarder's rules, a running box's
  ports read from its ready file.
- `src/container/box.test.ts`: the default ports.
- `npm run typecheck` clean; `npm test` 4,830 tests, the four known failures.

## Open

- No agent with a bot was run through `npm run up` in the box, and no building task with a model:
  the planner's questions to a real bot's world API through the box are untried.
- Nothing tried on Windows (the `docker` command's start, the terminal's Ctrl-C through docker).
- One world API port: a second agent process in the box (a town's site managers) cannot serve it too.
- In the box the planner's port is the one named, and a taken one is a refusal, not the next free one.
- `--mode admin` runs on the PC as before.
