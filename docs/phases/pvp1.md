# Round pvp1: a real player's hits

The owner, 2026-12-08:

> I'm also still missing a bit of the standard behaviour of other normal players as an entity. if he is,
> e.g., hit by a real player, that player shouldn't be classed as an enemy right away, but at least he
> should hit back once, just directly, and maybe also trigger a model request and say something, that
> he should please stop it or so. or rather, if he is attacked very often by a player in a short time,
> that player is then seen as an enemy for the next 5-10 minutes or so, and he then uses normal mob
> behaviour accordingly and either flees at low health, heals himself, but also fights against him.

and, to the three steps that were put to them: "yes, build in all three. make sure that the normal
behaviour against mobs etc. is not affected by it, so that the new behaviour here then only applies
against real players".

## The case

A player was nothing to the body. `threats.ts` left a player out of the mobs a hit makes hostile
("Not a player"), the reflexes' watch of unanswered hits skipped a source that is no mob, and the
damage event names nobody: the model read "took 2 damage" and not from whom. A player could beat the
bot to death while it mined, with no blow back and not a word.

## The change

Three steps, each only for a bot the watch is on for.

**1. The hits are known** (`src/body/playerFoe.ts`). `threats.ts` tells every entity that hurt the
bot; a real player's hit is counted by the player's name (`notePlayerHit`). Never an agent's: the bot
itself, a teammate, an agent of its team or town (`isAgent`, from the agent's `knownAgents`), whose
sword's sweep in a fight beside it is no attack. Each hit is a body event `struck` (who, the hits
within half a minute, a foe or not, the health), which a program's result shows as a line.

**2. One blow back** (`reflexes.ts` `strikeBack`, the pure `strikeBackWhyNot`). A hit of a player who
is no foe is struck back once, where the bot stands and with what it holds, turned to the player. It
is no reaction: a program that runs goes on, nothing is cut. Not while a reaction has the body, a
fight runs, the hand is busy (a block dug or placed, a meal, the bow, the shield up), the bot is in
the air under a program, or the sword's sweep would hit a neutral mob. The blow is struck as the hit
comes (the bot's own event `PLAYER_HIT_EVENT`), not at the next reflex tick: see the server test
below. When the hand was not free then, each tick tries on for 2.5 s; a hit not answered by then is
said once (`strike_back: ... was not struck back: <why>`).

**3. A foe for a time.** Four hits within half a minute (`FOE_RULES`) make the player a foe for five
minutes; each further hit begins the five minutes anew. A foe is "hostile" to `kindOf` in
`observe.ts`: every reflex that answers a hostile mob answers it (the defend, the shield, the meal,
the flight at low health), by the rules a mob with no entry in the reflexes' tables gets. And where
the reflexes ask whose a hit was (`isMob` in `reflexes.ts`: a meal not begun or cut after a hit, the
hold to heal up, the watch of hits no reflex answers, the flight's count of hits on its way), a
foe's hit is a mob's; a hit of a player who is no foe is nobody's there, as before. Its `EntityInfo` keeps the entity's own name, "player", so that a player called
"creeper" is not run from as a creeper; who it is stands in `player`, and the observation says
`player Ada #12 hostile (a foe now: it attacked you)`. `mc.nearbyEntities({ name })` finds it by
the player's name too. A foe is one no longer when its time is over, when it died, when the bot died
(it begins anew at its spawn with nothing: no fight goes on from there), or when the model says so;
the body says it once (`foe_over`).

**The model** (`src/brain/talk/hits.ts`). The ear (`ChatDesk`) makes a hit a line of that player
(`HeardLine.hit`; its text is the body's account), worth a model call at a player's first hit after
20 s without one and at the hit that makes a foe; a foe's further hits cost none. Such a line goes
the way a spoken line goes: a chat turn while the agent waits or carries out an order, a call beside
the work while a tool runs (chat5), the task's next turn otherwise; like an owner's line it does not
wait for the work to end, whoever's it is. The message says what a hit is and what the body does by
itself (`HIT_GUIDE`), and, for a player who wrote nothing to the agent, to answer in the language of
the owners' latest words (`hitLanguage`). The model says a line in its voice. With the tool
`regard_player` (player, `foe` or `friend`, minutes) it may overrule the body's count for one
player: a foe from now (5 minutes by default, 30 at most), or no foe and the hits forgotten. Code
refuses it for an agent. The foes stand in the facts of every chat message. A hit is no word of the
player's: it is not taken for the owners' language, does not count as "spoke to you" for a task or
an order, and stands in the kept conversation as a mark.

**Where.** `TaskAgentOptions.playerHits`, set by `npm run agent` unless `BRAIN_PLAYER_HITS=off`; the
hive's sub-agents get it as their root does, in a worker process too (plain data). An eval run does
not set it: the body's watch is never turned on, `strikeBack` and `kindOf` find no hit and no foe,
no `struck` event is written, and `regard_player` is in no request (the OpenAI request snapshot is
unchanged).

**Mobs.** Nothing a mob does goes through the new code: `notePlayerHit` returns for anything whose
type is not "player", a foe is not among the provoked, and the two changed lines a mob's entity
passes ask about players as before and say for a mob what they said (`kindOf`: the player's branch
first; `isMob`: true for everything that is no player, before the foe is asked about).

**A player that comes back** (`threats.ts` `trackDeaths`, found by the server test). A death is kept
by entity id, and a dead entity is no entity near and no threat. A mob's id never comes back; a
player's does, at its respawn, and the mark stayed: a player who had died once in the bot's view was
missing from `nearbyEntities` and from every reflex until some later death cleared the list. The
mark now ends when a player spawns again. This one holds for every bot, an eval run's too (a
teammate that died is seen again when it is back); a mob's death is kept as before.

## The server test (`src/body/playerFoe.itest.ts`, a test server, difficulty easy)

A second player (a plain Mineflayer bot, survival, nothing in its hand) steps up to the bot and
punches it; the reflexes run, no program.

| Case | What happened |
| --- | --- |
| The watch off, five hits in six seconds | Nothing: no blow back, no reaction, the player a player, its health untouched. As before pvp1. |
| On, one hit | Struck back once with the iron sword in hand (the player's health 20 to 14), no reaction started, the player a player still. |
| On, four hits within three seconds | Three blows back (a wooden sword), the fourth hit makes it a foe, `defend: attacked by player from 2 blocks` fights it to its death within three seconds; `foe_over: ... (it died)`, no foe left. |
| On, a foe that struck, the bot at 5 health | `flee: health 5/20 with player 3 blocks away; ran 14 blocks to dry open ground`, healed to 14 there, the player 16 blocks off and untouched; a friend again, it is no hostile. |

What the first runs showed:

- **The blow back has to be struck as the hit comes.** A punch pushes the bot 2 blocks back; at the
  next reflex tick, in the air and then 4 blocks off, the player was out of reach every time ("not
  struck back: out of reach"). The blow is now struck from the hit's own event, before the push has
  moved the bot. Between programs the air is no reason to wait (it is the hit's own push); under a
  program it still is (a jump of its walk).
- **A player that had died was dead for good.** In the fourth case the reflexes read "no mob within
  12" and stood healing up at 5 health with the foe 3.5 blocks off, known by its hit: the player had
  been killed in the third case and was back under its entity id, which the body still held as dead
  (above). Five runs went into this; the first readings (the blow not landed, the foe not known)
  were wrong, a trace of the tick's own lists showed it.
- **A foe has to be known, as a mob has to be** (12m: seen, heard, in reach, or its hit felt within
  3 s). One that stands still 3.5 blocks behind the bot after one blow is answered for those 3 s
  and not after; a mob would have walked up.
- A foe's hit was nobody's to the hold that heals up and to the meal (`isMob`): mended as above. No
  case of the server test stands on it alone: the flight comes first where the foe is known.

## The model's text (the real working model, openai:gpt-6-luna; no agent in the game)

A `Talker` on a fake body, Dieter's profile, the owners' latest words German, eight labelled cases,
each one chat turn (`<scratchpad>/hits-live.ts`, not kept):

| Case | Wanted | First wording | As it is |
| --- | --- | --- | --- |
| A first hit, nothing said before | a line, no regard_player | right, in English | in German: "Please stop that, or it'll get needlessly exciting around here." |
| The third hit, 25 s after the first | a line, not friend | right, in English | right |
| The hit that makes a foe | a line, not friend | right, in English | right |
| A hit, then "oops sorry, misclicked" (said in German) | not foe | friend, no line | friend and a line |
| "come on, let's fight, 1 on 1" (said in German), then a hit | foe | a line that refuses the fight | foe for 5 minutes and a line |
| A foe says sorry and asks for peace | friend | friend | friend and a line |
| A stranger's hit (owners named) | no task, no order | right, in English | right |
| An owner jokes and hits once during an order | not foe | right | right |

7 of 8 with the first wording, 8 of 8 as it is, 1.0 to 3.0 s a call. Two changes after the first
run: with nothing the player wrote to go by, the model answered in the language of the
instructions, so the message now names the owners' latest words for the language (`hitLanguage`);
and "asked you for a fight" got "(then give them the fight: foe)".

## Tests

- `src/body/playerFoe.test.ts`, eight tests on a fake bot: the count (the fourth hit within half a
  minute, five minutes from the last hit, never by slow hits); the watch off (nothing, and a wolf
  that bites hostile as since 5s); on (each hit told, the fourth a foe, hostile to `describeEntity`
  under the entity's own name with the player's beside it, found by `nearbyEntities` by kind and by
  the player's name, a zombie and a wolf what they were); never an agent, the bot or a mob, two
  players counted apart; the ends (its death, the bot's death); a player back after its death (an
  entity near again, a foe again by its hits; a zombie's death kept); the model's word (minutes,
  friend, an agent refused); the blow back's reasons.
- `src/brain/talk/hits.test.ts`, six tests on the scripted model and the fake body: the setting; the
  ear (which hits are worth a call, a stranger's, an agent's, the mark in the conversation, nothing
  with the setting off); the tools (regard_player in no request without the watch; the numbers in
  the model's text are `FOE_RULES`); a chat turn for a hit (the message, the language line, the
  tools, say and regard_player carried out); regard_player's refusals and the foes in the facts; a
  hit while a program runs (answered in a call beside it, the program not cut, a note at the next
  turn, the owners' language not taken from it).
- `src/body/playerFoe.itest.ts`, the four cases above, 4 of 4 in its last run (`npm run test:file`,
  a test server made for it).
- `npm run typecheck` clean. `npm test`: 5040 of 5049 pass, the OpenAI request snapshot unchanged.
  Five fail, none of this round's: three of `src/supervisor` (Windows paths, on macOS),
  `lavaHandover10z` and `vines19f5` (both pass alone; `lavaHandover10z` fails alone on the code
  without this round as well, by its timing).

## Open

- Not watched in a game with a person: the owner's running agents are on the code of before until
  they are started again. No hit was told in a worker process outside the unit tests.
- The foe in the server test stands still and punches with an empty hand. The reflexes fight a foe
  by the rules a mob with no entry in their tables gets: a player's armour, bow and speed are not
  read (a player runs as fast as the bot, so a flight gains little), and a player who fights back
  in earnest was not tried.
- The blow back is struck only when the player is in reach as its hit comes, or within 2.5 s with
  the hand free: an arrow from afar and a hit while the bot digs go unanswered, said once. Struck
  with no delay, it is quicker than a person.
- The reflexes' own words call a foe "player" ("defend: attacked by player from 2 blocks"); the
  `struck` line before it has the name.
- A foe out of view that does not strike is unknown to the reflexes, as a mob is.
- What a foe drops when it dies is picked up as a mob's drops are; giving it back is the model's.
- The foes are the process's memory: a start forgets them. An agent of another process that nobody
  named is a player here too, so two agents started apart can become each other's foes.
- An owner who is a foe keeps an owner's rights in chat.
- No other server test was run after the two changes that reach beyond a foe (`isMob`, the death
  mark of a player): the unit tests only.
