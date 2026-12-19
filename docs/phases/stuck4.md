# stuck4: for `npm run agent` the model's part of the stuck check only watches; the body's part acts

Follows [stuck3](stuck3.md). 2026-12-09.

## The owner's word

After stuck2 and stuck3: "My old behaviour already covered the model getting stuck; what do I gain here? I only see
potentially new behaviour whose effects I cannot see now."

That holds for the model's part, and the series say so themselves:

- at the third failure of a kind the working model took another way by itself in 12 to 14 of 14 answers (stuck2,
  both runs of part B's arm without a note);
- the check speaks seldom: once in each of 10 of the 94 whole runs that did not reach the dragon's death, three
  times in the beach village's leader;
- the advice is followed (8 of 14 next answers begin with it), and nothing shows that a game goes better for it:
  only the next answer was asked, no game was played. An advice that is wrong is followed as well (a `digDown`
  in the Nether, stuck3).

The body's part is another matter. A chore that circles with no model in it (the climb out and the clean-up, 118
times in 45 minutes in the beach village) is held by nothing else; what the hold does is code, measured on a server,
and it gives a model no advice, only an event that says the chore waits.

## The change

`BRAIN_STUCK` has a fourth value, `body`, and it is the default of `npm run agent` and its worker processes:

| Value | The model's part (the second look) | The body's part (a circling chore held) |
| --- | --- | --- |
| `on` | acts | acts |
| `body` (default of `npm run agent`) | only writes `brain_stuck` to the trace | acts |
| `watch` (default of an eval run) | only writes to the trace | only writes `reaction_loop` to the trace |
| `off` | nothing | nothing |

`src/core/stuck.ts`: `stuckModel()` and `stuckBody()` say what each part does; the loop asks the first, the reflexes
the second. With `body` no call is made beside a task and no result gets a word more: the working model's
conversation is as before stuck1. The trace's `brain_stuck` records (turn, kind of failure, count) say where a
second look would have been asked, so that runs of the owner's own can show what it would be worth;
`npx tsx src/brain/stuckReplay.ts <trace>` lists the same from any trace. `BRAIN_STUCK=on` arms the model's part.

An eval run is as it was (`watch`).

## Tests

- `src/brain/stuck.test.ts`, 12 tests: the setting's values and what each part does with each; in the loop, `body`
  like `watch`: the model reads nothing, no call is made, the trace has the finding.
- `src/body/reactionLoop.itest.ts` on a test server made for it, the arm that acts now set to `body`:
  2 of 2. With `body` the climb out begins 6 times and the seventh does not (`loop_hold` said once, "dig_out began 6
  times in 2 min round (8701, 151, 8701) ..."); with `watch` it begins a seventh time and nothing is said. The
  numbers are stuck1's.
- `npx tsc --noEmit -p .` clean; `stuck.test.ts`, `reactionLoop.test.ts` and `spawn.test.ts`: 69 of 69. The full
  `npm test` was not run again.

## Open

- The model's part is built and measured in series and now runs nowhere armed: what it is worth has to come from
  the `brain_stuck` records of real runs, or from a run with `BRAIN_STUCK=on`.
- With `body`, a model that walks at "no path" turn after turn (the beach village's leader) is noticed in the trace
  only.
