# Round sub4: the owner's lines to a running task are read by the router's model

The owner, 2026-12-08, after sub3 and a start of the agent:

> but he still refuses it now, even after a restart

## The case

The run (`runs/2026-12-08_agent_Dieter.jsonl`), on sub3's code (the agent's container had
it):

| At (s) | What |
| --- | --- |
| 0 | The task of before the start is taken up again: "Obtain and give you a complete set of diamond armor and diamond tools." It was queued before sub3, so it has no words of the owner's. |
| 32 | The owner, to the running task, in German: "use 4 more subagents to farm diamonds in parallel, which is faster" |
| 37 | The call beside the work (chat5), in German: "All right, I'll check the split." The task's model calls `plan_split`. |
| 44 | The planning step's request has no "The owner asked for ..." in its pool line. Its answer: `one_agent` (a sub-agent joins at the world spawn with nothing; the parent stands beside the ore). |
| 46 | Dieter, in German: "No helpers available, so on in my own tunnel." |

## The cause

sub3 carried the owner's words to the router for a task **taken** in chat. A line to a task that
**runs** goes another way: the hive reads the owner's lines of the last ten minutes when the
planning step is asked (`Hive.askedAgents`), and reads them with the pattern `agentsAsked` only.
The pattern wants the number directly before the agents: "4 **weitere** subagenten" is none to it.
So the planning step was asked with no number, its one agent stood, and nothing asked again: the
same end as before sub3, by the second of the two holes sub3's record names. A wider pattern would
have been the next line that does not fit.

## The change

- **The router's model reads the lines** (`Hive.readAsked`, `src/brain/spawn/hive.ts`). Before a
  planning step, when the task's owner wrote in chat since the last one, the hive asks the task
  router once more: the task, the words it was made of, and what the owner wrote since (their
  lines of the last ten minutes, six at most; never a stranger's or an agent's). Its number is the
  owner's for the planning step: told in the pool line, held by ct32 and sub2. Lines the model
  read are not read by the pattern again (a line it found no number in has none); lines after
  them, and every line where there is no router or it could not be asked, are the pattern's as
  before. The trace has `spawn_asked` (the lines, the number, the model's reason).
- **The router's message and instructions** (`RouteContext.since`, `src/brain/router.ts`): "What
  the owner wrote in chat since, while the task is worked on", under the task; a number of agents
  to use for this work counts, the latest where they differ, "4 more sub-agents" are the others;
  a line about something else changes nothing. One example.
- **The pattern** knows "N more / additional / extra / other" agents, in German and in English,
  as the others, as sub-agents are (4 more: 5). It is the fallback now.

An eval run has no router's model unless `BRAIN_ROUTER=model`: the pattern reads the lines there,
as before.

## Measured (the real models, openai:gpt-6-luna; no agent in the game)

**The router.** `src/brain/router.series.ts` got eight labelled tasks with lines written since
(the game's line; "3 more sub-agents"; "feel free to put three more helpers on it" in German after a question; a
number changed against the task's own words; the task's own number kept under a line about
something else; and three with lines about something else: items for another agent, "4 zombies").
Three runs of the whole series, 228 tasks, 1.5 s a call: 228 of 228 each time (sub3's four runs:
220, 220, 219, 219 of 220).

**The planning step.** The recorded request of 44 s replayed to the planning model with the
number in its pool line ("The owner asked for 5 agents ..."), three times, the player's name
replaced:

| Run | First answer | Asked again (sub2) | Carried out |
| --- | --- | --- | --- |
| 1 | one agent | a split | 4 sub-agents: the parent mines 6, each sub-agent 7 in a branch of its own, two of them food and spare tools first |
| 2 | one agent | a split | 4 sub-agents, the same shape |
| 3 | one agent | a split | 4 sub-agents: two mine 11 each, one brings food, one tools |

So the first answer stays what it was in the game, and the owner's number turns it at the second
ask every time. Each sub-agent starts at the world spawn with nothing and makes its own iron
pickaxe first (20 to 45 minutes a part by the plans' own estimates).

## Tests

- `src/brain/spawn/spawn.test.ts`, "sub4: ...": a line the pattern does not know ("feel free to put
  a few more people on it, four of them", in German), read by a router's stand-in: one call with the owner's
  line and not a stranger's, and the planning step is told 5 agents; a router that finds no number
  in a line the pattern would read ("sara said she would use 3 agents ..."): none; no router: the
  pattern reads the game's line, 5.
- `src/brain/talk/sub3.test.ts`: the pattern ("use 4 more subagents ..." in German: 5, "use 2 more
  agents": 3, "take 3 other bots along too" in German: 4) and the router's message with the lines since.
- The brain's unit suites (`src/brain/**`): 429 of 429. `npm run typecheck` clean. The OpenAI
  request snapshot is unchanged. `npm test`: 5054 of 5062 pass; four fail, none
  of this round's and all known: three of `src/supervisor` (Windows paths, on macOS) and
  `lavaHandover10z`.

## Open

- Not played with this code. The owner's running agent is on sub3's code until it is started
  again.
- The number is read when the planning step is asked, which the task's model does by itself when
  its owner asks for helpers (it did in both games). A line that asks for agents and is not
  followed by `plan_split` starts none; the task's first context names the number only when it
  was known at the task's start.
- "4 weitere" is read as five agents in all, whoever works already: with sub-agents at work the
  count of those to start is the pool's, not "four more than now".
- Sub-agents start at the world spawn with nothing. For a task deep underground each pays the
  way down and its own tools; the planning step's first answer said so, and with the owner's word
  the split is carried out all the same. Whether it is faster was not measured.
- One more short model call (about 1.5 s) before a planning step whenever the owner wrote in the
  ten minutes before it.
