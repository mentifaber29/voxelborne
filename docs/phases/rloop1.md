# Round rloop1: a reaction that begins again and again with nothing changed waits

On main at `e60f487e` (hog1), in the main checkout. The owner's word of 2026-12-14 (translated): "Start a round with a net for
reactions that are stuck: when exactly the same thing repeats too often, the loop gets broken somehow. But make sure that no
wanted behaviour falls into it, and that only real stucks or loops are detected."

The cases are two runs of the cloud batch tobycm5 (`z1-complete-minecraft`, the code `a555372c`), both mended narrowly the same
day:

- **run 10** (head2): held on a boat's top with the head in a bank's grass block, `free_head` began 556 times in 74 minutes,
  each ended at its limit of 8 s and the next began milliseconds later;
- **run 55** (hog1): on a look-out pillar's top with a hoglin across three blocks of air, `defend` began 27 times in 5.4
  minutes, no hit either way, health 20 throughout.

Each start cut the model's program (they had the body for 50 to 135 ms), so the model could not get away and gave up. The nets
that existed looked elsewhere: `src/body/reactionLoop.ts` (stuck1) holds chores only (`WARDEN_CHORES`), never a fight, a
flight or a rescue, and in an eval run it only writes; the model's check (`src/brain/stuck.ts`) counts no interrupted
program. hog1's record named the gap: "nothing ends a defend that repeats without a hit or a hurt".

In short:

- **What is found**: a reaction that began 5 times over 90 s for the same reason at the same mob, every reaction of the body
  in that time begun within 2 s of the end of the one before (so no program had the body), and nothing changed from the first
  of those starts to the latest: the bot within 2 blocks, in the same dimension, its health and all it carries the same, no
  hurt taken, no blow taken on the shield, no blow dealt, the mob it is about within 2 blocks of where it stood.
- **What happens then**: the reaction waits. It does not begin again for that reason at that mob for 5 minutes, or until the
  bot is 3 blocks from the place, or until the danger acts. The model's programs have the body uncut meanwhile, and the body
  says so once as the event `loop_hold`. The reaction under way is not cut.
- **Never while the danger acts**: a hold ends at the same tick when the bot is hurt, takes a blow on its shield, has less
  health, is in lava, burns or is out of air, when its mob has moved 1.5 blocks or is gone, or when another hostile mob the
  bot knows is within 8 blocks that was not (or has come 1.5 nearer). And no chain forms while any of that happens.
- **Measured on 322 whole runs**: none in the 14 runs that killed the dragon; 9 of the other 308, the two cases among them,
  each of the nine a reaction that circled ("The traces").
- **On everywhere**: an eval run's body too (the cloud's runs are eval runs), `npm run agent`, the server tests. A knob of the
  code, `RLOOP1=off|watch`, no setting.

## The rule (`src/body/reactionLock.ts`)

Four things together, and each has to hold from the first start of a chain to its latest (`LOCK_RULES`):

| | Rule | Why this and not less |
| --- | --- | --- |
| 1 | The same reaction for the same reason (its words with the numbers out: stuck1's `reasonKey`) at the same mob, where it names one. | "hoglin 3.1 blocks away" and "hoglin 2.8 blocks away" are one reason; one mob after another is not a circle. |
| 2 | Back to back: every reaction of the body since the chain began started within `againMs` (2 s) of the end of the one before. | This tells a lock from a repeat. In the two cases the programs had 0.3 and 0.5 % of the time; `surface` 21 times in 7 minutes of work under water (benny1 run 13) left them 56 %, a fight with magma cubes about half, the gold search 11 %. The quiet half second and a tick are 0.75 s; a program that has the body for more than 2 s ends every chain. The result is the same from 1 s to 5 s. |
| 3 | Nothing changed: the bot within `near` (2) blocks, the same dimension, health within 0.05, the same inventory, no hurt, no blow on the shield, no blow dealt, the mob within `near` of where it stood. | A fight that lands a hit, a blow that is blocked, a flight that gets somewhere, a meal, a shot (an arrow less), a dig that drops its block, a cooked steak, a mob that comes nearer: each is a change and the chain begins anew from that start. |
| 4 | For long: `starts` (5) starts and `spanMs` (90 s) from the first to the latest. | The longest chain that meets rules 1 to 3 in the 14 runs that killed the dragon is 36 s (`show_to_dragon`, 20 starts while the dragon flies in; 52 s with `againMs` at 5 s). The rule asks for two and a half times that. |

The signs (`src/body/reactionLockSigns.ts`): three counts that only go up, kept from the reflexes' start. Hurts are the server's
`damage_event` for the bot, whatever the source. A blow on the shield is the shield's block sound within 2.5 blocks of the bot
(a blocked blow is no hurt and costs no health, so the health alone would not show it). A blow dealt is counted where the
body sends a hit (`vanilla.ts`, beside strike1's `noteSwing`). The inventory is the whole count by item.

A finding restarts the count. A death forgets everything (`reset`), as does a new start of the reflexes.

## What it does with one found

With `lockKnobs.mode` on, the finding is held (`ReactionLocks.hold`) and the body adds one event, `loop_hold`, with
`lockWords`:

> defend began 6 times in 101 s at (-918, 51, 736), each right after the last, for the same reason (hoglin 3.1 blocks away)
> and nothing changed: the bot in the same place, no hit taken or dealt, health and inventory the same. It circles, so it waits
> now: for 5 min, or until the bot is 3 blocks from here, or until something hurts the bot, what it is about moves or another
> mob comes near. Your programs are not cut for it meanwhile. What it was after is still so: deal with it in a program or get
> away from here another way

The model reads it in its next result, as it reads stuck1's `loop_hold`. This is model-facing text; no run with the model was
made (see "Open").

From then on `takeOver` (and `preempt`, which runs through the same check) begins no reaction of that key: it returns at
once, and since every site in the tick is `return this.takeOver(...)`, the tick ends there. Two ways were weighed:

- **The tick ends at the held reaction** (built). Nothing of the body's own that comes after it in the tick begins in its place.
  The sites below a reaction are written under the assumption that the ones above did not hold: a chore with the mob still at
  hand, the cook beside a hoglin. Letting them run would be new behaviour at 130 sites.
- **The tick goes on past it** (not built): would need each of the 130 sites to ask before its `return`.

The cost of the first is that everything below the held reaction in the tick waits with it while its reason stands. That is
why a hold ends early on so many signs, and why another hostile mob coming near ends it too: the flight from a group and the
shield toward a second mob are below a held `free_head`.

The limits of a hold (`ReactionLocks.held`, asked each tick only while something is held):

| Ends when | Why |
| --- | --- |
| 5 minutes are over | A second look: if nothing changed it is found again 90 s later. |
| the bot is 3 blocks from the place, or in another dimension | The model got away; whatever comes there is new. |
| any hurt of the server's, a blow on the shield, less health than at the hold's start | The danger acts (the owner's limit). |
| the bot is in lava, burns, or its air is at 6 or less | The same, before the first hurt. |
| its mob is gone or 1.5 blocks from where it stood | It comes, or it found a way. |
| another hostile mob the bot knows is within 8 blocks and was not, or is 1.5 nearer than at the hold's start | What is below in the tick must not wait for a new threat. |

At the end of a hold the reaction begins as ever at that same tick, and its count begins anew: it has to circle for another
90 s before it waits again. The trace has `reaction_lock` (the finding, with `mode` and `held`) and `reaction_lock_end` (the
end of a hold and why); `src/overlay/recorder.ts` forwards both.

The owner's rules of play stay as they are: nothing is added to what a reaction does, a reaction only begins or does not.
Flee first, the shield rule, the lava rules by danger and the fall of four with a block set are all inside reactions that
either change something (then no chain forms) or are not begun while nothing touches the bot.

## The switch

`RLOOP1=off` looks at nothing; `RLOOP1=watch` writes the finding to the trace and nothing waits; unset is on, for an eval run,
`npm run agent` and a server test alike. It is a knob of development (`lockKnobs.mode`), not a setting of a user's, so
`.env.example` and the guide's settings page do not name it. It is deliberately not under `BRAIN_STUCK`: that switch is
`watch` for an eval run (stuck4: the model's part only writes until runs show what its advice is worth), and the cloud's runs
are eval runs. A body that circles and cuts every program is not a matter of advice.

A server test whose line is a reaction circling for more than 90 s has to set `lockKnobs.mode` itself. head2's line (45 s)
and hog1's (75 s) are shorter.

## The traces

`npx tsx src/body/reactionLockReplay.ts <trace.jsonl> ... --quiet` runs the class the body uses over a trace's
`reaction_start`, `reaction_end`, `state`, `vitals` and `hurt` records. Its signs are less exact than the body's and lean
toward finding more: the place is the last `state` sample's (5 s, whole blocks), a blow dealt is read from the reaction's
outcome one start late, and a blow on the shield and the mob a reaction is about are in no record, so a chain the body would
end there goes on in the replay. Nothing is held in a replay, so a circle is found again every 90 s.

The traces at hand on 2026-12-14: 322 whole runs under `runs/cloud` (batches benny1, clara1, cmp2, tobyclara1, tobyclara2,
tobycm1, tobycm2 and the two runs of tobycm5).

| Runs | Traces | With a finding | Findings |
| --- | --- | --- | --- |
| Killed the dragon (`"outcome":"success"`) | 14 | **0** | 0 |
| All others | 308 | 9 | 71 |

The 14: benny1-19, clara1-02, clara1-23, cmp2-opus-01, tobyclara1-02, -04, -08, -19, tobyclara2-05, -06-r2, -15, -19-r2, -21,
-24.

The nine, each read in its trace:

| Run | Reaction and reason | First found | What it was | Verdict |
| --- | --- | --- | --- | --- |
| tobycm5-10 | `free_head`, head in grass_block at (-325, 64, 22) | 54.0 min, 13 starts in 96 s; 46 times to the run's end | The case: found 1.7 minutes into a loop of 74. | the case |
| tobycm5-55 | `defend`, hoglin 3.1 blocks away | 176.4 min, 8 starts in 92 s; 3 times | The case: found 92 s into a loop of 5.4 minutes. | the case |
| tobycm2-15 | `free_head`, head in dirt at (-318, 64, 1064) | 65.3 min, 13 starts in 95 s; 9 times over 17.5 min | One in_wall hurt at the start, then none; "digging dirt at the head did not finish within 8 s" each time; programs cut after 40 to 250 ms. The same shape as run 10, a batch earlier. | a real lock |
| tobycm1-04 | `defend`, hoglin 2.8 blocks away at (280, 49, 449) | 102.8 min; 5 times over 6.7 min | 25 defends over 8.5 minutes, 0 hits, health 20; the model's place, goTo, mine and placeNearby cut after 33 to 85 ms. hog1's shape. | a real lock |
| tobyclara2-13 | `defend`, hoglin 2.4 blocks away at (-51, 67, -369) | 254.4 min; 3 times | 18 defends over 6.3 minutes between two stands one block apart, 0 hits, programs cut after 23 to 78 ms. | a real lock |
| tobyclara2-01 | `defend`, wither_skeleton 2.4 blocks away | 152.6 min | 10 defends of 20 s, no hit either way, health 20, programs cut after 23 to 51 ms. | a real lock |
| tobycm1-29-r2 | `defend`, spider 1.6 blocks away at (-365, -35, 55) | 74.2 min | 12 defends of 20 s, "spider is still alive after 20 s", no hurt for 4 minutes, programs cut after 0.5 to 0.8 s. It ended when the spider hit with the shield down, then it was killed. | a real lock |
| tobycm1-41 | `fight_close`, health 7/20 with cave_spider 1.1 blocks away | 72.1 min; 2 times | 14 stands of 18 s, "still lives after 0 hits; health 7 to 7"; the cave spider's hurts came just before the chain, none in it. | a real lock, at low health (see "Open") |
| tobyclara2-22 | `defend`, hoglin 2.4 blocks away at (35, 60, 194) | 124.8 min | 7 defends of 20 s with 0 hits, the programs between them 0.6 to 0.75 s with the shield down. 40 s after the finding the hoglin hit once in such a window (20 to 17.8), and a normal fight followed ("went out of reach after 4 hits"). | a real loop, and the risk of a hold (see "Open") |

So in these runs the rule would have held a reaction in 9 of 322, and in each of the nine the body had kept the model's
programs out for 2 to 74 minutes while nothing touched the bot. None of the nine reached the dragon (two gave
up, four ran into their time limit, two died later, one VM was taken away); whether the net would have turned one of them is
not known.

What the 14 show for the wanted repeats: group fights, the blaze cage, the dragon fight with its breath and its charges, night
flights, `escape_lava`, `surface`, shield stands, the cook and the meals are all in them, hundreds of reactions a run, and
none makes a chain of 90 s.

## The change

- `src/body/reactionLock.ts` (new): the rule, the holds, the words, the knob. Pure.
- `src/body/reactionLockSigns.ts` (new): the body's signs read from the bot, and the listeners that count.
- `src/body/reactionLockCounts.ts` (new): the three counts, in a file that imports nothing of the body. `vanilla.ts` counts
  the blows dealt there; importing the signs' file from it changed the order in which the body's modules load and 131 unit
  tests fell over at their start (`Cannot access 'PUSH_MOBS_DY' before initialization`), which the whole suite showed.
- `src/body/reactionLockReplay.ts` (new): the replay over traces.
- `src/body/reflexes.ts`: the watch started with the reflexes and forgotten at a death; `takeOver` and `preempt` ask
  `lockHolds` first; `react` tells each start (`noteLock`, beside stuck1's `noteLoop`) and each end.
- `src/body/vanilla.ts`: a hit sent counts as a blow dealt.
- `src/overlay/recorder.ts`: `reaction_lock` and `reaction_lock_end` into the trace.

## Tests

`npm run typecheck`: clean.

**Unit** (`src/body/reactionLock.test.ts`, 22 tests, no server): the two cases with their traces' words and times (run 55's
defends found at the start 100 s in, also as the trace has them with defends stopped for the next program; run 10's
free_heads at the start 96 s in); nothing short of the time or of the starts (20 `show_to_dragon`s in 36 s); each wanted
repeat by its sign (hits dealt, hurts, blows on the shield, health down and up, a flight, a climb, the inventory, the mob
moving, another mob each time, another reason each time); programs between the starts (21 `surface`s, a program of 2.1 s);
a change in the middle; two reactions taking turns; a preempting reaction; the hold and each of its ends; the words; the
replay's reading of an outcome and of a small trace.

`npm test` (the whole suite, 5959 tests): 5 fail, the same 5 on a copy of `e60f487e` without this round, none of them
loads a file of the round: three of `src/supervisor` that expect Windows paths (`boxControl.test.ts`, `programs.test.ts`,
`supervisor.test.ts`) and the two stall measurements `offLoop28c3.test.ts` and `offLoop28c4.test.ts`. The suite's first run
showed the load-order break named above (131 failed); after the counts' own file it is gone.

**Server** (`src/body/rloop1.itest.ts`, `npm run test:file`, a test server made for each run; a program again 3 s after each
time it ends, the reflexes on). Two whole runs, one more of the two cases whose counting in the test was put right, and
hog-on again with its hurt; the rows are the last run's of each case, the earlier ones the same within two seconds.

| Case | Net | The reaction | Found | Programs |
| --- | --- | --- | --- | --- |
| fight: two zombies at a time, each replaced when dead, 150 s | on | 31 `defend`s back to back, 30 kills | **nothing** | 21, none longer than 5.3 s |
| long-fight: one zombie of 1024 health without AI, 3 blocks off | on | 11 `defend`s back to back at the same mob from the same place over 119 s ("it still lives after 30 hits" at each 20 s), 175 hits, health 20 | **nothing** | 8 |
| head-watch: run 10's bank, head2's two rules off | watch | 21 `free_head`s of 8 s to the drill's end at 178 s | at 108.9 s: 13 starts in 96 s, in the trace only | the 8 after it cut after 47 to 61 ms |
| head-on: the same | on | 14 `free_head`s, **none after the finding's run** | at 108.8 s: 13 starts in 96 s, held, said once | none cut after that run's end at 116.8 s: the walk had the body for 27.3 s twice and ended by itself ("unreachable: goTo (-326, 77, 33): no progress for 12 s at (-324.3, 63.1, 22.3)"), a third running at the end |
| hog-watch: run 55's pillar, hog1's rule off | watch | 14 `defend`s to the drill's end at 168 s, 0 hits, the hoglin where it stood | at 92.7 s: 9 starts in 92 s, in the trace only | the 3 after it cut after 41 to 54 ms |
| hog-on: the same; one point of hurt by command at 170 s | on | 9 `defend`s, **none after the finding's run** (which ended at 112.8 s) **until the hurt**; 0.1 s after it `defend` ("attacked by hoglin") | at 92.8 s: 9 starts in 92 s, held, said once | two `mc.wait(20000)` ran to their end ("ok", 20.1 s each), the third had the body for 10.0 s when the hurt's defend cut it; without the hurt (the run before) four ran to their end; the bot on its top, the hoglin unmoved |

The long fight is the hoglin loop's twin in every sign but one: the same reaction at the same mob three blocks off from the
same place, 20 s and 3 s in turn, health and inventory the same. The blows dealt are the difference, and the watch found
nothing in 119 s where it found the hoglin's at 92 s.

With the net on at the bank the bot stays held on the boat's top (the physics off at the end), as said under "Open": the
net ends the cutting and tells the model, it does not free the head. What the model has instead of a program cut after 55 ms
is its own call's error with the place in it.

The hurt in hog-on is the danger acting. The defend began 0.1 s after it under the hit's own reason ("attacked by hoglin":
another key, which nothing held), and when that defend ended 20 s later the held reason's hold was over at its first ask
(`reaction_lock_end`: "the bot was hurt") and `defend` began as ever. The other ends of a hold (a blow on the shield, lava,
fire, air, the mob moving, another mob) are tested in the unit test only.

A first try of that hurt showed nothing of the net but something of the command: `damage` sent from the console (the
overworld) at a bot in the Nether lowers its health and the server sends the bot no `damage_event`, so no count of the
body's goes up (lavaHurts.ts, airHurts.ts and chaseStriker.ts read the same packet). Sent in the bot's own dimension
(`execute in minecraft:the_nether run damage ...`) the packet comes. A real hurt always comes with it.

## Open

- **No run with the model.** What the model does with the event's words (whether it deals with the hoglin in a program or
  walks off) is not seen. The words are model-facing text; a run needs the owner's go.
- **A hold lowers the guard.** A held `defend` no longer keeps the shield toward a mob that stands in reach of it and has not
  struck for 90 s. tobyclara2-22 shows the price: there the hoglin did strike, 40 s after the rule's finding, in a window with
  the shield down (2.2 of health in full iron). With the net that first hit would have ended the hold at once. At low health
  (tobycm1-41: 7 of 20 with a cave spider at 1.1) the same holds: one hit can come before the reaction is back. The shield's
  guard beside a program (`shieldBeside`, 5l) answers shots, not a blow at hand.
- **Everything below a held reaction in the tick waits with it** while its reason stands (the design's cost, above). The
  ends of a hold cover a hurt, the fluids, the air and a mob coming; a chore that would have been due (the cook, a tool made)
  waits up to 5 minutes.
- **The head on a boat's top with head2 off stays there**: `boat_top` comes after `free_head` in the tick, so a held
  `free_head` does not let it begin. The net stops the cutting and tells the model; head2 is that case's fix.
- **Two reactions taking turns** are each found by their own chain (unit test); a circle of three or more names that never
  repeats one within 90 s five times is not.
- **A reaction that changes something without getting anywhere** is not found: a fight that lands hits on a mob that heals, a
  dig that drops a block each time, a flight between two places more than 2 blocks apart, a loop in which the bot is hurt each
  time.
- **A circle with programs of more than 2 s between the starts** is not found by design; that is the model's part of the
  stuck check.
- The holds and the chains are the process's memory. The replay cannot see blocked blows, targets or other mobs.
- **Found beside the round, not mended**: stuck1's `reaction_loop` record is emitted on the bot and no listener writes it to a
  trace (none of the 322 traces has one; 15 have `brain_stuck`), though `src/core/stuck.ts` says it is written there. One line
  in `src/overlay/recorder.ts` would forward it.
