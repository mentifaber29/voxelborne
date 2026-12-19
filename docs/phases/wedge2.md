# Phase wedge2: a shield left up by nobody lowered as soon as a program's walk goes on, or the guard's where it raises for a shot

Branch `rework/phase-wedge2` from `main` at `c6361645` (every round up to then merged, 19h4 to 20c4, and 192's one-tick slack in
`cosmetics.test.ts`). Worktree `.worktrees/wedge2` (`.env` copied, `node_modules` a junction). Pool server 5 (shared with 20e5),
every server job under `tools/coordinator/lockrun.ts 5 "wedge2 ..."`, at most two at a time, later one at a time (the
coordinator's word: the host's memory). No eval run, no model call, no death world read: the cases are wedge1's (19e's place,
fixture `19e-z19g-s8-fortress`), 20c2's (`20c-z20f-s7-fortress`), 20c4's and the sky arena's.

Files: `src/body/wedge.ts` (`wedgeKnobs.shieldOnWalk`, `leftUpOnWalk`, `guardWouldHold`, `lowerLeftUpOnWalk`), `src/body/nav.ts`
(`runGoal`'s physics tick lowers it), `src/body/shield.ts` (`guardStep`'s `adopt`), `src/body/reflexes.ts` (`shieldBeside` passes
`adopt`), `src/eval/runner.ts` (the trace records the `wedge2` event), `src/body/wedge2.test.ts` (new, unit),
`src/body/wedge2.itest.ts` (new, the drill in the sky arena), `src/body/wedge1.itest.ts` (the arm `wedge2`, the case
`knockshield`, the shield's time up and wedge2's lines counted), `src/body/wedge1.test.ts` (the knobs' defaults with the new one),
`src/body/farBlaze20c.itest.ts` and `src/body/shotSight20c4.itest.ts` (the arm `nowedge2`, wedge2's lines in the log), this
record.

## The owner's word (2026-12-05, his answers to 134 to 200: all recommendations, with the changes named)

- **Q156 (wedge1's question 1): yes, a round.** A shield left up by nobody is lowered at the wedge only today (`wedgeKnobs.shield`,
  after 1.5 s with no key). Lower it as soon as a program's walk goes on with the shield up and nobody holding it: not the guard,
  no reaction, no fight. Then a walk never crawls at a fifth of its pace for a forgotten shield. It touches `shieldBeside`'s
  `forgetGuard` and 20c2's rule beside a walk.
- Q157 to Q159 stay as built (the move onto the block, the post dug at every fence and wall, the corner rule in every plan).
- Standing: the shield rule (feedback-shield-rule: up while a projectile flies at the bot; otherwise not), 20c2's rule beside a
  walk (beyond 12 the shield only for a fireball that would hit the walking body), 20c4's arms (arrows: up at the shot heard; the
  blaze's: the turn, up once seen and it would hit), 15l's pace (a player using an item walks at a fifth).

## 1. The case

wedge1 (`docs/phases/wedge1.md`, sections 2 and 9) found the shield left up by nobody at z19g-s8's fortress: the pit (b) after a
fall of 8, and c1's trace on 19e3's place (p1b stand-3 from 160 s: "shield use keys none" on every T line, three
`wedged_replan` "to the middle" and a `stuck` each). wedge1's `shield` lowers such a shield at the watchdog's wedge only, after
1.5 s with no key. Its open point: up to then the walk goes at a fifth of its pace wherever the plugin's simulation still finds
keys (19e3's p2b walk-1: some 38 T lines with the shield in use on the walk), and a walk that never wedges crawls to its end.
The owner's word (Q156): lower it as soon as a program's walk goes on with the shield up and nobody holding it.

## 2. The cause

- **Who leaves it up.** The guard beside a program (`reflexes.ts shieldBeside` -> `shield.ts guardStep`) raises the shield at a
  shot coming and lowers it after its quiet time (`endGuard`). Where the plugin's dig or block takes the hand
  (`hand.locked || bot.targetDigBlock`), `shieldBeside` calls `forgetGuard`: the guard's hold is forgotten, the shield stays up
  (Mineflayer's `activateItem` lasts until `deactivateItem`). 19e3's `shieldDown` lowers it only for a dig within 16 of a blaze
  spawner on the walk out. Nobody lowers it after, and the guard does not take it back: `guardStep` leaves a hand in use "by
  something else" alone (`since === undefined && bot.usingHeldItem`). In the sky drill (section 6.2) every such shield came this
  way, at the plugin's dig through a wall ("the dig of stone"); none was left by a reaction's end.
- **What it costs.** With an item in use the body walks at a fifth of its pace (`useSlow.ts` input 0.2, the plugin's
  simulations too): 0.9 blocks a second on flat stone instead of 5.5 (section 6.1). Up to the wedge's 1.5 s with no key where the
  plugin's simulation fails, else to the walk's end, and on to the next walks: on the line the shield stayed up across every leg
  that followed in the rep (up to 57 s of 60, legs of 16.6 to 18.9 s against 6.0 to 11.4 s).
- **What it does not buy.** Left up, the shield faces the walk's way, not the shot: the arrows that hit the line's bot while a
  shield was left up came from behind it (5 hits in the drills, section 6.2), and none was blocked by it.

## 3. The change

All behind `wedgeKnobs.shieldOnWalk` (`WEDGEWALK2=off`: the line, wedge1 as merged).

- **The walk lowers it** (`nav.ts runGoal`, each physics tick of the plugin's walk: a program's `mc.goTo`, a skill's walk, the
  idle wander; `wedge.ts lowerLeftUpOnWalk`): a shield left up by nobody (wedge1's `shieldLeftUp`: in use in the off hand, not
  the guard's, `busy` false: no reaction in `reactingOf`, whose walks are excluded so, no fight in `ctx.activity.fighting`) is
  lowered at once (`bot.deactivateItem()`), as a player lowers it to walk on. The trace's `wedge2` event: "the shield left up
  lowered as the walk goes on".
- **Not where the guard raises for a shot now** (`wedge.ts guardWouldHold`): the guard's own question, as `shieldBeside` asks
  `guardStep` (`shotComing` with the reflexes' `known` of `mobKnown.ts`, no burst due beside the fortress tour, 14f; 20c2's rule
  beside a walk inside it), not a shot heard that it only turns to (20c4's `heardTurnOnly`), never in the blaze cage's farm.
- **Then the guard takes it** (`reflexes.ts shieldBeside` passes `adopt`; `shield.ts guardStep`'s new last parameter): beside a
  program's walk (`host.busy`, `walkingNow`), a shield left up by nobody is no other use of the hand; with a shot coming the guard
  takes it as its own (up already, faced to the shot, lowered after its quiet time) instead of leaving it, so it is never lowered
  and raised again (a raise begins the shield's 5 ticks anew).
- Untouched: the guard's own raise and hold (`guardUp`), a reaction's (`reactingOf`), a fight's (`activity.fighting`), 19e3's
  `shieldDown`, wedge1's `shield` at the wedge, and every use of the hand that is not the off hand's shield.

## 4. Knobs

| Knob | Env | On (default) | Off (the line) |
| --- | --- | --- | --- |
| `wedgeKnobs.shieldOnWalk` | `WEDGEWALK2=off` | the plugin's walk lowers a shield left up by nobody at once, or the guard takes it where it raises for a shot now | lowered at the wedge only (wedge1's `shield`, 1.5 s with no key) |

The drills' arms: `wedge2.itest.ts` "line"/"fix"; `wedge1.itest.ts` "fix" (wedge1's knobs on, `shieldOnWalk` off) against
"wedge2" (all on); `farBlaze20c.itest.ts` and `shotSight20c4.itest.ts` "nowedge2" (their "fix" with `shieldOnWalk` off) against
"fix".

## 5. Tests

- `wedge2.test.ts` (new, unit, 5 tests): `leftUpOnWalk` (pure: lowered, the guard's where it raises, nothing with none left up or
  the knob off; the default on); `lowerLeftUpOnWalk` (lowered at the walk's tick with one release; left up in a reaction's or a
  fight's walk, the guard's own raise kept, the knob off: the line); `guardWouldHold` (an arrow coming keeps it, the blaze cage's
  farm does not, nothing coming lowers it; in the vanilla profile a skeleton's shot heard keeps it with 20c4's arm A for arrows
  and lowers it with arm B); `guardStep`'s `adopt` (the line leaves it, adopted the guard holds it with no click anew);
  `shieldBeside` through `new Reflexes(host)` (beside a program's walk the guard takes it for an arrow coming; standing, with no
  program, in a reaction, with the knob off: left as on the line).
- `wedge1.test.ts`: the knobs' defaults with `shieldOnWalk`.
- `wedge2.itest.ts` (new, server, the sky arena): "flat" (the shield raised and left up by nobody, then `mc.goTo` 18 blocks over
  flat stone) and "skeleton" (a held skeleton behind the bot, `mc.goTo` through a stone wall two thick that the plugin digs, the
  guard raising at its shots and forgotten at the dig; the reflexes on, the vanilla profile, the mid-game kit). Measured: legs,
  their time and pace, the shield's time up beside the walk and of it left up by nobody, the forgotten shields, those a reaction
  left up, those the guard took, wedge2's and wedge1's lowerings, the hits by the shield's state, the arrows, the reactions.
- `wedge1.itest.ts`: the arm "wedge2", the case "knockshield" (the knock with the shield left up), the shield's time up until the
  stage moved on, and wedge2's lines counted.
- `farBlaze20c.itest.ts`, `shotSight20c4.itest.ts`: the arm "nowedge2".

## 6. Measurements (server 5, line against fix on the same server, 4 reps an arm unless said)

Logs in the round's scratchpad: `drillA.log` (flat, skeleton), `drillB.log` (skeleton, the arrows counted), `drillC.log`
(skeleton, a fresh skeleton every leg), `wedge1drill.log`, `shot20c4.log`, `blaze20c.log`. No arm died in any drill.

### 6.1 Flat: a walk with the shield left up by nobody (`WEDGE2=flat`, `drillA.log`)

The shield raised before the call and left up by nobody, `mc.goTo` 18 blocks over flat stone, no mob.

| Arm | Time to the goal | Pace (blocks/s) | Shield up beside the walk | `wedge2` lowerings |
| --- | --- | --- | --- | --- |
| line | 19.5 / 19.4 / 19.4 / 19.4 s | 0.9 | 19.4 s every rep (the whole walk) | 0 |
| fix | 3.1 / 3.1 / 3.1 / 3.1 s | 5.4 to 5.5 | 0, 0, 0, 0.1 s | 1 every rep, in the walk's first ticks |

### 6.2 Skeleton: the guard's shield forgotten at the plugin's dig (`WEDGE2=skeleton`)

A held skeleton (its bow read back, movement 0) behind the bot, `mc.goTo` east through a stone wall two thick that the plugin
digs; the guard raises at its shots (20c4's arm A at the sound), the dig takes the hand (`forgetGuard`). Three runs: A and B
with one skeleton until a fight kills it, 60 s a rep; C with a fresh skeleton every leg and 3 legs a rep (`WEDGE2_LEGS`): in A
and B a held skeleton that had lost the bot beyond its follow range at a leg's end shot no more in the next legs (B's line rep 1:
legs 1 and 2, 37 s, no arrow), so the arm that walked more legs met more fresh skeletons and more fights. A leg's time counts
from the call, a fight's hold included (the program waits for it).

| Run, arm | Legs (ok) | Ok legs: range, median | Shield up beside the walk (left up by nobody) | Forgotten / lowered by wedge2 | Fights | Hits (a leg) | Arrows (at a shield left up) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A line | 20 (16) | 6.0 to 18.8 s, 16.6 | 157.4 s (153.1 s) | 4 / 0 | 4 | 6 (0.30) | - |
| A fix | 30 (21) | 6.0 to 15.8 s, 9.9 | 14.6 s (1.1 s) | 7 / 7 | 16 | 19 (0.63) | - |
| B line | 24 (17) | 6.0 to 18.9 s, 10.1 | 78.6 s (71.9 s) | 3 / 0 | 12 | 12 (0.50) | 31 (8) |
| B fix | 33 (26) | 6.0 to 11.1 s, 6.6 | 9.3 s (0.3 s) | 2 / 2 | 14 | 11 (0.33) | 20 (0) |
| C line | 12 (6) | 6.0 to 11.1 s, 10.9 | 12.5 s (5.4 s) | 2 / 0 | 6 | 5 (0.42) | 13 (2) |
| C fix | 12 (5) | 6.4 to 11.4 s, 10.0 | 4.3 s (0 s) | 0 / 0 | 7 | 6 (0.50) | 10 (0) |
| all, line | 56 (39) | | 248.5 s (230.4 s) | 9 / 0 | 22 | 23 (0.41) | |
| all, fix | 75 (52) | | 28.2 s (1.4 s) | 9 / 9 | 37 | 36 (0.48) | |

- **The pace.** On the line a forgotten shield stayed up for the rest of the rep, across the legs after it: the line's ok legs of
  16.6 to 18.9 s (12 of 39) are those, at 0.8 blocks a second; with the shield down a leg took 6.0 to 11.4 s (the longer ones a
  fight's hold; one of the fix's 15.8 s, 9 s of it a fight's). On the fix every forgotten shield was lowered by the walk at once
  (in the same tick to 0.36 s after the dig took the hand: 9 of 9), and no leg crawled.
- **The hits.** Beside the walk with no reaction: line 11 (0.20 a leg: 4 with the guard's shield up, 5 with a shield left up,
  2 down), fix 16 (0.21 a leg: 8 the guard's, 1 up, 7 down). No hit on the fix came after a lowering by wedge2 (the fix's one hit
  with a shield up was 20 ms after the dig took the guard's, 40 ms before the walk's lowering, B rep 2 at 18.63 s; its 7 hits with
  the shield down were in legs with no lowering before them). Every arrow shot while a shield was left up on the line came from
  behind it (180 degrees off the look, 10 of 10 in B and C), and none was blocked: all 7 blocks of the line and 4 of the fix were in
  fight_shooters. The rest came in fight_shooters (line 12, fix 16), the reflex the leg's skeleton started, and 4 of the fix's
  standing with no reaction (at the goal or set back); the fix met more fights for its more legs (C, a fresh skeleton every leg
  in both: 6 and 7 fights, 5 and 6 hits).
- **The guard's take** (`adopt`) came in none of the drills (taken 0): at each forgotten shield no shot was coming any more by
  the walk's next tick, so the walk lowered it; the guard's take is covered by the unit tests (section 5).

### 6.3 wedge1's drill on 19e's place (`WEDGE1=pit,knock,knockshield WEDGE1_ARMS=fix,wedge2`, `wedge1drill.log`)

"fix" is wedge1 as merged (its knobs on, `shieldOnWalk` off), "wedge2" all on. The reflexes off (wedge1's drill: the wedge
alone). "Moved on": the stage's goal reached, from the call (pit) or from the knock.

| Case | Arm | Moved on | Shield up until then | wedged / wedge1 / wedge2 |
| --- | --- | --- | --- | --- |
| pit (the shield left up) | fix | 15.5 / 16.0 / 15.9 / 16.0 s | 13.0 / 13.4 / 13.4 / 13.4 s | 1 / 1 / 0 every rep |
| pit | wedge2 | 13.9 / 14.0 / 13.9 / 13.8 s | 0 | 0 / 0 / 1 every rep |
| knock | fix | 7.4 / 7.3 / 7.5 / 7.4 s | 0 | 2 / 1 / 0 every rep |
| knock | wedge2 | 7.3 / 7.3 / 7.3 / 7.4 s | 0 | 2 / 1 / 0 every rep |
| knockshield (the knock, the shield left up) | fix | 7.3 / 7.2 / 7.3 / 7.4 s | 2.5 / 3.0 / 2.6 / 2.6 s | 2 / 1 / 0 every rep |
| knockshield | wedge2 | 7.4 / 7.3 / 7.7 / 7.5 s | 0 | 2 / 1 / 2, 1, 1, 1 |

The pit with the shield left up is walked out as wedge1's control with the shield down (pitbare, 13.9 to 14.0 s, wedge1's
section 6.5), with no wedge: the 1.5 s of wedge1's wedge and the plan again are gone. On the knock place the time is the knock's
own two wedges (the post's dig, the parkour) in both arms; the shield left up there was lowered at wedge1's first wedge on the
fix (2.5 to 3.0 s up) and at once on wedge2. The second lowering in wedge2's rep 1 is most likely the server's word of the use
(its entity flags) that came after the release and set the use again (`useSlow.ts`), lowered once more a tick later.

### 6.4 20c4's walk (`SHOT20C4=walk SHOT20C4_ARMS=nowedge2,fix`, `shot20c4.log`)

A skeleton behind the bot on a flat walk (no dig), the vanilla profile, the reflexes on.

| Arm | Hits (shield up) | Beside the walk, no reaction | In fight_shooters | Blocked | Projectiles | Shield up beside the walk | Legs, pace | Lowest |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| nowedge2 | 17 (2) | 2 | 15 | 6 | 41 | 19.7 s | 36/46, 2.6 | 17.5 |
| fix | 19 (5) | 3 | 16 | 6 | 38 | 17.9 s | 35/45, 2.5 | 18.4 |

The hits beside the walk outside a reaction all came with the shield up, the shot heard 200 to 300 ms before the hit (20c4's
arm A raises it at the sound; the shield's 5 ticks not reached) and the skeleton 177 degrees off the look, in both arms; none
with the shield down. The walk digs nothing, so no shield was forgotten and the rule had nothing to lower (the drill logged no
`wedge2` event then; the log line came after this run). The arms differ by the fights' hits and their spread.

### 6.5 20c2's walk past the far blaze (`BLAZE20C=walk BLAZE20C_ARMS=nowedge2,fix`, `blaze20c.log`)

The far blaze's fire beside the walk on the bridge (20c2's case, the vanilla profile, the reflexes on), 60 s a rep, the bot
walking to and fro.

| Arm | Hits (shield up) | Blocked | Fireballs met: raised for / not | Raises (shield up beside the walk) | Pace (blocks/s) | Lost, lowest | `wedge2` lowerings |
| --- | --- | --- | --- | --- | --- | --- | --- |
| nowedge2 | 0 (0) | 17 (3, 1, 7, 6) | 12 / 5 | 12 (20.2 s) | 4.6 to 4.8 | 0, 20 | (rule off) |
| fix | 1 (1) | 8 (0, 0, 7, 1) | 6 / 3 | 18 (23.3 s) | 4.7 to 4.9 | 5.6 (rep 1, 4.6 s alight), 18.4 | 0 |

The walk on the bridge digs nothing and places nothing, so no shield was forgotten and the rule lowered nothing in any rep (no
`wedge2` line in the log): both arms ran the same code. The fix's one hit (rep 1 at 7.6 s) was a small fireball of the first
salvo, heard 6.0 to 6.6 s at 41 to 46 degrees off the look, with the shield up for it; the arms differ by the blaze's salvos met
(17 and 9).

## 7. Checks

- `npx tsc --noEmit`: clean (on the final code and drills).
- The unit suite once (`npx tsx --test --test-concurrency=1 "src/**/*.test.ts"`, on the round's code): 4,247 tests, 4,244 passed,
  2 skipped, 1 failed: `lavaHandover10z.test.ts` (a known flake of the line), 2 of 2 alone. The neighbours of the shield's
  decisions (`blazeRim11y`, `farBlaze20c`, `farBlaze20c2`, `farBlaze20c3`, `mobKnown12m`, `rim16q`, `shield`, `shotSight20c4`,
  `wedge1`, `wedge2`): 95 of 95.
- Server tests on the fix: `wedge2.itest.ts`, `wedge1.itest.ts` (pit, knock, knockshield), `shotSight20c4.itest.ts` walk,
  `farBlaze20c.itest.ts` walk, as in section 6; every run passed (they are measurements, nothing asserted), none died. The
  drills' last edits (the arm `nowedge2`, the `wedge2` log lines) touch `*.itest.ts` only; tsc clean after them.

## 8. Open points

- **Only the plugin's walks** (`runGoal`: a program's `mc.goTo`, a skill's walk, the idle wander) lower it. A walk that does not
  go through `runGoal` keeps a shield left up as before (and has no wedge of wedge1 either).
- **The guard's shield through the plugin's dig where a shot comes.** At the dig `shieldBeside` forgets the guard's shield; where
  no shot comes the walk lowers it at once (section 6.2: 0 to 0.36 s after the dig took the hand). Where one comes, the shield
  stays up through the dig (as on main), and the guard takes it after. A player cannot begin to break a block while the shield is
  raised. Question 1.
- **The guard's take never came on the server** (section 6.2); it rests on the unit tests.
- **The skeleton drill.** A held skeleton that lost the bot at a leg's end shot no more (A, B); C meets a fresh one every leg.
  A leg's time counts a fight's hold. The hits a leg of all three runs (0.41 line, 0.48 fix) differ by the fights the fix's more
  legs met, not by the walk: beside the walk 0.20 and 0.21.
- **knockshield's second lowering** (section 6.3) is read from the counts, not traced.
- **19e3's walk out at spawner B** (`fortressFood19e.itest.ts`, `FOOD19E=atB`), where the forgotten shield showed first
  (19e3's p2b walk-1), was not run here (reps of up to 360 s; the host's memory and the shared server): wedge1's pit and
  knockshield on the same place stand for it. `FOOD19E=atB` with and without `WEDGEWALK2=off` would give the walk's time there.

## 9. Questions for the owner

1. **The dig with a shot coming.** Where the guard raised the shield for a shot and the plugin's dig then takes the hand, the
   shield stays up through the dig (main as it is; a player could not dig so). Lower it at every dig of a walk, the guard raising
   again after (as 19e3's `shieldDown` does by a spawner), or keep it up through the dig while the shot comes? Recommendation:
   lower it at the dig (the player's rule), with the skeleton drill as its measure.
2. **Walks outside the plugin.** Lower a shield left up by nobody there too (a skill's own steps by keys)? Recommendation: no,
   until a trace shows one.

## The coordinator's review

The review ran on `main` `647eb038` (20c6, 20d4 and 20f5 merged since this branch's base) with this branch and 20e6 merged
(`--no-ff`, this branch first) in a detached review tree. One conflict, in `farBlaze20c.itest.ts`'s header: 20c6's notes on the
wither cases (on `main`) and this branch's note on the `nowedge2` arm, both kept. 20e6 above it met it in `src/eval/runner.ts`'s
list of trace events (`wedge2` and `web_dig_held`, both kept).

- `npx tsc --noEmit` clean on the review tree.
- The unit suite on the review tree (`--test-concurrency=1`): 4,270 of 4,272 pass, 2 skipped, none failed (40.3 min, with the
  wave's other rounds running beside it).
- On the review tree, server 7, one job at a time, 1 rep an arm: `wedge2.itest.ts` flat: the line 19.4 s at 0.9 a second with
  the shield up the whole leg, the fix 3.1 s at 5.5 with one lowering; skeleton: the shield left up by nobody 5.5 s on the line
  (one forgotten), 0 on the fix, lowest 18.6 in both. `wedge1.itest.ts`: rim, knock, pit and corridor, the fix moved on in every
  case (3.2, 7.4, 16.1, 14.6 s) where the line stood (moved on only at the rim, 15.7 s); the pit's shield up 59.9 s on the line,
  13.5 s on the fix (wedge1's lowering, no wedge2 lowering needed).
- The owner's rule kept: a shield left up by nobody is lowered as the plugin's walk goes on; the guard keeps it where a shot comes
  now (20c2's walk rule) and may take it as its own. Model-facing words: none changed; the `wedge2` event goes to the trace only.
  No eval.
- The owner's questions 1 and 2 are put to him (with recommendations), open when merged.
- Merged.
