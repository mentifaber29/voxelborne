# Round rt5: what the body read off a plan step's title, and a give-up's words, are a model's word

The fifth round of the rebuild the owner asked for on 2026-12-13 (no fixed word list decides any
more, the lists stay as the net; `docs/phases/rt1.md`).

## The case

Three decisions were made by English words over text the working model wrote itself:

- **The ore search** (9w, `src/body/oreSearch.ts`): `UNDERGROUND_WORDS` (iron, ore, diamond, gold,
  coal, lava, obsidian, mining) over the plan's current step decided whether `mc.collect` of plain
  rock is refused and a program's `mc.mine` loop is noted, once 128 stone is carried.
- **The small magma cubes** (12o, `src/body/smallCubes.ts`): `CUBES_WANTED` ("magma cream", "magma
  cubes") over the step's title decided whether the reflexes fight the small cubes or let them be
  (five places in `src/body/reflexes.ts`).
- **A mining give-up** (9j, `src/brain/loop.ts` `miningGiveUp`): the same underground words over
  the finish's summary and the step's title decided whether a give-up that is held in a whole run
  is answered with "mine on at the depth" (`MINE_ON_WORDS`) or with the far walk and a new plan.

A model plans in the language of its task. Said in German, "mine iron and forge armour" had no ore
search, "kill magma cubes" no cubes, "I find no iron here" no mining give-up. And the
words also fired where no search was meant ("Trade gold with piglins", "a golden helmet is lost").

## The change

- **The step's call says two more things** (`src/brain/stepRouter.ts`, `mark_step`): `underground`
  (the work of the step includes finding or mining what lies in the ground of the overworld) and
  `magma_cubes` (the work of the step itself is to get magma cream or to kill magma cubes). Same
  call as the packs (rt2): no call more.
- **The body reads them** (`setStepMarks`, `stepMarksOf` in `src/body/oreSearch.ts`; the loop gives
  the reader at a task's start, `Brain.marksNow`): `searchingWithStone` takes the model's word
  where there is one (`OreSearchView.underground`), and `stepWantsCubes(bot)` in
  `src/body/smallCubes.ts` stands where `reflexes.ts` asked `cubesWanted(taskStepOf(bot))`. No
  model's word (no brain, no router, a call that failed, the half second while the call for a new
  step is under way, an answer that left the marks out): the title's words, as before. The marks
  are kept in the plan file with the step's packs (`SavedTask.stepPacks`), so a task taken up again
  has them before any call.
- **A held give-up is judged by one short call** (`judgeGiveUp`, tool `judge_give_up`): told the
  task, the step the agent is on and what it said, it answers whether the give-up is over what
  lies in the ground and is found by mining. Asked only when a give-up is held in a whole run
  outside the End (one hold in the 25 runs of tobyclara2), 8 seconds at most; the words
  (`miningGiveUp`) when it cannot be asked or fails. The finish path of the loop awaits it
  (`holdGiveUp` is async now). The trace's `brain_give_up_held` says who decided (`miningBy`).
- `stepsOf` in `src/brain/router.ts` makes a task's `BrainOptions.steps` from a routing (the step's
  call and the give-up's); `announcing`, `partRouter` and the director's workers pass both on.

## Model-facing text

Changed: the step router's instructions (the two marks and what the body does with each; "decide
the packs first"; one rule more for the packs, "a pack covers its work from the first move", with
which the packs' answers were as steady as before the marks were added; two examples more), and
`mark_step`'s schema (two required booleans). New: `GIVE_UP_PROMPT`, `judge_give_up`,
`giveUpMessage`. What the working model reads is unchanged: the refusal, the note and the hold's
two answers are the same sentences, given by another's decision.

## Tests

`src/brain/rt5.test.ts` (5): the schema and the answer's marks (none when one is left out); the
body's readers: a model's word over the words both ways, the words without one, a reader that
fails; the loop: the marks of the step worked on handed to the body, none for a step the words
answered, taken back at the end, kept in the plan file and served from it; the hold: a German
give-up over iron mined on by the model's word, a give-up the words took for mining not, the
words under a judge that fails, throws or is not there; the give-up's call (strict tool, message,
never in the way) and every wrapper of the router passing it on. `rt2.test.ts`: the schema's
required fields.

## Measured (the real model, openai:gpt-6-luna; no agent in the game)

`src/brain/stepRouter.series.ts`: 86 steps now (17 new for the marks: a German dragon plan with
iron, diamonds, a lava lake and gold traded in the Nether; coal for torches; redstone; a house of
logs and cobblestone; magma cream in English and German; a Nether crossing), 40 of the old steps
labelled for `underground` where their title is plain, all of them for the cubes. And 21 labelled
give-ups (9 over what lies in the ground, three of them German and two with no words of the
agent's own; 12 over something else).

| Instructions | Runs | Steps wrong of 86 (marks among them) | Give-ups wrong of 21 |
| --- | --- | --- | --- |
| the marks added, packs' rules as in rt2 | 3 | 2, 1, 1 (0 marks: all four a pack left out) | 0, 0, 0 |
| with "a pack covers its work from the first move" | 3 | 0, 2, 1 (1 mark: cubes for the step that hands the cream over) | 0, 0, 0 |
| the final text (packs first; the cubes mark for the step's own work) | 4 | 0, 0, 0, 0 | 0, 0, 0, 0 |

A step's call takes 0.8 s and 2,150 input tokens (about 30 not cached); a give-up's 0.6 s and 660.

## Not tested, open

- No run in a game. The server tests of the two body rules were run after the change on a test
  server made for them (`src/body/oreSearch9w.itest.ts` 8 of 8, `src/body/smallCube12o.itest.ts`
  13 of 13): they have no brain, so they hold the path without a model's word (the title's words),
  which is the path of before. With a model's word only the decision's source differs; what the
  model's marks do to an ore search over hours is not measured.
- Between a step's start and its call's answer (under a second) the body reads the title's words.
- The marks are the step's: a program that hunts magma cubes under a step that does not say so
  finds them let be, as before.
- `UNDERGROUND_WORDS`, `CUBES_WANTED` and `miningGiveUp` stay in the code as the net.
