# Phase wedge1: the walk's wedges at z19g-s8's fortress: the plan from the block stood on, the shield left up lowered, the post dug, no diagonal past a raised corner

Branch `rework/phase-wedge1` from `main` at `346432df` (19e3 merged). Worktree `.worktrees/wedge1` (`.env` copied,
`node_modules` a junction). Pool server 5 (shared with 19h4), every server job under `tools/coordinator/lockrun.ts 5 "wedge1 ..."`.
No eval run, no model call, no world read: 19e's place (fixture `19e-z19g-s8-fortress`, seed `testing/z19gSeen.ts`) is reused,
and 19e3's drill logs (its scratch `19e3/runs/`: `p1a.log`, `p1b.log`, `p2a.log`, `p2b.log`, `atb.log`, `diag-line.log`) are
the evidence. Scratch, not committed: the session's scratchpad `wedge1/` (the drill's logs `explore1.log`, `try2.log` to
`try4.log`, `measA.log`, `measB.log`, `measC.log`, the neighbours' logs, the unit suite's `unit.out`, the offline simulation
`sim.ts`, the site viewer `look.ts`, the edit scripts).

Files: `src/body/wedge.ts` (new: the knobs, the pure decisions, the post's mark and its wrapper of `getNeighbors`),
`src/body/nav.ts` (`runGoal`'s watchdog: the wedge's steps before its plan again; `keepOffLavaAndFire`'s `getMoveDiagonal`
wrapper: the corner rule; `setupNavigation`: the post's wrapper; the walk's end forgets the post), `src/eval/runner.ts` (the
trace records the `wedge1` event beside `wedged_replan`), `src/body/wedge1.test.ts` (new, unit), `src/body/wedge1.itest.ts`
(new, the drill on the site), this record.

## The owner's word (2026-12-05, on 19e3's question 5, the coordinator's 121, first half)

- A round of its own for the wedges 19e3 met in both arms of its drill (`fortressFood19e.itest.ts`, the fortress site of
  spawner B, its record's section 7): (a) at the lava gap east of B a fireball pushes the bot off the plugin's pillar or bridge
  onto the rim at (-801.9, 59, 560.4) or (-801.7, 61, 559.3), its middle over the gap's air; the plugin's path is not empty but
  it gives no keys, the watchdog's `wedged_replan` three times, then "no progress for 12 s"; with blazes about 10c's jump hold
  reads the take-off from the block the bot stands on (a long jump) where the plugin plans a simple one from the air cell, and
  holds it each second. (b) A pit 7.5 off B at (-797.5, 58, 560.5) after a fall of 8: 13 calls, each a plan, three
  `wedged_replan` "to the middle" and a "stuck". (c) Two places east, 50 to 55 off B: (-750.5, 74, 588.5) and
  (-756.5, 62, 578.5). "Where the plugin's path and the body disagree, and a pit's way up."
- Not this round: the second half of 121 (8v's skeleton cycle beside a blaze out of reach).
- Standing: never stand around, never "unreachable" unless vanilla forbids it (build or dig there); the momentum stop; the
  lava rules.

## 1. The case

Four places of 19e3's drill (z19g-s8's fortress, spawner B at (-805, 58, 560), the portal at (-682, 71, 598)), five wedges.
In each the walk (`mc.goTo` to the portal, 19e3's staged walk) follows a path and the plugin gives no key; nav.ts's watchdog
(`runGoal`: following, not planning, moving, no dig, no block, on the ground, no key, still for `WEDGED_MS` 1.5 s) plans again
"to the middle" up to `WEDGED_REPLANS` 3 times, the plan is the same plan, and the walk ends "no progress for 12 s" (`stuck`);
the model calls again, and the same happens again.

| wedge | 19e3's rep | where | what the trace shows |
| --- | --- | --- | --- |
| (a) the rim | p2a walk-2 at 21.4 s (also diag d1) | (-801.7, 61, 559.3) | the plugin bridging east from its pillar at y 61 over the lava gap; a `mode_replan` (place_error) with the bot back at the pillar's east rim, its middle over the air cell (-802, 61, 559); `jump_held` "a long jump under fire" each second, `wedged_replan` "left at -801.9x" three times, `stuck` |
| (a2) the knock | p1a rods-2 at 20.2 s | (-801.9, 59, 560.4) | a fireball's push off the plugin's pillar onto the brick wall under the fence row at x -802; the body against the fence's west face; every plan the same (a parkour east from the fence's cell), `wedged_replan` "left at", `stuck`, call after call |
| (b) the pit | atB stand-1 at 40.8 s | (-797.5, 58, 560.5) | a fall of 8 into the basalt pit; 13 calls, each a plan, three `wedged_replan` "to the middle" and a `stuck` each; the T lines "shield use keys none" |
| (c1) east, on the bridge | p1b stand-3 at 160 s | (-750.5, 74, 588.5) | 6 calls; the T lines "shield use keys none" from 160 s to the end, three `wedged_replan` "to the middle" and a `stuck` each |
| (c2) east, the corridor | p2b walk-2 at 74 s | (-756.5, 62, 578.5) | the walk's shaft down through the bridge's deck to the fences' row under it; a diagonal step down; `wedged_replan` three times, `stuck` |

(b) and (c1) are in 19e3's line arm ("stand", `spawnerWalkKnobs` off); (a), (a2) and (c2) in its fix arms ("walk", "rods"),
so on `main`.

## 2. The cause

Each wedge was laid on the site as its own start (`wedge1.itest.ts`, section 5) and its line arm (the knobs off) wedges as
the run did (section 6). The plugin (mineflayer-pathfinder 2.4.5) plans from the cell the position floors to and never
weighs that cell's own block; its `monitorMovement` gives keys only when its physics simulation from the body reaches the
next node (`canStraightLine` in 200 ticks, `canSprintJump`/`canWalkJump` in 20), else none. Where its start node is not the
body's place, or its simulation cannot be walked, it follows a path with no key.

- **(a) the rim: the plan from the air cell.** At the `mode_replan` the body stands on the pillar (-803, 60, 559) with its
  middle over the gap's air cell (-802, 61, 559) at x -801.9x. The plugin plans from the air cell: a simple parkour of 2
  east (-800, 61, 559). 10c's hold (`jumps.ts plannedJump`) reads the take-off from the block the body stands on, a cell back,
  a long jump of 3, and holds it under fire (the blaze within 4) by `setMovements` each second; the plugin's simulation from
  the body finds no keys for the air cell's jump anyway. The watchdog's `intoTheMiddle` leaves the bot (no floor under its
  cell's middle: "left at -801.92"), so its three plans are the same plan. 5q's `ontoItsBlock`, which puts the bot onto the
  block it stands on, acts only at a walk's start (`stagedGoto`), not at the wedge. On the place (line, measA): every rep
  `wedged_replan` "left at -801.92" three times and a `stuck`; it moves on only after the model's next call (its new walk
  starts with 5q's move).
- **(a2) the knock: the fence in the start cell.** The push leaves the body on the brick under the fence row at x -802,
  against the fence's west face at (-801.925, 59, 560.37): its position floors to the fence's own cell (-802, 59, 560). The
  plugin plans from that cell (a fence's cell is not weighed at the start) a parkour east over the lava gap from a place the
  body is not in (inside the fence's post); its simulation from the body finds no keys. `intoTheMiddle` leaves the bot (its
  cell not free), a new walk's `ontoItsBlock` does nothing (there is a block under the cell), and every plan is the same:
  "stuck", call after call. On the place (line): no move in 60 s, 5 calls, 12 or 13 `wedged_replan`, every rep.
- **(b, c1) the shield left up.** The guard (`shield.ts`) raises the shield to a shot; when the plugin's dig or block takes the
  hand, `reflexes.ts shieldBeside` calls `forgetGuard`, which forgets the guard's hold but leaves the shield up (19e3's
  `shieldDown` lowers it only for a dig within 16 of a blaze spawner on the walk out). Nobody lowers it after. With an item in
  use the body walks at a fifth of its pace (`useSlow.ts`, the plugin's simulations too), and the jump up out of the pit (or
  c1's next move on the bridge east) is not made within the plugin's 20 ticks at that pace: no keys, the same plan from the
  middle three times, "stuck", for the rest of the rep. On the place: the pit with the shield up wedges every rep (section 6); the same pit
  with the shield down (the control "pitbare") walks out.
- **(c2) the corridor: a diagonal past a raised corner.** The walk's shaft comes down through the bridge's deck to
  (-757, 62, 578), on the block it placed at y 61 for a fence it dug, under the deck two over its feet (y 64). The plan steps
  diagonally down to (-758, 61, 579), past the corner between two nether brick fences at (-758, 61, 578) and (-757, 61, 579),
  their tops at 62.5, half a block over the start's floor. The plugin's `getMoveDiagonal` weighs a side's floor only when it
  stands more than 1.2 over the start's, so it plans the step. The box can neither pass between the fences' arms nor step onto
  them (on a fence's top at 62.5 the deck at 64 leaves 1.5 for a body of 1.8): offline on the site's blocks the plugin's
  straight-line simulation stops at the corner in its own cell, and with the deck's four cells taken away the same step is
  walked (`wedge1.test.ts`). On the place (line): three `wedged_replan`, `stuck`, never moved on in 60 s.

## 3. The change

Four knobs in `wedgeKnobs` (`src/body/wedge.ts`), all on; `WEDGEWALK1=off` is the line (all off). Three act at the
watchdog's wedge in `nav.ts runGoal` (after `WEDGED_MS` with no key, before its plan again, within its `WEDGED_REPLANS`), one
in the plugin's diagonal moves. Nothing else changed: the watchdog's times and counts, `intoTheMiddle`, 10c's hold, the guard
and `shieldBeside` are as they were.

- **`onto` (a).** At the wedge, a bot whose middle is over no floor (the block under its cell's middle not a block) while it
  stands on a block beside (`supportingCell`) is put onto that block's middle by 5q's `ontoItsBlock`, the same move a walk's
  start makes, instead of being left where it is; the plan again starts from the block the body stands on. The trace line:
  `wedge1` "onto its block from x,z onto x,y,z", and `wedged_replan` "onto its block ...".
- **`shield` (b, c1).** At the wedge, a shield left up by nobody is lowered (`bot.deactivateItem()`): the item in use is the
  off hand's shield (`useSlow.ts usingItem`, `usedHand` "off", `shield.ts shieldInOffHand`), the guard does not hold it
  (`guardUp` false), and the walk is no reaction's and no fight's (`reactingOf`, `ctx.activity.fighting`: those keep their own
  shield). A player lowers it to walk on; the guard raises it again to the next shot as before. A meal or a bow is the main
  hand's and never this. The trace line: `wedge1` "the shield left up lowered".
- **`post` (a2).** At the wedge, a body beside a fence or a wall (not a gate: it opens) in its own cell, its box clear of it
  (`boxFree`), on the block under the cell (`postInTheCell`): the cell is marked, and the plans again dig that block first.
  `digThePostFirst` wraps the movements' `getNeighbors` (an own property, as the other wrappers of `setupNavigation`, which
  copies take along): every move from the marked cell gets the post at the head of its `toBreak` and one more of cost, the
  plugin's own dig of its path, with the walk's tools and the player's reach. A post the plugin's own rules keep from a dig
  (its `safeToBreak`: `canDig`, no liquid set flowing, nothing falling, `blocksCantBreak`, the break rules of
  `setupNavigation`) is left, and the moves are the plugin's. The mark goes once the block is no fence or wall, and at the
  walk's end. The trace line: `wedge1` "the nether_brick_fence beside it in its cell at x,y,z dug first".
- **`corner` (c2).** In `keepOffLavaAndFire`'s `getMoveDiagonal` wrapper, after 8y's web rule: no level or downward diagonal
  step past a corner whose two sides are both closed for the box, at least one of them by a raised floor
  (`diagonalPastRaisedCorner`). A side (the cell beside on x, the cell beside on z) is closed when its feet or head cell has a
  box the step does not dig, or when its floor's top stands over the start's floor's top by more than the step height (0.6),
  or by less with no head room for the body (1.8) over it under the lower of the ceilings over the start and over that side.
  Two walls with no raised floor are left to the plugin (its own rule), as are steps up and every other diagonal. The rule
  reads the cells by their state ids, a box per state made once (`stateBoxes`; no block object per call: it is asked for every
  such diagonal the plugin weighs).

## 4. Knobs

| knob | env | what | the line |
| --- | --- | --- | --- |
| `wedgeKnobs.onto` | `WEDGEWALK1=off` | (a) at the wedge, onto the block stood on when the middle is over no floor | left where it is ("left at") |
| `wedgeKnobs.shield` | `WEDGEWALK1=off` | (b, c1) at the wedge, a shield left up by nobody lowered | left up |
| `wedgeKnobs.post` | `WEDGEWALK1=off` | (a2) at the wedge, the fence or wall beside the body in its cell dug first by the plans again | the same plan from the post's cell |
| `wedgeKnobs.corner` | `WEDGEWALK1=off` | (c2) no level or downward diagonal past a corner closed by a raised floor | planned |

## 5. Tests

Unit (no server), `src/body/wedge1.test.ts` (13):
- `wedgeSteps`: onto only with no floor under the middle and a block beside; the shield only when left up; the knobs off:
  nothing; the knobs' defaults all on.
- `diagonalPastRaisedCorner` (4): the corridor's corner closed level and down; open with head room (no ceiling, a top slab's
  box higher), with a side's floor level or gone, for a step up, with no floor under the start; a wall on one side and a raised
  floor under a ceiling on the other closed, two walls left to the plugin, a wall the step digs no wall; a side floor raised
  more than a step closed whatever the head room.
- The corridor of p2b walk-2 on the site's blocks (the fixture, with the walk's own changes): the fences and the deck where the
  run had them, the rule's verdict, the plugin's straight-line simulation (`canStraightLine`'s) stopped at the corner in its
  own cell, and walked with the deck's four cells gone.
- `stateBoxes`: the cells by their state ids give the boxes the plugin's blocks have (the fences, the deck, the floors of the
  corridor), the same verdict at its corner; null for a column not loaded; no world (a stand-in bot): null, the plugin's
  `getBlock` then.
- `shieldLeftUp` on a fake bot with `installUseSlow`: the off hand's shield up with no guard holding it in the program's walk;
  not in a reaction's or a fight's walk; not when down.
- `postInTheCell`: a fence or a wall in the start cell, the box clear of it, on the block under it; not a gate, not inside it,
  not over no floor; the knob off: never.
- `digPostFirst`, `digThePostFirst` (3): every move from the post's cell digs it first, one dig more; a move that digs it
  already as it was; other nodes and no post as they were; the mark dropped once the fence is gone and at `forgetPost`; a post
  the plugin's `safeToBreak` refuses left, the moves the plugin's.
- The knock of p1a rods-2 on the site's blocks: at (-801.925, 59, 560.37) the box clear of the fence, on the brick under its
  cell, no block beside to stand on (`supportingCell` null): the post's case, not the rim's.

Server, `src/body/wedge1.itest.ts` (new, the drill): 19e3's place (fixture `19e-z19g-s8-fortress` laid in the Nether arena as
19e's drill lays it, the run's FOOD OUT kit with 7 meals and the shield, the vanilla perception), each wedge laid as its own
start, the model's rhythm (the same `mc.goTo` call 2 s after a cut or a failure), the arms alternating within a pair. The
spawners stay (`spawnerWalk.ts` reads them) but spawn nothing; a NoAI blaze where the run's blaze was (10c's "under fire" and
the walk's known blaze); the reflexes off (the wedge alone: no guard, no flight; `WEDGE1_REFLEXES=1` for them).
- "rim" (a): the plugin's pillar east of B as the run's (netherrack at (-803, 58..60, 559)), the run's stage to
  (-799, 62, 560) then the portal; the plugin bridging east over the gap brings the bot back to the pillar's east rim, and at the
  first tick its middle is past the rim over no floor while the plugin places, the walk's goal is set again (as the run's
  `mode_replan` at -801.93), a blaze 3.4 off.
- "knock" (a2): the same stage from a pillar one west; at the plugin's first block the push is the server's tp to the knock's
  place, (-801.9251, 59, 560.37) (the box against the fence's face, clear of it by a hair as the push left it), and the walk's
  goal set again (the run's place_error), a blaze 3 off.
- "pit" (b, c1's cause): the pit (-797.5, 58, 560.5) after the fall, the shield raised and left up by nobody; "pitbare" the same
  pit with the shield down (the control).
- "corridor" (c2): the walk's shaft at (-756, 65..66, 578) opened, the bot in it at (-755.6, 65, 578.5); the walk begun there.
- Per rep: the time to move on (from the plan again or the start to the stage's goal reached, or 4 blocks off the wedge's
  point), the model's calls, the 10 s whole-way plans (`staged_walk` rounds), the watchdog's `wedged_replan`, 10c's
  `jump_held`, the `stuck` ends, the `wedge1` steps, the time stood (under 0.3 blocks a second, not planning), the lowest
  health; a rep's time 60 s, or 5 s past moving on.

## 6. Measurements (server 5, the drill, line against fix on the same server)

Every rep: the site's cells the last rep changed put back (14l's `layDiff`), the case's own cells, the run's kit, fire
resistance (the wedge, not the lava), the game's spawning off, the vanilla perception, the reflexes off, a rep's time 60 s (or
5 s past moving on), the arms alternating within a pair. "Moved on": seconds from the plan again (rim, knock: the stage's goal
(-799, 62, 560) reached, or 4 blocks off the wedge's point) or from the call (pit, corridor: 4 blocks off the start); "calls":
the model's calls of `mc.goTo`
(again 2 s after each failure); "whole-way plans": 19e3's `staged_walk` rounds (10 s each when the portal's way is not found
in time, as here); "stood": seconds under 0.3 blocks a second with no plan under way, until moved on. No rep died; the lowest
health was 20 in every rep. Logs: `measA.log` (rim, knock, pit; traced), `measB.log` (corridor), `measC.log` (pitbare, and the
knock again). `measA` ran the code before two later changes that do not act on its places (the post's `safeToBreak`: the fence
at (-802, 59, 560) has no liquid beside it and nothing over it; the corner rule's cells by state ids: the same boxes, a unit
test); `measB` and `measC` ran the final code.

### 6.1 The rim (a) (`WEDGE1=rim`, 4 reps an arm, `measA.log`)

| rep | arm | moved on (s) | calls | whole-way plans | wedged_replan | jump_held | stuck | wedge1 steps | stood (s) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | line | 15.5 | 2 | 1 | 3 | 1 | 1 | 0 | 14.2 |
| 2 | line | 15.6 | 2 | 1 | 3 | 1 | 1 | 0 | 14.3 |
| 3 | line | 15.5 | 2 | 1 | 3 | 1 | 1 | 0 | 14.3 |
| 4 | line | 15.5 | 2 | 1 | 3 | 2 | 1 | 0 | 14.2 |
| 1 | fix | 3.4 | 1 | 1 | 1 | 1 | 0 | 1 | 2.0 |
| 2 | fix | 3.2 | 1 | 1 | 1 | 1 | 0 | 1 | 2.0 |
| 3 | fix | 3.2 | 1 | 1 | 1 | 1 | 0 | 1 | 1.9 |
| 4 | fix | 3.1 | 1 | 1 | 1 | 1 | 0 | 1 | 2.0 |

The line, every rep: the plan again at -801.99 plans from the air cell "-799.5,61,559.5 P" (a jump of 2), 10c's hold reads "a
long jump under fire (a blaze 3.4 off)" from the pillar and holds it, the plan again each second (`movements_updated`); no key;
`wedged_replan` "left at -801.92,559.50" at 2.0, 4.1 and 6.1 s; "no progress for 12 s at (-801.9, 61, 559.5)" at 12.2 s;
the model's second call 2 s later begins its walk with 5q's "onto_its_block from -801.92,559.50 onto -803,60,559" at 14.2 s,
and the stage's goal is reached 1.4 s after. The fix, every rep: at the first wedge (2.0 s) "onto its block from
-801.92,559.50 onto -803,60,559", the plan from the pillar's middle places its block and jumps, the goal reached at 3.1 to
3.4 s, the same call.

### 6.2 The knock (a2) (`WEDGE1=knock`, 4 reps an arm, `measA.log`)

| rep | arm | moved on (s) | calls | wedged_replan | stuck | wedge1 steps | stood (s) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | line | not in 60 s | 5 | 13 | 4 | 0 | 59.4 |
| 2 | line | not in 60 s | 5 | 13 | 4 | 0 | 59.5 |
| 3 | line | not in 60 s | 5 | 13 | 4 | 0 | 59.5 |
| 4 | line | not in 60 s | 5 | 12 | 4 | 0 | 59.6 |
| 1 | fix | 7.5 | 1 | 2 | 0 | 1 | 5.8 |
| 2 | fix | 7.3 | 1 | 2 | 0 | 1 | 5.6 |
| 3 | fix | 7.3 | 1 | 2 | 0 | 1 | 5.9 |
| 4 | fix | 7.4 | 1 | 2 | 0 | 1 | 5.6 |

The line, every rep: each plan "from (-801.9,59,560.4): -799.5,59,560.5 P | -799,60,560 B2", no key, `wedged_replan` "left at
-801.93,560.37" three times a call, "no progress for 12 s", five calls in the 60 s, never moved. The fix, every rep: at the first
wedge (2.1 s) "the nether_brick_fence beside it in its cell at -802,59,560 dug first", the plan "-800,59,560 P B1" digs the
fence (2.4 to 3.0 s), then the second wedge described in section 9 (to the middle at 5.2 s), the parkour over the gap, the goal at
7.3 to 7.5 s, the same call. No whole-way plan in this case (the stage's goal is 3 off).

### 6.3 The pit (b) (`WEDGE1=pit`, the shield left up, 4 reps an arm, `measA.log`)

| rep | arm | moved on (s) | calls | whole-way plans | wedged_replan | stuck | wedge1 steps | stood (s) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | line | not in 60 s | 3 | 3 | 6 | 2 | 0 | 30.0 |
| 2 | line | not in 60 s | 3 | 3 | 6 | 2 | 0 | 30.1 |
| 3 | line | not in 60 s | 3 | 3 | 6 | 2 | 0 | 30.2 |
| 4 | line | not in 60 s | 3 | 3 | 6 | 2 | 0 | 29.9 |
| 1 | fix | 15.9 | 1 | 1 | 1 | 0 | 1 | 4.3 |
| 2 | fix | 15.9 | 1 | 1 | 1 | 0 | 1 | 4.3 |
| 3 | fix | 15.4 | 1 | 1 | 1 | 0 | 1 | 3.7 |
| 4 | fix | 15.9 | 1 | 1 | 1 | 0 | 1 | 4.3 |

Both arms: the whole-way plan's 10 s first (the portal 120 off: "timeout, 111 moves"), the stage to (-797, 64, 561), the plugin's
two digs at (-798, 59, 559), then the step up to "-797.5,59,559.5" with the shield up and no key. The line: `wedged_replan` "to
the middle" three times, "no progress for 12 s at (-797.5, 58, 560.5)" at 23.7 and 47.9 s, the third call planning at the
rep's end, every T line "shield use keys none" (as atB stand-1 and p1b stand-3). The fix: at the first wedge (13.5 s) "the
shield left up lowered", the same plan walked, out of the pit at 15.4 to 15.9 s and on up the stage.

### 6.4 The corridor (c2) (`WEDGE1=corridor`, 4 reps an arm, `measB.log`, on the final code)

| rep | arm | moved on (s) | calls | whole-way plans | wedged_replan | stuck | stood (s) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | line | not in 60 s | 3 | 2 | 6 | 2 | 28.6 |
| 2 | line | not in 60 s | 3 | 2 | 6 | 2 | 29.0 |
| 3 | line | not in 60 s | 3 | 2 | 6 | 2 | 32.0 |
| 4 | line | not in 60 s | 3 | 2 | 6 | 2 | 29.0 |
| 1 | fix | 14.5 | 1 | 1 | 0 | 0 | 2.7 |
| 2 | fix | 14.8 | 1 | 1 | 0 | 0 | 2.5 |
| 3 | fix | 14.7 | 1 | 1 | 0 | 0 | 2.6 |
| 4 | fix | 14.5 | 1 | 1 | 0 | 0 | 2.6 |

Both arms: the whole-way plan's 10 s first, then the stage to (-761, 61, 581): the shaft dug down at x -756 and the block placed
at (-757, 61, 578) as the run's walk did. The line: the plan "from (-756.2,62,578.5): -757.5,61,579.5" (the diagonal down past
the fences' corner), the body stopped at (-756.40, 578.67), `wedged_replan` "to the middle" three times, "no progress for 12 s
at (-756.5, 62, 578.5)" at 24.3 and 48.5 s, the third call's walk at the rep's end. The fix: no such diagonal; the plan goes
west first ("-758,62,578 B1 +1": the fence under (-758, 62, 578) dug and a block placed for it, the plugin's own move), the
corner's west side is level then, the diagonal down is walked, moved on at 14.5 to 14.8 s with no wedge, on through the stage's
next goals.

### 6.5 The control and the knock on the final code (`WEDGE1=pitbare,knock`, 2 reps an arm, `measC.log`)

| case | arm | moved on (s) | calls | wedged_replan | stuck | wedge1 steps | stood (s) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| pitbare | line | 13.9, 14.0 | 1, 1 | 0, 0 | 0, 0 | 0, 0 | 2.2, 2.3 |
| pitbare | fix | 13.9, 13.9 | 1, 1 | 0, 0 | 0, 0 | 0, 0 | 2.3, 2.2 |
| knock | line | not in 60 s (both) | 5, 5 | 13, 13 | 4, 4 | 0, 0 | 59.6, 59.5 |
| knock | fix | 7.4, 7.2 | 1, 1 | 2, 2 | 0, 0 | 1, 1 | 5.9, 6.0 |

The pit with the shield down is walked out in both arms alike, with no wedge (the same plan as section 6.3's after its lowered
shield): the pit's way up is the plugin's own, and the wedge of (b) is the shield's. The knock after the post's dig took the
plugin's `safeToBreak` (section 3, added after `measA`): as in 6.2.

### 6.6 In sum (line against fix, the reps of 6.1 to 6.5)

| wedge | reps an arm | moved on: line | moved on: fix | calls: line / fix | wedged_replan: line / fix | stuck: line / fix |
| --- | --- | --- | --- | --- | --- | --- |
| (a) rim | 4 | 15.5 to 15.6 s (after the model's second call) | 3.1 to 3.4 s | 2 / 1 | 3 / 1 | 1 / 0 |
| (a2) knock | 6 | never in 60 s | 7.2 to 7.5 s | 5 / 1 | 12 to 13 / 2 | 4 / 0 |
| (b) pit, shield up | 4 | never in 60 s | 15.4 to 15.9 s (10 s of it the whole-way plan) | 3 / 1 | 6 / 1 | 2 / 0 |
| (c2) corridor | 4 | never in 60 s | 14.5 to 14.8 s (10 s of it the whole-way plan) | 3 / 1 | 6 / 0 | 2 / 0 |
| pit, shield down (control) | 2 | 13.9 to 14.0 s | 13.9 s | 1 / 1 | 0 / 0 | 0 / 0 |

The plan's cost of the corner rule (it is asked for every level or downward diagonal the plugin weighs, by state ids, no block
object): the planner's site tests `deltaLava11e.test.ts` and `forestLava10x.test.ts` (their plans over the basalt delta and the
forest's lava falls), twice an arm: 16.4 and 16.8 s with the knobs on against 17.3 and 17.8 s with `WEDGEWALK1=off`: no cost to see.

## 7. The neighbours on the fix (server 5, the final code, the knobs on)

- `fortressFood19e.itest.ts` (`FOOD19E=atB FOOD19E_ARMS=both FOOD19E_REPS=2 FOOD19E_MS=360000`, 19e3's start on spawner B's
  floor with all of 19e2's and 19e3's knobs, `main`'s line; log `n19e.log`): passed; both reps at the portal, at 114.6 and
  158.4 s, with 7 meals of 7, no death, lowest 18.1 and 20, 1 and 0 blaze hits, 1 and 2 calls (the second rep's cut a
  `roof_up`), stood within 8 of B 13.5 and 5.6 s, one `wedged_replan` "to the middle" (rep 1 at 11.8 s), no "stuck". 19e3's
  review on server 10 had this arm at the portal at 113.9 s.
- `jumps10c.itest.ts` (`JUMPS10C_EXPECT=after`, all 14 cases, 1 rep; log `n10c.out`): 14 of 14 passed: deep1, lava1, nether1,
  long2, long3, up2, long2fire, long3fire, landmob, landwither, rimfire (2 `jump_held` under the skeleton's fire, then the
  simple jump), fightgap, deep1fight, catch.
- `diagonalDig.itest.ts` (5p's diagonal step up through rock, the four diagonals; the corner rule leaves steps up): 4 of 4.
- `bridgeStart10y.itest.ts` (`BRIDGE10Y=pit,pitJump`, 2 reps: the walk to a bridge's shore and the bridge from a ledge's
  rim over a pit 31 deep to lava, the plain sky place; the cases on z10o-s4's world skipped): 4 of 4, never into the pit.

## 8. Checks

- `npx tsc --noEmit`: clean, on the final code (after the suite).
- The unit suite once, `npx tsx --test --test-concurrency=1 "src/**/*.test.ts"` (38 minutes, the final code but the trace's event list in
  `runner.ts`, which no unit test reads): 4,103 tests, 4,101 passed, 2 skipped, none failed (38.3 min, beside the drill's
  last neighbours on server 5).
- The new unit tests (`wedge1.test.ts`): 13 of 13. Before the suite, the planner's unit tests over nav.ts's moves (the 22 files
  that build `setupNavigation`'s or `keepOffLavaAndFire`'s movements on fixtures and stand-in worlds, and `nav.test.ts`): 253 of
  253 with the final corner rule.
- The drill (section 6) and the neighbours (section 7) on server 5.
- No eval run: no model-facing text changed. The new words are trace lines (the `wedge1` event; `wedged_replan`'s "onto its
  block ..."), which the eval's trace records and no result the model reads carries.

## 9. Open points

- **(c1) is not laid as its own case.** Its trace (p1b stand-3 from 160 s: "shield use keys none" on every T line, three
  `wedged_replan` "to the middle" and a `stuck` each, 6 calls) shows the cause of (b), the shield left up; the drill measures that
  cause in the pit, where the run met it first. It is in 19e3's line arm; on `main` 19e3's `shieldDown` lowers the shield for the
  plugin's dig by a spawner, so the forgotten shield is rarer there, not gone (`forgetGuard` at a block, or a dig away from a
  spawner, still leaves it up).
- **The forgotten shield slows the walk before any wedge.** `shield` lowers it only at the watchdog's wedge (1.5 s with no key).
  Up to then the walk goes at a fifth of its pace where the plugin's simulation still finds keys (19e3's p2b walk-1: some 38 T
  lines with the shield in use on the walk). A wider rule (lower it as soon as nobody holds it on a program's walk) is the
  owner's word (question 1), not this round's.
- **The knock's second wedge.** After the post's dig the plan again is the plugin's parkour east from the post's cell; the body
  walks from -801.93 to -801.51 and stops, or stays (the take-off's simulation finds no keys), the watchdog's next wedge puts it
  into the middle (the cell is free now), and the parkour is made: about 3 s of the fix's 7.2 to 7.5 s. Left as it is.
- **The pit's time** counts from the call: the whole-way plan's 10 s (`staged_walk` round 0's timeout, the portal 120 off)
  comes first in both arms; the fix's wedge comes 1.5 s after the stage's first keys fail, at about 13.5 s.
- **The drill's reflexes are off** (the wedge alone). With them on, the guard raises the shield to the next shot as before, and the
  shield step lowers it again only at a wedge; the drill does not measure the blazes' fire.
- **`onto` and `intoTheMiddle` set the position** (5q's move: the body over the block it stands on, within a cell, on the ground,
  no velocity), as at a walk's start since 5q; no keys. Question 2.
- **The corner rule's scope.** Only a corner with a raised floor on a side (a fence's, a wall's, a raised slab's top) under too
  little head room or above a step; the plugin's own rule for two walls is as it was, and so is every step up.

## 10. Questions for the owner

1. **The shield left up by nobody** is lowered at the wedge only (`wedgeKnobs.shield`), after 1.5 s with no key. Lower it as soon
   as a program's walk goes on with the shield up and nobody holding it (the guard not, no reaction, no fight), so the walk is
   never at a fifth of its pace for a forgotten shield? That touches `shieldBeside`'s `forgetGuard` and 20c2's rule beside a
   walk.
2. **The move onto the block** (`wedgeKnobs.onto`) is 5q's `ontoItsBlock`: the position set over the block the body stands on
   (at most 0.8 of a block on each axis, on the ground), as at every walk's start since 5q, not walked with keys. Keep it so
   at the wedge?
3. **The post dug** (`wedgeKnobs.post`): at a wedge against a fence or a wall in the body's own cell, that block is dug first by
   the next plans (the plugin's rules for a dig kept: no liquid set flowing, nothing falling, 10x's lava rule). In a fortress
   such a fence is a railing; on the knock's place it is the rail on the brick wall at the lava gap (the lava 2 below the cell
   east of it), and the walk then jumps the gap as the plugin had planned from the start (the lava guard under it as ever). Keep
   it for every fence and wall, or only where no drop is beside it?
4. **The corner rule** (`wedgeKnobs.corner`) takes a diagonal out of every plan, not only at a wedge. Keep it so, or only for a
   plan again after a wedge?

## The coordinator's review

The review ran on the review tree of 19d5, red1 and bows2 (on `main`'s code with 19h4, 20d3, 19g6 and 20f4) with 19f5, this branch, 20a4 and 14k2 stacked (`--no-ff`) in a detached review tree. This branch
merged without a conflict (`nav.ts` with 19f5's `stepLanding` beside it).

- `npx tsc --noEmit` clean on the stacked tree; the touched unit tests with 19f5's and 20a4's: 125 of 125.
- The unit suite on the stacked tree (`--test-concurrency=1`): 4,171 of 4,173 passed, 2 skipped, none failed (37.9 min, the four rounds together, with the other rounds running beside it).
- On the stacked tree, the fix, 1 rep (server 5): `wedge1.itest.ts` all four wedges moved on, one model call each: rim
  3.1 s, knock 7.4 s, pit with the shield up 15.5 s, corridor 14.9 s; none died. 19f5's `vines19f5.itest.ts` 5 of 5 after it
  on the same tree.
- Model-facing words: none changed; the eval trace gets the `wedge1` event (trace only).
- The owner's questions 1 to 4 are put to him (with recommendations), open when merged.
- Merged.
