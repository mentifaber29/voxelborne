# Building

The agent can put up buildings: one from a file, one that a model designs for the place, a whole
settlement, or a town in districts. This part is optional, switched off by default, and less
tested than the rest.

## Why it is off

A building's design is one long answer of a large model, and a settlement is dozens of them: real
money. So the agent of `npm run up` takes no building task until you switch building on. Asked
for a house before that, it says in chat how to switch it on, and does not start.

## Switching it on

Building needs Python 3.12 or newer. Set the build services up once:

```bash
npm run pipeline:setup
```

That makes a Python environment in `pipeline/.venv` and a settings file `pipeline/.env`. Nothing
is started. Then switch building on in `.env`:

```ini
BRAIN_BUILD=auto
```

`npm run up` now starts two more services beside the agent: one that designs buildings and one
that plans settlements. Both stop with it.

An agent launched from the dashboard's
[Control page](./dashboard.md#the-control-page-and-the-supervisor) gets the same when **Build
tools** is `auto` or `on` in its form: the supervisor starts the two services unless they answer
already and tells the agent where they are. A red line under the field says so. They keep running
after the run, until you stop them under Services or the supervisor ends.

Which models design the buildings and lay out a settlement is set in `pipeline/.env`
(`PIPELINE_DRAFT_MODEL` and `PIPELINE_PLANNER_LLM_MODEL`, each with its `..._PROVIDER`). The
dashboard can choose them instead: the form's **Design model** and **Layout model** (with their
providers) for the services a launch starts, and the same fields on the two cards under Services.
Empty means the file's. A service keeps the model it was started with: to change it, stop it under
Services and start it again. The dashboard chooses no key: the services take theirs as said under
**Which model designs** below.

Several agents can build with the same two services, in one world or on different servers. Each
agent reads the ground for its own settlement through its own bots, so it has to be in the game
near the site while the planner works on it.

| `BRAIN_BUILD` | Meaning |
| --- | --- |
| `off` (the default) | No build tools, no build services. A building task is refused. |
| `auto` | The build tools for tasks that are about building. |
| `on` | The build tools for every task. |

**Which model designs.** The build services have models of their own, named in `pipeline/.env`.
The setup writes OpenAI models there; `npm run pipeline:setup -- --provider anthropic` writes an
Anthropic model for the design service only and leaves the planner without one: set
`PIPELINE_PLANNER_LLM_PROVIDER=anthropic` and one of their models in `PIPELINE_PLANNER_LLM_MODEL`
before you ask for a settlement. No key goes into that file: the services use the
`OPENAI_API_KEY` or `ANTHROPIC_API_KEY` of your main `.env`. Their calls count toward the same
[spending limit](./models-and-cost.md#the-spending-limit) as the agent's. For a dollar limit, give
their models a price under **Settings**, **Prices**: the planner's model that the setup writes, and
the design model of `--provider anthropic`, have none.

## What you can ask for

**A building from the library.** The library holds a few small structures (`hut`, `cottage`,
`tower`, `wall`) and every schematic file (Sponge `.schem`) you put into the directory
`structures/`. Ask for one by name: "Build the cottage next to me."

**A designed building.** "Build a small stone house with a chimney here." The agent chooses the
place and the size, the design service drafts a building that fits the ground, and the agent
builds it.

**A settlement.** "Build a village of five houses and a well, with a road between them." The
planner lays out plots and roads, has each building designed, and cuts the work into packages: a
foundation, a building, a road. The agent builds them in order, alone or with sub-agents. The
dashboard's **Build pipeline** view shows the plan on a map and each building in 3D. A settlement
can have a wall round it: ask for one in the task ("with a stone wall round the village") and the
planner lays it along the edge of the ground, with a tower at each corner and gates, and the agent
builds it after the buildings.

**A town.** More buildings than one settlement holds, dozens and up, are planned in districts,
optionally with a wall round all of them. Each district gets a site manager, an agent with
builders of its own; `BRAIN_TOWN_MANAGERS` (default 2) sets how many districts are built at once.
A town is a large and costly task: start with a settlement.

## How the agent builds

As a survival player does, block by block:

- **Materials** come from the chests and barrels near the site and from the agent's own work. It
  takes what a build needs and says what is missing. Put materials into a chest beside the site
  to save it the gathering.
- **Reach.** It walks, looks and clicks with a player's reach, builds columns of dirt to get to
  high parts, and takes them down again; what a short clean-up at the task's end cannot take down
  safely stays standing.
- **The check.** A build is done when the world matches the structure, cell for cell. That is
  checked by code, not claimed by the model.
- **The site.** It does not dig its materials out of the ground beside its own buildings, and
  keeps one store of chests a site.
- **Its buildings stay.** A building the agent began is closed to its other work from the first
  block on: no program digs into it and no walk goes through its walls. Ask it to take one down
  and it does so with the build's plan, block by block from the top, and puts the blocks into a
  chest near the site when there is one; the ground is free again when nothing of it stands. A building of before 2026-12-10
  has no plan kept: the agent only opens it again.

By default a design uses only blocks a survival player comes by: nothing that needs silk touch
(ice, coral, ores), nothing unobtainable. `BUILD_MATERIALS=any` lifts that for the agent's own
designs; a settlement has the switch **Rare blocks** in its plan on the dashboard.

## Build aids

Block by block is slow: a small house takes minutes, a village hours. For showing or testing
building, a second switch allows aids that no player has:

```ini
MC_VANILLA=build-assist
```

It allows the following, each with its own setting, and only inside a building task. A survival
task is never touched by it.

| Setting | Aid |
| --- | --- |
| `BUILD_SET_STATE=on` | A block is placed by a click, then set to its exact state (a stair's facing, a door's hinge) by command. |
| `BUILD_PLACE=remote` | Blocks within `BUILD_PLACE_RADIUS` are placed by command, from the agent's inventory. |
| `BUILD_SUPPLY=given` | Materials that no chest holds are given by command. |

The aids send commands through the server's console (RCON), so they work on the project's own
servers only, not in a singleplayer world opened to LAN.

## Admin mode

For a settlement with no agent at all there is the planner's admin mode: the planner places the
buildings itself by command, and you steer it from the dashboard. It needs building switched on,
`MC_VANILLA=build-assist` and one of the project's own servers:

```bash
npm run up -- --mode admin --server 1
```

Placement is open for an hour from the start and can be shut and opened from the terminal. What
the planner placed can be undone from its page.

## What to expect

- Single buildings and villages have been built in survival, and two towns of fifty buildings
  with the build aids. A town with designed buildings has not been built in plain survival yet.
- A building that is short of a few single cells its builder could not set is reported as built,
  with those cells named.
- The build services answer on your own machine only, like the dashboard.

> [!NOTE]
> Those runs were made with the agent as a process on the PC. With the agent in its container,
> the default, the connections to the build services were tried and a settlement was planned
> there with a model, but nothing has been built there yet. If building fails in the container,
> `AGENT_RUNTIME=node` is the way the runs above were made; read
> [Safety](./safety.md#running-without-the-container) first.
