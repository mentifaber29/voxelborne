# Round chat3: sub-agents write their chat lines in the owner's language

The owner, 2026-12-08, watching three sub-agents of Dieter in the game:

> also, haven't all the other default personalities been switched over yet to my language
> assignment, always writing the user's language? or do children always communicate with their
> parent in english? at least the chat messages should actually be in the language of the user or
> of the parent then

## The case

`runs/2026-12-08_agent_{Dieter,Sara,Emma,Leo}.jsonl`. The owner wrote German. Dieter's
lines in public chat were German ("off to hunt something edible; nobody's starving today"); the
lines of Sara, Emma and Leo, started by the planning step for the same owner, were English
("heading over to dieter, then i'll grab food a bit away from the others").

No profile sets a language, Dieter's neither (chat2: the language is the one the agent is spoken
to in, a rule of the code and not of a profile; `voice.test.ts` keeps the shipped profiles so).
The rule was there for sub-agents too: the process has one `ChatLanguage`, the owners' latest
words, and every agent's `chat` field says "One short line in the language of your owner's latest
words to you ("get me a stack of food, use 4 agents for it")", the owner's words in German. The
sub-agents had that text and did not keep it: their goal is their parent's and English, their profile and its example
lines are English, and "your owner" is nobody they heard from. Dieter kept it; his profile calls
him a German.

What agents tell each other (a part's goal, `message_agent`, a report) goes through the process,
not the game's chat, and stays English: no player reads it, and agents know each other's code
lines by their fixed words.

## Measured before the change

The three sub-agents' recorded starts (system prompt and first message from their traces, the
core tools with the `chat` field for the owner's words, openai:gpt-6-luna), one call each, the
language of the `chat` line of the first `update_plan`:

| What the model was given | Lines in the owner's language |
| --- | --- |
| the field's description as it was | 0 of 2 |
| the description with "whatever language your goal, your profile and these instructions are written in" | 1 of 3 |
| the description with the rule said once more at its end, against the profile's examples | 1 of 6 |
| the description as it was, and one line under the profile in the first message | 9 of 9 |

(A start that read a knowledge pack first gave no line and is not counted.)

## The change

- `chatLanguageRule` (`src/brain/talk/chatLine.ts`): "The players on this server write in the
  language of this line, the latest an owner wrote to the agents here: "...". Your lines in
  public chat (the chat field of update_plan and run_program) are in that language, in your own
  tone, whatever language this profile, your goal and these instructions are written in;
  everything else you write stays as it is."
- It stands directly under the profile in the first message of every context of a task
  (`DigestContext.underProfile`, `Brain.digest` in `src/brain/loop.ts`), with the words the owner
  had written when the task started, as the field's description has them. Alone where an agent
  has no profile. Not in the system prompt and not in a tool: the cached prefix is as it was.
- The field's description is unchanged, and so is everything with the chat lines off (an eval
  run) or before any owner has written: then the first message is what it was, byte for byte.

It holds for every agent of `npm run agent`, the root too: a root whose profile does not call it
a German had the same English profile and the same weak rule.

## Tests

`src/brain/talk/chatLine.test.ts`: "chat3: the language of the lines stands in every context's
first message under the profile, once an owner has spoken; before, and with the lines off,
nothing does".

## Open

- Not watched in the game yet.
- The words are the ones at the task's start: an owner who changes language during a task is
  followed by the next task (as the field's description always was).
- With several owners in different languages the latest words win for every agent of the process.
