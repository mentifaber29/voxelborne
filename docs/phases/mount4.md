# Round mount4: a carried saddle is put on a tame horse

Directly on `main`, 2026-12-14, in a session of its own beside the owner's game, after follow1. The commit holds this
round's files only.

## 1. The case

The owner, playing with the agent in a world (2026-12-14, translated): "besides, it cannot steer a horse yet, can it?
Taming works, but it cannot move it? I had also given it a saddle, but it does not put it on."

Steering is built (mount2: `mc.goTo` rides a saddled horse, donkey or mule; mount3: it jumps). What was missing is the
step before it: nothing put a saddle on. A horse the bot had tamed by getting on again and again stayed bare, and on a
bare horse the Riding line said "cannot steer: it moves only by itself" with no word of why. AGENTS.md named it among
the gaps ("a saddle put on are not built").

No trace of that game was read for the round.

## 2. What the game does

As the 1.21.11 game behaves (looked up for this round, not taken from memory):

- **The saddle is an item that equips by a click.** Its `equippable` component (slot `saddle`, the entities
  of the tag that can carry one) has `equip_on_interact` and `can_be_sheared` set. The equip on a click: the entity
  must take the stack in that slot, the slot must be empty and the entity alive; then, on
  the server, one item is split off the stack into the slot.
- **Which horse takes it.** In what all horses share, the saddle slot is usable when the animal is
  alive, not a baby and tame. Tame is bit `0x02` of its flags byte (an entry of the entity's data).
- **A horse's click**: a tame, grown horse clicked by a sneaking player, or one that is ridden,
  goes to the shared handling (the inventory opens; a ridden one takes nothing). Else with an item in the hand: food feeds
  it; **a horse that is not tame rears** and the click is over; a tame one goes to the shared handling, where
  the item's own use on an entity comes first: the saddle's equip. With the empty hand the player gets on.
- **A donkey and a mule**: the same order, with a chest put on a tame one that has none
  before the shared handling's turn. So the saddle goes on them by the same click.
- The client learns of the saddle as of any equipment (the animal's equipment; mount2's `saddled` reads it).

Not looked into: what the tag of the saddle's entities holds beyond the horses (pigs, striders, camels are in the game's data
and not built here), how a saddle is taken off (shears, by the component's flag: not built), a horse's armour.

## 3. The change

`src/body/mount.ts`, inside `mc.mount`, behind `mountKnobs.saddle` (off: the line before the round):

- **When** (`saddleFirst`, pure): the animal is a horse, donkey or mule (`RIDDEN_KIN`), tame, grown, carries no
  saddle, nobody else rides it, and the bot carries a saddle. Tame is read from the entity's metadata by the entry's
  name in the game's data (`flags`, never an index written here; `tameFlag`, `tameOf`). The server sends an entry only
  where it differs from the default, so a flags byte never told is 0: not tame.
- **How** (`putSaddleOn`): after the walk within reach and sight that every mount makes, the saddle comes into the
  main hand, the bot looks at the animal and clicks it (the two packets of the mount's own click, no sneak: a sneaking
  click would open the inventory), and waits until the animal's equipment shows the saddle (2.5 s at most). Then the
  hand is emptied and the mount's click follows as before.
- **Already on it** bare, with a saddle carried: `mc.mount` used to answer "already on the horse". Now it gets off,
  puts the saddle on and gets on again (a ridden horse takes no saddle by a click; a player would open its inventory
  from the seat, which is not built).
- **A click that did not take** is said and the mount goes on bare: "your saddle did not go on it (the game gave the
  click no answer); on the horse; ... you cannot steer". A mount that fails after the saddle went on names it in its error.
- A horse that is not tame gets no click with the saddle: the game would only make it rear. The saddle stays carried
  and the mount is as before (the way a player tames it).

No new `mc` function and no line in the system prompt (`src/brain/apiReference.ts` is unchanged): whoever mounts a
tame horse with a saddle in the inventory wants it on, as the owner did.

### Model-facing text, changed on purpose

- A mount's result: "put your saddle on it; on the horse; in its first seat, and it is saddled: mc.goTo rides it".
- The Riding line of an observation on a bare horse, donkey or mule in the first seat: "... cannot steer: it carries no
  saddle and moves only by itself (`mc.mount(<id>)` puts a saddle you carry on it once it is tame)". Every other seat's
  line is as before (a cart, a pig, a second seat, a saddled horse).
- A chat turn's fact for the same seat: "...; it carries no saddle, so nobody steers it (you cannot)", so that the
  agent can tell its owner what is missing.
- The pack `riding`: one line on the saddle (what `mc.mount` does with one, that a horse must be tame first, that a
  saddle is not taken off again). Its `for` line and title are unchanged, so the step router's series was not run again.
- The doc comment of `mount` on `McApi`.

**Not measured with a model.** No series and no eval ran; the lines above are read by the model on a bare horse only.

## 4. Tests

- `src/body/saddleMount4.test.ts` (unit, 4 tests): the decision's cases (tame, baby, saddled, another rider, none
  carried, the kinds that are not built, the knob); the tame flag and its place found by name for a horse, a donkey and
  a mule; the lines on a bare horse and, with the knob off, the lines of before word for word.
- `src/body/seatMount1.test.ts` and `src/body/steerMount2.test.ts`: the two pinned lines of a bare horse follow.
- `src/body/saddleMount4.itest.ts` (server test, run after the commit, see below): on the line and with the fix, a
  tame bare horse with a saddle carried (the saddle on for the client and the server, the bot on it, one saddle fewer,
  a ride by `mc.goTo`); a wild horse and a horse that carries a saddle (the carried one stays); the bot already on a
  bare tame horse; a tame donkey.

Run for the round: `npm run typecheck`; the unit files of the riding rounds, the packs, the prompt's budget and the
summons' guard by name (52 tests, all passed). The whole `npm test` was not run again for this round: it had run an
hour before for follow1 beside the owner's game (the numbers are in `docs/phases/follow1.md`), and a whole suite beside
a running agent has cost a run its bots before.

**The server test, after the commit.** At the commit the Mac's memory pressure stood at 2 (warning) beside the
owner's game and agent, and no server is started then; the round was committed with the test written and not run. On
the owner's word ("no, start it now"), with the pressure back at 1 and no agent in the box, it ran on a test server of
its own (`npm run test:file -- src/body/saddleMount4.itest.ts`): 4 of 4, 27 s, the code as committed.

| Case | Line (`mountKnobs.saddle` off) | Fix |
| --- | --- | --- |
| A tame bare horse, a saddle carried | on the horse in 0.5 s, no saddle on it for the client or the server, 1 carried, "you cannot steer" | "put your saddle on it; on the horse; in its first seat, and it is saddled: mc.goTo rides it" in 0.6 s; the saddle on for the client and the server, 0 carried; then `mc.goTo` rode 9.2 blocks in 1.3 s, the bot still on it |
| Already on the bare tame horse, a saddle given then | "already on the horse", no saddle on it, 1 carried | off, the saddle on, on again: saddled, 0 carried, steer `ride` |
| A horse that is not tame, a saddle carried | | no saddle on it for the client or the server, 1 carried, the mount as before |
| A horse that carries a saddle, another carried | | nothing put on, 1 carried, steer `ride` |
| A tame donkey, a saddle carried | | the saddle on for the client and the server, 0 carried, steer `ride` |

The riding rounds' server tests of before ran after it on the same code, each on a test server of its own made for the
run: `seatMount1.itest.ts` 6 of 6, `steerMount2.itest.ts` 5 of 5, `jumpMount3.itest.ts` 2 of 2.

A mule was not summoned (the donkey's base class is the mule's). A saddle's click that does not take, a baby and a
horse another player sits on are the unit test's cases only.

## 5. Not built, open

- A saddle taken off again, a horse's armour, a chest on a donkey.
- Pigs, striders and camels (their saddles and their steering).
- Taming is still the model's own: `mc.mount` again and again until the horse keeps its rider. Nothing feeds a horse.
- From the seat a player puts the saddle on through the horse's inventory; here the bot gets off and on again, and a
  horse that walks off meanwhile is walked after by the mount's own walk.
- Whose saddle it is: any saddle in the inventory is put on, one an owner gave for something else too.
