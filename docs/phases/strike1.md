# Round strike1: no fight goes seconds without a blow at a zombie in reach

On main at `fb57958a` (keep1b), in the main checkout. The owner asked on 2026-12-13 (translated): "check 1 and 2 again by
reproducing them, and fix them". Item 2 of `runs/cloud/tobycm1.deaths.md` is this round; item 1 is head1. The test servers were
made by `npm run test:file` for each run and removed afterwards. The logs (`strike1-*.log` and `.lines`) and the readers of the
recordings (`r56ray.cjs`, `r56raw.cjs`) stay in the session's scratchpad and are not committed.

In short:

- **The case**: two deaths of batch tobycm1 (code `23a2a30e`), each a fight in which the bot struck nothing for seconds with a
  zombie in reach. Their traces showed only the bot's own hurts. The recordings (ServerReplay, the bot's view) show the rest.
  - **Run 25**, 1349.2 s. A one-wide passage in a cave; the model's program `mc.pillar(20)`. The defend took over 106 ms into
    the program ("zombie 3.3 blocks away"). For its 5.5 s the zombie stood 0.6 off and struck every second, 20 to 8. The bot
    struck nothing, with its look at yaw 0, pitch -72.75 (steeply up) all the time. The recording shows what the look was on:
    a dig of the cell over the head (block_break_animation by the bot, its stages rising), a swing every 0.35 s, and the stone
    sword in hand since the defend's `ready()`. It was stone dug by hand: 7.5 s. The dig ended with the defend. fight_close
    struck at once, but too late.
  - **Run 56**, 2989 to 3004 s. The defend's shield fight was at zombie #9267 east of the bot. It struck it three times by
    1190.6 s (replay time). Then the second zombie, #9268, came between them. From 1191.0 s its box held the bot's eyes (the ray
    from the eyes entered it at 0.00) or stood first on the look. 9.5 s passed with the shield up and no blow. The one blow, at
    1200.14 s, came in the tick in which #9268 had stepped so far aside that the look met #9267 first (0.48 against 0.71). The
    health went from 16.5 to 9, fight_close came too late, and the bot died.
- **The causes**:
  - **Run 25**: a stop that was lost. The pickaxe had been in the hand since the mine at 1318.9 s (the trace's last `held`
    is slot 5), so `mine`'s dig of the cap asked no equip. Its look was turning up when the takeover's abort came, and guarded's
    cancel called `bot.stopDigging()`. 8b's hook in vanilla.ts marks a dig whose look still turns as stopped, so it is never
    begun. But mineflayer's dig puts a stop of its own on the bot at each start (`bot.stopDigging = ...`, and a no-op once that
    dig is stopped), and the hook was a plain property. So it was gone after the bot's first dig. From then on, a stop asked
    while a dig turned reached only mineflayer's no-op. The dig began once its look was there, a few ticks after the abort, with
    the defend's sword in the hand (slot 1 at 1349.309 s): 7.5 s of stone by hand. Through the defend, dig1's watch (`digWatch.ts`)
    set the look on the cell over the head every tick. Its tick handler was added after the fight keep's, so its forced look won
    each tick's packet. xh2's gate (`fightLook.ts hitAllowed`) held every hit, because the look the server had was not on the
    zombie. The call of `mc.pillar` ended with the abort: its end in the trace (1349.524 s) is written 250 ms after it
    (`CALL_END_HOLD_MS` in `src/overlay/recorder.ts`), and the defend began to wait for the hand 32 ms before its start at
    1349.306 s.

    A second way in, found in the drills: when the abort comes while `mine` awaits the pickaxe's equip, `bot.dig` is called
    after it, and guarded (`context.ts`) threw at once for the aborted context without calling the operation's `cancel`. So that
    dig was never asked to stop at all.
  - **Run 56**: xh2's gate against 28a2's rule. 28a2 (`neutralSwing.ts`) gives a blow to the first entity the crosshair meets
    if that entity is hostile to the bot, as the game's pick does. The pick takes an entity whose box holds the eyes at distance
    0. For nm1's net, 28a2 counts every pickable entity as in the way of the target
    (`crosshairBlocked`). xh2 came later. Its gate asks that net whether the look the server has meets the target first, so a
    hostile zombie in front held every hit at the one behind it. The blow never reached vanilla.ts's hit, which would have given
    it to the zombie in front.
- **The changes**:
  - `digStop.ts keepDigStop`, used by vanilla.ts for 8b's hook: `bot.stopDigging` is an accessor that stays the hook, and what
    mineflayer sets there is kept as the stop the hook calls after marking the turning digs. Between a dig's look and its start
    packet only microtasks run (mineflayer's forced look returns at once), so no stop can fall between them. Knob
    `digStopKnobs.kept` (`STRIKE1_STOP=off`: the line, the hook gone at the first dig).
  - `context.ts guarded`: with the context aborted already, the operation's `cancel` is called before the throw, as it would
    have been had the abort come a moment later. Knob `guardedKnobs.cancelAtEntry` (`STRIKE1_ENTRY=off`: the line). About 67
    callers pass a `cancel`; it stops what the call started (28 of them `bot.stopDigging()`, the walks' stop, eat's
    `deactivateItem`, a furnace's or chest's give-up, the portal's stop).
  - `fightLook.ts hostileBefore`: a look the server has that meets a hostile mob first passes the gate's first check (counted as
    `front`), with no block before that mob, on its way to the target's box within reach, or with the mob's box round the eyes.
    The settling over the watchers' ticks still holds the hit, as before. vanilla.ts's hit then gives the blow to that mob, as
    28a2 does. A peaceful mob, a player or a thing in front holds the hit as before. With 28a2's rule off, none passes. Knob
    `fightLookKnobs.front` (`STRIKE1_FRONT=off`: the line, xh2 as committed).
  - The trace (`strikeLog.ts`, record `strike`, written by the eval runner). A fight's spell per target ends 3 s after its last
    swing or held hit, or at a death, and writes one line: its swings, the blows that went to another (28a2), the hits held
    (`off`, `unsettled`), and the longest run held with what the look the server had met then. A run of held hits that reaches
    2 s is said at once in a `held` line, so a death in it still leaves the cause. The words name the look in the game's degrees,
    the mob or block it met first, and a dig still going on. vanilla.ts's hit counts the swings (`noteSwing`), and the gate counts
    the held hits (`noteHeld`). This goes to the trace only.

## Model-facing text

None changed. The `strike` records are the trace's only, and the reflexes' words and the events are as before.

## Tests

- `src/body/strike1.test.ts` (new, 5 tests):
  - the kept stop: mineflayer's stop put on the bot at a dig's start and its no-op after it, with the hook called before each
    while the knob is on, and lost at the first dig with it off;
  - guarded with the context aborted at entry: `cancel` called with the knob on and not with it off; an abort that comes later
    cancels in both;
  - run 56's geometry (the near zombie's box round the eyes, the far one the target): `hostileBefore` names the near one, and the
    gate counts `front` and then holds the hit for the settling; with the knob off it is held `off`. A near zombie on the look but
    not round the eyes passes too, and a look past both does not;
  - a cow in front gives none, and 28a2's rule off gives none;
  - the strike lines: a `held` line once a run of held hits reaches 2 s, and the spell's line at a death with its swings and the
    blows that went to another.
- `src/body/fightLook.test.ts`, `lateWindow9t2.test.ts`, `digWatch.test.ts`, `neutralSwing.test.ts`, `suffocation.test.ts` and the
  unit tests that load vanilla.ts (11 files): 100 of 100 with the change.
- `src/body/strike1.itest.ts` (new). It runs in a tunnel one wide and two high in a stone mass in the sky, the bot unhurt
  (Resistance V), and plain zombies. Three arms: the line (the round's knobs off), "stop" (the kept stop and the gate's front
  on, guarded's entry off) and the fix (all on). The first blow is counted from the defend's start, and the longest stretch with
  no blow while the zombie lived. The dig counted is the bot's dig going later than 0.3 s into the defend. In "turn" the bot digs
  one block of the wall before each rep, as a bot of a run has dug before. In a first run of that drill without it (a process
  whose bot had never begun a dig), mineflayer had put no stop of its own on the bot yet, the hook still held, and the line struck
  at 0.26 s with no dig, as the fix did:

  | Drill (run) | Line | Stop only | Fix |
  | --- | --- | --- | --- |
  | turn (25: the pickaxe in hand, the takeover while the dig's look turns and guarded waits) | 3 of 3: the cap dug through the defend (150 ticks), first blow at 7.9 s, the zombie alive at 10 s; the gate held 151 and 152 hits `off`, "meets stone at (8900, 103, 8620) first, a dig of stone ... going on" | 3 of 3: no dig, first blow at 0.25 s, 5 blows, the zombie dead at 2.9 s | 3 of 3: no dig, first blow at 0.31 s, the zombie dead at 3.0 s |
  | entry (25's second way: the takeover in the pickaxe's equip, before guarded) | 2 of 2: the cap dug through the defend (150 ticks, stone with the sword), first blow at 7.9 s or one swing at 0 s and then none for 8.1 s | 2 of 2 the same (7.9 s; 8.1 s) | 2 of 2: no dig, first blow at 0.26 s, 5 blows within 2.9 s and the zombie dead |
  | front, shield fight (56) | 2 of 2: no blow in 10 s, 74 and 77 hits held `off`, "meets zombie #65 (hostile) 0.14 off first" | (not run: the same knob as the fix) | 2 of 2: first blow at 0.31 and 0.25 s, the longest stretch with none 1.03 and 0.87 s, the far zombie killed in 6.1 and 6.2 s; 4 and 5 blows went to the near one |
  | front, the fight with no shield (56) | 2 of 2: no blow in 10 s, 196 and 197 held `off` | (not run) | 2 of 2: first blow at 0 s, longest stretch 1.62 s, killed in 6.3 and 5.6 s |

  An earlier run of the front drill (before the zombies were told apart by their new ids) gave the same: the line 3 of 4 with no
  blow in 10 s (one fight with no shield struck when the near zombie stepped aside), the fix 4 of 4 with the first blow within
  0.5 s.
- `npm run typecheck`: clean in the shared checkout and on HEAD (aac05937) with head1's and strike1's files. `npm test` on that
  HEAD with the two rounds' files: 5,868 of 5,878 passed, 4 skipped. The 6 that failed fail on HEAD without them too (10z, 28c3
  and 28c4's timing, three of the supervisor's on Windows paths). In the shared checkout, with other sessions' work not
  committed yet, 26 failed: most of them at loading, because a new import of `wallBlocks.ts` in `clutchDrop.ts` closes a cycle
  with `pillar.ts` ("Cannot access 'PILLAR_BLOCKS' before initialization"). That is not this round's work.

## Not tested, open points

- No run with a model. The drills call the defend's takeover at a chosen moment; the run's own timing (106 ms into the program)
  was not replayed.
- A peaceful mob, a player or an item frame on the look before the target still holds every hit, as xh2 does. If the keep's look
  cannot get past it (a cow in a one-wide passage between the bot and a zombie), no blow goes out. That is not this case and was
  not built.
- dig1's watch and the fight keep both force the look each tick, and the later handler wins the tick's packet. Nothing stops a dig
  that is begun on purpose while a fight's keep runs; this round only keeps a dig that was asked to stop from beginning.
- guarded's change reaches all of its callers that pass a `cancel` (about 67). Each stops only what its call started. None was
  measured apart but the dig's.
- In run 56's trace the hurts at 3001 to 3004 s are missing although the health fell; not looked into.
- The `strike` line is new in the trace; no reader of the traces uses it yet.
