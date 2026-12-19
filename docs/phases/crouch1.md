# Round crouch1: through a gap only a crouching body fits

The owner, 2026-12-15, translated: "he is still stuck in his building, standing on a half slab in a hole;
building up does not work on a half slab. Why does building out sideways not work? Also there would be a gap
for him if he crouched, since in Minecraft you can get under 1.5 blocks that way. Build that in, so that he
gets through in such a case and in general through gaps a crouching player gets through, above all with slabs."

## The case

Toby's trace (`runs/2026-12-15_agent_Toby.jsonl`, pool server 2, peaceful), the marketplace of his
settlement, turns 46 to 63: the bot stood at (271.6, 67.5, -33.5) on a bottom oak slab at (271, 67, -34) over
planks, under the one cell of the marketplace's floor still open at (271, 69, -34). Every cell beside the slab
had planks at y 69; west of it, (270, 66..68, -34) was air over stone at 65, a room of three blocks.

Why nothing got him out:

- **Up**: the tower (`pillar.ts`) refuses from a slab: the jump from 67.5 does not clear the next block's top.
- **Sideways, building or digging**: the marketplace's box is a building's (`keepClear.ts`, w17): the walk's
  plans price every dig and every block set there at 1000, and `mc.mine` and `mc.place` refuse there
  (`api.ts`, `offBuildings`). The planks at 69 are the marketplace's floor.
- **Sideways, walking**: the pathfinder plans in whole cells, two of them for a body (feet and head). From the
  slab (its start node one up, y 68) the drop west checks the head's cell at (270, 69, -34): planks. Standing on
  the slab's top the body reaches 69.3; there is 1.5 of room (67.5 to 69.0).

The walk said "no move from here" for 17 programs and about 25 minutes. Later in the trace Toby stands at
(272, 66, -31) (the facts at 5,415 s) and goes on with the settlement; how he got out the trace does not say.

## The game's rules (as the 1.21.11 game behaves)

For a player:

- Standing 0.6 × 1.8, eyes 1.62; crouching 0.6 × 1.5, eyes 1.27 (swimming, sleeping, the spin attack 0.6).
- The pose at each tick's end: the wanted one is crouching while shift is held (and not flying), else standing.
  If the wanted box fits, that one; else crouching if it fits, else swimming. So a player whose standing box
  does not fit crouches with shift let go: the pose is forced. The box is tested shrunk by 1e-7.
- The edge hold: with shift held, on the ground, moving down at most, the move is stepped back by 0.05 until no
  drop deeper than the step height (0.6) is under it. It holds for the server's move of the player too, so a
  body that walks off a ledge with shift held is set back.
- Not among these: the pace of a crouch (the sneaking speed, 0.3 of the walk) in a forced crouch. Taken from
  the game's behaviour (a player under a slab moves slowly); here it is the crouch's pace in both.

What the project's libraries have: prismarine-physics simulates a body 1.8 high in every pose and applies its
own edge hold with a coarse test (no hold under a ceiling); mineflayer sets the entity's height and eyes by the
shift flag alone; mineflayer-pathfinder plans in whole cells and so has no move with 1.5 of room.

## The change

`src/body/crouch.ts`, all behind `crouchKnobs.on`:

1. `installCrouch` wraps the physics' `simulatePlayer` (the tick and every preview, as `blockSpeed.ts` does):
   the body's box is the crouching one while shift has been held for two ticks (the server's pose comes a tick
   after the shift it was told) or where only the crouching box fits; in a forced crouch the keys are at the
   crouch's pace with no sprint and no edge hold. `poseAt` is the game's choice with the real block shapes.
2. `crouchPose` sets the entity's height and eyes as the pose has them, each tick: mineflayer would set a
   standing body when shift is let go in a forced crouch, and `free_head` (`suffocation.ts`) reads the eyes.
3. `planCrouchMoves` adds the pathfinder's moves through such a gap (`crouchStep`): the four sides, the real
   heights of the feet's floor and of the shapes over the head (a slab under the feet, a slab or a trapdoor over
   the head), a step up of 0.6 at most, a drop of `maxDropDown` at most, no liquid, no block the walk avoids, no
   dig and no block set. Only where standing does not fit and crouching does. Priced 2 (a walk is 1; a dig of
   the ceiling is never cheaper), plus the walk's exclusion areas. Installed in `setupNavigation` before the
   walk's other filters, so theirs hold for it.
4. `crouchTick`, last in the walk's one physics listener: on a crouching move shift is held, sprint and jump off,
   forward on; off a ledge shift is let go once the standing box no longer fits (the forced pose carries the
   body on, with no edge hold) or the body's middle is over the landing's column. After the move shift is let go.

The model reads nothing new: no prompt line, no tool, no observation line.

## Tests and measurements

- `src/body/crouch1.test.ts` (unit, 9): Toby's hole as a world in memory: the feet at 67.5, the one move a drop
  west to 66 and none in the other three ways; the plugin's own A* with no dig finds no path without the
  crouch's moves and the way out with them (the first move a crouch); the plan walked tick by tick in
  prismarine's physics with the crouch's box and keys reaches the landing and the body's top under the planks
  never passes 69, while with the knob off it stands at the slab. A corridor of top slabs (room 1.5) and one of
  bottom slabs under stone two over the floor: planned and walked crouching; a carpet under a top slab (1.44)
  and open ground: no crouching move. The pose (standing, forced, with shift) and the keys off a ledge.
- The search's cost on three recorded sites (`10u-z10m-forest`, `10d-z10d-dungeon`, `10p-z10j-corridor`), each
  search twice with the moves and twice without: the same nodes visited, 0 to 7 % more time a node (forest
  6.4 s against 6.3 to 6.7 s for 43,626 nodes; corridor 184 to 187 ms against 172 to 177 ms for 1,958).
- `src/body/crouch1.itest.ts` (server, knob on and off on the same server, the reflexes on, the box guarded by
  `keepClear` as a building's, the bot with nothing to build with), `mc.goTo` to the way's end:
  - Toby's hole: on, out in 6 s to a block before the goal (goTo's range), crouched on the way, no position
    packet of the server (no set-back), no reflex, standing again at the end (1.8, eyes 1.62). Off: "unreachable
    ... no path from (8300.6, 170.5, 9300.5) (the pathfinder found no move from here)", still on the slab: the run's
    words.
  - The corridor of five top slabs: on, through to the far end, the same; off: unreachable at its mouth, the
    tunnel through the first slab refused in the box.
- `npm run typecheck`: clean. `npm test`: 6,127 tests, 6,114 passed, 9 failed, each failing in the runs of this
  day before the round too or alone green: the supervisor's three (Windows paths, the box's state), the timing
  tests 28c3 and 28c4, and 10z, 13b, 13f and 19f5 under load (alone 10z three of three, the three walking files
  three of four green; 13f and 19f5 failed the same way in the day's runs before the round).
- Server tests of the walks where shift is held or a body drops, the round's code on one test server: `doorWalk`
  10 of 10, `walkLegs11t` 5 of 5 (3 skipped by their own switch), `fall` 8 of 8, `drops` 8 of 8, `edgeStop` 6 of 6,
  `lavaBridge` 10 of 10, `bridgeTip12t` 2 of 2, `pillarUp7h` 3 of 3, `pillarDrop12f` 1 of 1. `deepDark16f` is a
  drill of hours (its limit 6 h): 15 of its cases ran in an hour with none failing, and it was stopped there.

## Open

- Not seen in a game or in a run with a model.
- Only the four sides: no crouch on a diagonal, no jump while crouching (a slab's step up and a gap above),
  no crawl (0.6 high: the game's swimming pose on land needs a trapdoor or a piston).
- A crouching move digs and places nothing: a gap that needs a block taken out on the way is the plugin's,
  which plans it with 1.8 of room.
- The pace of a forced crouch is the sneak's (0.3), taken from the game's behaviour only.
- Ladders and vines under a ceiling of 1.5 are not crouch moves; the other wrappers of the walk see a crouching
  move as any other (a web, a drop rule), which was not tested one by one.
- A program's own `mc.goTo` gets the moves; a reflex's walk that uses the same movements does too, untested.
