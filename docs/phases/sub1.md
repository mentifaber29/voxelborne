# Round sub1: `npm run agent` has sub-agents on, five agents, names with a profile

The owner, 2026-12-07, after a task "use five subagents" started none (sub-agents were off unless
`BRAIN_MULTIAGENT=on` or `--multiagent`):

> also change the defaults for subagents; the planner is supposed to decide whether subagents are
> used, but this should be on by default. max agents should simply be 5, and by default they should
> also get normal names like the ones from the list, with other profiles each

## What changed

- `src/brain/spawn/settings.ts`: `AGENT_SPAWN_DEFAULTS` (on, `maxAgents` 5, depth 2, 4 spawns a
  task, the names of `DEFAULT_AGENT_NAMES`: every profile of `profiles/` but the roots' MrBob and
  Dieter) beside `SPAWN_DEFAULTS`, which stays what it was. `loadSpawnSettings(env, flags, base)`:
  `npm run agent` passes the first, everything else (an eval run above all) reads the second, so no
  eval run changes. `BRAIN_MULTIAGENT=off` turns them off; `BRAIN_AGENT_NAMES` set and empty is no
  names (`<root>_s<n>`).
- `src/brain/cli.ts`: the default names lose a bot's, a teammate's, an owner's and a site manager's
  own name, and the list is said into the environment, where a town's site managers read what they
  deal among themselves. `src/brain/town/managers.ts` sets a child's list even when it is empty:
  unset, the child would take the default names another manager's builders have.
- `src/brain/spawn/hive.ts` (`pickName`): a name of the list that a player on the server has who is
  no agent of this process is passed over (two agent processes on one server, a person of that name).
- The dashboard's settings (`src/control/settings.ts`) and the Control page's launch form
  (`src/supervisor/runDescription.ts`, `kindDefaults`) show and send the same defaults for an agent;
  an eval run's stay off and 4.

## Checked

`npm run typecheck` clean; `npm test` 4810 tests, 5 failed, the same five as before the round
(three of `src/supervisor` on Windows paths, two of `src/body` that pass alone). New tests: the
defaults and what overrides them, every default name has a profile, the name passed over, the
manager's empty list, the dashboard's and the form's defaults.

## Open

- No run yet. With five agents the fifth is a worker process's (`BRAIN_AGENTS_PER_PROCESS` is 4,
  measured in mp1, and was not changed); `BRAIN_AGENTS_PER_PROCESS=5` keeps the team in one process.
- "Five" was read as the setting's own count, the root among them: four sub-agents at once. Five
  sub-agents beside the root are `BRAIN_MAX_AGENTS=6` and `BRAIN_MAX_SPAWNS_PER_TASK=5`.
- Every task's context has the spawn tools now, a small task's too: five tools more in each request.
