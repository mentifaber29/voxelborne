# Round rt7: whether a chat answer only promised an action is a model's word

The seventh round of the rebuild the owner asked for on 2026-12-13 (no fixed word list decides any
more, the lists stay as the net; `docs/phases/rt1.md`).

## The case

A chat turn acts only through a tool (`take_task`, `order`). A model that only says "I'll get it"
has done nothing, so such an answer to an owner gets one more call, for the action alone ("If Ada
asked you to do something ... call take_task or order now: saying you will do it does not do it").
Not every answer does: a second call after "I'm at (168, 52, 72)" once walked the bot to the player
again. Which answers are promises was `PROMISE` in `src/brain/talk/talker.ts` (`i'll`, `i will`,
`i'm going to`, `on my way`, `will do`, `right away`, `coming`) and "does not end with a question
mark". Since chat2 an agent answers in the language it is spoken to in: "Will do", "Be right there"
and "It'll be done", said in German, promised and were left at that,
and "I will not leave the portal now" was
taken for a promise.

## The change

- **One short call** (`src/brain/talk/promise.ts`: `PROMISE_SYSTEM`, the strict tool
  `judge_answer`, `judgePromise`): told what the player wrote this turn and what the agent said in
  answer, the small model says whether the answer takes on something to do in the game. It is
  asked after the answer was said, so the player waits for nothing; 6 seconds at most; the words
  (`promisedByWords`: the old list and the question mark) when there is no model, the budget is
  spent, or the call fails, is late or says nothing.
- **The chat turn** (`Talker.turnFor`, `Talker.promised`): asked only where the old words were
  (an owner's turn, first round, no tool but `say` called, something said). The second call and
  its text are as before. The trace has `talk_promise`.
- **Where** (`TaskAgentOptions.judgePromises`): on for `npm run agent`, its sub-agents and worker
  processes (the voice's small model, else the task's own). Off for an eval run: the words, as
  before, so the chat scenarios are unchanged.

## Model-facing text

New: `PROMISE_SYSTEM`, `judge_answer`, `promiseMessage`. Unchanged: everything the working model
reads; the second call's text is the same, it comes for other answers.

## Tests

`src/brain/talk/rt7.test.ts` (5): the call (strict tool, message, a hit with no words, the model's
word over the words both ways); the net; a chat turn with a judge (a German promise gets the
second call without `say` and takes the task; a refusal with "I will" in it gets none); not asked
where the answer acted, said nothing or was no owner's; a judge that fails, and no judge: the
words, as before.

## Measured (the real model, openai:gpt-6-luna; no agent in the game)

`src/brain/talk/rt7.series.ts`.

30 labelled exchanges (an owner's line and the agent's answer of words alone): 14 promises in
English, German and French, 16 answers that inform, refuse, ask back or promise only words, five
of them with "I'll" or "I will" in them. The words alone are wrong on 14 of the 30.

| Instructions | Runs | Wrong of 30 |
| --- | --- | --- |
| the first text | 1 | 2 (a report on its own work with a time, "after the iron I will smelt it": taken for promises) |
| a promise is of what the player just asked for; a report of its own work and what comes next in it only informs | 3 | 1, 1, 0 ("I'll bring it. Which kind do you want, stone or iron?" taken for a promise) |
| the question decides, not the promise beside it | 4 | 0, 0, 0, 0 |

A call takes about 0.9 s (30 at once) and 700 input tokens.

## Not tested, open

- No game, and no chat turn of the working model was run: what it says in German after the second
  call's English text is not seen.
- One short call more for every answer of words alone to an owner, after the answer.
- An answer that promises and asks in one line is no promise, as before ("I'll bring it. Where are
  you?"): the agent waits for the player's word.
- rt9: asked in an eval run too (`docs/phases/rt9.md`).
