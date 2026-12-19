# How it works

The agent has two halves. The **brain** is the conversation with the language model: it decides
what to do. The **body** is the bot in the game: it does it, and it keeps the bot alive in the
seconds between two decisions.

```text
   task in words
        |
      brain     the model's loop: plans, writes programs, reads results
        |
      body      runs each program in a sandbox; game actions, reflexes
        |
  Mineflayer bot  <-->  Minecraft: your world opened to LAN, or a server
```

## One turn

1. The model is asked, with the conversation so far and its tools.
2. It answers with tool calls. The main one runs a short JavaScript program; others keep the plan,
   save something to memory, say a line in chat, or end the task.
3. The body runs the program. Every `mc.` call in it is an action of the bot in the game.
4. The result goes back to the model as text: how the program ended, what it logged, what happened
   meanwhile (damage, a death, a reflex that took over, chat), and what the bot now sees.
5. Code checks the plan's open steps against the world. Then the next turn begins.

The dashboard's **Agents** view shows these turns as they happen.

## A program

This is the kind of program the model writes, here to get planks:

```js
const [tree] = mc.findBlocks("*_log", { maxDistance: 64 });
if (!tree) return "no tree within 64 blocks";
for (let tries = 0; (mc.inventory()[tree.name] ?? 0) < 4 && tries < 8; tries++) {
  await mc.collect(tree.name, 1, { maxDistance: 64 });
}
await mc.craft(tree.name.replace(/_log$/, "_planks"), 16);
return mc.inventory();
```

`mc` is the library of game actions, about fifty functions:

| Family | Examples |
| --- | --- |
| Looking | `mc.observe`, `mc.inventory`, `mc.findBlocks`, `mc.nearbyEntities` |
| Moving | `mc.goTo`, `mc.bridge`, `mc.pillar`, `mc.enterPortal` |
| Blocks | `mc.mine`, `mc.collect`, `mc.place`, `mc.stripMine` |
| Items | `mc.craft`, `mc.smelt`, `mc.equip`, `mc.eat`, `mc.deposit`, `mc.trade` |
| Fighting | `mc.attack`, `mc.shoot` |
| Whole skills | `mc.castPortal`, `mc.findFortress`, `mc.findStronghold`, `mc.gatherFood` |

A program runs in a sandbox that holds nothing but `mc`, a log and `helpers` (the functions the
agent saved, the knowledge packs' and a few built in): no files, no network, no timers. It has
two minutes unless the model asks for more, and ten at most.

## The plan

The model keeps a plan of up to 20 steps. A step can carry a condition that code can check, for
example "at least one `wooden_pickaxe` in the inventory" or "in the dimension `the_nether`".

This is the project's first rule: **the model decides, code checks.** A step is done when its
condition held in the game, not when the model says so. The same goes for the result of an eval
scenario.

## Reflexes

A program can run for minutes, and a creeper needs less than two seconds. So the body watches for danger
four times a second and reacts on its own, with about eighty reactions: flee, defend with the
shield, get out of lava or fire, surface for air, break a fall with a water bucket, dig in for the
night.

A reaction takes the body over and cuts the running program. The model reads what happened in the
program's result and goes on from there.

## Only what a player can do

The second rule: **the bot is a survival player.** It is never an operator and never uses an
operator or cheat command. Reach, line of sight and where a block can be clicked are enforced
below every action.
Something a player could not do counts as a bug, even when the server would allow it.

What the bot perceives is a setting, `MC_PERCEPTION`:

| Profile | What it sees |
| --- | --- |
| `open` (the default) | Blocks and mobs in the loaded chunks, through walls. Easier and cheaper. |
| `vanilla` | Only what is in sight from the bot's eyes, plus what it hears and what the F3 screen shows. |

The complete runs to the dragon were all made with `vanilla`.

## Memory and knowledge

- **Memory** is kept on disk for each world: places, notes on what the agent learned, and what was
  in the chests it opened. The helper functions it saved for its own programs go with it into every
  world. A short digest of it goes into every new task.
- **Knowledge packs** are Markdown files with facts and helper programs for kinds of tasks (the
  Nether, the End, villagers). The agent sees their titles and reads one when it needs it.
- **A long conversation is compacted** into a summary once it passes a size, so a task of hours
  stays within the model's context.

## What ends a task

- The model calls `finish`: the task is done, or it gives the task up and says why.
- You cancel it, in the dashboard's queue, with `npm run agent -- --cancel` or in chat as its owner.
- The spending limit you set in the dashboard is reached.
- An error stops it: the model's API refuses the requests (a wrong key, a used-up quota), or they
  keep failing for five minutes. Like a task the spending limit stopped, it stays in the queue as
  stopped.

Nothing else does: a task you give has no limit of turns or time of its own. That is why the
spending limit matters. See [Models and cost](./models-and-cost.md). Ctrl-C stops the agent, not
the task: it goes on at the next start.

## Going deeper

`AGENTS.md` in the repository's root is the map of the code: every directory, the conventions and
how to add things.
