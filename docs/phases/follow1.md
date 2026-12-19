# Round follow1: a follow stays until its owner says stop

Directly on `main`, 2026-12-14, in a session of its own beside the owner's game. The commit holds this round's files only.

## 1. The case

The owner, playing with the agent in a world (2026-12-14, translated): "only for the follow-me skill it would be good
if a reflex or the like did not abort the program; it may well be cut, but it is to stay active until I tell it to stop
doing it."

What they saw: "follow me" ended by itself as soon as the body reacted to something (a flight, a fight), and the bot
stood where the reaction had left it.

No trace of that game was read for the round: the cause is plain in the code, and the unit test shows the old line.

## 2. The cause

- A follow is a quick order: `TaskAgent.runOrder` (`src/brain/agent.ts`) runs the program of
  `src/brain/talk/orders.ts` (a loop of `mc.goTo` to the player, 600 s a program, up to 30 of them) with no model.
- A reaction of the reflexes begins by cutting whatever program runs (`react` in `src/body/reflexes.ts`:
  `host.interrupt("reflex <name>: <why>")`), and a death does the same. The program's result then has the status
  `interrupted`.
- `runOrder` took every status but `ok` and `timeout` as the order's end:
  `if (result.status !== "ok" && result.status !== "timeout") break;`. Written for a come or a give that failed, it
  ended a follow at the first reaction. Since the order's own controller had not been aborted, the code below it then
  whispered the owner the failure in the body's words: "I could not keep following you: aborted: the program was
  interrupted: reflex ...".

## 3. The change

`src/brain/agent.ts`, `runOrder`:

- A follow's program that came back `interrupted` while the order's own controller is **not** aborted was cut by the
  body itself. The order runs the program again. `Body.runProgram` waits for the reflexes to let go before a program
  begins, so the follow goes on when the reaction is over, with nothing new for that.
- Such a cut is no round of `orderRepeats` (the 30 are for the time limit: five hours of following), and each is
  traced as `agent_order_cut` (the count, the body's reason, the seconds the program ran); the order's end names how
  many there were.
- A program that came back at once (a body that hands programs back unrun, as on a flight's pillar: 25a2) waits out
  the rest of 500 ms first (`FOLLOW_AGAIN_MS`, ended by the order's abort), so nothing spins.
- **The order's end while no program runs.** Until now the abort of an order reached the body through one call of
  `body.interrupt`, which reaches nothing when no program runs. With the follow going on after a cut there is such a
  time: the next program waits for a reaction's end, up to that reaction's limit. A stop in that wait would have been
  lost and the program would have followed on for up to 600 s. The order's watch now delivers an interrupt that
  reached no program as soon as one runs, once.

What ends a follow, as before: the owner's "wait" or "stop", a new order, a new task, the agent's stop; the player
out of sight for 20 s (the program's own end, status `ok`); a program that failed otherwise. A come, a give, a mount
and a dismount are untouched: a cut ends them, and the owner is told what went wrong.

## 4. Tests

`src/brain/talk/follow1.test.ts` (scripted model, fake body):

- A follow's program cut twice (`reflex flee`, `reflex surface`) runs a second and a third time, the agent's state
  stays `order`, `agent_order_cut` counts; the owner's "stop" ends it (`endedBecause: Ada said wait`, `cuts: 2`), the
  stop is told to the body once, and the owner hears no failure line.
- The owner's stop while the next program waits (a gate in the fake body's `runProgram`, its `interrupt` answering
  false meanwhile): asked once while nothing ran, delivered once when the program began, the order over within the
  watch's poll and not after the program's 5 s.
- A follow that lost sight ends after one program, with no cut; a come cut by a reflex is not run again and the owner
  reads "I could not get to you: ...".

`npm run typecheck` clean. `npm test` (2026-12-14, beside the owner's game, the Mac's memory pressure at 2): 5,905
tests, 5,888 passed, 13 failed, none of them this round's:

- 8 passed when their files ran alone (the plans' time budgets and a process test under load): `jumps10c`, `trail25e`,
  `vines19f5` (2), `waterBridge13f` (3), `town/managers`.
- 4 fail on an untouched copy of the commit before this round too (`git archive HEAD`): `lavaHandover10z` ("escape_lava
  600 ms after the cut") and three of `src/supervisor` (`boxControl`, `programs`, `supervisor`). Not looked into here.
- 1 was the summons' guard at the next round's server test file (mount4, written while the run was under way), mended there.

## 5. Not tried, open

- Not seen in a game, and no server test: the wait of a real body's `runProgram` for a reaction's end is the path
  every program of a task takes after a reaction, and is not measured here for an order.
- **After a death** the bot respawns away from its owner. The follow goes on, finds no player within the entities it
  is told, and ends after 20 s as "lost sight" (follow1b below: the owner is told).
- **Out of sight for 20 s still ends a follow**: an owner who outruns the bot (a horse, a boat, an elytra) has to say
  "follow me" again. Asked at the round's end whether the follow should wait there; the owner's answer is follow1b.
- While it follows, the agent's state is `order`: the idle routine (the night's shelter) does not run, as before.
- A follow the model writes itself in a task's program (`run_program`) is that program's: a reflex cuts it and the
  model reads why, as for every program.

## 6. follow1b: the player is told that the bot lost them

The owner's answer to section 5's question (2026-12-14, translated): "no, it is to stop after 20 seconds, but perhaps a
short message that is generated then, so that the player knows the bot has lost them. So nothing hardcoded, simply an
LLM request triggered."

- **The end stays.** Out of sight for 20 s ends the follow, as before.
- **The message** goes the way every line of the agent's code to a person goes since chat2: `Talker.sayCodeLine`, a
  whisper whose words one short model call writes (`Voice.phrase`: the agent's profile, the code's line, what the
  player last wrote, so the answer is in the agent's voice and the player's language). `runOrder` calls it when a
  follow ended by itself with its program's own word for it (`FOLLOW_LOST` in `src/brain/talk/orders.ts`), never after
  the owner's stop, a new order or a task.
- **What the model is given** (`followLostLine`): that the bot lost sight and stopped following, and where it stands;
  after a death during the follow, that it died and where it came back. It is the call's content, and it is what is
  said as it stands where no model words it: the call failed or took longer than six seconds, the budget is spent, or
  no voice is on (an eval run, an agent with no profile). So a fixed sentence exists, as the fallback only.
- Not for a player who has left the server (own2's rule: nobody to whisper to).

Tests, in `src/brain/talk/follow1.test.ts` (6 now): the follow's program returns `FOLLOW_LOST`; the two lines; with a
profile, the second call of the voice has the line and the owner's "follow me" (said in German) and its answer is what is whispered;
a follow cut by a death and lost after it says the death's line; the owner's stop says none. With it the chat orders'
files by name (`talk`, `voice`, `cancel1`, `orderSeatMount1`, `own2`): 50 of 50. `npm run typecheck` clean. The whole
`npm test` was not run again.

Not tried: a game, a real model's wording (the voice's instructions are unchanged, so its series was not run), and an
eval scenario in which a follow loses its player (`w13-chat-come-follow` ends by the owner's "stop"; there the line
would be the code's own, said once).

## 7. follow1c: a follow from a boat gets out at the bank

The owner asked (2026-12-14) whether the bot can follow from a boat, and, told what the code did, said "Yes, build it in".

- **Before.** From a boat's first seat on water the follow rows after its player (mount2: `mc.goTo` steers). A player
  who went ashore is not on the water: the row ends against the nearest bank with `unreachable` ("mc.dismount() sets
  you onto it, then mc.goTo walks on"), words for a model. The order's program has no model: it logged the error,
  waited half a second and rowed against the bank again, for as long as the player stayed in view.
- **Now** (`followKnobs.ashore` in `src/brain/talk/orders.ts`, on): after a `goTo` that failed `unreachable` with the
  bot in a seat it rows from (`mc.observe().riding.steer === "row"`), the program calls `mc.dismount()` and goes on at
  once, on foot. Everything else is as before: a row that only ran out of its 15 s goes on rowing; a saddled horse
  whose way ends keeps its rider (getting off would leave the horse behind; the owner asked for the boat); on foot
  nothing changes.
- The boat stays where it was left. Nothing brings it after the bot, and the follow does not get into it again when its
  player goes back onto the water: the bot then swims or stops at the bank, as a follow on foot always did.
- Any `unreachable` from the row seat gets the bot out, also "the water ends for a boat ... with no bank to land at" (a
  channel narrower than a boat): on foot or swimming it may get on where the boat does not.

**Tests.** Unit, in `src/brain/talk/follow1.test.ts` (7 now): the order's program run against a made-up `mc`: the bank's
error from the row seat, then `dismount` and the walk with no wait between; a `timeout` from the row seat, an
`unreachable` on a horse and one on foot stay as they were; the knob off gives the program of before, with no
`dismount` in it. Server, `src/brain/talk/followAshore1c.itest.ts`, on a test server made for the run
(`npm run test:file -- src/brain/talk/followAshore1c.itest.ts`, 1 of 1, 47 s): a pond 17 by 9, the bot in the first
seat of a boat on it, the player on the land 18.4 blocks off, the order's own program.

| | Line (`followKnobs.ashore` off) | Fix |
| --- | --- | --- |
| After the start | rowed 19 blocks to the bank; after 30 s still in the boat there, 9.3 blocks from the player; the log has the row's `unreachable` again and again ("rowed the oak_boat 0 blocks") | rowed 19 blocks to the bank, out of the boat once, on foot within 3.5 blocks of the player after 5.4 s |
| The player set 14 blocks on, on the land | | followed on foot, with the player 8.0 s after the start in all |

`npm run typecheck` clean; the chat orders' unit files by name as in section 6. The whole `npm test` was not run again.

Not tried: a game, a second player in the boat's other seat while the bot gets out (they stay in it, as in mount2's
case), a real shore (the pond's bank is one block over the water's floor), a player who goes back onto the water.

## 8. follow1d: the boat taken along

The owner's question after follow1c (2026-12-14, translated): "can it also gather the boat again afterwards, by itself,
directly?" Built: section 7's "the boat stays where it was left" holds only with the knob off now.

- **`mc.dismount({ take: true })`** (`src/body/mount.ts`, `DismountOptions`): off the vehicle as before, then, for a boat
  or raft that is still there with nobody else in it (`takesBoat`, pure), the body breaks it by hand and walks onto its
  item: `breakAndPickUp` of `src/body/boatDrop.ts`, what the body does with its own boats since 6k (the hits at full
  charge, 16u's hit off the ground beside a mob to spare). A boat someone sits in, a minecart and an animal are left,
  and the result says which (`took`, `text`). Without the option the call is as before.
- **The follow's program** (`followKnobs.take` in `src/brain/talk/orders.ts`, on) gets out with it and logs what became
  of the boat.
- **Not in the model's reference.** `src/brain/apiReference.ts` still says `mc.dismount() -> { left }`: the option is the
  order's. A line for the model would be model-facing text to measure, and nobody asked for it.
- Carried, the boat is the body's to use again: across open water a walk rows a carried boat by itself and takes it up
  on the other side (7m, `rowAcross` in `src/body/nav.ts`). So a follow goes on over water after the bank; that half
  was not run in this round.
- The boat is taken whoever set it on the water (the owner's own too, if the bot sat alone in it): `mc.give` hands it
  back on a word.

**Tests.** Unit (`src/brain/talk/follow1.test.ts`, 7): the program calls `dismount` with `take` and logs "took the
oak_boat along"; `followKnobs.take` off gives follow1c's call; `takesBoat`'s cases. Server
(`src/brain/talk/followAshore1c.itest.ts`, now three arms, 1 of 1, 61 s; the same pond, the player 18.4 blocks off):

| Arm | With the player, on foot | The boat |
| --- | --- | --- |
| line (both knobs off) | never: in the boat at the bank after 30 s, 9.3 blocks short | lies there |
| left (`ashore` on, `take` off: follow1c) | after 5.4 s; after them again at 7.9 s when they walk 14 blocks on | lies at the bank, 0 carried |
| fix (both on) | after 9.8 s; again at 12.3 s | gone, 1 `oak_boat` carried |

The boat costs 4.4 s (the fist: no weapon carried in the test; a sword breaks it in a hit). `seatMount1.itest.ts` on the
same code and server: 6 of 6 (`mc.dismount()` without the option). `npm run typecheck` clean; named unit files
(`follow1`, `seatMount1`, `saddleMount4`, `spawnHandGuard`, `apiReference`) 29 of 29. The whole `npm test` was not run
again.

Not tried: a game; a second player in the boat (the unit case only: left); a mob beside the boat; the row across the
next water with the carried boat inside a follow; a full inventory (the drop then lies at the bank, "was not picked up").
