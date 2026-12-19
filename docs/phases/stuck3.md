# stuck3: the second look is told what a program can do

Follows [stuck2](stuck2.md). 2026-12-09, the owner's go.

## The case

The second look's instructions (`STUCK_SYSTEM` in `src/brain/stuckAdvice.ts`) named seven functions of `mc` "and so
on". In stuck2's series it advised dropping items at two of the places asked (benny1-24-r2 turn 107, both answers:
"free an inventory slot by storing or dropping expendable items"; benny1-22 turn 33: "clear space by dropping
expendable cobblestone"). A program cannot drop an item, and after the second of these the working model wrote a
loop of `mc.drop(...)`, a function the library does not have, in one of three answers.

## The change

- The instructions name every function of `mc`, looking and acting apart (the names of `LOOKING` and `ACTING` in
  `src/brain/apiReference.ts`, which the compiler holds to the library, so a new function is in the list by itself).
- Their last line says: nothing that none of the library's functions does, "the agent has no other hands (it cannot
  drop an item on the ground, for one)".
- Nothing else of the stuck check changed. The instructions grew from about 1,600 to 2,460 characters.

## Measured

`STUCK_PART=A npx tsx src/brain/stuck.series.ts`, with benny1-22 turn 33 added to its places: seven places, two
answers each, 14 calls of `gpt-6-luna`, none failed; 36 k input tokens (2,250 to 2,880 a call, about 250 more than
before) and 6.3 k output; 1.3 to 11 s a call. Raw answers: `~/.cache/voxelborne/stuck-series/answers-names.jsonl`.

| | stuck2 (seven names "and so on") | stuck3 (all names) |
| --- | --- | --- |
| verdicts | 17 of 17 `other_way` | 14 of 14 `other_way` |
| an `mc` function named that does not exist | 0 | 0 |
| advises to drop something | 3 of 3 answers at the two places | 0 of 4 at those places, 0 of 14 in all |

At the two places: benny1-24 now "clear inventory space by depositing spare items", "free inventory space by
depositing spare items if a chest is available"; benny1-22 "make room and craft a second bucket", and an answer
with no word of room.

What else changed in the answers, read by me and weak (two answers a place):

- They name the library's own skills more often (`mc.gatherFood`, `mc.findFortress`, `mc.findSpawner`,
  `mc.digDown`, `mc.nearestLand`, `mc.wearArmor`, `mc.castPortal`), all of them real.
- At benny1-18-r2 (no path, lava beside) stuck2's first answer was the plain one, "dig a level way out through the
  netherrack, keep off the lava"; now both lean on a skill ("use mc.findFortress to locate an accessible route",
  "mc.bridge or mine a safe way out"). At clara1-04-r3 one answer is `mc.digDown` toward a fortress twelve blocks
  below in the Nether. Whether naming skills by name makes the advice better or only more confident is not
  measured: the list says what exists, not when each is fit.
- One answer misread the situation ("hostile players" at benny1-22).

## Tests

- `src/brain/stuck.test.ts`, 12 tests: the new one holds the instructions to the library (every name of `MC_NAMES`
  is in them and no other `mc.` word).
- `npx tsc --noEmit -p .` clean. The full `npm test` was not run again (one constant and its test changed).

## Open

- The working model's next answer with the new advice was not asked again (stuck2's part B: 33 calls of 25 to 80 k
  tokens each).
- The list is names only. A second look that advises a skill where it does not fit (a `digDown` in the Nether)
  would want a line a function, about as much text as the names again.
- As in stuck2: no game played, one model, no place where "go on" is the answer.
