# Round peace1: on peaceful no food and no hole instincts

The owner, 2026-12-15, on Toby's settlement run on pool server 2 (peaceful, `MC_VANILLA=build-assist`,
`BUILD_SUPPLY=given`), translated: "why is he looking for food now? the server is peaceful and he has
full health and hunger?", and then: "yes, fix that in the server's peaceful mode the survival instincts
for food or digging in do not take hold. With mobs everything is to stay as it is now."

## The case

Toby's trace (`runs/2026-12-15_agent_Toby.jsonl`):

- The idle routine dug the night hole at t = 5.1 s and 47.7 s, out at 90.9 s, in again at 949.4 s
  and out at 957.3 s (`idle_shelter`), on a server where no mob spawns.
- At 659.9 s the reflexes dug 9l's early pocket: "at night at the surface with nothing (no weapon, no
  armour, nothing for a sword), sand under the feet that roofs no hole, no mob ...".
- The model's results said FOOD LOW (no food carried, `lowFoodLine`) with health and the food bar
  full. In turn 29 the model called `mc.gatherFood` (to 16 meals): 443 s, 6 pigs, 3 chickens and 2
  sheep killed, a coal vein dug for fuel, 19 meals cooked, nine room requests to the model on the way
  (throw1). On peaceful the food bar does not go down.

## The cause

Nothing of the body or the brain asked the difficulty. The difficulty is known from the join on
(`src/body/difficulty.ts`, 22e: the client's packet, `difficultyOf`), and was read only by the
reflexes' mob rules.

## The change

`src/body/peace.ts`: `peacefulNow(bot)`, true when the server says peaceful and the knob
`peaceKnobs.quiet` is on (`PEACE1=off`: the line). Then, and only then:

- the observation has `peaceful: true` (`observe.ts`); the brain's FOOD LOW, NO FOOD and FOOD AHEAD
  lines say nothing (`render.ts`). Off peaceful every request is as before, byte for byte;
- the reflexes dig no early pocket (9l), no walls for a night the bot is too hurt for (17d,
  `lowNightNow`), and no Nether food watch (`nether_food`);
- the cook watcher sees no raw food (`cook.ts`: `inventoryOf` leaves it out, so neither the reflex nor
  a program's `mc.wait` sets a load up). The model's own `mc.gatherFood` still cooks (`foodAsked`);
- the End run's food on the stronghold legs is not hunted (`wayFood.ts`);
- the idle routine digs no night hole (`idle.ts`), says once in the trace that the server is on
  peaceful, and digs out of a hole it is in when the server turns peaceful; when the server turns
  easy again it digs in as before.

Unchanged on peaceful: the reactions that need a mob (7y, 7j, `go_below`, the flights), the bed,
`arm_up`, `early_gear` and the Nether kit's 16 meals at the portal. `netherFoodLine` in
`src/brain/deathWatch.ts` has no caller and was left. On easy, normal and hard nothing changed.

## Tests

- `src/brain/peace1.test.ts` (unit): `peacefulNow` for every difficulty, a change of it and the knob;
  `withoutRawFood`; the three food lines on Toby's inventory on and off peaceful; the idle routine:
  no hole on peaceful (said once), in when the server turns easy, out when it turns peaceful again.
- `src/body/peace1.itest.ts` (server, test server 1, 2026-12-15):
  - pocket: a bare bot on a field of sand at 14,000 with no mob, 25 s: knob on, no reaction; off,
    9l's `dig_in` at 0.3 s ("at night at the surface with nothing ...").
  - cook: a furnace, 2 coal and 4 raw beef carried by day, `mc.wait(35000)`: knob on, 4 beef raw;
    off, 0 raw (the wait set the load up).
- `npm run typecheck`; `npm test`: 6,118 tests, 7 failed. Three passed when run alone (two
  physics simulations and 10z's hand-over: timing under the full suite's load). Four fail the same
  way on a copy of HEAD without this round (`offLoop28c4`, `boxControl`, `programs`, `supervisor`).

No eval: the lines change only on peaceful, which no scenario sets.

## Open

- Not seen in a game: Toby's running container has the code of before until it is launched again.
- On peaceful the model may still ask for food on its own (a task's plan, a pack); nothing stops it.
- A server whose difficulty is changed while a task runs: the lines follow at the next result; a
  hole the reflexes dug before stays.
