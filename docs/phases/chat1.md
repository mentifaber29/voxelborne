# Round chat1: status lines in public chat

The owner, 2026-11-23:

> as a kind of final basic feature i'd also like the agent's chat messages, like a real agent he
> should always write his messages into the chat too, meant for another player who is also on the
> server, in which he just says briefly what he's doing. [...] at the start e.g. [...] the
> broken-down plan with the steps, short and to the point, and for the single steps also short, like
> "i'm looking at the surroundings" for explore or so [...] the rest of the requests and responses
> should stay unchanged of course [...] and also check how my multiagent mode currently works, the
> agents already communicate with each other there, where does this communication take place?

## 1. What there was

- **The body** ([`src/body/talk.ts`](../../src/body/talk.ts)): `mc.chat` (public) and `mc.whisper`
  (`/msg`), at most 256 characters, a token bucket per bot (a burst of 5, then one line every
  1.2 s, well inside the vanilla kick limit). What other players type comes in as `heard` events,
  the speaker read from the line as the server formats it.
- **The talker** ([`src/brain/talk/`](../../src/brain/talk/), 5c): the desk decides which line is
  addressed to the bot and worth a model call (owners always, teammates at most every 15 s,
  strangers once a minute); the model answers with `say` (a whisper unless the player spoke in
  public), `take_task`, `order`, `share_task`. Code whispers its own acks and reports ("Got it:
  ...", "Done: ...", "Taken from the board: ...").
- **A team** (5d: `--bot Alex --bot Sam`, or `BRAIN_TEAM` for agents elsewhere): the agents share
  `board.json` in the world's memory directory (team tasks, claims, and every 5 s each member's
  position, health, what it carries and what it does) and the world's memory. They talk to each
  other in the game, by **whisper**: asking for items, acks, the board's notes. Code lines from a
  teammate are recognised (`CODE_LINE`) and cost no call.
- **Sub-agents** (5h, `--multiagent`): `spawn_agent`, `plan_split`, `message_agent`, `wait_agents`,
  `list_agents`, `close_agent`. Their messages and reports never touch the game: the hive delivers
  them **inside the process** (`Hive.deliver`), read before the receiver's next turn ("through the
  process, not the game's chat"); the console shows them.
- **What a player on the server saw**: an owner only the whispers to them (acks, answers, reports);
  everyone else a public line only when the model chose to answer a public line in public. Nothing
  of plans or steps, nothing of the teammates' whispers to each other, nothing of the hive's
  messages.

## 2. What was built

[`src/brain/talk/chatLine.ts`](../../src/brain/talk/chatLine.ts):

- **The field.** With the setting on, `update_plan` and `run_program` get one more field, `chat`
  (string or null; required, as strict function calling wants every field). Its description is the
  only new prompt text: one short line for the other players, the plan's steps in a few words, or
  what the program does in plain words ("I am looking around.", "I am looking for 5 gold."), no
  code, arguments or times; null when nothing is new; and that this line alone takes the language
  below, nothing else the model writes. The tools' own descriptions, every other tool, the system
  prompt, the first message and the tool results stay as they were; off, the tools are the very
  objects of before.
- **The language** (the owner's second word, 2026-11-24: "answer in the language of the request,
  which is then stored for the following ones [...] it behaves like a normal chatbot"): no
  setting. `ChatLanguage`, one for the process, keeps the owners' latest words to its agents: a line
  an owner says to the bot (whispered, naming it, or in a conversation with it; three words or more,
  so "ok" tells nothing), or the goal of a task typed at the command line (`--goal`, `--add`, queued
  by "cli"). Each task's field quotes those words ("in the language of your owner's latest words to
  you (...)"); before any, "in the language of your task's goal". The model picks the language from
  them. They stay for every later task of every agent of the process (a team, the director's
  workers, the hive's sub-agents, which never heard the owner themselves); a stranger's or a
  teammate's words never count. Kept in memory: after a restart the first words set it again.
- **When.** A plan's line once the plan is stored (a refused plan says nothing); a program's line as
  it starts. The loop never waits for a line.
- **Spaced out** (`ChatLines`, one per agent): a line is cut to 200 characters at a word, the
  characters the server kicks a player for (the section sign, control characters) and a leading `/`
  are taken out; at most one line every 5 s; while one waits, a newer step line replaces it and a
  new plan line replaces every line waiting; the same words again within two minutes are not said.
  The body's bucket keeps the server's own limit, shared with the whispers.
- **In its own name.** The agent ([`agent.ts`](../../src/brain/agent.ts)) says the lines from its own
  bot (`BrainBody.speak` with no player) for every task's loop; the director passes them to its
  workers (its own `set_milestones` and `run_next` carry no field). In a team every agent has its
  own; the hive's sub-agents get the setting as their root and say theirs from their own bots. What
  the agents tell each other stays where it was (whispers, the board, the hive's messages).
- **Not a word to anyone.** Another agent's status line is said to nobody, even when it names the
  bot ("I'm bringing Sam 3 iron"): the desk does not take it as addressed, so it costs no model call
  and stops no program. The agents of one process know each other's lines (kept a minute).
- **The console** of `npm run agent` and of the hive prints each line said (`-> chat: ...`); the trace
  has `chat_line`, `chat_line_dropped` (why: repeat, newer) and `chat_line_error`.

## 3. The switch

`BRAIN_CHAT` (README's environment table): `on` or `off` (nothing, and the tools as before); no
language setting. A wrong value stops the start with a message.

- `npm run agent`: **on** by default: the owner and other players watch it there.
- Eval runs (`brain`, `director`, with teams and sub-agents): **off** unless `BRAIN_CHAT` is set. No
  player reads an eval run's chat, and the line's runs (z1 and the hardening rounds) keep the
  requests of the runs before them, so their results stay comparable. `BRAIN_CHAT=on` for a run
  that should show the lines.

## 4. The cost

- **No model call of its own.**
- **Input**: the field's two descriptions add about 960 characters (~270 tokens; ~1,100 and ~300
  with an owner's line quoted) to the tools, the front of every request, so cached after the first; the
  model's own past calls carry their line (about 10 to 25 tokens each) in the conversation.
- **Output**: one short line per `run_program` and per changed plan, null otherwise: about 10 to 30
  output tokens a program. For a run of 300 programs about 6,000 to 9,000 output tokens. In the
  live check a task of 5 calls had 530 to 600 output tokens in all, the same task with the lines off
  587 (one run each: within what runs vary).

## 5. Tests

[`chatLine.test.ts`](../../src/brain/talk/chatLine.test.ts) (18) and one in
[`spawn.test.ts`](../../src/brain/spawn/spawn.test.ts):

- the setting (default on for the agent, off for the eval; on, off; any other value refused);
- the language: three words or more, the latest wins, cut; from chat only an owner's line to the bot
  (not a stranger's, a teammate's or an owner's line to another agent); a task typed at the command
  line gives its goal, a task from chat does not; the words stay for later tasks and agents;
- the tools: only the field is added (every other tool the same object, the two without the field
  deep-equal to before, strict rules, the originals untouched), with and without the owner's words;
- the line: whitespace, quotes, the section sign, control characters, a command, too long, empty or
  not text;
- spacing: the gap, the newest step line wins, a plan and its first step both said (plan first), a
  new plan drops waiting lines, repeats, an error, close;
- the loop: off, the requests are exactly as before (tools and system prompt); on, the lines come from
  the answer, the requests differ only by the field and the model's own lines, the programs, plan
  and tool results are the same, no call more; a refused plan and an empty program say nothing; with
  talk and a team the same;
- the agent says them from its bot in its own name; without the setting, or without a voice, its
  tools are as before; the director's workers get the field, its own tools do not;
- the desk: a teammate's status line that names the bot costs no call, its question still does, a
  player's same words are theirs;
- the hive: parent and sub-agent each say their own line from their own bot, both in the owner's
  language (the sub-agent never heard the owner); the report between them is not said in the game.

`npx tsc --noEmit -p .` and `npm test` green (1,609 passed, 2 skipped). One run before that failed
only the 6g presenter's real-time tick test (`lookAt resolves on the same tick ...`, 14 against 15
ticks), which fails on the untouched base 7b40eb1 too (3 of 4 runs there): flaky, not this round's.

## 6. The live check (2026-11-24, the owner's word: a ninth server)

Server 9 started alone in Docker (`docker compose -p voxelborne-server-9`, ports 25573 and 25583,
the old world of `server-data-9`), no other server touched; `npm run agent` with `MC_SERVER=9`, the
memory in a scratch directory, the owner as owner. The server log's chat:

- **One agent**, "Craft a wooden pickaxe." (5 model calls, 31 s), its lines in German:
  `<Alex> My plan: gather birch wood, make a crafting table and sticks and craft a wooden pickaxe.`,
  then 5 to 13 s apart "I'm gathering birch wood for the tools.", "I'm making planks, a crafting
  table and sticks out of the birch logs.", "Now I'm making the wooden pickaxe." Plan titles and code
  stayed English, but the finish summary and `criterion_observed` came out German: the lines pulled
  the rest along. The field now says that this line alone takes its language; the next run's summary
  was English again.
- **A team** (Alex and Sam, two tasks on the board): each said its own plan and steps from its own
  bot. Every status line of the other was `addressed=false, listen=false` on the desk, also "I'm
  waiting a moment for Alex ..." and "I'm giving Sam the planks he asked for ..." (both in German):
  no model call, no program stopped. The model's whispers to the teammate were German in the first run (the same pull); with
  the wording above, the later team runs wrote no whisper to judge it by.
- **The spacing** (the traces): a program's line waits while the last line is younger than 5 s, so
  the plan and the first step, given in one answer, came exactly 5.0 s apart, and so did a step
  that followed a quick program; slower programs gave 11 to 28 s. In Sam's stone shovel task a 2 s
  program's line ("I'm turning birch wood into sticks.") still waited when the next program
  started and was dropped for the newer one ("I'm making the stone shovel at the crafting table.",
  said 5.0 s after the line before). No line was dropped as a repeat: the model wrote new words or
  null. 4 to 8 lines a task; nothing near the server's limit, no kick.
- **The language**, after the owner's second word: "Build me a wooden sword." (in German) typed at
  the command line gave German lines, "Craft a wooden shovel." English ones ("My plan: gather birch wood, make
  planks and sticks, then craft a wooden shovel.", "I am gathering birch logs for the shovel.").
  The German task's finish summary was German; so was the same task's with `BRAIN_CHAT=off`: that
  is the goal's language, not the lines'.

## 7. Open

- The owner's words in chat setting the language were tested in unit tests, not live (no second
  player to speak); the command-line goal was.
- **Teammates elsewhere** (`BRAIN_TEAM`, another process): their status lines are not known here, so
  one that names this bot is heard as a teammate's line (at most one call every 15 s, as before for
  any teammate line). Within one process (`--bot A --bot B`, the eval's teams, the hive) none.
- Orders (come, follow, give) and the wait between tasks say nothing new: they have no model answer
  to take a line from, and their acks are whispered to the owner as before.
