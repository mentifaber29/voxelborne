# Round head2: a dig begun while the body is held on a boat's top ends, and boat_top gets its turn

On main at `a555372c` (prof1), in the main checkout. The owner's word of 2026-12-14 (translated): "start the fix round for the
getting stuck, where it is looked at exactly what happened and why he did not get free." The case is run 10 of the cloud batch
tobycm5 (`vb-tobycm5-10-toby`, `z1-complete-minecraft`, the code `a555372c`, Toby, vanilla perception). The evidence was read
first: the run's trace and its ServerReplay recording (`runs/cloud/tobycm5-10/`, not committed). The test servers were made by
`npm run test:file` for each run and removed afterwards; the logs stay in the session's scratchpad and are not committed.

In short:

- **The case**: at 52.3 min the model's `mc.goTo` to an oak took the carried boat across 25 blocks of water and landed against a
  bank whose top hangs one block over the water. The server set the bot on the boat's top with its head in the overhang's grass
  block at (-325, 64, 22). `free_head` began, ended at its limit of 8 s with the grass still there, and began again at the next
  tick: 556 times in 74 minutes, until the run's end (gave up, 126.5 min). The body never moved again.
- **The cause**: two things together.
  1. A body let out onto a boat's top is held there with the physics off until the boat is broken (11o: mineflayer knows no
     entity to stand on). Since dig1 (`70d8dd76`, 2026-12-12) a dig is counted by the watch (`digWatch.ts`) from its first
     physics tick on, mineflayer's own timer pushed far off. A held body has no physics tick, so the dig's start went out and
     its end never did. dig1's clock (for a physics that stands) counted only a dig that a tick had begun.
  2. `free_head` is tested before `boat_top` in the reflex tick (11o's order: free_head digs in place, then boat_top breaks
     the boat). A free_head that fails began again at once, so boat_top, the hold's one way out, never had its turn. Both are
     life-saving reactions, so every program of the model's was cut within milliseconds.
- **The change**:
  1. `digWatch.ts`: a dig whose start is out and that no physics tick has begun within 300 ms is begun by the clock and counted
     by it, the look kept on the block by the tick's own rule (`stillBegun`). Knob `digWatchKnobs.stillStart` (`HEAD2=off`).
  2. `suffocation.ts` and `reflexes.ts`: held on a boat's top, a free_head that left the head in its block is not begun again:
     boat_top next (`headReaction`). Knob `headTopKnobs.boatTopNext` (`HEAD2_TOP=off`).
- **Measured** on the run's place, laid from its recording (`head2.itest.ts`): see "Tests".

## What happened, from the trace and the recording

Times are the trace's (ms since the run's start) and, in brackets, seconds into the recording's piece
`2026-12-14--<time>.mcpr`, which begins at the trace's 1,800,716 ms.

| When | What | Source |
| --- | --- | --- |
| 3,108,873 | The model's program begins: `mc.goTo` to the nearest oak leaves (range 3), then `mc.collect("oak_log", 24)`. | trace, `program_start` |
| 3,131,189 | The walk stops at the water's edge (-298.9, 63, 16.9) for the boat: "17 blocks of open water from (-300.5, 62, 18.5)". | trace, `boat_water` |
| 3,131,649 | "set spruce_boat on the water at (-301.7, 62.9, 17.7)", "in the boat ..., toward (-326, 62, 33)". | trace |
| 3,135,988 | "leg 1: landed after 24.4 blocks in 3.9 s at (-324.3, 62.5, 22.3), the land at (-325, 65, 22)". | trace |
| 3,136,075 [1335.35] | "out of the boat onto its top at (-324.3, 63.1, 22.3)". The server: `set_passengers` of the boat to none, the player's position set to (-324.3125, 63.0858, 22.3125), a `damage_event` of type in_wall, health 19. | trace, recording |
| [1335.40] | The server's metadata of the player: pose 3 (swimming, the crawl). No in-wall hurt follows: health 20 in all 887 later samples of the trace. | recording, trace |
| 3,136,111 | "left the boat at (-324.3, 62.5, 22.3) (the take-back cut)". | trace |
| 3,136,153 | The program ends `interrupted`: "reflex free_head: head in grass_block at (-325, 64, 22)". | trace |
| 3,136,162 [1335.45] | `free_head` begins (limit 8000 ms). | trace |
| [1336.19] | The server's break animation at (-325, 64, 22) begins and runs on past the block's end: its stage reaches 89, where a block breaks at 10, and no end is ever sent by the client. | recording, `block_break_animation` |
| 3,144,110 [1344.14] | `free_head` ends "stopped: reflex time limit"; the next begins within milliseconds; the animation starts again from 0. | trace, recording |
| to 7,584,096 | 556 `free_head` starts, 555 ends, all "stopped: reflex time limit". The gap from an end to the next start is 1 to 10 ms for most (mean 50 ms). Position (-324, 63, 22) and `physicsPerSecond: 0` in all 887 state samples. | trace |

The ground there (the recording at 1330 s, x from west to east at z 22):

```text
y 65  grass    .      .      .       .
y 64  dirt   grass  grass  GRASS     .      <- (-325, 64, 22): the overhang, the head's block
y 63  dirt   dirt   dirt   [bot]     .      <- air; the boat's top at y 63.09, the bot at x -324.31
y 62  dirt   dirt   dirt   water   water    <- the boat at (-324.3, 62.5, 22.3)
     -328   -327   -326   -325    -324
```

The boat lay against the bank's dirt in the column (-325, 22), under the grass block, and the bot on its top stood in the same
column: its feet at y 63.09 in the air cell, its eyes at y 64.71 in the grass.

### How the head got into the block

Nobody set the block: it is the bank's own grass, in the recording's chunk data before the landing. There was no fall, no
pillar and no piston. The boat ride ended against the bank (`boatWater.ts rowTo`: "landed"), and the body's way out of a boat
is the game's dismount. The server found no place to stand beside the boat at its level (the bank is two blocks up, the rest is
water) and set the player on the boat's top, which is the game's last resort (11o's finding).
Standing height did not fit under the overhang, so the eyes were in the grass: one in-wall hurt, and then the server put the
player into the crawl pose, which is what the game does with a player who does not fit standing. A crawling player's eyes are
0.4 over its feet, so the server hurt it no more.

The body reads its eyes at the standing height (1.62) when its feet are not in water (`suffocation.ts headInWall`, 7i's crawl
is for feet in water). By the body's reading the head stayed in the grass for the rest of the run.

### What free_head did, and why each try failed

`freeHead` (`suffocation.ts`): a step to room beside the head when there is one (none: the body is held, and beside it is
water), else `digAt` of the head's block: `guarded(ctx, bot.dig(block, true), { timeoutMs: bot.digTime(block) + 4000 })`.

- `bot.dig` is vanilla.ts's (`raw.dig`): the look, then `watchDig` round mineflayer's dig.
- mineflayer's dig wrote the start (the recording has the server's break animation from 1336.19 s on) and armed its timer, which
  `watchDig` pushes to `HOLD_MS`: the watch decides the end.
- The watch counts a dig per physics tick, from the first tick that finds the dig's target set (`begun`). `bot.physicsEnabled`
  was false, so mineflayer emitted no `physicsTick` at all (the trace: `physicsPerSecond: 0`).
- dig1's clock, made for a physics that stands (dig1's open point 5: "counted by the clock ... Not measured"), returned at
  `if (!begun || ...)`: it counted only a dig a tick had begun.
- So nothing sent the dig's end. The server counted the dig on its side to 8.9 times the block and waited for the client's
  word, as it does for every player.
- The dig time by the body's reckoning was 4.5 s (grass by a stone sword, "in the air": on a boat's top the body is not on the
  ground), so guarded's limit was 8.5 s, later than the reaction's 8 s: each try ended as "stopped: reflex time limit", never
  with free_head's own words.

### Why it began again at once

`reflexes.ts tick()`: `walled` (the head in a block) comes before `stranded` (held on a boat's top):

```ts
if (walled) return this.takeOver("free_head", walled, 8000, (ctx) => freeHead(ctx));
// 11o: before anything that moves the body: none of it moves a bot held on a boat's top.
if (stranded) return this.takeOver("boat_top", strandedWhy(bot), BOAT_TOP_MS, (ctx) => offBoatTop(ctx));
```

11o put free_head first on purpose (it digs in place; boat_top then drops the body into the water with the head free). Nothing
remembered that a free_head had failed, so the tick after its end began it again, and boat_top was never reached. free_head
is in `LIFE_SAVING`: it cut every program at its start. The model's 455 programs after the landing ended `interrupted` (336),
`ok` (99: looks and waits) or `error` (20); its own `mc.mine` and `mc.collect` of the grass were digs of the same kind (no
tick, no end) and were cut within milliseconds anyway; `mc.goTo`, `mc.pillar`, `mc.place` cannot move or act for a body with
the physics off, and the bot was no passenger any more, so `mc.dismount` (27 calls) had nothing to get off.

### What a survival player had there

A player crouched on the boat under the overhang digs the grass block (0.9 s by hand) and stands up, or steps or jumps off the
boat into the water and swims to the bank, or breaks the boat. All three were open: the server took the dig's start each
time, and the inventory held an iron pickaxe, a stone axe, 191 cobblestone and the tools to do anything else. Nothing of the
world held the bot; the body's own two rules did.

### Did a recent round bring it?

- **dig1** (`70d8dd76`, 2026-12-12; dig1b `7ae500c9`): yes. Before it mineflayer's own timer ended a dig, physics or not, and
  11o's order worked: its drill of the same landing under a cave's roof (`boatTop11o.itest.ts`, "cave") measured free in 4 s
  in 11o. On `a555372c` that drill fails (below), and passes with `DIG1=off`.
- **head1** (2026-12-13): no. It mended the same watch's look check for eyes inside the dug block, with the physics running.
  Without it the dig here would have been given up on its first tick, had there been a tick.
- **11o** (2026-11): the order free_head before boat_top is its design and was right while a dig on a boat's top ended.
- **float1, gap1, gap1b, lavaedge1, lavaedge1b, strike1**: not involved, by reading. None changes the dig's count, the hold on
  a boat's top or the order of the two reactions.

## The change

1. **`src/body/digWatch.ts`** (the cause). `stillBegun` (pure): a dig whose start is out (`bot.targetDigBlock` is the block) and
   that no physics tick has begun, seen so by the clock for `STALL_MS` (300 ms), is begun by the clock. From there dig1's count
   by the clock runs as for a physics that stood: the block's damage per 50 ms of wall time, the end written at 1. A dig no tick
   ever counted keeps its look by the tick's own rule each time the clock counts (`keepLook`: turned back onto the block, given
   up with dig1's words when the block is out of sight). `DigWatchReport.still` counts such digs. A dig that a tick begins is
   as before, in every line. Knob `digWatchKnobs.stillStart` (`HEAD2=off` or `line`: a555372c).
2. **`src/body/suffocation.ts`, `src/body/reflexes.ts`** (the loop). `headReaction` (pure): with the head in a block, free_head;
   but held on a boat's top after a free_head that ended with the head still in its block, boat_top. The reflexes remember that
   end (`headKeptOnBoat`, set when a free_head ends on a boat's top with the head still in a block, forgotten when the bot is
   off the boat's top). boat_top breaks the boat under the feet, the body drops into the water with the physics on, and what
   follows is the reflexes' and the program's as ever. This is the net for a dig that cannot end in free_head's 8 s on a boat's
   top (stone or a log by hand "in the air", obsidian) and for any other way the dig fails there. Knob
   `headTopKnobs.boatTopNext` (`HEAD2_TOP=off` or `line`).

Not changed: 11o's order (free_head first), free_head's limit, the hold on a boat's top, the boat ride's landing, the body's
reading of its eye height on a boat's top (see the open points).

## Model-facing text

None changed. In the case the model now reads free_head's and boat_top's own lines of before ("dug the grass_block at the
head", "broke the boat under the feet, physics on again, the boat back") in place of 555 times "stopped: reflex time limit".

## Tests

- `src/body/digWatch.test.ts` (four tests more, 13 of 13):
  - `stillBegun`: nothing with the knob off or the start not out; the first sight only notes the time; begun 300 ms after it.
  - A dig with no physics tick at all, on a fake bot: with the knob off no end is ever written and the dig hangs until it is
    stopped (the line); with it on one end is written after the block's time and `still` counts one.
  - A dig begun by the clock whose block is out of sight is given up with dig1's words, and mineflayer's stop is called.
  - A dig that a tick begins counts nothing in `still` and ends as before.
- `src/body/suffocation.test.ts` (one test more, 6 of 6): `headReaction`: free_head first, on a boat's top too; boat_top only held
  on a boat's top after a free_head that kept the head in its block; free_head again with the knob off.
- `src/body/head2.itest.ts` (new) with the fixture `head2-tobycm5-10-bank` (321,640 cells: the bank, the water the boat crossed
  and the hill behind it, read from the run's recording 5.3 s before the landing with `replaySite.ts`, laid at its own
  coordinates). Vanilla perception, the run's kit (the boat carried, the stone sword held), the bot at the water's edge where
  the run's walk stopped for the boat, the run's walk as a program, started again 3 s after each end, the reflexes on. Every rep
  of every case landed as the run did, by the body's own lines: "leg 1: landed after 24.7 blocks in 3.9 s at (-324.3, 62.5,
  22.3), the land at (-325, 65, 22)", "out of the boat onto its top at (-324.3, 63.1, 22.3)", "head in grass_block at (-325,
  64, 22)", one in-wall hurt (lowest health 19). Two reps a case, on one test server:

  | Case | `stillStart` | `boatTopNext` | Held on the boat's top | free_heads begun | What freed it |
  | --- | --- | --- | --- | --- | --- |
  | line (a555372c) | off | off | 40.5 s and 40.5 s, to the drill's end (45 s): NOT free, the grass there | 6 and 6, each "stopped: reflex time limit" | nothing |
  | top (the second rule alone) | off | on | 8.8 s and 8.9 s | 1 and 1 ("stopped: reflex time limit") | boat_top: "broke the boat under the feet, physics on again, the boat back"; the walk reached the oak |
  | fix (both) | on | on | 6.6 s and 6.6 s | 1 and 1: "dug the grass_block at the head" (one dig begun by the clock) | free_head, then boat_top; the walk reached the oak |

  A first run of the test with a smaller fixture (the bank and 40 blocks round it) tested nothing: the boat found water round
  the cut-off hill in the test world and landed elsewhere. The test's checks said so (no hold, the head free), and the fixture
  was made wider.
- `src/body/boatTop11o.itest.ts`, 11o's drill of the same landing under a cave's roof (stone at the head), "cave":

  | Code | Result |
  | --- | --- |
  | `a555372c` (before this round), 1 rep | FAILED: held 87.5 s to the drill's end, NOT free; free_head 14 times "digging stone at the head did not finish within 6 s" |
  | `a555372c` with `DIG1=off` (the line before dig1), 1 rep | passed: held 3.8 s; "dug the stone at the head", then boat_top |
  | head2, `stillStart` alone, 2 reps | passed: held 3.9 s and 3.8 s |
  | head2, both rules, 4 reps | passed: held 3.7 to 3.8 s in all four |

  Its "lake" drill (the ride cut, not this place), both rules on: passed, 4 of 4 valid reps off the boat's top after 0.8 to
  0.9 s.
- The topic's other server tests with both rules on, one run each:
  - `src/body/digWatch.itest.ts` (dig1's own): passed, its rows as in dig1 (sink and away given up by the watch 3 of 3, dry 3
    of 3 dug on line and fix).
  - `src/body/inWall8d.itest.ts`: 3 of 3.
  - `src/body/headBlock7i.itest.ts`: 4 of 4 (ice, pit, craft, stair).
  - `src/body/head1.itest.ts`: gravel and ice passed (2 of 2 each freed, as in head1). **Sand failed its check "no dig given up
    by the watch"**: both reps dug the sand at the head and at the feet and stayed at 19 health, and then a second free_head
    gave one dig up at 0.0 s ("the look could not follow it (0 degrees in a tick)") with the head free after it. Run again
    alone, 3 reps each on a server of its own: with this round's two knobs off (`HEAD2=off HEAD2_TOP=off`) 1 of 3 reps had that
    one dig given up, with them on 1 of 3 too. So it is not this round's; it is in the code before it (head1's record had 2 of
    2 with none). Not looked into here: a follow-up.
- `npm run typecheck`: clean.
- `npm test`: 5,920 of 5,928 passed, 4 skipped, 4 failed: 28c4's timing test and three of the supervisor's on Windows paths,
  which fail on `a555372c` without this round too (head1's record names them).

## Not tested, open points

- **The body's reading of its eyes on a boat's top.** The server had the player crawling under the overhang, unhurt; the body
  reads its eyes at the standing height and takes the head for walled. That reading is what began free_head, and with the fix
  it costs one dig of a block the server did not hurt the player in (and, for a block free_head cannot dig in its 8 s, the
  boat's break 8 s later). It was left as it is: digging the roof away is what lets the body stand again, and 11o's order
  rests on it. A pose read from the server's own metadata would be the exact rule; not built.
- **The dig's time on a boat's top.** The body reckons a dig there as "in the air" (five times as long: 4.5 s for the grass).
  The server's count in the recording ran at the speed of a player on the ground (stage 89 in about 8 s). The end the watch
  writes is late by that, never early. Not changed.
- **The landing itself.** `rowTo` landed against a bank with an overhang and the server's dismount put the bot on the boat's
  top. 11o took that landing as given (the way off is boat_top) and so does this round: no change to where a ride ends or to
  how the body gets out.
- **A dig by the clock for any other still body.** `stillBegun` holds for every dig whose physics stands from its start. The
  body switches its physics off in two places, both the hold on a boat's top (`boatDrop.ts`, `boatWater.ts`), so that is the
  case it was made and measured for. A dig from a vehicle's seat (mineflayer's own physics stands there too) was not measured.
- **The second rule's unit** is the pure `headReaction`; that the reflexes remember a failed free_head and forget it off the
  boat's top is held by the server test's "top" case alone.
- **head1's sand drill** gives one dig up after the head is free in about one rep of three, on the code before this round too
  (above). The bot is unhurt by it; its cause was not read.
- Not seen in a run with a model. The model's own digs from a boat's top (`mc.mine` while held) end now too, by the same
  change; no test asks one.
