# pearl1: 14 ender pearls the least, not 12

2026-12-15. The owner's words (translated): "And he should collect at least 14 pearls: 14 stands there as the target,
but the least is only 12 now."

## 1. The case

`vb-tobycm7-18-toby` (batch tobycm7, code `a90867c5`, `z1-complete-minecraft`; ruin1 has the rest of that run):

- 112.2 min: 7 blaze rods, then `mc.pearlHunt({ pearls: 14 })` in a warped forest, cut again and again by blazes, a ghast,
  lava cuts and an enderman's blows (health 6.8 at 128.7).
- 134.5 min: the last hunt's call ended; at 134.9 the plan marked the Nether done and at 135.9 the model wrote "12 ender
  eyes" (12 pearls made into eyes). At 137.9 `mc.enterPortal()` took it out: the gate of 13h lets the bot out with the
  rods and 12 pearls, the least (`PEARLS_LEAST`), and the reminder of 7t says nothing from 12 on.
- 138.7 and 145.3 min: the two triangulation throws, both below ground (y -54, -39), both eyes dropped and not picked up:
  10 left. At 180 min the run ended at its 3 hours over the stronghold's portal room with 12 empty frames.

With 14 the two lost eyes would have left 12, one for each frame (none held an eye there). The pack "stronghold" worked
the numbers out for the owner in 6k: with two throws 12 eyes fall short about 1 run in 9, 14 never.

## 2. The change

The least is the target: 14 ender pearls and 7 blaze rods, eyes and powder counted as before.

- `src/body/warpedForest.ts`: `PEARLS_LEAST` (12) and `RODS_FOR_REMINDER` (6) are gone; `PEARLS_WANTED` (14) and
  `RODS_WANTED` (7) stand for both. The reminder at the portal out (7t) speaks while the pearls are under 14 and the rods
  are 7; the exit's word (12o) while either is short; its words and the WARPED FOREST line no longer say "12 the least".
- `src/body/netherExit.ts` (13h): the Nether's step is open with rods under 7 or pearls under 14; the refusal's words say
  "ender pearls N of 14" and "7 rods and 14 pearls".
- `src/body/netherOut.ts` (19j) and `src/body/helmetAhead.ts` (20d): the pearls still to get are those under 14, whatever
  is carried (before: none once 12 were).
- `src/body/pearlHunt.ts` (9g): the hunt over with the pearls walks back to the portal once the rods are 7 (before 6), and
  its next word says "then back for the rods" under 7; `src/body/forestFirst.ts`'s stop line has no least either.
- The packs: `endermen` (14 pearls, the least too; the plan step's `done_when` `ender_pearl` 14), `nether` (7 rods, the
  least too; the step after the rods done with 14 pearls; the reminder under 14), `stronghold` (14 pearls and 7 rods,
  the least too).
- Comments in `src/body/api.ts` (7t's lines) say 14.

Left as they are, by the brief: the gate's other ways out (the food at the reserve or under the way back's mark, the
armour gone, no shield and no iron for one, no pickaxe, no sword); the cloud watcher's two-hour rule (7 rods or 12
pearls, the owner's own); the eval scenarios whose goal names 12 pearls; and `src/stats/types.ts`' `PEARLS_TARGET` (12),
the statistics' mark of a run's pearls, which old records are counted by.

Model-facing text changed: the reminder, the exit's word, the gate's refusal and the WARPED FOREST line (the number and
"the least" left out), the three packs. No eval was run (no model run without the owner's word).

## 3. Tests

- Unit tests that pinned 12 now pin 14, and say 12 is short: `netherExit13h`, `netherPearls7t`, `smallCubes12o`,
  `pearlsFirst9g`, `foodAhead19j`, `helmetAhead20d`, `netherOut26e2` (z26f's refusal said "0 of 12" in its trace; it
  says "0 of 14" now). The 26 test files that import these modules: 223 of 223 with `apiReference` and the packs' test
  (the system prompt's budget holds).
- `src/body/netherExit13h.itest.ts` on a test server: `refused` (0 of 14), `done` and `walk-done` with 14 pearls,
  and a new case `short`: 7 rods and 12 pearls, refused with "ender pearls 12 of 14", still in the Nether.
  Results in section 4.

## 4. Results

On 2026-12-15:

- `netherExit13h.itest.ts` (`EXIT13H_CASE=refused,done,short,walk-done`), 4 of 4: `refused` missing_kit twice ("blaze
  rods 0 of 7, ender pearls 0 of 14"), `done` out to the overworld with 14, `short` missing_kit with 12 ("its work is
  open (ender pearls 12 of 14)"), still in the Nether, `walk-done` through the portal on foot with 14.
- `npm test` 6,076 of 6,085; the five failing are 28c4, boxControl, programs, supervisor.test (known on this Mac) and
  `lavaHandover10z` (the server test ran beside it; it passed alone in ruin1). `npm run typecheck` clean.
