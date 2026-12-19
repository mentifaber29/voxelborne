# Round eyes1: every agent that builds reads its own ground

On `main`, after `594cb16b` (hole2). The owner's questions of 2026-12-15 after ctl6: whether building
works only for the first agent; and of letting every agent read the ground of its own settlement,
"would there be any downside to it? or is that, as things stand, basically even just a gap in my
architecture? if so, then rebuild it that way".

## 1. The case

Read from the code after ctl6, nothing run:

- The planner has one world API at one address (`PIPELINE_PLANNER_WORLD_API_URL`,
  `service/config.py`). Every settlement that is no town's district was read through it: the first
  survey of `POST /settlements`, each draft's look at its plot, a resurvey.
- An agent with `AGENT_WORLD_API_PORT` served that address from its own bot, from its first
  `plan_settlement` on (w5b). One port has one listener: the first agent that builds.
- What followed for a second agent of the same planner (two launches of the Control page since ctl6,
  an agent beside, two root bots of one process):
  - in the same world its settlement's ground was read from the first agent's bot: what that bot has
    loaded (10 chunks round it), and unknown columns beyond;
  - on another server it was read from the wrong world;
  - when the first agent had ended nothing answered, and every settlement's plots waited;
  - an agent that was given the port too ended its `plan_settlement` with the listen error (ctl6 gave
    a second run an empty variable for that reason);
  - a task that asked for its packages first went on with any unfinished settlement of the planner
    (`heldPlan(null)`, w11), another world's too, and `work_packages` listed every settlement's
    packages, whose boxes are numbers that fit any world.
- A town's districts had none of this since ct1 and ct2: the planner leaves its question under the
  district's channel and the site manager's process fetches and answers it
  (`service/world_relay.py`, `src/build/worldEyes.ts`).

## 2. A gap, and what the other way costs

A gap. The fixed port is w5b's, from when one agent had one planner. ct1 turned the direction round
for districts and wrote the rule down ("nothing between managers may need a file both can read or a
port an agent opens", `pipeline/AGENTS.md`); the settlements that are no district were left on the
old way. No decision of the owner's and no rule of the project needs the port.

What the other way costs, weighed before the change:

- An answer is two requests of the agent (a fetch that waits, a post) instead of one call of the
  planner, and each agent that asked for a settlement holds one long poll open at the planner.
- The reader is the process of the agent that asked, or of one that goes on with the settlement.
  While none of them is in the game the settlement's drafts wait and the dashboard's resurvey is
  refused in words. Before, both went to whoever held the port, which was right only by chance.
- A settlement of before the round has no channel and stays on the one world API.
- The planner's request and its settlement's JSON each have one more field. Both directions stay
  compatible: a planner of before ignores the field and reads through the port, an agent of before
  names none and is read through the port.

Against that: every agent reads its own ground wherever it stands, on any server; no way into an
agent is needed for it (the box's published port, a second machine); and a settlement and a district
are read by one mechanism.

## 3. The change

Planner (`pipeline/`):

- `CreateSettlement.world_channel` (optional; letters, digits and `_.:@-`, 160 at most). With one,
  and `source="world"`, `create_settlement` surveys through `relayed_world(relay, channel)` in a
  thread (the agent's answer comes in through the same loop) and stores it as
  `Settlement.world_channel`, which the orchestrator and `resurvey` already route by (ct1, ct34). No
  fallback to the one world API when nobody fetches the question: 502 with whose bots read it, and
  nothing left behind.
- `_settlement_json` and `SettlementOut` say `worldChannel`.
- `world_relay.py`: `AGENT_CHANNEL = "agent:"` and `readers_of(channel)`, so that a refusal names
  "the bots of the agent that asked for this settlement" for such a channel and a district's words
  stay as they were. `resurvey` refuses in a settlement's words when nobody listens.
- `ui/openapi.json` and `ui/src/lib/api-schema.d.ts` written again by the two commands.

Agent (`src/build`):

- `worldEyes.ts`: `agentChannel(agent, world)` gives `agent:<name>@<world>` and `agent:<name>`
  while the world is not known; `worldOfChannel` reads the world back. The world was the login's
  hashed seed at first and is the memory's name for the world since eyes1b (section 6).
- `packageTools.ts`:
  - `plan_settlement` starts this agent's eyes on its own channel before it asks for the settlement
    and names the channel in the request. The readers are its own bot and the bots of its process
    that lend theirs (`lentEyes`: its sub-agents), as a site manager's are. One loop a channel, until
    the tools close or the bot leaves the game (a sub-agent that was closed answers nothing with
    ground it no longer sees).
  - `heldPlan` leaves alone a settlement whose channel names another world, and returns the channel
    of the one it finds; `adopt` then answers under that channel, whoever asked for the settlement
    first (the same agent started again, or another agent of its world while the first is gone).
  - `work_packages`, the count of open packages and the guard of built boxes leave out the packages
    of another world's settlements (`ofThisWorld`, `otherWorlds`: the planner's settlements read at
    most every 15 s, and only when a package is of a plan that no agent of the process holds).
  - `openWorldApi`: a port that cannot be had (`EADDRINUSE`, `EADDRNOTAVAIL`, `EACCES`) is written to
    the trace (`world_api_not_served`) and no longer ends the tool; with the eyes off it does, as
    before.
  - Options `eyes` (false: as before the round), `readers`, `world`: a test's knobs, no setting.
    `plannerTaskTools` passes its `readers` on.
- No model-facing text changed: no tool's description, no answer of a tool.

Start paths (`src/supervisor`, `src/up.ts`):

- `Programs.buildServicesProblem` no longer refuses a launch because a card's planner has no
  observer: the launch's agent is read through its own bots, whatever the planner's one world API is.
- The planner card's text and the step's line of a second run say what the one port is for now.
- Nothing else: `npm run up`, the box and a launch still give the agent `AGENT_WORLD_API_PORT`, and
  ctl6 still gives a second run none. The port serves what has no channel: a settlement made on the
  planner's own page, one of before the round.

## 4. Tests and what they showed

- `pipeline/tests/test_planner_settlement_eyes.py` (6, new), the service's real routes with an
  agent's side played by the test: a settlement that names a channel is surveyed by the question
  under it (`GET /world/terrain`, the area's numbers) and keeps the channel, the one world API not
  asked; one with no channel is read through the one world API as before; a channel nobody reads
  fails with 502, whose bots read it, and no settlement left; only `source="world"` keeps a channel
  and a name outside the pattern is refused (422); a resurvey goes through the same channel and says
  so when its agent is gone; a district's words are as before.
- `src/build/settlementEyes1.test.ts` (11, new), the package tools against a planner double with the
  relay's behaviour (a long poll that waits, an answer by post): the channel's name; the survey
  answered from the agent's own reader with no port; two agents of one planner, 3,000 blocks and a
  world apart, each read at their own height (64 and 90); ground no bot has loaded surveyed as
  unknown, not read from another agent; another world's settlement not gone on with, one of this
  world gone on with under its own channel; a settlement with no channel as ever; the eyes off; a
  port another agent holds; a reader that fails; another world's packages not listed; a bot that
  leaves takes its eyes with it.
- `src/build/packageTools.test.ts`: two tests told the eyes' fetch and the channel in the request
  (22 of 22). `src/build/townTools.test.ts` unchanged. The three files together: 53 of 53.
- `src/supervisor/programs.test.ts`: the refusal of a card's planner with no observer turned round;
  with `runsBuildServicesCtl6.test.ts` and `runDescription.test.ts` 51 tests, 49 pass, 1 skipped, 1
  fails: "taskkill by its full path", red on this Mac before the round (ctl6's record).
- `npm run typecheck`: clean. `src/core/guide.test.ts`: 7 of 7. `svelte-check` in `pipeline/ui` (the
  generated types changed): 758 files, 0 errors, 0 warnings.
- All of `pipeline/tests`: 907 tests, 906 pass, 1 fails:
  `test_planner_roads.py::test_a_portal_three_above_the_old_survey_descends_in_legal_steps`, which
  fails the same way on the files of `594cb16b` (run from a copy made by `git archive`). Not looked
  into. `test_the_committed_schema_matches_the_service` passes.
- `npm test` (run beside the Python tests, before the last two small changes of the package tools,
  whose three test files ran again after them): 6005 tests, 5995 pass, 4 skipped, 6 fail. Three are
  the ones red on this Mac before the round (`boxControl.test.ts` "the state: up, partly, down",
  `programs.test.ts` "taskkill by its full path", `supervisor.test.ts` "stop and remake are
  refused"), one is `offLoop28c4.test.ts` (red at `27ea7cbc` too), and two are timing tests that
  pass alone (`offLoop28c3.test.ts`, `lavaHandover10z.test.ts`: 9 of 9 together).

## 5. Open

- **One trial in a game** (section 6): planned, surveyed and looked at, not built; the real
  drafter, a sub-agent's lent eyes, a launch from the Control page and `npm run up` itself were not
  in it.
- A settlement's reader is one process (the asker's, or one that went on with it). Bots of a team's
  worker process lend no eyes, as for a district.
- Two processes that answer under one channel each get some of the questions; one far from the site
  answers "not loaded" and the planner asks again.
- Two worlds made from one seed were one world to the channel; since eyes1b (section 6) the
  memory's name tells them apart. Two memories can still give two such worlds one name (another
  machine's agent, a memory directory of its own), and an eval run names a world by its seed alone.
- `take_package` with the id of another world's package (never listed, so only from an older
  context) is not refused.
- The port is still published by the box and given by `npm run up` and a launch. Taking it out
  (compose, the box's ports and its renewal, the settings, the guide) is a round of its own, and the
  planner's page would then need another reader for the settlements made on it.
- A second `npm run up` with building beside a first is still refused at the planner's port: the
  services are the first command's.

## 6. eyes1b and the trial of 2026-12-15

(What the trial showed beside the round has records of its own: the planner's build slots in
`docs/phases/eyes2.md`, the chat lines' language in `docs/phases/chat7.md`, the held finish in
`docs/phases/fin1.md`.)

**eyes1b: the world in the channel is the memory's name for it.** Found while the trial was set
up: the owner's pool servers are all made from one seed (`MC_SEED`), so every one of them sends the
same hashed seed at the join, and section 3's channel named the world by that alone. An agent on
pool server 3 would have taken a settlement asked for on pool server 1 for its own world's: gone on
with it where the numbers of the ground fit, listed its packages, and answered the planner's
questions about it from the wrong world. The memory already tells such worlds apart
(`src/brain/memory/worlds.ts`: `world-<hashed seed>`, `-2`, `-3`). `npm run agent` now tells the
process that name once its first bot has joined (`tellProcessWorld` in `src/core/worldSeen.ts`,
called in `src/brain/cli.ts`; a team's worker process is told its main process's,
`src/brain/spawn/workerMain.ts`), and the build tools name the world by it (`PackageTools.world`);
a process that keeps no memory by world (an eval run, a test) names it by the hashed seed as
before. One more test in `src/build/settlementEyes1.test.ts` (12 now): an agent in
`world-<seed>-2` asks under that name, leaves alone the settlement of `world-<seed>` on the same
numbers and of the same agent's name, and lists none of its packages.

**The trial** (the owner's go; files in `runs/eyes1-trial/`, the three agents' traces and the
planner's two logs). All of it the round's code with eyes1b, the agents in the box.

- Set up: a test server made for it (slot 12, the tests' seed, peaceful; removed afterwards), the
  planner's real service as `src/brain/town/townBuild.series.ts` starts it
  (`pipeline/tools/agents_planner.py`: the planning model real, the drafter a hut) at port 8768 with
  data of its own and its one world API at `http://127.0.0.1:9`, where nothing answers: whatever
  the planner learned of the ground came through a channel. The box with a memory directory of its
  own and the owner's ledger. Two players seated by command, EyesAnna on the beach at the world's
  spawn (151, 70) and EyesLeo 640 blocks east in a forest (796, 69), and a gold pillar three by
  three set at each site by command, its top at y 79 at Anna's and y 99 at Leo's.
- Run 1, two agents in one world: `npm run box -- npm run agent -- --bot EyesAnna --goal "..."` and
  the same with `--bot EyesLeo --beside`, the goal to ask the planner for two cottages where the
  agent stands and to build nothing. Both planned within a minute (44 s and 24 s of task; 12 and 11
  model calls). The planner holds `agent:EyesAnna@world-b5b04c3088a82c4b` and
  `agent:EyesLeo@world-b5b04c3088a82c4b`. Both surveys are known in full (`knownFraction` 1.0);
  Anna's has heights 56 to 79 and 126 cells of water, Leo's 63 to 99 and none, and the stored
  heights have the pillar's nine cells at 79 in hers and at 99 in his. Anna's trace has the survey
  twice (the area grew from 30 to 41 blocks a side) and then, for her two buildings, two captures
  and a terrain read: five answers under her channel, each in 48 to 134 ms.
- The planner started again on the same data, some seconds down between: both agents fetched
  again by themselves once it answered, and the planner's builds went on with their answers (three
  more at Anna's, four more at Leo's, two captures among each; four foundations became work
  packages).
- Run 2, the same agent at the same place in a second world of the seed: the first server removed,
  a test server of slot 11 made, EyesAnna seated at the same numbers, the pillar's top at y 89, the
  same memory and planner. The memory named the world `world-b5b04c3088a82c4b-2`; the agent asked
  under `agent:EyesAnna@world-b5b04c3088a82c4b-2` and got a settlement of its own (15 model calls),
  surveyed with heights 54 to 89, beside its first one, which lies on the same numbers under the
  first world's name. Four answers in its trace, all under the second name.
- Cost: 38 calls of the agents' model and 5 of the planner's planning model. Afterwards the two
  servers and their data, the planner and the box were removed; the box had not been up before.

Checks after eyes1b: the typecheck is clean; `settlementEyes1.test.ts` (12), `packageTools.test.ts`
and `townTools.test.ts` are 54 of 54. `npm test`: 6007 tests, 5995 pass, 4 skipped, 8 fail, none in
a file of the round: the three of the supervisor and the box that are red on this Mac,
`offLoop28c4.test.ts`, and four timing tests that pass alone (`offLoop28c3`, `lavaHandover10z`,
`trail25e`, `veinFloor13b`: 37 of 37 in their files). The run before that one had six of this
round's own tests red beside a typecheck: the planner double gave a survey's answer half a second,
and a survey of 40 by 40 columns took longer on the busy machine. The double waits 20 s now, as the
real relay waits a minute.

Seen in the trial and not this round's:

- The planner's build slots are the planner's, not a settlement's
  (`PIPELINE_PLANNER_MAX_PARALLEL_BUILDS`, 6; the trial began with 2). Anna's two buildings held
  both while their foundations waited as work packages for a builder, and Leo's were not begun for
  three minutes, until the planner was started again with 6. Two agents of one planner whose first
  settlement has six buildings waiting for builders would meet the same.
- A task that says "build nothing" still has its `finish` held three times with "The settlement is
  not built yet" before it is let through.
- With no owner on the server the agents' chat lines and plan texts were German and Spanish to an
  English goal, and one settlement's buildings got Spanish names.

