# Round sub5: sub-agents asked for with no number are one

The owner, 2026-12-14, in a game, after the agent told them that no sub-agent was free:

> then build it in that with no number named, simply 1 subagent is set instead of none. the user
> did explicitly ask for some, so at least one spawns

## The case

The run (`runs/2026-12-13_agent_Toby.jsonl`, the box, gpt-6-luna):

| At (s) | What |
| --- | --- |
| 736 | The owner, in German: "build a 20-metre-high lookout tower of stone and wood right here at this spot, use subagents to gather the materials" |
| 740 | The chat model's task: "Build a 20-block-high lookout tower of stone and wood at the current spot, using subagents to gather materials **if available**." |
| 741 | The router: `building`, `agents: null` ("gathering materials via subagents does not specify a number"). |
| 743 | Asked again before the planning step (`spawn_asked`): `agents: null`, "It requests subagents but names no number." |
| 754 | The planning step, asked by the task's own `plan_split` with the pool "1 of at most 5 agents are in the game; this task may start up to 4 sub-agents now": `one_agent` (a gatherer joins at the world spawn with nothing; "the split is not clearly faster"). Code changed nothing (`changed: []`). |
| 759 | The agent's status line, in German: "No subagent free that can usefully fetch material". Four were free. |

## The cause

An owner's number of agents binds the planning step (ct32, sub2: a plan with fewer is asked about
once more, and the speed check is off for that second plan). A wish with no number bound nothing:
the router's instructions said null "when no such number is named", so the planning step weighed
the split against one agent as for any task, and its rule there is "when in doubt, one agent".
Nothing was wired wrong; the owner's wish had no place to stand.

## The change

- **The router's instructions** (`src/brain/router.ts`, section 2 and the answer's field): the
  owner asks in so many words for sub-agents, helpers or several agents and says not how many:
  2, the agent and one sub-agent. A number named anywhere (the task, the owner's own words, their
  lines since) comes first. Not for a part of a larger task, a sentence that says how a site
  manager's or a builder's work is set up, or a line that only speaks of other agents. No example
  was added to the list: with one (the tower, `["building"], 2`) the old building cases went wrong
  eight times in ten runs, without it once in four (below).
- **The rest is what a number already did**: the hive's pool is told 2 (`PlanPool.asked`), so the
  planning step's message says "The owner asked for 2 agents for this task (the parent included)",
  one agent alone is asked about once more (sub2), and the pool holds the task to one sub-agent.
  So the wish gives exactly one: who wants more names the number.
- **A site manager's own sentence** (`managerGoal` in `src/build/townTools.ts`: "... build it with
  your sub-agents ...") is code's, not an owner's wish, and the model read it as one once in the
  first three series runs. There 2 would hold a district's team to one builder where the town
  names no number of builders. `askRouter` drops a 2 for that sentence unless its words or the
  owner's own name a number (`isManagerGoal` in `src/build/goals.ts`).
- **The net** where no model reads (`agentsWished` in `src/brain/spawn/planner.ts`, used by
  `routeByRules` and `Hive.askedAgents` after the number's patterns): a word of using right before
  the word for them ("use sub-agents", "using subagents", and in German "feel free to use subagents
  for it", "take helpers along"). "with your sub-agents" is none.

Not changed: the chat model's sentence for the task ("if available"), and the agent's own status
line. With the wish read, the planning step is asked for the split; a line "no sub-agent free"
after a plan of one agent stays the model's own words.

## Tests and measurements

- Unit: `src/brain/spawn/spawn.test.ts` (the net's lines; the rules' route; a hive whose planning
  step says one agent is asked once more with "the owner asked for 2 agents", gives both parts to
  sub-agents, and one starts: `["Alex_s1"]`), `src/brain/router.test.ts` (the site manager's
  sentence; the instructions' line). `npm run typecheck` clean.
- `npm test`: 5891 of 5905 passed, 10 failed, none of them in the router or the sub-agents. Run
  again on their own: `waterBridge13f` and `vines19f5` passed; `lavaHandover10z` passed alone (a
  time measured under load); `offLoop28c3`, `offLoop28c4` and three tests of `src/supervisor`
  fail on the commit before this round too (an untouched copy of `9deb12bb`, the same machine).
- The router's series with the real model (gpt-6-luna, 335 tasks, about a million input tokens a
  run, nearly all cached; `src/brain/router.series.ts`). New cases: the game's task with the
  owner's words, four more wishes (English and German, a task, the owner's own words, a line
  since), two where a number comes first, five with none (the two site manager sentences, an agent
  only spoken of, a question about the sub-agents, a part of a task with a wish). One label of
  sub3 changed: "several agents can well do that" (in German) was null ("agents named with no
  number") and is 2.

  | Instructions | Runs | Wrong, run by run | Of them the number of agents |
  | --- | --- | --- | --- |
  | before the round (on the new cases) | 3 | 7, 8, 7 | the 7 wishes each time, and once a town's "each with 5 agents" as 16 |
  | with the rule and an example | 3 | 0, 0, 1 | the site manager's sentence as 2, once (before the guard) |
  | the same, with the guard | 7 | 1, 1, 2, 1, 1, 2, 0 | none |
  | with the rule, no example (the round's) | 4 | 0, 0, 0, 1 | none |

  Every miss of the last two rows is a group of an older case: "Tear your house on the beach down
  again." (in German) without `building` (five times in all, once in the round's four runs), "Build the planner's
  work packages until none is left." and a town's part "Take the foundation package of the fish
  market and build it." (twice each, with the example only). The instructions of before had none
  of these in their three runs.

## Open

- Not seen in a game, and the planning step was not asked with the real model: that a plan of one
  agent becomes a split at the second ask is sub2's measurement (with a number), not this
  round's.
- The wish gives one sub-agent and no more, by the owner's word. "Use a few", "several" are 2 too.
- The beach house's demolition lost its group once in four runs; whether the new paragraph or the
  model's day did that is not told apart by seven runs.
- The agent's status line can still say that no sub-agent was free when the planning step chose
  one agent.
