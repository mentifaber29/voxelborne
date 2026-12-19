# Round walk1: the bot's ordinary walk (the sprint's stops, the run over a gap of one)

Branch `rework/phase-walk1` from main `7f651a3b` (24c3 merged), worktree `.worktrees/walk1` (`.env` copied, `node_modules` a
junction). Server tests one job at a time behind the CPU gate (`tools/coordinator/gate.mjs`), with `--keep`: first on test server
6, the one this round's first job made (swim1 took it over, after this round's last job there), then on a kept
server of the tests' seed no job held (section 5). main merged in after mon1's merge (`6d251d62`, merge `3793b04d`) on the
coordinator's word, then the `nav.ts` hook (section 4). Scratch, not committed: `.lab/` in the worktree (the lab scripts `turns.ts`,
`gapcmp.ts`, `foodgap.ts` and `foodgap2.ts`, the edit scripts `edit*.py`, the job logs `run*.log`, `table.py`, and `onSix.ts` /
`onSlot.ts`: `npm run test:file -- --keep` held to the named slots, section 7).

## 1. The case

The owner's word of 2026-12-08 (translated): watching the bot walk about he sees two odd moves. It sometimes walks over gaps one
block wide as if there were no gap, without a jump, also where it has never been before, so he does not think of ghost blocks.
And walking about it always sprints for a short time, lets go of the sprint and sprints on again; a stop to change direction or
for another program would be fine, but it does this nearly all the time. Find out why; mend what a survival player would not do.

## 2. The sprint: what let go of it

`walk1.itest.ts` `ways` (section 5.1) walks `mc.goTo` 70 along six ordinary ways laid in the sky and traces every tick: the
physics' sprint (`sprintPacket.ts` `sprintOn`, the sprint the server is told of), and for every key let go (forward, sprint, a
clear of all keys) the code that let go of it, from the call's stack.

On the line (run 4, section 5.1: 6 walks of each way, 304 stops of the sprint before the walks' ends) 286 were the same: **the
plugin's stop at the goal of a stage of nav.ts's staged walk.** A walk further than 24 across goes in stages (`stagedGoto`, 5j: the whole way planned once, then walked in stages
of `STAGE_MOVES` = 8 moves, each the plugin's `goto` to a point on it within 2). At each stage's goal the plugin's
`monitorMovement` (mineflayer-pathfinder `index.js` 594) calls its `fullStop` (330 to 345): every key let go, the speed across
set to nothing at once ("Kind of cheaty, but the server will not tell the difference"), the bot put onto its cell's middle when
it is more than 0.2 off; the next stage's goal then lets go of the keys again (`setGoal`, `resetPath` 138). So every 8 moves,
8 times on each way (10 to 13 a 100 m), the sprint stopped for one or two ticks and began again, the speed fell to nothing, and
since 16c (2026-12-01, `sprintPacket.ts`) each such stop goes to the server as a stop and a start of sprinting, which whoever
watches sees (the sprint's particles and the player's pose and speed). The other 18: 14 the plugin's stop for a block to dig on
the way (the turns' walls, two a walk, 25 ticks each; twice in the forest), stops where the walk must stop; 4 a mode's replan in
the forest (`nav.ts` `onMode`: a hostile seen near, the walk planned again under the new mode's rules, a new goal).

Not a cause on any way: the plugin's own choice of keys each tick (`index.js` 606 to 629). Its simulated straight sprint to the
next node (`lib/physics.js` `canStraightLine(path, true)`, up to 200 ticks) reaches the node through the turns of the slalom, the
diagonals of the forest and the hill, and the steps up and down, so it holds the sprint there: no stop came from its walk branch
(622) or its no-key branch (628), nor from a reset, on any of the six ways (the lab before:
`.lab/turns.ts` walked the plugin's choice of keys through a slalom, diagonals and steps of one up and down in memory and found the
same). The game does not end a sprint at a turn either: the 1.21.11 client ends a sprint only when the player may not sprint
(it may with food over 6 or while flying, and not blind), presses no key forward, or runs into a wall that is no minor
collision, and under an item in use and in water by their own rules (15l, swim1's). A stop at every stage's end, with the speed
taken away at once, is not a player's.

## 3. The gap: the game's own move

**The game's rule.** The step up of 1.21.11's collision (as the game behaves) is taken when a horizontal axis of the move was
stopped and the entity either hit a floor in this move or **stood on the ground at the end of its last move** (the on-ground
flag the last move set). The heights tried are the tops and bottoms of the shapes about up to the step height 0.6. So a box
that runs over a gap of one: in the tick its back leaves the near block, the move down (gravity's
0.078) is collided first, from where the box began, and the near block stops it: the box ends that tick wholly over the gap and
on the ground. In the next tick nothing holds it up, the move down is free; if its front meets the far block, the move across is
stopped, the last move ended on the ground, so the step is tried from where the box began, and the height 0 (the far block's top
at the feet) carries it further: the move down is dropped and the box goes on at its level onto the far block. Across with no
jump, and at no tick's end below the take-off (the lowest feet of every run over on the server: 0). If its front does not reach
the far block in that tick, the box ends it in the air and falls in. At a sprint (0.28 a tick) this is about half the phases of
the run at the rim, at a walk fewer, with the far side one down every phase (the box lands on it), with the far side one up none
(its top is 1 over the feet, more than the step's 0.6).

`src/body/testing/vanillaStep.ts` is a replica of that rule for full blocks (the collision with its axis order and 1e-7, the
step, the walk's input, the friction's speed, gravity and drag of the game's movement step).

**On the server.** `walk1.itest.ts` `vanilla`: a villager that cannot walk (movement speed 0: the same movement and
collision as a player's, no input) set at the rim with a speed across a gap of one, 3 deep (`data merge` of its `Pos` and
`Motion`), at the start points and speeds where the replica says it steps over (4) or falls in (6): **10 of 10 as the replica
said** (the 4 over at the far block's level, the 6 in the gap at its bottom).

**The bot's physics.** prismarine-physics takes the same step (its `moveEntity` reads the entity's `onGround` of the last tick)
and the same walk: run beside the replica over 50 phases each, sprinting and walking, 3 deep, 1 deep and the far side one down,
the outcome is the same in every phase and the positions agree to under 1e-4 (`walk1.test.ts`; the lab before, 600 runs:
worst 6.6e-6 sprinting, 4.5e-6 walking). At a sprint 25 to 30 of 50 phases run over at the same level, at a walk fewer.

**The plugin.** It plans a gap of one as a parkour move; its control (`index.js` 606 to 629) holds the jump only when its
simulated straight sprint does not reach the far node. Where the simulation (the same physics, the same step) reaches it, it runs
over, where it does not it sprint-jumps.

**The bot on the server** (`gaps`, section 5.2): over a gap of one at the same level, three deep, it ran over with no jump in 3
of 6 crossings and sprint-jumped in the other 3 (the plugin's preview: where its straight sprint does not reach the far node),
onto the far side one down it ran over in 6 of 6, onto one up it jumped in 6 of 6; every run over had its box wholly over the gap
for one tick with the tick before the step on the ground, the lowest feet at the take-off's level on the client and on the
server, and no correction.

So a 1.21 player runs over a gap of one with no jump just as the bot does, in the same phases: the brief's reading (the step
needs the player on the ground, so it falls in) holds for a box over the gap two ticks, not for one tick. **Kept**, as the brief
says for this case. Ghost blocks are ruled out by the same measurement: the server's own positions (RCON, every 40 ms) show the
crossings as the client's do (the same lowest feet in every crossing), the server corrected none (no `forcedMove`), and every run
over had its box wholly over the gap for exactly one tick, the tick before the step on the ground, as the game's rule asks.

**What was not the game's: the jumps at food 6 or less.** The body walks at food 6 or less (16c, `sprintPacket.ts`: the client
begins no sprint and stops one), but the plugin went on planning and previewing for a sprint. Its search plans parkour over gaps
of up to three when its movements may sprint (`lib/movements.js` 577: `const maxD = this.allowSprinting ? 4 : 2`), and its
control each tick chooses between running on, a sprint-jump and a walk-jump by simulations on the bot's physics
(`bot.physics.simulatePlayer`) with the sprint key it gives them. So at food 6 it planned jumps over two and three and judged
them by a sprint the body does not make. The lab (`.lab/foodgap2.ts`: the plugin's walk emulated as in 10c's jump lab, the body
walking at food 6 as 16c makes it, 100 phases of the run-up each, a trench three deep): over a gap of one 1 of 100 fell in, over
two 33, over three 100 of 100, over two with the far side one up 100 of 100; at food 20 none. With the previews at a walk alone
the jumps over two were made (100 of 100) and over three the bot stood at the rim (its walk-jump does not reach, and the plugin
presses no key then: 100 of 100), a stand, not a way. So the plan has to be a walk's too. Section 4, `foodPreview`; the server's
`g2food`, `g3food` and `g3`, section 5.2.

## 4. The change

`src/body/walkFlow.ts` (new), `walkKnobs`, both on:

- `stages`: a stage of a staged walk hands on to the next one at its last moves (`walkStage`). When the plugin heads for one of
  the stage's last two nodes (`HAND_ON_LEFT`) of a whole plan (its status "success"), the bot on the ground with the forward key
  held, out of water and lava, none of those nodes a dig, a block placed or a jump over a gap (parkour), nothing digging or placing
  and the lava guard not holding the keys back (`stageHandsOn`, pure), the stage counts as walked: its promise resolves in that
  tick, before the plugin's stop. The next stage's goal is then set before the next tick, and `installWalkFlow`'s wrap of the
  plugin's `setGoal` presses the keys the plugin had chosen for the coming tick again after its `resetPath` let go of them
  (forward, sprint, jump: `KEPT_KEYS`, the keys its control chooses each tick; between two ticks the lava guard's key layer
  settles the pair as no change), until the next stage's plan chooses on its own in the next tick. A goal set within
  `HAND_ON_TICKS` (2) of the hand-on keeps them (mineflayer's physics runs two ticks in one turn of the event loop when it is
  behind: three of eight hand-ons in the first fix run came a tick late), none after the plugin stopped since (`goal_reached`,
  `path_stop`: the old stage walked to its end in that tick, its stop stands), none for `setGoal(null)`. And the keys kept are
  let go after the plugin's first tick on the new goal if it has no plan to walk yet then (`keptToLetGo`: a search over several
  ticks, a slice held back by 10j's or 12p's rules), so the bot never runs on with no plan for more than the one tick a hand-on is
  for; with a plan the plugin has chosen its keys itself. Kept as before: the walk's
  end (the last stage is the plugin's own goto to the goal, its stop), the stops for a block to dig or place, every stop of the
  walk (`stopNavigation`: halted between stages, the vetoes, the lava guard's end, the stuck watch), the whole-way plan at a walk's
  start (the bot stands for it, 19e3), and a stage end in water (swim1's), in the air, at a jump over a gap or with the guard
  holding: the plugin's stop as before. With the knob off, `walkStage` is the plugin's goto.
- `foodPreview`: at food 6 or less (`previewSprint`: 16c's `sprintFoodAllows`, so it follows 16c's knobs and creative) every
  simulation on the bot's physics (`bot.physics.simulatePlayer`: mineflayer's tick and every preview, the plugin's, the lava
  guard's, the jumps' and the edges' alike, as 15l's pace and 16s's speeds are installed) simulates no sprint, the caller's keys
  left as they were; and every search of the plugin (`bot.pathfinder.getPathFromTo`: its own each tick through `getPathTo`, and
  every planning loop's) whose movements may sprint plans on a copy of them with `allowSprinting` off (`planAtAWalk`,
  `walkingCopy`: the copies' way of the body's other walks, `deepDarkWalk.ts`), so the plugin's own rule for a walk holds: parkour
  over a gap of one only (10c's simple jumps, which land at a walk), the way round or through a wider one. The plugin's movements
  themselves are not changed (the copy is the search's alone), so the sprint is planned again as soon as the bar is over 6. The
  tick itself walks there already (16c lets go of the raw sprint); the previews and the plans now do too.

Installed by `body.ts` after `setupNavigation` (one call). **The nav.ts hook** (two lines, after mon1's merge; its state below): the
stage's goto in `stagedGoto`, `await bot.pathfinder.goto(new goals.GoalNear(node.x, node.y, node.z, 2));`, becomes
`await walkStage(bot, new goals.GoalNear(node.x, node.y, node.z, 2));`, with `import { walkStage } from "./walkFlow";`. Until it
is in, `walk1.itest.ts` routes the stage's goto through `walkStage` from its own side (`shimStages`: the goto right after the
stage's `staged_walk` "stage to" event, which `stagedGoto` emits just before it; off once `nav.ts` has the hook).

**The hook's state:** in (commit `d405e44d`). mon1 changed `nav.ts` and was not merged while this round measured, so the hook
waited for the coordinator's word; then `git merge main` (main `6d251d62`, merge `3793b04d`; mon1 left `stagedGoto` as it was)
and the two lines, nothing else in `nav.ts`: line 60 `import { walkStage } from "./walkFlow";` and line 2344 (in `stagedGoto`)
`await walkStage(bot, new goals.GoalNear(node.x, node.y, node.z, 2));` for `await bot.pathfinder.goto(...)`. The measurements of
section 5.1 and 5.2 were made before it, every staged walk through `walkStage` by the test's shim, which takes the same goto (the
one right after `stagedGoto`'s "stage to" event) as the hook; the shim turns itself off once `nav.ts` has the hook (`HOOKED`),
and the ways on the fix were walked again through the hook (section 5.3, the same figures). With `walkKnobs.stages` off
`walkStage` is the plugin's own `goto` (the line).

No model-facing text changed: no prompt line, tool, error or result word. The body has one new event, `stage_handed_on` (where
the stage handed on), read by the server test only; the eval's trace does not record it.

`src/body/testing/vanillaStep.ts` (new): the game's collision and walk for full blocks (section 3), for the unit tests and the
server's villager check.

## 5. Measurements (easy, the tests' seed: test server 6 for runs 1 to 4, test server 3 from run 5 on, test server 4 after the hook)

### 5.1 The sprint on six ways (`WALK1=ways`, 6 reps an arm, line and fix in turn)

Each way 70 along x in the sky (`mc.goTo` to its far end, range 1, a staged walk of 8 stages), the kit of iron tools and 32
cobblestone, fed to 20 before each walk: `flat`; `turns` (walls three high across every 10, an opening of 3 at alternate sides);
`forest` (46 oak trunks 4 to 6 high with leaves from 2 over the grass, 30 bumps of dirt); `hill` (heights 0 to 6, neighbours at
most one apart); `steps` (stairs of one up and down); `cave` (a winding tunnel two high with a bumpy floor). Stops: the physics'
sprint on, then off, before the walk's end. Standing: ticks with under 0.01 moved across between the walk's first move and its
last. Food: the server's exhaustion used (`foodExhaustionLevel` with food and saturation, 4 a point).

Run 4 of the round (`.lab/run4.log`; the stage's hook by `shimStages`, section 4), line and fix in turn each rep:

| Way | Arm | n | Arrived | Time s | Sprint stops /100 m | Stops told /100 m | Standing ticks | Handed on | Exhaustion /100 m | Plans | Resets (not by a new goal) | Incidents | Hurt | Corrections |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| flat | line | 6 | 6 | 13.5 | 11.6 | 11.6 | 6.3 | 0.0 | 9.55 | 9.0 | - | - | 0.0 | 0 |
| flat | fix | 6 | 6 | 12.7 | 0.0 | 0.0 | 0.0 | 8.0 | 9.90 | 9.0 | - | - | 0.0 | 0 |
| turns | line | 6 | 6 | 20.2 | 12.9 | 12.9 | 56.5 | 0.0 | 9.54 | 13.0 | block_updated 24 | - | 0.0 | 0 |
| turns | fix | 6 | 6 | 19.7 | 2.6 | 2.6 | 49.8 | 8.0 | 9.87 | 13.5 | block_updated 24 | - | 0.0 | 0 |
| forest | line | 6 | 6 | 14.2 | 12.2 | 12.2 | 3.3 | 0.0 | 9.40 | 13.8 | block_updated 27 | mode_replan 4 | 0.0 | 0 |
| forest | fix | 6 | 6 | 13.5 | 0.5 | 0.5 | 0.0 | 8.0 | 9.92 | 13.5 | block_updated 25 | mode_replan 2 | 0.0 | 0 |
| hill | line | 6 | 6 | 19.0 | 10.1 | 10.1 | 7.3 | 0.0 | 9.60 | 14.3 | block_updated 32 | recentre_kept 5 | 0.0 | 0 |
| hill | fix | 6 | 6 | 18.7 | 0.0 | 0.0 | 2.3 | 8.0 | 10.04 | 15.8 | block_updated 41 | - | 0.0 | 0 |
| steps | line | 6 | 6 | 22.1 | 11.4 | 11.4 | 23.2 | 0.0 | 10.85 | 9.0 | - | recentre_kept 25 | 0.0 | 0 |
| steps | fix | 6 | 6 | 20.9 | 0.0 | 0.0 | 15.0 | 8.0 | 10.77 | 9.0 | - | - | 0.0 | 0 |
| cave | line | 6 | 6 | 17.1 | 10.2 | 10.2 | 5.2 | 0.0 | 9.55 | 9.0 | - | - | 0.0 | 0 |
| cave | fix | 6 | 6 | 15.6 | 0.0 | 0.0 | 0.0 | 8.0 | 9.92 | 9.0 | - | - | 0.0 | 0 |

- **The sprint's stops**: 10 to 13 a 100 m on the line, every one but the turns' digs at a stage's end (the plugin's `fullStop`:
  48 in 6 walks of every way, 46 in the forest, where a mode's replan came first twice); with the fix none at a stage's end on
  any way. Left with the fix: the turns' two stops for a wall to dig (the plugin's stop before a node with work, 12 in 6 walks on
  both arms) and the forest's 2 in 6 walks at a mode's replan (`nav.ts` `onMode`, a hostile seen near: the new mode's plan, a new
  goal; the line had 4). Every stop of the physics' sprint went to the server as a stop (the stops told equal the stops).
- **Handed on**: 8 of 8 stages every walk (the last stage is the plugin's own walk to the goal and its stop: the walk's end).
- **Standing** (ticks with under 0.01 moved across between the walk's first move and its last): down on every way (flat 6.3 to 0,
  hill 7.3 to 2.3, steps 23.2 to 15.0, cave 5.2 to 0); the turns' 50 are the two digs.
- **Time**: 0.3 to 1.5 s less a walk of 70 (2 to 9 %). **Food**: on five ways 0.3 to 0.5 more exhaustion a 100 m (3 to 6 %, more
  of the way sprinted), on the steps 0.08 less; at most 0.13 food points a 100 m.
- **Plans** the same within the walks' spread; **incidents**: the line's `recentre_kept` (5 on the hill, 25 on the steps: nav.ts
  keeping the plugin's recentre at a stage's goal off a step's edge) are gone with the stops they came from. No hurt, no
  correction, every walk arrived, on both arms.

### 5.2 The gaps (`WALK1=gaps`, 6 reps an arm)

A trench one wide across a field of stone 25 wide, the bot from 9.5 before it to 9.5 beyond (`mc.goTo`, range 1: one stage),
its start 0.047 further on each rep (the run's phase at the rim): `g1d1` one deep, `g1d3` three deep, `g1up` the far side one up,
`g1down` one down, `g1food` three deep at food 6. The server's position read by RCON every 40 ms.

The gaps of one, run 4 (`g1*`; the arms differ only at a staged walk's stages and at food 6 or less, so these are the same on
both, crossing by crossing):

| Gap | Arm | n | Ran over | Jumped | Fell in | Arrived | Lowest feet (client) | Lowest feet (server) | Ran over: ticks wholly over / tick before the step | Corrections | Time s |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| g1d1 | line | 6 | 3 | 1 | 2 | 6 | -1.0 to 0.0 | -1 to 0 | 1/on the ground | 0 | 3.8 |
| g1d1 | fix | 6 | 3 | 1 | 2 | 6 | -1.0 to 0.0 | -1 to 0 | 1/on the ground | 0 | 3.8 |
| g1d3 | line | 6 | 3 | 3 | 0 | 6 | 0.0 to 0.0 | 0 to 0 | 1/on the ground | 0 | 3.7 |
| g1d3 | fix | 6 | 3 | 3 | 0 | 6 | 0.0 to 0.0 | 0 to 0 | 1/on the ground | 0 | 3.7 |
| g1up | line | 6 | 0 | 6 | 0 | 6 | 0.0 to 0.0 | 0 to 0 | - | 0 | 3.5 |
| g1up | fix | 6 | 0 | 6 | 0 | 6 | 0.0 to 0.0 | 0 to 0 | - | 0 | 3.5 |
| g1down | line | 6 | 6 | 0 | 0 | 6 | -1.0 to -1.0 | -1 to -1 | 1/on the ground, 2/in the air | 0 | 3.6 |
| g1down | fix | 6 | 6 | 0 | 0 | 6 | -1.0 to -1.0 | -1 to -1 | 1/on the ground, 2/in the air | 0 | 3.6 |
| g1food | line | 6 | 0 | 6 | 0 | 6 | 0.0 to 0.0 | 0 to 0 | - | 0 | 4.6 |
| g1food | fix | 6 | 0 | 6 | 0 | 6 | 0.0 to 0.0 | 0 to 0 | - | 0 | 4.6 |

- **Ran over with no jump**: 3 of 6 over the gap one deep and three deep, 6 of 6 onto the far side one down, none onto one up
  (jumped every time); every run over had its box wholly over the gap for one tick and the tick before the step on the ground
  (onto one down: it lands, two ticks), its lowest feet at the take-off's level on the client and on the server alike. No
  correction. The game's move (section 3).
- **g1d1** (one deep): the 2 "fell in" are the phases where the game's rule puts the box over the gap for two ticks (the ticks:
  the box's front 0.11 short of the far block after its first tick over the gap, then down to the trench's floor at -1 against
  its far wall, and a jump out); arrived, unhurt. Run again with the plans recorded (the fix arm, 6 walks, `.lab/neigh1.log`):
  the plan was the simple jump over it every time (the plugin's parkour from 9400.5,180,9399.5 to 2 along), and 3 ran over, 1
  jumped, 2 went down into the ditch and jumped out of it, none hurt. The plugin's straight run (`lib/physics.js`
  `canStraightLine`, 49 to 66) counts a run on as straight while a sprint-jump begun up to 6 ticks later still reaches the next
  node; out of a ditch one deep it does, so there it runs on, and in the phases where the game drops the box in, the jump comes
  from the ditch's floor. Three deep it does not, and the plugin jumps from the rim (`g1d3`: no fall).
- **g1food** (three deep, food 6): jumped 6 of 6 on both arms (the run-up at a walk: the plugin's sprint preview did not carry
  over in any of these phases either).

The wider gaps, three deep and 9 long across the way (a way round them about 5 to the side), the field and the kit new for every
walk: `g2food` and `g3food` (2 and 3 wide, food 6: the body walks) from run 7 (`.lab/run7.log`), `g3` (3 wide, food 20) from
run 5 (`.lab/run5.log`; its other cases there were spoilt by the blocks a walk that went down left in the trench, hence the new
field each walk). "A long jump over it planned": a plan's parkour from before the trench to past it over two or more (the plans
recorded with their jumps, `path_update`); "bridged": blocks placed (the kit's cobblestone) and a simple jump over what was left.

| Gap | Arm | n | A long jump over it planned | Jumped | Ran over | Fell in | Bridged (blocks placed) | Down through (planned) | Round it | Arrived | Lowest feet | Hurt | Corrections | Time s |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| g2food | line | 6 | 6 | 3 | 0 | 3 | 0 (0) | 0 | 0 | 6 | -3.0 to 0.0 | 3 | 0 | 6.3 |
| g2food | fix | 6 | 0 | 0 | 0 | 0 | 6 (6) | 0 | 0 | 6 | 0.0 to 0.0 | 0 | 0 | 5.5 |
| g3food | line | 6 | 6 | 0 | 0 | 6 | 0 (0) | 0 | 0 | 6 | -3.0 to -3.0 | 6 | 0 | 8.3 |
| g3food | fix | 6 | 0 | 0 | 0 | 0 | 6 (12) | 0 | 0 | 6 | 0.0 to 0.0 | 0 | 0 | 6.3 |
| g3 | line | 6 | 6 | 6 | 0 | 0 | 0 (0) | 0 | 0 | 6 | 0.0 to 0.0 | 0 | 0 | 3.4 |
| g3 | fix | 6 | 6 | 6 | 0 | 0 | 0 (0) | 0 | 0 | 6 | 0.0 to 0.0 | 0 | 0 | 3.4 |

- **Food 6, the line**: the plugin planned the long jump every time (over three: from the rim's cell to 4 along, a sprint's jump)
  and took it at a walk: over two 3 of 6 fell in, over three 6 of 6, each fall 3 deep and a jump's height (1 point of health
  each), then out by digging steps (the ticks: the take-off at a walk's 0.22 a tick, the feet down 0.57 to 0.76 past the rim).
- **Food 6, the fix**: no long jump in any plan (the searches all at food 6, on the walking copy); the plugin bridged instead,
  one block over two, two over three, from the kit, and took a simple jump over the last cell: no fall, no hurt, and faster
  (5.5 s against 6.3 over two, 6.3 against 8.3 over three). Without blocks to place it goes round or down through (the unit
  test's plan over the same trench: round it).
- **Food 20**: the long jump over three on both arms, every one made (`g3`): the fix changes nothing while the body sprints.

### 5.3 The neighbours (the fix, one rep each)

On test server 3, one job (`.lab/neigh1.sh`, `.lab/neigh1.log`), before the `nav.ts` hook: these drills walk less than 24 across
(no staged walk), so what of the round is in them is `foodPreview` and the wrap of `setGoal` (which keeps nothing without a
hand-on).

- 10c's jump drills (`jumps10c.itest.ts`, `JUMPS10C_REPS=1`): 14 of 14 pass. The simple jumps (`deep1`, `lava1`, `nether1`) ran
  over with no jump (the drill's "jumped none"); the long ones (`long2`, `long3`, `up2`, `long2fire`, `long3fire`) were planned and made;
  `landmob` and `landwither` arrived with the first step beyond 3 from the mob; `rimfire` held once at the rim (`jump_held`);
  `fightgap` killed its zombie, `deep1fight` its skeleton, alive at 20; `catch` alive at 20.
- 11j's lava drill (`lavaDrill11j.itest.ts`, 2 reps, z10t-s6's delta, seeds 1101 and 1102): both pass; no touch of lava, no
  death, one guard stop each.
- 16c's sprint drills (`sprintPacket16c.itest.ts`, the fix arm, 1 rep): 14 of 14 pass: the flag, the sprint-jumps, food 6 (a
  walk at 4.3, nothing told; at 7 the sprint told), the shield, the knock-back walking and sprinting, the four swims, food a 100
  m (a walk 0, a sprint 2.49, sprint-jumps 1.36 points). The one `forced=1` of `food6` is the drill's own teleport between its
  halves.
- 15l's item use (`useSlow15l.itest.ts`): 9 of 9 pass; the parkour jump with a meal begun on the way held at the rim in the slow
  arm ("an item in use: waits for its end"), fell in none.

After the hook, on test server 4, one job (`.lab/neigh2.sh`, `.lab/neigh2.log`; after `git merge main`): the neighbours that
walk a staged walk, one rep each of the fix, and the ways again through the hook.

- 17e's edge drill (`caveFlight17e.itest.ts`, `CAVE17E=flight,clutch`, the fix arm, 1 rep): both pass. `flight`: z17d-s5's flight
  at health 3 from the cave mouth's ledge, not into the cave (2.6 s by its mouth, deepest y 48), no hit, alive at 3. `clutch`: the
  clutch drop's block set 5 ticks into the fall of 4, landed on it, health 3 to 3.
- 11t's goTo drills (`walkLegs11t.itest.ts`, its five default cases, 1 rep): 5 of 5 pass. `siteG` (z11c-s2's walk over the lava
  sea to the forest's floor) 277.9 s, 131 placed, 2.7 off the goal; `siteH` 185.2 s, 91 placed; `course` (a lava sea, a ravine
  and a wall) 86.8 s, 42 placed; `mountain` walked down the staircase from the tower, nothing placed, 114.1 s; `round` walked
  round the lava lake, nothing placed, 12.5 s. Within what 14b's record gives for the same five (siteG 241 s and 125 placed,
  siteH 175 s and 86, course 87 s, mountain 1 placed, round 0).
- The ways through the hook (`walk1.itest.ts`, `WALK1=ways`, the fix, 2 reps), against run 4's fix (through the shim):

| Way | n | Arrived | Time s (run 4) | Sprint stops /100 m (run 4) | Standing ticks (run 4) | Handed on | Exhaustion /100 m (run 4) | Hurt | Corrections |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| flat | 2 | 2 | 12.7 (12.7) | 0.0 (0.0) | 0 (0.0) | 8 | 9.90 (9.90) | 0 | 0 |
| turns | 2 | 2 | 19.4 (19.7) | 2.6 (2.6) | 50.5 (49.8) | 8 | 9.87 (9.87) | 0 | 0 |
| forest | 2 | 2 | 13.2 (13.5) | 0.0 (0.5) | 0 (0.0) | 8 | 9.91 (9.92) | 0 | 0 |
| hill | 2 | 2 | 18.6 (18.7) | 0.0 (0.0) | 2 (2.3) | 8 | 10.09 (10.04) | 0 | 0 |
| steps | 2 | 2 | 20.2 (20.9) | 0.0 (0.0) | 15 (15.0) | 8 | 10.77 (10.77) | 0 | 0 |
| cave | 2 | 2 | 15.5 (15.6) | 0.0 (0.0) | 0 (0.0) | 8 | 9.92 (9.92) | 0 | 0 |

  The turns' stops are the two digs again ("the plugin's stop before a node with work", 4 in 2 walks); no mode's replan in the
  forest's two walks.

## 6. Tests and checks

- `npm run typecheck` (`tsc --noEmit`): clean, before and after the merge of main and the hook.
- `src/body/walk1.test.ts` (new, 22 tests, no server): the gap's rule in the replica and prismarine-physics phase by phase (the
  same outcome in every phase, sprinting and walking, three deep, one deep, the far side one down); `stageHandsOn`; `walkStage`
  and the kept keys on a fake bot (the hand-on, a catch-up tick, the plugin stopped before the next goal, the kept keys let go
  with no plan, the knob off, the stops for work and the errors); `previewSprint` and `planAtAWalk` (16c's knobs, creative, the
  knob off); `installWalkFlow`'s two wraps of the bot's physics and of the plugin's search (a copy with the sprint off at food 6,
  the plugin's own movements untouched); and the plugin's own A* over a trench 1, 2 and 3 wide: at a sprint the jump over 2 and 3,
  at a walk the way round them, over 1 the simple jump at both. 22 of 22 pass.
- The whole unit suite once (`npx tsx --test --test-concurrency=1 "src/**/*.test.ts"`, `OPENAI_API_KEY` unset): 5045 tests, 5038
  pass, 5 skipped, 2 fail: `src/brain/town/managers.test.ts`'s two (the site managers' processes; the known two red on
  Windows, untouched by this round). 43.5 minutes, on commit `11a62a07` with the record's draft. Again after the merge of main
  and the hook (`npm test`, files side by side, 4.7 minutes): 5098 tests, 5088 pass, 5 skipped, 5 fail: the managers' two, the
  look round of `src/body/cosmetics.test.ts` and 10z's of `src/body/lavaHandover10z.test.ts` (both on the brief's list of flaky
  ones), and `src/supervisor/difficultyReview.test.ts`'s "review 4, on Windows" (a file held open at a lock's release, timed); the
  three files alone again: 26 of 26 pass.
- The server tests (section 5): `walk1.itest.ts` (new): `ways` and `gaps` line against fix, 6 reps an arm (runs 4 to 7), and
  `vanilla` (10 of 10); the neighbours one rep each on the fix (section 5.3), all pass, the staged ones and the ways again after
  the hook. Kept: test server 4 (`--keep`, 127.0.0.1:25804, the tests' seed), the one the last job ran on (after the hook);
  test server 3, where runs 5 to 7 and the first neighbours ran, was used by drw2's job since.

## 7. Open points

Each with the round's recommendation.

1. **The plugin's stop at a walk's real end** (`fullStop`: every key let go, the speed across set to nothing at once, the recentre)
   stays: 17b3's open point, kept on the owner's word (AGENTS.md section 14). With the stages handed on it now comes once a walk,
   at its goal. Recommendation: keep.
2. **A mode's replan** (`nav.ts` `onMode`: a hostile seen near or gone, the walk planned again under the new mode's rules) is a new
   goal and lets go of the keys for a tick (the forest: 2 in 6 walks with the fix). It is a stop where the walk's rules change.
   Recommendation: keep; hand its keys on as a stage's only if the owner sees it.
3. **The stops for work on the way** (a block to dig or place: the turns' walls, 2 a walk) and **the whole-way plan at a staged
   walk's start** (the bot stands while it is planned, 19e3) stay: a player stops to dig, and the plan is the walk's. Keep.
4. **A stage's end in water, in the air, at a jump over a gap or with the lava guard holding** keeps the plugin's stop
   (`stageHandsOn`). The water is swim1's. Recommendation: keep; swim1 may hand on in water if its rules want it.
5. **No sprint stop at a real collision sideways.** The game's client stops a sprint when the move is stopped across by more than
   a minor collision; prismarine-physics and mineflayer do
   not, so a bot that runs into a wall keeps the sprint the server is told of. Not seen on the six ways (the plugin's walk does not
   run into walls). Recommendation: leave unless seen; else a narrow rule in `sprintPacket.ts`.
6. **At food 6 or less the jumps over two are left out**, by the plugin's own rule for a walk (`maxD` 2), though the lab's
   walk-jump made a flat gap of two from its run-ups (100 of 100). Such a jump lands only with the keys held to the end, as 10c's
   long jumps. Recommendation: keep.
7. **A long jump planned at food 7 and met at 6** (the bar falls between the plan and the jump): the preview walks, the plugin
   presses no key at the rim, and its own futility check (3.5 s with no node reached, `resetPath('stuck')`) plans again, now for a
   walk. A stand of 3.5 s, once. Recommendation: leave; if seen, `jumps.ts` `holdJumps` can ask for the new plan at once, as it
   does for a long jump under fire.
8. **The eval's trace does not record `stage_handed_on`** (the server test reads it). Recommendation: none needed; the sprint's
   stops show in a run's server-side view and in the trace's programs' times.
9. **The test runner's slot.** `npm run test:file -- --keep` takes the first slot no job holds, so a kept server of another round
   is taken, and one of another seed is made anew (its world gone). This round held its claims to named slots with a scratch
   runner (`.lab/onSix.ts`, `.lab/onSlot.ts`: `claimTestServer`'s `slots`). Recommendation: a `--slots` option for the test
   runners (`testBody.ts`), so the coordinator can give each round its slot.

## The coordinator's review

The branch is as handed in (`99a1055d`; main `6d251d62` was already merged in at `3793b04d`). `git merge main` had nothing to add.

- `npx tsc --noEmit` is clean.
- **Unit tests:** every bot gets the change, so the whole suite ran at concurrency 2: 5,098 tests, 5,090 pass, 5 skipped, 3 fail.
  - 2 are the known Windows reds of `src/brain/town/managers.test.ts`.
  - 1 is `pathBudget.test.ts`'s timing test ("a planning loop's turn", 34 ms under the load of four other rounds' server jobs). Alone it passes 8 of 8.
  - None is in anything this round touched.

### The code read
- **`nav.ts`:** two lines, the import and `stagedGoto`'s stage goto through `walkStage`. The final goto to the walk's goal and the round's `setGoal(null)` are the plugin's as before, so the walk's real end keeps `fullStop` (17b3, the owner's word).
- **`body.ts`:** one call, `installWalkFlow(bot)` after `setupNavigation`.
- **`walkFlow.ts`:**
  - The pure `stageHandsOn` refuses a hand-on with a plan that is not whole, more than 2 moves left, any dig, place or parkour move left, off the ground, in water or lava, no forward key, the plugin working, or the lava guard holding.
  - The `setGoal` wrap keeps forward, sprint and jump only for a non-null goal within 2 ticks of a hand-on. It lets them go after one tick if the plugin has no plan.
  - A hand-on leaves the stage's goto behind, and its GoalChanged is swallowed. In `stagedGoto` nothing but `halted()` and the next goal stands between a hand-on and the next `setGoal`, so the plugin never walks on unasked.
- **`foodPreview`:**
  - It wraps `bot.physics.simulatePlayer` to drop the sprint at food ≤6. That is 16c's rule, which the body's walk already keeps, and the control object is restored after each call.
  - It wraps `getPathFromTo` to plan on a copy of the movements with `allowSprinting` off. The plugin's own movements are untouched.
- No model-facing text changed. The one new event, `stage_handed_on`, is read only by the server test.

### Server test
`walk1.itest.ts`, `WALK1_ARMS=fix WALK1_REPS=2 WALK1_WAYS=flat,hill,steps,cave WALK1_GAPS=g1d3,g2food,g3food,g3`, behind the gate, on test server 4 (the round's kept server; it stays up). 9 of 9 tests pass.

| Case | Review (fix, 2 reps) | The record's fix arm |
| --- | --- | --- |
| flat | 12.8 s, 0 stops a 100 m, 0 standing, 8 handed on | 12.7 s, 0, 0, 8 |
| hill | 18.9 s, 0 stops, 2 standing, 8 handed on | 0 stops, 2.3 standing |
| steps | 20.5 s, 0 stops, 15 standing (the plan's digs), 8 handed on | 0 stops, 15 standing |
| cave | 15.6 s, 0 stops, 0 standing, 8 handed on | 0, 0 |
| gap 1, 3 deep | ran over 1, jumped 1, fell in 0 | 3 / 3 / 0 of 6 |
| gap 2, food 6 | bridged 2 of 2, no long jump planned, 0 hurt | bridged 6 of 6 |
| gap 3, food 6 | bridged 2 of 2, 0 hurt | bridged 6 of 6 |
| gap 3, food 20 | long jump planned and made 2 of 2 | 6 of 6 |
| the game's step | 10 of 10 as the replica | 10 of 10 |

On every walk nobody was hurt, there was no correction, and the bot arrived.

### Open points
All are taken with the round's recommendations, by the owner's standing word.
- **Points 1 to 8:** kept as recommended.
- **Point 9** (a `--slots` option for the test runners, so each round keeps its kept server) is a tooling candidate for after z25. The coordinator's reviews have managed with the first free slot.

Merged. swim1 may now hand on a stage in water (point 4) if its rules want it; it is told that `walkStage` is in `nav.ts`.
