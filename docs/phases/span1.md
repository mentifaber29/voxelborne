# Round span1: a ghast on a lava bridge one block wide: faced, its fireballs hit back

On `main` after `35bc0855`. The owner's two words of 2026-12-12, after the comparison batch cmp1 (one seed, Anthropic's models
compared) lost its Haiku and its Sonnet run the same way in the Nether.

The first word: "why doesn't he actually hit the ghast balls back? at least when a ghast is right in his surroundings, so 16
blocks or so, where he hears it too, so he doesn't necessarily have to look at it, he should hit the ghast balls back, since
there's no time left to get away from an edge. for that he'd have to look at it already when it comes closer, though. and this
rule should also apply only very narrowly, when he is just building a 1-block-wide lava bridge, like here twice, but not
otherwise, since normally he can just walk on."

The second word, to the question whether a ghast farther off than 16 is in the rule (Sonnet's was 34 off): "if the ghast is
farther away than 16 and the bot is standing on a bridge, he should only hit the fireball back if he can't get away and the
ball would otherwise hit right by him; blocking doesn't help, since it flings him away anyway, in that case hitting back
defuses the situation. but if possible still just walk on, or get away if he wants to flee".

Both sharpen two rules of his and leave them standing everywhere else: 8w ("ghasts are not stood against, keep moving") and 10h
("he may hit ghast balls back, but only when there is no other way").

## 1. The two deaths

Read from the traces (`runs/cloud/cmp1-haiku/vb-cmp1-haiku-01-toby/run-01.jsonl`,
`runs/cloud/cmp1-sonnet/vb-cmp1-sonnet-01-toby/run-01.jsonl`) and the runs' ServerReplay recordings (the pieces around the deaths,
read packet by packet: the ghasts, the fireballs, the bot, the explosions with their push, the sounds and world events).

### cmp1-haiku, t 5805 to 5852 s

- `mc.findFortress` had built its bridge of cobblestone one block wide over a lava lake and a tower on it, 1x1 and 6 high, and the
  bot stood on its top, (19.4, 66, -29.5), all four sides open, the lava some 35 below, for about 20 s in the program (planning
  the next bridge).
- Ghast #18919 came up over the lake from 33 to 5 blocks in 15 s. Its cries were heard at 429.8, 435.4 and 441.2 s of the piece
  (the last from about 13 to 15 off). Nothing of it is in the trace before the shot: the program held the look round (12m's turn
  to a sound waits for a free head; findFortress's is not).
- 443.6 s: its warn (world event 1015); 444.1 s: its shot (1016) from (19.47, 63.29, -34.24), 4.7 off and 2.7 under the bot's
  feet. The fireball was made at (19.21, 65.79, -30.25), its box touching the bot's, 2 from the eyes, below them.
- 444.26 s, 3 ticks later: the explosion at (19.30, 66.38, -29.85), its push (0.04, 0.71, 0.20). In the trace: 20c4's turn to the
  shot "inside the program: its look round held", then `ghast_away` "fireball 1 blocks away ... burst in about 0.3 s ... no cell
  aside clear of fire, lava and drops: out of its sight" began with the burst. The push threw the bot off the tower's south side,
  44 down into the lava.
- A hit back here is a swing within a tick or two of the ball's making, with the weapon in hand and sneaking already. The look on
  the ball is 30 to 40 degrees down; 10h's hit back never swings further down than 20 (`MAX_DOWN`: a ball sent down bursts on the
  floor by the feet). Sent along the look at the ghast below, the ball leaves the tower's side and meets the ghast's box (section
  4's unit test reads it on the run's numbers).

### cmp1-sonnet, t 9545 to 9557 s

- A lava bridge one block wide begun from a notch in a cliff (the notch has walls west, east and north: no bridge itself), 38 over
  a lava lake. Ghast #28026, 33.8 off at about the bot's height, warned at 546.35 s of the piece and fired at 546.85.
- 547.04: the bridge's next block placed at (-1054, 64, -366); then `bridgeAcross`'s danger (its shot heard, 33 off): "bridge given
  up ... back to the shore", the sprint back 547.10 to 547.35.
- The walk (`walk_leg`'s goTo) went on by its plan: out onto the new cell (-1053.5, 65, -365.5), held at the edge (`step_held`),
  then its own jump east at 548.20 to 548.25 (velocity 0.16, 0.42, 0.12) over the open cell toward a ledge at y 66.
- 548.40, in the jump: the ball (1.55 s in flight) hit the bot, the explosion at (-1052, 65.55, -365.91), its push
  (-0.08, 0.59, 0.11): the push slowed the jump's way east and added south; with the walk's keys still held it came down beside the
  ledge and fell 37.8 into the lava.
- So the bot was not pushed off a stand: its own walk's jump took it over the open cell, the push in mid-jump made it short. The ball
  was in the air 1.55 s and came straight; a bot standing on the bridge's cell facing it would have had time to swing. Its ghast was
  33.8 off: that is what the owner's second word answers.

## 2. Why nothing did it before

- No reflex turns to a ghast before it fires (12m's turn to a sound waits for a free head; findFortress holds it), and none takes a
  sword for a fireball before one comes.
- The answers to a shot on a bridge one block wide are moves: `step_aside` (its cells keep 3 off lava: none there), `ghast_away`
  (out of its sight, or back the trail: with no time it begins as the ball bursts), 7n's and 9y's `firm_ground`, the bridge's own
  sprint back to its shore. The hit back comes last (10h's `shieldOrHitBack`, 12b's pinned, 16q's beside a program that stands),
  and then never further down than 20 degrees and never at a ball nearer the eyes than 1 (MIN_SWING).
- A program that walks (the bridge's routine, the walk's legs) is not cut for a ghast's shot (8w: the walk goes on).

## 3. The change (`src/body/ghastBridge.ts`, behind `spanKnobs.on`, `SPAN_GHAST=off` the line)

The span: `spanStand` (pure) reads the floor the body stands on (its cell under the feet, else the one under a corner of its box:
on a bridge's side the middle hangs over the gap) and calls it one block wide when two of its sides across from each other are open:
nothing solid at the feet's level or the floor's, and under it lava within 6 or a drop of 20 (nav.ts `deadlyColumn`: the gaps the
lava bridge crosses). A bridge's cells, its end and a tower's top on it are; a shore, wide ground, a walk one wide over low ground
are not. `spanOf` adds the lava bridge's routine under way (`bridgeAcross` marks it, its shore stand too).

The first word, a ghast within 16 (`spanGhastNow`): on the span, a ghast the body knows (mobKnown.ts: seen, heard with an open line,
its hit) within `SPAN_NEAR` 16, a ghast's shot heard from within 16, or a ghast's fireball seen coming from a ghast within 16. Then
`face_ghast` (reflexes.ts, before 7n's firm ground; a program cut, a walking one too): the keys let go, sneak held, the best sword or
axe in hand, the look on the ghast as it moves; each fireball that comes at the bot is hit back at once by 10h's swing. It ends when
no ghast is known within `SPAN_LEAVE` 20 for 2 s, the ghast faced is dead, or after 30 s (and starts again while one is near). It
cuts a ghast's dodge, the guard and a quiet chore under way. Neither with a mob at hand or a fight (those answers first), nor walled
in. The shield beside a reaction stays down for it (the swing), and the stand watch does not cut it (`DELIBERATE_REACTIONS`).

The second word, a ghast farther off (`spanShotNoWay`): on the span, a ghast's fireball seen coming at the bot (blastFloor.ts
`ghastShots`: its line within 2.5 of the bot's middle) and no way off its line in time. For a body standing: no stand off its line
(`OFF_LINE` 2.5) that a straight walk along the floor reaches before the burst (`wayOffTheBurst`, pure: the four sides over standing
cells, a step of one up or down, the burst's time less 0.35 s to set off, at 4.3 blocks a second). For a body on its way (a pace of
1.5 blocks a second or more: the program's walk, a dodge's, the bridge's walk back): its own walk does not go on off the line over
standing ground before the burst, at its own pace less a tick (`walkOffTheLine`, pure; a gap on its way, a jump over it as
cmp1-sonnet's, is no way). Then 10h's swing (`hit_back`, `hitBackOnSpan`), cutting the program's walk or a dodge under way. With a
way every answer is as before (the walk on, the step aside, ghast_away, the bridge's sprint back to its shore). No turn to a ghast
that far before its shot.

The hit back's two narrow options (`ghastHitBack.ts`, `hitBackFireball(..., { atOnce, downClear })`, passed only by these two):
`atOnce`, the first look for the ball before the first tick's wait, and no MIN_SWING on the first swing (a ball made 2 from the
eyes is real, not the reckoning's ghost); `downClear`, the look on the ball straight toward its ghast (no 8 degree raise), else the
raised one, and further down than MAX_DOWN, wherever the ball's way along that look meets no block within 6 (`sentOffClear`, from
its feet and its middle: the game's ray for a hurting projectile starts at its feet). Every other hit back is as before.

The lava bridge (`lavaBridge.ts` `bridgeAcross`): marked while it runs; its `back()` for a danger `spanGhastNow` answers, or a
ghast within 16 its own look sees (`nearbyEntities`, as its danger does: the drill's F once saw the ghast there 0.2 s before
`mobKnown` knew it, and sprinted back), does not sprint back along itself: it stands, sneak held and the other keys let go, up to
1.5 s for the reflexes' face_ghast to take the body; only when that does not come, back as before (`spanHold`). A danger from a
ghast farther off is fled from as before.

## 4. Tests

Unit (`src/body/span1.test.ts`, 8): the bridge's cell and end one wide, not its shore nor its rim; the body sneaking at the side
still on it; a walk one wide over low ground no span, over a drop of 20 one; cmp1-haiku's tower top with four sides open;
`wayOffTheBurst` across the bridge (a stand 3 along it, not with 1.5 of reach) and along it (none); on cmp1-haiku's numbers both
looks at its ball steeper than MAX_DOWN, the look straight at the ghast clear of the tower and meeting the ghast's box;
`walkOffTheLine` back along the bridge off a shot across it with time (not without), never along the line, never into a gap.

`src/body/choreGhast10h2.test.ts`: the bridge's end of its fixture (z9w-s3's, 10h's) is a stand one block wide, and a ball 46 off
with no stand off its line within reach: the chore now gives way to the span's hit back, whatever 10h2's and 13z's knobs (a test
of its own, `span1: ...`). 10h2's two readings there are read with `spanKnobs.on` false, as before this round.

Server (`src/body/span1.itest.ts`): a box of barrier in the test server's Nether, lava at its floor, a shore and a bridge of
cobblestone one block wide 18 over the lava; the bot on the bridge in cmp1's kit (golden helmet, iron armour, shield, iron sword),
hard, the vanilla profile; still ghasts (no AI, silent) and their fireballs by command as the game makes them (4 out of the ghast
along its look at its middle's height + 0.5, aimed at the bot's middle), their sounds by playsound. A program standing (`mc.wait`)
in A to D:
- A, cmp1-haiku: the ghast 4.7 north and 2.7 under the feet, its cries 3 s and 1.5 s before, the bot looking east along the bridge;
  its ball made where the run's was, 2 from the eyes, at a fresh shot's speed;
- B: the ghast 10 north at the bot's height, heard, the bot looking east;
- C: a ghast 29 north at the bot's height, seen (the bot turned to it): its ball 25 to fly, a stand 3 along the bridge off its line;
- D: a ghast 25 east along the bridge's line, seen: no stand off its line;
- E, cmp1-sonnet: the bridge cut after x 3212 and a ledge one higher beyond the gap; the bot walks onto the ledge (`mc.goTo`, no
  blocks carried: the walk jumps the gap), a ghast 20 off north-east, its ball (long on its way, 1 a tick) fired as the bot passes
  x 3210.6 so that it comes at the jump;
- F, the bridge's own routine: no bridge yet, a far shore 12 off, the bot at the shore's rim bridging east (`mc.bridge`); a
  ghast summoned 10 north at its height once it is 3 out, its cries; 2.5 s later its warn and its ball as B's.
Arms by turns: line (`spanKnobs.on` false) and fix. Watched 7 s: reactions, hurts, falls, deaths, the ball's nearest and last
distance, the explosion's place, the ghast hurt.

Run 2026-12-12 on a test server of its own (`SPAN1_REPS=3 SPAN1_ASSERT=1 npm run test:file -- src/body/span1.itest.ts`):
30 of 30 pass.

| Case | Line | Fix |
| --- | --- | --- |
| A, cmp1-haiku: 5 off, under the feet, heard | 3 of 3 thrown off, 25.3 to 25.9 into the lava, dead (ghast_away begun with the ball 1 off: "no swing: it never came within reach, nearest 0.9 from the eyes") | 0 falls, 0 health lost; face_ghast from 0.6 s; each ball hit back on the first swing (0.5 from the eyes), twice into its ghast (dead) |
| B: 10 off, level, heard | 3 of 3 hit back (ghast_away, "nowhere out of its sight", 10h's swing), the ghast killed | 3 of 3 hit back from face_ghast (begun at 0.6 s), the ghast killed |
| C: 29 off across the bridge, a way at first | 3 of 3 hit back at the end of ghast_away | ghast_away first (a way); at 0.8 s to the burst none left: it was cut, the hit back, 3 of 3 sent back |
| D: 25 off along the bridge | 3 of 3 hit back (16q, beside a program standing) | the same |
| E, cmp1-sonnet: the walk jumping a gap, 22 off | 3 of 3 hit in the jump, 24.5 into the lava, 13.8 to 19.2 lost in the 7 s, one dead | 0 falls; the walk cut at 0.8 s on the bridge 2 short of the gap ("its walk not off its line over standing ground within 3.2"), 3 of 3 sent back, no hurt |
| F, the bridge's routine 3 out, a ghast come 10 off (its own run, `SPAN1_CASES=F SPAN1_REPS=3`: 6 of 6 pass) | 3 of 3: "bridge given up after 3: a ghast 10 off", 3.0 blocks sprinted back along the bridge in 12 ticks; on the shore the ball hit back by 9y's firm_ground; no hurt | 3 of 3: face_ghast took the body on the bridge's end (the program cut), stood there, the ball hit back into its ghast (dead); no hurt |

In F the line came to no harm either: the drill's ball comes 2.5 s after the ghast, when the sprint back is over; a ball that
meets the sprint on the bridge was not drilled. An earlier F with two cells of bridge laid before (the routine's shore then their
end) gave the same picture, but once (fix, 1 of 3) the bridge's own danger saw the ghast 0.2 s before `mobKnown` knew it and
sprinted the 0.8 back before face_ghast came: `spanHold` holds since for a ghast within 16 the bridge's look sees too (section 3);
the F above ran with it.

No case of the fix lost health to a ball or a fall (E's 0.5 was gone before the shot, health 19.5 as the hit back began; no hurt
was recorded). In B, C and D the line already
hit back with a program standing and no way out: the change is the near ghast faced before its shot (A: the ball comes 2 from the
eyes and bursts within 3 ticks, the line's ghast_away begins as it bursts) and a walking body (E: 8w's walk on is not cut for a
shot, and the walk jumped into it).

The first run of the drill (rep 1 of A to D) had the ball's aim from its middle, not its feet as the game aims it: A's ball then
struck the bridge's edge, not the bot (line 0.6 lost, no fall). Fixed in the drill before the runs above; the fix arm sent that
ball back too.

The topic's server tests, one test server, the fix on (`npm run test:file --` with the ten files named):
`ghastSand10h` 4 of 4, `ghastPin12b` 1 of 1, `rim16q` 1 of 1, `ghastFloor9y` 4 of 4, `ghastPerch12w` 2 of 2, `ghastPier13z`
2 of 2, `lavaBridge` 10 of 10, `bridgeTip12t` 2 of 2, `ghastRim26d` 6 of 6; `ghastDeadEnd9t` 3 of 4: "search 2" took two
fireballs after `shoot_ghast` began before `ghast_away` at the dead end (old5's and 9t2's open point: the race between the first
ball seen and the bow's look, load-dependent). No reaction of this round came in that file (the dead end is no span).
The file's "search" again (`GHAST9T=search`), alone on a test server: the fix on, 1 of 2 (search 2 the same: shoot_ghast at 1.7 s
first, two balls, health 16.2 at the least) and then 3 of 3 (shoot_ghast first in two of them as well, one hit at the most); the
knob off (`SPAN_GHAST=off`), 2 of 2 (ghast_away first at 1.1 and 1.2 s: the ghast's first ball came before the bow's look). With
the fix on 5 of 7 reps of "search" pass in all, 9t2's rate (3 of 16 failing). Which comes first is the ghast's own AI's timing.
`spanStand` reads no span at the dead end's stands in the fixture (the start and the places of the first reactions), and no
reaction of this round came in any rep, so `spanGhastNow` and `spanShotNoWay` return there before anything of theirs runs.

In `ghastSand10h`'s bridge (z9w-s3's end of a bridge one block wide over the lava sea 6 below, a ghast 56 off firing every 3 s)
the span's hit back now answers each ball ("on a stand one block wide over lava ... no stand off its line"), where 10h's hit back
answered after its dodges found no way: alive, no fall, no lava in 2 of 2, as before.

## 5. Open

- No run with a model has it yet: whether a run's bot meets a ghast on a bridge one wide again, and what the reflex does there,
  is not seen. cmp1-haiku's and cmp1-sonnet's places are rebuilt in a box of barrier, not laid from the runs' worlds; the ghasts
  are still (no AI) and their balls made by command where and as the game makes them.
- A ghast that moves while faced, two ghasts at once, a ghast above the bot, and a ghast within 16 that the body does not know
  (unheard, unseen) were not drilled. A ghast not known is not faced: its first ball is the second word's (hit back only without
  a way).
- `wayOffTheBurst` looks straight along the four sides only; a stand off the line round a corner of the bridge is not counted,
  so the hit back may come where a walk would have done. `walkOffTheLine` takes the walk's present direction and pace for the
  rest of the way: a path that turns off the line after a bend is not read, and a walk that would have reached the far side of a
  gap by a jump is no way by design.
- The stand watch, the standstill watch and the reflexes' other answers were not drilled against a long face_ghast (up to 30 s;
  again while a ghast is within 16).
- The lava bridge's hold (`spanHold`, 1.5 s) was drilled in case F only; a bridge begun from a notch (cmp1-sonnet's: walls on
  three sides of the stand) is not a span for `spanStand` until the body is out on the first cell.
