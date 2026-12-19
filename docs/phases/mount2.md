# Round mount2: from the first seat the bot rows the boat and rides the saddled horse

Directly on `main`, in the owner's session of 2026-12-11 (finished on 2026-12-12), after mount1. The checkout held only
this round's work when it was committed.

## 1. The case

mount1 seated the bot and left it there: "Not in this round, on purpose: steering. The bot rides along." Its open point:
in a boat's first seat and on a saddled animal the bot stays where it is, because the game leaves the moving to the
rider's client and the bot's client moved nothing; `mc.goTo` got off and walked. Asked at mount1's end whether steering
is next (row a boat, ride a horse), the owner (2026-12-11): "Yes, build steering".

## 2. What the game does

Seen on the test server (`src/body/steerMount2.itest.ts`, first case), not taken from memory:

- A saddle is told to the client as the horse's equipment (`equipment[7]`, "saddle"); the entity's metadata has no flag
  for it. The horse's speed comes as the attribute `movement_speed` (0.225 in the test), its box as 1.3964844 by 1.6.
- The server takes `vehicle_move` from the first rider of a **saddled** horse: 20 moves of 0.2 blocks, the server has the
  horse 4.00 east, no place set back. From the rider of a **bare** tame horse it takes none: 0.00 to 0.11 (the horse's own
  wandering), and it says nothing, no place is set back either.
- `attribute <horse> minecraft:step_height base get`: 1.0. A horse steps up a whole block without a jump.

Not looked into in the game: how fast a ridden horse goes for its speed attribute. The ride uses the library's physics
(prismarine-physics) with the horse's speed in the player's place, which gives 43.17 blocks a second for a speed of 1 (the
figure the game is known by: 9.71 for 0.225), and the server set no place of a ride at that pace back; the server checks
a ridden vehicle's moves for collisions and for "too quickly", not against a pace of its own. Nor looked into: a horse's jump (a
held key that charges), a ridden horse in water, how a saddle is put on.

## 3. The change

No new `mc` function and no new line in the reference (the team prompt stands at 9,398.5 of 9,400 tokens): **steering is
`mc.goTo`**. Seated in a first seat the bot steers from, the call moves the vehicle to the place and the bot is still
seated when it ends. Everywhere else the seat is mount1's.

- **What is steered** (`src/body/mount.ts`: `steerKind`, pure; `steerOf`; `saddled`; the knob `mountKnobs.steer`): from
  the first seat only, a boat or raft that floats on water (`boatMedium`: "in_water") is rowed, a horse, donkey or mule
  that carries a saddle is ridden (the test rode a horse; a donkey and a mule go by the same rule in the game and were
  not tried). A second seat, a minecart, a bare animal and a boat on land are not: from those `mc.goTo` gets off first
  and walks, as in mount1 (`offSeatFirst` takes a predicate for the call the seat keeps).
- **`src/body/steer.ts`** (`steerTo`, called from `mc.goTo`'s binding in `api.ts` after the walk's own refusals): the
  vehicle goes as far toward the place as it can, and the bot stays on it. At the place: the walk's result with
  `rode: { vehicle, blocks, seconds }`. Short of it: the walk's errors with how far it got, what stops it and that the
  bot is still seated (`shortOfIt`, pure, model-facing): `unreachable` (the way ends), `timeout`, `failed` (the game took
  the bot off). The body never gets off by itself there: the vehicle may be a player's, and a horse the body leaves
  behind is lost to it; the model says whether it walks on.
- **The boat** (`src/body/boatWater.ts`, `rowSeated`): the crossing's own ride. The leg loop of `row()` (the way over the
  surface in legs of 72, an ocean monument's zone gone round and the way's end moved out of it: mon1) is now `rideWay`
  with its state in a `Way`, used by the crossing and by the seat's row alike; the crossing's behaviour is unchanged
  (section 4, the neighbours). `rowSeated` rows the boat the bot sits in, keeps the bot in it, and gives the seat back to
  mount1's ticker. Where the water ends short of the place the boat is driven against the bank nearest it and the
  rider's look is turned to that land: the game sets a rider down where it looks, so `mc.dismount()` puts the bot onto
  the land and not into the water. A second rider comes along.
- **The horse's way** (`src/body/horseRoute.ts`, pure): the walk's search plans for a player (0.6 wide, digs, towers). A
  horse is 1.4 wide and digs nothing, so it has a way of its own, as the boat has: A* over columns in eight directions.
  Over a column's middle its box reaches 0.2 into the eight columns round it; it stands on the highest ground under its
  box (`horseStand`), nothing may stand in those nine columns up to its back nor over the middle one up to its rider's
  head (2.9 over the ground; leaves there do not choke a rider), no water, nothing that burns or hurts, nothing the
  client has not loaded. From column to column a step of one block up and a drop of two down. The start is taken as it
  is. The way ends within range of the place or at the column nearest it, with what stops it there: "water (a ridden
  horse's way goes over dry ground only)", "a rise of more than 1 block (dirt)", "a oak_log in the way over the ground",
  "no room for the rider under the stone", "no ground within 2 blocks under it (a drop)".
- **The ride** (`src/body/horseRide.ts`): what the game's client does on a saddled horse. Every 50 ms the rider's keys
  (`horseKeys`, pure: the look turned toward the way's next column by 25 degrees a tick at most, forward held while the
  heading is within 40 degrees, let go before the end so the ground stops it there), the horse's physics (an instance of
  the library's with the horse's box, a step of 1 and its speed attribute), and the packets: `player_input` when a key
  changes, `look`, `vehicle_move`. A place the server sets back is taken and counted; the game naming the horse's riders
  without the bot, or the horse gone, ends the ride as "out" and clears the ride the library would keep (seat1). In
  legs, planned anew when the horse is off its way or a leg's way ended short. While it rides, the ride is the body's
  own as the boat on the water's is (`boatDrop.ts` `riding`): the seat's ticker rests, sneak is held back, and the
  reflexes begin only what saves the body's life; a reaction that cuts the ride gets off first, as in mount1.
- **For the model.** The Riding line of the observation: "Riding: horse (entity 9); you have its first seat and it is
  saddled: mc.goTo(place) rides it there, and you stay on it. mc.dismount() gets off; so does every action but goTo,
  wait, eat, equip and chat." (a boat on water: "... mc.goTo(place) rows it there over the water, and you stay in it.");
  the seats that are not steered read as in mount1, word for word. `mc.mount`'s text and a chat turn's facts say the
  same in their words; the observation's `riding` has `steer: "row" | "ride"` there. The pack `packs/riding.md` has the
  rules (what is steered, what a horse's way takes, what the error means, that the vehicle stays where it is left). The
  guide's page on chat says the agent rows or rides where it is sent.
- **For the eval**: the scenario `v3-ride-to-a-place` (a tame, saddled horse 4 blocks off, a place 32 blocks north on a
  lane levelled by command; success: on the horse within 3 blocks of the place on the map) with its script, and the
  harness's condition `nearColumn` (the distance on the map, at any height: `near` counts the height, which a scenario
  on the world's own ground does not know).

## 4. Tests and measurements

- `src/body/steerMount2.test.ts`, 9 unit tests: what is steered; the seat's lines word for word, mount1's unchanged; the
  error texts; where a horse stands (a step, a wall, a slab, the rider's room, leaves, water, magma, a drop, a pit's
  rim); its way on a world made up in memory (straight, round a wall, not through a gap one wide and through one three
  wide, up steps of one, a river and a cliff with their reasons, a start beside a wall); the keys of a tick; the horse's
  physics (4.86, 9.71 and 14.57 blocks a second for 0.1125, 0.225 and 0.3375 within 0.05; a step of one block taken
  without a jump, two blocks stop it with its box against them); `offSeatFirst`'s predicate. `src/core/conditions.test.ts`
  has `nearColumn`, `src/brain/packs/packs.test.ts` the new scenario's mark.
- `src/body/steerMount2.itest.ts`, 5 server tests (a second real player in the boat), the line (`mountKnobs.steer` off)
  against the fix; run six times while the round was built, the last run 5 of 5, its numbers:
  - **What the game says**: section 2.
  - **A saddled horse to a place 17 blocks off**, behind a wall two high whose end lies 10 blocks to the side, on a
    terrace one block up. Line: the bot gets off ("off the horse first, for mc.goTo"), walks there in 5.7 s, the horse
    is left behind (it wanders by itself, 2.9 to 5.3 blocks). Fix: rode 32.6 blocks in 3.9 s round the wall and up the
    step in one leg, top 9.7 blocks a second (the game's 9.71 for that horse), the server has the horse at the place on
    the terrace, no place set back, the bot's client 0.06 to 0.14 from the server's place of it, the bot on the horse,
    nothing said of getting off.
  - **Water across the way** (four wide): rode 6.3 blocks in 1.0 s, "unreachable: rode the horse 6.3 blocks; its way
    ends 10.2 blocks short of the place: water (a ridden horse's way goes over dry ground only). ..."; the horse stands
    on dry ground a column before the water, the bot on it, no place set back. Then `mc.dismount()` and `mc.goTo` again:
    on foot through the water to the place.
  - **The game takes the bot off mid-ride** (a horse of the slowest kind, 1.5 s into a ride across the box): by
    `ride <bot> dismount`, "failed: rode the horse 6.5 blocks, then the game took you off it (thrown off, pushed out, or it
    went under), 10.3 blocks short of the place" after 1.6 s; by the horse's death, the same after 2.6 s (the game keeps a
    dying horse for a second). Both: no ride left for the library (`clearRide`: it would keep the bot on the horse,
    seat1), nothing in the observation's `riding`, the client 0.00 from the server's place of the bot, and a walk goes on.
    Tried first for this case and of no use: a saddled horse that is **not tame** threw its steering rider not once in
    11 rides over 43 s (mount1's bare wild horse threw the bot after 0.7 to 6.5 s).
  - **A boat on a pond, a second player in its second seat.** Line: `mc.mount`'s text says "you cannot steer", `mc.goTo`
    across the pond gets off and goes round on foot (10.2 to 24.6 s), the boat and the player stay. Fix: "in its first seat:
    mc.goTo rows it over the water"; rowed 11.8 blocks in 2.8 s, the server has the boat and the second player at the
    place, both seats as they were, no place set back. Then to a place on the land south of the pond: "unreachable: rowed
    the oak_boat 7.1 blocks to the bank at (...), 8.9 blocks short of the place, which is not on this water. You are still
    in the boat and look at the land: mc.dismount() sets you onto it, then mc.goTo walks on"; `mc.dismount()` sets the bot
    on the land beside the bank, the second player is still in the boat, and the walk arrives.
- The neighbours' server tests, on test servers of the batches' own, none failed: `seatMount1` 6 of 6 (a boat on land,
  a second seat, a bare horse: as in mount1, word for word), `waterExit7m` 5 of 5 (the crossing by a boat of the body's
  own, which runs through `rideWay` now: 49 blocks across past an iceberg, at night past three drowned), `boatCraft15e`
  12 of 12 (a boat crafted for a crossing, rowed, landed, taken back), `boatTop11o` 2 of 2, `ridersSeat1` 1 of 1, and
  `monumentMon1` with one rep of its two boat parts in both arms (the full drill is hours): a way's end in the monument
  is moved to its zone's edge (ended 83 from the middle, out of the elders' 50, no hit; the line ends in the middle with
  12 hits), and the way past it goes round the zone (384 blocks rowed, 0 s within the elders' 50, no Mining Fatigue; the
  line 287 blocks straight over it, 17 s within, the effect got), as mon1 measured them.
- `npm run typecheck` clean. The unit suite (`npx tsx --test --test-concurrency=4 "src/**/*.test.ts"`): 5,573 tests,
  5,566 pass, 4 skipped, 3 fail, all three in `src/supervisor` (`boxControl.test.ts`, `programs.test.ts`,
  `supervisor.test.ts`: Windows paths and the supervisor's stop on this Mac), which this round does not touch and which
  failed the same way in mount1's run.
- The eval (`v3-ride-to-a-place`), on servers of the eval's own:
  - The script (`--check`, no model) over the plain as the world has it, before the lane was levelled, twice: once at
    the place after 5.3 s; once on a hillside (the start at y 108) the horse rode 48.6 blocks in 6.6 s and its way ended
    8.2 blocks short at a rise of two blocks. The scenario's lane is levelled since (it is to show what the model does
    with the seat); on it the script arrived twice in 4.1 s.
  - The model (gpt-6-luna, the default), once: success after 14.6 s, 7 calls: a plan, `recall` of the pack `riding`, a
    look (`mc.nearbyEntities({ name: "horse" })`), `mc.mount(<its id>)`, then `mc.goTo({ x, z }, { range: 1 })` from the
    saddle, on the horse 1.2 from the place when the run's check ended it. 111,749 tokens in (93,486 cached), 755 out.
- The Mac's memory pressure read normal before each server test and eval run.

## 5. Open

- **No jump.** A ridden horse's way ends at a rise of two blocks, which a player's horse jumps: one of two rides over
  the world's own plain ended so. The jump is a key held to charge and the horse's own jump strength: a round of its own.
- **No water for a horse.** What the game does with a ridden horse in water was not looked into; the way keeps to dry ground,
  a column away from any water.
- The pace of a ridden horse is the library's physics with the horse's speed attribute; how the game paces it was not
  looked into (section 2). Effects and modifiers on the horse's speed are not read either.
- A horse's way needs gaps three columns wide (its middle goes over columns' middles; the game's horse passes 1.4), and
  the rider's room is reckoned (2.9 over the ground on the way's own columns): a horse steered a little off its way
  could put the rider's head into a low ledge beside it. Not seen.
- While the body rides, a mob's hit starts no reaction (as in the body's own boat on the water); it is answered when
  the ride has ended, by mount1's rule for the seat. A ride at a horse's pace is itself the way from a mob, but a ride
  toward one is not weighed.
- The vehicle is left where the ride ends or the bot gets off: nothing leads a horse along or takes a player's boat.
  A boat the body made itself and got into with `mc.mount` is left too (the crossing takes its own back).
- A server that takes none of a rider's moves says nothing (seen for the bare horse: no place set back). The ride goes by
  the saddle the client was told; where the two differ the client's horse would run ahead of the server's until a place
  is set back. Not seen with a saddle on.
- Ridden: a horse. A donkey and a mule are steered by the same code and were not tried; the undead horses are left out.
- A boat on land, a second seat, a minecart: not steered. Camels, pigs (a carrot on a stick), striders and the happy
  ghast are not built; putting a saddle on is not built (`mc.mount` on a tame horse without one seats the bot, and it
  stays where it is).
- An owner's "come" or "follow" to a bot on a saddled horse or alone in a boat on water now rides or rows there (the
  order's program is `mc.goTo`); no series asked the chat model about it, and where the vehicle cannot go the order
  fails with the ride's error.
- With the model: one eval run of one scenario, on a levelled lane. Not seen in a game with a person, no whole run.
- `near` in a plan's `done_when` counts the height, and the bot's place on a horse is its seat (0.8 over the ground):
  a step "within 3 of x, y, z" still holds there; a plan cannot name `nearColumn` or `riding`.
