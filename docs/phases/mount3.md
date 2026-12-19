# Round mount3: a ridden horse jumps up a rise

Directly on `main`, in the owner's session of 2026-12-12, after mount2. The checkout held only this round's work when it
was committed.

## 1. The case

mount2's first open point: "No jump. A ridden horse's way ends at a rise of two blocks, which a player's horse jumps: one
of two rides over the world's own plain ended so" (8.2 blocks short on a hillside). Asked at mount2's end whether the
jump is next, the owner (2026-12-12): "yes, add jumping too".

## 2. What the game does

As the 1.21.11 game behaves (looked up for this round, not taken from memory):

- **The rider's client charges the jump.** In the tick the jump key is pressed the counter is 0; each further tick it
  is held adds one, and the charge is a tenth of the counter under 10 ticks, then 0.8 plus 0.2 divided by the ticks
  less 9 (it falls again after the tenth). When the key is let go, the client tells its horse the power (the charge
  times 100, floored) and sends the server the player command `start_riding_jump` with it.
- **The horse takes a share of its jump strength**: all of it from a power of 90 on, under that 0.4 plus 0.4 times the
  power divided by 90. Only a saddled horse takes the jump.
- **The jump itself is the client's**, in the ridden horse's own tick: on the ground, its upward speed is set to the
  jump strength attribute times that share (times the block's jump factor, plus a jump boost's part), and with the
  forward key held 0.4 times the share is added ahead. The server is told the result as `vehicle_move`, like every
  move of a ridden horse.
- A ridden horse's speed is its `movement_speed` attribute as it is (mount2 had left that open).

Seen on the test server: the client is told a horse's `jump_strength` (0.7 and 1.0 as summoned), and the server takes
the jump's moves (no place set back in any ride).

Not looked into: the push a ridden horse has in the air (the library's 0.02 a tick stands for it here; the game's is known as
a tenth of the horse's speed), what the server does with the command beyond taking it, a horse's jump over a gap.

## 3. The change

- **The charge** (`src/body/horseRoute.ts`: `jumpApex`, `chargeOf`, `jumpCharge`, `jumpRise`; pure): the height a jump
  carries (0.08 a tick of fall, 0.98 kept), the key's ticks 1 to 9 with their power and share, the least charge of a
  horse that clears a rise by 0.35, and the highest whole rise a horse jumps: none under a strength of 0.6, 2 blocks
  for 0.7, 4 for 0.85, 5 for 1.0. A strong horse does not jump its whole height at a low rise.
- **The jump as a move of the way** (`horseJump`, pure, and one more edge in `horseRoute`'s search when it is given a
  jump strength): straight ahead in one of the four directions, from a column the horse stands in over the column
  before the rise (a horse stands a column off a wall: its box reaches 0.2 into it) onto the rise's top. The column
  between is dry level ground; the top is the rise's own ground (no fence, wall or leaves), holds a horse standing and
  goes on a second column at its height or a step under it; and from the ground to the jump's top nothing stands over
  the three columns' width of the take-off, the column between and the landing, up to the rider's head over the middle.
  A jump costs the way four columns. The way's cells carry the charge on the landing (`RouteCell.jump`).
- **The jump ridden** (`src/body/horseRide.ts`): before a jump the horse comes to rest on the column it jumps from, is
  turned straight at the rise and ridden against it; then the jump key is held for the charge's ticks
  (`player_input`), and at its release the client sends `entity_action` `start_riding_jump` with the power and begins
  the jump in the horse's physics (`beginJump`: the upward speed, the push ahead), forward held through the air until
  the horse is on the ground again. On the top: on along the way. Back on the ground below: once more, then the leg
  ends as blocked. The jump strength is the attribute the client was told (`horseJumpStrength`; not told: no jump).
  `horseKnobs.jump` off is mount2's line.
- **For the model.** No new call: the horse jumps on the way `mc.goTo` rides. The ride's error where the way ends says
  what this horse jumps: "... A ridden horse takes dry ground and steps of one block, this one jumps up a rise of 2 at
  most (straight at it over level ground, onto a top that holds it), and it needs room over its rider. ..." (a horse
  that jumps none: "this one jumps no higher"). The pack `packs/riding.md` says the same rule. The body's event of a
  ride counts its jumps.
- **For the eval**: `v4-ride-up-a-terrace`, v3's ride with a terrace two blocks high across the levelled lane and the
  place on it, a horse of jump strength 0.7; the script is v3's.

## 4. Tests and measurements

- `src/body/jumpMount3.test.ts`, 4 unit tests: the charge (powers, shares, the cap at 9 ticks, the least charge, the
  rises by strength, the attribute read); the jump as a move (a terrace of two from two columns off and from nowhere
  else, the way with and without it, a rise of three by strength, a roof in the jump's height, a second rise behind the
  first, a wall one column thick, water before it, a fence on top); the jump in the horse's physics (from rest against
  the rise onto its top for strengths 0.7 to 1.0 and rises 2, 3 and 5, the height reckoned within 0.05 of the height
  jumped); the error's words. `steerMount2.test.ts` has the changed sentence.
- `src/body/jumpMount3.itest.ts`, 2 server tests, run twice, both 2 of 2:
  - **A terrace two high, a horse of 0.7.** Line: "unreachable: rode the horse 10.2 blocks; its way ends 7.4 blocks
    short of the place: a rise of more than 1 block (stone). ... this one jumps no higher ...", the horse on the ground
    before it. Fix: at the place on the terrace after 3.5 s, 17.1 blocks ridden with 1 jump, the server has the horse
    at the terrace's height, no place set back, the client 0.02 from the server's place of the bot, still seated.
  - **A terrace three high.** The horse of 0.7 ends before it: "... this one jumps up a rise of 2 at most ...". A horse
    of 1.0 is on it after 3.4 s, no place set back.
- The neighbours on the same test server: `steerMount2.itest.ts` 5 of 5 (its horses have the jump strength the game
  drew for them: the wall two high and one thick is ridden round as before), `seatMount1.itest.ts` 6 of 6.
- `npm run typecheck` clean. The unit suite: 5,577 tests, 5,570 pass, 4 skipped, 3 fail in `src/supervisor`, untouched,
  as in mount1's and mount2's runs.
- The eval `v4-ride-up-a-terrace`: the script (`--check`, no model) twice, success after 5.6 and 5.3 s. With the
  model (gpt-6-luna, the default) once, after the owner had changed the key (a first start had ended at "401 Your API
  key has been invalidated" before its first answer; its record was taken out of the statistics): success after
  12.8 s, 4 calls: a plan, `recall` of the pack `riding`, a program that looks for the horse and mounts it, then
  `mc.goTo({ x, y, z }, { range: 2 })` from the saddle to the place on the terrace, the horse jumping on the way (the
  observation's seat at y 69.8 before and 71.8 after); on the horse 2.8 from the place when the run's check ended it.
  61,128 tokens in (44,095 cached), 307 out. The run reached its place, so the error text that says what a horse
  jumps was not read by the model in it. The Mac's memory pressure read "warning" before this run (41 % free, no other
  server up; the server's tick 28 ms).
- The Mac's memory pressure read normal before each server test and eval run.

## 5. Open

- With the model: one run of one scenario, on a levelled lane; what it does with a way that ends short of a rise too
  high for its horse is not seen.
- A jump is taken only straight at a rise, from two columns off over level ground, onto a top two columns deep and
  three wide with nothing higher beside it. So none up a slope whose rises of two follow each other column by column
  (the hillside of mount2's check ride may be such a one: not ridden again), none diagonally, none onto a single block.
- No jump over a fence, a wall one block thick or a gap; no jump down (drops of two as before).
- In the air the horse has the library's push, a little less than the game's: a jump here needs a rise's top within
  reach of that, which the unit test's cases had. The landing is the physics' own; a horse set back by the server in
  mid-jump is taken where the server has it and tries once more.
- A jump boost on the horse, honey or another block that damps a jump under it are not reckoned; the rider's head is
  reckoned at 2.9 over the horse's feet (mount2).
- The horse rests before each jump (about a second with the charge): a player charges while riding up.
- A horse whose jump strength the client was not told is not asked to jump. Donkeys and mules: steered and jumped by
  the same code, not tried.
- Not seen in a game with a person, and no whole run has a horse.
