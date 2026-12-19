# Round mem1: what happened, in a chat answer

The owner, 2026-12-08, after the game of gear1's start:

> what about the agent's memory? he had just killed me, but afterwards he apparently no longer knew
> that it had happened, doesn't he get the last chats shown somehow?

The run (`runs/2026-12-08_agent_Dieter.jsonl`): the owner hit Dieter four times while it handed
its gear over, the body took the owner for a foe (pvp1) and fought: `arm_up`, then `defend: attacked by
player from 1.5 blocks`, ended `killed player`; the server wrote "Ada was slain by Dieter" (the owner's player, by the name the project gives an owner).

The talk was German and is given in English (the measurement below gave the model the same German lines).

| When | The owner | Dieter |
| --- | --- | --- |
| 2 s after | what's that supposed to mean | You wanted the complete gear and tools; I gave them to you. What exactly do you mean? |
| 31 s after | you killed me | No, I didn't kill you. You hit me, and I gave you the gear. That was all. |
| 59 s after | really not? the chat says ... was slain by dieter | Oh, right, if the chat says so, ... then my memory was off. |

## The cause

A chat turn's message holds the talk with that player (its lines and the agent's, the hits as marks)
and the facts: where the agent is, what it carries, its task, the queue, "tasks ended lately" by their
goal and outcome. It does get the last chats. What it never got is what happened: the body's own
reactions (a fight, a flight, a meal, a death) and the server's lines go to a task's turn with a
program's result (`renderEvents`), and while the agent waits they went to the trace only
(`agent_idle_events`). The kill was the body's, between two turns of nobody.

Two smaller holes beside it: an ended task was told without what it came to (after "Kill ..." the
agent did not know it had picked the armour up as drops), and the list was the process's own, empty
after every start.

## The change

- `src/brain/talk/lately.ts`: the agent keeps the last things that happened, from its body's events
  (`Lately`, read with every poll of the agent and before the facts are written): a reaction of the
  body with its outcome, a server line (deaths, joins, advancements), a death, a respawn, a change of
  dimension, a player's first hit and the hit that makes a foe. No hurt and no spoken line (the talk
  has those). The last 15 minutes, 14 lines at most, 260 characters each, a line that repeats told
  once (`LATELY`).
- The facts of a chat message end with them, each with its age, under a head that says whose they
  are: "- what happened in your last 15 minutes, oldest first: your body's own record (it fights,
  flees, eats and strikes back by itself while you work or wait; that was you: tell of it as "I",
  never as "my body") and the server's own messages. A fight, a kill or a death that is not among
  these did not happen in that time:". The last sentence only when the lines are all that was kept.
  Nothing happened: no head, no line, the message as before.
- "tasks ended lately" says when and what each came to: `"<goal>" finished 25 s ago: <summary>`
  (the goal 160 characters, the summary 220). With fewer than three of the process's own, the
  journal's entries of the last day stand in (`TaskStore.journal`), so a start forgets none.

## Measured

The real working model (openai:gpt-6-luna, a `Talker` on a fake body, Dieter's profile, the game's talk
and facts; a scratch script, not kept), seven lines with the facts as they are, seven right, 0.8 to
4.4 s a call (the lines and the answers were German; they are given in English):

| Line | Facts | Answer |
| --- | --- | --- |
| you killed me | the game's (before mem1) | "Sorry, it wasn't on purpose." (it does not know; in the game: "No, ...") |
| you killed me | the kill told | "Right, you died. You had hit me several times, then I defended myself ..." |
| what's that supposed to mean | the kill told | "You hit me first, then four more times. I fought back. ..." |
| why did you attack me? | the kill told | "You hit me first, then kept on hitting four more times. I only hit back; ..." |
| you killed me | a zombie's fight only | "Didn't kill you; I only fended off a zombie earlier. ..." |
| what have you just been doing? | a zombie's fight, a meal | "Just finished off the zombie and ate something after. Now I'm waiting for work." |
| what did you do last? | a task of 14 minutes ago, from the journal | "Last, I finished off the three zombies at the gate. ..." |
| get me 5 oak logs | a zombie's fight | `take_task`, as ever |

The head's first wording ("... and what it did is yours: you did it") got "my body hit
back" and, with no kill told, "If you bit the dust there, sorry"; hence "tell of it as
"I"" and the sentence about what is not among the lines.

## Tests

- `src/brain/talk/mem1.test.ts`, three tests: what each kind of event is to this memory; the lines
  kept (oldest first with their age, a repeat once, 20 minutes old out, 40 new ones cut to 14 with a
  head that does not say "all"); a chat message after a task and a fight while waiting (the summary
  and its age, the two lines), and after a new start on the same memory (the task from the journal,
  no head).
- `npm run typecheck` clean; the brain's unit tests 406 of 406, the OpenAI request snapshot unchanged.

## Open

- Not tried in the game: the owner's running agent is on the code of before until it is started
  again.
- What happened is the process's memory: a start forgets the last minutes (the ended tasks it keeps,
  from the journal). A sub-agent in a worker process keeps its own.
- The body's words call a player it fought "player" ("killed player"); who it was stands in the
  server's line and in the line of the hit that made the foe, which the model put together in every
  case measured.
- Only the facts of a chat message have these lines. A task's own turn reads what happened with its
  programs' results, as before; a task that starts after a fight between two tasks is not told of it.
- A chat message is longer by up to 14 lines; an eval run's chat turn reads them too, and the ended
  tasks' summaries. No scenario was run after it.
