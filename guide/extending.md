# Extending

How to change what the agent knows and can do, from a text file to a new action. This page gives
the overview; the file `AGENTS.md` in the repository's root is the full map for contributors and
coding agents, with where each thing lives and how a change is checked.

## Without code

Four things are plain files.

**A personality.** A Markdown file of up to 2000 characters on who the agent is and how it writes.
See [Personality](./tasks-and-chat.md#personality).

**A model provider.** An entry in `llm-providers.json`. See
[A server of your own](./models-and-cost.md#a-server-of-your-own).

**A structure to build.** A schematic file (Sponge `.schem`) in `structures/`. See
[Building](./building.md#what-you-can-ask-for).

**A knowledge pack.** Facts that serve some tasks only are kept out of the system prompt, as
Markdown files in `packs/`. The agent sees the list of packs and reads one whole when its task
needs it. A pack is a header, the facts, and optional helper functions that programs can call:

````markdown
---
id: beekeeping
title: Honey without getting stung
for: collecting honey bottles and honeycomb
names: honey, bees, beehive, honeycomb
---
- A campfire under the hive keeps the bees calm while you collect.
- Honey level 5 shows as honey dripping from the hive.

## Helper nearestHive
Finds the nearest bee nest, else the nearest beehive: helpers.nearestHive().
```js
() => mc.findBlocks("bee_nest", { maxDistance: 48 })[0] ?? mc.findBlocks("beehive", { maxDistance: 48 })[0] ?? null
```
````

Keep a pack to facts you have seen hold in the game. `npm test` loads every pack. It fails until a
new pack's id is in the list in `src/brain/packs/packs.test.ts` and its header has a line
`scenarios:` that names existing scenarios that measure it, and, where its words match a
scenario's goal, until the table of marks in the same file has it. A pack that does not load, or
whose helper does not load, is left out with a warning on the console.

> [!NOTE]
> Everything the model reads is behaviour: a pack, a profile, a line of the prompt, a tool's
> description, an error message. A reworded line can change what the agent does. Change such
> text on purpose, and measure it with an [eval](./evals.md) before and after.

## With code

The code is TypeScript, run directly with `tsx`; nothing is compiled. The two halves:

| Directory | What is there |
| --- | --- |
| `src/brain/` | Everything the model touches: the loop, the tools, the prompt, the plan, memory, chat, teams, the model clients. |
| `src/body/` | Everything that acts in the game: the sandbox, the `mc` library, perception, the player rules, every skill and reflex. |
| `src/core/` | The conditions that code checks, and the world snapshot they run on. |
| `src/eval/` | Scenarios, the runner, traces. |

What a change needs, by kind:

| To add | Where |
| --- | --- |
| A game action (`mc.<name>`) | Its method on `McApi` and its binding in `src/body/api.ts`, its name in `src/body/program.ts`, its line in `src/brain/apiReference.ts`. The compiler fails while one is missing. |
| A reflex | A module with a pure decision function, wired into the tick of `src/body/reflexes.ts`. |
| A tool for the model | A tool definition with a handler, passed to the brain as an extra, the way the build tools are. |
| A condition for plans and scenarios | A case in `src/core/conditions.ts`; for plans also its schema (`CONDITION_SCHEMA_DEFS`) and its case (`parseCondition`) in `src/brain/plan.ts`, and a line in the system prompt (`src/brain/prompt.ts`). |
| A scenario | An entry in `src/eval/scenarios/`. |
| A built-in model provider | `src/brain/config.ts` and a client in `src/brain/llm/`. |
| A setting | Read it in the module that owns it, with a default in the code, and add it to [Settings](./reference/settings.md). It gets no line in `.env.example`, which holds only what a start needs. |

## Two rules that shape every change

- **The model decides, code checks.** Whether a plan's step with a check is done, and whether an
  eval run succeeded, is a condition evaluated on the world, never the model's word.
- **Only what a survival player can do.** The bot never uses an operator or cheat command and is
  never an operator.
  Reach, line of sight and where a block can be clicked are enforced below every action.
  Something a player could not do is a bug, even when the server would allow it.

## Checking a change

```bash
npm run typecheck
```

```bash
npm test
```

These two always: they need no server and no key. Beyond them:

- For a change in `src/body`, the server tests of the topic: `npm run test:file -- <file>`. The
  runner makes a test server for itself; Docker needs room for one, and `.env` needs
  `MC_EULA=TRUE`.
- For a change in what the model reads, an eval run of a fitting scenario. That costs money.

## This guide

The guide's pages are the Markdown files in `guide/`. They read on GitHub as they are, and
VitePress makes the website from them:

```bash
cd guide && npm ci && npm run dev
```

A new page also needs its line in the sidebar, in `guide/.vitepress/config.ts`, and in the
contents of `guide/README.md`. `npm test` fails until it has both.

## Licence and names

The project is under the MIT licence. A new dependency needs a licence that allows that: MIT,
BSD, ISC or Apache-2.0 are fine; one with copyleft terms (GPL, AGPL, LGPL) is the maintainer's
decision.

Minecraft is a trademark of Mojang. The project's name, its parts and its pages never carry
"Minecraft" as their name or the main part of it, and no file of the game (a jar, a texture, a
sound) enters the repository. The same holds for the names of model providers.
