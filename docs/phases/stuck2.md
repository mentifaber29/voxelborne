# stuck2: the stuck check asked of the real model; the code's own paragraph goes, the second look moves to the third failure

Follows [stuck1](stuck1.md). 2026-12-09.

## The question

stuck1 was measured on traces and on a test server, with no model. Its two model-facing texts were open: the
paragraph code appended to the third failing call's result (`stuckHint`, stage 1) and the second look (`STUCK_SYSTEM`,
the `advise` tool, `adviceNote`; stage 2 at the fifth failure). The owner's go: one small run with a model that only
reports.

## The measurement

`src/brain/stuck.series.ts` as of commit `545b7d70`, written and run by a sub-agent that changed nothing else. No game
server. 40 calls of `gpt-6-luna` (the working model of the cloud runs, reasoning effort the model's default), none
failed; about 1.43 M input tokens (50 k of them cached: the calls ran side by side) and 12.3 k output. The raw answers
are kept outside the repository (`~/.cache/voxelborne/stuck-series/answers.jsonl`, `answers2.jsonl`).

The places are the ones where the replay finds stuck1's check speaking in the whole runs of 2026-12-08
(`runs/cloud/benny1`, `clara1`): eval runs with no owner.

### Part A: the second look (12 calls)

Six places, two answers each. At five the ask was made at the third failure (`askAt` set to 3: what stuck2 now
does); benny1-13-r3 turn 96 was stuck1's own second look at 5 of 8.

- The API took the strict `advise` tool; all 12 answers could be read. 2.0 to 2.6 k input tokens, 1.6 to 8.5 s a call.
- All 12 said `other_way`. No `go_on`, no `leave_step`. No answer named an `mc` function that does not exist.
- Read against what each run did next: about 9 of 12 concrete and true to the place, about 2 vague or what the run
  did anyway. That reading is the sub-agent's; checked on the raw answers afterwards were the verdicts and part B's
  counts, not the reading.

| Place (failure) | The advice, in short | What the run did |
| --- | --- | --- |
| benny1-09-r2, 25 (`pillar` out of blocks on a perch, walks refused at a cave) | gather food on the surface, take dirt or cobblestone, a staircase round the cave instead of the same goTo or pillar | walked again (refused), dug itself down, `gatherFood` five turns later |
| benny1-18-r2, 183 (Nether, `goTo` "no move from here", lava 1.4 off) | look at the blocks beside, dig a level way out through the netherrack, keep off the lava named by its place (answer 2: vague, "go to a reachable opening") | `boatDown` failed, one block mined, `goTo` failed again, then `pillar(-14)` straight down into lava (health 3.4) |
| benny1-24-r2, 107 (`cannot_place` at the top of a pillar; inventory full) | go down to the crafting table left below and free an inventory slot: the cause the run did not name for seven turns ("dropping" is no `mc` action) | swapped stone for dirt, `stripMine`, slept; a chest for the surplus at turn 114 |
| clara1-04-r3, 88 (Nether, `goTo` "no progress" on soul sand) | clear the soul sand, then cut a descending stair toward the fortress bricks in sight | mined the soul sand, then four more stuck `goTo` |
| clara1-13, 80 (`bridge`: no lava gap, three times) | stop the bridge, back to the warped forest and `mc.pearlHunt()` with a long time limit | the same, of itself |
| benny1-13-r3, 96 (`equip` at its time limit four times, under water) | a door for air, up and round the bubble column, the leggings once dry | gave up (held), then the air reflexes cut every program |

No place was slow work that gets somewhere, so whether the second look says `go_on` when it should is not measured.

### Part B: the paragraph of code (28 calls)

Five places; the working model's conversation rebuilt from the trace up to the result that would carry the
paragraph (the run's own system prompt and first message, today's tool definitions, no reasoning items: a trace has
none), and the model asked for its next answer three times (the last place: twice) without and with it.

| Next answer | without | with the paragraph |
| --- | --- | --- |
| another way | 14 of 14 | 10 of 14 |
| the very same call again | 0 | 1 (benny1-09: `mc.pillar(8)` once more) |
| a look round first (`observe`) | 0 | 2 (one place) |
| the task given up (`finish`, no success) | 0 | 1 (benny1-03) |

At the third failure the model has moved on by itself; so had the runs, at 5 of 5 places. The paragraph came where
nothing was left for it to do, and the three answers it may have caused are no gain: a repeat, a turn spent on a look
the result already held, and a give-up, which under `npm run agent` would be the end of an owner's task. Each is one
or two answers and can be chance. With two or three answers an arm nothing here is firm; what it supports is "no
use seen", not "harm shown".

Its words, for the record: "give it what it needs (a longer timeout_seconds) and go on" fits a time limit only and
stood under `cannot_place` and `missing_item` too; "look at why it fails (... mc.observe ...)" drew the `observe`
tool; "The same call again will most likely end the same" with "nothing changed" stood before the one give-up.

## The change

- `stuckHint` is gone: code says nothing of its own.
- The second look is asked at the third failure of a kind among the last eight calls with nothing changed
  (`STUCK_RULES.askAt` 3; `hintAt` is gone), where the paragraph stood. At most once in eight calls for a kind of
  failure, and not for sixteen after a `go_on`, as before.
- A second look that gives no answer (the call failed, no `advise` call, 45 s over) says nothing; stuck1 said its
  paragraph then. With the owner's budget spent no call is made. Both are in the trace (`brain_stuck` with `said`
  null and the error).
- `brain_stuck` has no `stage` any more: every finding is a second look (in `watch` mode: where one would be asked).
- `STUCK_SYSTEM`, the `advise` tool, `stuckMessage` and `adviceNote` are as they were measured, word for word.
- The body's part (`src/body/reactionLoop.ts`) is untouched.
- `src/brain/stuck.series.ts`: part A with the rules as they are now; part B asks one second look and compares the
  working model's next answer without and with its note (run after the change: the section before "Open").

What it costs: about 2,500 input tokens and 2 to 9 s a finding, in the turn of the third failure. On the traces
below that is one call in each of ten runs and three in the beach village's leader.

## Measured again on the traces

`npx tsx src/brain/stuckReplay.ts`, the code as it is now:

| Traces | Second looks | Chores held |
| --- | --- | --- |
| the three runs to the dragon's death (benny1-19, clara1-02, clara1-23) | 0 | 0 |
| the other 94 whole runs of the two batches | 10, in 10 runs | 3, in 2 runs |
| the six other traces under `runs/cloud` (m1, sd1, t1) | 0 | 0 |
| the beach village's leader | 3 (turns 58, 258, 271) | the hole found (30 findings in a replay, which holds nothing) |
| its two builders | 0 | 0 |

The second looks fall on the turns where stuck1's paragraph fell: the same rule, one stage earlier.

**A count corrected.** stuck1's record, its commit and AGENTS.md said "103 whole runs" and "10 of the other 100".
The two batches hold 97 whole runs (`run-01.jsonl` under `benny1` and `clara1`), three of them to the dragon's death:
10 of the other **94**. The six further traces under `runs/cloud` are checks of the cloud runs themselves (five of
them with no model call) and were counted in. The findings are the same.

## Tests

- `src/brain/stuck.test.ts`, 11 tests: the watch (a finding at the third failure, the next a window later, none
  after "go on" for two windows, none when something changed), the second look's message, tool, answer and note, and
  in the loop: the third failing walk asks, the advice ends that result and nothing of code's own stands anywhere;
  "go on", an answer with no `advise` call and a spent budget say nothing; watch and off.
- `npx tsc --noEmit -p .` clean. `npm test`: 5113 tests, 5105 pass, 4 fail: the three of
  `src/supervisor` (Windows paths) and `lavaHandover10z`, as before stuck1.
- The series' dry run (`STUCK_DRY=1`) finds all eleven places with the new rules.
- No server test: the body's part did not change.

## The note asked of the working model (the series' part B as it now stands, run afterwards)

`STUCK_PART=B npx tsx src/brain/stuck.series.ts` with the code of this round, the owner's go: 33 calls of
`gpt-6-luna`, none failed, 1.42 M input tokens (90 k cached) and 7 k output. At the five places of part B one second
look was asked (five more answers, all `other_way`) and the working model's next answer was asked three times (the
last place twice) without the note and with it. The raw answers: `~/.cache/voxelborne/stuck-series/answers-note.jsonl`.

| Next answer | without | with the advice's note |
| --- | --- | --- |
| does what the advice names first | (no advice) | 8 of 14 |
| the failing action again | 2 of 14 (benny1-09: `mc.pillar` twice more) | 0 |
| a look first (`observe`, `blockAt`, `nearestLand`) | 4 of 14 | 3 of 14 |
| the task given up | 0 | 0 |

| Place | The advice | Without the note | With it |
| --- | --- | --- | --- |
| benny1-03, 25 (table placed into its own body, under water) | stop placing there; tunnel out by the iron ore at a named place, a door for air | `breathe`; mines iron ore; looks at four blocks | looks for land; `breathe` and a walk up; mines the ore named |
| benny1-09-r2, 25 (`pillar` out of blocks) | stop the pillar and the cave; `mc.gatherFood()` while it is day | `pillar(-8)`; `pillar(12)`; mines a block | `gatherFood` twice; `observe` |
| clara1-24-r2, 12 (crafting from the water) | onto the dry bank near a named block first, then craft | three walks to land (one to grass, two far off) | three walks to the bank beside the named block, one with the craft after it |
| benny1-22, 33 (`attack`: no skeleton in sight) | stop the attacks; "clear space by dropping expendable cobblestone", then to the lava lake | walk to the exit; `exploreCave`; `observe` | walk to the exit twice; **a loop of `mc.drop(...)`**, a function the library does not have |
| clara1-04-r3, 88 (`goTo` stuck on soul sand) | map a descending way with `blockAt`, mine a stair toward the bricks | `observe` twice | the `blockAt` map; `observe` |

What it shows, as weakly as before (two or three answers an arm, one model, no game played):

- The note is read and mostly acted on: 8 of 14 answers begin with what the advice names, and where the model
  without it went on with the failing action (benny1-09), with it it did not.
- No give-up and no repeat after the note; stuck1's paragraph had one of each in as many answers.
- **A fault found.** The second look does not know what the agent can do: its instructions name seven `mc`
  functions and "...". It advised "dropping" items at two places (benny1-24 in part A, benny1-22 here); a program
  cannot drop an item (the body does that itself), and once the working model wrote `mc.drop(...)` after it. Not
  mended in this round: the instructions are model-facing text and a change of them wants its own measurement.

## Open

- The second look advises things a program cannot do (dropping items): see above. Mended in [stuck3](stuck3.md):
  it is given the names of the `mc` functions.
- What the working model does with the advice is measured on its next answer only, not on how a game goes on. The
  second look's quality is a reader's judgement of seventeen answers.
- No place of slow work that gets somewhere was asked: `go_on` is untried with a model.
- The real circles in those runs often begin a few turns after the finding, when the other way fails too
  (clara1-04-r3, turns 91 to 96), and by then the inventory differs by a block, so the rule finds nothing there. The
  rule was not widened: no data says how without touching the runs that reached their goal.
- Everything measured is one model (`gpt-6-luna`) on one day's runs.
- An eval run still only watches.
