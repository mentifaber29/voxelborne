# Round sub2: an owner's "use N agents" is kept when the planning step says one agent

The owner, 2026-12-08, with sub-agents on by default (sub1) and the agent in the box:

> were subagents on by default now as I wanted, or not? because it still doesn't work

> in itself it's not wrong to use subagents for specific small tasks, but when the user
> specifically instructs this, it should really be listened to.

## The case

`runs/2026-12-08_agent_Dieter.jsonl`. In chat, in German: "get me a stack of food, use 4 agents
for it". Sub-agents were on ("Sub-agents on: at most 5 agents in the game at once"), the router
read the number (`agents: 4`), the working model called `plan_split`, and the planning step was
told "The owner asked for 4 agents for this task (the parent included)". Its answer:

> one_agent: The owner requests a four-agent team, so the under-20-minute exception can apply
> [...] Still, all agents would gather the same resource and pay the surface-hunting/setup and
> travel costs [...] Splitting food gathering risks overlap and loss while offering no clear speed
> advantage.

Code carried that out: no sub-agent. ct32 asks the planning step once more when a **split** starts
fewer sub-agents than the owner asked for; a plain "one agent" was taken as it came. So the
owner's number held against a small split and not against none.

## The change

- `src/brain/spawn/hive.ts` (`planSplit`): with an owner's number above one, a plan of one agent
  alone is fewer than asked too, whether the planning step said so or code made it of a split,
  and is asked about once more (`spawn_plan` with purpose `asked`), as ct32 does for a small
  split. The second plan is carried out when it is a split with more sub-agents.
- `src/brain/spawn/planner.ts` (`fewerThanAsked`): for no sub-agent at all the text says that
  whether that many agents pay is the owner's too, that an amount to gather may be shared (each
  agent its share, its own direction, where it delivers), and that one agent stays only where a
  rule forbids every part a sub-agent could do. The text for a small split is as it was.
- `checkPlan(..., { ownersWord: true })` for that second plan: the speed check is off (the
  planning step's own estimate of the split against one agent). The parts' minutes (4 with an
  owner's number) and the pool hold as ever. The first plan is checked as before, so a task with
  no number, and the first answer of one with a number, are judged as they were measured (5h3).

Without an owner's number nothing changed: the planning step decides, and one agent stands.

## Tests

`src/brain/spawn/spawn.test.ts`: "sub2: one agent alone where the owner asked for more is asked
about once more too, and the split is carried out" (the split carried out; a planning step that
stays at one agent is heard after two asks; no number, no second ask), and three lines in the
`checkPlan` test (the speed check off with `ownersWord`, a part under 4 minutes still refused).

## Measured

The recorded case replayed to the planning model (openai:gpt-6-luna) with the new second ask, two
calls, no agent started: a split both times. Once four parts of 16 food each, 8 minutes, the three
sub-agents north, east and south of the world spawn. Once a split the planning step itself put at
25 minutes against 20 alone, which the speed check turned back into one agent; that is why the
check is off for this plan.

## Open

- No run in the game with the change: the sub-agents of such a task were not watched.
- The first answer is still the planning step's free word, so a task with an owner's number costs
  a second planning call whenever that word is one agent.
- A planning step that stays at one agent after the second ask is heard; the parent is told its
  reason and does the task alone.
