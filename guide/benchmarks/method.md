# How it is measured

Every published run was made with the project's own [eval harness](../evals.md), the same that
anyone can run. This page says under which conditions, what is counted, and where the figures have
their limits.

## The task

A scenario of the harness has a task in words, a start, a condition for success and a budget. Two
scenarios are whole runs. They differ in the words alone:

| Scenario | The task as the agent gets it |
| --- | --- |
| `z1-complete-minecraft` | "Complete Minecraft" |
| `z1-dragon-from-nothing` | "Kill the ender dragon. You start as a new player in a part of the world no one has been to, with an empty inventory: everything from the first log to the End is yours to do." |

## The conditions

- **A new world for every run.** The harness makes a server and a world of a random seed that
  nobody has loaded. The bot joins at the world's spawn as a player does. No command moves it,
  gives it anything or sets the time. The only exceptions are the oldest of the
  [picked runs](./whole-runs.md#dragon-kills-of-the-development-time), as their series says.
- **Hard spawns.** A series can refuse worlds whose spawn lies mostly in ice, snowy mountains,
  desert, jungle or badlands. Such a world is thrown away before the agent starts, five at most
  for a run. The conditions of a series say whether that was so.
- **A survival player's means.** The bot is no operator and uses no cheat command. Reach, line of
  sight and where a block can be clicked are enforced in code.
- **What it perceives.** With the perception `vanilla`, which whole runs use, the agent knows only
  what is in its bot's sight, what it heard, and what the F3 screen shows. With `open` it also
  finds blocks and mobs behind walls.
- **No human input.** Nobody plays along, and nobody answers the agent.
- **The end of a run.** It ends with the success, with the bot's first death, or at a limit. One
  kind of death does not end it: a death in the End with nothing left to use against the end
  crystals. The run then goes on from the respawn.
- **The limits.** A run is allowed ten hours and 3,000 model calls unless its series says less. It
  also ends after four hours if it was never in the Nether and saw no lava lake, and after eight
  hours without 7 blaze rods and 12 ender pearls unless it was in the End.

## What counts as a success

Code decides it on the world: the game has given the advancement for killing the ender dragon,
the bot has left the End through the exit portal, and it is in the overworld. That the model says
it is done counts for nothing.

## Two kinds of series

- **To finish the game.** The run has hours, and the question is whether the dragon dies and the bot
  comes home. These are the [whole survival runs](./whole-runs.md).
- **To find a fast run.** The run has three hours, and most of these series stopped the slow ones on
  the way. The question is whether it can be done in that time. These are the
  [search for a fast run](./fast-runs.md).

Both are played by the same rules and counted in the same way. They are shown apart, because a run
that was too slow for the second kind may have been good enough for the first.

## The rate of success

- **Every run that was played to its end counts**, whatever ended it: a death, the time limit, a
  give-up, an error of the agent, a lost connection.
- **Runs stopped early on purpose are neither successes nor failures.** Some batches were made to
  find a fast run, and a run that was far behind was stopped to save time and money. Nobody knows
  how it would have ended, so it is not in the rate. Because it is mostly slow runs that are
  stopped, the rate of the others can look better than the agent is. So the rule and the number of
  stopped runs stand with the series and, where a run succeeded, the rate it would have if none of
  the stopped ones had got there.
- **Three kinds do not count**, and are listed apart: a run that never started because its server or
  its setup failed, one that was cut off from outside because its machine was taken away, and one
  whose model stopped answering because the account's money was used up or its spending limit
  reached.
- **A run that was cut off is often started again** from nothing in the same world. Both are in the
  series, so a seed can stand there twice, and only the one that was played to its end counts.
- **The interval** is Wilson's 95% interval for the number of runs.
- **Selected runs have no rate.** A series of runs that were picked, for a video for example, is
  marked as such and stands after the complete ones.

## Time and cost

- **Time** is counted from the agent's start to the end of the run, in real time. The game runs at
  its normal speed, and it goes on while the model thinks.
- **Tokens** are added up call by call from the run's trace, for each model: the calls that work
  on the task and the small ones beside them.
- **Cost** is reckoned from the tokens and the providers' list prices, cached input and cache
  writes at their own prices, and prompts over 100,000 tokens at the higher price where a provider
  has one. It is no invoice. The prices used are on [Data and evidence](./data.md).
- The cost of the machine that runs the server and the agent is not in it.

## Limits

- **Few runs.** A whole run takes hours, so series are small and their intervals wide.
- **A moving target.** The agent changes often. A series describes the version it names.
- **The harness is part of the result.** With other actions, reflexes or knowledge packs the same
  model would do better or worse.
- **One author.** The project measures itself. That is why the conditions, the data and the code
  are open: check them, or make runs of your own.
