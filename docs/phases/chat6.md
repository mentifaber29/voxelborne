# Round chat6: the owner's last lines, twenty words of them, tell the language

The owner, 2026-12-14, after a sub-agent's first lines in a game were Turkish:

> also, a spawned sub-agent just spoke Turkish at first, why is that?

and, told what the sub-agent had been given:

> maybe I should just make it a bit longer in the prompt to the sub-agent, where my last chat line
> was inserted. I mean that I maybe always send along at least the last 20 words, if there are
> any, and not just dumbly the last line, which has few or imprecise words. that way the model
> simply has more context to work out the language from

## The case

The run (`runs/2026-12-13_agent_Sara.jsonl`, a sub-agent of Toby's bridge, gpt-6-luna):
Sara's first four lines in public chat were Turkish ("toby'ye geliyorum, sonra köprüden uzakta taş
kazacağım."), the fifth and every later one German. Emma, started by the same plan with the same
words, wrote German from her first line.

## The cause

What a sub-agent knows of the owner's language is one sentence under its profile (chat3) and the
`chat` field's description, both quoting the owner's latest line to the agents:

> The players on this server write in the language of this line, the latest an owner wrote to the
> agents here: "use 2 sub-agents to gather the material" [said in German]. Your lines in public chat ...

The quoted line is German. Everything else in the start
is English (the goal, written by the planning step; the profile; the
instructions). Nothing in it is Turkish: the system prompt and the first message hold no Turkish
letter and no word of Turkey. The language is told by nobody: the model reads it off the line,
and this line is seven words, lower case, no umlaut, two of them ("subagenten", "materials") no
plainly German words. Why Turkish is not in the trace; that the line alone is too little is
measured below.

## The change

- `ChatLanguage` (`src/brain/talk/chatLine.ts`) keeps the owners' last lines that tell a language
  (three words or more, as before; six lines at most, each cut at 100 characters; a line noted
  again, as by every agent of the process that heard it, is one line, where it was said last) and gives the latest with as many before it as it takes to have twenty
  words (`LANGUAGE_WORDS`), oldest first (`lines()`). A latest line of twenty words stands alone,
  as before.
- `chatLanguageRule`: one line is said in chat3's words, byte for byte. Several: "The players on
  this server write in the language of these lines, the latest an owner wrote to the agents here
  (oldest first): "...", "...". Your lines in public chat (...) are in that language (the last
  line's, should they differ), in your own tone, ...".
- Where the words are quoted as one text they are joined by " / " (`words()`): the `chat` field's
  description, the line for a player who hit the bot and wrote nothing (pvp1), the voice of a
  code line to a player who wrote nothing to this agent (chat2).
- A team's worker processes are told the lines as they are (`Hive.chatWords`, a line break between
  two; `ChatLanguage.put` on the worker's side).

## Measured

Sara's recorded start (the system prompt and the first message from her trace, the core tools
with the `chat` field in the profile's voice, openai:gpt-6-luna, one call each), the language of
the `chat` line of the first call. The lines before the latest are the owner's of that game, both
said in German: "build a bridge over this ravine here where I stand, it should be 5 wide with a
railing" and "she is with me" (a one-word "yes" between them, also German, tells no language and
is no line).

| What the start quotes | German | Another language |
| --- | --- | --- |
| the latest line alone (as recorded) | 73 of 80 | 7: Turkish 6, Japanese 1 |
| the three lines, the round's words | 79 of 79 | 0 (one more start looked first and said no line) |
| the three lines, without "(the last line's, should they differ)" | 40 of 40 | 0 |

Where the owner's lines are of two languages (the same start, the lines changed by hand):

| The lines | The round's words | Without the bracket |
| --- | --- | --- |
| German, German, then "use 2 sub-agents to gather the material" | German 48 of 48 | German 39 of 40, Turkish 1 |
| English ("use 2 sub-agents to gather the material", "it should be five wide with a railing on both sides"), then "she is with me" said in German | German 23 of 24, English 1 | German 33 of 40, English 6, Spanish 1 |

The bracket stays: with it no start of 72 left the owner's two languages. It does not do what it
says in the first row: one English line after two German ones leaves the lines German.

- Unit: `src/brain/talk/chatLine.test.ts` (the lines kept and given; the rule for one line as
  chat3's and for several; the first message and the field of a task's request), the stand-ins of
  `src/brain/talk/hits.test.ts`. `npm run typecheck` clean.
- `npm test` (before the last edit, a line noted again counted once; the touched files run again
  after it): 5894 of 5910 passed, 12 failed, none of them in `src/brain/talk` or the sub-agents.
  The machine was loaded (a game, the replays; load average 17). Run again on their own, the
  eight of `src/body` passed (`jumps10c`, `magmaColumn8h`, `waterBridge13f`, `vines19f5`;
  `veinFloor13b` and `lavaHandover10z` each alone); `offLoop28c4` and three of `src/supervisor`
  fail on the commits before this round too (sub5's record).

## Open

- Not seen in a game. The replay asks with the core tools only, as chat3's did; a sub-agent's real
  request has the spawn and talk tools too.
- An owner who changes language is followed once the new language has most of the quoted words,
  two or three lines later, not at the first line as before the round; which of two languages a
  mixed quote gives is the model's reading (the table). Two owners of two languages who write in
  turns give such a quote all the time.
- One language for the process, as before: the owners' lines to its agents, whoever of them wrote.
- What agents write to each other (`message_agent`, a part's goal) has no language rule and was
  English from the sub-agents and mixed from the root in that game: no player reads it in the game.
- The first line of a start is not checked by code: a model that picks another language all the
  same is told nothing.
