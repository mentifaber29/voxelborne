# Round rt1: whether a task is a run for the dragon is the task router's word

The owner, 2026-12-13, after the stone runs were read:

> I don't want fixed word lists anywhere any more, at most as a fallback, not in the other places
> either. Everything has to be rebuilt accordingly.

The first round of that rebuild (the sweep over `src/` that lists every word list and what decides
with it is `wordlists-sweep.md` in the sessions' notes; the rounds planned from it are rt1 to rt7).

## The case

Two things about a task were read off English words, once at its start (`src/brain/endRun.ts`):

| What | Read from | What reads it |
| --- | --- | --- |
| A run for the ender dragon | `END_RUN_WORDS`: `dragon`, `ender_dragon`, `end_fight`, `the_end_fight` in the task's ask | `body.setEndRun`: about twenty of the body's rules (`isEndRun` in `src/body/bowLock.ts`): the bow kept for the End, what goes into the Nether and the End, chickens and endermen hunted on the way, the pearls and rods saved, the food kept when room is made |
| Something to do in the End beyond the kill | `END_STAY_WORDS`: 26 words (`end_city`, `elytra`, `shulker`, `egg`, ...) | `body.setEndStay`: the bot stays in the End after the kill instead of going home (`src/body/endExit.ts`) |

So "Kill the ender dragon." was a dragon run and these were none:

| Goal | `endRunGoal` |
| --- | --- |
| `complete minecraft` | false |
| `beat the game` | false |
| `Kill the ender dragon.` in German | false |
| `Defeat the ender dragon. You start with an empty inventory.` in German | false |

A run with one of those goals played without the owner's rules for such a run from its first
minute. The other way round the list said yes to every task that names the dragon in its ask
("Obtain 12 ender pearls for the eyes the dragon run needs.").

## The change

- **The task router says both** (`src/brain/router.ts`), in the one call it makes before a task's
  first turn. `route_task` has two more fields, both required (strict): `dragon_run` (true or
  false) and `end_stay` (a few words or null). The instructions have a third section, "Whether the
  task is a run for the ender dragon": true when the task itself asks to kill the dragon or to play
  the game through, in whatever words and language; false for a step of that way that stops short
  of the dragon, a task that names the dragon or the End only while telling the situation, a
  building task; for a part of a larger task, true only when the part itself is to fight the
  dragon (what the words gave a sub-agent's part before, too). Seven examples.
- **The route carries them** (`TaskRoute.endRun`, `endStay`). `parseRoute` takes the two only from
  an answer that says `dragon_run` as true or false; what to stay for counts only in a dragon run
  and is kept to 120 characters (the body reads only that there is something; the words are for
  the trace). An answer that leaves the field out (a model without strict tools) has the two
  filled from the goal's words by `TaskRouter`.
- **The lists are the net.** `routeByRules` carries `endRunGoal` and `endStayGoal`: a router that
  was not asked (the budget), did not answer or failed gives what the words gave. A loop that was
  given no route at all (`BRAIN_ROUTER=rules`: an eval run until rt3, a unit test) reads the words
  itself, as before.
- **The loop tells the body what the route says** (`BrainOptions.endRun`, `endStay`;
  `src/brain/loop.ts`), and `TaskAgent` passes the route's word on (`src/brain/agent.ts`). The
  trace says it: `agent_task_route` has `endRun` and `endStay`, `brain_start` has
  `endRun: { on, stay, by: "route" | "words" }`, and the console's route line adds ", a run for the
  dragon" (only then: every other route reads as before).
- **With a director** the task's word holds for every milestone's worker (`DirectorOptions.endRun`,
  `endStay`). Before, each worker read its own milestone's title: "Reach the Nether" of a dragon
  run was no dragon run. That is a change of behaviour for `--director` with a router, on purpose:
  the rules are the run's.

Not changed: what the body does with the switch; the pack marks (`fitting` still reads the goal's
words: rt2); the eval's default (`rules`: rt3). A sub-agent's part is routed by itself as before
(`partRouter`): a gatherer of a dragon run is no dragon run.

## Model-facing text changed

- The router's instructions (`routerPrompt`): "You decide three things about it" (was two), the
  new section 3, the examples' headings ("Examples for 1 and 2", "Examples for 3").
- `route_task`'s schema: `dragon_run`, `end_stay` with their descriptions.

No text the working model reads changed: its requests are byte for byte as before (the request
snapshot does not hold the router's call and is unchanged).

## Tests

- `src/brain/rt1.test.ts` (6): the lists' blind spots pinned; the answer's parsing (said, not
  said, not a boolean, stay without a dragon run, too long); the model's word against the lists
  both ways, and the lists under a failed call; a part's own word; the body told from the route,
  from the words with no route, from the words under a route that does not say; a director's
  workers.
- `src/brain/router.test.ts`, `src/brain/talk/sub3.test.ts`: the schema's required fields and
  `routeByRules`' answer with the two new fields.

## Measured (the real model, openai:gpt-6-luna; no agent in the game)

`src/brain/router.series.ts` got 43 labelled tasks and a judgement of the two flags on 87 of the
tasks it had:

- **A run for the dragon** (21): German, English and vague goals ("Kill the ender dragon." in German,
  "complete minecraft", "beat the game", "play Minecraft through" and "flatten the dragon" in German,
  "Play Minecraft through to the credits."), with a number of
  agents, with something to stay for (an elytra, the egg, an end ship, "stay in the End afterwards" in
  German), and two out of chat (the goal the chat
  model's sentence, the owner's line German).
- **No run for the dragon** (18): steps that stop short (pearls, rods, the stronghold, entering
  the End, the crystals), tasks that name the dragon ("we go for the dragon another day", rods
  "for the eyes ... the dragon run will need later", a statue of a dragon), an End city with the
  dragon dead, and plain tasks.
- **A dragon run's parts** (4): three that gather (no), one that fights the dragon (yes).
- **Every eval scenario the series has** (the 85 whose goal is a fixed text; the 29 whose goal is
  made from the run's place come in rt3), and the two cases of before that are "Kill the ender
  dragon.": held to what the words gave it, the nine "Kill the ender dragon. ..." goals yes, all
  others no, none with a stay. So nothing changes for the English goals.

| | Runs | Tasks | Wrong per run | Of them a dragon flag |
| --- | --- | --- | --- | --- |
| The instructions of before, today | 5 | 238 | 1, 3, 1, 1, 3 | (not asked) |
| rt1's instructions | 5 | 281 | 2, 3, 4, 0, 0 | 0, 0, 0, 0, 0 |

Every miss of rt1's five runs is one of the 238 old cases, of the kinds the old instructions miss
today too (a group for "a covered fighting stand" 3 times, none for "Have the build pipeline design
a cottage" twice, none for "Tear your house on the beach down again." in German once and for "Build the planner's
work packages until none is left." once, a number of agents off twice). The mean is 1.8 a run for
both texts; the old text's "236 of 236 three times" of site5c does not hold today for the old text
either. A call takes 0.8 s (0.73 s before) and 2,490 input tokens (1,970 before), all but the
task's own cached.

## Not tested, open

- No run in a game: that a German or a vague goal plays with the End run's rules is shown by the
  unit tests (the body told) and the series (the model's word), not by an eval. The evals of this
  rebuild come after rt3.
- A sub-agent's gathering part of a dragon run is no dragon run, as before; whether a team's
  gatherers should keep the run's rules is the owner's to say.
- `end_stay`'s words are the model's and are not read by code beyond "there is something".
- A model that leaves `dragon_run` out falls to the words for both flags, so a German goal is
  missed there as before; the providers the project calls with strict tools do not leave it out.
