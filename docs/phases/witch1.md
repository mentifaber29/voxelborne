# Round witch1: a witch's potions count as its attack in the bot's own cell

Base `8c79cd7b` (main), in the shared checkout beside wolf1's uncommitted work. The owner's word of 2026-12-16 after tobycm10's
run 12:

> "Just as with other mobs, when he is walled in or no flight is possible, he is to fight the mob when it stands right in
> him. That should hold for all hostile mobs; he must never just stand there and let himself be killed. I had already fixed
> that, hadn't I, were witches left out?"

Answer: yes. cell1 left the witch out, not by its kind but by how it attacks: its potions name no one.

## 1. The case

tobycm10's run 12 (`vb-tobycm10-12-toby`, the line `8c79cd7b`), 94.3 min: "Toby was killed by Witch using magic" at
(-663.5, 62, -60.3). Night, full iron, a shield, an iron sword, 8 cooked beef, food 17. Read from the trace and from the run's
recording (ServerReplay, 88 MB; the recording's time is the trace's minus 0.607 s; the effects, the witch's health in its
metadata and the splash's world events read from the packets).

| Recording (s) | What happened |
| --- | --- |
| 5632.3 | `go_below`: "a witch 10.6 blocks away in sight ... at night at the surface: below, out of its sight" |
| 5632 to 5637 | dug 3 down at (-664, 65, -61) to (-664, 62, -61); the witch came down after the bot into its cell. goBelow ends "but a witch came down after it: fought there, then the roof" (`nightBelow.ts`): words only, the reflexes are meant to fight it, and nothing does |
| 5637.7, 5638.7 | the witch reaction's after-flight (`flee`) stands still twice: "a leg away: 0.0 in 1.0 s, witch 0.3 off"; its walls: "walled in already" |
| 5638.11 | the witch's first throw: poison (741 ticks) |
| 5638.95 | the walls set a block of cobbled deepslate over the head (-664, 64, -61): "walled in where it stood (1 blocks placed)" |
| 5639.06 | the first poison tick: magic, no cause, 18.1 to 17.1 |
| 5639.6 | the low-health flight: "health 17/20 with witch 0.4 blocks away" (the poison to come counted as lost). The recording's blocks at that moment: the four sides at the feet (y 62) and the head (y 63) and the roof (y 64) solid |
| 5640.1, 5641.1 | it stands still twice ("witch 0.4 off"); the pillar: none; the walls: "1 to place, south" |
| 5641.06 | Weakness I for 90 s (a direct hit of the second throw) |
| 5642.3 to 5659.1 | the walls' hold strikes the witch: 26 swings in 16.8 s, about 25 landed (the sword's uses), each a blow of 2 (iron sword 6, Weakness I minus 4). The witch drinks healing seven times (+4 each) and ends at 10.25 of 26 |
| 5639.1 to 5659.1 | sixteen poison ticks of 1, 18.1 to 1.1, no healing at food 17 |
| 5659.06 | a harming splash: 1.1 to 0 |

The death record: "hit 16 times standing still (of 16 hits in the flight)".

## 2. The cause (confirmed)

The parent session's reading was that the bot never struck the witch. It did: 26 times, from 5642.3, weakened. The gap is
earlier, and it is cell1's.

cell1 (`ownCell.ts`, `docs/phases/cell1.md`) fights a hostile mob that attacks the bot in its own cell where the flight is not
possible: at the flight's start already, and every 100 ms of it, where walls stand round the bot (`fleeOrCellFoe`), else at the
flight's end (`ownCellFight`). "Attacks the bot" was a hit of the mob's own within 30 s that the server named
(`attacksTheBot`, from `threats.ts` `recentHits`). The witch is a fought kind and stood in the bot's cell, with walls round it,
from 5637 on. But a witch's potions name no one:

- the poison's ticks are `magic` damage with no cause (`damage_event` cause 0), all sixteen in the trace;
- the poison, the weakness and the slowness it gives come as an effect packet, not a hurt;
- only a harming splash names the witch (`indirect_magic` with the thrower). Here that was the last one.

So `recentHits` held nothing of the witch, `ownCellFoe` found no attacker, and both flights ran: the go_below's after-flight and
the low-health one, each standing still twice beside the witch. With the witch counted as the attacker, the after-flight is cut
at 5638.2, 0.1 s after the poison, and the fight begins there. That is 2.9 s of blows of 6 before the weakness at 5641.06.
A hurt witch drinks (5 % a tick while below its health), and while it drinks it throws nothing.

The witch's own reaction did not answer either. It acts only where the bot is not walled (`!sealedAround`), and go_below ends
with the plain flight.

## 3. The change

- **`unnamedHarm.ts`** (new). It watches the bot's harms that name no one, from `body.ts` beside `trackAttackers`, and keeps
  the time of the latest per bot (forgotten at a death):
  - a hurt of the effect kinds with no cause (`magic` 27, `indirect_magic` 23, `wither` 48: the ids of the 1.21.11 registry,
    as `src/eval/hits.ts` has them; a unit test holds the two together);
  - a harmful effect gained (Poison, Weakness, Slowness, Wither).

  `unnamedHarmAgo(bot)` gives how long ago the latest was.
- **`ownCell.ts`** `attacksTheBot`. As well as the named hit within 30 s, a kind of `HARMS_UNNAMED` attacks the bot when such a
  harm came within `UNNAMED_WITHIN_MS` (5 s). The kinds are the witch, cave spider, bogged and wither skeleton. The window is
  short because poison ticks every 1.25 s, Wither I every 2 s, and a splash acts at once; a harm from before the mob stood
  there is not its own. The caller asks only of a mob in the bot's own cell, so a witch outside the cell is not fought by this
  rule. Of several mobs, one with a named hit still goes first.
- **`reflexes.ts`**:
  - `cellMobsOf` passes `unnamedAgo`.
  - The witch's `go_below` ends its after-flight with cell1's two steps, as the low-health flight does: `fleeOrCellFoe` around
    the flight, then `ownCellFight`.
  - `ownCellFight` takes `lock: null` for a flight under no cave lock. Only the walls round the bot count there; "held" is
    asked only with a lock.
- **Knob**: `unnamedHarmKnobs.on`; `WITCH1=off` gives the line. With it off, an unnamed harm counts for no mob, and go_below's
  after-flight is the plain flight, as before.

Unchanged:
- The narrowing. A mob that never harms the bot is not fought. A zombie held in the cell is not fought for a poison from
  elsewhere, because it is no kind of `HARMS_UNNAMED`.
- The kinds held back: warden, iron golem, dragon, small magma cube (`kindFoughtInCell`).
- The spared kinds (`spareCell.ts`).

### Other cases of the same gap

I looked for hostile harm that names no one and that the same code would answer:

- **The witch** is the only kind whose whole attack can go unnamed for longer than the 30 s window. Its splashes give poison,
  weakness and slowness; only harming names it.
- **Cave spider, bogged, wither skeleton.** Their poison or wither ticks are unnamed, but each comes after a named hit (a bite,
  an arrow, a blow). The effects are shorter than 30 s (the cave spider's poison 7 s on normal and 15 s on hard, none on easy;
  the bogged's arrow a few seconds; Wither 10 s), so the named hit already covers them. They are listed so that the rule reads
  by the harm and not by the witch alone. In practice the fix changes nothing for them.
- **Named, so not this gap**: the evoker's fangs and the guardian's beam (`indirect_magic` with the owner), a blaze's fireball
  (its burning after the hit is `on_fire` with no cause, after a named hit), a shulker's bullet, a creeper's blast, a breeze's
  charge, a drowned's trident.
- **Not fought anyway**: the dragon's breath and the warden's boom.

## 4. Tests

- `witch1.test.ts` (unit tests, 8):
  - the knob's default;
  - the type ids against `DAMAGE_TYPES`;
  - `unnamedHurt`;
  - `attacksTheBot` for the run's witch: the knob, the window, null;
  - only the kinds of `HARMS_UNNAMED`;
  - `ownCellFoe` in the run's case: walled → the witch; knob off, no flight's end, the witch above the cell, or a calm zombie
    with poison → none;
  - a named zombie before the witch;
  - the watcher on a fake bot: damage events, effects, a death.

  `cell1.test.ts` (11) passes unchanged.
- `witch1.itest.ts` (server test, `npm run test:file -- src/body/witch1.itest.ts`). In the arena in the sky:
  - The place: cobbled deepslate three thick round a hole one wide, the bot on its floor; night, easy.
  - The bot: full iron with a shield, an iron sword in the hand, an iron pickaxe, 8 cooked beef, 32 cobbled deepslate; health
    17, food 17.
  - A witch with its AI is summoned into the bot's cell.
  - The run's first two throws are given by command in their order and spacing: poison for 37 s (the run's 741 ticks) at
    once, then Weakness I for 90 s 2.95 s later.
  - Then the reflexes are started, and the rep is measured for 45 s from the poison.

  So the drill begins where the run's bot was: in a flight, with the witch in its cell and an unnamed harm just taken. The
  poison counted as lost puts the low-health line over 17, and that branch comes before the defend in the tick. The witch
  then throws its own potions (poisoned and weakened, that is harming, which names it) and drinks when hurt.

  Cases:
  - `run`: the run's cell, two deep with a block over the head.
  - `shaft`: three deep, open above.
  - `rim`: the shaft with the witch on its rim, out of the bot's cell, the run's potions, knob on. Asserted: no fight of the
    own cell.
  - `idle` (not in the default list): the run's cell with no potion, the bot in no reaction.

  The arms are line (`unnamedHarmKnobs.on` off) and fix, 2 reps each; only the fix asserts.

## 5. Measurements

Test server 1, 2026-12-16, 6 minutes, beside one local whole run (pressure 1). `npm run test:file -- src/body/witch1.itest.ts`:
9 of 9 pass.

| Case, arm | Rep | Dead | Lowest | Own-cell fight began | First blow at the witch | Witch dead |
| --- | --- | --- | --- | --- | --- | --- |
| run, line | 1 | at 15.4 s | 0 | 6.5 s, health 5.5 (after the first harming, which names it) | 5.5 s | no |
| run, line | 2 | at 12.1 s | 0 | 3.2 s, health 11 (the same) | 4.7 s | no |
| run, fix | 1 | no | 5 | 0.3 s, health 17 | 1.8 s | 12.5 s |
| run, fix | 2 | no | 1 | 0.3 s, health 17 | 1.8 s | 11.8 s |
| shaft, line | 1 | at 12.6 s | 0 | 6.6 s, health 6 | 8.1 s | no |
| shaft, line | 2 | at 18.6 s | 0 | 6.6 s, health 6 | 8.1 s | no |
| shaft, fix | 1 | no | 4.5 | 0.3 s, health 17 | 1.8 s | 10.4 s |
| shaft, fix | 2 | no | 7 | 0.3 s, health 17 | 1.8 s | 7.2 s |

- **The line** dies 4 of 4. Its low-health flight stands in the cell beside the witch. The own-cell fight comes only when a
  harming splash names the witch (cell1's named hit), 3 to 7 s in, at health 5.5 to 11 and weakened (blows of 2). In the run
  the witch never threw harming before the end, because the walls' weakened blows kept it drinking, so there the line had not
  even that.
- **The fix** lives 4 of 4. The fight begins as the flight would (0.3 s), and its first two blows are of 6, before the
  weakness at 3 s. The witch then drinks and dies after 7.2 to 12.5 s. The lowest health of 1 is rep 2 of `run`: two harming
  splashes (3.4 s and 6.4 s) and the poison.
- **The first blow comes 1.5 s after the fight's start** in every fix rep. That is cell1's own fight (`fightInOwnCell`,
  shield and look), unchanged here. In the run's timing it leaves about two full blows before the weakness, as in the drill.
- **rim** (fix arm; the narrowing): no fight of the own cell (begun 0). The bot died at 16 s. A go_below of the night-flights
  rule, with its after-flight, stood still twice under the witch on the rim, 0.7 off and 3 blocks up, within the sword's
  reach. The walls' hold struck it 14 times from 7 s, weakened, and did not kill it. That is outside cell1's rule: the witch
  does not stand in the bot. See section 6.
- **idle** (the round's first measure, before the drill was given the run's start; the witch in the cell of a bot in no
  reaction, no potion): in all 8 reps (both cells, both arms) the defend answers at 0.3 s ("attacked by witch") and kills the
  witch in 2.9 to 3.6 s, before its first throw, with no harm taken. A witch that reaches a bot standing idle was never the
  gap: the run's bot was in go_below's flight when its witch came down.

Typecheck: passes (the working tree with the other sessions' changes).

## 6. Open

- The go_below path (the witch coming down after the bot as it digs) is not in the drill. Its after-flight gets the same two
  calls as the low-health flight, which the drill measures. Whether a witch follows into a dug shaft is chance, so the drill
  starts with the witch in the cell and the bot in the low-health flight.
- No run with a model, and none in a whole run.
- The weakness is not answered by this round. A fight that begins after a witch's weakness has landed strikes for 2 against
  its healing of 4 a drink. In the drill the fix needed 7 to 12 s for a witch it began on 3 s before the weakness. The rim
  case shows the other side: a witch within the sword's reach but out of the bot's cell (on the shaft's rim, 3 up) killed the
  weakened bot while it stood in the flight and its walls. That is no own-cell case. A follow-up could look at it (a
  weakened bot against a witch it reaches; the run carried no milk), but it is not the owner's rule of this round.
- A poison or weakness from something else (a witch outside the cell, a potion) makes a cave spider, bogged, wither skeleton or
  witch in the bot's cell count as attacking for 5 s. Each of them harms the bot when it stands there anyway.
- The flight-memory of the reflexes is not reset between the drill's reps: the rim rep began with a go_below of the
  night-flights rule ("4 flights in 1.3 min"), where the others began with the low-health flight.
