# mode13: the task modes with no switch

The owner's word of 2026-12-29 (translated): "Remove brain_modes again, that was perhaps relevant for testing, but all of this belongs to the standard
behaviour, or should not have to be switched on first somehow; the router decides already what is needed or not." On the branch
`claude/bosses-golem-wither`, with the three modes there are: `deep_dark` (mode1), `iron_golem` (golem1), `wither` (wither1).

## 1. The change

- `BRAIN_MODES`, `modesOn` and a mode's `experimental` are gone (`src/core/taskModes.ts`). A `BRAIN_MODES` left in someone's `.env` is read by nobody.
- The router is offered `ROUTER_GROUPS` for every task: the tool groups and every mode (`src/brain/router.ts`). It is the default of the instructions,
  the answer's schema, its parser and the rules, so no caller hands a list on.
- A scenario's `modes` is no offer any more. It says of what kind the scenario's task is: the label that the router's series hold the answer to, and
  what the agent `script`, which asks no router, puts the body into. An eval run's router is told nothing of it and decides from the goal, as a user's does.
- `BRAIN_ROUTER=rules` gives a routing by the words in every process (`RulesRouter`; before, only while a mode was on, and none else): a mode is given
  by a route alone.
- The words are the net for every task now, under a call that failed. "Collect 3 wither skeleton skulls" held the word "wither" and would have been given
  that mode: a mode may name phrases that only hold one of its words (`apart`). Over the goals of the 140 scenarios that can be made without a
  world the net gives each its mode and no other, but for `ac7-city-portal`, whose city stands in its second sentence: it gets none, as before.

What does not change: a task that is given no mode has no line of any in its context, no pack, no rule of the body, and no skill in its reference
(`src/brain/mode1.test.ts`, `golem1.test.ts`, `wither1.test.ts`). What does change for every task is the router's own call: its instructions are longer by
three entries. That is what section 2 measures.

## 2. The router, asked

One short call for each labelled task, 2026-12-29. "Wrong" counts any part of the answer: groups, number of agents, the End flags.

| Series | claude-haiku-5-5 | gpt-6-luna |
| --- | --- | --- |
| `mode1.series.ts`, 170 tasks | 0 wrong | 0 wrong |
| `golem1.series.ts`, 117 tasks | 0 wrong | 0 wrong |
| `wither1.series.ts`, 120 tasks | 0 wrong | 0 wrong |
| `router.series.ts`, 349 tasks | 2, 6, 3, 3, 3, 3 wrong in six runs | 0 wrong |
| the same on `main` (`0bafa46a`), 345 tasks, no mode offered | 2, 2, 2, 1, 1, 1 wrong in six runs | not run |

- "Build a beacon." was given `wither` in two of the six runs and counted as wrong. A beacon needs a nether star, which only a killed wither leaves, and the
  words do not say whether the agent has one: the label was of the time before the mode. The series takes both answers since the last three runs.
- No other task was given a mode it should not have, in any run, and no End flag was wrong.
- The rest are the same few sentences on both: a tower up to an end crystal taken for a building, and four about a number of agents (a city's site managers
  "each with 5 agents", French "ask the other agents whether they have any", "five subagents if available", Spanish "take two helpers along"). On the branch
  Haiku trips over them more often: 18 answers of 2,094 against 9 of 2,070. The Spanish one was wrong only there (twice). Six runs do not tell whether that
  is the longer text or chance; it is a miscounted helper or build tools offered to a task that does not need them, and was left.

## 3. Runs

claude-haiku-5-5, easy, `--check`, a test server each, no setting of a mode anywhere:

| Run | Route | Outcome |
| --- | --- | --- |
| `ig1-golem-built` | `iron_golem` | passed, 82.5 s, 6 model calls, no death |
| `wi1-wither` | `wither` | passed, 541 s, 9 model calls, no death |
| `t1-wooden-pickaxe`, a task of no mode's kind | none | passed, 38.5 s, 2 model calls; no word of a mode or its skill in the trace |

The deep dark's mode was not played again: its route is measured by the series alone.

## 4. Tests

`npm run typecheck` clean. `npm test`: 6466 tests, 4 failed, the digests of `clean1` that fail on `main` too.
Rewritten: the tests that held "with no mode on nothing changes, byte for byte", which was the switch's promise.

## 5. Open

- What the modes can do is as their own rounds left it (`mode4.md` to `mode12.md`, `golem1.md`, `wither1.md`). A user who asks for a warden gets the deep
  dark's mode now, with the deaths its runs had; before, without the switch, the bot kept out of the city.
- A mode is offered from the day its entry is in the list: a new one goes in when its scenarios pass, and `router.series.ts` is run again with it.
