# Round mount1: the bot gets into and onto what stands there, and rides along

Directly on `main`, in the owner's session of 2026-12-11, after seat1. Another session worked in the same checkout at the
same time (wall3: the flight's walls, with its own hunks in `src/body/reflexes.ts`, and the dashboard's pages): this round's
commit holds only its own files and its own hunks.

## 1. The case

The owner (2026-12-11): "also I'd need a completely new skill to mount something, e.g. a horse or a boat. he can't do
this at the moment, but it would be an important skill for minecraft, since you often just have to look at something
and then mount it, e.g. minecarts too." And then: "build in the skill for mounting now".

The game it came from (seat1's record, `runs/2026-12-11_agent_Toby.jsonl`): at 16544 s Toby gave the owner an
`oak_boat`; at 16642 and 16654 s the owner wrote, in German, "get in" and "I'm in the boat, get in". The chat model
had no order
to get in and gave follow, and the bot walked beside the boat for 136 blocks.

What there was: the body's own boat rides (`boatDrop.ts`: the descent in the Nether; `boatWater.ts`: `mc.goTo` rows a boat
of its own over water). Both get in, do their one thing and get out; neither is a function a program can call, and both
refuse "already riding something". Nothing got into a boat someone else sits in, a minecart or onto an animal.

## 2. What the game and the library do

Read in mineflayer 4.39 (`lib/plugins/entities.js`, `physics.js`) and seen on the test server:

- A player gets in or on by a click: `use_entity` with the place clicked (`mouse: 2`) and the plain one (`mouse: 0`). The
  game answers with `set_passengers` for the vehicle, the player's entity among them, or with nothing (full, too young, no
  saddle, nothing to ride): it gives no reason.
- The library seats the passengers a packet names, sets `bot.vehicle` and emits `mount` when the bot is named. It never
  takes one out that is named no longer (seat1): a bot thrown off a horse rides it for the library for good. Only the
  vehicle's end clears the ride (`dismount`).
- From `mount` on the library's physics stand still: no physics tick, no position or look packet. The bot's own
  `entity.position` stays where it clicked, while the server has it in the seat and moves it with the vehicle. A
  `bot.look()` that is not forced never resolves (its end is in the physics tick), so any action that turns the head
  waits for good.
- The key that gets off is sneak: `player_input` with `shift`. The server then names the vehicle's passengers without the
  bot and sets it down beside the vehicle with a teleport, which starts the library's physics again.
- A passenger's client sends its look every tick; nothing else.
- Who moves a vehicle: in a boat's first seat and on a saddled animal the rider's own client (`vehicle_move`), so with a
  rider that sends none it stays where it is. A second seat goes where the first rider steers. A minecart goes where its
  rails carry it. An animal with no saddle walks where it wants; a horse that is not tame throws its rider off.

## 3. The change

`src/body/mount.ts`, wired in `body.ts` (`watchSeat`), `api.ts`, `program.ts`, `observe.ts`, `reflexes.ts`.

- **`mc.mount(target, options?)`**: `target` an entity id, a name ("boat": any boat or raft; "minecart": the plain one;
  any entity's own name, `*` a wildcard) or a player's name (what that player rides). A name is looked for within 32
  blocks (`maxDistance`), in the `vanilla` profile among what is in sight; of several the one with a free seat, a boat
  without a chest, the nearest (`pickVehicle`, pure). `with: <player>` takes what that player rides first where it is what
  the name says. The body walks within reach and sight of it (`entityInReach`, the player rule of every click on an
  entity), looks at the point, clicks, and waits 2.5 s for the game's answer; none is `failed` with what the hand held and
  who sits on it. For an animal the hand is emptied first (a free hotbar slot, else the item put away): a click with food,
  a lead or a saddle in the hand does something else. On something already: "already on" for the same vehicle, off first
  for another. Result: `{ riding, id, with, first, text }`.
- **`mc.dismount()`**: the sneak key pressed and let go, the game's answer waited for (the passengers without the bot, or
  the teleport), then until the body stands or swims. Nothing ridden is `{ left: null }`, no error. The game not letting
  it off within 2.5 s is `failed`.
- **The seat kept up** (`mountKnobs.follow`): every 50 ms the body is where its vehicle is (a boat's and a cart's seat
  0.41 below the entity's place, an animal's on its back), with no speed and no ground, and its look is sent, as a
  passenger's client does. `bot.look` is forced while seated, so a look ends. Sneak from anything else is held back while
  it sits (a reflex's or the guard's sneak would get it off). The idle routines, the chores between programs and the
  cosmetic look-round rest (`holdIdle`).
- **An end nobody asked for** is said: the game naming the vehicle's passengers without the bot (thrown off, pushed out,
  the vehicle under water) clears the ride the library would keep and adds the event `ride` "off the horse: the game took
  you off it (thrown off, pushed out, or it went under)"; a vehicle that is gone, "it is gone".
- **Calls while seated** (`mountKnobs.offFirst`): the looks and `wait`, `eat`, `equip`, `wearArmor`, `chat`, `whisper`,
  `mount`, `dismount` are answered in the seat (`SEATED_CALLS`). Every other call gets off first by itself and says so as
  an event ("off the oak_boat first, for mc.goTo (seated, the body cannot walk)"). No new error code: the system prompt
  has no room for one (section 5).
- **Reflexes while seated** (`mountKnobs.quiet`, `quietInSeat`, pure): what saves the body's life comes first as ever
  (lava, drowning, a fuse). Below that the tick begins nothing until a mob has hit the bot, then for 5 s after each hit as
  on foot. Whatever reaction begins gets off first (`getOutFirst` in `react`): seated, no reaction can walk.
- **For the model**: the observation has `riding { vehicle, id, with, first }` and a line "Riding: oak_boat (entity 41)
  with Ada; Ada has its first seat; you ride along. mc.dismount() gets off; so does every action but wait, eat, equip and
  chat."; the footing reads "seated". A chat turn's facts say "you sit in or on the oak_boat (entity 41) with Ada; Ada has
  the first seat". The reference has one line each (the team prompt is at 9,398.5 of 9,400 tokens after them); the rest
  is the knowledge pack `packs/riding.md`.
- **The chat order** (`src/brain/talk/tools.ts` `ORDER_SEAT`, `orders.ts`, `talker.ts`, `agent.ts`): for an agent that has
  owners the order tool has two more kinds, `mount` (item: what the owner names, null for what they ride) and `dismount`.
  The order's program is `mc.mount(<item or owner>, { with: <owner> })`: the chat model says "boat" for the German "get in" (the
  series: every answer), and with the owner named that is the owner's boat, not a nearer one. Acks "Getting in with you.",
  "Getting onto the `<item>`.", "Getting off." (code lines, `CODE_LINE`). An agent with no owner (an eval run without a
  scripted owner) keeps the order as it was: its requests are the same, byte for byte, and the two kinds are refused there.
- **For the eval** (the packs' test asks every pack for scenarios that measure it): the condition `riding` (`vehicle`, a
  name pattern; `WorldState.riding`), the scripted player's step `board`, and two scenarios, `v1-into-a-boat` (a task) and
  `v2-chat-get-in` (an owner in a boat says "get in"). The condition is the harness's: a plan's `done_when` cannot name it
  (no line for it in the prompt).

- **A boat in a walk's way** (`src/body/nav.ts`, `boatWallKnobs.round`; found by the round's server test): the server
  lets no player into the box of a boat someone sits in (measured: forward held for 3 s toward one, the bot stands 1.00
  from its middle, where the two boxes meet), and to the plugin's search an entity is a cell that costs 1. Set down
  beside the owner's boat by the game, a walk whose goal lay past the boat's far corner cut that corner and made "no
  progress for 12 s". A boat's and a raft's cells now cost 100 each (the plugin's own price for an entity to avoid,
  `entitiesToAvoid`): gone round wherever there is a way round, still passable where there is none.

Not in this round, on purpose: steering. The bot rides along.

## 4. Tests and measurements

- `src/body/seatMount1.test.ts`, 12 unit tests: the words, the choice of a vehicle, the body's seat, the quiet rule and
  its knob, the model's lines word for word, the calls answered in the seat against `MC_NAMES`, and on a fake client the
  seat following its vehicle, the look each tick, the forced look, sneak held back, a throw said, the knob off, a second
  rider, the keys of getting off, the game not letting off, `offSeatFirst`.
- `src/brain/talk/orderSeatMount1.test.ts`, 4 unit tests: the order's program, the tool's two forms, an owner's order run
  and acked, no owner: the order as before.
- `src/body/seatMount1.itest.ts`, 6 server tests (a second real player where one is needed), run seven times while the
  round was built; the last run 6 of 6, its numbers:
  - **A player's boat, rowed** (an empty boat nearer to the bot; `mc.mount("boat", { with: <player> })`): in after 1.5 s.
    The line (`follow` off): seated, the bot's client 0.60 from where the server has it; the player rows 6.0 blocks, the
    client is 6.03 off (it stays where it clicked). The fix: 0.00 and 0.00; the observation `{ vehicle: "oak_boat", with:
    [<player>], first: false }`; `mc.dismount()`, the server has the player alone in the boat, a walk of 8 blocks back.
  - **A walk while seated** (alone in a boat, `mc.goTo` 12 blocks off): the line (`offFirst` off) "did not finish within
    9 s", still in the boat, 12.0 from the goal. The fix arrives in 3.0 to 5.3 s and says "off the oak_boat first, for
    mc.goTo (seated, the body cannot walk)". `mc.wait` is answered in the seat.
  - **A boat in the way** (the second player in it; the bot beside it, the goal 5 blocks off past its far corner): the
    line (`boatWallKnobs.round` off) "no progress for 12 s", 4.5 from the goal; the fix arrives in 1.0 s. With the bot
    10 blocks off and the boat across the straight way both arms arrive in 2.0 s (the plugin's cost of 1 a cell is
    enough there): the case is the start beside the boat. An empty boat was not pushed at with the keys alone.
  - **A minecart**: 15 powered rails switched on under the seated bot; carried 15.3 blocks, the client 0.00 from the
    server's place at rest, 1.2 to 1.6 under way (the cart's speed between two readings); off again.
  - **A horse**: tame (`Tame:1b`), clicked with a sword in the hand: the hand emptied, on it for 3 s, 0.00 off, off again.
    Wild: thrown off after 0.7 to 6.5 s; the event "off the horse: the game took you off it (thrown off, pushed out, or it
    went under)", the ride cleared, a walk back to the middle.
  - **A hit while seated** (a husk summoned 6 blocks off, the reflexes on): no reaction before the first hit; out of the
    boat 0.1 to 0.3 s after it ("off the oak_boat first, for the reflex defend (seated, the body cannot walk)"), health 20.
- `src/brain/talk/mount1.series.ts`, the real model (the chat turn of an agent with no task, owner Ada 4 blocks off; 17
  labelled lines, 51 calls): with the round, every line to get in is the order mount (14 of 14 answers; "boat" as the item where
  the owner named no vehicle, "minecart" and "horse" where they did), every line to get off the order dismount (6 of 6),
  and none of 14 answers to the seven other lines (come, follow, wait, give me your boat, build me a boat, where is my
  boat, a remark about a boat) gives either. Before the round (the order without the two kinds, once a line): 0 of 7 lines
  to get in (4 come, 3 only words, in German: "Which vehicle should I get into?", "I can't board the minecart with the
  quick commands available.") and 0 of 3 to get off (2 wait, 1 words).
- The neighbours' server tests, on test servers of their own. Before the boat rule of section 3: `ridersSeat1` 1 of 1,
  `boatDrop` 11 of 11, `boatTop11o` 2 of 2, `sea25d` 1 of 1, `talk` 4 of 4, `playerFoe` 4 of 4, `stairFight` 7 of 7. With
  it, the files where the body sets, rows and takes back a boat of its own or walks beside one: `boatDrop` 11 of 11,
  `boatWay` 4 of 4, `boatHole18b` 1 of 1, `boatSweep16u` 1 of 1, `boatTop11o` 2 of 2, `ridersSeat1` 1 of 1, `endermen`
  14 of 14. `boatEdge16g`, a measuring drill of half an hour, was stopped after its first drill's four reps with nothing
  failed (with the round's rule the boat rowed for 15.9 and 17.5 s and was carried again at the end); `sea25d` was not
  run again with the rule.
- `npm run typecheck` clean. The unit suite (with another session's work of the same hour in the checkout): 5,561 tests,
  5,553 pass, 4 skipped, 4 fail: three of `src/supervisor` that were red before the round ("stop and remake are refused
  while the lock is held", "the guard and taskkill", "the state: up, partly, down") and `lavaHandover10z`'s timing under
  the suite's load (2 of 2 alone).
- The eval, each scenario once with the script agent (`--check`, no model) and once with the model (gpt-6-luna, the
  default), on servers of the eval's own:
  - `v1-into-a-boat` (a boat 6 blocks off; success: seated in a boat): script 2.1 s. The model: success after 4.6 s, 3
    calls (`recall` of the pack `riding`, a plan, one program: `mc.nearbyEntities({ name: "oak_boat" })`, then
    `mc.mount(<its id>)`, 1.2 s), 42,379 tokens in (27,907 cached), 201 out.
  - `v2-chat-get-in` (the owner gets into a boat 3 blocks from it and whispers "I'm in the boat, get in."; success: the
    owner's script done, the bot seated in a boat within 4 of the owner): script 14.8 s. The model: success after 14.7 s,
    1 call (the chat turn, 0.8 s: `order { kind: "mount", item: "boat" }`; "Getting onto the boat."), the bot in the
    owner's boat until the run's end, 10,493 tokens in, 29 out.
- The Mac's memory pressure stood at "warn" for the first server tests (one test server at a time, nothing else of the
  round beside it) and at normal when read before the fifth run and before the eval runs.

## 5. Open

- **No steering.** In a boat's first seat and on a saddled animal the bot stays where it is; it cannot ride a horse to a
  place or row a boat it got into with `mc.mount` (`mc.goTo` rows a boat of its own). The next round: `vehicle_move` for
  what the bot sits in, first a boat (the body has the packets in `boatWater.ts`), then a saddled animal, whose physics
  the client has to run itself.
- Not seen in a game with a person, and no whole run has it. With a model: the series' single answers and the two short
  eval runs of section 4.
- The seat's height on an animal is a reckoning (`height * 0.9 - 0.6`), within a third of a block: it is the bot's own
  idea of its place while it sits, nothing is clicked or measured from it.
- Seated, the body does not eat by itself (the meal is a chore between programs, which rest), and `mc.eat` does.
- The game's rules for a click that seats nobody are not read: a saddle put on, taming with food, a pig's carrot on a
  stick, a camel's second seat, a strider in lava (the body would sit in lava's heat: untried). The click's failure says
  what the hand held and who sits there, not why.
- Getting off a boat on water sets the body into the water (the game's choice); the model is told by its next
  observation only. A boat on land the body got off is left standing: nothing takes it along.
- `mc.mount` of a minecart with a chest, a furnace, a hopper or TNT is refused by the word "minecart" (they seat nobody),
  by their own names it is tried and fails.
- A leash (`attach_entity`) is read by the library as a ride of the leashed entity (seat1's open point): untried.
- A plan step cannot name `riding` as its condition, and nothing checks "seated" for the model but its observation.
- The chat scenarios with an owner (`w10` to `w15`) get the order with its two new kinds and the chat turn's hint with
  the seat's words: their requests differ from before the round. Only the series measured that (its `keep` lines); none of
  them was run again.
