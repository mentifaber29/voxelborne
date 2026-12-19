# Round old4c: the one step out of the water onto a dry cave cell, on

The coordinator's own small round. On 2026-12-10 the owner answered old4b's question: "Yes, out of the water he may go the one block."

## The change
- **`bareCave.ts` `caveStepKnobs.outOfWater`:** now on by default. `CAVE_STEP_OUT=off` is the line.
  - It allows the step old4b prepared and nothing more. A bot in or over the water may go onto the first dry cell when that cell counts as a cave's, and that cell is the walk's end.
  - Every walk on from that cell is judged as before.
- **The unit test:** asserts the default, on unless `CAVE_STEP_OUT=off`.
- **Model-facing text:** unchanged. A goTo that was refused there is now let go.

## Tests
- `npx tsc --noEmit` is clean.
- `bareCave.test.ts` passes 8 of 8, with the knob on and with it off.
- The unit files that import `bareCave.ts` pass 65 of 65.
- **Server, test server 1** (old1's runner, beside z25's runs):

  | File | Result |
  | --- | --- |
  | `headBlock7i` | 4 of 4, twice |
  | `bareCave8u` | 10 of 10 |
  | `bareCaves7k` | 6 of 6 |
  | `caves` | 6 of 6 |
  | `caveGear9d` | 6 of 6 |

  The end line read "6 of 6 file(s) run: none failed".
- old4b measured the knob on headBlock7i's craft: 20 of 20 with it on, 19 of 20 off.
