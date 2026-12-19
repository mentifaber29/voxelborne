# Round chat4: for whom an owner's line is that names a sub-agent

The owner, 2026-12-08, with Dieter and three sub-agents in the game:

> how do i best handle the communication? that subagents only react when i call them by name is
> correct and good in itself, but whenever i write a message to e.g. leo or mention leo, dieter
> becomes active too. how do i tell that apart, i could e.g. write "give leo your pickaxe" or "leo
> bring me a pickaxe", the first message would be to dieter and the second to leo. how do i best
> tell that apart. or do i just block the normal chat communication with subagents and give
> instructions through dieter to the children?

and, to the design that was put to them (one ruling of the small model for a line that names a
sub-agent, the word rule as its fallback): "Yes, build it in".

## The case

Since own1 every player is an owner of every agent of `npm run agent`. A sub-agent listens to
lines with its name in them (`listen: "addressed"`, 12c), its root to every line of the owner
while one player is online (`BRAIN_LISTEN=auto`). So a line with a sub-agent's name in it was two
agents' at once (the owner's lines, in German):

- "what's leo still up to" was answered by Leo and by Dieter;
- "give leo your pickaxe", meant for Dieter, was Leo's too, and an owner's line cuts the
  running program of the agent it is for (`ownerSaid`), whatever the line is about;
- the line after ("ok come here", no name) was a reply in Leo's conversation and a line Dieter
  hears anyway: both came.

No word list tells the two meanings apart: "where is leo" and "bring me a pickaxe, leo" end
alike, "give leo ..." and "leo give ..." differ by the order of two words. A whisper
(`/msg Leo ...`) always was the one agent's alone and stays so. Closing the public chat to
sub-agents would have taken away the questions they answer best themselves ("where are you").

## The change

`src/brain/talk/addressee.ts`, one ruling per line for the whole team:

- **Which lines.** An owner's public line that names a sub-agent in the game; and the line after:
  a line with no agent's name in it from a player whose line before was ruled a sub-agent's, within
  two minutes (`FOLLOW_UP_MS`). Every other line is as before: no name, the root's name alone, a
  whisper, an agent's line, a status line.
- **Until the ruling the line is nobody's** (`ChatDesk.take`: `awaitsRuling`; not addressed, not
  listened to, not overheard). The agents the ruling names get it from their next poll as a line
  to them alone (`Talker.awaitRuling`), and only their running program is cut. The others never
  have the line; `talk_ruled` in each agent's trace says `mine` or not.
- **The ruling** (`askAddressee`): one call of the small model (the chat voice's,
  `BRAIN_ROUTER_MODEL` when one is named, else the working model) with the tool `say_addressee`
  (`for`, `why`). It is told the line, who wrote it, and the agents the line can be for with what
  each works on: the ones named and their leader; for a line after, the agents of the line before
  and that line. Its names are held to that list. The instructions (`ADDRESSEE_SYSTEM`): a line
  that speaks to an agent is that agent's; a line that tells someone to do something with or for a
  named agent is the one's who is to do it, the leader's when nobody else is named; a question
  about a named agent's own state is that agent's; several spoken to: each; the whole work with a
  name in passing: the leader's; a line after goes on with the talk or is the leader's; in doubt
  the leader alone.
- **Without the model** (no answer within six seconds, a failed call, no tool call, a spent
  budget, no model): `ruleByWords`. A name the line begins or ends with (after a greeting word) is
  spoken to; a name inside the line is the leader's; a line after is the agents' of the line
  before, as the ear had it before chat4. Something is always decided.
- **One ruling for the team.** The hive of the main process holds it (`Hive.addressees`, class
  `Addressees`): every agent that heard the line gets the same answer of one call, a ruling is
  traced once as `talk_addressee` (the line, who it could be for, for whom, by model or rule, why,
  the milliseconds). An agent in a worker process asks over the channel (`addressee` request,
  `workers.ts`, `workerSide.ts`); which names are sub-agents and which players are in a talk goes
  to the workers with the `agents` note every second.
- **The talk** (`Addressees.talks`): a ruling for a sub-agent opens it for that player, each line
  after that is ruled the same agent's keeps it, a ruling for the leader ends it.
- **A sub-agent's own conversation.** With the team's rulings a sub-agent takes an owner's line
  with no name in it only by a ruling, never as a reply in its own talk (the desk's "in
  conversation" rule): without a talk of the team's the line is its leader's, who hears it anyway.
  And a line that names another agent of the team is no reply to this one. The root's own
  conversations are as before.
- **Where.** `HiveOptions.rulings`, on for `npm run agent` (`cliHive.ts`), off for an eval run's
  hive and for an agent with no hive: there a line is for whoever is named in it or hears every
  line, as before chat4, word for word.

## Measured (the real small model, openai:gpt-6-luna; no agent in the game)

A team of four (Dieter; Leo, Sara, Emma with their parts as goals), German and English lines:

| Lines | The model right | The rule alone right | Mean time |
| --- | --- | --- | --- |
| 20 that name a sub-agent | 19 | 18 | 865 ms, 725 input tokens |
| 12 lines after, with the line before | 12 | 7 | 836 ms |

The one miss: "has emma brought the wood yet?" went to Emma (expected the leader, to whom the
wood goes; Emma can answer it too). The rule alone misses "what's leo still up to" (the leader
instead of Leo) and "leo and sara, come here" (Leo alone), and of the lines after every one that
begins something else ("after that build me a house of wood", "everyone stop"): it keeps them with
the sub-agent. (All the lines quoted here were German ones.)

## Tests

`src/brain/talk/addressee.test.ts`, eight tests on the scripted model and the fake body: who a
line can be for; the rule without the model; one ruling (the message, names held to the list,
every way the model can be away); the team's rulings (one call for all who heard the line, a
sub-agent that left); the line after (the talk opened, kept, ended, over after two minutes,
another player's line); the ear (`awaitsRuling`, and everything else as before); the ear after a
talk; and two `TaskAgent`s of one team hearing five lines of the owner: "give leo your pickaxe"
Dieter alone, "leo bring me a pickaxe" Leo alone, the line after Leo alone, a
ruling that fails the rule's, a line with no name and no talk Dieter alone.

`npm run typecheck` clean. `npm test`: 4,851 tests, the five that fail are the ones of before the
round (three of `src/supervisor` that expect Windows paths, `lavaHandover10z`, and `vines19f5`,
which passes alone and fails under the machine's load). The talk, spawn and agent tests (142)
pass with the option off in the spawn tests' hive, as an eval run has it.

## Open

- Not watched in the game yet: the owner's running agents are on the code of before until they are
  started again. No ruling was asked from a worker process outside the unit tests.
- The option itself has no test of its own: off is what every spawn test's hive runs with.
- A ruling takes most of a second; the line is taken up at the agent's next poll after it.
- A worker hears of a talk with the `agents` note, up to a second late: a line after written within
  that second of the first one's ruling is the root's.
- With several owners each has a talk of their own; two owners talking to the same sub-agent are
  not told of each other.
- A new task given to a sub-agent by name is that sub-agent's, as before (it takes it into its own
  queue). Whether such a task should go through the leader, with questions and short orders
  staying direct, is the owner's to say.
- A town's site managers and agents of another process know nothing of this team's rulings.
