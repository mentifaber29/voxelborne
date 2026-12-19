# Round rt4: how many agents an owner asks for is the model's answer, for a part and for later lines too

The fourth round of the rebuild the owner asked for on 2026-12-13 (no fixed word list decides any
more, the lists stay as the net; `docs/phases/rt1.md`).

## The case

"Use N agents" was the router's to read since w10, sub3 and sub4, and the pattern `agentsAsked`
(`src/brain/spawn/planner.ts`: English and German verbs, the numbers to ten) its fallback. At two
places the pattern still decided where a model had answered:

- **A sub-agent's part** (`partRouter` in `src/brain/spawn/hive.ts`): the model's number was thrown
  away and the pattern read the part's words. That was the mend of the run of 2026-11-29, where the
  router read "use 10 agents" out of the larger task for every part and each sub-agent was told
  its owner asks ten agents of it.
- **The owner's lines in chat** (`Hive.askedAgents`): the model read them before a planning step
  (sub4); the pattern read every line after that read, and the lines the task was made of once
  more beside the route. A context's note ("The owner asked for N agents for this task (you
  included): call plan_split before you start.") was the pattern's alone: "sara said she would use
  3 agents for her farm" was three agents there, and a line the pattern does not know was none.

## The change

- `partRouter` passes the model's number for a part on. The instructions said the rule already
  ("A number of agents named in the larger task is not the part's: for a part, give one only when
  the part's own words name it"); two examples of a part of a task that names a number are new,
  and the series holds it (below). A route of the rules has the pattern's number on the part's own
  words, as before.
- `Hive.askedAgents`: where the process has a router, the pattern reads no line of its own. The
  model's read counts (`askedRead`), and the pattern reads only the lines a call failed on
  (`Context.askedNet`). Without a router the pattern reads every line, as before.
- `Hive.readAsked` (the model's read of the owner's lines since, one short call only when there is
  a line it has not read) runs before a context too and before a re-plan, not only before a
  planning step: the hive's handler has `prepare` for a context where there is a router
  (`ToolHandler.prepare`, until now only a worker process's handler; without a router there is
  none and the loop awaits nothing, as before), and the main process awaits it for a worker's
  agent (`src/brain/spawn/workers.ts`).

## Model-facing text changed

The router's instructions: two examples of a part of "Put 32 iron ingots, 128 logs and 48 coal
into the chest. Use 3 agents." (a part that names none: null; a part whose words name two: 2), and
in the rule for the number: "a number the task tells one of its sub-agents to use in turn is that
sub-agent's, not added to this one" (`p2-depth-two`, read as 3 in about one run of four since
rt3). The context's note is the same sentence; it now stands where the model read a number, and
no longer where only the pattern did.

## Tests

- `src/brain/spawn/rt4.test.ts`: a part's number is the model's (words the pattern does not know:
  3; a mention the pattern takes for a number: none); the rules' route under a router that does
  not answer.
- `src/brain/spawn/spawn.test.ts`, "rt4: ...": with a router the pattern reads no line (the note
  and the planning step have none for the mention), the task's own lines are not read again, and
  the lines of a call that failed or threw are the pattern's. sub4's test: the first context has
  the model's number now.

## Measured (the real model, openai:gpt-6-luna; no agent in the game)

`src/brain/router.series.ts`, 11 new cases "parts of a task that names a number": eight parts of
tasks that say "Use 3 agents", "use 10 sub-agents for it" (in German) and "Take 4
helpers along" (wanted: none) and three parts whose own words name one ("Use 2 agents: you ...", "take
two helpers along for it" (in German), "with one more agent beside you"). 321 tasks.

| Instructions | Runs | Wrong of 321 |
| --- | --- | --- |
| with the two examples | 3 | 2, 0, 0 (`p2-depth-two` 3 agents; "3 site managers, each with 5 agents" 15), none of the new cases |
| with the rule for a sub-agent's own number | 4 | 0, 0, 0, 0 |

## Not tested, open

- No run in a game: a split with the real planner and the real router for the parts is what
  `q2`, `q4` and `p2` would show; they are long scenarios and not part of this round's go.
- A model that reads a larger task's number for a part would make each sub-agent ask its planning
  step for that many (the case of 2026-11-29). The series is the guard, and the pool still caps
  it (`BRAIN_MAX_AGENTS`, the depth, the spawns per task).
- A context's start can wait for one more short call (the router's 30 s at most) when the owner
  wrote in chat since the model's last read.
- The pattern and its number words stay in the code as the net.
