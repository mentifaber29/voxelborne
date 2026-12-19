# Round rt6: whether a line is spoken to the whole team is a model's word

The sixth round of the rebuild the owner asked for on 2026-12-13 (no fixed word list decides any
more, the lists stay as the net; `docs/phases/rt1.md`).

## The case

A team (several agents with one board: `--bot` twice, or agent processes beside each other, ag2)
answers a player's public line that names none of its agents once, through its leader, when the
line is spoken to them all. Which lines those are was `TEAM_WORDS` in `src/brain/talk/desk.ts`:
`team`, `everyone`, `everybody`, `all of you`, `both of you`, `you two`, `you all`, `y'all`,
`one of you`, `any of you`, `whoever`. English only: said in German, "come here, all of you", "you
two, stop it" and "which of you has iron?" were nobody's. And a word of the list anywhere made a line the team's:
"everyone on this server is asleep", "my old team played on another server".

## The change

- **One short call** (`src/brain/talk/teamLine.ts`: `TEAM_SYSTEM`, the strict tool `say_team`,
  `askTeam`): told the line, its writer, the team's agents and the other players on the server, the
  small model says whether the line is spoken to the agents as a group (or to everyone, them
  included). 6 seconds at most; the words (`teamByWords`) when there is no model, the budget is
  spent, or the call fails, is late or says nothing. `ruleTeam` asks once for a line and gives every
  agent of the process that asks within 15 seconds the same answer (two calls can differ, and then
  both or neither would take the line).
- **The ear asks only where the answer changes something** (`ChatDesk.take`, `asksTeam`):
  - the team's leader, for a line it would not hear anyway. While one person plays alone with the
    agents every line of theirs is heard (12c): there no ruling is asked, the line comes to the
    leader as before a line without a word of the list did ("naming no one ... you answer for the
    team: answer only when it is meant for you"), and the working model decides;
  - a member that does not lead, only while it is in a talk with the line's writer (the line is the
    team's and the leader's to answer, or a reply to that member);
  - a stranger's line only when one would be listened to at all (once a minute).
  Such a line is nobody's until its ruling (`HeardLine.awaitsTeam`); the Talker asks (`awaitTeam`),
  `ChatDesk.settleTeam` says what the line is to this agent then, and it comes out of a later poll,
  as a line ruled on for a sub-agent does (chat4). The trace has `talk_team`.
- **Where** (`TaskAgentOptions.teamRulings`): on for `npm run agent` (the voice's small model, else
  the task's own), so for its roots; a sub-agent has no teammates. Off for an eval run: the words,
  as before, so the team scenarios are unchanged. A line that names this agent and a teammate is
  the team's by the names, as before; no words in that.

## Model-facing text

New: `TEAM_SYSTEM`, `say_team`, `teamMessage`. Unchanged: how a heard line is described to the
working model (`describeSpeaker`). What changes for the working model is which description a line
gets: alone with one person, a line with a word of the old list is now "said in public chat,
naming no one (...; you answer for the team: answer only when it is meant for you ...)" where it
was "said in public chat to the whole team (you answer for it)". Measured below.

## Tests

`src/brain/talk/rt6.test.ts` (7): the call (strict tool, message, the model's word over the words
both ways); the net (no model, a spent budget, a failing, late or empty answer); one ruling for the
agents of a process; the ear with a ruler (the leader asks, a member only in a talk, the three
outcomes of `settleTeam`; what needs no ruling is as before: both named, one named, a whisper, a
teammate's line, one person alone, a stranger's minute); the ear without a ruler (the words); the
Talker (a line ruled the team's comes out as one to the whole team, one that is not never comes, a
ruler that fails leaves the words).

## Measured (the real model, openai:gpt-6-luna; no agent in the game)

`src/brain/talk/rt6.series.ts`.

**The ruling** (the small model; 40 labelled lines written by Ada to a team of Alex and Sam with
Bob on the server: 18 to the agents as a group in English, German and French, 22 to one hearer,
to Bob or to nobody, seven of them with a word of the old list or a name in them). The words alone
are wrong on 13 of the 40.

| Instructions | Runs | Wrong of 40 |
| --- | --- | --- |
| the first text | 1 | 1 ("both of you: back to the base": "could be addressed to others") |
| with the rule on a group spoken to with no name (count the agents and the other players) | 4 | 0, 0, 0, 0 |

A call takes about 1 s (40 at once) and 640 input tokens.

**The leader's chat turn, alone with the team** (the working model; six lines with a word of the
old list, each three times an arm): the arm before (no ruler: the words make the line "to the
whole team") against rt6 (the line comes as "naming no one ... you answer for the team").

| Line | before | rt6 |
| --- | --- | --- |
| "everyone come to me" | `order` come, 3 of 3 | `order` come, 3 of 3 |
| "team, I need 20 oak logs" | `take_task` for the team, 3 of 3 | the same, 3 of 3 |
| "one of you bring me a stone pickaxe please" | `take_task` for the team, 3 of 3 | the same, 3 of 3 |
| "whoever is free: get 16 cobblestone into the chest at 10 64 12" | `take_task` for the team, 3 of 3 | the same, 3 of 3 |
| "everyone on this server is asleep, weird" | answered with `say`, 3 of 3 | no tool, 3 of 3 |
| "my old team played on another server" | answered with `say`, 3 of 3 | no tool, 3 of 3 |

What the line asks for is done in both; a remark that only has a word of the list in it is no
longer answered.

## Not tested, open

- No game: a team with a person and a second player on the server was not played.
- Agent processes beside each other (ag2) each ask for themselves: one call a process, and two
  processes' answers can differ (then both leaders or none take the line; one process has one
  leader, so within it the answer is one).
- With two or more players on the server every public line of a player that names nobody costs
  the leader's process one short call.
- A line that waits for its ruling comes a moment later than the lines round it; a chat turn's
  "conversation so far" can then show a later line before it.
- `TEAM_WORDS` stays in the code as the net, and the chat turn's own instructions still name
  "team", "one of you", "whoever is free" as examples of a task for the team (model-facing text,
  no decision of code).
- rt9: asked in an eval run too, and shown in a game by `w25-team-chat-unnamed` (`docs/phases/rt9.md`).
