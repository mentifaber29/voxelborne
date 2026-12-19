# biome3: the badlands at a whole run's spawn get a new world too

## The case
cm4jc-01 (snapshot 6e1f0e28, series 5 of the owner's cm4 runs, `EVAL_SPAWN_CHECK=on`) spawned at (-22, 104, 28). Its
`spawn_biomes` record read eroded badlands 71 %, river 19 % and badlands 10 %. biome2 left the badlands out on purpose:
the owner had not named them. So the world was played.

The run found little wood and few animals. In 16 minutes the model went 1,150 blocks by boat looking for food and wood.
At its first night it had no armour, a wooden sword, 9.5 health and 15 acacia logs. Its flight from a spider and a zombie
ran into a husk and a parched and ended in water, in a pocket with no way out. Logs never count as wall blocks, so it
could not wall in. It was dead at 16.7 minutes.

## The owner's word (2026-12-15)
"Take these badlands into the spawn checker as well, so that they also lead to a restart right away."

## The change
- `src/eval/spawnBiomes.ts` `AVOIDED_BIOMES` has a fifth group, `badlands`, with `badlands`, `eroded_badlands` and
  `wooded_badlands`. The rule (more than two in three of the avoided groups together), the radius and the tries are
  unchanged.
- Wooded badlands are in the group too: they are the same family, with a few oaks on their plateaus. Taking them out
  again is one line.
- Snowy plains and groves are still played.
- The texts that name the groups say "desert, jungle or badlands": the eval's console line, the cloud's usage and plan
  lines, `.env.example`, `guide/evals.md`, `guide/cloud.md`, `guide/reference/settings.md` and AGENTS.md.

## Tests
- `npm run typecheck` is clean.
- `src/eval/spawnBiomes.test.ts`: the five groups and the three badlands names are avoided; snowy plains and the grove
  are not.
- With `src/cloud/plan.test.ts`, `src/eval/ownServers.test.ts`, `src/core/guide.test.ts` and
  `src/core/setupSkill.test.ts`: 59 of 59 pass.
- No server test: the survey and the verdict are biome2's, unchanged, and only the table grew.

## Open
- A badlands spawn cut short by the check has not been seen in a run yet. The first runs of the cm4 lanes on this line
  will show it.
