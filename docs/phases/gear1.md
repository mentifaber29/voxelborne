# Round gear1: what the agent wears, in a chat answer and in a give

The owner, 2026-12-08, in the game after pvp1's start (Dieter in an iron helmet, chestplate and boots, a
shield in the off hand):

> why doesn't the agent see that he himself is wearing armour? normally he could always take it off
> and give it to someone, but now he says he has none, although I can see that he's wearing some

The agent's console (`runs/2026-12-08_agent_Dieter.jsonl`), six lines of the owner in two
minutes, each answered by a chat turn. The talk was German and is given in English (the
measurement below gave the model the same German lines):

| The owner | Dieter |
| --- | --- |
| give me the armour back | I don't have any armour on me, just the stuff from the drops. |
| give me all your gear | Armour, I don't have any on me. Just blocks, wood and coal. |
| take off all your pieces of armour and give them to me | ... none is listed in my inventory. |
| check whether you're wearing a helmet and take it off | I'm not wearing a helmet; there isn't one in my inventory either. |

## The cause

Two things, both older than this day's rounds.

1. **The facts of a chat message** (`TaskAgent.facts` in `src/brain/agent.ts`, since 5c) named the
   twelve kinds the agent carried most of: "carrying sandstone 33, coal 18, andesite 17, sand 15,
   diorite 11, cobblestone 9, birch_log 8, birch_planks 5, raw_copper 5, oak_log 5, torch 4, stick 3".
   A piece of armour, a tool, a weapon: one of each, behind the blocks. What it wore stood nowhere
   (a task's observation has "Armor: ...", a chat turn has only the facts). With a small inventory
   the armour was among the twelve, which is why it "always could".
2. **`mc.give`** (`src/body/give.ts`) counted a worn piece as carried and then looked for the stack
   to throw only in the inventory's own slots (mineflayer's `items()` and `toss`: slots 9 to 44). A
   piece on the body or in the off hand was never thrown: "the iron_helmet did not leave the
   inventory".

## The change

- The facts name every kind carried (41 at most, the rest counted: "and 4 more kinds"), and, when
  something is worn or held, one more line: "- of what you carry you wear: head iron_helmet, chest
  iron_chestplate, feet iron_boots, off-hand shield; in your hand: nothing. These are yours to hand
  over like anything else you carry (give takes a piece off by itself; several kinds at once are a
  task)". With twelve kinds or fewer and nothing worn or held, a message reads as before, word for
  word.
- `give` throws what lies loose first and then the worn piece: clicked out of its slot (5 to 8, 45)
  and dropped outside the window, as a player takes it off. No command, no free slot needed.

## Measured

- **The real working model** (openai:gpt-6-luna, a `Talker` on a fake body, Dieter's profile, the
  game's inventory; a scratch script, not kept). With the facts of before: "give me the armour
  back" got `order(give 1 armor)`, an item that does not exist, and a task "Get 1 armor and give
  it to Ada". With the facts as they are, six lines (German, as in the game; given in English), six
  right, 1 to 3 s a call:

  | Line | Answer |
  | --- | --- |
  | give me the armour back | a task: "Give Ada the iron helmet, iron chestplate, and iron boots I am carrying." |
  | check whether you're wearing a helmet and take it off and give it to me | in German: "Yes, the helmet's still on. I'll take it off and give it to you.", `order(give 1 iron_helmet)` |
  | give me all your gear | a task: "Hand over all carried items to Ada, including worn armor and shield." |
  | what are you wearing right now? | in German: "... The armour's on, the shield too." (no tool) |
  | give me your armour (none worn) | in German: "Don't have any armour on me, ..." (no order) |
  | give me 5 cobblestone | `order(give 5 cobblestone)`, the armour stays |

- **The server test** (`src/body/talk.itest.ts`, the new case, with a second player): the helmet
  worn, a chestplate worn and one loose, a shield in the off hand. The helmet given: off the head.
  One chestplate of two: the loose one, the worn one stays on. "all": the worn one too. The shield
  out of the off hand. The other player picked up all four. 4 of 4 tests of the file.

## Tests

- `src/brain/talk/gear1.test.ts`, three tests on the scripted model and the fake body: the game's
  inventory (every piece among the carried, the line of what is worn and held); nothing worn and
  nothing held (no line, the message as before); 45 kinds (41 named, "and 4 more kinds").
- `npm run typecheck` clean; the brain's unit tests 403 of 403, the OpenAI request snapshot
  unchanged.

## Open

- Not tried in the game: the owner's running agent is on the code of before until it is started
  again. The task the model takes ("give the helmet, the chestplate and the boots") was not run
  with a model; its `mc.give` calls are the server test's.
- An owner's give order holds one kind (`order`'s `item`); a second order in the same turn takes
  the first one's place, so several kinds are a task, as the facts' line says.
- An eval run's chat turn reads the new line too when its bot wears or holds something, and more
  than twelve kinds in full: no scenario was run after it.
- `give` takes the worn piece only when no loose one is left. Nothing puts armour on again by
  itself after a give that was a mistake; `mc.wearArmor` does.
