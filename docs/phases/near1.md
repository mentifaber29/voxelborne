# near1: near endermen walked to and struck; a group no reason; a hurt at full health no reason; the bot's own edge a reason only for a look

Round of 2026-12-16, after meal1 (same session, `main` at 67ebfa1b, in the shared checkout). No commit of anything but this round's
files and hunks.

## 1. The owner's words

After meal1's answer (German, 2026-12-16), in the owner's words translated:

- Why is there a group rule at all? I want many endermen, so that I get pearls as fast as possible. Is it a general rule or one
  for endermen? I would like it removed: an enderman standing close in a group can be struck on purpose with a jump hit, so that
  only it is hit.
- Its eyes hidden is no reason to refuse it either: when a direct way leads to it, it can simply walk there and strike it; that is
  what it is in the warped forest for.
- "Hurt in the last 10 seconds" should not exist when it has full health.
- The narrow place and lava near are right, for not looking at them there; but when it sees one in such a place, it can walk to
  it and strike it directly, or step away from the edge or the lava and then look at it when the enderman is further off. In
  general it seems never to strike an enderman directly, only through the look: that is fine for far ones, not needed for near
  ones.

## 2. Where the rules came from, and what the game says

| rule | round | why it was built | where it acted |
| --- | --- | --- | --- |
| a group: another enderman within 8 of each | 6k (`GROUP_RANGE`), from 5f's r2 death | an enderman fought with a stone sword at health 15 with a second 1.2 off, against the pack's "one at a time" | the End run's watcher (`endermenWanted`), the hunt's own judge, its walk toward a lone far one (`loneFarEnderman`) |
| the eyes in line, in front | 11v | a calm enderman counts as seen only as a player sees it; the stare needs the eyes | every list of endermen in sight |
| hurt within 10 s | `tidy.ts` `SAFE_QUIET_MS` (5l, the cleanup's rule) | after a hurt something may still be at the bot | every hunt and cut (`unsafeReason`) |
| a narrow place | 10l (z10a-s5's death on the lava bridge) | a fight's knockback off a one-wide bridge | every one taken |
| lava within 4 | `LAVA_CLEAR` | a fight's step into lava | every one taken |

The group rule is the endermen's own (the watcher, the hunt, the rove); no other mob has it. As the 1.21.11 game
behaves:

- A player's sweep is struck only with the full charge, no crit, no sprint's knockback, on the ground, slow, with a
  sword. A crit needs the fall (falling, off the ground, not sprinting). So a blow struck in a jump's fall never
  sweeps: only the one struck is hit.
- A hurt enderman turns on whoever hurt it and calls no other enderman.
- The body already strikes so: under every melee blow a spared mob (an enderman) in the sweep's reach makes the blow a jump's
  (`neutralSwing.ts`, nm1 and 28a2); and every look is kept off a calm enderman's eyes but the stare's own target (`gaze.ts`).

So a second enderman beside the one fought is neither swept nor called, and its eyes are kept: the group rule guards nothing the
body does not guard already. In run 13 it was 41 % of the judge's refusals of a calm one in view (meal1 section 2.7), and in 60
of its 149 refusals every neighbour was hidden from the bot.

## 3. The change

`src/body/nearEnderman.ts` (new; `nearKnobs`, `NEAR1`: unset or `on` all on, `off` or `line` none, else a comma list of the
parts) and the judge, the fight and the hunt:

- **group** (`endermen.ts judgeEndermenWhy`, `pearlHunt.ts loneFarEnderman`): one with others within 8 is taken as one alone.
  Its words say the company (`, 1 other within 8 of it`). The 10u rule stays: no calm one while another is known angry.
- **near**: an enderman within `NEAR_WITHIN` (16, as 13i's walk to an angry one) in front with its body in sight and its eyes
  hidden is listed as seen (`endermanSeen` answers `"body"`, the list's `eyes: false`); a far one still needs its eyes (the
  look). A calm one within 16 not caught in a boat is walked to (`approachCalm`: the pathfinder's follow to 2 blocks on foot,
  given up when it is lost from sight 6 s, comes no nearer in 3 s, or after 4 s and 0.6 s a block) and struck when in reach
  (`fightOne`: the first blow as before, then the fight). Where the enderman stands decides instead of where the bot stands:
  lava within 4 of its feet or a narrow place there (`strikePlaceAt`, the same rules) refuses it and the next one is weighed.
  The first blow is held at the bot's own lava or edge (`no first blow from here`), since the walk may end there. A walk given
  up with its eyes in sight from where it ended goes on to the look, with the far one's rules for the bot's place (a narrow
  place, lava within 4): the eval run's case below.
- **hurtFull** (`notSafeToHunt`): at full health (20) a hurt of the last 10 s is no reason; under it, as before. The other
  safety reasons (a hostile about, low health) stay.
- **stepOff** (`pearlHunt.ts`): a far one refused for the bot's own lava or edge: the hunt walks to the nearest stand 2 to 6
  blocks off (`stepOffStand`: a full floor, two cells free, its own place clear, up or down 2 at most) and looks from there,
  twice at most between fights or roves.

A near one is no longer stared at, unless its walk was given up with its eyes in sight: a far one still is (out of reach the
stare brings it, the boat trap stays). The judge's lava and edge for the bot's own place are asked for a far one only.

## 4. Tests and measurements

- `src/body/near1.test.ts` (8 tests): the knob's words; the judge with every part on and off (a pair, one in a group beside one
  alone, one near without its eyes and one 18 off so, the bot's lava and edge for a near and a far one and when they are asked,
  a near one's own place, the next one weighed); the hurt at full health; the stand off a bridge one wide and off lava; and a
  scene with two beams one high, an enderman 5 off and one 17 off each with its eyes behind a beam: the fix lists the near one
  (`eyes: false`), the line neither. The files that pin the rules before near1 (`endermen.test.ts`,
  `endermanAlways16r.test.ts`, `pearlRoam10l.test.ts`, `endermanGroup10u.test.ts`) set the knobs to the line at their top;
  `netherPearls7t.test.ts` has the rove's group case both ways. 57 of 57 in the hunt's unit files.
- `src/body/near1.itest.ts` on a test server (`npm run test:file -- src/body/near1.itest.ts`, then `NEAR1_REPS=3`, test server 2,
  2026-12-16): a warped forest box in the Nether's sky (barrier walls, nylium, the biome set), the vanilla profile, run 13's
  Nether kit with a diamond sword, the reflexes on, `mc.pearlHunt` called as the model calls it (again after a cut) until the
  case's endermen are dead or 90 s; the line (`NEAR1=off`) and the fix, four reps an arm. The time is from the hunt's start to
  the last of the case's endermen dead:

  | case | line | fix |
  | --- | --- | --- |
  | group: two calm 1.5 apart, 10 off in front | 54.6, 55.7, 87.2, 24.9 s; "a group" held, the walk on, each stared at alone later | 15.8, 18.8, 18.2, 16.6 s; both walked to (or the second came), no stare |
  | hidden: one 7 off in an alcove, its eyes behind a beam, its body seen | not killed in 90 s, 4 of 4 ("no enderman in sight", the walk on round the box) | 7.7 s, 4 of 4, walked to |
  | edge: the bot at a pit's rim (a drop of 22), one 9 off on the floor | 9.4, 9.4, 23.4, 25.2 s | 8.0, 7.2, 7.7, 8.0 s, walked to, no stare |
  | far: the same rim, one 30 off, its eyes in sight | 16.7, 16.6, 33.9, 15.3 s; held "a narrow place", the walk on after 6 s, then the stare | 11.3, 11.3, 11.6, 11.7 s; a step off 2 blocks east at once, then the stare |

  No death and no fall in either arm; the lowest health 17.8 in both (an enderman's blow on the shield's edge). In the group
  case the second enderman turned angry only after the first was dead, and took no blow while it lived, in all eight reps: the
  fix's blows at the first, 1.5 from the second, swept nothing (nm1's jump). The line's first two edge reps are not the line's
  own case: anger1's memory of the case before held an enderman angry at the bot, and a pearl lay at its feet; its enderman
  turned angry 2.8 s in and came. The test now forgets both before each case (`forgetAnger`, items killed round the box). The
  line's far rep 3 began held by "hurt 10 s ago" (the edge case's blow before it, the bot healed to 20 by the test's
  effect: the hold hurtFull drops), then stared at its enderman, lost it when it teleported ("out of sight for 6 s ... not
  followed through the rock") and killed it when it came back, by the defend reflex.

- The fence case (added after the eval run below: one 12 off behind a fence across the box, no way on foot, its eyes in sight
  over it), two reps an arm (`NEAR1=fence,hidden NEAR1_REPS=2`): the line stares at once (angry at 0.5 s), killed at 51.6 and
  40.5 s (the fight across the fence is slow); the fix walked to the fence, and in rep 1 came no nearer and looked from there
  (walked and stared in one fight, angry at 4.8 s, killed at 39.8 s); in rep 2 the enderman wandered into reach at the fence
  and was struck (killed at 28.3 s). Before the fallback such a one was left ("walked toward it ..., no nearer").
- All five cases once more on the final code (the look after the walk in; anger1 and the items forgotten between cases), one
  rep an arm: group line 54.7 s, fix 15.5 s; hidden line never, fix 7.6 s; edge line 16.7 s (undisturbed now: held at the
  rim, the walk on, the stare), fix 7.4 s; far line 32.4 s, fix 15.0 s with the step off; fence line 54.6 s, fix 30.4 s. The
  fence's fix rep failed its check: the test stopped the hunt 2.5 s after the death while the fight still ended, so the
  hunt's record had neither the kill nor the walk (the "not killed" after a cut of section 5). The test now waits 8 s;
  with it the fence's fix arm three reps (`NEAR1=fence NEAR1_ARMS=fix NEAR1_REPS=3`): 3 of 3 pass, each fight walked to the
  fence, looked from there and killed (30.4, 35.4, 31.6 s), none left.
- The hunt's and the watcher's server tests on the fix (`npm run test:file -- src/body/endermen.itest.ts
  src/body/endermanAlways16r.itest.ts src/body/frontSight11v.itest.ts src/body/netherPearls7t.itest.ts`, test server 3):
  16r 11 of 11, 7t 5 of 5 (its long case: 5 pearls with five endermen kept in the forest in 69 s, 4 fights, no death; 7t's
  record has 163 s on the code of then), the rest passing but for two cases that pinned the rules before near1, both
  changed: `endermen.itest.ts`'s "two side by side" (NoAI, 2 apart) was taken with near1 on, so the case holds the line's
  group rule for its quiet check and then waits for the fight with near1 on (15 s at most); `frontSight11v.itest.ts`'s
  "wall-move" has its enderman exactly 16 off, now walked to and never stared at, so the case keeps the line's look for
  its 11v measure. Run again with both changes (`ROAM10L=narrow ENDER10U=plain,gather FRONT11V=wall-move`, with
  `pearlRoam10l.itest.ts` and `endermanGroup10u.itest.ts`): every case passes; 10l's narrow case (a bridge one wide, one 24
  off) no stare and the enderman not angry.
- `endermen.itest.ts` three times more on the final code (test servers 1 and 2): with near1 on 13 of 14 twice (one skipped
  as ever), with `NEAR1=off` 13 of 14, and in each a different case failed. On: once "an angry enderman: the reflexes fight
  it" timed out at 60 s (passed at 16 s in the two other runs and in topic2; outside an End run the watcher returns before
  anything near1 changed, the defend reflex fights it); once "the cost measured on the platform" failed its boats check: a
  creeper (the server's own, at night) stopped the trap fight at 32 off, the boat it left was not fetched in the five runs
  after, and each ended with one boat (the fetch, `boatToFetch`, is not near1's; the line passed that case in its run). Off:
  "two side by side" fails, as it must (its second half waits for near1's fight).
- 10u's plain drill (two angry endermen at the start 3 and 6 off, a third 10 s in) with today's answer (`ENDER10U_ARM=auto`):
  `NEAR1=off` died 2 of 2 (12.4 and 16.6 s), `NEAR1=on` died 1 of 2 (17.2 s; the other alive at 9.9 with 2 killed). Not
  this round's: the drill is lethal on the line of near1 too (section 5). Its gather case (one angry behind the bot, three calm
  ones in front) made none of the calm ones angry: 10u's rule holds a look while another is known angry, unchanged.
- The heal tests for the owner's question on meal1 (the walls and the pillar): `pillarHeal25a.itest.ts` 6 of 6 (the fix arm
  on the pillar at health 4 to 5 back at 20 each time, alive, 3 of 3; its food was full, so the health came back by itself
  and no meal was wanted there), `heal21b.itest.ts` passing.
- One eval run with the real model (`npm run eval -- -s e1-ender-pearls -a brain`, 2026-12-16, test server 3, the open
  profile), before the fallback: success, 4 of 4 pearls in 321.6 s, no death, 6 model calls. A hilly forest (y 61 to 103):
  the walks on timed out twice, five fights began with a stare at a far one (42, 55, 60, 16.3 and 18 blocks at the call);
  one near one (14 off) was walked toward 4.3 s, came no nearer and was left: the fallback above. meal1's e1 run took
  208 s in another world; one run is no measure of the time.
- `npm run typecheck`: clean. `npm test` (6168 tests, with the server tests running beside it): 8 failed, none of this
  round's. The three supervisor tests with Windows paths (as in meal1), 28c3 and 28c4 (the brain's stall timing, as in
  meal1), and `lavaHandover10z.test.ts`, `trail25e.test.ts` and `programs.test.ts`'s "output after the exit", which pass
  when run alone.

## 5. Open points

- 10u's plain drill dies on the line of near1 too (three angry endermen, today's group answer `auto`): not looked into here.
- A walk to a near one that ends at an edge or by lava strikes no first blow and leaves it; no stand beside it is looked for,
  and the step off before a look is the hunt's alone (the End run's watcher holds at the bot's own lava or edge as before).
- A near one across water or up a step the walk cannot take is looked at only when its eyes are in sight from where the walk
  ended; one seen by its body alone is left.
- The fight at an enderman behind a fence or a wall it cannot cross (it teleports) is slow in both arms (30 s and more).
- A trap's boat left when a creeper stopped the fight (the platform's cost case, once in four runs) was not fetched in the
  fights that followed: not looked into (the fetch is the watcher's, untouched here).
- Carried over from meal1: the hunt calls a kill after a cut "not killed" (seen again in the e1 run's last fight); a turn
  toward an enderman heard; the repeated "to the forest seen" line.

## 6. near1b: a real warped forest, and an e1 run in the vanilla profile

The owner asked (2026-12-16) whether the behaviour was checked in a real forest or with the model there. Before this, only
the sky box and one e1 run (the open profile, before the look after a walk).

- `src/body/near1b.itest.ts` lays tobycm9's run 13 forest into the test world's own Nether where it lay
  (`fixtures/sites/near1b-tobycm9-13-forest`, read with `replaySite.ts` from the recording's piece 4 (meal1's numbering) at 200 s: x -135..-65,
  y 42..84, z -250..-180; 128,732 cells patched, 135 that the server changes again, lava and vines, left). The bot on its
  south-east nylium slope at (-85.5, 55, -198.5), near1's kit, the vanilla profile, the reflexes on; four calm endermen on the
  real floor: one 6 off on the slope, a pair 1.4 apart 11 off up the slope, one on a netherrack step 8 above the floor 4
  off. `mc.pearlHunt` until all four are dead or 150 s, two reps an arm (test server 1, 2026-12-16):

  | arm | killed | all dead at | lowest health | how |
  | --- | --- | --- | --- | --- |
  | line 1 | 2 of 4 | (150 s) | 17.8 | the slope's one stared at; the pair stared at, "neither coming nor got to" twice; the step's never fought |
  | line 2 | 3 of 4 | (150 s) | 17.8 | the step's lost when its eyes went out of sight |
  | fix 1 | 4 of 4 | 85 s | 20 | the slope's walked to (9.5 s); the step's and the pair's looked at (the pair 16 off, beyond the walk's 16) |
  | fix 2 | 4 of 4 | 144 s | 14.6 | the slope's (9.1 s) and the step's (27.4 s) walked to; the pair stared at, "no nearer" once |

  No death in either arm. The fix walked to the slope's one in both reps and to the step's once (once it was looked at); the
  pair, up the slope and 16 off or more once the bot had moved, was stared at as on the line and is the slow part in both
  arms.
- One e1 run in the vanilla profile on the final code (`MC_PERCEPTION=vanilla npm run eval -- -s e1-ender-pearls -a brain`,
  test server 2): success, 4 of 4 pearls in 446.5 s, no death, 5 model calls. Eight fights: the near one (14 off) walked
  to and killed; the far ones stared at, three lost when their eyes went out of sight, two "neither coming nor got to".

## 7. near1c: NEAR_WITHIN 24 (16 before)

The owner's word after section 6 (2026-12-16): raise the 16 to 24, so that a calm one up to 24 off is walked to and struck,
and one seen without its eyes counts as seen that far. `NEAR_WITHIN` in `nearEnderman.ts`; the walk's own limits (4 s and
0.6 s a block, 3 s no nearer, 6 s out of sight) unchanged. Not changed: the fight's walk to an *angry* one (13i,
`endermanFight.ts`, `approachWithin` 16: "beyond the 16 it is walked to").

- Unit tests: `near1.test.ts` (the constant, and the beams scene: the one 17 off with its eyes behind a beam is listed now);
  the hunt's unit files 51 of 51. `npm run typecheck` clean.
- `near1.itest.ts`, the fix arm (test server 2): all five cases pass; group 20.9 s, hidden 7.6, edge 8.0, fence 30.2, far 11.3
  (30 off: still looked at, as it must).
- `near1b.itest.ts`, the fix arm, three reps (test server 1): 4 of 4 at 106.2 and 79.3 s, 3 of 4 in 150 s in the third
  (before, with 16: 4 of 4 at 85 and 144 s). The pair was killed sooner in rep 1 (18.1 and 50.8 s; with 16 56 and 85 or 107
  and 144); in reps 2 and 3 the hunt had roamed off over the floor and met the pair more than 24 off, so it was looked at as
  before; the step's one, once angry and 16 off, was the slow one twice (13i's 16 for an angry one). Three reps are no
  measure of the time: the time goes mostly to where the roam takes the bot. No death; lowest health 17.8.
- `frontSight11v.itest.ts` (run on main 4c1eca75 on Windows, 2026-12-16; not run after near1c): its open case (a calm one 20
  east, 8 south: 21.5 off) and behind case (20 behind) were red, "the look on its eyes": both lie inside the 24 now and
  were walked to and killed in 9.6 and 10.3 s with no stare. The two cases now run twice: the stare arm with
  `nearKnobs.near` off (11v's measure of the stare and the turn, as the walls' cases keep it since near1) and the walk arm
  with near1c as it plays, which asserts the kill, a walk to it and no look into its eyes. The whole file with
  `FRONT11V_REPS=2` (test server 2): 12 of 12; the stare at 222 ms in front and 2.06 s behind (after the look round), the
  largest tick of the turn 11 each time; the walk's kills at 10.6 to 12.1 s; the walls' looks held 50 ms and 1 ms.
