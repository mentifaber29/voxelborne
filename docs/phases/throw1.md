# Round throw1: what the model named to throw and came back is thrown again without the model

The owner, 2026-12-15, translated: "also, when he wants to throw things away he sometimes throws them right
in front of himself and picks them up again at once. Do I at least have a check that can throw these items
away again without a model call?"

The answer then: no. Without the model the body threw again only the junk (room1's `junkFirst`: leaf
litter, bones, spider eyes, ...) and the junk reflex's own throws (room1b). What the model named and the
bot picked up again cost a new request each time.

## The case

Toby's trace (`runs/2026-12-15_agent_Toby.jsonl`), turn 29, `mc.gatherFood` going down a coal
vein for fuel (`the vein of coal_ore`): room requests 4 to 9 within 100 s (1,717 to 1,819 s). Each time
the free slots were 2 or 3 and the model named dirt: 192 dirt four times, 2 birch planks once, each
request about 15 s and 1,300 to 1,950 output tokens. The program's events show the cycle:

> threw out 192 dirt, free slots 2 to 5 ... threw out 3 leaf_litter first, free slots 1 to 2 ... threw
> out 192 dirt, free slots 2 to 4 ...

The throw went away from the vein's first block only (`away: [first.mined.position]`), so along the
vein; its next steps went over the stacks and picked them up again (the server's pickup on touch, which
`thrownByBody` cannot hold off: it only keeps the drop pickup from walking to them).

## The change

`src/body/makeRoom.ts`, behind `makeRoomKnobs.back` (`ROOM_BACK=off`: the line):

- The item entities of the model's throw are remembered with where they were thrown from, along which
  way and in which step (the advisor's stamp). A pickup of one of them by the bot (`playerCollect`) is
  noted as come back, with its stack.
- At the next need, after the junk first and before the model is asked, `backThrow` throws the whole
  stacks of what came back (up to its count, never more: what the model left stays) while the step is
  the one the model named it in and within `ROOM_BACK_MS` (10 minutes), never a kind the call gathers,
  keeps, holds back or food. Its line: "threw out 192 dirt again ... (picked up again after the model
  named it to go: thrown out again by the body, the model not asked)" (`BACK_WHY`, model-facing in the
  room's line and the events). Above the reserve after it, the model is not asked for the rest of the
  need's want; a pearl's must is asked all the same. What it threw is remembered again.
- Every throw of the room (the junk first, the back, the model's) goes away from where a throw from
  within 3 blocks of here came back (`backAwayOf`: 3 blocks out along its way).
- A request asked ahead counts the stacks that came back as free.
- `makeRoomKnobs.veinAway` (`ROOM_VEIN_AWAY=off`): the vein's need also throws away from the vein's
  last four dug cells, where it goes on (`blocks.ts`, `vein.ts`'s `makeRoom(dug)`).

## Tests

- `src/body/throw1.test.ts` (unit): the pure choice of stacks (192 back: three of 64, never the 41
  beyond; another step, a kept kind, too old, less than a stack: none); the way away from a throw that
  came back; on a stand-in bot with Toby's kind of inventory: the model asked once and naming 192 dirt,
  all three stacks picked up again, the next need throws them again with no second request and says so,
  and again after a second pickup; another step asks the model; the knob off asks at every need.
- `npm run typecheck`, `npm test` (as in peace1).

No server test and no eval: a pickup of thrown stacks on a test server needs the bot to walk over them,
which the unit test stands in for with the server's own event.

## Open

- Not seen in a game. What the model does with the new line is not measured.
- Stacks that merged on the ground with another stack keep one entity's id: a pickup of the other is
  not noted. Partial stacks are not thrown again (only whole ones within what came back).
- Where every way out of a pit is short, the throw still lands within reach; a throw upward out of a
  pit was reckoned (about half a block further) and not built.

## The name

This round was committed as `toss1` on this machine (a5c2f4ed) while a round of that name, a group's flight that got
nowhere, was on the remote's main already. Renamed to `throw1` before the two lines were merged; the commit's subject
keeps the old name.
