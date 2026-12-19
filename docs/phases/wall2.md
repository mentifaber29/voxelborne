# Round wall2: the walls' notes in the trace of `npm run agent`

Directly on `main`, in a side session of the owner's session of 2026-12-10, right after wall1. Other sessions changed other files
in the same checkout at the same time. This round's commit holds only its own files and its own hunks (`src/brain/cli.ts` holds
another session's changes to its usage text: they stay out).

## 1. The case

wall1 (`docs/phases/wall1.md`) left one question open: why Dieter's walls of 2026-12-10 had no roof. Since 18k
(`roofKnobs.always`, on, no switch in `.env`) every walls get one, and the trace and the saved world both show that none went up:

- The inventory: dirt in slot 3 went from 13 to 8 between 1790.9 s and 1791.9 s and no block left it after that (slot 7 kept
  its 4). Five blocks.
- The world (`r.2.0.mca`, saved after the death): five placed dirt in the four sides (north 2, west 2, south's head cell 1; the
  south feet cell the ground, the east side a birch trunk), air at (1447, 91, 352) over the head.

There the roof would have been easy: the birch trunk stands up to y 93 beside the roof's cell, so `roofOf` has a face to place
against and needs no jump. At 1792.7 s the dirt was in hand once more for 0.2 s with no block placed, between two spells with
the sword: maybe a roof click that did not go through. The trace says nothing more. bunker says it all in its "walls" lines (the
plan, the blocks placed, "open: over the head (...)", "refused (x, y, z): `<why>`"), but only the eval's runner wrote them into
a trace (`src/eval/runner.ts`, round 7d).

The owner, asked whether to rebuild the place on a test server or only add the tracing: "Only build in the tracing".

## 2. The change

- `src/brain/bodyNotes.ts` (new): `AGENT_BODY_NOTES` (`walls`) and `traceBodyNotes(bot, write)`, which writes each such bot
  event as a record `{ what }` under its own name, the form the eval's runner writes. It only listens; a trace that throws
  never reaches the body. It returns a function that stops it.
- It is called for every agent of `npm run agent`:
  - a root agent: `src/brain/cli.ts`, beside `recordOverlay`;
  - a sub-agent of the main process: `src/brain/spawn/cliHive.ts`, in its join;
  - a sub-agent in a worker process: `src/brain/spawn/workerMain.ts`, in its join, passed on to the main process as the
    worker's other records are (`channel.note("trace", ...)`).
- The eval's runner and its list are as before. The records go to the dashboard too (`control.tap`), as an eval run's do.

## 3. Tests

- `src/brain/bodyNotes.test.ts` (2): a walls note written as the eval writes it and another event not written; nothing written
  after the stop; a trace that throws does not reach the emitter.
- `npm run typecheck` green.
- `npm test`: 5264 tests, 7 red, none of them in the files this round touches. Three are the supervisor tests of Windows paths,
  taskkill and a remake, red on HEAD too (site2's record). Four are timings of the body (`forestLava10x`, `magmaColumn8h`,
  `vines19f5`, `lavaHandover10z`) on a machine at a load of 12 to 18 (an agent, servers and other sessions running). Run alone
  all four were green (`lavaHandover10z` red once, then green three times in a row).
- No server test and no run: the body's lines are the same ones an eval run traces; only who listens is new.

## 4. Where it shows

The agent of `npm run up` runs in a container built from the checkout at its start: the agent that runs now writes no walls
lines; the next start does. The lines read like an eval's, for example
`{"type":"walls","what":"at (1447, 89, 352): walls on 4 of 4 sides where it stood (5 blocks placed; open: over the head (...))"}`.

## 5. Open

- Why Dieter's roof did not go up stays open until walls happen again with the trace on.
- Only `walls`: the eval's runner traces many more of the body's notes (the pillar, a flight's stall, the lava guard, ...).
  They are left as they were.
