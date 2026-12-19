# Teams and sub-agents

More than one agent in a world: sub-agents that an agent starts for parts of its task, and teams
of agents side by side. Both work and are less tested than a single agent.

> [!NOTE]
> Every agent is a conversation of its own with the model. Five agents cost about five times what
> one costs. Set the [spending limit](./models-and-cost.md#the-spending-limit) first.

## Sub-agents

A task can be split. The agent that got it then starts sub-agents, each a bot of its own that
joins the world as a new player with its own part of the task, its own plan and its own trace.
They report back when they are done, and the first agent puts the results together.

This is on by default, and you do not have to ask for it: whether a task is split is decided task
by task, in a planning step of the model. If you want a number of agents, say so in the task:
"Use three agents: get 64 iron ingots into the chest at spawn." Asked for with no number ("use
sub-agents for the materials"), it is one sub-agent.

The limits:

| Setting | Default | Meaning |
| --- | --- | --- |
| `BRAIN_MULTIAGENT` | `on` | `off`: no sub-agents at all |
| `BRAIN_MAX_AGENTS` | 5 | Agents in the game at once, the first one included (2 to 16) |
| `BRAIN_MAX_DEPTH` | 2 | How deep it goes: a sub-agent's own sub-agents are depth 2 |
| `BRAIN_MAX_SPAWNS_PER_TASK` | 4 | Sub-agents one task may start in all |
| `BRAIN_AGENT_NAMES` | the shipped profiles | Their names, in order: Sara, Emma, Leo, ... |

The first four can also be changed in the dashboard's **Settings**; they hold for the next agent
that starts, where `.env` or a flag does not set them.

The world has to take them all. The project's own server allows 8 players. For more, set
`MC_MAX_PLAYERS` in `.env`; it is read when the server's container is made, so stop the server
(`npm run server:down`) and start again.

> [!NOTE]
> Sub-agents and teams were run on the project's own servers. In a singleplayer world opened to
> LAN only single agents were tried so far.

### Talking to a sub-agent

A line spoken to a sub-agent goes to that one: "Leo, bring me a pickaxe" is Leo's, while "give
Leo your pickaxe" is for the agent you gave the task to. A line without a name goes to that agent
too, unless it goes on with what you just said to a sub-agent.

## A team

A team is several agents started together, each with its own queue:

```bash
npm run up -- -- --bot Alex --bot Sam
```

- Each agent has its own bot, queue, plans and journal. They share the world's memory (places,
  chests) and a **board** of tasks for the team.
- A task for the team goes on the board, and the first agent that is free takes it. Give one in
  chat ("one of you: bring me a stone pickaxe") or from the command line:

  ```bash
  npm run agent -- --add "Put two stone pickaxes into the chest at spawn." --team
  ```

- Teammates may ask each other for information and items. They never give each other tasks or
  orders: those come from owners only.
- A task for one of them is given as usual, by its name in chat or with
  `--add "<task>" --bot Alex`.
- Agents started one after the other on the same server are a team too, for as long as both play:
  an agent launched on the dashboard's Control page where an agent plays already, or with
  `npm run box -- npm run agent -- --beside --bot <name>`. Each keeps its own process and
  settings; neither is the other's owner. Teammates whisper to each other, and their status
  lines in public chat cost the others nothing.

## How many fit on one machine

All agents of a process share one thread. Past four agents, further sub-agents run in worker
processes, which the first process starts by itself. A process that is measured busy takes no
more agents, whatever the limits say: a machine that cannot carry a larger team refuses the next
sub-agent instead of stuttering.

| Setting | Default | Meaning |
| --- | --- | --- |
| `BRAIN_AGENTS_PER_PROCESS` | 4 | Agents one process holds |
| `BRAIN_MAX_PROCESSES` | by team size and CPU cores | Processes of one team; 1 keeps it in one |

## What to expect

- A split pays for work that divides cleanly: gathering, parallel errands, building. It does not
  speed up a chain of steps that depend on each other.
- The dashboard lists every agent of a team; each has its own trace under `runs/`.
- In an eval run sub-agents are off unless the scenario or a setting turns them on.
