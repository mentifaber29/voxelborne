# Round cm1: the whole run with the task as a player writes it, "Complete Minecraft"

## The case

The owner's word of 2026-12-13, for the next batch in the cloud (24 runs of Toby, each in a new world):
the goal is to be only "Complete Minecraft", as a real player would write it. z1's goal names the
dragon and the start ("Kill the ender dragon. You start as a new player ... everything from the first
log to the End is yours to do.").

`EVAL_GOAL` (rt8) gives a run another wording of its scenario's task, but only a check run: a run with
another goal than its scenario's is no run of that scenario for the statistics, and a check run leaves
no record there. The batch's runs are to be counted.

## The change

- `z1-complete-minecraft` in `src/eval/scenarios/index.ts`: the goal `"Complete Minecraft"`, the rest
  z1's word for word (fresh world, start at the world's spawn with nothing, success the dragon dead and
  home, ten hours and 3000 calls, the stages at 4 and 8 hours, `vanilla` perception, the end at the first
  death but the allowed ones). Its runs are counted under their own id, apart from z1's.
- `src/eval/cm1.test.ts` holds everything but id, title and goal equal to z1's, so a later change of
  z1's rules reaches it or fails the test.
- `src/brain/router.series.ts`: a scenario whose success is the dragon dead and home is labelled a run
  for the dragon whatever its words (the other such scenarios begin "Kill the ender dragon." and keep
  their labels).

That the task is a run for the dragon is the task router's word (rt1; asked in an eval run since rt3).
rt8's check run of "complete minecraft" on z1's start: a dragon run by the model ("complete Minecraft,
which means playing through to and killing the Ender Dragon"), its plan and packs as the scenario's own
goal's. When the router's call fails the net is the English word list, which sees no dragon in these
words: such a run starts without the body's End-run rules (`isEndRun`).

## Tests

- `npm run typecheck` clean; the unit tests that go over every scenario (`cm1`, `eval`, `stages12g`,
  `endExit14m`, `ladder`, `testWorld21h`, `vanilla`, `bowLock`, `goldHelmet11s`, `runDescriptionEval`,
  `packs`, `goals`): 99 of 99. Three of them list scenarios by id and name the new one now (the
  scenarios with their own perception, with stages that count rods and pearls, and with the dragon's
  death as success).
- No eval run in this round: the batch is the measurement (`npm run cloud -- run -s z1-complete-minecraft`).

## Open

- The model is told no more than the words: not that it starts with nothing in a fresh world, nor that
  the run counts only when it comes home through the exit portal (z1's goal does not say the latter
  either).
