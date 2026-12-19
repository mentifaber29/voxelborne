# Round sub3: the owner's own words go with a task taken in chat

The owner, 2026-12-08:

> besides, on a task where I again explicitly said to use subagents, he decided to use none? why? I
> thought I had set it up so that when the user explicitly says to use subagents, it does so?

## The case

The run (`runs/2026-12-08_agent_Dieter.jsonl`, the console of the agent's container):

| At (s) | What |
| --- | --- |
| 0 | The owner, in German: "get me a complete diamond gear including tools, feel free to use 4 subagents for it to get it done faster" |
| 3 | The chat turn's `take_task`: "Obtain and give you a complete set of diamond armor and diamond tools." |
| 5 | The router (`agent_task_route`): no group, `agents: null` |
| 30 | The task's model asks the planning step (`plan_split`), with "owner explicitly asked for four subagents" in its reason; the planning step: `one_agent` ("no known separate mine sites or spare iron-pickaxe kits ...") |
| later | Dieter, in German: "The split planner released only one agent ... I'll do it alone." |

## The cause

The setting the owner means exists and did not fail: an owner's number of agents is kept (ct32,
sub2: the planning step is told "The owner asked for N agents", a plan with fewer is asked about
once more with the number said plainly, and one agent alone is fewer). It is read in three places,
and the number reached none of them:

1. **The task's goal.** The router reads the number out of the task's words. The task's words are
   the chat model's sentence for the owner's line, and that sentence left the sub-agents out. The
   tasks before it kept the number only because the chat model happened to copy it ("... use five
   subagents if available").
2. **The owner's lines in chat within ten minutes** (`Hive.askedAgents`), by the pattern
   `agentsAsked`: a verb, then the number, then the agents. The German verb for "use" was no verb of
   its list, and two German words ("for it, feel free") stood between the verb and the number.
3. **The task's own tools** (a town's builders): none here.

So the planning step was asked with no number of the owner's, its `one_agent` stood, and nothing
asked it again. The task's model knew of the four sub-agents (the line was among its events) and
could do nothing with it.

## The change

- **The owner's own words go with the task** (`QueuedTask.said`, `src/brain/tasks/queue.ts`). A
  task taken in chat keeps the lines it was made of: what that player wrote since the lines their
  last task was made of, within ten minutes, the last four lines, 800 characters at most
  (`Talker.saidFor`, `src/brain/talk/talker.ts`). A question back between two lines keeps both; a
  later task does not take the first task's line along; two tasks out of one turn have the same
  lines. A task from the team's board carries the line it was posted with. A task of the command
  line has none.
- **The router reads them** (`RouteContext.said`, `src/brain/router.ts`). Its message has the
  lines under the task ("The owner's own words in chat that this task was made of ..."), its
  instructions say that a number of agents named there counts as named in the task, with one
  example. The trace's `agent_task_added` has the words.
- **The rules read them too**, where no model is asked or its answer fails: `routeByRules(goal,
  why, said)` and the hive's own count (`Context.said`) take the latest line that names a number
  (`saidAgents` in `src/brain/spawn/planner.ts`) when the goal names none.
- **The pattern knows the line** (`agentsAsked`): the German verb for "use" in its forms, and up to
  two plain words between the verb and the number ("use 4 subagents for it, feel free" in German, "use
  up to 3 agents"). Still a number of agents to use: "use one of the 3 agents' chests", and in German
  "with 12 pearls from 3 agents" and "use the 4 diamonds", are none.

Not changed: the `take_task` tool and its description (the requests of an eval run and their
snapshot stay as they are), the planning step, and what the task's model is shown. The owner's
words are read for the number of agents and nothing else.

## Measured (the real router model, openai:gpt-6-luna)

`src/brain/router.series.ts` got twelve labelled tasks with the owner's own words (the game's case;
the same goal with no number said; a number in the first of two lines; a number changed twice; a
number of items, "several agents" in German, another agent named, beds per house: no number). Four runs of
the whole series, 220 tasks, 1.2 to 1.4 s a call:

| Run | Right | Wrong |
| --- | --- | --- |
| 1 | 219 | "Build a town here ... with 4 site managers." (in German) read as 4 agents (an old case) |
| 2 | 219 | "nah, rather 4 agents after all" (in German) read as 5 (a new case) |
| 3 | 220 | |
| 4 | 220 | |

The two that went wrong, and the game's case, 24 times each, against the instructions of before
(the file of the commit before) and of now:

| Case | Before | Now |
| --- | --- | --- |
| The game's case: the goal, and now the owner's line beside it | null 24 of 24 | 5 agents 24 of 24 |
| "... with 4 site managers." (wanted: null) | null 23 of 24 | null 21 of 24 |
| "take 2 agents for it" / "nah, rather 4 agents after all" (in German; wanted: 4) | | 4 in 24 of 24 |

The site managers' case wavered before this round too (one of 24; AGENTS.md's "205 of 205 in two
of three runs"); three of 24 is not told apart from that by these numbers.

## Tests

- `src/brain/talk/sub3.test.ts`, five tests on the scripted model and the fake body: the pattern
  (the owner's line, and what is no number of agents); the queue (kept on disk, clipped, newer
  words for the same task, none for a task of the command line); the rules and the router's
  message; the router asked with the words and its fallbacks (no answer, the budget spent); through
  the agent: four tasks out of chat (the game's line; two tasks out of one later line, without the
  first task's sub-agents; a task after a question back, with both lines), each with its words in
  the queue and at the router, and the routes' numbers 5, none, none, 3.
- `src/brain/spawn/spawn.test.ts`, one test: a root task whose goal names no number and whose words
  do is told "The owner asked for 5 agents for this task (you included): call plan_split before you
  start", and the planning step "The owner asked for 5 agents"; without the words, neither.
- The brain's unit suites (`src/brain/**`): 428 of 428. `npm run typecheck` clean. The OpenAI
  request snapshot is unchanged.
- `npm test`: 5052 of 5061 pass. Five fail, none of this round's, the same as before it: three of
  `src/supervisor` (Windows paths, on macOS), `lavaHandover10z` and `vines19f5`.

## Open

- Not played: no task was given in the game with this code; the owner's running agent is on the
  code of before until it is started again. The planning step was not asked anew with the game's
  case (sub2 measured that a plan of one agent is asked about again when a number was asked for).
- Four sub-agents and the agent itself are five, the most `BRAIN_MAX_AGENTS` allows in the game by
  default; an agent of another task in the game takes a place of them.
- Whether a split is worth it stays the planning step's: asked for, it is held to the number where
  the parts allow, and may still say why fewer (sub2).
- Only the number of agents is read out of the owner's words. Whatever else the chat model's
  sentence leaves out (a place, a material, an order of things) is not shown to the task's model;
  the line is among its events only while its task starts within the same stretch.
- An order (`order`) carries no words, and a task given on the command line or by the dashboard is
  its own words.
- The site managers' case of the router's series is not steady (above).
