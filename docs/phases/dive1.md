# Round dive1: the look is turned to the diving dragon only while the eyes see it

On `rework/phase-dive1`, from main at `e60f487e` (hog1). The owner's word of 2026-12-14 (translated): "start a separate
run-related round for the End too: when the dragon makes a dive, the bot still looks at this dragon through blocks and
walls, which is not vanilla; for vanilla he should look at the dragon during the dive only when he really sees it, and not
through blocks."

In short:

- **The case**: the charge's shield (`dragonCharge.ts shieldGuard`, round 11r) turned the look to the dragon's place every
  50 ms while the dragon was within 30, with no sight check: in the hole 2 deep, in blocks round a stand, walled on a
  pillar. On the server the line's look pointed at a dragon behind blocks in 1769 of 1880 samples of 50 ms (94 %).
- **The change**: `src/body/dragonSeen.ts`. The dragon is seen when a line from the eyes to one of its eight boxes (the
  game's own parts) is open. The shield's look is turned to it only then; not seen, no look is sent and the look stays
  where it is. The shield goes up as before. Knob `diveKnobs.seenOnly` (on; `DRAGON_LOOK_SEEN=off` is the line
  `e60f487e`). With it no look was sent at a dragon not seen in any of 56 holds (the line: 1824 looks in 56 holds).
- **The cost in blows**: none in the hole (no blow in either arm, 9 holds each) and none told apart in blocks round the
  stand (21 holds each: the dragon's blows that hurt, line 20 and fix 16). On a pillar low enough for the charging
  dragon's boxes to reach a walled bot from below (the feet at 75) the dragon is all but never seen and passes from one
  side to the other: there the fix's shield took 10 of its touches where the line's took 43, and the blows that hurt
  were 5 in each arm (16 holds each). Two of the fix's five came from behind its look as the dragon passed under: those
  a look that follows would have had before the shield. No death in either arm.
- Nothing the model reads changed, and no charge rule, breath rule, health threshold or shield rule; `dragonSight.ts` is
  untouched.

## The evidence

A trace holds no look (a `state` record has the place, the health and the inventory), so the traces show where the look
was turned by the reaction's own words, and the server test shows the look itself.

- **z30c at 139.95 min** (the win of 2026-12-13, `wins/z30c/.../run-01.jsonl`, 8388.2 s to 8397.1 s): `charge_hole`
  begins with the dragon 44 away on the portal; the bot's feet go from y 58 to 56; the reaction ends "dug 2 down at
  (44, 58, 5) in 2.1 s; the dragon charged and passed (phase 0 now, 14 away, its closest 5.1), the shield up facing it;
  out again". "The shield up facing it" is `shieldGuard`'s look, sent every 50 ms of the hold from two blocks down in the
  end stone.
- **Over the 21 wins' traces** on this machine (z13e-s5 to z30e): 168 holes dug and held, 149 of them with "the shield up
  facing it" (z28a's 13 had no shield), 12 holds in blocks round the stand, 20 up high. In a dug hole the dragon's own
  blow reached the bot once (z21a at 210.17 min, 1.6); z23b's 20 at 263.53 min were its breath's cloud, not a blow.
- **On the server** (`dive1.itest.ts`, the line arm, below): in the hole the dragon within 30 was behind the end stone in
  216 samples of 50 ms and the look pointed at it (within 3 degrees) in 173 of them; in blocks round the stand in 361 of
  367; walled on a pillar it was all but never seen, and the look pointed at it through the wall in 1235 of 1297.

## Every place that turns the look to the dragon

| Place | What it did | Now |
| --- | --- | --- |
| `dragonCharge.ts shieldGuard` (the hold of `charge_hole` and `leave_height`: the hole, the blocks round a stand, the wait up high) | The look at the dragon's place (1.5 over its feet) every 50 ms while it is within 30, no sight check | **Changed**: only while `dragonSeen`; not seen, no look is sent. The shield is raised either way |
| `archery.ts shootTarget`, the wait for a line (no clear shot, too far, a neutral mob in the line) | `lookAt` the target's middle every 200 ms, no sight check | **Changed**: for the dragon only while `dragonSeen` (`mayTurnTo`); every other target as before |
| `archery.ts shootOnce` (and through it `dragonFight.ts`'s shot at the sitting dragon) | The aim followed through the draw, about a second; the line is checked once before the draw (`clearShot`, `lineHeight`) | Unchanged: an open point (the dragon can go behind a pillar during the draw) |
| `dragonFight.ts` portal fight, the swing (line 1002) | `lookAt` the point of the head's box in reach | Unchanged: `entityInReach` gives a point only with an open line from the eyes |
| `combat.ts attack` | The look at `inReach.point`; the stare is the enderman's alone | Unchanged: sight-checked already |
| `dragonCharge.ts stepOnto` (line 489), `breath.ts walkCells` (843), `fireball.ts` (268) | The look along the walk's next cell, level | Unchanged: not at the dragon |
| `reflexes.ts` | The dragon is left to the program (`LEFT_TO_THE_PROGRAM`, `NOT_CHASED`; `mobKnown.ts NOT_TURNED_TO`); `turnToBigShot` turns to the dragon's shot heard | Unchanged: no look at the dragon; the turn to a shot is by hearing, as a player turns |
| `rimCharge.ts braceFor`, `perchHold.ts`, `shield.ts` | Other mobs' (`flightStall.ts mobsAtHand` leaves the dragon out) | Unchanged |
| `dragon.ts`, `dragonSight.ts`, `crystalHand.ts`, `crystalShot.ts` | No look at the dragon (the crystal, the face clicked) | Unchanged |

## The change

`src/body/dragonSeen.ts`:

- `dragonParts(place, yaw, sitting)`: the dragon's eight boxes as the 1.21.11 server sets them each tick: the body 5 wide
  and 3 high half a block along its heading, the
  neck 3 by 3 at 5.5 and the head 1 by 1 at 6.5 along it, two wings 4 wide and 2 high 4.5 to each side and 2 up, three
  tail boxes 2 by 2 at 3.5, 5.5 and 7.5 back and 1.5 up. Sitting, the head and neck are a block lower (the game's head
  offset); in flight they are taken level and the tail straight behind (the game tilts them with the climb of the last 10
  ticks: a quarter block in a dive of half a block a tick).
- `dragonSeen(bot, dragon)`: an open line (`sight.ts lineOfSight`, iron bars let through as for every look of the eyes)
  from the eyes to the middle of one of the boxes, else to one of its corners (0.1 inside). No frustum: a player turns to a
  dragon in the open behind it.
- `turnsToDragon(seen)`: the rule with its knob; `mayTurnTo(bot, entity)`: the same for a caller that looks at any mob.
- `diveKnobs.seenOnly`, on by default; `DRAGON_LOOK_SEEN=off` gives the line's looks.

`dragonCharge.ts shieldGuard` asks it before its look and is exported for the unit test; `archery.ts` asks `mayTurnTo`
before its look while it waits for a line. The reaction's words ("the shield up facing it") are as before: nothing the
model reads changed.

### Not seen: the look stays where it is

The order left the choice: the look stays where it was, or keeps the last direction the dragon was seen in. Taken: **no
look is sent while the dragon is not seen.** In a hold that is the last direction it was seen in whenever it was seen in
that hold, because nothing else turns the look there; before it is first seen, it is where the dig or the last block set
left it (the cover's order sets the side toward the dragon last, `towerCells`, so that look is at that side). No turn
back to a place remembered from before the dig. Why this fits the shield rule:

- The shield blocks a source in the half before the look, across. In the hole and in blocks round a stand the dragon's
  boxes reach the bot only with the dragon at it: of the 29 blows that hurt there and have their line, 26 came with the
  dragon 1.1 to 2.6 across and 2 to 3.4 over the feet, the look on it (the other three: one at 4.9 across with the look
  on it too, one 8.4 s after the charge began with the hold over, one in a rep with no charge). There the open top shows it, the look is on it and the
  shield toward it, in both arms.
- The blows the shield took there with the dragon not seen (line 4, fix 6; the 8 that have their line) came with the
  dragon 9.5 to 10.8 across and 0 to 9 degrees off the look: going away, on the bearing it was last seen on. The look that
  stays is the look toward it.
- A turn to a remembered place would face a dragon that dives straight in through the wall again, which is what the owner
  saw; and it would not have blocked the one kind of blow the fix lets through (below: a dragon passing under a walled
  bot, which comes from the remembered side and leaves on the other).

## Tests

### Unit (`src/body/dive1.test.ts`, 8 tests)

The parts' places for a heading and sitting; the points of a box and the order they are asked in; the rule with the knob
on and off; seen in the open, from a hole 2 deep (not at 24 and 30 out, 66 and 69 up; seen 14 out and 4 over the ground,
its neck over the rim; seen overhead; not when it has gone by low) and 3 deep (not 14 out); walled on a pillar (not below,
seen over the open top; through iron bars); `mayTurnTo` for the dragon and another mob; `shieldGuard` in the hole (no look
while not seen and the shield raised, the look up when it is overhead, the look kept when it has passed, and the line's
look through the end stone with the knob off) and in the open (a look each tick).

### On the server (`src/body/dive1.itest.ts`)

11r's drill (`dragonCharge11r.itest.ts`): a dragon with no crystals, the bot 30 to 38 out on the island's ground, the
dragon sent down from away; its scan finds no one within 20 and at its end it charges the bot. The bot in iron with a new
shield, end stone and a pickaxe, no resistance (the blows count), difficulty easy as the whole runs'. A first charge in
the open that is not counted, so that the dragon's cached first look at the bot is a seeing one. Line and fix in turn on
the same four spots (`DIVE1_ARMS`, `DIVE1_REPS`), in three places (`DIVE1_PLACE`):

- `hole`: the island's ground; the reaction digs its hole (2 or 3 deep) and holds in it.
- `pad`: obsidian under the stand, so no hole; the reaction sets 8 blocks round the feet and head and holds there.
- `pillar`: a column of end stone (`DIVE1_PILLAR_Y`), blocks at the four sides of the feet and the head set by command,
  the top open; `leave_height` waits the charge out there. With the feet at 78 the charging dragon comes to 4.8 to 8.9
  of the bot, up to 7.5 below it; with the feet at 75 to 3.5 to 7.1, 3 to 5 below, and its boxes reach the bot.
  `DIVE1_FACE=away`: the look set away from the portal at the start instead of toward it.

Counted while the reaction runs and the dragon is within 30: the looks sent that point at the dragon (within 1.5 degrees),
with the dragon seen or not at that moment; the samples (50 ms) in which the look as it stands points at it (within 3
degrees); the blows the shield took (its wear going up) and the hurts, each with the dragon's place and bearing off the
look and the server's name for the damage; the throws. The test asserts that the fix sends no look at a dragon not seen.

Samples are 50 ms each, with the dragon within 30 and the reaction running. "Blows that hurt" are the dragon's own (1.6
each through the iron on easy, one of 3.1); falls and the drill's own hurts are named beside them.

| Place | Holds an arm | Looks sent at a dragon not seen, line / fix | The look on a dragon not seen (samples), line | fix | Blows the shield took, line / fix | Blows that hurt, line / fix | Thrown up, line / fix | Died |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Hole, dug 2 or 3 deep | 9 | 175 / 0 | 173 of 216 | 0 of 231 | 0 / 0 | 0 / 0 | 0 / 0 | 0 |
| Blocks round the stand (obsidian under it) | 21 | 364 / 0 | 361 of 367 | 0 of 326 | 200 / 179 | 20 / 16 | 1 / 3 | 0 |
| Walled on a pillar, the feet at 78 | 10 | 517 / 0 | 499 of 521 | 7 of 524 | 11 / 1 | 0 / 1 | 0 / 0 | 0 |
| Walled on a pillar, the feet at 75 | 16 | 768 / 0 | 736 of 776 | 16 of 700 | 43 / 10 | 5 / 5 | 0 / 0 | 0 |
| All | 56 | 1824 / 0 | 1769 of 1880 | 23 of 1781 | 254 / 190 | 25 / 22 | 1 / 3 | 0 |

- **The look.** The fix sent no look at a dragon not seen in any hold. Its 23 samples with the look on one are the look as
  it stood (toward the portal, where the test set it) with the dragon flying through its line. While the dragon was seen
  the fix's look was on it nearly as the line's was (hole 189 of 332 samples against 257 of 421; blocks round the stand
  428 of 470 against 456 of 486: a dragon that comes back into sight is turned to at the guard's next tick, 50 ms).
- **The hole.** No blow reached the bot in either arm, and the shield took none: the charging dragon passed 4.5 to 7.9
  off, 4 to 5 over the feet. From 2 deep the rim hides what is lower than about 37 degrees up: the dragon within 30 was
  in sight in about two thirds of the samples (421 of 637 in the line, 332 of 563 in the fix).
- **Blocks round the stand.** Both arms were struck about once a hold: the dragon comes to 1.4 to 5.5 of the bot, in
  sight over the open top, and its blow comes from 2 to 3 over the feet with the shield toward it (0 degrees off the
  look in every line of a hold).
  Four of these blows threw the bot up through the open top: the line once (8 up, the fall 5.0), the fix three times
  (about 5 up, the fall 2.0; 15 up, the fall 14.1, health 20 to 2.7 in that hold; 6 up, the fall 3.0). Health lost in
  all: line 37.4, fix 44.7, the difference the falls. The fix's third throw has its line: the blow came with the dragon
  seen, 2.6 across and 3.4 up, the look on it, as the line's look would have been. The first run's 5 reps an arm, with
  the other two, have no line for each blow (the lines were added after it), so whether those came from a blow the
  line's look would have had in front is not known; by the lines of the other 16 reps an arm no blow in a hold there
  came from outside the shield's half. Three against one in 21 holds is not told from chance here.
- **The server's name for a hurt.** The last runs ask the server's damage event for each hurt (14 reps an arm). It
  names a fall, `in_wall` and some of the dragon's blows (`mob_attack` by the dragon, 6 of them); 12 hurts of 1.6 at the
  dragon's closest, the look on the dragon, came with no damage event at all, in both arms. The table counts those as
  the dragon's blows (nothing else is at the bot then). Why the server sends none for them was not looked into (a
  guess: a blow inside the half second after a blocked one, which the game applies without a new hurt).
- **Walled on a pillar, the feet at 78.** The charging dragon passed 4.8 to 8.9 off, up to 7.5 below; nothing hurt in
  a charge. The line's shield took 11 touches (the five with their line: the dragon not seen, 8 to 10.5 across, the
  look on it), the fix's one (71 degrees off its look); the fix's one blow that hurt came before the charge (12.8
  across, the dragon in sight over the top).
- **Walled on a pillar, the feet at 75** (the look set toward the portal in 11 holds an arm, away from it in 5). The
  dragon passed 3.5 to 7.1 off and 3 to 5 below, all but never in sight, and its boxes reached the bot. The line's look
  followed it through the pillar and its shield took 43 touches (0 degrees off the look in every line); the fix's took
  10. The blows that hurt were 5 in each arm, 1.6 each but one of the line's (3.1):
  - the line's at 4.5 to 7.1 s after the charge began, the dragon 7 to 11 across and 39 to 65 degrees off the look. A
    raised shield takes a blow from less than 90 degrees off, so these came with the shield down or not yet up (the
    lines do not say which; a look that had left the dragon means the guard was not running);
  - the fix's: two at 4.4 and 4.9 s with the dragon 5.4 and 6.7 across, 4 below, 169 and 176 degrees off the look:
    from behind it, as the dragon passed under. Two at 7.4 and 8 s, 72 degrees off (the shield down, as the line's).
    One before the charge, 178 degrees off, with no hold in either arm.

  This is the one place where the line's look bought something: a dragon that passes under a walled bot comes from one
  side and leaves on the other without being seen, and a look that stays covers one of the two. The price measured: 2
  blows of 1.6 in 16 holds. In blows that hurt and in health lost to them the arms were level (line 9.5, fix 8.2).
- **The drill's own.** In the fix arm's fifth and sixth reps on a pillar the bot lost 1 twice before the charge, the
  dragon 24 to 84 away (12 such hurts in 6 reps). The server names them `in_wall` in the run that asked for the name;
  why the bot is in a block on a spot used before I did not find. No code of this round runs then (the dragon is
  beyond the shield's 30 and no reaction runs). Not counted above.
- One fix rep in blocks round the stand had no charge (the dragon left its perch without one); its one blow is counted.

### Neighbours

On the fix, one run of each, on the round's own test server, 38 tests, none failed:

| File | Result |
| --- | --- |
| `dragonCharge11r.itest.ts` | 1 of 1: 5 reps, 5 charged, 0 with blows, 0 thrown, 0 died, 3 holes of 2 |
| `dragonReach.itest.ts` | 1 of 1 (193 probes) |
| `dragonWait11b.itest.ts` | 3 of 3; the fight killed the dragon, 27 head hits in 3 sittings |
| `dragonLow21g.itest.ts` | 1 of 1: killed at 220.7 s, 4 sittings, 27 head hits, no death, lowest health 16 |
| `perchHold14p.itest.ts` | 12 of 12 (6 line, 6 fix of its own knob): no fall into the lava |
| `perchRim12i.itest.ts` | 8 of 8 (the other 18 cases are not in its default list) |
| `breathTop25c.itest.ts` | 1 of 1: its fix arm 1, 1, 1 hits in 3 reps, none that would die |
| `breathFlood12f.itest.ts` | 2 of 2: out of the cloud in 3 of 3 |
| `dragon.itest.ts` | 9 of 9 |

### Typecheck and the unit suite

- `npm run typecheck` (`tsc --noEmit`): clean, on the round's last state.
- The whole unit suite once, after the server tests, at concurrency 1 (`npx tsx --test --test-concurrency=1
  "src/**/*.test.ts"`, 33.8 minutes): 5945 tests, 5938 passed, 5 skipped, 2 failed. The two are
  `src/brain/town/managers.test.ts` ("the site managers are started once ...", "a manager whose process ends badly
  ..."), the known reds on Windows; `lavaHandover10z`, `pathBudget`, `cosmetics` and `letGo13p` passed. Edited after the
  suite began: comments (this file's header in `dragonSeen.ts`) and the server test, which the suite does not run.
- The unit tests round the change by themselves before it: `dive1.test.ts` 8 of 8, `dragonCharge.test.ts` 15 of 15,
  `archery`, `dragon`, `dragonFight`, `dragonSight`, `dragonPerch21g` and `testing/spawnHandGuard` 38 of 38.

## Test server

Test server 11 (ports 25811 and 25911, the tests' seed) was made by this round and is left up with `--keep`; no job holds
it. The runs went through a scratch runner (the session's scratchpad, not committed) that does what `npm run test:file`
does on a named slot: `npm run test:file` takes the lowest slot that is free, and those were other rounds' kept servers
(2 and 8) the whole time. `claimTestServer` has the `slots` option; the runner's command line has no flag for it.

## Open points

- `archery.ts shootOnce` aims through its draw (about a second) with the line checked before it: a dragon that goes behind
  a pillar in that second is followed with the bow. Left: the shot's own round, and a draw let go would be a change to the
  bow's rules.
- The look in `archery.ts shootTarget`'s wait is held by the unit test of `mayTurnTo` alone; no server test shoots at a
  dragon behind blocks.
- In flight the head, neck and tail are taken level and straight (the game tilts and trails them; the client is not told
  how). A box's middle and corners are asked, not its whole face: a part seen only through a gap that shows no corner and
  no middle counts as not seen.
- The dragon's boxes hurt through blocks (11r, g3few8-3), and the shield does not stop every blow from a dragon it faces:
  in blocks round a stand about one blow a hold hurt in both arms, 1.6 each, and a blow there can throw the bot up through
  the open top (line 1 of 21 holds, 8 up; fix 3 of 21, 5, 15 and 6 up; the falls 5, and 2, 14 and 3). That is the line's and not
  this round's; a roof over the cover would be a change to the charge rules.
- Walled on a low pillar (measured with the feet at 75; at 78 the charging dragon passed out of reach, between them
  nothing was measured, and below 75 the charge rules take the walls for a hole and begin nothing) the fix lets a blow
  through from behind when the dragon passes under unseen: 2 of 1.6 in 16 holds. In the 21 wins' traces the bot waited a charge out up high 20 times; how many of those were walled all
  round at that height the traces do not say. A look that follows a dragon heard and not seen would be the remedy, and
  it is the thing the owner's word takes away.
- The drill's own `in_wall` hurts on a spot used a second time (above) are not found out.
- Not seen in a game or a whole run.

## The coordinator's review

**Merged** into main with `--no-ff` (ec7878b3), beside cell1, rloop1 and settle1. The merge had no conflict.

- **The owner's word is built as he said.** Two places turned the look to the dragon without asking whether it is seen:
  - the charge's shield hold (`dragonCharge.ts shieldGuard`);
  - the bow's wait for a free line (`archery.ts shootTarget`).

  Both now turn it only while an open line runs from the eyes to one of the dragon's eight part boxes. The shield goes up
  either way.
  - The knob is `DRAGON_LOOK_SEEN=off`.
  - Nothing the model reads changed; no charge, breath, health or shield rule changed.
- **The sight check follows the game.** The part boxes have the sizes the 1.21.11 server gives them, and the line is the
  body's `lineOfSight` from the eyes.
  - Flight poses (head, neck and tail taken level and straight) are an approximation.
  - Within a hold the look stays at the last direction the dragon was seen, so it errs toward where the danger was.
- **The cost is stated honestly and is the rule's own.** On a low walled pillar, 2 blows of 1.6 came from behind as the
  dragon passed under unseen. A look that follows a dragon behind blocks would have had them in front, and that look is
  what the owner forbade.
- **Left alone on purpose: `shootOnce`'s one-second draw**, which aims through the draw and checks the line only before
  it. A change there changes the bow's rules. This touches endbow1, which looks at the bow in the End.
- **Checks by the coordinator on the merged main** (cell1, rloop1, settle1 and dive1 together):
  - `npm run typecheck` is clean.
  - The unit files of dive1 and the dragon, archery, settle1, cell1 and guide tests: 82 of 82 pass.
  - On a new test server (removed afterwards), 2 of 2 tests pass:

    | Drill | Result |
    | --- | --- |
    | `dive1.itest.ts`, the pad case, fix arm, 1 rep | charged; 0 turns to an unseen dragon (20 to a seen one); facing it in 0 of 13 unseen samples and 19 of 21 seen; 6 blows blocked while seen, 1 hurt of 1.6 |
    | `dragonCharge11r.itest.ts` | 5 reps, 5 charged, 0 with blows, 0 thrown, 0 died |

- **Test server 11**, which the round left up with `--keep`, was removed by the coordinator.
