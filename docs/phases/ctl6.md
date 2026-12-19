# Round ctl6: an agent launched with Build tools gets the build services

On `main`, after `27ea7cbc` (lis1). The owner's word of 2026-12-15: when Build tools are chosen in the
Launch form, the addresses are to be given to the agent by themselves and the services started as
`npm run up` starts them, and a red line under the field is to say that the launch starts them.

## 1. The case

The owner's agent, launched from the Control page on pool server 1 with Build tools on, could not
build with the build tools. Read from the running system on 2026-12-15, changing nothing:

- The run's container (`voxelborne-run-734283459dd7`) had `BRAIN_BUILD=on`, `MC_VANILLA=build-assist`,
  `BUILD_PLACE=remote`, `BUILD_SUPPLY=chests`, `BUILD_SET_STATE=on` and **no `PIPELINE_*` variable**.
- Its start line: "Building (BRAIN_BUILD): on, the build tools for every task; design service none
  (PIPELINE_V1_URL is not set: no designs of its own, structures of the library only), planner none
  (PIPELINE_PLANNER_URL is not set: no settlements)."
- Nothing answered on 8766, 8767 or 8768. `structures/` was empty, so the library held the four
  built-in structures and nothing else.
- The box passed 8768 and 8766 out and 18770 in (`/tmp/box.ready`): the way was there, nobody used it.

So the agent had `build_structure` for a hut, a cottage, a tower and a wall, and neither
`design_structure` nor a planner tool: "build a house" had nothing to design with.

## 2. The cause

`npm run up` does three things for an agent that builds (`src/up.ts`, sw1): it starts `/v1`, it starts
the planner with the agent's bot as its world, and it gives the agent `PIPELINE_V1_URL`,
`PIPELINE_PLANNER_URL` and `AGENT_WORLD_API_PORT`. The Launch form did none of them. Its Build tools
field is one option of `RUN_OPTIONS` with one variable, `BRAIN_BUILD` (`src/supervisor/runDescription.ts`),
and a run's environment is the options' variables plus what the checkout's `.env` says inside the
container. The Services cards (ctl5) start `/v1`, the planner and the observer by hand, but no run
is told their addresses: those had to stand in `.env`, where sw1 took them out of a user's sight.

## 3. The change

For an agent's run whose Build tools are not off (`needsBuildServices`: `on` and `auto`, as `npm run up`
reads "not off"); an eval and an arena run are as before.

- **The addresses** (`buildServiceVariables`, `src/supervisor/runDescription.ts`): `makeRun` adds
  `PIPELINE_V1_URL=http://127.0.0.1:8766`, `PIPELINE_PLANNER_URL=http://127.0.0.1:8768` and
  `AGENT_WORLD_API_PORT=<the box's port>` after the options' variables. The port is `BOX_WORLD_API_PORT`
  of the shell or `.env`, else 18770 (`worldApiPortOf` in `src/container/box.ts`, through
  `RunContext.worldApiPort`). The review shows them among "Variables, exactly as the run gets them".
- **The services** (`Programs.ensureBuildServices`, `src/supervisor/programs.ts`): a service whose port
  answers is left as it is, whoever started it. One that does not is started as its card starts it, by
  the browser that launched, and waited for until its port answers, 120 s as `npm run up` waits. The
  planner is started with the agent's bot as its world: `ProgramArgs.world` (`observer`, the card's
  default and its port 8767 as before; `agent`, the box's world API port), a closed set as every
  argument of a program is. One look at a time: two launches at once start each service once. What is
  started is the supervisor's program like any other: its card shows its output and stops it, and it
  ends with the supervisor.
- **The step** (`Runs.start`, `src/supervisor/runs.ts`): `run-services`, after the image's build and
  before the server is looked at again, recorded in the activity list. First the box's ports
  (`docker exec voxelborne-box cat /tmp/box.ready`, `portsOfReadyFile`): a box that passes 8766 or 8768
  out not, or the world API's port in not, is refused in words before anything is started. Then the
  services. A cancelled start ends the wait; the service goes on starting.
- **Refused before the start is taken** (`buildServicesProblem`): the supervisor ending, the admin mode
  running (its planner holds 8768 and hands out no work packages), the pipeline's setup running, a
  card's planner with no observer running, and no Python for the pipeline when something has to be
  started. The form shows the refusal as the answer to Launch.
- **One port for the world API**: a run that builds while another run's container holds
  `AGENT_WORLD_API_PORT` gets the variable empty (set, so `.env`'s value does not fill it in; the agent
  reads "no port") and the phase line says so.
- **The red line** (`OptionSpec.warn`, `Field.svelte`'s `danger`, `OptionField.svelte`): a spec may name
  values, kinds and a text, and the field shows the text in the danger colour under its help while the
  value is one of them and the form's kind fits. Build tools has it for an agent's `auto` and `on`:
  what is started, on which ports, that the agent is given the addresses, that both keep running after
  the run, and that designs cost real money. It is no error: the help stays, and an error shows beside it.
  The review's list of what happens before the container has a line for the services too.
- `Kit.svelte` shows a field with such a line.

## 4. Tests and what they showed

- `src/supervisor/runDescription.test.ts` (18, 17 pass, 1 skipped as before): the three variables for
  `on` and `auto`, none for `off`, an agent's default, an eval; they are the last variables and the
  others are unchanged; the addresses' ports are `PORTS` of `programs.ts` and in the box's
  `DEFAULT_OUT_PORTS`; `BOX_WORLD_API_PORT` moves the port; the warning's values, kinds and text; no
  other option has one. Two older tests held the list of an agent's variables and name the three now.
- `src/supervisor/programs.test.ts` (6 new): the planner's world by argument, by `BOX_WORLD_API_PORT`
  and by the context; both started in order and waited for; services that answer left alone, with no
  Python either; each refusal; a service that ends before it answers (with its exit and last lines),
  one that never answers, a cancelled wait; two launches at once.
- `src/supervisor/runsBuildServicesCtl6.test.ts` (9, new, a fake Docker): the services before the
  container and the variables on Docker's command line; off, an eval: nothing asked, nothing given;
  the review; the refusal before the start; a service that fails makes no container; a cancel; the
  box's ports, three ways, and a box that cannot be read; one port for two runs; a supervisor with no
  programs.
- All files of `src/supervisor` and `src/container/box.test.ts`: 336 tests, 331 pass, 2 skipped, 3 fail.
  The three are the ones that fail on this Mac at `27ea7cbc` too (lis1's record): `boxControl.test.ts`
  ("the state: up, partly, down"), `programs.test.ts` ("taskkill by its full path"),
  `supervisor.test.ts` ("stop and remake are refused while the lock is held"). Not looked into.
- `npm test` (the owner's agent playing, memory pressure 2): 5980 tests, 5971 pass, 4 skipped, 5 fail: the three
  above, `src/brain/offLoop28c4.test.ts` (red at `27ea7cbc` too) and `src/body/lavaHandover10z.test.ts`, a timing
  test that passes alone (2 of 2), as in lis1's run.
- `npm run typecheck`: clean. `svelte-check` in `pipeline/ui`: 758 files, 0 errors, 0 warnings.
  `vite build` (into a scratch directory, the served build left alone): built.
- The field itself: `OptionField.svelte` rendered on the server side with the real `build` option as
  the page gets it (through JSON): the red line for `on` and `auto` of an agent, none for `off`, for an
  eval, and with no kind; with an error both show. In the browser on the dev server's `#/kit`: the line
  is under the grey note, `rgb(216, 107, 107)` (`--danger`), and goes when the select says off.
- `portsOfReadyFile` on the running box's own file: 8766 and 8768 out, 8770 and 18770 in.
- `src/core/guide.test.ts`: 7 of 7 (the two pages changed).

## 5. Open

- **No real launch.** The owner's supervisor ran the code of before and their agent was playing on pool
  server 1 with the memory pressure at 2: no supervisor of this round's code was started, no service
  was started by it, no agent built. A supervisor started again has the change; the form's hint needs
  the supervisor's new option list, the page's new build (the box's image builds it).
- The services end with the supervisor; a run's container does not. An agent that plays on has
  addresses nothing answers at until the services are started again.
- A second run that builds reads no world of its own: the planner asks the first run's bot. On another
  server that is the wrong ground. The review shows such a run the port it will not get.
- A planner that answers already is not asked what world it reads.
- What is waited for is the port, not `/v1/health`.
- A preset of an agent with Build tools on starts the services too (it starts through `Runs.start`).
  Its plan shows the step's line; the red line stands in the form it is saved from, not on the preset.
