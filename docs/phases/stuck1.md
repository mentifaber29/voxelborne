# Round stuck1: the stuck check, in three stages

The owner on 2026-12-08, with lim1 (no limit of turns or time on an owner's task): "a finished good agent should
recognise by itself when, for example, it's stuck somewhere and can't get any further, and then act accordingly, like
an independent bot". The same day, the caution: it must not end hard work in which the agent "really sort of hangs
sometimes but then finds a solution after all", the whole runs to the dragon, or obsidian that has to be dug by hand;
what could be looked for is "when the bot does exactly the same thing several times in a row ... that this is
recognised and the current program then simply gets cancelled, or rather an llm call then decides what happens". The
proposal that followed was three stages, none of which ends anything, looked at on existing traces before it is
armed. On 2026-12-09: "then build in the check with the three stages for agents now".

## The cases

- **The model's calls.** The beach village's leader (`runs/2026-12-08_agent_Dieter.jsonl`): in the pit at
  the shore, turns 56 to 62, walk after walk "unreachable ... no path from (150.3, 57.2, 41.5)"; turns 256 to 272, a
  dozen walks "stuck ... no progress for 12 s" on the same few blocks. Each time the model changed a number and
  tried again. In the cloud's runs the same picture where a run died or ran out of time: `mc.equip` at its time
  limit four times under the water's surface, three `mc.bridge` "no lava gap" toward three targets a block apart.
- **The body alone.** Dieter's hole (the same trace from 6166 s; hole1): `dig_out` and `clean_up` took turns 118 and
  108 times in 45 minutes with no model in the circle. In the cloud: a crafting table "not fetched" six times in
  three minutes, a spawner walked at through cobwebs six times in 13 s, a clean-up cut nine times in five minutes.

## What counts, read off the traces

(Corrected in [stuck2](stuck2.md): the two batches hold 97 whole runs, so "the other 100" below is 94; six further
traces under `runs/cloud` were counted in. stuck2 also took stage 1's paragraph out and moved the second look to the
third failure, after both were asked of the real model.)

The traces at hand on 2026-12-09: 103 whole runs of 2026-12-08 in the cloud (`runs/cloud/benny1`, `clara1`; three
reached the dragon's death: benny1-19, clara1-02, clara1-23) and the beach village's three agents.

"The same action several times in a row" is no sign by itself. In the three runs that killed the dragon the same
program ran three or more times in a row seven times, each time cut by a reflex (a ghast's fireball in
`mc.pearlHunt`, `show_to_dragon` in a wait) and rightly run again; `wait_build` is called again and again while a
build goes on. And where an agent hangs, the very same program is rare: one hit in the beach village, two in the
cloud's runs.

What held, tried as rules over the traces before any code:

| Rule (3 of the last 8 calls) | the three to the dragon | the beach village's leader | the other 100 runs |
| --- | --- | --- | --- |
| the same program, the same result, nothing changed | 0 | 1 | 2 runs |
| a failure of the same kind (status, error code, failing action), the same inventory, within 6 blocks | 0 | 7 calls | 10 runs |
| the same without the inventory | 0 | 9 calls | 21 runs |

The second is the rule. A failure after which something is different (an item more, another place) is work that
moves; a call that ended well is never counted, so waiting and looking never are; an interrupted call is no round.

For the body: a chore that begins six times in five minutes **for the same reason** (its own first words, the
numbers out). Without the reason the early gear made piece by piece counts (clara1-24: a pickaxe, a shield, an iron
pickaxe, a bucket, six starts in five minutes); with it the three runs to the dragon have none (their most: four
starts), Dieter's two chores are found, and the cloud has the three named above.

## The change

One switch, `BRAIN_STUCK` (`src/core/stuck.ts`): `on`, `watch` (the findings go into the trace, nothing else), `off`.
`npm run agent` and its worker processes: `on`. An eval run: `watch`, so what is measured there stays the agent of
before. A process that never read it: off.

1. **The hint** (`src/brain/stuck.ts`, `Brain.stuckNote` in `loop.ts`). Each call that ended is told to the task's
   `StuckWatch` with what failed (`failureOf`, read from the result's text) and the bot's place and inventory. The
   third failure of a kind among the last 8 calls with nothing changed: the call's result ends with `stuckHint`:
   what code saw, in the error's own words, that the same call will most likely end the same, and that slow work
   which gets somewhere is the case to go on in (a longer `timeout_seconds`). Once in 8 calls for a kind.
2. **The second look** (`src/brain/stuckAdvice.ts`, `Brain.secondLook`). The fifth such failure among the last 8:
   one call of the task's model with its own instructions (`STUCK_SYSTEM`) and one message: the goal, the step, the
   last calls with what each came to, the situation. It answers the tool `advise`: `go_on`, `other_way`, `ask_owner`
   (offered only when the agent has `say`), `leave_step`, with a reason and three sentences of advice. Code passes
   the advice on at the end of the call's result, named as a second call of the model and not the owner; `go_on` is
   said to nobody and quiets that kind of failure for 16 calls. No answer within 45 s, or none that can be read:
   the hint once more. The call is counted in the task's usage and stands under the owner's budget; with the budget
   reached it is not made.
3. **A chore that circles** (`src/body/reactionLoop.ts`; `Reflexes.noteLoop`, `choreHeld`). Each start of a chore
   that has a gate in the tick (`WARDEN_CHORES`) is told to the bot's `ReactionLoops`. Six starts in five minutes
   for the same reason within 16 blocks: the chore does not begin again for 10 minutes or until the bot is 32 blocks
   from the place. The run under way is never cut. Said once as the event `loop_hold`, which the model reads in its
   next result and a chat turn among what happened lately.

`src/brain/stuckReplay.ts` runs the same classes over a trace's `brain_tool` and `reaction_start` records.

## Measured

On the traces (`npx tsx src/brain/stuckReplay.ts ...`, the code as committed):

| Traces | hints | second looks | chores found circling |
| --- | --- | --- | --- |
| benny1-19, clara1-02, clara1-23 (the dragon killed) | 0 | 0 | 0 |
| the other 100 runs in the cloud | 10, in 10 runs | 1 | 3, in 2 runs |
| the beach village's leader | 3 (turns 58, 258, 271) | 0 | from 6449 s on, 283 s into the circle |
| its two builders | 0 | 0 | 0 |

The ten runs with a hint: six died, two ran out of time, one gave up, one ended in an agent error. In the replay
the circle goes on after it is found (30 findings in Dieter's trace); in the agent the first one holds the chore.

On a test server (`src/body/reactionLoop.itest.ts`): the bot in a closed pocket under 6 blocks of dirt with no
pickaxe and nothing to make one of; `dig_out` climbs it out in 25 s; the test lays the block again and sets it back,
six times, then a seventh.

| Arm | climbs begun | the seventh, within 30 s | said | at the end |
| --- | --- | --- | --- | --- |
| `BRAIN_STUCK=watch` (the line) | 7 | begins | nothing | climbing |
| `BRAIN_STUCK=on` | 6 | does not begin | "dig_out began 6 times in 2 min round (8701, 151, 8701) for the same reason (below ground with no pickaxe and nothing to make one ..." once | in the pocket |

## Tests

- `src/brain/stuck.test.ts` (13): `failureOf` on the traces' kinds of results; the watch (the third and the fifth
  failure, once in a window, quiet after "go on"; nothing when an item or the place changed, for other kinds, for
  calls that ended well); the hint's words; the second look's message, tool, answer and note; the setting; and in
  the loop with a scripted model and a fake body: the hint in the third result, none for programs cut from outside
  or with an item more each time, the second look as its own request with its advice in the fifth result and its
  call counted, "go on" said to nobody, no answer leaving the hint, watch and off saying nothing.
- `src/body/reactionLoop.test.ts` (5): the reason's key; Dieter's two chores found at their sixth start and held;
  a hold's end by time and by place; no finding for other reasons, other places, a slow pace; the words.
- `src/body/reactionLoop.itest.ts` (2), on a test server of its own: the table above.
- `npx tsc --noEmit -p .` clean. `npm test`: 5115 tests, 5106 pass, 5 fail: the three of
  `src/supervisor` (Windows paths) and `lavaHandover10z`, as before the round, and one of `pathBudget.test.ts` that
  measures 50 ms windows and passes alone (three of three).
- Found by `src/brain/spawn/spawn.test.ts` on the way: a first version awaited the check after every call, and that
  one tick more, with the check off too, changed the order in which a parent's wait and its sub-agent's end met
  ("a re-plan": the parent's finish came a turn early). The loop now awaits only a second look; every other turn
  runs tick for tick as before.
- The request snapshot (`llm/openaiRequests.snapshot.json`) is unchanged: the working model has no new tool, and
  the system prompt no new line.

## Open

- No run with a model. What the working model does with the hint, and what the second look advises on a real
  case, is not seen yet; both are model-facing text.
- It is a narrow net: it speaks in 10 of the 100 runs that did not reach their goal. It does not see an agent that
  circles with calls that end well, a build that stands still behind `wait_build` (the build's own code circled in
  the beach village: twenty walks to a buried chest, store1), a chore outside `WARDEN_CHORES`, or two reactions
  that are no chores taking turns.
- The numbers (3 and 5 of 8, 6 blocks; 6 in 5 minutes, 16 blocks, 10 minutes) are read off one day's runs.
- A chore held is held by its name, for every reason. The holds are the process's memory.
- With no task running nobody is told in chat that a chore was held.
- An eval run only watches. Whether the whole runs should be armed is the owner's decision once the traces of
  runs with `brain_stuck` lines are there.
