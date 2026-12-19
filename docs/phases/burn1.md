# Round burn1: out of the lava and burning, the meal at once where no water is at hand

Directly on `main`, in the owner's session of 2026-12-11, together with lip1 (`docs/phases/lip1.md`: the same death's other
half). Another session worked on flow1 in the same checkout at the same time and changed `src/body/reflexes.ts` and `AGENTS.md`
too: this round's commit holds only its own files and its own hunks.

## 1. The case

Toby, the owner's agent of `npm run up` in the owner's own singleplayer world opened to LAN
(`runs/2026-12-11_agent_Toby.jsonl`, the death at 48:02 of the run). Its portal's cast had left its water lying over
the obsidian of a lava lake in a cave at (223..232, 23, -9..-3); how it came into the lava is lip1's. From there:

- 47:52 in the lava, 3.5 s; escape_lava set a cobblestone into the lake and stood on it.
- 47:56.5 out, health 5.1, food 16 (no healing under 18), burning: 15 s of fire at 1 a second, whatever the armour. In the
  inventory 64 cooked meals and no water bucket (its water lay in the world).
- The reaction did not end there. It walked clear of the pool's edge (to (222, 24, -5)) and then "to water": `quench` walks up
  to 6 s to the nearest water block within 12. That was the thin end of the cast's run at the lake's lip, (224, 24, -8), 2.2
  blocks off across the lava. The walk never got there. escape_lava held the body until its limit of 8 s, 4.4 s after it was out.
- eat_burning (17j: the meal that fills the bar, so that the body heals 1 a half second) could begin only then, at health 0.1.
  A meal takes 1.6 s. Dead at 48:02.4, "burned to death".

A cooked porkchop eaten at 47:56.5 would have filled the bar by 47:58.1 at health about 3.5, and the body would have healed two
for every one the fire took.

The owner's word (2026-12-11): after the lava the fire is put out where it can be; else straight into water, where the body gets
into it directly; and only where neither is there, the meal, at once.

## 2. The change

All behind one knob, `afterLavaKnobs.order` in `src/body/lavaEscape.ts` (on; off is the line).

- **The order** (`afterLavaOrder`, pure): out of the lava and burning, (1) the water bucket poured at the feet, (2) water the body
  steps into directly, (3) the meal with the most saturation (`food.ts chooseFood(..., "saturation")`), when the health and the
  bar are not full and food is carried. Each next one only where the one before did not put the fire out.
- **Water the body steps into directly** (`directWater`, pure): a water cell at the feet's level or one under it, its middle
  within 3 blocks (`DIRECT_WATER`), open over it, no lava beside it, on a straight line of floored cells with no lava in or
  under them and no block in the way, and not water whose run carries a body standing in it into lava
  (`lavaFlow.ts waterPullsIntoLava`: Toby's lip). The walk into it has 2.2 s.
- **When** (`escapeLava`): at health 8 or under (`FIRE_FIRST_AT`) the fire's answer comes before the walk clear of the pool's
  edge, sneaking where a run pushes at the feet; over 8 the walk clear first (it takes a quarter second on open ground), then
  the answer. The meal is left out with a mob in the sword's reach (`EscapeOptions.mealHeld`, the rule of `burnMealFirst`) and
  with less than 1.9 s of the reaction left.
- **The reaction's limit**: `escapeLimitMs()`, 10.5 s with the knob on (the ways out keep their 7.4 s; the fire's answer has the
  rest), 8 s off.
- **put_out_fire** (`reflexes.ts`): `waterClose` no longer names water whose run carries a body into lava. After the lava, where
  the water is not at hand directly (no bucket, no `directWater`), the reflex waits while `burnMealFirst` still wants the meal:
  eat_burning first, the walk to the water after it (`fireWaterAtHand(...).direct`).
- With the knob off `quench` runs as before: the walk clear, then the walk of up to 6 s to the nearest water within 12, no meal
  in the reaction.

The line the model reads ends, for Toby's place: `out of the lava: stepped out onto (...); still burning at health 5/20 (no
water bucket and no water to step into): ate cooked_porkchop, hunger bar now 20/20`.

## 3. Tests

- `src/body/afterLavaBurn1.test.ts` (4, pure): the order's cases; Toby's place rebuilt from the model's block probes of that run
  (the lake, the obsidian, the water's levels, the escape's cobblestone): the run's thin end is 2.2 blocks from the block it stood
  on, carries a body into the lava, and is no water to step into, from there and from the edge it walked clear to: the order is
  the meal alone; a still pool at the feet's level and one lower is stepped into, the nearest of two; not too far, not with lava
  on the line or beside it, a wall on the line or a roof over it.
- `src/body/afterLavaBurn1.itest.ts` (3 cases, 2 reps an arm; `npm run test:file -- src/body/afterLavaBurn1.itest.ts`): a dry
  shore, a strip of lava two wide level with it, obsidian east of it; the bot in iron with the run's food and no bucket, health
  11 and food 16, set into the lava. The fix is asserted, the line measured. Out of the lava at 9.1 each time.

  | case | arm | alive | lowest health | first meal after out | fire out after out |
  | --- | --- | --- | --- | --- | --- |
  | dry (no water anywhere) | fix | 2 of 2 | 3.7 | 2.8 s, 2.9 s | 15.1 s |
  | dry | line | 2 of 2 | 3.7 | 3.6 s | 15.1 s |
  | run (Toby's: a cast's run at the lip across the lava, 3 off) | fix | 4 of 4 | 3.7 | 2.9 to 3.1 s | 15.1 s |
  | run | line | 3 of 4 | 0 (dead), 0.2, 1.1, 2.1 | 7.5 to 10.2 s | 15.1 s |
  | pool (water in the shore's floor, two cells off) | fix | 3 of 3 | 6.2, 8.1, 8.1 | (not needed) | 1.6 to 1.9 s |
  | pool | line | 2 of 2 | 8.1 | (not needed) | 2.0 s |

  (Two runs of the file; the first run's pool case stopped after its first rep on a fault of the test's own setup, mended: the
  site's floors are set in place now and the water is set with the bot parked.) The line's death in the run case is Toby's: `still
  burning: to water`, then put_out_fire at health 4, "stopped: the bot died".
- The neighbours, by name: `lavaEscape.test.ts`, `burnMeal16v.test.ts`, `burnMeal17j.test.ts`, `lavaLoop6z.test.ts`,
  `lavaExit17g.test.ts`, `lavaGuard.test.ts` green with the round's own (83 tests with lip1's).

## 4. Open

- After the meal put_out_fire still walks toward water within 6 that is not at hand directly (in the run case: a cell of the
  sheet beside the run, across the lava; it dug a block down at the shore and did not get there). It cost nothing there (the bar
  was full, the body healed), and it is the reflex's old rule; whether it should keep to `directWater` while the body burns is
  not decided.
- No case with a water bucket on the server (the pour is 6z's and 17j's, unchanged), none with a mob at hand, none in the
  Nether (no water there: the order is the meal, as 17j's `lavaMealWhy` already had it between programs).
- The meal's 1.6 s are the game's. At health 2 or under with no saturation the fire wins against any meal; the body is then
  dead whatever it does first.
- Seen on a test server only, not in a run with a model.
