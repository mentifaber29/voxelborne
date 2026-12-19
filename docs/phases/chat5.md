# Round chat5: an answer beside the running work

The owner, 2026-12-08, with Dieter building a house:

> but does the agent now just ignore a user while building? i mean, i write to him and he doesn't
> answer for a very long time, does he always finish his current program first before he answers
> and that's why he takes so long, especially when building? why can't i do something like that
> asynchronously or in parallel so that he can answer during a program too?

and, to the design that was put to them: "yes build both in. with the normal model and not somehow
the small one".

## The case

`runs/2026-12-08_agent_{Dieter,Leo,Sara}.jsonl`. A task has one conversation; a player's
line is put into it before the model's next turn. An owner's line cut a running program
(`body.interrupt`), so the next turn came at once. A tool that is no program was not cut (the
owner's lines, in German):

| The owner's line | The agent was in | Answered after |
| --- | --- | --- |
| "did you die or what?" (Dieter) | `run_program` | 2 s |
| "yo leo what's up" (Leo), three lines to Sara | `run_program` | 1 to 2 s |
| "come here bro" (Dieter) | `plan_split` (the planning step, 37 s) | 27 s |
| "what's up" (Dieter) | `wait_build` (600 s asked, 30 s left) | 32 s |
| "where are you" (Dieter) | `build_stop` (ran 272 s) | 41 s |

While a build runs the model sits in `wait_build` nearly all the time (five waits of 600 s in that
run): a line could wait ten minutes. And where the line did come through at once it cost the
running program, whatever it said: three lines of small talk cut three of Sara's programs.

## The change

**1. An answer beside the work** (`src/brain/talk/beside.ts`, `Brain.beside`, `Talker.beside`).

- When an owner's line (or a teammate's question) waits and a tool of the task runs, the task's
  watch (`TaskAgent`, every `pollMs`) starts one call of the task's own model: the task's request
  as it stands (system, tools, the conversation, so the provider's cached prefix is the task's),
  the tool call that runs answered `Still running (N s so far) ...`, calls of the same answer that
  have not started answered so too, then the message with the lines as a task's turn gets them
  (who may give what, the lines, the facts), under `besideIntro`.
- The talking tools it calls (`say`, `take_task`, `order`, `share_task`) are run, in order, up to
  the first other tool. An order or an urgent task sets the task aside by the ways of before.
- **It only talked** (or called no tool: a remark needs no answer): the work went on. The task's
  next turn gets a note (`besideNote`): the lines and what was done for them, nothing to answer
  again; for no tool, that nothing was said.
- **It called another tool**: that tool is not run. The model has to act, so what runs is ended
  early (`cutDue`: the program cut, a tool that waits woken, at every look of the watch until the
  task's next turn has the lines), and the next turn gets the lines as before with
  `besideActed` under them: what was said already, and which tool was called.
- **The call failed** (an error, no answer within 30 s, the loop stopped): the lines cut the work
  and go to the next turn, as before chat5.
- The task's conversation never holds the call. A turn that starts while a call beside the work
  is on its way waits for it (`TalkHandler.settle`), so the note is in that turn's news. The call's
  tokens count as the task's (`brain_beside` in the trace; `talk_beside` says how it ended:
  answered, silent, act, failed).
- A line that comes while the model is being asked waits for that answer, as before; when the
  answer's tool runs, the call beside it starts.
- `Director`: the worker that plays the milestone answers.

**2. A tool that waits can be woken** (`ToolHandler.wake`, class `Waker` in
`src/brain/toolHandler.ts`): `wait_build` (returns the status under "The wait ended early: ...
What you waited for goes on by itself."), the wait of `work_packages`, and `plan_district`'s waits
for a free district and for its planning. `wait_agents` already ended with the body's interrupt.
Woken by the cut above, and by `Brain.stop` (before, a stop waited the wait out).

**Where.** `TaskAgentOptions.answerBeside`, on for `npm run agent` (`cli.ts`; sub-agents get it as
their root, in a worker process too). Off for an eval run and every agent made without it: an
owner's line cuts the program and is read at the next turn, as before; the wake by a stop holds
everywhere.

## Measured (the real model, openai:gpt-6-luna; no agent in the game)

The build task's conversation rebuilt from Dieter's trace (after its compaction: 82 items, 64,000
input tokens, 22 tools), up to the `wait_build` that "what's up" waited behind, the player under
another name; eight lines beside it, one call each (the lines in German, and so the model's
answers):

| Line | First intro | The intro as it is |
| --- | --- | --- |
| "what's up" | say | say |
| "where are you and how far along is the house?" | say | say |
| "looks good already" | say | say |
| "come over here to me" | order come | order come |
| "give me your wooden pickaxe" | say (refused it) | order give |
| "after that get me 10 more iron ingots" | take_task | take_task |
| "stop the build right now" | say "I'm stopping it right away", no tool | build_stop (not run: the wait is woken) |
| "make the roof out of stone instead of wood please" | say "sure", no tool | build_stop (not run: the wait is woken) |

0.6 to 2.1 s a call. The first intro said only that no other tool runs in the call; the model
then promised and did nothing. The intro now says how to act there ("call the tool for it in this
same answer ... Saying you will do something does not do it").

## Tests

`src/brain/talk/beside.test.ts`, nine tests on the scripted model and the fake body: the waker;
a line during a program answered beside it (the request, the note, nothing cut, the tokens the
task's); a line the model has to act on; a call with no tool; a call that fails; a tool that
waits (answered beside it, woken to act, woken by a stop); the setting off; the loop's call
itself (nothing while no tool runs, calls not started); the notes' words.
`src/build/agentTools.test.ts`: `wait_build` woken.

`npm run typecheck` clean. `npm test`: 4,880 tests; the six that failed are the five of before the
round (three of `src/supervisor` that expect Windows paths, `lavaHandover10z`, `vines19f5`) and
`veinFloor13b`, a path test that passes alone and ran out of time with the machine's load at 38.

## Open

- Not watched in the game yet; the owner's running agents are on the code of before until they
  are started again. No agent in a worker process answered beside its work outside what the unit
  tests of the loop cover.
- A tool that works and does not wait cannot be ended early: `build_stop` (taking the helper
  blocks down), the planning step, `plan_town`. A line is answered beside it; one the model has to
  act on waits for the tool's end.
- A line that comes while the model is being asked waits for that answer (seconds; at most a long
  answer's time).
- The act cases of the measurement said nothing before they acted: the owner reads the answer
  from the task's next turn, a few seconds later.
- A talking tool that fails beside the work (a give of items it does not carry) is in the note
  only; the task reads it at its next turn.
- The call beside the work reads the whole conversation again. With the provider's cache that is
  the price of cached tokens; a provider or a moment without the cache pays it in full.
- A stranger's line does not start a call: it waits for the next turn, as it never cut a program.
