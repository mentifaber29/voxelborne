# Round en1: the small model's instructions and their fallback words in English, and measured

The repository is being made ready to be published, and nothing German may stay in it. The owner writes German in
the game, and until this round German stood in the short instructions of the small model, in the words that decide
when no model is asked, and in the cases that measure both.

## The owner's word

Translated from German: "Change the instructions away from German and adapt them to English, and test that too."

Read here as three things. The German examples of the instructions become English, each keeping what it teaches. The
fallback words become English alone: the owner accepts that this rare fallback then knows English only, while the
model's path stays multilingual. The German cases of the series, the unit tests and the eval scenarios become English,
or French or Spanish where a case stands for another language, so that the series still show that lines in other
languages are handled.

## The case

- Six instructions of short model calls had German examples beside their English ones: the task router's
  (`routerPrompt` in `src/brain/router.ts`, w10 and rt1), the step router's (`stepPrompt` in `src/brain/stepRouter.ts`,
  rt2) and the give-up's call beside it (`GIVE_UP_PROMPT`, rt5), the team's line (`TEAM_SYSTEM` in
  `src/brain/talk/teamLine.ts`, rt6), the promise (`PROMISE_SYSTEM` in `src/brain/talk/promise.ts`, rt7), and for whom
  a line is (`ADDRESSEE_SYSTEM` in `src/brain/talk/addressee.ts`, chat4).
- The words under them knew German: the number of agents asked for (`agentsAsked`, `NUMBERS`) and sub-agents asked
  for with no number (`agentsWished`) in `src/brain/spawn/planner.ts`; the building, settlement, town and End words and
  the count of houses in `src/build/goals.ts`; the greetings that `ruleByWords` passes over before a name in
  `src/brain/talk/addressee.ts`. They decide where the model is not asked (`BRAIN_ROUTER=rules`) or its call fails, is
  late or says nothing. `agentsAsked` also decides whether the router's 2 for a site manager's own sentence stands
  (sub5), and it gives each scenario its number of agents in the router series.
- German cases stood in seven series (router, step router, rt6, rt7, cancel1, mount1, sync1), in unit tests, and in
  two eval scenarios (`w24-night-hole-chat`, `w25-team-chat-unnamed`).

## The change

### The instructions

Each German example is English now and teaches what it taught; nothing else in the texts changed but the two lines of the
next paragraph. Every text already
said that what it reads comes in any language ("The task may be in any language.", "Tasks and titles come in any
language.", "The agent's words and its plan step come in any language.", "The line is in any language", the dragon
run's "in whatever words and language"), except the router's part on the number of agents, where only the German
examples showed it. One sentence says it there now: "The owner's words, like the task, may be in any language."

Two lines were made clearer after the first measurement, where the new texts missed more than the old ones (see
Measured): the step router's underground rule names finding the stronghold among what is false ("False for wood,
food, stone tools, crafting from what is carried, travel, fights, building, finding the stronghold, and for every step
in the Nether and the End."), and the addressee's rule for a line about the whole work says that the line is the
leader's also when it asks the group how far it is and then after one agent, its example asking the group in the
plural as the German one did ("are you all almost done, or does sara still need a while?"). The series' labels said
both before; the texts did not.

Where a plain translation would have been, or nearly been, an English case of a series, the example says the same in
other words, so that no example hands the model a case it is measured on. Below, "before" is what the example was, in
English.

`routerPrompt`:

| What it teaches | The example now | Before |
| --- | --- | --- |
| "N more" counts the others | "4 more sub-agents" and "4 more agents" are the others, so 5 | the second in German |
| sub-agents asked for with no number are 2 | "use sub-agents to gather the materials", "get some sub-agents to help", "several agents can do that, no problem" | the second was "use sub-agents for it" in German (a router case says that); the third in German |
| the owner's words may be in any language | the sentence above | shown by the German examples alone |
| a dragon run in any words | "Kill the ender dragon.", "beat the game", "complete Minecraft" | two more in German, dropped: the sentence says "in whatever words and language" |
| the owner's own words count | "get me an iron armor, feel free to take 2 sub-agents for it" -> [], 3 | the same in German |
| the owner's lines since count, "more" too | "get 2 more sub-agents on it, that's quicker" -> [], 3 | "use 2 more sub-agents, that's faster" in German (a router case: "use 3 more sub-agents so it goes faster") |
| a structure of the library is a building | "Build the tower from the library in front of you." -> ["building"], null | the same in German |
| a settlement, the agent included | "Build a small settlement with three houses and a road, take 4 agents." -> ["building", "settlement"], 4 | the same in German |
| what to stay for in the End | "Defeat the ender dragon, and once it is dead, find me an elytra in one of the End cities." -> true, "an elytra from an End city" | "defeat the ender dragon and then get me an elytra from an End city" in German (a router case: "Kill the ender dragon, then get an elytra from an End city.") |

`stepPrompt` and `GIVE_UP_PROMPT`:

| What it teaches | The example now | Before |
| --- | --- | --- |
| a title that says little | "Preparations", "Next stage" | each with a German one beside it, dropped: "Tasks and titles come in any language." stands in the text |
| such a title is read from the steps round it | "Kill the ender dragon."; "Preparation" between "Get ender pearls and blaze rods" and "Fight the dragon" -> ["stronghold", "end_fight"], false, false | the same in German, the last title "Kill the dragon" (a step of the series) |
| after what lies in the ground, with no pack | "Kill the ender dragon."; "Mine iron and forge armor" -> [], true, false | the same in German |
| finding the stronghold is no work in the ground | "finding the stronghold" among the false ones of the underground rule (after the first measurement) | not said |
| a give-up over what lies underground | "Dig for iron"; "I can't find any iron here, just stone and coal." -> true | the same in German |

`TEAM_SYSTEM`:

| What it teaches | The example now | Before |
| --- | --- | --- |
| a line to the agents as a group | "all of you, come here", "you two, stop digging", "which of you has iron?", "hi all" (beside the English ones) | the same in German |
| a line to one hearer without a name | "get over here", "thanks, buddy" (beside the English ones) | the same in German |
| a group spoken to with no name | "you two", "both of you", "you all", "guys" | the third was German's plural "you" |

`PROMISE_SYSTEM`:

| What it teaches | The example now | Before |
| --- | --- | --- |
| a promise of an action | "I'm coming", "be right there", "consider it done", "alright, right behind you" (beside "will do", "j'arrive" and the other English ones) | these in German, the fourth "ok, I'm following you" (an rt7 case: "Ok, following you now."), and the German for "will do", which stands in English there already |
| a refusal | "I won't do that, it is night" | the same in German |
| a question back decides | "should I build it out of oak?", "sure, will do. How big should it be?" | the same in German, the second ending "wood or stone?" (an rt7 case asks "stone or iron?") |
| words only, no action | "I'll let you know" | the same in German |

`ADDRESSEE_SYSTEM` (the old German examples were chat4's lines, which the new series has in English and some in
French and Spanish; "#" is a line of that series):

| What it teaches | The example now | Before |
| --- | --- | --- |
| a line spoken to an agent is that agent's | "leo bring me a pickaxe" (as before), "leo, are you still in the cave?", "fetch me some torches, leo", "what are you up to, sara" | "leo, where are you?" (#3), "bring me a pickaxe, leo" (#2), "what are you doing, sara" (#39's line before) in German |
| with or for a named agent, nobody else named: the leader | "hand leo your sword", "tell sara to wait at the portal", "send leo to the farm", "go and fetch emma" | "give leo your pickaxe" (#13, #25), "tell sara she should come back" (#15, #26), "send leo over to me" (#16), "go and get emma" (#30) in German |
| a question about an agent's own state is that agent's | "where did emma go", "what is leo busy with", "how is sara doing" (as before) | "where is leo" (#8), "what is leo still doing" (#9) in German |
| several agents spoken to: each | "emma and leo, wait for me" | "leo and sara, come here" (#11) in German |
| the whole work, a name in passing: the leader, also after a question to the group | "are you all almost done, or does sara still need a while?" (the clause and the plural after the first measurement) | "how far along are you all, does leo still need long?" (#21, #31) in German |

### The fallback words

English alone:

- `src/brain/spawn/planner.ts`: `NUMBERS` is one to ten. `agentsAsked` reads "use", "using", "with", "spawn" or
  "start", up to two words, a number, perhaps "more", "further", "additional", "extra" or "other", and "sub-agents",
  "sub-bots", "agents", "bots" or "helpers". `agentsWished` reads "use", "using", "spawn", "start" or "take", perhaps
  "some", "a few", "a", "an" or "more", and "sub-agents", "sub-bots" or "helpers". Nothing English was added: the
  German verb for "take" was read before a number, the English "take" never was, so "take 4 agents" is the model's
  alone now (the router's own example has it).
- `src/build/goals.ts`: the German words out of every set (the verbs of building and of taking down, the buildings,
  the settlements, the districts, the town's words, the stop words, the articles, the End words) and out of the count
  of houses; the words are split at whatever is no letter from a to z, digit, "_" or "|".
- `src/brain/talk/addressee.ts`: the greetings `ruleByWords` passes over are "hey", "hi", "hello", "yo", "ok" and
  "okay".

The words of before and after against each other (the main session, `isBuildingGoal`, `isSettlementGoal`,
`isTownGoal`, `isManagerGoal`, `agentsAsked` and `agentsWished`) over every line and every quoted string of
`src/` and `packs/` as they stood in `a1463d77`: 444,730 texts, 443,861 of them ASCII only. 87 answers differ (28,
2, 0, 0, 50 and 7), every one on a German line of then (a building task, a number of agents, a wish for sub-agents);
no English line gets another answer.

The other lists that code matches against were English already: `TEAM_WORDS` (rt6), the promise's words (rt7),
`src/brain/endRun.ts`, the body's words of what lies underground (`src/body/oreSearch.ts`) and of magma cubes
(`src/body/smallCubes.ts`), `CODE_LINE` (`src/brain/talk/desk.ts`). `packs/` and `pipeline/` hold no German.

### The cases

Every German case of the seven series and of the two scenarios is French or Spanish: the same meaning, the players'
register (short, lower case), the same label, number and order. None of them was about the English words, so none
became English. Both languages stand in every series, about half each, so that no result rests on one language.

| Series | French | Spanish | Other languages | English |
| --- | --- | --- | --- | --- |
| router | 26 | 27 | | the rest |
| step router: table keys, plans, give-ups | 5, 2, 2 | 2, 3, 3 | | the rest |
| rt6, the ruling | 8 | 8 | | 24 |
| rt7 | 8 | 8 | | 14 |
| addressee (new) | 6 | 6 | Italian 1, Portuguese 1 | 28 |
| cancel1 | 6 | 5 | | the rest |
| mount1 | 7 | 7 | | the rest |
| sync1 | the night hole | the portal | | the rest |
| scenarios | `w24-night-hole-chat` | `w25-team-chat-unnamed` | | |

Where the language was chosen for a reason:

- The step router's plan of the marks is French. Spanish "lava" is one of the body's English words of what lies
  underground (`UNDERGROUND_WORDS` in `src/body/oreSearch.ts`: iron, ore, diamond, gold, coal, lava, obsidian,
  mining); French "lave" is not, and the plan stands for titles the body's words never knew.
- The plan after magma cream is Spanish ("crema de magma", "cubos de magma"). The body's `CUBES_WANTED`
  (`src/body/smallCubes.ts`) wants "magma" before "cream" or "cube", as English says it; Spanish puts the words the
  other way round, so the case still stands for words the body does not read. French would do the same; Spanish was
  taken so that both languages stand among the marks' plans.
- A goal that the English words must miss is Spanish: "Mata al dragón del End." (the tests of rt1, rt2, rt3 and rt5).
  French "dragon" is the English word, in `END_RUN_WORDS` (`src/brain/endRun.ts`) and in the End pack's `goals`; the
  words split "dragón" into "drag" and "n". In the series the French dragon goals stay: the series ask the model, not
  the words.
- rt6's lines whose verb was plural in German ("can you all", "have you all") are Spanish, and so is w25's line ("Uno
  de vosotros: por favor, poned ..."): the "vosotros" forms are the group plainly, while French "vous" is also one
  person spoken to politely, which would make the label doubtful. w25's line has none of `TEAM_WORDS`, so with
  `BRAIN_ROUTER=rules` nobody takes it, as the scenario says.
- w24 is French: its success pattern holds French words of the answer ("trou", "enterr", "sous terre", "nuit") beside
  the English ones ("hole", "dug in").

In the unit tests a German case is English where the test is about the words, and Spanish or French where it is about
another language: mostly Spanish chat lines, French in `src/brain/spawn/spawn.test.ts`.

### A series for the addressee ruling

chat4's ruling had no series. `src/brain/talk/addressee.series.ts` has 42 labelled lines of an owner, Ada, to a
leader (Alex) and three sub-agents (Leo, Sara, Emma), each with its part as its goal: lines spoken to one sub-agent,
the name at the start, inside or at the end; to two agents; questions about a sub-agent's own state; lines that tell
someone to do something with or for a named agent; a line about the whole work with a name in passing; and nine lines
after a line that was a sub-agent's, with no name in them, that go on with that talk or begin something else. 28 are
English, 6 French, 6 Spanish, one Italian and one Portuguese; some are chat4's own lines, said in German in the
owner's game. One line has two right answers ("stop, all of you" after a talk with Sara: Alex, or Alex and Sara).

It calls `askAddressee` as the hive's `Addressees` does, on the hive's model (the router's small model
`BRAIN_ROUTER_MODEL`, else the working model), checks its own labels before the first call, prints one
`ADDRESSEE WRONG` line per wrong answer, then the totals with how many lines `ruleByWords` alone gets wrong, then the
cost line. A rule's answer counts as wrong: the series judges the model. `ADDRESSEE_N` repeats the passes (1),
`ADDRESSEE_SHOW=1` prints every answer:

    env -u OPENAI_API_KEY npx tsx --test src/brain/talk/addressee.series.ts

### A cost line

Seven tests end with one line, `COST <series>/<test> calls=<n> fresh=<n> cacheRead=<n> cacheWrite=<n> output=<n>
over100k=<n> usd=<x.xxxx>`: `router/route`, `stepRouter/step`, `stepRouter/giveUp`, `rt6/team`, `rt6/alone`,
`rt7/promise`, `addressee/ruling`. The reckoning is one test-only helper, `src/brain/testing/seriesCost.ts`, at the
prices of `claude-haiku-5-5` per million tokens: fresh input $0.10, cache read $0.01, cache write $0.125, output
(thinking included) $0.50; a request whose prompt is over 100,000 tokens costs five times all of them and is counted in
`over100k`. `fresh` is the input the cache neither read nor wrote: the project's `LlmUsage.inputTokens` holds all the
input (the Anthropic client adds the tokens read from and written to the cache to the API's `input_tokens`). Another
model's tokens are counted, and its line says `usd=?`. The prices are those of `DEFAULT_PRICES` in
`src/control/settings.ts`; neither that table nor `src/control/price.ts` has the price above 100,000 tokens.

## Model-facing text

Changed: the examples of the six instruction texts, one sentence added to the router's and two lines made clearer
after the first measurement (above); the chat lines of
`w24-night-hole-chat` (French) and `w25-team-chat-unnamed` (Spanish), which the working model reads in those
scenarios. Unchanged: everything else the working model and the small model read.

## Tests

- The unit tests that held German words of a fallback or of an instruction hold the English words now, and a Spanish
  or French line where a test shows that the words miss another language: `src/brain/spawn/spawn.test.ts`,
  `src/brain/talk/sub3.test.ts`, `src/build/goals.test.ts`, `src/brain/router.test.ts`, `src/brain/rt1.test.ts`,
  `src/brain/rt2.test.ts`, `src/brain/rt5.test.ts`. Two new checks: a French line names no number to `agentsAsked`,
  and a building task in Spanish or French is neither a building nor a settlement task to the words.
- The other German cases are Spanish or French where a test is about another language, else English:
  `chatLine.test.ts`, `voice.test.ts`, `hits.test.ts`, `follow1.test.ts`, `rt6.test.ts` and `rt7.test.ts` in
  `src/brain/talk/`, `src/eval/rt3.test.ts`, `src/build/agentTools.test.ts`, `src/build/packageTools.test.ts`,
  `src/build/townTools.test.ts`, `src/core/vanilla.test.ts`.
- `npx tsc --noEmit`: clean. The 26 test files this round changed or that test its modules: 243 of 243.
- The whole `npm test` on a Windows checkout: 6,236 tests, 6,210 passed, 21 failed, 5 skipped. 8 of the 21 are the
  ones known to fail there (time budgets: jumps10c, veinFloor13b, one of vines19f5's two, lavaHandover10z,
  magmaColumn8h; signals: two of `src/brain/town/managers.test.ts`; the PowerShell policy: runDescription's review 4).
  9 read a source file with a pattern, or compare a file, that expects LF line ends where that checkout has CRLF
  (climbRule, agentTrace28c2, blockStatesExport, three of runDescription, three of runDescriptionEval). 4 passed when
  run alone (trail25e four times, waterBridge13f, offLoop28c3, difficultyReview's review 4): the machine was busy. None
  of the 21 is in a file this round changed.

## Measured (the real model; no agent in the game, no server)

The five series, run by the main session: first one round with the old instructions on the new cases
(the comparison, from a copy of commit `a1463d77`, where the cases were new and the instructions as before), then three
rounds with the new instructions; then, where the new texts missed more, three more rounds of the old texts and three
of the clarified ones (the two lines under "The instructions") in those two series. The cases are the same in all. The series files, the cost helper and the
scenarios the router series reads are the same as in `a1463d77`, and so is what the series take from code this round
changed: `agentsAsked`, which gives a scenario its number of agents and decides whether the router's 2 for a site
manager's sentence stands, reads every line of the router series, of the scenarios and of the goals' fixture the same
before and after the round (checked line by line), and the greetings that went matter only to `ruleByWords`' own
count, where no line of the series begins with one of them.

    npx tsx --test src/brain/router.series.ts
    npx tsx --test src/brain/stepRouter.series.ts
    env -u OPENAI_API_KEY npx tsx --test src/brain/talk/rt6.series.ts
    env -u OPENAI_API_KEY npx tsx --test src/brain/talk/rt7.series.ts
    env -u OPENAI_API_KEY npx tsx --test src/brain/talk/addressee.series.ts

Model: `claude-haiku-5-5` (Anthropic), priced as `src/control/settings.ts` has it: $0.10 a million input tokens, $0.01
read from the cache, $0.125 written to it, $0.50 of output.

Wrong answers of a run:

| Series and test | Cases | Old instructions | New | Clarified (final) | Cost of one run |
| --- | --- | --- | --- | --- | --- |
| `router/route` | 335 | 3 | 2, 2, 1 | the new text | $0.062 |
| `stepRouter/step` | 86 | 1; three more: 0, 0, 2 | 2, 3, 2 | 0, 1, 1 | $0.018 to $0.023 |
| `stepRouter/giveUp` | 21 | 0; three more: 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | $0.002 to $0.005 |
| `rt6/team` | 40 | 0 | 0, 0, 0 | the new text | $0.007 to $0.008 |
| `rt6/alone` | 6 lines, 3 turns each, 2 arms | all right | all right, three times | the new text | $0.025 |
| `rt7/promise` | 30 | 0 | 0, 0, 0 | the new text | $0.005 |
| `addressee/ruling` | 42 | 0; three more: 0, 0, 0 | 1, 0, 0; with the plural alone 0, 0, 1 | 0, 0, 0 | $0.004 to $0.006 |

The words beside the model, the same in every run: rt6's 13 of 40 wrong, rt7's 14 of 30, the addressee's 14 of 42.
Spent in all: $0.71 (the first four rounds $0.53, the old texts' three more $0.08, the clarified texts' $0.09), and a
step run that was stopped before its end: a first try at the addressee's plural said nearly an English case of the
series word for word, so it was not measured (that run's cost is not counted; one step run costs about $0.02).

The wrong answers, by case:

- `router/route`: "Build a tower up to the end crystal on the obsidian pillar" given the building group in every run, old
  and new (4 of 4). "Kill the ender dragon." with the owner's words "kill the ender dragon, use five subagents if
  available": 5 agents for 6, old 1 of 1, new 1 of 3. "Bring Ada 4 diamonds." with the owner's French words that ask
  the other agents whether they have some: 2 agents for none, old 1 of 1, new 1 of 3.
- `stepRouter/step`, every one the mark underground given to a step with no work in the ground: "Find the stronghold
  and enter the End" (a dragon run's plan) old 1 of 4, new 3 of 3, clarified 0 of 3; the French step of a trade of gold
  with piglins in the Nether old 1 of 4, new 2 of 3, clarified 2 of 3; "Enter Nether and obtain blaze rods and ender
  pearls" old 1 of 4, new 1 of 3, clarified 0 of 3; the French last step, killing the dragon, new 1 of 3.
- `addressee/ruling`: "¿cómo vais? ¿a leo le falta mucho?" (Spanish: how is it going, does Leo still need long) given
  to the leader and Leo, the leader alone wanted: old 0 of 4, new 1 of 3, with the plural alone 1 of 3, clarified 0 of 3.

The rule set before the round: no run of the new texts with more wrong answers than the comparison, and no new kind
of miss. The first new texts kept it in five of the seven tests and missed it in two (the step router's steps, the
addressee). The clarified texts keep it in all seven: the step router 0, 1, 1 against 1, every miss of the kind the old texts make too;
the addressee 0, 0, 0 against 0. The router, rt6 and rt7 were not run again: their texts did not change after the
first three rounds.

To read it:

- `rt6/alone` asks no text this round changed: no ruling is asked while one person plays alone with the team, and the
  leader's chat turn has the working model's own texts. Its spread is the model's.
- The addressee series is not like for like between the two arms. The old instructions' German examples were chat4's
  lines, many of which the series has in English, French or Spanish (the table above names them); the new examples
  are other lines of the same kind. The old arm had translations of its cases as examples, the new arm has not.
- In the other series both arms have examples that mean what some cases in another language mean: the old German
  examples were the German cases' own words, which are French or Spanish cases now, and the new English examples are
  their translations (rt6's "you two, stop digging" and its case "vosotros dos, dejad de cavar", for one).

## Not tested, open

- The fallback is English alone: a task, a line or an owner's words in another language get nothing from the words
  where the model is not asked or its call fails (no building group, no number of agents, no greeting passed over), as
  the owner accepted. "take 4 agents" is read by no fallback in any language now.
- `GIVE_UP_PROMPT` was a sixth text beside the five the round named; its one German example was changed the same way,
  and `stepRouter/giveUp` measures it.
- Examples that are an English case of a series stay as they were before this round, the same in both arms: rt6's
  "everyone come to me", "come here", "what are you doing?" and "ok, then bring it" among others; the addressee's
  "leo bring me a pickaxe", the series' first line, which is chat4's; rt7's "J'arrive.". An example and a case in
  another language that mean the same are left too, for the reason above ("go and fetch emma" and the addressee
  series' "ve a buscar a emma", for one).
- The router series' case of 2 agents for mining iron lost a trap: in German that verb is built on the verb for
  building, which the words read as building; French and Spanish have no such verb, and the case keeps its point
  without it.
- The step router's plan of the marks, step 5: the German title had "gold", which the body's words catch in a step that
  is no ore search; the French "or" is not caught. The model is asked the same; the words no longer get it wrong there.
- sync1's two cases are real games' moments whose chat lines were German; in French and Spanish they are not word for
  word the games' any more.
- w24's pattern matches a denial too ("je ne suis pas enterré"), as the German one matched a German denial.
- No run of an eval: w24 and w25 were not played with their new lines.
- The two lines clarified after the first measurement were measured in their own series only, three runs each; the
  French step of a trade of gold with piglins is still marked underground in some runs, by the old text too.
- The records of the rounds before this one give their series' figures as measured on the German cases of then
  (chat4's and cancel1's lines, mount1's, sync1's, rt6's and rt7's, and those of the router's rounds rt1 to rt9, sub3
  to sub5 and site5b and site5c among them). Those cases are French or Spanish since this round. The figures stay
  the rounds' own; this round measured only its five series again, and cancel1's, mount1's and sync1's series were
  not run with their new lines.
