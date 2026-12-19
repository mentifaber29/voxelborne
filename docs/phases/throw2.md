# Round throw2: what the body threw and picked up again goes out again at once

The owner, 2026-12-16, after the cloud batch tobycm10, translated: "For throwing I already had the behaviour that
something just thrown and picked up again at once is thrown again automatically without a model call; didn't that work
here? It should probably be improved too: he should not always walk straight back into what he throws away, or at least,
when he walks over it and picks it up again, throw it away again directly."

## Did throw1 work?

As built, yes; it was built narrower than the owner's words. throw1 (`docs/phases/throw1.md`) remembers only the
model's throws, and throws what came back of them again at the **next need** of the room (a call's room point with
fewer than 2 free slots, or the chore between programs at 2 or fewer). The junk reflex (`junk.ts`, the chore `junk_out`
between programs) has a memory of its own (room1b) and throws what came back of its own throws again, but only between
programs. Neither knew the other's throws, and nothing threw at the pickup itself.

The 31 traces of tobycm10 as fetched that day (`runs/cloud/tobycm10-traces`, the batch still running), read
with the 5 s inventory records
(`state`): a stack counts as picked up again when the count of a kind rises by at least 8 (and half the thrown count)
after a throw of it and the bot is within 8 blocks of where it was thrown. 128 such pickups:

| Thrown by | Picked up again | Thrown again by | |
| --- | ---: | --- | --- |
| the junk reflex (`junk_out`) | 92 | the junk reflex 67 (67 s after the pickup in the median), the model 15, never 5 | throw1 does not know them |
| the model (the room's answer) | 30 | throw1's back 17 (29 s in the median, 262 s at most), the junk reflex 9, the model 2, never 2 | throw1 worked |
| throw1's back | 8 | | |

Where the pickups came (the main places): between programs 40, `mc.stripMine` 21, `mc.goTo` 21, `mc.exploreCave` 20, `mc.gatherFood` 7,
`mc.digDown` 5, `mc.enterPortal` 4, `mc.pearlHunt` 3, `mc.mine` 3, `mc.collect` 2. In all 467 room requests were made in
the 31 traces (about 71 minutes of the room model's time); 74 of them fell between a pickup again and the body's throw of
it, and 26 of those named a kind that had come back (23 of a junk reflex's throw, which throw1 could not throw).

The case read closest, Toby's run 23 (`vb-tobycm10-23-toby.jsonl`; minutes on the trace's clock), in a strip mine at
y -54:

- 97.04 min: the junk reflex threw 6 dripstone blocks and 36 cobbled deepslate between programs (a throw of its own
  that had come back once already). The next `mc.stripMine` began at 97.09 with a walk of about 110 blocks west at
  y -54 that went over the throw, and at 97.14 the bot carried them again (228 cobbled deepslate, 6 dripstone). Nothing
  threw them in that call: its room point threw throw1's back (tuff, a smoker and torches the model had named) and from
  98.51 to 101.49 asked the model four times, each answer naming cobbled deepslate (64, 40, 65, 47) with the call's new
  spoil.
- 88.18: 31 cobblestone of the model's throw came back 14 s after it; throw1 threw it again at the next need, two
  minutes later (90.18), and at 90.26 it came back again, 5 s after that throw.
- The strip mine's room point named nothing to throw away from (`makeRoom(ctx)`): the most open way from the bot in a
  tunnel one wide is the tunnel itself, ahead or behind, and the mine goes on ahead or walks back.

Most of those four questions were about new spoil, not stacks that came back: the strip mine gathers a few blocks a
step beyond the 192 plain blocks kept, and the junk reflex that would throw them without a model runs only between
programs. That is a cost of its own (below, Open).

A smaller fault on the way: the room's record of a part of a stack (`throwOrder`'s part toss) read the count after the
toss, when mineflayer's slot holds what was left. At 98.51 the model's 64 cobbled deepslate were recorded and said as 2
thrown, at 101.49 its 47 as 16 (the room's line, its events, the call's `madeRoom`).

## The change

`src/body/makeRoom.ts`, behind `makeRoomKnobs.atOnce` (`ROOM_BACK_AT_ONCE=off`: throw1's line):

- **`throwBack`**: what came back of the room's throws (the model's, throw1's back, the junk first and the net's, each
  remembered with its step, as throw1 remembered the model's) and of the junk reflex's (`junk.ts` `junkCameBack`: its
  spoil now, up to the count that came back) is thrown out again by the body at once, whatever the free slots. The
  answer is made as the model's is (`backAnswer`, pure) and thrown by the reserve check and `throwOrder`: never a kind the
  call gathers, the room keeps or holds back, food, below the 192 plain blocks kept, and the room's only in the step it
  was thrown in and within `ROOM_BACK_MS`. No model asked. The line: "threw out 64 cobbled_deepslate again at once
  (picked up again after the body threw it out: thrown out again at once by the body, the model not asked)"
  (`BACK_AT_ONCE_WHY`, model-facing: the room's line, its event, a call's `madeRoom`). The thrown kinds leave both
  memories (`backThrown`, `junkBackOut`) and the new throw is remembered again.
- **When**: at the next step of the call that picked it up, before its room point: `mc.stripMine`'s checks,
  `mc.exploreCave`'s, the vein's (`vein.ts` `throwBack`), `mc.collect`'s and `mc.gatherFood`'s room points, each naming
  where the work goes on as the way not to throw; at a need first of all (`makeRoom`); and between programs
  (`roomWantedBetween` says "... picked up again after the body threw it out: out again" whatever the free slots, and the
  chore ends after the throw where it came for that alone). `backPending` keeps it cheap: it looks only after a pickup
  newer than its last look, or 5 s after it (`BACK_LOOK_MS`: what it kept may go now).
- **`makeRoomKnobs.stripAway`** (`ROOM_STRIP_AWAY=off`): the strip mine's room throws away from the three cells of the
  tunnel ahead, where it named nothing before.
- The room's record counts a part of a stack as taken before the toss (`tossAlong`, for the model's throws and the new
  one).
- A request asked ahead (`roomAhead`) counts the slots that would come free of what came back.

Not changed: `reflexes.ts` (its chore calls `roomWantedBetween` and `makeRoom` as before), the junk reflex's own
throw between programs, throw1's back (it stays, for the model's throws with the knob off and as the net).

## Fewer questions? On the traces

Every room request is made at a need, and with the knob on a need throws what came back first (`makeRoom`'s forced
`throwBack`), so the 26 requests that named a kind that had come back are the ones throw2 aims at. Read again with the
memories' limits (the junk reflex's 5 minutes from the pickup, the room's 10 minutes and its step):

- 16 of the 26 came within those limits after the pickup (14 of a junk reflex's throw, 2 of the room's; 7 to 212 s
  after it). In 18 of the 26 the pickup came inside a call that now looks at each step (`mc.stripMine` 7,
  `mc.gatherFood` 6, `mc.exploreCave` 4, `mc.collect` 1), so the throw would have come seconds after the pickup,
  before the need; 3 came between programs and 5 in `mc.digDown` and `mc.pearlHunt`, which have no such step (the
  next need throws first).
- 10 came later than the limits (5 to 34 minutes after the pickup; five of them in run 09: three after one junk throw
  that came back at 50.7 minutes and was named at needs until 84.75, two after the model's netherrack picked up in
  `mc.pearlHunt`): those stay the model's, as before.
- Whether a request then goes away depends on what else fills the slots: a throw of 36 blocks frees one slot at most
  of the four a need wants. These are counts of where the throw would have come, not a run with the change.

## Tests

- `src/body/throw2.test.ts` (unit, a stand-in bot whose toss works on the slot as mineflayer's does): the pure answer;
  192 dirt the model named and picked up again thrown at the call's next step with no request, its line and its words,
  and out again after a second pickup; at a need first and with nothing more asked; the knob off gives throw1's `again`;
  the junk reflex's throw picked up again (64 of 320 cobblestone) thrown in the call and forgotten by the junk's memory;
  the keeps (the call's gathering, food, the 192, another step) and the look again after `BACK_LOOK_MS`; between
  programs whatever the free slots, and no model asked above the reserve; 64 of 258 counted as 64.
- `src/body/throw1.test.ts` pins throw1's line (`atOnce` off for its file).
- `src/body/throw2.itest.ts` (server, the knobs off and on, 2 reps each, run twice on 2026-12-16 with the same
  numbers): a tunnel one wide and two high in stone in the sky arena, run 23's kind of inventory (256 cobbled deepslate,
  7 tuff, 6 dripstone blocks and 28 stacks the room keeps; 2 free), a room model of the test's own that always names 64
  cobbled deepslate; the throw, a walk to both ends of the tunnel over it, then `mc.collect("stone", 3)` at the middle
  (its first block's cobblestone takes a slot, so the second block is a need).

  | Case, arm | Throw | After the walk | Room in the collect | Requests in the collect | Free at the end |
  | --- | --- | --- | --- | ---: | ---: |
  | junk, line | the junk reflex: 64 cobbled deepslate, 7 tuff, 6 dripstone (2 to 5 free) | all carried again (2 free) | at the second block (1 free) the model's 64 cobbled deepslate; tuff and dripstone kept | 2 | 2 |
  | junk, fix | the same | the same | at the first step all 77 again at once (2 to 5 free) | 0 | 4 |
  | named, line | the model's 64 cobbled deepslate at a need (2 to 3 free) | carried again (2 free) | at the second block throw1's again (1 to 2 free), then the model for the same need: 14 cobbled deepslate by the reserve check, no slot freed | 2 | 2 |
  | named, fix | the same | the same | at the first step the 64 again at once (2 to 3 free); no need came | 1 (asked ahead at 3 free, 8t; not used) | 2 |

  The fix holds that the collect's first throw is what came back and that no need of the collect is answered by the
  model; the line is measured, not held.
- `npm run typecheck`: clean. `npm test`: 6,196 tests, 6,182 passed, 10 failed, 4 skipped. None of the ten is of the
  room: 6 fail the same way on HEAD without any change of the working tree (`lavaHandover10z`, `offLoop28c3`,
  `offLoop28c4`, three of `src/supervisor`); `vines19f5`'s open wall failed on HEAD and here alone once each and passed
  on a third run; 3 (`vines19f5`'s ladders, two of `waterBridge13f`) failed only under the load of the whole run and
  pass alone. The tests of the room and its callers (33 files, 293 tests) pass.

## Open

- Not seen in a game or a run with the model. What the model does with the new line is not measured.
- A stack picked up during `mc.goTo` (21 of the 128), `mc.digDown`, `mc.enterPortal` or `mc.pearlHunt` goes out again at
  the next room point of a call that has one, or between programs: those calls have no step that looks.
- `stripAway` was not measured on its own; the drill's walk goes over the throw by design.
- The larger cost of run 23's strip mine is new spoil, not stacks that came back: beyond the 192 plain blocks the mine's
  room point asks the model every few steps, while the junk reflex that throws such spoil without a model waits for the
  call's end. A throw of that spoil by the body inside the call (as the junk reflex would between programs) is a round
  of its own.
- Stacks that merged on the ground with another stack keep one entity's id (throw1's open point).
