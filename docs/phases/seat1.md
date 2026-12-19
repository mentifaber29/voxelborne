# Round seat1: a player out of a boat is where it walks for the bot, not on the boat

Directly on `main`, in the owner's session of 2026-12-11, after burn1 and lip1. Other sessions worked in the same checkout at
the same time (lid1, sync1's next part) and changed `AGENTS.md` and `docs/DEVELOPMENT.md` too: this round's commit holds only
its own files and its own hunks.

## 1. The case

Toby, the owner's agent of `npm run up` in the owner's own singleplayer world opened to LAN
(`runs/2026-12-11_agent_Toby.jsonl`; the times are the trace's seconds).

- 16544 s: the order give, an `oak_boat` to the owner. 16642 and 16654 s: "get in" and "I'm in the boat, get in" (said
  in German); the chat
  model has no order to get in and gave follow. The follow went 136 blocks with the boat, to (499, 64, -49): a rider is put
  on its vehicle for the bot's client (6a).
- 17138 s: the owner hit the bot; "Ada 4 blocks away" in the chat turn's facts.
- 17156 to 17253 s: five chat turns with "Ada 21 blocks away", the bot at (500, 63, -48), the owner writing "walk
  into the lava here" and the like. 17276 s: "7 blocks away". 17300 to 17411 s: four turns with "24 blocks away", the bot at
  (503, 63, -53).
- 17411 s: "give me food", "4": the order give, 4 `cooked_porkchop`. 7.8 s, `{"distance":2.5,"notPickedUp":[{"item":
  "cooked_porkchop","count":4,"distance":0.4}]}`; the bot then stood 2 blocks from the water at (482, 62, -54), about 21
  blocks from where it had stood. It said: "4 cooked_porkchop still lie 0.4 blocks from you; pick them up."

The owner (2026-12-11): they stood somewhere else, 20 blocks off; the bot threw the meat at an old place of theirs and said it
lay 0.4 blocks from them; it had happened before; the bot seems to get this place from somewhere wrong.

The same trace earlier, 17037 s: "25 blocks away" in the facts, and the water bucket's give 0.2 s later thrown from 2.3 blocks
and picked up: the place was right for moments.

## 2. The cause

A player's place is what the game's client has of it: the server's packets for that player's entity. `mc.give` reads
`bot.players[name].entity`, the orders come and follow read `mc.nearbyEntities`, the chat turn's facts ("players in view") and
the reflexes read the same entity.

- For a passenger the server sends no position, only its vehicle's, and names a vehicle's passengers anew each time they
  change (`set_passengers`; when the last one gets out, a list with nobody in it).
- mineflayer 4.39 (`lib/plugins/entities.js`, the handler of `set_passengers`) seats the passengers a packet names and never
  takes out one that is named no longer: `vehicle.passengers` and `passenger.vehicle` stay. The project knew this of the bot
  itself (`boatDrop.ts` `getOut` clears the bot's vehicle by hand).
- `riders.ts` (6a) puts every entry of `vehicle.passengers` on the vehicle each time the vehicle's packet comes
  (`entityMoved`). An empty boat at rest sends one about every 3 s (3 in 8 s in the server test).

So a player out of a boat was put back on it every 3 s, and between two such packets its own moves were added from there. A
packet with the player's whole position (the "7 blocks away" above, the bucket's give) held until the boat's next one. In the
trace the two fixed distances, 21 and then 24, fit one point by the water at about (480, 62, -54) from the bot's two places:
the boat, where the bot then threw the meat.

Not a boat's alone: any vehicle that lives on after its rider got off (a minecart, a horse, a pig, a camel). A mob's vehicle
that dies takes its entity with it, which is why 6a's jockeys never showed it.

## 3. The change

`src/body/riders.ts`, behind `ridersKnobs.leave` (on):

- `leftVehicle(vehicle, listed, self)`: the riders of a vehicle that its new list names no longer are taken out of
  `vehicle.passengers`, and their `vehicle` is cleared where it was this one. Not the bot itself (its own rides clear their
  state themselves).
- `followVehicles` listens to `set_passengers` after the library's own handler (registered with the bot, so before) and calls
  it; and it moves a rider with a vehicle only where that vehicle is the rider's own (`rider.vehicle === vehicle`).

Nothing in `give.ts`, the orders or the facts changes: they read the place that is right now.

## 4. Tests

- `src/body/ridersSeat1.test.ts` (4): a rider rides with its vehicle and, out of it, stays where it walks whatever the
  vehicle does after (with the knob off it is put back: the line); of two riders one gets out and the other rides on, and
  back in it rides again; the bot itself is not taken off here; a rider that rides something else by now is not moved with
  the old vehicle. The fake bot seats passengers as the library's handler does.
- `src/body/ridersSeat1.itest.ts`, on a test server of its own: a second, real player (a plain client) beside a boat on the
  arena's floor gets in by the click's packets, out by the sneak key, walks 3 to the side and 18 blocks east; then 8 s of
  watching where the bot's client has it, and `mc.give` of 4 `cooked_porkchop`.

  | Arm | riding: the rider from its seat | 8 s after the walk: the player's place for the bot | `mc.give` | the player got |
  | --- | --- | --- | --- | --- |
  | line (`leave` off) | 0.00 | 18.2 blocks off, in 100 % of the samples (on the boat) | `distance 2`, `notPickedUp` 4 at 0.4; the bot then 14.4 from the player | 0 of 4 |
  | fix | 0.00 | 0.0 off | `distance 1.6`, nothing left lying; the bot 3.0 from the player | 4 of 4 |

  The line is the owner's case to the word of the result ("still lie 0.4 blocks from you"). The run before it had the test's
  own fault (the second player walked into the boat and pushed it 9 blocks along, then was teleported): the line 9.6 off, the
  give at the boat, 0 of 4.
- The neighbours, one run of 7 files on a test server of its own, all green: `stairFight` 7 (6a's jockey: a rider on its
  vehicle, with the library's own state), `talk` 4 (the give to a second player), `playerFoe` 4, `boatDrop` 11 and `boatTop11o`
  2 (the bot's own rides in and out of a boat), `endermen` 14 (an enderman caught in a boat), `sea25d` 1 (a row over water).
- `npm run typecheck` clean. The whole unit suite (`tsx --test "src/**/*.test.ts"`, four files at a time): 5524 tests, 5517
  pass, 4 skipped, 3 red, the three of `src/supervisor` that are red alone on this Mac and were before the round
  (`boxControl`'s Windows path, `programs`' taskkill path, `supervisor`'s "stop and remake"; `docs/phases/lip1.md`).

## 5. Open

- Not seen in a game with the owner since. The earlier times the owner names are not in the traces at hand (the other gives
  there ended picked up or "not in view").
- The bot itself: the library's own state of the bot's ride (`bot.vehicle`) is cleared by the body's own rides only
  (`boatDrop.ts`); nothing else of the body rides yet.
- `attach_entity`, a second packet beside `set_passengers` in this version's protocol (0x62; believed to be the leash's, not
  checked in the game), is read by the library as a ride too: its entity becomes a rider of the other, and `riders.ts` then
  moves it with that one. Read in the code, not tried in a game.
- `mc.give`'s "still lie N blocks from them" is measured from where the client has the player, and nothing reads who picked
  the items up.
- The test's boat lies on land; no minecart, no animal, no boat on water was tried.
- The owner's "get in" (said in German) became the order follow: the chat model has no order to get in, and the body no skill to get onto something that
  is there (a round of its own).
