# Round ctl2: Launch and Running, agents and teams started from the Control page

Branch `claude/ctl2-launch-66fa89`, on `ff008c9` of `claude/ui-redesign-composition-a59675` (the
worktree was cut there already; `git merge-base --is-ancestor ff008c9 HEAD` held before anything was
done). Stage 4 of [docs/plans/dashboard-control.md](../plans/dashboard-control.md); it builds on the
supervisor of [ctl1](ctl1.md), [ctl1b](ctl1b.md) and [ctl1c](ctl1c.md).

What the owner wants (translated): one Control page from which servers and agents are put together
and started, so that no command is needed. This round builds starting an agent or a team, seeing what
runs, reading a run's log and stopping it. Eval runs, the arena, presets and the activity log are
stage 5; starting the box from the page is stage 7.

**No agent was launched live.** Nothing was started, stopped or removed on the PC but two throwaway
containers that only printed and waited (section 4).

## 1. What was built

- **One description of every option of a run** (`src/supervisor/runDescription.ts`, `RUN_OPTIONS`):
  each flag of `npm run agent` that starts a run and each variable a run takes, with its type, its
  bounds, closed set or pattern, its default, the card of the form it belongs to and one line of help.
  Read from the code: the flags of `src/brain/cli.ts` (`--bot`, `--goal`, `--until-empty`, `--resume`,
  `--director`, `--multiagent` with `--max-agents`, `--max-depth` and `--max-spawns`, `--perception`,
  `--no-shelter`, `--owner`, `--teammate`, `--out`); `BRAIN_PROVIDER`, `BRAIN_MODEL`, the two efforts,
  `BRAIN_PLANNER_MODEL` and `BRAIN_COMPACT_AT_TOKENS` of `src/brain/config.ts`, the providers of
  `llm-providers.json`; `MC_SERVER`; `BRAIN_CHAT`; `MC_VANILLA`; `BRAIN_BUILD`, `BUILD_PLACE`,
  `BUILD_PLACE_RADIUS`, `BUILD_SUPPLY`, `BUILD_SET_STATE` and `BRAIN_JOIN` (the build aids, offered only
  with build-assist); `MAX_PLAYERS` of compose.yaml. One option is the run's own: whether the box's
  image is built first. The queue's commands (`--add`, `--list`, `--cancel`, `--team`, `--urgent`,
  `--by`) start nothing and are left out.
  - `checkRun` checks a request value by value; `makeRun` makes the run from it: the agent's arguments
    (each one word, `--flag=value`), the variables, the command a person would type on the PC and the
    same in the box, whether it is a team, and what the numbers come to ("2 bots plus up to 6
    sub-agents at once; the server allows 8 players, its owner's among them"). *Corrected after the
    review (section 8, points 1 and 4): the command first shown, `MC_SERVER=3 npm run agent -- ...`, is
    no PowerShell, and a word in single quotes with a double quote in it is split by Windows
    PowerShell 5.1; the variables and the arguments are now shown as lists, and a PowerShell line only
    where it is exact. The "no sub-agents" line was wrong too: off was not sent.*
  - The agent's own checks run on what was made, so that a run the agent would refuse at its start is
    refused here: `parseOwners` for every name, `loadSpawnSettings` with the three limits,
    `vanillaMode`, `chatLineSetting`, and `loadBrainConfig` on the made variables (a model of another
    provider's family, effort `none` with Claude, a provider whose key `.env` does not set, `compatible`
    without `BRAIN_BASE_URL`). A key's presence is passed to it as a placeholder; its value is never
    read into an answer.
  - Once a provider is chosen, the model card's fields go to the run even empty (`BRAIN_MODEL=`), so
    that nothing of `.env`'s model settings (another provider's model, an effort Claude does not take)
    meets it. *Since the review every option goes to the run, the provider among them (section 8,
    point 1).*
- **The supervisor's runs** (`src/supervisor/runs.ts`, `Runs`): start, the list, a run's log, stop and
  remove, Docker through `DockerRun` as for the servers.
  - A run is one detached container of the box's `agent` service: `docker compose -f
    <checkout>/compose.agent.yaml run --detach --no-deps --name voxelborne-run-<id> --label ... -e ...
    agent node --import tsx src/brain/cli.ts <arguments>`. Its labels: `voxelborne.run.supervisor=1`, the
    id (12 random hex digits), who asked (the paired browser's label), when, the server, the bots and
    the checked description as JSON. The containers are the state: a restart of the supervisor reads
    them back (the description checked again; a label that does not check makes the run another's).
  - Shared with `src/container/box.ts` (exported, `npm run box` unchanged): `findBox` and `composeEnv`
    (the mounts as `npm run box` makes them), `detachedRunArgs` and `buildImageArgs` beside `runArgs`,
    `PROJECT`, `RUN_SERVICE`, `BOX_CONTAINER`, `imageFor`.
  - A start is answered at once (202) and runs on; until its container exists it is in the list as
    "starting", and a start that fails stays there as "never started" with Docker's words until it is
    removed. It is refused, with a line that says what to do, when the checkout has no `.env`, the box
    is not up (`npm run box:up`; starting it from the page is a later stage), the server is not up or
    not healthy yet (start it on Servers), the server's lock is held or cannot be read (*before the review only a read that threw counted; a file that is no lock read as dead, which is free: point 9*), a start for the
    server is under way, a run container of the box names the server, or two starts are under way.
  - The list: every run container of the box, the supervisor's own and others' (`npm run box -- ...`
    of the coordinator), each with its id, whether it is the supervisor's, who asked, a line of what it
    is (the bots and the goal, or another's command), its server (its label, or `MC_SERVER` of another's
    environment, the only variable read of it), its bots, its state (starting, running, stopping, ended,
    never started), its times, its exit code and how it ended.
  - A run's log: its last 1 to 1,000 lines, both streams put back in the order they were written
    (`docker logs --timestamps`, sorted by Docker's time), every secret hidden and then each line cut at
    1,000 characters, as for a server's log. Readable after the run ended.
  - Stop: `docker stop` of the container, which sends the service's stop signal (SIGINT, as Ctrl-C):
    the agent ends its task (it stays in its queue) and frees its lock; Docker kills it after 30 s.
    Answered at once (202), its outcome in the list. Another's run is stopped only with force.
  - Remove: an ended run (`docker rm`, its log with it), or a start that never made a container.
    Another's only with force.
- **The HTTP routes** (`src/supervisor/http.ts`, under `/control/supervisor/`, all with a paired key):
  `GET /runs`, `GET /runs/options` (the form's description, this checkout's providers with whether
  `.env` sets each one's key, the server's players, the checkout and the image), `POST /runs/preview`
  (what a description makes; starts nothing), `POST /runs` (start, 202), `GET /runs/<id>/logs?lines=`,
  `POST /runs/<id>/stop {force?}` (202), `POST /runs/<id>/remove {force?}`. The supervisor's output
  names each action taken and its run's id, never a value of a request.
- **The page** (`pipeline/ui/src/supervisor/`): the Control page's `Tabs` are Servers, Launch and
  Running.
  - Launch (`LaunchForm.svelte`, `OptionField.svelte`) is made from `GET /runs/options`, in cards:
    Server (a list of the pool's nine; only servers that are up and free can be chosen, each other says
    why: not up, still starting, in use by its lock's job, another's run plays on it), Bots (names; two
    or more show "team of n"), Task, Model (the provider's default model and a missing key named in the
    list), Sub-agents (the three limits only when on, and the line of what they come to), Behaviour (the
    build aids only with build-assist), Run (the output's directory, the image built first or not, and
    which image from which checkout), and Review: what Launch starts, the variables, the command on the
    PC and in the box. Each change is checked by the supervisor a moment after it is made; a refusal is
    shown on the field it names and in the review. Launch is disabled while anything blocks it (no
    `.env`, the box down, the server not free, two starts under way, a refusal) and asks first: what it
    starts, which model it calls, that it spends the model's budget until the queue is empty or it is
    stopped, and whether the image is built first. Checkboxes, not switches: nothing holds until Launch
    (the kit's rule for a setting with a Save).
  - Running (`RunningList.svelte`, `RunLogsPanel.svelte`): the runs that run, then those that ended, as
    cards with their state, server, bots, age, who asked, container, command and how they ended; "not
    this page's" on another's. "Open in Agents" when the dashboard lists the run's process (its pool
    server, started after the run, its bots in the label). Logs (100 to 1,000 lines, read again every
    4 s while it runs, Follow to stop that). Stop asked first: the supervisor's own run "Stop run";
    another's "Stop a run that is not this page's?", naming its command and that it is someone else's
    work, "Stop it anyway" sends force. Remove for one that ended, asked first likewise.
  - `toast()` for what an action came to, and for a run's change seen later (up, ended with its exit
    code, never started, a stop that failed). The address keeps the part and the open run:
    `#/control/launch`, `#/control/running?run=0a1b2c3d4e5f`.
  - Only the kit's components and `app.css`'s tokens; no pixel size and no colour of the page's own.

## 2. Decisions

| Question | Decided | Why |
| --- | --- | --- |
| Does a start build the image first? | Yes by default, as `npm run box --` does; the form can turn it off; the page says which and names the image and the checkout | A run should have the checkout's code as it is. Unchanged code is cached. The owner can turn it off beside timed runs |
| How is it built? | `docker compose build --quiet agent` as a step of its own, then the box, the server and its lock are looked at again, then the container starts | A first build takes minutes, in which another job could take the server. The window is left only between the last look and the agent's own lock (the container's and node's start, seconds) |
| How are ended runs kept? | No `--rm`; the newest 20 ended runs of the supervisor's are kept, older ones removed at its next start; Remove takes one away | Their log and exit code stay readable; the number stays bounded without a timer |
| How is a run stopped? | `docker stop`: the service's stop signal is SIGINT (compose.agent.yaml), tini passes it to the process group, the agent takes it as Ctrl-C | Its task stays in the queue and its lock is freed |
| How many starts at once? | Two; one per server | A build is a burst of CPU; the lock allows one agent process per server anyway |
| How is the agent started? | `node --import tsx src/brain/cli.ts` with the arguments as an array, no `npm run`, no shell | `npm run` builds a shell line from its arguments |
| Which variables does a run get? | Only the description's; the shell's are not forwarded (unlike `npm run box --`) | The supervisor's environment holds `.env`'s keys; a run reads `.env` itself |
| How is a run named in a request? | By the id the list gives it: the supervisor's 12 hex digits, or `c-` and another's container's first 12 | Never by a container's name, so nothing else can be named |

## 3. Security, rule by rule

| Rule | Code | Test |
| --- | --- | --- |
| Every run route needs a paired browser's key, reads too; the admin token is not one; Docker is not asked without it | `http.ts` `own` (the key before any route), `runRoute` | `runsHttp.test.ts` "every run route needs a paired browser's key, reads too" |
| The Host first (421); an Origin other than the supervisor's own is refused (403), reads and writes | `http.ts` (ctl1c, unchanged) | `runsHttp.test.ts` "the Host is checked first ..." |
| A write is JSON (415) of at most 16 KiB (413) with no query (400); a body is valid JSON (400) | `http.ts` `writeBody`, `readBody` | `runsHttp.test.ts` "a write is JSON of at most 16 KiB ..." |
| A key the description does not know is refused (422) and not repeated (a guessed key's name or value never comes back) | `runDescription.ts` `checkRun` | `runDescription.test.ts` "refused: ..." (four unknown keys); `runsHttp.test.ts` (seven bodies with `command`, `image`, `composeFile`, `mounts`, `env`, a key, `name`) |
| No route takes a command, a path, an image, a compose file, a mount or a variable's name: the compose file, the image, the service and the agent's entry are the supervisor's own | `runs.ts` `start`, `box.ts` `detachedRunArgs`, `buildImageArgs` | `runs.test.ts` "a start: ..." (the whole argument array); `runsHttp.test.ts` |
| A bot's, an owner's and a teammate's name is `\w{1,16}` (the agent's `parseOwners` too), each once; 1 to 8 bots (MAX_PLAYERS); a bot is no teammate elsewhere | `runDescription.ts` `nameProblem`, `checkRun` | `runDescription.test.ts` "refused: ..." |
| Sub-agents: the three limits in the agent's bounds (`AGENT_BOUNDS`, `loadSpawnSettings`), and room left for a sub-agent | `runDescription.ts` | `runDescription.test.ts` "the closed sets and bounds are the agent's ...", "refused: ..." |
| The goal is a text of at most 2,000 characters, newlines and tabs but no other control character, well-formed | `runDescription.ts` `goalProblem` | `runDescription.test.ts` "refused: ..." |
| A goal with quotes, `$(...)`, newlines or a leading `-` (or `--director`, `--bot=...` inside it) is one argument and is taken as the goal by cli.ts's own strict parser | `runDescription.ts` `runArguments` (`--goal=<text>`); `runs.ts` (`execFile` array) | `runDescription.test.ts` "a goal with quotes ..." (cli.ts's `parseArgs` options read from its source); `runs.test.ts` "a start: ..." (one element of Docker's arguments); live (section 4: such a goal arrived whole in a container) |
| A provider is one this checkout knows; a model matches a strict pattern (no leading `-`, no space, no `$`); efforts and modes from their closed sets; numbers within their bounds; the server a whole number 1 to 9 written as one | `runDescription.ts` `checkValue` | `runDescription.test.ts` "refused: ...", "the closed sets and bounds are the agent's ..." (each set's values taken by the agent's own check, a value outside refused by both) |
| The output is one directory under `runs/`: `[A-Za-z0-9][A-Za-z0-9_-]{0,47}`, written `--out=runs/<label>` | `runDescription.ts` `OUT_PATTERN`, `runArguments` | `runDescription.test.ts` "refused: ..." (`../x`, `a/b`, `.hidden`, `C:` ...) |
| Variables only by the description's names; never a key, a token, a password, a directory or a Docker setting | `runDescription.ts` `runVariables` | `runDescription.test.ts` "only the description's names become variables ..." |
| The agent's model check runs on the made variables; a key's value never enters it or an answer | `runDescription.ts` `agentChecks` | `runDescription.test.ts` "the agent's own model check ..." |
| The options' answer says whether `.env` sets a key, never the key | `runDescription.ts` `knownProviders` | `runsHttp.test.ts` "options and preview ..." |
| No key of `.env` in a label, a log line, an error or the list: secrets hidden in Docker's words, a log, another's command; another's environment read for `MC_SERVER` alone. *Corrected after the review (point 3): the values hidden were made once, from the supervisor's own environment, so the key the run uses could show; and `.env`'s other values (a model's name) are not hidden: since the review the form even starts from them* | `runs.ts` `clean`, `errorLine`, `runContainer` | `runs.test.ts` "the list ..." (a key in another's command hidden, its environment's key never shown), "a start that fails ...", "a run's log ..." |
| A container's labels and name hold only what the supervisor made or checked (its id, the paired label, the time, the checked server, bots and description) | `runs.ts` `start` | `runs.test.ts` "a start: ..." |
| One run per server; at most two starts at once; the server looked at again after the build | `runs.ts` `refuseServer`, `start` | `runs.test.ts` "refused starts ...", "the server is looked at again after the image's build ..." |
| The start's refusals say what to do: box down, server down, lock held or unreadable, no `.env` | `runs.ts` `boxUp`, `serverReady`, `start` | `runs.test.ts` "refused starts ..." |
| A log is 1 to 1,000 lines, hidden first, then cut | `runs.ts` `logs`; `http.ts` `linesOf` | `runs.test.ts` "a run's log ..."; `runsHttp.test.ts` (5,000: 422) |
| Stop and remove act on run containers of the box only, found by their labels (project, service `agent`, one-off; checked again after Docker's filter) and by the list's id, never by a name a request sends; the box, its dashboard and a pool server are never stopped or removed | `runs.ts` `containers`, `runContainer`, `find`; `http.ts` (`RUN_ID`) | `runs.test.ts` "stop: ..." (the box, the dashboard and a server by name, by `c-` and their id, by a full id, with Docker's filter applied and failed); `runsHttp.test.ts` "a run is named by the id the list gives it ..." |
| Another's run is stopped or removed only with force | `runs.ts` `stop`, `remove` | `runs.test.ts` "stop: ...", "remove: ..."; `runsHttp.test.ts` "start, list, log, stop and remove ..." |
| The list tells the supervisor's own runs from others; a restart finds its runs again; a forged label makes a run another's | `runs.ts` `ownOf` | `runs.test.ts` "the list ...", "a restart of the supervisor finds its runs again ..." |
| What held for the pool's routes holds as it was (ctl1 to ctl1c) | `src/supervisor/*` | the suites of `src/supervisor/`, unchanged and passing |

## 4. Checked

- `npx tsc -p tsconfig.json --noEmit`: clean. `npm test`: 2,025 tests, 2,023 passed, 2 skipped, none
  failed (2,024 before the build was made a step of its own and its test added).
  New: `src/supervisor/runDescription.test.ts` 11, `runs.test.ts` 9, `runsHttp.test.ts` 6. `npm run
  check` in `pipeline/ui`: 0 errors, 0 warnings; `npm run build`: built.
  `pipeline/tests/test_planner_ui.py`: 28 passed.
- `docker compose -f compose.agent.yaml config agent` (reading): compose takes the `agent` service when
  it is named, though it has a profile, so `build --quiet agent` builds it.
- **The page, live**, on a supervisor of my own (port 8781, its directory temporary, the box's
  dashboard at 8770 behind it, read only), paired with a code of `npm run supervisor:pair`:
  - Launch with the real pool: servers 2 to 8 "in use by" their coordinator's jobs, server 9 "not up",
    server 1 at first in use and later "up and free" (its job had ended); the providers of this checkout
    with "GEMINI_API_KEY not set in .env" and the like; the worktree's missing `.env` said at the top and
    in the review, and Launch disabled for it.
  - Typed: the bots "Alex, Sam" ("team of 2"), a goal with quotes, `$(whoami)`, `-x --director`; the
    provider anthropic (its default model named); sub-agents on with 8 agents at once ("2 bots plus up
    to 6 sub-agents at once; the server allows 8 players, its owner's among them"); a model `$(id)`
    (refused on its field by the pattern), then `gpt-6-luna` (refused on its field by the agent's own
    check: an OpenAI model with anthropic), then `claude-sonnet-5-5`. The review showed the variables
    (`BRAIN_REASONING_EFFORT=` and the others empty, "the default") and both commands with the goal in
    one quoted word.
  - Running: the coordinator's two eval runs as "Another's run", "not this page's", servers 7 and 6
    (from their `MC_SERVER`), their commands, "Open in Agents" linking to the processes the dashboard
    lists on those servers (pids 455698 and 441447, as the Overview showed them); a log opened (its
    lines, the address `#/control/running?run=c-77865bc1cbaf`). **No click on Launch, Stop or Remove**,
    and none on a server's Start, Stop or Restart.
  - The console: only the 401s from before pairing and the 422s of previews of an unfinished form; no
    content-policy violation. The supervisor's own output named the pairing and nothing else.
  - Found on the way and fixed: the page's inputs fill their row, which put a checkbox in the middle of
    its card (it keeps the browser's size now); the empty Bots field showed a refusal before anything
    was typed (the review now says "Name at least one bot."); `app.css`'s `.facts` right-aligns its
    values, so the review and the run cards use classes of their own.
- **Docker's mechanics, live** (`scratchpad/probe/probe.ts`, not committed): two throwaway containers
  of the `agent` service, on the running box's image `voxelborne-box:3d21235465` (no build; the
  image checked present first), every mount in a temporary folder (an empty `.env`, empty memory,
  ledger, cache and runs), each running `node -e` that printed and waited at most 25 s. Made with
  `detachedRunArgs`, then listed, logged, stopped and removed through `Runs` on the system's Docker:
  - a detached start took 0.7 s; the container had the supervisor's labels and name, compose's project,
    service and one-off labels, `StopSignal` SIGINT, `StopTimeout` 30, tini as its entry point;
  - `Runs.list` read both back as the supervisor's own (server 9, its bot), beside the coordinator's two
    runs as others'; the second, which exited at once, as "ended, exit 3";
  - a value with quotes, `$(whoami)` and a newline arrived in the container whole;
  - the log held both streams; the ended one's log was readable;
  - `Runs.stop` without force: SIGINT reached the process (its handler printed and exited 130), the stop
    took 0.6 s, the list said "ended, exit 130", the log still readable;
  - `Runs.remove` removed both; afterwards no `voxelborne-run-*` container was left and the folder was
    removed. Two of the five allowed containers were used.
- Afterwards: my supervisor ended, its temporary directory removed, the pane's viewport reset; the box,
  its dashboard, the pool and the coordinator's runs as they were.

## 5. Not checked

- **No agent was launched live**, from the page or otherwise: a run spends the model's budget and takes
  a server the coordinator may want; the first live launch is the owner's. So a whole start (the
  image's build, the agent's connection, its lock taken in the box) is checked against a recorded
  Docker only; the container's mechanics are checked with `node -e`.
- **Stop and Remove of a real run** were not clicked, nor their questions opened: the coordinator's runs
  were the only real ones. The supervisor's stop and remove ran live only on the two throwaway
  containers.
- **The Launch question** (`ask()`) was not opened live (Launch was disabled: the worktree has no
  `.env`); its words are in the code.
- **Which checkout a launch runs.** The supervisor builds and runs its own checkout's code (`imageFor`
  of the checkout): started in a worktree, runs have the worktree's code and need the worktree's `.env`.
  The page names the checkout and the image. Whether the owner wants the supervisor to run another
  checkout's code (the main one's) is a question for him.
- The "Open in Agents" match is a guess from the server, the time and the bots; an eval run without
  `MC_SERVER` (one that picks its servers) has no server in the list, and only its lock keeps a start
  off its server.

## 6. Outside this round's files

- `src/container/box.ts`: exports only (`findBox`, `PROJECT`, `RUN_SERVICE`) and two functions beside
  `runArgs` (`detachedRunArgs`, `buildImageArgs`); what `npm run box` does is unchanged
  (`box.test.ts` passes as it was).
- The shell, `app.css`, the kit and `src/control/` needed no change.
- `README.md` and the plan's table: stage 4 built, to be brought up to date at the merge. The plan's
  section 5 ("`agent` with every flag | Control, Launch") holds; the README might name Launch and
  Running.

## 7. Holes

- **The lock's window.** The server is looked at last right before the container starts; the agent
  takes its lock a few seconds later. A job that takes the server in between wins; the run then ends
  at once with the agent's own refusal (exit 2) in its log.
- **Lock files are writable from the box's containers** (ctl1): a program that got out of the sandbox
  can make a server look held (a start is refused) or free (only the run containers' check is left).
- **A program in the box can disturb a run** it shares the process list and the user with, as it could
  any run of `npm run box`. It cannot start, stop or remove one through the supervisor.
- **Another's run can be stopped from the page** by a paired browser, after the question and with
  force: by design, since the coordinator's runs are the owner's too.
- **The description in a label** holds the goal: whoever can read Docker's containers on the PC reads
  it (no container can).
- **Two of another's runs whose container ids share their first 12 digits** would share an id; the
  first one found is acted on. Docker's ids are random 256-bit values.
- **The build is a burst of CPU** beside timed runs; the form can turn it off.
- **A start's outcome before its container exists lives in memory**: a supervisor ended during a build
  forgets that start. *Corrected after the review (point 7): before, "no container is made by it
  afterwards" did not hold: the supervisor's end waited for the build and then made the container.
  Since the review its end cancels the start first.*
- **Kept runs' logs have no size limit on Docker's disk**: a run that writes much keeps it until it is
  removed.
- **Ended runs are pruned only at a start**: with no new start, the supervisor's ended runs stay (Remove
  takes them away).
- **PowerShell 7 was not run** (it is not installed on this PC): the line's quoting is the same in 7
  (single quotes, no character of either's special set), and Windows PowerShell 5.1 was run.

## Checked after the build step

The image's build was made a step of its own after the live check of the page and of Docker (section
2), with its test (`runs.test.ts` "the server is looked at again after the image's build ..."). The
throwaway containers did not build, so the separate step was not run live; `docker compose config agent`
showed that compose takes the profiled service when it is named. Then: `npx tsc -p tsconfig.json
--noEmit` clean; `npm test` 2,025 tests, 2,023 passed, 2 skipped, none failed; `npm run check` in
`pipeline/ui` 0 errors, 0 warnings; `npm run build` built.

## 8. After the review

Two reviews read 5078a3c (the starting session's and an independent one). The core rules held: no
value becomes a flag, a second argument, a variable's name, a path or an image; no new route works
without the key; nothing that is no run can be stopped or removed. They found the points below; each is
fixed with a test that fails on 5078a3c. Run there in a worktree of its own (the new tests and
`fakeBox.ts` copied in): `runDescription.test.ts` 10 of 14 failed, `runs.test.ts` 14 of 19,
`runsHttp.test.ts` 3 of 7, `runsReview.test.ts` 3 of 3; every test named "review n" among the failing.

| # | Found | Fixed | Test |
| --- | --- | --- | --- |
| 1 | What the review card said was not always what ran. "Sub-agents: off" sent nothing, so `BRAIN_MULTIAGENT=on` in `.env`, or `agents.multiagent: true` in the dashboard's settings file (in the memory directory, which every container of the box can write; `applySettingsToEnv` fills the environment from it), turned them on with up to ten agents; `BRAIN_IDLE_SHELTER=off` won over a ticked box; perception, chat, the build aids and the owners likewise | The description is total: every option goes to the run explicitly, on or off, default or not, as a variable (now also `BRAIN_MULTIAGENT`, `BRAIN_MAX_AGENTS`, `BRAIN_MAX_DEPTH`, `BRAIN_MAX_SPAWNS_PER_TASK`, `MC_PERCEPTION`, `BRAIN_IDLE_SHELTER`, `BRAIN_OWNERS`, `BRAIN_TEAM`, and the build aids at their defaults) or a flag (`--bot`, `--goal`, `--until-empty`, `--resume`, `--director`, `--out`, always). A variable set before the agent starts wins over `.env` and the settings file. No option has a "not set" any more but the efforts and the models (empty means the provider's or the model's default, and is sent as empty). The form starts from the checkout's `.env` where it sets an option (`envDefaults`, said on the page by name), else from the agent's default; the review says that nothing else decides | `runDescription.test.ts` "review 1: what the review shows is what runs ..." (a hostile `.env` and settings file through `applySettingsToEnv`, `loadSpawnSettings`, `loadBrainConfig`, `resolvePerception` and the build aids' readers), "review 1: the form starts from the checkout's .env ..." |
| 2 | A failing `docker inspect` read as "no runs": a timeout became an empty list, and a second run passed the one-run-per-server look | Only an error whose output parses as a JSON array (a container gone between the two calls) is read; anything else is thrown, so the list and a start fail closed | `runs.test.ts` "review 2" |
| 3 | The values hidden in a run's log were made once, from the supervisor's environment: a key the shell also set hid the shell's and left `.env`'s visible; a custom provider's key variable of another name was never hidden; a key changed later was not | `secretValuesFrom` (config.ts), made at each use from the checkout's `.env` as the file says it, the process's environment, the token and the value of every known provider's key variable. Whether a key is set is read from that file too (the run reads it, not the supervisor's environment) | `runsReview.test.ts` "review 3"; `runs.test.ts` "review 3" |
| 4 | "The command that does the same" was no PowerShell, and a goal such as `x" --multiagent --max-agents=10 "--by=y z` in single quotes was split by Windows PowerShell 5.1 into flags | The variables and the arguments are shown as lists, one word each. A PowerShell line (`$env:NAME='value'; ...; npm run agent -- '...'`) and the box's line only when every value is of a set of characters that 5.1, cmd and npm pass on as written; else a sentence says why. An empty value is written as one space: PowerShell removes a variable set to an empty text, after which `.env` would fill it; every reader of these variables trims the space | `runDescription.test.ts` "review 4: ..." (the line run by `powershell.exe -Command` in a folder of its own, through `npm run` to a `node` that prints its arguments and variables; the review's goal and others get no line), "an empty value sent as one space ..." |
| 5 | A container made but never started (`created`) showed as starting for good; stop said it had ended, remove that it had not | Shown as "never started" (unless its own start is still under way); Remove takes it with a plain `docker rm`; a start prunes it | `runs.test.ts` "review 5" |
| 6 | "Own" was any supervisor's: a second supervisor took the first's runs as its own, stopped them without force, pruned them | Each supervisor has an id of its own in its directory (`supervisor-id`); the label `voxelborne.run.supervisor` holds it; "own" needs it. Another supervisor's run is listed with its id and description, needs force, is never pruned | `runs.test.ts` "review 6"; `runsReview.test.ts` "review 6" |
| 7 | No way out from the page: a start could not be cancelled while its image was built, the supervisor's end waited for it and then made the container; a lock a killed run left behind (its holder the box's, so held for good to the PC) refused every start on that server | Cancel (`POST /runs/<id>/cancel {}`) for a start under way, looked at before the build and before the container; the supervisor's end cancels the starts under way. A lock a process of the box holds while no run container of the box is, or may be, on that server (another's whose server is unknown may be on any) is said in the refusal and on Running, with "Clear the lock" (`POST /runs/locks/<n>/clear {}`, asked first): looked at again at that moment, only that file removed, only if it still holds the same token | `runs.test.ts` "review 7" (both); `runsHttp.test.ts` "review 7" |
| 8 | The goal let through the C1 controls (U+0080 to U+009F), the direction overrides (U+202A to U+202E, U+2066 to U+2069) and a lone CR | Refused, with the line and paragraph separators (U+2028, U+2029); a CR only as part of CRLF. The rule is written from the characters' code points: a tool on the way turned their escapes into the characters themselves | `runDescription.test.ts` "review 8 and 9" |
| 9 | Smaller points | `-p voxelborne-box` in the supervisor's compose calls (`COMPOSE_PROJECT_NAME` outranked the file's `name:`); a lock file that is no lock (it read as dead, which is free) refused as unreadable; a server taken before the first wait (two starts at once: one refused); a device's name (`NUL`, `CON`, `PRN`, `AUX`, `COM1` to `COM9`, `LPT1` to `LPT9`, any case) refused as a bot's, an owner's, a teammate's name and as the output; the lock holder's text hidden before it is cut; a log too long for the buffer cut and said instead of a 500; the supervisor's first import makes its own checkout the working directory, so `src/brain/config.ts` reads no other directory's `.env` (the main checkout's `.env` stays the pool's fallback when the checkout has none, as in ctl1; a run then cannot start); the image named is compose's `BOX_IMAGE`; `http.ts`'s comment says the body is the description itself | `runs.test.ts` "review 9" (five); `runDescription.test.ts` "review 8 and 9"; `runsReview.test.ts` "review 9" (a child process started in a folder with its own `.env`: without the first import it reads that file, with it not); `runsHttp.test.ts` "review 7" (the preview's body) |
| 10 | The record said more than the code | Corrected in place, in italics: section 1 (the command, the sub-agents line, the model card, a lock that cannot be read), section 3 (what is hidden), section 7 (what the end of a supervisor did); section 7 also says now that kept logs have no size limit on Docker's disk and that ended runs are pruned only at a start | — |

Checked after the fixes: `npx tsc -p tsconfig.json --noEmit` clean; `npm test` 2,042 tests, 2,039
passed, 2 skipped, 1 failed: the timing test of `src/body/cosmetics.test.ts` (ctl1b's, "lookAt
resolves on the same tick ..."), with the coordinator's runs and my supervisor busy on the PC;
`src/body/` is unchanged since 5078a3c, and the file alone passed twice afterwards (20 of 20). `npm run
check` in `pipeline/ui` 0 errors, 0 warnings; `npm run build` built; `test_planner_ui.py` 28 passed.

Live, on a supervisor of my own again (8781, its directory temporary, the box's dashboard behind it
read only), no click on Launch, Stop, Remove or a server's action, nothing started:

- without a `.env` in the worktree the form said so, and every provider's key showed as not set (the
  check reads the checkout's file now, which a run from this worktree would read);
- with a `.env` of placeholders for the look (`OPENAI_API_KEY=placeholder-not-a-key`, `MC_USERNAME`,
  `BRAIN_MULTIAGENT=on`, `BRAIN_MAX_AGENTS=10`, `BRAIN_IDLE_SHELTER=off`; written in the worktree,
  ignored by git, removed afterwards): the form started from them and named them; with sub-agents
  ticked off the review said "1 bot, no sub-agents (BRAIN_MULTIAGENT=off is sent)" and listed all 23
  variables (`BRAIN_MULTIAGENT=off` and `BRAIN_IDLE_SHELTER=off` among them) and the two arguments,
  with both PowerShell lines; ticked on, "1 bot plus up to 7 sub-agents at once (Agents at once is 10,
  but the server holds 8)"; the review's goal with double quotes stood as one argument, and no
  command line was shown, with the sentence why. Launch stayed disabled (every server that was up was
  held by the coordinator's runs);
- Running: the coordinator's run as another's; no lock of the box's was left at the time, so the
  clearing was not seen live; a start's cancel cannot be seen without a start, and none was made;
- my supervisor's output named the pairing and nothing else; afterwards it was ended, its directory
  and the placeholder `.env` removed, no `voxelborne-run-*` container on the PC.

Not checked after the review: a cancel, a lock's clearing and a container that never started, live
(held by the unit tests); PowerShell 7 (not installed here); the npm inside the box for the box's line
(that would run the box's own npm, not done).
