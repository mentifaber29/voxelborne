# Dashboard

The dashboard is a web page that shows what every agent does and what it costs, and holds the
settings you change most. `npm run up` starts it:

<http://127.0.0.1:8770/>

It answers on your own machine only. Nothing of it is reachable from the network.

## The views

The sidebar names seven views.

| View | What it shows |
| --- | --- |
| **Overview** | Where you land: the spending so far, then every server with the processes and agents on it. |
| **Agents** | One agent in detail, live. See below. |
| **Run statistics** | Every eval run on record: milestones reached, deaths by cause, progress over time. |
| **Usage** | What the model calls cost: by agent, by model and over time, with the spending limit. |
| **Build pipeline** | The settlement planner: plans, a map, a 3D view of each building. Only with [building](./building.md) on. |
| **Settings** | The defaults of the next agent, the spending limit, the prices, build presets. |
| **Control** | Starts and stops servers and runs from the page. Needs the supervisor; see below. |

## An agent in detail

The **Agents** view is the one to keep open while an agent works.

On top are the cards for now: the hotbar with the item in hand, the armour, the goal and the
plan's current step, then the whole **plan** with its checked steps, the **queue** (add or cancel
a task here), and for a team its shared board.

Below are tabs for what the agent did:

| Tab | Content |
| --- | --- |
| **Model calls** | Each call of the model with its tokens and cost. |
| **Messages** | The conversation: what the model was told and what it answered. |
| **Trace** | Every record of the run in order: programs, results, events, reflexes. |
| **Navigator** | The images and options the model was shown when it chose a way in the Nether. |
| **Inventory** | What the agent carries. |
| **Replay** | A trace played back: this agent's own, or any trace file from disk. |
| **Structures** | The buildings the agent designed or built. |

## Settings

The settings page saves to a file beside the agent's memory. Two kinds of settings behave
differently:

- **The spending limit and the prices hold at once**, in every running agent. See
  [Models and cost](./models-and-cost.md).
- **The agent defaults** are read by the next agent that starts: sub-agents and their limits, the
  perception profile, how building places blocks. A value in `.env` or a flag at the start wins
  over the page, and the page says so under the field.

Set `CONTROL_READONLY=on` for a dashboard that only shows: no settings, no limit and no tasks can
then be changed from it.

## Item icons

The dashboard draws the inventory with the game's own item icons. It reads them from your
Minecraft client's files at run time; the project ships none. When the client is not where the
launcher installs it, name its jar in `MC_CLIENT_JAR`. Without a client the items are shown by
name.

## Several agents and runs

Every agent process and every eval run serves this same dashboard on a port of its own, and every
page lists those on its side of the container: the container's page the processes in the
container, a page served on your PC (`npm run control`) those on your PC, such as a plain
`npm run eval`. So one open page for each side is enough: choose the process there.

The container's dashboard stays up between runs, so the settings and the spending can be read
while no agent runs. Where there is no container, `npm run control` serves the dashboard alone, as
built on your PC (once, in `pipeline/ui`: `npm ci`, then `npm run build`).
That process has no agents, so Agents and Overview do not list it; Settings and Usage do.

## The Control page and the supervisor

The dashboard in the container cannot reach Docker, on purpose. Starting and stopping servers
from the page needs a second, optional process on your PC, the supervisor:

```bash
npm run supervisor
```

It serves the whole dashboard, as built on your PC (once, in `pipeline/ui`: `npm ci`, then
`npm run build`), at <http://127.0.0.1:8780/>, with the **Control** view working:
the servers of the local pool (start, stop, settings, a new world), a form that launches an
agent, a team or an eval run, the list of what runs, and presets for runs you start often. One
run plays on a server, but an agent may join a server where an agent plays already: it starts
beside it (`--beside`) and needs a name of its own. The two are teammates while both play (see
[A team](./teams.md#a-team)). An agent launched with **Build tools** on gets the build services
started for it (see [Building](./building.md)).

To stop what you started there: **Stop** on the run under Running (the agent ends as on Ctrl-C and
frees its server), then **Stop** on the server's card. The container's own card stops the runs in
it first and then itself. Ctrl-C in the supervisor's terminal ends the supervisor and the
services it started from the page; runs, servers and the container stay up. In Docker Desktop, stop a run's
container (`voxelborne-run-...`) before `voxelborne-box`: a run lives inside the box, and stopping
the box first kills it without an orderly end. The next start on that server clears what such a
run left behind.

The first start prints a pairing link with a one-time code. Only a browser you paired through it
may act on servers; `npm run supervisor:pair` makes a new link. `npm run hub` is the supervisor
that also brings the agent's container up.

> [!NOTE]
> The Control page was built for one setup, Docker Desktop with a local pool of servers. Expect
> rough edges elsewhere. Everything it does can also be done with the commands in
> this guide.
