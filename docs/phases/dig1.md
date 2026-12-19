# Round dig1: a dig follows its block with the look, tick by tick, and ends when the server agrees

On main `928ecdf3` (xh1), in the main checkout. One server job at a time: test servers made by `npm run test:file` for each run and
removed after. Scratch, not committed: the session's scratchpad `rec/p1/`, `tools/self.cjs` and `tools/digscan.cjs` (6-2's
recording read: the bot's own packets and the block's break stages), the server tests' logs `dig1-smoke.log`, `dig1-run.log`.

In short:

- **The owner's word** (2026-12-12, translated): "he may only hit or dig what he is looking at right now, in his direct line of
  sight". The case is tobyclara2's run 6-2: a dig in water went on after the crosshair had left its block.
- **The evidence** (`runs/cloud/tobyclara2/vb-tobyclara2-06-toby-r2/`, its trace and its recording, read with the scratch
  tools `tools/self.cjs` and `tools/digscan.cjs`): mc.mine of the coal ore at (-85, 59, -189) from the sea. From 1042.2 s to 1049.7 s of the recording the bot
  sank from y 61.8 to 58.5 and sent no look packet at all. The ore's break stages began anew, and the ore broke at 1049.66 s. The
  trace's mc.mine had returned at 1048.99 s with nothing collected. The same at 593 to 605 s and 963 to 975 s of that run.
- **The cause** (mineflayer's `digging.js`): the dig's time is reckoned once, before the bot turns to the block, under that
  moment's conditions. Mineflayer sends the dig's end when that time is over and makes the block air on its own side at once.
  Nothing turns the look in between. The client counts the progress each tick under that tick's conditions (eyes in water: five
  times slower; feet off the ground: five times again) and cancels the dig on a tick the crosshair is off the block. The server takes
  an end whose progress now times the ticks plus one is under 0.7 as a delayed break: it goes on breaking the block by itself,
  whatever the player does, and a cancel does not stop it. So a dig begun dry and gone on in water sent its end far too early. The
  bot had its ghost air and the server broke the block seconds later.
- **The change** (`digWatch.ts`, under `vanilla.ts`'s `bot.dig`): mineflayer's timer is pushed out of the way. Each physics tick of
  the dig, before the tick's movement packet, the watch keeps the look on the block (turned back onto a point of it that is seen
  when the look the server will have does not meet it). It gives the dig up (a cancel, `cannot_dig`) when no point of the block is
  seen within reach. It counts the progress under the tick's conditions and sends the end only once the progress is 1 and the
  server's own check passes too.
- **The knob**: `digWatchKnobs.on` (`DIG1=off`: the line, 928ecdf3).
- **Measured** (section 3): the 6-2 case built (a dig at the water's edge, the bot sinking): the line returned "ok" 3 of 3 times
  at 1.3 s with the end sent off the block, and the server broke the block itself 11.4 s later. The fix followed the block with 13
  look packets and gave the dig up 3 of 3 times when it left the reach at 9.3 s; the block stayed. A dig while walking away: the
  line 3 of 3 ghosts (the server refused the end from 6.3 away and kept the block), the fix given up at 0.7 s. A plain dig: 1262
  to 1272 ms on the line, 1273 to 1295 ms with the fix.

## 1. The client and the server (as 1.21.11 behaves)

- The client, while the button is held: each tick the block's share of a dig under that tick's conditions is added to the
  progress (the tool, efficiency, haste and fatigue, the eyes in water without Aqua Affinity, not on the ground). At 1 or more
  it sends the dig's finish and breaks the block on its side.
- A tick with the crosshair not on the block: the dig is cancelled (the progress lost). On another block: that one begins (the
  old one cancelled).
- The server, at the finish: the block's share a tick under the player's conditions then, times the ticks since the dig began
  plus one. At 0.7 or more the block is destroyed. Else the server keeps the dig as a delayed break, and its own tick goes on
  with the progress under the player's conditions then until it reaches 1 and destroys the block. A cancel does not clear it.

## 2. The change

`src/body/digWatch.ts` (new):

- `digTick(count, msNow)`, pure: the tick's share `50 / msNow` (mineflayer's `digTime` under this tick's conditions, whole ticks)
  added. The end when the progress is 1 and `share * ticks >= 0.7`, where the ticks counted are one short of the server's count,
  so it errs on the safe side. Under the same conditions throughout, the end comes on the tick mineflayer's time names
  (`digWatch.test.ts`).
- `watchDig(bot, block, start, hooks)`: a dig of time 0 (broken at once) or Infinity, or one with the look left out (`"ignore"`),
  is mineflayer's as before. Otherwise mineflayer's one read of `bot.digTime` (the first line of its dig, before its first await)
  gets the longest timer, and each `physicsTick` from the dig's start packet on does the following:
  - the look this tick will carry is the one asked when the server has it already, else the one the server has. When it meets
    the block from the eyes the server will have (`aim.ts lookMeets`, xh1's outlines included), it stays. Otherwise the block's
    sight from those eyes (`hooks.sight`: vanilla.ts's `blockSight`, past cobwebs, past outlines; a plant come before it counts
    as no sight) gives a point, and the look is turned there, at most `TURN_DEG_PER_TICK` a tick, as a forced look sent with this
    tick's packet. `aim.ts claimLook` ends any aim still turning;
  - no sight, or a turn that still does not meet: the dig is given up (`bot.stopDigging()`, mineflayer's cancel). It rejects with
    `cannot_dig` and the words (section 4);
  - the tick's progress (`digTick`). At the end, the end packet and the air on the bot's side (what mineflayer's own end did) go
    out after the tick's movement packet (a microtask), so the server reads the end with this tick's look;
  - with the physics stood still 300 ms (no tick), the rest is counted by the clock, as mineflayer's timer did.
- `digWatchReport(bot)`: digs, turns, lost, ends held for the server's check, digs counted by the clock.

`src/body/vanilla.ts`: `bot.dig`'s look path runs mineflayer's dig through `watchDig` with `watchHooks(block)`, the same sight
rules as the dig's start (`blockSight`, 20e4's `pastWebs`, xh1's `digPast`). `src/body/aim.ts`: `claimLook(bot)`.

Every dig with a look passes here: a program's `mc.mine`, `mc.collect`, `mc.digDown`, `mc.stripMine`, a walk's digs, the skills'.
22c2's dig span (`digSpans.ts`, the standstill watch's) still notes mineflayer's time at the start. A dig that goes on longer than
that because its conditions got worse is waited for by the watch, so the standstill watch may call it a standstill; not seen.

## 3. Measured

`src/body/digWatch.itest.ts`: the sky arena, a wooden pickaxe on stone (1.15 s dry, 28.75 s in water off the ground). Each packet
the server gets is judged with the look and position last written: the dig's start and end "on" the block first or "off". Also
counted: the look packets while the dig went on, the dig's outcome and time, and when the server's block turned air (RCON on this
run's own test server, every 100 ms, up to 12 s; 35 s in "sink"). `DIG1_REPS=3 npm run test:file -- src/body/digWatch.itest.ts`:

| Case | Arm | Outcome | Dig (ms) | Server's air (ms) | Ghosts | Ends off | Looks while digging | dig1 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| sink: 6-2 built (the stone under the bot made water once the dig began) | line | ok 3/3 | 1328, 1331, 1309 | 12696, 12723, 12784 | 3 | 3 of 3 | 1, 1, 1 | |
| | fix | given up 3/3 | 9402, 9332, 9346 | never (35 s) | 0 | 0 (3 aborts) | 13, 13, 13 | turns 36, lost 3 |
| away: the back key held 1 s from the dig's start | line | ok 3/3 | 1271, 1302, 1293 | never (12 s) | 3 | 3 of 3 | 1, 1, 1 | |
| | fix | given up 3/3 | 870, 866, 871 | never | 0 | 0 (3 aborts) | 1, 1, 1 | lost 3 |
| dry: the stone dug standing | line | ok 3/3 | 1272, 1262, 1268 | 1526, 1515, 1521 | 0 | 0 | 1, 1, 1 | |
| | fix | ok 3/3 | 1295, 1285, 1273 | 1550, 1538, 1525 | 0 | 0 | 1, 1, 1 | |

The line's "sink" is 6-2 again: its end went out 1.3 s into the dig with the bot 2.3 under its start, off the block. The dig
returned well, and the server broke the block by its delayed destroy 11.4 s later, the bot at the basin's floor. The line's
"away": its end went out from 6.3 away, and the server kept the block; mineflayer had made it air on the bot's side. The fix's
"sink" gave up when the block's nearest point was past the reach (the eyes 5.17 from its middle). In "dry" the fix is a tick or
less slower in the mean: the end goes out after the tick's movement packet, not on mineflayer's timer.

Unit: `src/body/digWatch.test.ts` (the ticks under the same conditions, under changing ones, an end held for the server's check,
a block broken at once, the words; the watch on a fake bot: mineflayer's timer held off, the end written after the tick, the look
turned back, the dig given up, a block broken at once left to mineflayer).

## 4. Model-facing text

One new refusal of every dig with a look (`cannot_dig`, from `mc.mine`, `mc.collect` and the rest):

- `cannot dig <block> at (x, y, z): given up <s> s into the dig, it left the crosshair: <why>`. The why is the sight rules' own
  words: `blockSight`'s "it is d from the eyes, beyond the 4.5 a player reaches", "`<block>` at (x, y, z) is in the way", "no face of
  it can be seen from the eyes"; 20e4's web words; xh1's "the `<plant>` at (x, y, z) came before it in the crosshair" (new); or "the
  look could not follow it (n degrees in a tick)" (new).

`blockSight`'s reach words round to one decimal, so a block 4.52 away reads "it is 4.5 from the eyes, beyond the 4.5 a player
reaches" (seen in every "sink" and "away" rep). They are older words; not changed here.

## 5. Open points

1. A dig's time can now be longer than mineflayer's estimate (the conditions got worse). The callers' own limits are that estimate
   plus 3 to 5 s (`guarded` in blocks.ts, airPocket.ts, crystalHand.ts, endermanGroup.ts and others), so a dig that slows by more
   is cut by its caller's limit (a cancel, a timeout's words). wdig1 widens mc.mine's limit in water; the others are as they were.
2. 22c2's dig span keeps mineflayer's start estimate; the standstill watch may cut a dig that is slower than it said.
3. A crosshair that leaves the block for one tick gives the dig up at once, as the client's cancel does; a turn wider than a flick
   a tick (a knock) gives it up too. Not seen besides the drills.
4. The dig's start (mineflayer's) still has no check that its look meets on the tick it goes out: 8b's aim before it and aim.ts's
   look-first net hold that.
5. The physics stood: counted by the clock with no look kept. Not measured.
6. `blockSight`'s rounded reach words (section 4).
