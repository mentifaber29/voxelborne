# lis1: the bound of a bot's listeners, set once and first

## The case

On 2026-12-15 the owner asked about two lines every `npm run up` prints shortly after the agent's start:

    (node:172) MaxListenersExceededWarning: Possible EventEmitter memory leak detected. 11 physicsTick listeners added
    to [EventEmitter]. MaxListeners is 10. Use emitter.setMaxListeners() to increase limit
    (node:172) MaxListenersExceededWarning: Possible EventEmitter memory leak detected. 25 death listeners added to
    [EventEmitter]. MaxListeners is 24. Use emitter.setMaxListeners() to increase limit

The same lines stand in the records of earlier rounds, each time left alone: w7b ("not looked into further"), 5p
(which raised the bound to 20 in `nav.ts`), 25e, mrg2 ("a warning, nothing else"), drw2 and ag2 ("not looked into, not
this round's").

## The cause

No leak. Counted on a bot made in memory: mineflayer's own plugins on a client that is an emitter and nothing else,
the whole `Body` built on it, its reflexes started (no server; the round's test does the same).

| When | `physicsTick` | `death` | bound |
| --- | --- | --- | --- |
| mineflayer alone | 1 | 2 | 10 |
| the body built, reflexes off | 19 | 15 | 24 |
| reflexes started | 24 | 24 | 24 |
| reflexes stopped | 22 | 22 | 24 |
| reflexes started again | 24 | 24 | 24 |

About every module of the body keeps one listener a bot on `physicsTick` (its part of each tick) and one on `death`
(what it knows is forgotten at a death). Each is added once a bot, behind a `WeakSet` or a `WeakMap`; the two that are
added a call (`wander.ts`, `endExit.ts`) are removed at the call's end.

- **The first line.** The 11th listener on `physicsTick` (`nav.ts`, `keepTheRecentringOnTheFloor`'s) was added in
  `setupNavigation` a few lines before the one that raised the bound to 20: the raise came one listener late.
- **The second line.** `doorWalk.ts` raised the bound to 24, and 24 is the count once the reflexes run. Eight more
  modules hook in on `death` at their first use in a game (`cook.ts`, `chickens.ts`, `endermen.ts`, `legLogs.ts`,
  `nightBed.ts`, `lavaEscape.ts`, `strikeLog.ts`, `playerFoe.ts`): the first of them is the 25th. About 32 in the end;
  these eight were read in the code, not counted (a bot with no world never comes to them).
- **Why it matters all the same.** Node warns once for an event of an emitter, whatever is added after (tried: 11
  listeners, the bound raised to 24, 500 more: one warning). `nav.ts`'s comment of 5p kept the bound low so that a
  leak still shows ("5p's refused digs left 230 dig listeners"). With both warnings spent at every start, a leak on
  exactly these two events would have shown nothing.

## The change

- `src/body/listenerRoom.ts`: `LISTENER_ROOM` (48) and `giveListenersRoom(bot)`, which raises a bot's bound to it and
  never lowers it.
- Called first in `Body`'s constructor, and first in `setupNavigation` for a bot with navigation and no body (the
  eval's scripted player, the unit tests' made-up bots).
- The two raises in the middle of the setup are gone (`nav.ts` to 20, `doorWalk.ts` to 24).

48: the 32 counted and read, and 16 for what a skill adds while it runs (a walk's tick count, a pillar's step, a
fight's look). A leak of 5p's kind still warns.

## Tests

`src/body/listenerRoom.test.ts`, on the bot in memory, three tests:

1. the bound is raised to `LISTENER_ROOM` and never lowered;
2. a body built and its reflexes started: no leak warning of Node's, the bound is `LISTENER_ROOM`, the event with the
   most listeners has at least 20 (the bot is what an agent's is) and at most `LISTENER_ROOM` less 16 (`ROOM_KEPT`),
   and no event of the client has more than Node's own 10;
3. the reflexes stopped and started again three times: every event's count the same each time.

The second test is what tells a round that its new listeners have used the room: it fails at 33, with every event's
count in its message, and the bound is then raised on purpose.

Against the old `body.ts`, `nav.ts` and `doorWalk.ts` (the three files as of `dd685b8e`, the new test beside them)
test 2 fails with the owner's first line, word for word; tests 1 and 3 pass.

`npm run typecheck` clean. The tests that set the navigation up on made-up bots (`fortressAccess10b`, `vines19f5`,
`hurtingBlock16n`, `veinFloor13b`, `lavaCellStep16m`, `jumps10c`) with the new file: 66 of 66. `npm test`
(the owner's agent playing in the box beside it, memory pressure 2): 5962 tests, 5951 passed, 4 skipped, 7 failed, none
of them the round's:

- four fail on the three files as of `dd685b8e` too, run alone: `src/brain/offLoop28c4.test.ts` ("claimCheck: the line
  held the loop 12 ms") and three of the supervisor's, which ask for Windows' paths on this Mac
  (`boxControl.test.ts`: "C:\checkout and C:/checkout are one directory"; `programs.test.ts`: taskkill's full path;
  `supervisor.test.ts`: stop and remake under a held lock). Not looked into.
- three are measured times that the full suite's load stretched and pass run alone with the round's code:
  `vines19f5.test.ts`, `waterBridge13f.test.ts`, and `lavaHandover10z.test.ts` ("escape_lava 181 ms after the cut",
  the limit 150; it builds neither a body nor the navigation; 4 of 4 alone).

## Open points

1. **Not counted in a game.** No server was started for the round: the owner's agent was playing and the Mac's memory
   pressure stood at 2. What a body has on `physicsTick` and `death` after an hour of play, and how many a skill adds
   at once at most, is not measured; 16 is a reckoning. A start that still prints the warning would say so, with the
   count.
2. The eight modules that hook in at their first use are outside the test's count.
3. A bot made with neither a body nor the navigation (the builder of admin mode, the tools) keeps Node's 10. The
   client's own emitter is not touched: nothing of the body's comes near its 10 on the bot in memory.
4. The box runs the agent from the checkout at every start (up2): a running agent prints its two lines until it is
   started anew.
