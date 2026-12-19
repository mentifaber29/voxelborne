# cancel1: an owner calls a task off in the game's chat

## 1. The case

The owner's question of 2026-12-11, while testing Toby: can a bot be told in chat to cancel a task, or only with the CLI
or the dashboard? Only those: `npm run agent -- --cancel` and the dashboard's queue call `TaskQueue.cancel`. In chat an
owner had `take_task` and `order` (come, follow, wait, give). "Stop" was `order wait`, which halts coming and following,
and `requestOrder` told the model "you go on with your task". A task waiting in the queue could not be reached at all.
For the task being worked on the model had only `finish` with `success: false`, which ends it as given up ("I gave up on
...") and was meant for a goal that cannot be reached. The owner: "Yes, build it".

## 2. The change

- `src/brain/talk/tools.ts`: the tool `cancel_task` (`player`, `task`: the id from the queue in the facts, or null for the
  task being worked on). It is a talking tool (`TALK_TOOL_NAMES`), so it runs in a task's context, in a chat turn while
  waiting and in the call beside the work (chat5).
- `src/brain/talk/talker.ts`: `Talker.cancel`. Owners only (`refusal(..., "order")`: a teammate and a stranger are
  refused), and in a chat turn only for the player it answers. The owner hears the code line "Cancelled: `<goal>`." in the
  agent's voice, and nothing else is said: a cancelled task gets no report (`TaskAgent` reports finished, gave_up, limit
  and error only). It is offered only to an agent that has owners, named or everyone (`ownTools`), so an eval run with no
  owner keeps its tools and requests as before (the request snapshot is unchanged).
- `src/brain/agent.ts`: `TaskAgent.cancelTask` takes the queue's cancel as `--cancel` and the dashboard do. A task that
  is running is stopped by the task's watch within `pollMs` (half a second); a waiting one never starts. `which` is the
  id, or the number in the queue as the facts show it (the open tasks, not `--list`'s numbers). The error lines name the
  queue. The trace gets `agent_task_cancel_said`.
- `src/brain/talk/desk.ts`: `CODE_LINE` knows "Cancelled: ", so a teammate that hears the ack does not answer it.
- Model-facing text, measured in section 3:
  - The prompt's chat rules get one line: "An owner who calls a task off (cancel it, forget it, not needed any more):
    cancel_task. Wait or stop only halt coming and following." (9,133 tokens, the team's prompt 9,353.)
  - The intro of the heard lines, in a task's next turn and beside the work, names cancel_task where it is offered
    (`CALL_OFF` in `beside.ts`): "a task an owner calls off, the one you work on or one waiting in your queue (its id is
    in the facts), is cancel_task: saying you will not do it leaves it in the queue". The task's intro said only "Answer
    with say ...; then go on with your task", and the beside intro named only take_task and order.

## 3. Measured

`src/brain/talk/cancel1.series.ts` asks the real model (gpt-6-luna) at the place of a `TaskAgent` as `npm run agent`
runs it, on a fake body. Owner Ada, bot Toby, "Collect 20 oak logs." running and "Craft a stone sword." waiting, both
Ada's. Ada's line comes while a program runs. Two modes: task (the line cuts the program and the task's next turn reads
it; an answer of words alone is carried out and the next turn asked too, up to three answers, as the task would go on)
and beside (the call beside the work). Fourteen lines, in German and in English: six that call off the running task (in
German "Toby, abort the task." and "forget the wood thing, Toby"; in English "never mind the logs, Toby"; ...), two the
waiting sword ("Toby, you don't need to make the sword any more" in German, "Toby cancel the stone sword, I found one" in
English) and six that must not cancel anything, all in German ("wait here a moment", "come over here", "how far along
are you", "do the sword first, then go on with the wood", "give me your stone pickaxe", "take your time, no stress").
Arm before: the request without cancel_task, its prompt line and its intro words.

The way to the final words:

- First answer only, task mode, the task's intro as before: running 5 of 5, waiting 0 of 2: the model said "I'm not
  making a sword" (in German) and did nothing. Beside, with its intro naming cancel_task: waiting 6 of 6, task mode 0 of 6.
- The task's intro with cancel_task named: waiting 6 of 6 in task mode, with the next turns asked (three times the model
  said it would cancel and did so in its next turn).
- Full runs with the first words (twice, two answers per line, mode and arm): running 24 of 24 per run, waiting 3 and
  2 of 4 per mode.
- The waiting lines alone, six answers each: those words 8 of 12 (task) and 6 of 12 (beside); the final words (the
  queue and "saying you will not do it leaves it in the queue") 9 of 12 and 12 of 12; with a hint on the facts' queue
  line too 8 of 12 and 10 of 12, not kept.

The final words, three full runs (336 answers):

| Arm | Mode | Running task called off | Waiting task called off | Lines kept (no cancel) |
| --- | --- | --- | --- | --- |
| cancel1 | task | 36 of 36 | 10 of 12 | 36 of 36 |
| cancel1 | beside | 35 of 36 (once take_task) | 9 of 12 (say only) | 36 of 36 |
| before | task | 0 of 36: finish false 28 times, run_program 7, order wait 1 | 0 of 12: run_program | 36 of 36 |
| before | beside | 0 of 36: say only 21, order wait 9, finish false 5, take_task 1 | 0 of 12: say only | 36 of 36 |

No line that should keep a task cancelled one, in 144 answers. The lines kept did the same in both arms ("wait here a
moment" order wait 10 of 12, "come over here" order come, "do the sword first" take_task beside the work): the round
changes nothing there. A first answer alone had looked as if the task's new intro made "wait" and "come here" orders;
with the next turns asked they were orders before too.

Unit tests: `src/brain/talk/cancel1.test.ts` (6: the running task called off in its own context and beside the work,
the owner told once and no report; a waiting task by its id never starts; a stranger refused, null with no task and an
unknown id answered with the queue; no cancel_task without an owner; the code line), and the talk tests that name the
tools or the intros (team, voice, addressee, own1, talk, listen, hits, beside): 123 of 123. `npm test` 5304 of 5312: the
three supervisor tests (red on HEAD) and 10z's timing beside the rest (green alone).

In the game (the owner's "Yes, try it in the game"; `npm run up` with this round's code, pool server 1, Toby, trace
`runs/2026-12-11_agent_Toby.jsonl`). Toby worked on "Collect 32 birch logs." (`--goal`, urgent) with "Craft a
stone sword." waiting; a second player, Probe (a plain bot of the scratchpad, an owner as every player is with no
`BRAIN_OWNERS`), wrote in public chat, in German (its lines and Toby's answers, also in German, are given here in
English):

- "Toby, you don't need to make the sword any more, I've already got one": the call beside the running program called
  cancel_task with the sword's id 2.3 s after the line was heard; the program went on; Probe was whispered "Got it, the
  stone sword won't be made any more." (the ack in Toby's voice).
- "forget the wood thing, Toby, we don't need it after all": beside the work again, cancel_task with null 1.2 s after
  the line; the task's watch stopped the loop 0.3 s later (`agent_task_interrupt` cancelled, the program interrupted),
  the task ended as cancelled after 32 s and 5 model calls, Toby went idle, and Probe was whispered "Yep, collecting the
  32 birch logs is called off." No report of a give-up followed. `--list`: both cancelled by Probe.

On the way: the agent of the run before was killed by the stop (exit 137) and left server 1's lock behind; the new
agent's container refused it as held (pid 171 in a container of the same hostname, `holderState`). The lock was moved
aside by hand (renamed with the suffix `.stale-cancel1`); mended in boxlock1 (pid 171 was a thread's id there).

## 4. Open

- A waiting task is called off about four times in five (19 of 24); the miss says it will not do it and works on, so
  the task stays in the queue and starts later. "you don't need to make the sword any more" is the weaker line, in task
  mode. Beside the work a say alone is followed by the task's next turn with a note of it, which was not asked.
- Not tried in the game with a person. Not measured: a chat turn while the agent waits for an order to end (a task set
  aside), a team's board task cancelled in a member's queue while it waits (the queue's cancel as `--cancel` does it).
- "Stop" stays `order wait`, as the owner's quick order was defined; an owner who means the task has to say so.
