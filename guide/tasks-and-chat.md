# Tasks and chat

How to give the agent work, how its queue behaves, and how to talk to it in the game.

## Giving a task

A task is one sentence in plain words. Say the result you want, not the steps: "Put 8 iron ingots
into the chest next to me." The agent plans the way itself, and asks back once when a task is
unclear.

There are three ways to give one:

| Way | How |
| --- | --- |
| In the game's chat | Write it as a line of chat. See [Talking to the agent](#talking-to-the-agent). |
| With the start | `npm run up -- -- --goal "<task>"` |
| Into the queue | `npm run agent -- --add "<task>"`, or the agent's **Queue** card in the dashboard |

A building task (a house, a village) needs building switched on first. See
[Building](./building.md).

Some kinds of task come with knowledge and skills of their own: the run for the ender dragon, an
iron golem to build or to beat, the wither, a warden or an ancient city. There is nothing to switch
on. The agent reads from the task whether it is of such a kind, and every other task goes on
without them. What to expect:

- **An iron golem**: it builds one from iron and a pumpkin, or fights one it meets, from a hole the
  golem cannot reach into.
- **The wither**: it goes deep below ground, summons it beside an iron golem and mends the golem
  with iron ingots until the wither is dead. It has to have the three wither skeleton skulls
  already; it does not look for them by itself. The wither breaks the blocks around it, and one
  that outlives a failed fight stays in the world: ask for it in a world you can afford to lose.
- **A warden, an ancient city**: the hardest of them. It goes into the city only for such a task and
  keeps out of it in every other. Expect deaths.

## The queue

Every agent has a queue and works through it in turn. The queue is kept on disk, so it outlives a
restart, and its commands work whether the agent runs or not:

```bash
npm run agent -- --add "Get an iron pickaxe."
```

```bash
npm run agent -- --add "Bring me 16 cobblestone." --urgent
```

```bash
npm run agent -- --list
```

```bash
npm run agent -- --cancel 2
```

- A normal task waits its turn. An **urgent** one comes first: the task under way is set aside and
  goes on from its saved plan afterwards. A task given with `--goal` is urgent; for a team started
  with `--bot` more than once, it goes on the team's board instead.
- `--list` shows every task with its state: waiting, running, set aside, stopped, done or
  cancelled. `--cancel` takes the number or the id that `--list` shows.
- A task that an error or the spending limit stopped stays in the list as stopped. Start the agent
  with `--resume` to put such tasks back in the queue.
- When the queue is empty the agent stays connected and waits, with no model calls. Started with
  `--until-empty` it ends instead.

## Talking to the agent

Write in the game's chat, in the world the agent plays in. An **owner** can:

- **Give a task**: "get me a stone pickaxe", or "do this first: ..." for an urgent one.
- **Ask**: where it is, what it is doing, what is in its queue.
- **Give a quick order**, carried out at once: "come here", "follow me", "wait" or "stop", "give
  me 16 cobblestone", "get in" (into the boat or minecart you sit in, or onto what you name: "get
  on the horse") and "get out". A task under way is set aside for it and goes on afterwards. In
  your boat or cart the agent rides along. Where it has the first seat of a boat on the water, or
  sits on a saddled horse, it rows or rides where it is sent ("come here" included) and stays
  seated. A saddle it carries it puts on a tame horse by itself when it gets on; a horse that is
  not tame takes none.
- **Call a task off**: "cancel that", "forget the sword". The task under way stops, or a waiting
  one leaves the queue, for good, as `--cancel` does.

The agent answers in the language you write in.

### Who is an owner

With nothing set, every player in the agent's world is an owner. That fits a world you play
alone. To keep the agent to yourself where others can join, name the owners:

```ini
BRAIN_OWNERS=YourPlayerName,AFriend
```

Or for one start: `--owner YourPlayerName`. Anyone else then gets an answer at most, never a task
or an item. A name is no proof of who types, in a world opened to LAN as on the project's own
server: where others can join, read [Safety](./safety.md) as well. Other agents are never owners:
its own team's, and the agents that play beside it on the same server, which are its teammates
([Teams](./teams.md#a-team)).

### What it hears

`BRAIN_LISTEN` decides which public lines of an owner the agent reads:

| Value | Meaning |
| --- | --- |
| `auto` (the default) | Every line while only owners and agents are online. Once anyone else is there, only lines to it: its name in the line, a whisper, or a reply to it. With no owner named, every line while you are the only player online, and only lines to it once a second player is there. |
| `owners` | Every line of an owner, always. |
| `addressed` | Only lines to it, always. |

Players who are not owners always need its name, a whisper, or a reply to it.

### What it says by itself

While it works, the agent says in public chat, in a few words, what its plan is and what each
step is for. `BRAIN_CHAT=off` turns these status lines off; it still answers when spoken to.

## Personality

Every agent has a profile: a short text on who it is and how it writes in chat. It changes the
voice, and may change behaviour a little, since the model reads it in every context.

The agent uses the first of these that has text in it:

1. `profile.md` in its memory directory (`memory/<world>/agents/<Name>/profile.md`): write this one
   yourself.
2. `profiles/<Name>.md` in the repository, for the names the project ships.
3. `profiles/_default.md`.

A profile is at most 2000 characters. `BRAIN_PERSONALITY=off` gives the plain agent with no
profile, and the short lines its code writes (a "Got it", a report) are then in English.

## When someone hits it

A player's hit is struck back once and answered in chat. A player whose hits come thick, four
within half a minute, is treated as a foe for five minutes: the agent fights or flees as it would
with a hostile mob. `BRAIN_PLAYER_HITS=off` makes it ignore players' hits. It never fights an
agent of its own team or one that plays beside it on the same server.

## While it waits

With nothing to do, the agent costs no model calls. The one exception is at the start: with
building switched off, it says so once in chat when it has joined, and that line is one short
call. Its body still looks after itself:

- At dusk it digs itself in for the night and comes out in the morning. `--no-shelter` (or
  `BRAIN_IDLE_SHELTER=off`) makes it stand where it is.
- By day it looks around and walks a few blocks. `MC_COSMETICS=off` turns that off.

## After a death

The agent respawns and goes on with its task. It is told what it carried and where that lies, and
that dropped items are gone after five minutes, and decides itself whether to fetch them.

## Stopping

- **Ctrl-C** stops the agent. The task under way stays in the queue and goes on at the next start.
- **Cancel** a task to end it for good: `--cancel`, the dashboard's queue, or an owner's word in
  chat ("cancel that").
- **"stop"** in chat ends a "come here" or "follow me". It does not cancel a task. A "follow me"
  lasts until then: when the agent has to flee or fight on the way, it follows again afterwards.
  In a boat it rows after you, and where you go ashore it gets out, takes the boat along when
  nobody else sits in it, and follows on foot.
  It also ends when a new task comes, or when it has lost sight of you for 20 seconds; then it
  tells you so in chat, with where it stands.
