# Round sw1: building is off until it is switched on

The owner, 2026-12-08, after the beach house of 2026-12-07 (built by hand in 70 programs with
`mc.place`, its stairs wrong and the ground floor one block high: the router gave the task the
`building` group, but nothing had started the design service, so the agent had no
`design_structure` and called no build tool at all):

> the same again for the agent's whole building part, so a switch that is off by default and that
> you also have to switch on, so that you don't accidentally, without knowing, have buildings
> planned, which costs real money. so if the switch is off by default, building is not possible
> with all the possible skills. you also have to switch it on manually; if it's off, a red message
> also comes, and a chat message should also come in game right away that building has to be
> switched on first. if it's on, then npm run up should start everything automatically, so the
> building pipelines etc. too.

## The change

`BRAIN_BUILD` was there (w3: `on`, `off`, `auto`) and is now the switch of the whole building part.

- **The default** (`src/build/buildSwitch.ts`): `buildToolsSetting(env, fallback)`. Unset, an eval
  run is `auto` as before; `npm run agent`, its sub-agents (`cliHive.ts`), a team's worker
  processes (`workerMain.ts`) and `npm run up` are `off` (`AGENT_BUILD_DEFAULT`). `.env.example` no
  longer sets `BRAIN_BUILD=auto`: a copy of it used to switch building on without a word.
- **Off, a building task is not worked** (`TaskAgentOptions.closedGroups`, from `buildClosed`): a
  task the router gives `building`, `settlement` or `town` (without a router: the goal's words)
  ends before its first turn, given up, with why as its summary. No model call is made for it
  beyond the router's own. Without this the agent would build by hand, which is what the beach
  house was. Plain data, so a sub-agent in a worker process has it as its root does.
- **A red line and a chat line.** At the start `npm run agent` says in red that building is off
  and how it is switched on; when a task is refused, a red line names the task. In the game the
  agent says at once, in public chat, "I cannot build that: building is switched off for me. To
  switch it on, set BRAIN_BUILD=auto in .env and start the agent again." (`Talker.announce`; with
  a profile in its voice and the asker's language, chat2). A part another agent gave is ended the
  same way with nothing said in chat: that agent reads the task's end.
- **`npm run up`** (`src/up.ts`): off, it starts neither `/v1` nor the planner, needs no Python,
  and says so in red. On, it starts both and gives the agent `PIPELINE_PLANNER_URL`,
  `PIPELINE_V1_URL` (new: before, nothing set it, so no agent of `npm run up` could design a
  building) and `AGENT_WORLD_API_PORT`. `--mode admin` is refused while building is off.
- `src/core/red.ts`: a console line in red (plain with `NO_COLOR`).
- The Control page's form for an agent starts at off (`kindDefaults`); an eval's stays auto.

## sw1b: said at the join too

The owner, 2026-12-08, after trying it with the switch off: the red line came at the start, "but
when the agent joins, nothing comes in the chat". The chat line was said only when a building task was
refused. Now the first agent of `npm run agent` also says it once when it has joined with building
off (`BUILD_OFF_JOIN_LINE`, `TaskAgent.announce`, `src/brain/cli.ts`): "Building is switched off
for me, so I take no building tasks. To switch it on, set BRAIN_BUILD=auto in .env and start the
agent again." In public chat; with a profile in the agent's voice (one short call). Not a
sub-agent, not a team's further agents: one line a start.

## Tests

- `src/brain/sw1.test.ts` (6): the switch's defaults; a building task from the command line is
  refused with no model call, given up, said in public chat, traced; without a router the goal's
  words decide and another task is worked; a part from another agent ends silently; with no closed
  group the same task is worked; the red line.
- `src/brain/sw1.test.ts`, sw1b: the join's line goes into public chat as written, once.
- `src/supervisor/runDescription.test.ts`: an agent's launch sends `BRAIN_BUILD=off` by default.
- By hand (macOS, no model): `npm run up` with `BRAIN_BUILD=off` starts no service and prints the
  red line; with `auto` it starts `/v1` and the planner and both answer inside the box.
- `npm run typecheck` clean; `npm test` 4,830 tests, the four known failures.

## Open

- No run with a model: the chat line in a voice and a refused task in a real game are untried.
- The owner's own `.env` still says `BRAIN_BUILD=auto` (from the example of before): building is on
  there until the line is taken out.
- A task of two halves ("get diamonds and build a house") is refused whole.
