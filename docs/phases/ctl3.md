# Round ctl3: eval and arena runs, presets and the activity on the Control page

Branch `claude/ctl3-eval-42dccc`, on `cced8ed` of `claude/ui-redesign-composition-a59675` (the worktree
was cut there already: `git merge-base --is-ancestor cced8ed HEAD` held before anything was done, so no
reset was needed). Stage 5 of [docs/plans/dashboard-control.md](../plans/dashboard-control.md); it builds
on [ctl1](ctl1.md), [ctl1b](ctl1b.md), [ctl1c](ctl1c.md) and [ctl2](ctl2.md).

What the owner wants (translated): one Control page from which servers and agents are put together and
started, so that no command is needed. This round adds eval runs and the arena to Launch, with what the
owner's script does before a long run (the CPU gate, the server's difficulty), presets, a record of what
was done from the page, and the Overview's part of it. World reset, ServerReplay's recording and the
team's board are stage 6; the pipeline's services, the tests and starting the box stage 7.

**No eval, arena run or agent was started, no preset was started, no RCON was sent, live.** Nothing was
started, stopped or removed on the PC (section 4).

## 1. What was built

- **A kind in the description** (`src/supervisor/runDescription.ts`): `agent` (stage 4's `npm run
  agent`, one bot or a team), `eval` (`npm run eval`) and `arena` (`npm run arena`). Every option says
  the kinds it belongs to (`kinds`) and may have a first value of its own for a kind (`kindDefaults`:
  `BRAIN_CHAT` is off for an eval, as `chatLineSetting(env, "off")` in the eval's brain agent has it). A
  description holds every key; a key of another kind is taken only at its default (a description is
  kept whole in a run's label and in a preset) and goes nowhere. A description without a kind (a run of
  stage 4) reads back as an agent's.
  - Read from the code: `src/eval/cli.ts` (`--scenario`, `--agent`, `--runs`, `--origin`, `--out`,
    `--perception`; `--parallel` and `--list` left out), the variables an eval reads (`EVAL_BOT_USERNAME`
    of `src/eval/config.ts`, `NETHER_START_AT` of `setup.ts`, `OCEAN_STRONGHOLD_AT` of
    `oceanStronghold.ts`, `ARENA_GROUND` of `arena/knobs.ts`, `ARENA_WATCHER` of `arena/run.ts`,
    `BRAIN_JOIN` of `agents/hiveSession.ts`, and the agent's: the model, `BRAIN_CHAT`,
    `BRAIN_MULTIAGENT` and its limits, `MC_VANILLA`, `BRAIN_BUILD`, the build aids,
    `BRAIN_IDLE_SHELTER`), and `src/eval/arena/cli.ts`: `npm run arena -- <level|drill>` runs the eval
    with `f1-arena-<level>`, `f1-drill-<drill>` or `f2-drill-<drill>` and `--agent brain` unless it is
    given `--agent`, and prints each life after the run.
  - The closed sets (`src/supervisor/evalCatalog.ts`), read when the supervisor starts: the scenarios
    of the registry (`SCENARIOS`, an id twice named and its first kept, as `findScenario` takes it), the
    agents (`AGENTS`), the arena's levels and drills (`LEVELS`, `DRILLS`, `WATER_DRILLS`, each with the
    scenario it runs). With each scenario what it says of itself: its family (its id up to the first
    dash), its limits of time, calls and tokens per run, a team's size, whether it is one of
    `scenarios/spawn.ts` (written for sub-agents), a building scenario, whether a death ends it, whether
    it runs to its end, the perception it was written for. Live: 114 scenarios, 6 agents, 16 levels and
    drills.
  - An eval's arguments: `--scenario=<id> --agent=<name> --runs=<n> [--origin=<x,z>] --out=runs[/<label>]
    [--perception=<p>]`, each one word, taken by the eval's own strict parser. An arena's: its level or
    drill first, then `--agent` and the agent's name as two words (the arena looks for the word
    `--agent`; the name is one of the closed set), then the eval's options it passes on. The entry is
    `node --import tsx src/eval/cli.ts` or `.../src/eval/arena/cli.ts`, no npm, no shell.
  - The eval's own checks run on what was made: `loadSpawnSettings`, `vanillaMode`,
    `chatLineSetting(env, "off")`, `joinBesideParent`, `parsePerception` for a perception chosen, the
    arena's `groundOf`, and `loadBrainConfig` with the provider's key as a placeholder for the brain's
    two agents (`brain`, `director`); another agent calls no model of the card, and its variables go to
    the run as they are and decide nothing. A team's scenario needs an agent that runs a team; its bots
    (`EvalBot`, `EvalBot_2` ..., `mateName`) count among the agents at once for the sub-agents' room.
  - What the review says of an eval to the owner's money (`moneyLine`): its model calls are recorded in
    the owner's ledger as an eval's and are not stopped by the budget's limit, and its scenario's limits
    per run and for all its runs ("z1-dragon-from-nothing allows 5 hours and 3,000 model calls per
    run"). The steps before its container (`beforeLines`), and what it is in a line (`whatOf`).
    *Corrected after the review (section 9, point 5): this was said of every agent, the `poc` agent
    too, whose calls are not in the ledger; it is said per agent now.*
- **The CPU gate** (`src/supervisor/cpuGate.ts`): gate.mjs's rule (three checks in a row, 20 s apart,
  each 50 % idle or more over 2 s and 25 million probe steps in 200 ms), with a longest wait (5 to 1,440
  minutes, 240 by default) and the start's cancel, which ends a pause or a sample at once. Its clock,
  pause and sample can be given, so the tests run it on a clock of their own.
- **The difficulty** (`src/supervisor/difficulty.ts`): under the server's lock, taken with
  `tryAcquire` of `src/server/lock.ts` (job `supervisor: difficulty <d> before run <id>`), one command
  `difficulty <d>` from the closed set of four to 127.0.0.1 on the pool's RCON port, the connection
  closed and the lock given back in every case. *Corrected after the review (section 9, point 4): "in
  every case" did not hold: a lock file another program held open at that moment stayed, with this
  process as its holder; and the lock was taken for 127.0.0.1 whatever `MC_HOST` said (point 6).*
  Another job's lock: nothing connected, nothing sent,
  the start fails. The password is `RCON_PASSWORD` of the checkout's `.env`, read at that moment.
- **The runs** (`src/supervisor/runs.ts`): an eval's start goes gate, build, a look at the box, the
  server and its lock, difficulty, a look again, container. A start at the gate holds its server (one
  start per server) but not a place among the two starts at once; past the gate it waits for a place.
  *Corrected after the review (section 9, point 8): a start past the gate without a build was never
  counted, and the wait for a place had no bound.*
  The pending start says what it waits for (`phase`, "waiting for the CPU gate: 2 of 3 checks in a row
  passed (idle 64 %, probe 31.0), 3 of at most 240 minutes"); cancel aborts the wait at once, and the
  supervisor's end cancels every wait. *Corrected after the review (section 9, point 9): it did so only
  after the servers' actions under way, up to 16 minutes, and the presets' starts were not cancelled at
  all.* The list shows an eval as what it is: its kind, its scenario, its
  agent, its runs and their limits (`eval`), how many runs ended, read from its log's `run i/n` lines
  (`progress`, at most every 15 s per running run, kept for good once it ended; only the count is
  kept), and another's eval from its command (`npm run eval -- -s ... -a ... -n ...`, `npm run arena --
  <name>`, or node with the CLI), its scenario and agent only when they are of the closed sets.
- **Presets** (`src/supervisor/presets.ts`): entries of `presets.json` in the supervisor's directory,
  each an id the supervisor made (8 hex digits), a name, the run's checked description, the server's
  settings (stage 3's four) or none, the time and the paired browser. Save from Launch (a name that
  exists asks to be replaced, keeping its id), list (each checked again), rename, delete.
- **A preset's start** (`src/supervisor/presetStart.ts`): its plan (`GET .../plan`) says what each step
  would do now; the start does the steps in order, each through the single action's own method: check
  (the preset read and its run checked again), the server's settings (saved only on a server that is
  not up; a server up with other settings blocks it; a container whose world is another checkout's
  cannot take them), the server (started with Servers' Start and its memory check, waited for until
  healthy, at most 15 minutes; an unhealthy or out-of-memory one stops it), the run (Launch's start).
  The steps show while they run; a cancel takes effect before the next step and while the server is
  waited for. *Corrected after the review (section 9, points 1, 2 and 10): the start was not tied to
  the plan its question was asked on; a run could start on a server running other settings; and a
  cancel during the run's step said "cancelled" while the run started.* Two preset starts at once, one per preset; the last ten ended are kept in memory.
- **The activity** (`src/supervisor/activity.ts`): `activity.jsonl` in the supervisor's directory, one
  line per action, at most 2,000 lines (past 2,200 the newest 2,000 are written again), read from at
  most its last 2 MiB.
- **The HTTP routes** (`src/supervisor/http.ts`, all under the paired key): `GET /presets`, `POST
  /presets {name, run, server?, replace?}`, `GET /presets/<id>/plan`, `POST /presets/<id>/rename
  {name}`, `POST /presets/<id>/delete {}`, `POST /presets/<id>/start {}` (202), `POST
  /presets/starts/<id>/cancel {}`, `GET /activity`. Every write, the stage-3 and stage-4 ones too, goes
  through `audited`: its activity line is written before its answer, "ok" with the answer's status,
  "refused" for a 4xx, "failed" for a 5xx. A pairing, an unpairing and a forgetting from `npm run
  supervisor:pair` are lines too. The supervisor's own output names a preset by its id, never its name.
- **The page** (`pipeline/ui/src/supervisor/`): Launch has the kind on top (Agent or team, Eval, Arena);
  for an eval the Eval card (the scenario with its facts in a line, the agent, the runs, the origin, the
  bot's name, the perception, the Nether start, the ocean stronghold, the arena's ground and watcher),
  the arena's level or drill likewise, the Model card only for the brain's agents, "Before the start"
  (the gate, its longest wait, the difficulty), the Review with "Budget" and "Before it", and "Keep as a
  preset" (a name, the chosen server's settings if wanted). The question before a start
  (`runText.ts` `launchQuestion`) says what it starts, who answers its calls, the budget's line and the
  steps before it. Running shows an eval's scenario, agent, "run 2 of 3", its limits and what a start
  waits for. Presets (`PresetsPanel.svelte`): the presets as cards ("passes", "does not pass" with why,
  "broken"), Start… opens the plan and the run's review, Start asks Launch's question with the preset's
  steps, the starts under way with their steps and Cancel; rename and delete, asked first. Activity
  (`ActivityList.svelte`): the lines, newest first, read again every 5 s. The address keeps the open
  preset (`#/control/presets?preset=0a1b2c3d`).
- **The Overview** (`OverviewControl.svelte`, at the marked place of `OverviewPage.svelte`): on the
  supervisor's page with a paired browser, the nine servers in a row (state and who holds each, a link to
  the server's log) and the presets as quick starts, each a link to its review on Presets. On another
  page, and unpaired, nothing of it is shown.

## 2. Decisions

| Question | Decided | Why |
| --- | --- | --- |
| `--parallel`? | Left out | It spreads one eval over several servers by itself: one run of the box with several locks, which the Running list's one server, one run per server and the difficulty set under one lock do not describe. Several evals side by side are several starts, one per server |
| How is the arena run? | Its own CLI, the agent as two words `--agent <name>` | `npm run arena` prints each life after the run, which the log then has; it adds `--agent brain` unless it finds the word `--agent`, so `--agent=<name>` would be given twice. The name is of the closed set |
| How is a perception "the scenario's own" sent? | `MC_PERCEPTION=` (empty) and no flag | The eval's order is flag, `MC_PERCEPTION`, scenario, default; an empty variable is unset to `resolvePerception` and keeps `.env`'s out (dotenv never replaces a variable that is there) |
| The gate's code | Its rule written again in `cpuGate.ts`, its numbers held the same as `gate.mjs`'s source by a test | `gate.mjs` runs its work at the top level of a plain `.mjs` and cannot be imported without changing what it does |
| The gate's defaults | On for an eval and an arena run, 240 minutes at most | As the owner's script waits before a counted run; his script waits without a limit, the page needs one |
| The difficulty's default | `.env`'s `MC_DIFFICULTY`, else easy; "as it is" sends nothing | As `lockrun.ts`'s `poolDifficulty` |
| The difficulty's place | After the build, before the last look | Its lock is held for a moment only; the last look then sees the lock free again and anything that took the server meanwhile |
| Does the difficulty ask the server first? | No: `difficulty <d>` alone | One fixed command; setting it to what it is answers "did not change" |
| A start at the gate and the two starts at once | It holds its server, not a place; past the gate it waits for one | The bound is for the builds' CPU; a start waiting hours at the gate must not block Launch |
| Where a preset's steps run | In the supervisor, through the single actions' own methods | A closed page does not break a start; each step's checks are the action's; the steps are activity lines |
| Preset names in routes | Never: an id the supervisor made | A name may hold spaces; it is no path or file name in any case |
| A broken preset entry | Named, left out, kept as it was, deletable by its id | "Nothing is overwritten because a read failed" |
| What an activity line holds | Fields of closed sets or strict patterns, no message | A refusal's text can hold a lock's job, which a container can write |
| A pairing code's failed tries | No line (logged once per code, as before) | Any container can reach the pairing route and would push the page's actions out |

## 3. Security, rule by rule

| Rule | Code | Test |
| --- | --- | --- |
| Every new route needs a paired browser's key, reads too; the admin token is no key; without it nothing is read, done or recorded | `http.ts` `own` (the key before `presetRoute` and `/activity`) | `activityHttp.test.ts` "pairing is a line; the new routes need the key ..." |
| The Host first, an Origin other than the supervisor's own refused | `http.ts` (ctl1c, unchanged) | `activityHttp.test.ts` "a write is JSON ..." (the Origin); stage 4's suites |
| A write is JSON (415) of at most 16 KiB (413) with no query; a body with only its own keys; a key the description does not know refused and not repeated | `http.ts` `writeBody`; `presets.ts` `saveBody`, `rename`; `runDescription.ts` `checkRun` | `activityHttp.test.ts` "a write is JSON ..."; `presets.test.ts` "a name is no file name ..."; `runDescriptionEval.test.ts` "refused: a kind, a scenario ..." |
| A scenario, an agent, a level or drill only from the closed sets read from the code; the kind of its set | `evalCatalog.ts`; `runDescription.ts` `choicesOf`, `checkRun` | `runDescriptionEval.test.ts` "the closed sets are the eval's own ...", "refused: a kind, a scenario ..." |
| A position is whole numbers in a strict pattern within the world's border (and a height a world has) | `runDescription.ts` `XZ_PATTERN`, `XYZ_PATTERN`, `positionProblem` | `runDescriptionEval.test.ts` "refused: a position ..." |
| Every other value from its closed set, bounds or pattern (the bot's and the watcher's names as a bot's, no device name; runs 1 to 20; the gate's wait 5 to 1,440; the difficulty of four; the ground of two) | `runDescription.ts` `RUN_OPTIONS`, `checkValue` | `runDescriptionEval.test.ts` "refused: a name, a number, a closed set ..." |
| Nothing becomes a flag, a second argument, a variable's name, a path, an image or a label's key: each argument one word `--flag=value` (the arena's agent two words of the closed set), the variables only the description's of the run's kind | `runDescription.ts` `runArguments`, `runVariables`; `runs.ts` `start` | `runDescriptionEval.test.ts` "an eval: exactly the eval's arguments ...", "an eval's every option set once ...", "an arena run ..." (by the eval's own parser and the arena's own line); `runsEval.test.ts` "an eval's start ..." (Docker's whole command) |
| No shell on the way: the eval's or the arena's CLI started directly, not through npm | `runDescription.ts` `ENTRIES`; `runs.ts` `start` | `runsEval.test.ts` "an eval's start ...", "an arena run ..." |
| The eval's own checks are used, not copied | `runDescription.ts` `agentChecks` | `runDescriptionEval.test.ts` "the eval's own checks run on what was made ..." |
| The review and the question say what an eval is to the owner's money | `runDescription.ts` `moneyLine`; `runText.ts` `launchQuestion` | `runDescriptionEval.test.ts` "what an eval is to the owner's money ..."; live (section 4) |
| A preset's name is a strict pattern that is no file name and no path; presets are entries of one file | `presets.ts` `PRESET_NAME`, `presetName` | `presets.test.ts` "a name is no file name and no path ..." |
| Presets bounded in number (50) and size (256 KiB); the file read whole from one handle only when it is a file of that size; written whole (temporary file, rename) | `presets.ts` `readPresetsFile`, `writePresetsFile` | `presets.test.ts` "names are unique ...", "the file: read only as a file of bounded size ..." |
| A broken file or entry is named and left out; nothing is written while the file cannot be read; a broken entry is kept by every write | `presets.ts` `entryOf`, `entriesForWrite` | `presets.test.ts` "the file: ..." |
| A stored preset is checked again when it is read and when it is started; one that no longer passes is shown as such and starts nothing | `presets.ts` `viewOf`, `get`; `presetStart.ts` `plan`, `steps` | `presets.test.ts` "a preset that no longer passes ..."; `presetStart.test.ts` "a preset that no longer passes starts nothing ..." |
| A preset's start can do nothing the single actions refuse: no force (the supervisor's methods it may call are `state`, `saveSettings` and `start`), no restart of a running server, no second run on a server (the run's start is Launch's), the same question | `presetStart.ts` `PresetStartOptions`, `settingsPlan`, `steps`; `PresetsPanel.svelte` (`launchQuestion`) | `presetStart.test.ts` "a server that is up with other settings is never restarted ...", "a server whose lock another job holds ...", "each step's refusal stops the rest ..." |
| A preset's start step by step, each step's refusal, its cancel | `presetStart.ts` | `presetStart.test.ts` "a stopped server: ...", "each step's refusal ...", "a cancel between steps ..." |
| The presets' and the activity's files hold no secret and nothing a request sent unchecked | `presets.ts` (the checked description); `activity.ts` `checkLine` | `presets.test.ts` "saved, read back ..." (no key, only its six fields); `activityHttp.test.ts` "every action is a line ..." (a goal with a key and quotes, a bad name, an unknown scenario: none of it in the file or the answer), "the activity is bounded ..." (a line that does not check is never written) |
| The activity cannot grow without bound or hide an action: bounded at 2,000 lines; an action's line is written before its answer, a refused or failed one too. *Corrected after the review (section 9, point 3): 600 refused requests pushed every real line out of what was shown, a crash's fragment swallowed the next line, and nothing after a 202 was a line* | `activity.ts` `record`, `trim`; `http.ts` `audited` | `activityHttp.test.ts` "every action is a line by the time its answer arrives ...", "the activity is bounded ..." |
| The gate: a longest wait, a cancel that ends it at once, nothing built or made when it does not open | `cpuGate.ts` `waitForGate`; `runs.ts` `start`, `cancel`, `close` | `cpuGate.test.ts` (a clock of its own); `runsEval.test.ts` "a start at the gate ...", "the gate's longest wait ...", "... the supervisor's end cancels a wait at the gate" |
| The difficulty only while the supervisor holds the server's lock itself, taken with the lock's own code and given back before the run; one fixed command from the closed set; another job's lock: nothing sent; the password in nothing that comes back | `difficulty.ts`; `runs.ts` `setDifficulty` | `difficulty.test.ts` (the real lock code in a directory of its own, a recorded RCON that looks at the lock at each send); `runsEval.test.ts` "an eval's start ..." (its place after the build), "a difficulty refused ..." |
| What held for stages 3 and 4 holds as it was | `src/supervisor/*` | the suites of `src/supervisor/`, passing; two tests of `runDescription.test.ts` now take the agent kind's options (the eval's are new) |

## 4. Checked

- `npx tsc -p tsconfig.json --noEmit`: clean. `npm test`: see section 8 for the last run. New:
  `runDescriptionEval.test.ts` 11, `cpuGate.test.ts` 5, `difficulty.test.ts` 5, `runsEval.test.ts` 7,
  `presets.test.ts` 5, `presetStart.test.ts` 7, `activityHttp.test.ts` 4. `npm run check` in
  `pipeline/ui`: 0 errors, 0 warnings; `npm run build`: built. `pipeline/tests/test_planner_ui.py`: 28
  passed.
- `cpuGate.test.ts` reads the CPU once for real (one check of the system's sample, about 2.2 s), so the
  gate's reading of the CPU ran on this PC; no wait of a start went through it.
- **The page, live**, on a supervisor of my own (port 8781, its directory temporary, the box's dashboard
  at 8770 behind it, read only), paired with a code of `npm run supervisor:pair`, with a `.env` of
  placeholders in the worktree (`OPENAI_API_KEY=placeholder-not-a-key`, `MC_USERNAME`,
  `EVAL_BOT_USERNAME`, `MC_DIFFICULTY`; ignored by git, removed afterwards):
  - the supervisor read 114 scenarios, 6 agents and 16 levels and drills from the checkout;
  - Launch, Eval: the scenarios of the registry in the list with their titles; z1 chosen showed "family
    z1 · 5 hours, 3,000 calls per run · a death ends it · written for vanilla perception"; chat lines
    set on; the Review: "Budget: Its model calls are recorded in the owner's ledger as an eval's and are
    not stopped by the budget's limit. z1-dragon-from-nothing allows 5 hours and 3,000 model calls per
    run."; "Before it" with the gate, the build, the difficulty and the last look; 26 variables
    (`BRAIN_CHAT=on`, `EVAL_BOT_USERNAME=EvalBot`, `MC_PERCEPTION=` and the rest), the four arguments
    after `node --import tsx src/eval/cli.ts`, both PowerShell lines. Launch stayed disabled: every
    server up was held by the coordinator's jobs, server 9 stopped;
  - an arena run's preview through the page's own call (starts nothing): `withers-open --agent brain
    --runs=1 --out=runs` after the arena's CLI, "f1-drill-withers-open allows 90 seconds and 40 model
    calls per run"; an origin `1,2;id` refused (422, on its field);
  - a preset "z1 long run" saved from the form, its review opened (Start… reads the plan; Start was not
    clicked), renamed to "z1 nightly", deleted after its question, all in the temporary directory;
  - Activity: the four lines (paired, saved, renamed, deleted), newest first;
  - the Overview: the nine servers in a row with their holders (the coordinator's jobs, server 9
    stopped and free) and the preset as a quick start linking to `#/control/presets?preset=<id>`; with
    the key taken out of the browser, nothing of it; the box's own page at 8770 (its own build) as it
    was;
  - Running: the coordinator's run as "Another's run", "eval", "Scenario z1-dragon-from-nothing, agent
    brain", "Runs: run 1 of 1", "Limits: 5 hours, 3,000 calls per run; not stopped by the budget's
    limit";
  - the console: the 401s before pairing and the 422s of previews; no content-policy violation. My
    supervisor's output named the pairing and the preset's id for each action, nothing else.
  - Found on the way and fixed: the preset's plan said "will" for the run while the server's lock was
    held by the coordinator (the start would have been refused at the run's step); it says "blocked"
    now, with the lock's holder (`presetStart.test.ts` "a server whose lock another job holds ...").
- Afterwards: my supervisor ended, its directory and the placeholder `.env` removed, no `voxelborne-run-*`
  container on the PC, the pool, the box and the coordinator's runs as they were. *Corrected after the
  review: my supervisor had not ended. Stopping its background task ended the shell, not its node
  process, and the look at the port did not match how netstat writes it. It went on listening on 8781,
  with its directory removed under it, until the review's round found the port taken; it was then
  ended by its process (it had served this browser alone and acted on nothing).*

## 5. Not checked

- **No eval, arena run, agent or preset was started live**, so the gate waited for no start, the
  difficulty was never set, and the eval's and the arena's CLI never ran in a container started by the
  supervisor. Their order, their refusals and Docker's command are held by the recorded Docker; the
  lock and RCON by the real lock code and a recorded RCON.
- **No RCON was sent**: the difficulty's step is tested against a recorded client only.
- **No throwaway container** was made this round: the container's mechanics are stage 4's
  (`detachedRunArgs`, unchanged); only the command's words differ, and those are held by the tests.
- **A preset's start** was not clicked (the question, the steps on the page, the cancel button live);
  the steps are held by `presetStart.test.ts`.
- The Launch question for an eval was not opened live (Launch was disabled); its words are in
  `runText.ts`.
- PowerShell 7 (not installed here); the eval's PowerShell line is made by stage 4's `commandLines`.

## 6. Outside this round's files

- `src/eval/` and `tools/coordinator/`: nothing changed; the supervisor imports the registry, the agents,
  the arena's tables and three checks, and the tests read `src/eval/cli.ts`'s, `src/eval/arena/cli.ts`'s
  and `tools/coordinator/gate.mjs`'s sources.
- The shell, `app.css`, the kit and `src/control/`: no change. `.env.example`: no new setting.
- `pipeline/ui/src/pages/OverviewPage.svelte`: the marked place holds `<OverviewControl />`.
- `README.md` and the plan's table: stage 5 built, to be brought up to date at the merge.

## 7. Holes

- **The lock's windows.** Between the difficulty's lock and the eval's own a job can take the server:
  the difficulty was then set, and the eval ends at once with the lock's refusal. The window of stage 4
  between the last look and the agent's lock is there as before.
- **The difficulty holds for the server**, not the run: a later run on it keeps it, as with `lockrun.ts`.
- **The gate's probe holds the supervisor's thread for 200 ms** at each check of each start at the gate
  (gate.mjs's loop); its answers wait that long.
- **The gate measures the PC's CPU** as gate.mjs does; under Docker Desktop the servers' load is in the
  WSL VM's share of it.
- **An own eval whose scenario left the code** reads back as another's (its label no longer checks), so
  stopping it needs force.
- **A preset's steps live in memory**: a supervisor's end forgets a start under way (a run's start
  already taken is the runs', and is cancelled at that end as every start is).
- **A preset's plan reads the lock from the pool's view**; a run of the box on the server without a lock
  yet is refused only at the run's step (Launch's form sees it from the runs' list).
- **The activity**: a paired browser can push old lines out with 2,000 actions; a code's failed pairing
  tries are not lines; `npm run supervisor:pair --forget` while the supervisor is down writes the file
  itself and is no line; a line that cannot be written is said in the supervisor's output and on the
  page and never stops an action.
- **Saving a preset's settings uses stage 3's `writeServerSettings`**, which writes `servers.json` anew
  from what it could read (a file it cannot read is replaced): as before this round, not changed here.
- **The poc agent's model** is its own (OpenAI, `.env`'s key and `LLM_ENABLED`); the page says so and
  does not check it.
- **An eval's progress** reads the last 400 lines of a running eval's log every 15 s at most, the
  coordinator's too (read only; only the count is kept).

## 8. The last run of the checks

After the preset's plan was corrected (section 4): `npx tsc -p tsconfig.json --noEmit` clean; `npm test`
2,086 tests, 2,083 passed, 2 skipped, 1 failed: the timing test of `src/body/cosmetics.test.ts` ("lookAt
resolves on the same tick ...", the same as in ctl2's record), with the coordinator's runs busy on the
PC; `src/body/` is unchanged since `cced8ed`, and the file alone passed twice afterwards (20 of 20).
`npm run check` in `pipeline/ui` 0 errors, 0 warnings; `npm run build` built; `test_planner_ui.py` 28
passed (the page is unchanged since those two ran).

## 9. After the review

Two reviews read 00e28a0 (the starting session's and an independent one). They found no privilege or
injection hole: the eval's description, the RCON command and its password, the new routes, the presets'
file and names, the gate and the page held. They found the points below; each is fixed with a test that
fails on 00e28a0 (section 10 says how that was run). The review's own probes (its `http.test.ts`,
`presetRace.test.ts`, `probes.test.ts`, `release.test.ts`, `mask.test.ts`) were read, and their cases
written again beside the code.

| # | Found | Fixed | Test |
| --- | --- | --- | --- |
| 1 | A preset's question and what the supervisor started were not tied: the page asked on the plan it read when the review opened, `POST /presets/<id>/start {}` planned afresh and started whatever the preset was then (a small eval reviewed, the preset replaced under the same id, z1 with 20 runs started); a server that went down while the review was open got its settings saved and was started though the question named no server step | The plan has a `digest`: a hash of the preset's revision (`revisionOf`, a hash of its entry as kept) and of every step as shown (`planDigest`). The start's body is `{plan: <digest>}` and nothing else (`startBody`); the supervisor plans again and answers 409, starting nothing, when its digest differs; the check step also holds the revision. The page reads the plan again right before it asks, and shows a changed plan instead of asking | `presetStart.test.ts` "review 1: ..." (the replace, the server gone down, the body); `activityHttp.test.ts` (an empty body 422, a plan's digest on a blocked plan 409) |
| 2 | A preset's run could start on a server that ran other settings: two presets with different settings for one stopped server, started together, were both taken; a `PUT` of the settings in that window, a server that came up meanwhile, the 1.5 s state cache, a plan's "skip" were never looked at again | Before the run's step the state is read fresh (`state({fresh: true})`, no cache) and, when the preset names settings, the server's running settings must be the preset's, else the step fails and no run starts. A preset's start is refused while another preset's start or a run's start under way (`Runs.startingOn`) names the same server (checked and taken in one synchronous stretch, so two at once cannot both pass). The settings' step and the plan refuse a server with an action under way | `presetStart.test.ts` "review 2: two presets on one server ...", "review 2: the settings' step ... action under way" |
| 3 | The activity could lose or hide actions: 600 refused requests pushed every real line out of what `GET /activity` showed; a crash in the middle of a line glued the next line to it (dropped on read, `record()` said written); nothing after a 202 was recorded; a preset's lines carried only its name | A refused or failed line the same as the newest is that line with its `count` raised; past `RATE` (20) refused lines of one browser in a minute the rest are one `refused-requests` line; a done action is always its own line. A newline is written first when the file does not end in one; a broken line is read as broken, and a line glued to a fragment is read from its start. `GET /activity?skip=k` reads back a page (500) at a time; the view says how many there are. `Runs` records `run-gate`, `run-build`, `run-difficulty`, `run-container` (ok, refused, failed or cancelled) and `run-ended` (with the exit code, once, for an own run that ended while this supervisor ran); a preset's start records `preset-ended`. A preset's lines carry its id (`presetId`), a rename the name before (`previous`), a save whether it replaced (`replaced`), and a refused preset action the id it was asked for. What is kept and shown: section 1 and docs/docker.md | `activityReview5.test.ts` (all five); `runsReview5.test.ts` "review 3: ..."; `presetStart.test.ts` (the lines with `presetId` and `preset-ended`) |
| 4 | The supervisor's lock could stay behind: the lock's `release()` marks itself released before it removes the file, so a file another program held open at that moment (Windows) stayed, held by "supervisor: difficulty ... (this process)", and every start there was refused | `releaseFully` (difficulty.ts): after the lock's own release, the file is removed if it still holds this lock's token, tried for 3 s, then every 2 s in the background for 10 minutes; until it is gone the step fails and says so. `lock.ts` is unchanged (the pool's other jobs keep its behaviour). Running lists such a lock (its job the step's, its process this one) beside the box's left-behind locks, and clearing takes it, re-checked at that moment, only that file | `difficultyReview.test.ts` "review 4: ..." (a release that throws) and "review 4, on Windows: ..." (a real file held open without sharing by a second process for 1.5 s and for 5 s); `runsReview5.test.ts` "review 4: ..." |
| 5 | The review said of the `poc` agent that its calls are recorded in the owner's ledger (`pocAgent.ts` never uses it); the scenario's limits came from a catalogue read once at the start, while the image is built from the checkout as it is when the run starts, hours later perhaps | `moneyLine` per agent: the brain's two in the ledger and not stopped by the budget's limit, `poc` outside the ledger with its own client and no budget, the others no model; the eval ends any run at the scenario's limits (the harness reads `session.usage()`). The catalogue keeps the eval's code's version (`evalCodeVersion`: a hash of every file's path, size and time under `src/eval/`, tests left out); a start is refused, with the line to restart the supervisor, when the checkout's differs: at its acceptance, after the gate and before the container | `runDescriptionEval.test.ts` "review 5: ..." (the line per agent, and which agents' sources use the ledger); `runsReview5.test.ts` "review 5: ..." |
| 6 | The difficulty's lock was taken for 127.0.0.1 whatever `MC_HOST` said, while the supervisor's look and the eval's own lock use `MC_HOST`: with `MC_HOST=localhost` the command went out while the eval held its lock | One expression, `lockTargetOf(n, env)` (`MC_HOST` else 127.0.0.1, the game's port), for the difficulty's lock and the clearing of a left lock; `serverLock` (dockerPool.ts) is the same expression, and the test holds the files the same | `difficultyReview.test.ts` "review 6: ..." |
| 7 | `mayBeOn` asked only the first running container: another's run of no known server listed first hid a run on the server asked about; a second start was taken and the difficulty step ran for a server with a run | `refuseServer` asks every running container whether it is on the server (its label's server, or `MC_SERVER` of another's) | `runsReview5.test.ts` "review 7: ..." |
| 8 | Starts past the gate without a build were not counted among the two at once (four `compose run` at once); the wait for a place had no bound; the gate's answer was not looked at again after a long wait | Every start holds a place from its acceptance, a gated one from the moment it is past the gate (`counted`, taken in the same tick as the count is read). Past the gate a start waits up to two minutes for a place, then looks at the gate again, all within the gate's longest wait; past that the start fails and nothing is made | `runsReview5.test.ts` "review 8: past the gate ...", "review 8: a place not found ..." |
| 9 | The supervisor's end: `runs.close()` came after `supervisor.idle()` (up to 16 minutes), during which gates opened and a waiting preset could start a run; `PresetStarts` had no close; a start was still taken after `close()` | `cli.ts`: the server stops taking requests, `starts.close()` (no new start, every start under way cancelled, then waited for), `runs.close()` (likewise, 503 from then on), then `supervisor.idle()` | `presetStart.test.ts` "review 9: ..."; `runsReview5.test.ts` "review 9: ..." |
| 10 | A preset's cancel during the run's step said "cancelled: no further step is taken" while the run started | Once the run's step begins the start is no longer cancellable; the cancel is refused there ("cancel or stop it as a run on Running") | `presetStart.test.ts` "review 10: ..." |
| 11 | Smaller points | The RCON answer is checked: it must say the difficulty is d ("has been set to", "already set to"), else the step fails (an "Unknown command" counted as set). A preset start's step text is shown with the secrets hidden (`clean`). `writePresetsFile` removes its temporary file when the rename fails. `BRAIN_OWNERS` and `BRAIN_TEAM` go to an eval empty (`sentEmptyFor`): its `loadBrainConfig` reads them. An origin is checked for the last run too (each later run 512 blocks east). The Overview reads every 30 s when nothing is under way, not every 5 s (a look asks Docker and checks every preset again) | `difficultyReview.test.ts` "review 11: ..."; `presetStart.test.ts` "each step's refusal ..." (the hidden key); `presets.test.ts` "review 11: ..."; `runDescriptionEval.test.ts` "an eval: exactly ..." (the two empty variables), "review 11: an origin ..." |
| 12 | The record said more than the code | Corrected in place, in italics (section 1: the lock "in every case", the place past the gate, the end, the budget's line, the cancel; section 3: the activity's row); docs/docker.md likewise | — |

Holes that remain, added to section 7's:

- **Two supervisors on one directory** lose each other's presets and activity lines (each writes its
  file whole, or keeps the newest line's place in memory). The supervisor's port keeps a second one off
  only when both use the same port.
- **The lock's takeover is synchronous**: a forged entry in the lock directory (writable from the box's
  containers) can hold the supervisor's answers for the seconds its takeover takes.
- **Launch's start does not wait for a preset's start** that is in its settings' or server's step on the
  same server: the preset's run step is then refused (one run per server), after the settings were
  saved and the server started.
- **A refused request collapsed into the newest line** costs a cut and a write of the file; on this PC
  about 10 ms each, so a browser sending refusals as fast as it can is slowed by its own lines.
- **The eval's code's version** reads `src/eval/` only: a change elsewhere that a scenario's limits
  depend on is not noticed.

## 10. Checked after the fixes

- **The new tests fail on 00e28a0**: run in a worktree of 00e28a0 of their own (its `node_modules` a
  link to this one's), with this round's test files copied in: `difficultyReview.test.ts` 4 of 4,
  `runsReview5.test.ts` 7 of 7 and `activityReview5.test.ts` 5 of 5 failed (they import what 00e28a0
  does not have); `presetStart.test.ts` 8 of 12 (every "review n" and the tests of the start's new
  body), `runDescriptionEval.test.ts` 5 of 13 (the variables, the budget's line per agent, the last
  run's origin), `presets.test.ts` 2 of 6 (the temporary file, the `replaced` field),
  `activityHttp.test.ts` 1 of 4 (the start's body and the preset's id in its line).
- `npx tsc -p tsconfig.json --noEmit`: clean. `npm test`: 2,110 tests, 2,107 passed, 2 skipped, 1
  failed: the timing test of `src/body/cosmetics.test.ts` again, with the coordinator's runs on the PC;
  `src/body/` is unchanged since `cced8ed`; alone it failed once of five and passed four times. The
  supervisor's suites alone: 180 of 180. `npm run check` in `pipeline/ui`: 0 errors, 0 warnings; `npm
  run build`: built. `test_planner_ui.py`: 28 passed.
- On Windows, the real case of point 4: a second process (PowerShell) held the lock file open without
  sharing for 1.5 s and for 5 s while the step gave the lock back (`difficultyReview.test.ts`).
- **Live**, on a supervisor of my own again (8781, its directory temporary, a `.env` of placeholders in
  the worktree, removed afterwards; the box's dashboard behind it read only), paired with a code of `npm
  run supervisor:pair`:
  - a preset "z1 nightly" saved for server 9 (stopped, free), its review opened: check "will", settings
    "not needed", server "will: start server 9 ... and wait until it is healthy", run "will";
  - Start: the plan was read again (a `GET .../plan`), then the question named the server's start, the
    budget's line ("... recorded in the owner's ledger as an eval's and are not stopped by the budget's
    limit; the eval ends the run at the scenario's limits ...") and the five steps before the run. It
    was answered with Cancel; no `POST .../start` was sent;
  - the preset replaced behind the open review (1 run, where the review showed 20): Start read the plan
    again, showed the new one and said "What the start would do changed since it was shown: look at it
    again before starting", and asked nothing;
  - three refused deletes of a preset that does not exist: Activity shows one line, "deleted a preset ×
    3 ... preset id 0000ffff ... refused 404", beside the saves ("replaced", the preset's id) and the
    pairing; no start line, as nothing was started;
  - found on the way: the browser pane had kept the first round's script, since moving between addresses
    that differ only after `#` does not load the page again; the first questions of this look came from
    that old script. The page was loaded again and the look done on this round's build (the script's
    name checked against the build's `index.html`). The old script's start sends `{}`, which this
    supervisor refuses (422), so nothing could have started from it.
- Afterwards: my supervisor ended by its process, and the port looked at again (nothing listens on 8781);
  its directory, the placeholder `.env` and the worktree of 00e28a0 removed; no `voxelborne-run-*`
  container on the PC; the pool, the box and the coordinator's runs as they were.

Not checked after the review: a preset's start, a run's start, the gate's wait for a start, the
difficulty over RCON and a run's end, live (held by the recorded tests); the supervisor's end with a
start under way, live.
