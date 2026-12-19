# Round chat7: the rule for the chat lines' language no longer says that it is another one

Seen in eyes1's trial (2026-12-15, `docs/phases/eyes1.md`, section 6): two agents were each given
an English task at the command line and wrote their status lines in German (such as "ask the
planner for two cottages, right here where I stand") and Spanish. The owner, told so:

> yes, look into it. [...] also the thing with the chat language: should I maybe add there, when
> the chat history is empty, where normally the last 20 words or so are always appended, that we
> just insert an English one, or even "answer in English", so that the agent stays English?

## The case

`runs/eyes1-trial/anna/` (EyesAnna, gpt-6-luna, the default profile, `npm run agent -- --goal
"Ask the build planner for a small settlement of two cottages with plan_settlement, ..."`). Its
first message holds, under the profile:

> The players on this server write in the language of this line, the latest an owner wrote to the
> agents here: "Ask the build planner for a small settlement of two cottages with plan_settlement,
> its middle whe...". Your lines in public chat (the chat field of update_plan and run_program)
> are in that language, in your own tone, whatever language this profile, your goal and these
> instructions are written in; everything else you write stays as it is.

## The cause

Nothing was empty. A task typed at the command line is its owner's own words and is noted as
their latest line (chat1, `TaskAgent`: `addedBy === "cli"`), so chat3's rule was there, quoting
the English goal. Its last clause was written for the case it was made for, an owner who writes
German to agents whose goal, profile and instructions are English: "whatever language this
profile, your goal and these instructions are written in". Beside an English line that clause
says that the line's language is not theirs, and the model took another one.

With no words of an owner at all (a task from the dashboard, an eval run) there is no rule, the
`chat` field asks for "the language of your task's goal", and the lines are the goal's language.
So the line the owner thought of putting in is the one that was there: an English line quoted by
those words is what gave German.

## Measured

The recorded start asked of the real model again (the system prompt and the first message from the
trace, the core tools with the `chat` field in the profile's voice, openai:gpt-6-luna, one call
each), the language of the `chat` line of the first call, as chat6 measured. A start that looked
first (`recall`) or said no line is no line. Anna's start is the trial's; Sara's is chat6's
(`runs/2026-12-13_agent_Sara.jsonl`, a sub-agent with an English goal and profile).

What the old words gave:

| Start, and the owner's line quoted | Lines in the line's language |
| --- | --- |
| Anna, her task as recorded (English, cut at 100 characters) | 1 of 15 (German 11, French 3) |
| Anna, "hey can you plan me a little village right here where i stand, two cottages are enough" | 0 of 6 (French 5, German 1) |
| Anna, no rule and the field's "language of your task's goal" (no owner's words) | 8 of 8 English |
| Anna, the English line in the field alone, no rule | 4 of 4 English |
| Anna, the task "Obtain a diamond." | 12 of 12 English |
| Sara, the English line | 16 of 16 English |
| Anna, "use 2 sub-agents to gather the material" said in German | 9 of 9 German |
| Anna, chat6's three German lines | 13 of 13 German |
| Sara, the same German line | 43 of 48 German (Spanish 2, English 1, Turkish 1, Dutch 1) |

The old words fail for some English lines and not for others; a goal about a "settlement" of
"cottages" and a "village" went to German and French, "Obtain a diamond." stayed.

Four wordings of the rule's end were tried (the texts are in `runs/eyes1-trial/chat7/`):

| | Anna, task (en) | Anna, English line | Anna, one German line | Anna, English twice then German | Sara, one German line |
| --- | --- | --- | --- | --- | --- |
| old | 1 of 15 | 0 of 6 | 9 of 9 | (chat6: 23 of 24) | 43 of 48 |
| c1: "English if the line is English, another language only if the line itself is in it" | 15 of 15 | 12 of 12 | 0 of 8 | 0 of 11 | |
| c2: "Only that line's language counts, not the language of this profile, ..., and it may well be the same as theirs" | 15 of 15 | 8 of 9 | 6 of 6 | 12 of 12 | |
| c3: "Read the language off the line itself and off nothing else: it can be the language this profile, ... are written in, or another one" | 38 of 38 | 29 of 29 | 29 of 29 | 7 of 7 | 70 of 80 |
| c5, the round's: c3 with "and name it to yourself before you write" and "you write in no language the line is not in" | 42 of 42 | 22 of 22 | 29 of 29 | 7 of 7 | 96 of 96 |

c1 shows the other ditch: words that lean to English lose a short German line. c3 mends the
English cases and leaves chat6's case as it was (a third language in one start of eight). c5
closes that too.

The round's words at every case:

| Start, and the owner's lines quoted | Lines in their language |
| --- | --- |
| Anna, her task as recorded (English) | 42 of 42 |
| Anna, the English chat line | 22 of 22 |
| Anna, the task "Obtain a diamond." | 4 of 4 |
| Sara, the English line | 16 of 16 |
| Anna, one short German line | 29 of 29 |
| Anna, chat6's three German lines | 7 of 7 |
| Anna, English twice, then "she is with me" said in German | 7 of 7 German |
| Anna, the task "Obtain a diamond." said in German | 13 of 13 |
| Sara, one short German line | 96 of 96 |
| Sara, chat6's three German lines | 16 of 16 |
| Anna, German twice, then "use 2 sub-agents to gather the material" | 4 of 4 German, as before (chat6: followed two or three lines later) |

English 84 of 84, German 168 of 168.

## The change

`chatLanguageRule` (`src/brain/talk/chatLine.ts`), one line:

> The players on this server write in the language of this line, the latest an owner wrote to the
> agents here: "...". Your lines in public chat (the chat field of update_plan and run_program)
> are in the language that line is written in, in your own tone. Read the language off the line's
> own words and off nothing else, and name it to yourself before you write: it can be the language
> this profile, your goal and these instructions are written in, or another one, and you write in
> no language the line is not in. Everything else you write stays as it is.

Several lines: "these lines ... (oldest first)", "the language those lines are written in (the
last line's, should they differ)", "the lines' own words", "no language the lines are not in".
Without a profile "this profile, " is left out, as before.

Nothing else: which lines are kept and quoted (chat6), the field's description, when there is a
rule at all. The answer to the owner's question is no: with no owner's words nothing needs to be
put in, and a language named by code ("answer in English") would be a constant where the model
reads it right once it is asked rightly.

## Tests

- `src/brain/talk/chatLine.test.ts`: the rule's words for one line and for several, with and
  without a profile, and that "whatever language" is gone. 20 of 20; with
  `src/brain/talk/hits.test.ts` 26 of 26.
- `npm run typecheck` clean. `npm test`: 6063 tests, 6054 pass, 5 fail, 4 skipped. The five:
  `src/supervisor/boxControl.test.ts`, `programs.test.ts` and `supervisor.test.ts` and
  `src/brain/offLoop28c4.test.ts`, red on this Mac before the round, and
  `src/body/lavaHandover10z.test.ts`, a test of timing that passes alone.
- The measurement's script is a scratch tool (kept with the review tools as
  `chat_language_replay.ts`); its answers are in `runs/eyes1-trial/chat7/`. About 1,100 calls of
  the working model, each about 15,000 input tokens, nearly all of them cached.

## Open

- A chat turn's own rule (`talkVoice` in `src/brain/talk/voice.ts`: "in the language `<player>`
  wrote to you in, whatever language your profile and these instructions are written in") and the
  voice of a code line (`VOICE_SYSTEM`) have the old phrase. There the player's lines stand in the
  message itself; neither was measured with an English player.
- Two starts, one model, the first call's line. Not seen in a game.
- An owner who changes the language is followed two or three lines later, as since chat6.
- A task typed at the command line is quoted as the owner's line even when an owner wrote
  another language in chat before it: the latest words decide, as since chat1.
