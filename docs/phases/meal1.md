# meal1: no meal of the body begun that its own cut ends at once (endermen "overlooked" in the pearl hunt)

Round of 2026-12-16, from the owner's question after watching the recording of tobycm9's run 13 (the batch's run that killed the
dragon). On `main` at e19ce27a, in the shared checkout beside another session's work on the End entry (tower1). No commit of
anything but this round's files and hunks.

The owner's words (German, 2026-12-16): in the pearl hunt the bot often seems not to see an enderman; it sometimes stands right in
front of one, really in its field of view one block off, or one walks past it, which it should see too, and it does not react at
all; it only looks round and looks for endermen far off in the forest and looks at those. Analyse why it does not attack near
endermen, or why it does not see endermen that walk past it in its field of view (perhaps an enderman counts as seen only when
its eyes have a direct line to the bot?), and fix clear faults, made robust by tests and checked in the game.

Files: `src/body/mealStart.ts` (new: `mealStartKnobs`, `mealStartHeld`), `src/body/reflexes.ts` (the meal's start reads the cut's
reach: `reachHold`, `mealReachCut`), the unit tests `src/body/meal1.test.ts` (new), the server test `src/body/meal1.itest.ts`
(new), this record, the roadmap's entry, a line in AGENTS.md.

## 1. Where the data is

- Trace `runs/cloud/tobycm9/vb-tobycm9-13-toby/run-01.jsonl`; times below are its `t` in seconds. The hunt (`mc.pearlHunt`) ran
  from 4615 to 6491 s and ended "pearls 14 of 14".
- The recording's pieces 3 (`2026-12-15--<time>`, trace + 3600.693 s) and 4 (`2026-12-15--<time>`, trace + 5400.741 s):
  every entity's position, look and metadata (an enderman's health, its "creepy" flag), the bot's position and look every tick,
  the sounds, the damage events, the blocks.
- The hunt's judge (`pearlHunt.ts judge`, `endermen.ts judgeEndermenWhy`, sight by `endermanSeen`) was run again offline every
  0.25 s over both pieces with the world, the bot and the endermen as the recording has them: once with the look as the bot had
  it, once with the look turned to each calm enderman within 12 that was not in view (what a turn would have changed).

## 2. What the owner saw, case by case

### 2.1 "Right in front of one, it does not react": the meal in the hunt's fights

The hunt's fights with an angry enderman at hand (`huntEnderman`, `fightOne`, the body's activity marked fighting) went on while
the reflexes' meal (6a) began again and again. The meal's start read hungry (health under 20 and the bar at 16 to 17: no healing
under 18), no mob's hit within `MEAL_AFTER_HIT_MS` (an enderman's blows on the shield are no hits) and the hand not locked. Its cut
(`mealCut`) reads a known hostile in the sword's reach and ended each one at the next tick.

| enderman | meals begun at it (trace s) | how they ended | the weak blows after the swap (recording: its health) |
| --- | --- | --- | --- |
| #15046 | 5053.79, 5054.29 | cut "in reach" (0.6), cut "hit by enderman" | 12.0 to 10.8 at 5054.54 |
| #15228 | 5274.65, 5275.15 | cut "in reach" (2.0), cut "hit by enderman" | 16.0 to 14.8 at 5275.84 |
| #18631 | 7 from 6066.20 to 6071.97 | 6 cut "in reach" (0.6 to 2.8), 1 "hit by enderman" | 38.0 to 36.8, 18.8 to 17.6, 17.6 to 16.4 (6067.49, 6071.14, 6073.19) |
| one at 3.0 | 6474.75, 6475.26, 6475.76 | cut "in reach" (3.0); the fourth at 6476.26 eaten, the enderman out of reach | |

Of the hunt's 27 meals 14 were begun at an angry enderman at hand and none of them was eaten: 11 cut "in reach", 3 by the
enderman's blow, which came through while the meal held the shield down. Each meal put the sweet berries in the hand; the fight
put the iron sword back, and the game starts the attack's charge anew at a change of the held item: the blow after a swap did 1.2
of the sword's 6. So the owner saw the bot in front of the enderman with the berries in its hand, its shield down, its blows weak;
#18631 had 7 meals in 7 s. In the 54 whole runs of tobycm8 and tobycm9 on this machine 130 meals were cut "in reach" (112 by an
enderman, up to 27 in one run) and 7 more by a mob's blow within 1.5 s after such a cut, of 1216 meals begun.

This is a clear fault and the round's change (section 3).

### 2.2 The three fights the trace calls lost were kills

The hunt's record (`EW`) says killed false for #15046, #15228 and #18631, and the model's line for #15228 says "not killed". The
recording has each one's health falling by about 6 a blow to 0 and its death: #15046 died at 5056.49 (the program was cut by
heal_up at 5057.58), #15228 at 5278.89 (the hunt stopped at 5281.18 for "wither_skeleton in sight 60 blocks away"), #18631 at
6076.14 (heal_up at 6076.28). The strike spells were 8, 8 and 9 swings. In `huntEnderman` a fight that `whileSafe` stops or a cut
context leaves `fought` undefined, so `killed` is false although `deathOf` says it died. The hunt loop's own count of the dead
reads `deathOf` and is right, and no enderman was skipped for it: only the words are wrong. Not changed here (section 5).

### 2.3 Calm endermen near the bot outside fights

Every calm enderman within 4 blocks of the bot outside a fight, and why the hunt did not take it:

| enderman | when (trace s) | nearest | why not taken |
| --- | --- | --- | --- |
| #14796 | 5398 to 5400 | 2.4 | in view about 1 s; refused "a narrow place: a drop of 20 or more (or onto lava) beside the feet" (10l) |
| #18191 | 6317 to 6319 | 2.2 | in view 1.25 s; refused, a narrow place (10l) |
| #18857 | 6270 to 6273 | 1.1 | beside the bot, out of its view (11v: a calm one counts only in front) |
| #14423, #17522 | 5909 to 5940 | 3.5 | beside or 4 below; mostly no line of sight, else "a group: another enderman by each" (5f) |
| #18857 | 6425.7 | 3.1 | beside the bot, out of its view |

The narrow place was checked in the recording's blocks: at 6265 the cells north of the bot's (12..15, -159) and (11..15, -160)
are air down to lava 3 below its feet. The owner's rule (10l) refuses a fight there, rightly.

### 2.4 The one that walked past

#18857, 6256 to 6272: the bot stood at (12.7, 34, -157.5) with its look fixed (yaw 181) for 10.5 s while a walk planned (the hunt's
walks have no look round before their first step; `stagedGoto` thinks up to 10 s). The enderman came from 8.2 to 1.1 to 1.7
blocks: in sight, its eyes in line, in the sword's reach, out of the view frustum. The bot heard it (its ambient sound at 8.2 and
7.3, steps at 8.2, 7.3, 5.5, 4.0 and 2.5). Turned to it, the judge would still have refused it: the same narrow place (lava 3
below beside the feet).

### 2.5 "It looks round and stares at endermen far off"

The look round (`sweepHorizon`) stops at the first lone enderman seen, near or far: 37, 47 and 63 blocks off in this run, because
the near ones were hidden by the ground, stood in a group (5f) or at a narrow place (10l). The pair #14423 and #17522 (5909 to 5940,
3.5 to 5.7 blocks, 4 below the bot) is the plainest case: no line or "a group", and the hunt walked off toward one 63 blocks away.
These are the owner's rules and the eyes' rules as built.

### 2.6 The question about the eyes

A calm enderman counts as seen when the line from the bot's eyes reaches its eyes (2.55 up) or the bot has it in reach, and it
stands in the view frustum (11v). An enderman that walks past beside or behind the bot is not in front, so it is not seen, and
the hunt never turns toward one heard: 12m's turn toward a sound leaves endermen out (`NOT_TURNED_TO`: an enderman's look is
11v's). Over every calm enderman heard within 12 and not in view, outside fights, a turn toward it would have changed the hunt's
choice once in about 15 episodes (#18857 at 6425.45, "TAKE at 3.1"; it was killed later all the same). The rest stay without a
line (the ground), in a group or at a narrow place. Not a clear fault in this run; not changed (section 5).

### 2.7 What the bot had in view, and what the judge said (the owner's second question)

The owner, after the first answer: even in its looks round the bot turned and often saw endermen and never reacted; it should
see them and not only hear them, and even hearing did not work when one stood right in front of it. The hunt's whole time in
`mc.pearlHunt` outside its fights (4615 to 6492 s) was replayed again every 0.25 s with every enderman within 96 and the judge
(`sightReplay5.mts`):

- Calm endermen within 16: 319 enderman-seconds. Counted as seen 15 s (5 %); in view with the eyes hidden 2 s (1 %); in front of
  the bot but behind blocks (stems, wart blocks, the ground) 85 s (27 %); a line to it but beside or behind the bot, out of the
  view's 102 degrees 61 s (19 %); neither in front nor any line 155 s (49 %). Within 8 the same picture (seen 7 %, beside or
  behind with a line 23 %).
- Every moment a calm enderman within 64 was in view (in front, a line to it): 258 samples, 64.5 s (35 of them, 9 s, in looks
  round). The judge took one in 17 (the hunt went for it). It refused in the rest: "a group: another enderman by each" 106
  (41 %), "a narrow place" 62 (24 %: lava or a drop of 20 beside the feet 46, at an edge 16), not counted (the eyes hidden) 32
  (12 %), "hurt N s ago" 21 (8 %: the safety rule's 10 s after a hurt, `tidy.ts`), "lava near" 16 (6 %), an angry one about 5.
- In 60 of the group rule's 149 refusals (candidate and sample) every other enderman within 8 of the one seen was hidden from the
  bot (no line to any part of it): `endermenInSight` counts every enderman the client knows of for the crowd, seen or not. 14
  such cases, 0.25 to 5.25 s each: #18857 at 14 blocks for 5.25 s (6181.5 to 6186.5, #18191 3 blocks from it, hidden) and at 9.9
  (6256.5), #17522 at 5.4 (5934.5, #14423 0.8 from it), #18191 at 10.7 to 13.6 (6315, 6333).
- The judge's would-be takes (47 episodes): 23 were taken; 16 came while the hunt fought another enderman; 7 lasted 0.25 to 0.75
  s during the walks to a forest floor not walked yet (17 to 59 blocks off), between the walk's looks.
- Hearing: nothing of the body turns toward an enderman heard (12m's turn leaves endermen out, `NOT_TURNED_TO`; the hunt has no
  ear), by 11v's design.

So the bot did see endermen (the owner's view in ReplayMod may also be wider than the game's default of 70 degrees, which the
sight rules use), and the hunt's rules refused them: the group rule (5f), the narrow place (10l), the safety rule after a hurt and
the lava rules. Whether the group rule should count only the endermen the bot sees or knows of (a player's knowledge) is the
owner's decision, not changed here.

## 3. The change

`mealStart.ts` (`mealStartKnobs.reach`, `MEAL1=off`: the line): the body's meal does not begin while a hostile the bot knows of is
in the sword's reach, read as the meal's cut reads it. `reflexes.ts`: the cut's last reading is now `mealReachCut` (the same mobs,
the same ones let be, the same reach; the cut's words unchanged), and the meal's start (`reachHold`, through `mealStartHeld`) is
held by it, in the meal's own condition and in 27d's reading of a needed meal before a turn. Nothing begins in the meal's place:
the tick goes on past it as it did at the next tick after a cut, so the fight (the program's, or the reflexes' own) keeps the
sword in the hand and the shield as the fight holds it. A meal wanted while a hostile is at hand began and was cut within a tick
before: the meal itself is not lost, only the swap and the lowered shield.

## 4. Tests and measurements

- `src/body/meal1.test.ts`: the decision (a wanted meal held while a hostile is in reach; not wanted or the knob off, the reach is
  not read), and the reflexes' tick in a scene as the run's: the hunt's fight (activity fighting), an enderman the bot struck 1.5
  in front, health 17 and the bar at 16. The line begins the meal, the fix begins none; out of reach (5.5) and with a calm
  enderman at hand the fix begins the meal as before.
- `src/body/meal1.itest.ts` on a test server (`npm run test:file -- src/body/meal1.itest.ts`, test server 2, 2026-12-16): the sky
  arena at midnight, run 13's kit (iron armour, an iron sword, the shield, sweet berries), health 17 and the bar at 16, one
  enderman 1.6 in front held still and made angry at the bot, the reflexes on, the fight as the hunt fights it (the body's
  activity marked fighting, `killEnderman`: the hunt's `fightOne` under `whileSafe`). A first try with the program
  `mc.attack(<id>)` had the defend reflex take the body over at the enderman's first swing in both arms (no activity marked
  fighting there), so the drill runs the fight as the hunt does. Four reps an arm, the arms' order turned every other rep:

  | arm | meals begun | cut "in reach" | eaten | the bot's blows | weak (1.2 to 1.3) | killed after |
  | --- | --- | --- | --- | --- | --- | --- |
  | line (`MEAL1=off`) | 53, 52, 53, 52 | 52, 51, 52, 51 | 0, 0, 1, 0 | 32, 32, 33, 32 | all | 26.4, 25.8, 26.4, 25.9 s |
  | fix | 1, 1, 1, 1 (after the kill) | 0 | 1, 0, 1, 0 (the rep ended first) | 7 each (six of 6, the last 3) | none | 7.0, 7.1, 7.1, 7.1 s |

  The line's drill is run 13's churn at every tick the hand was free: a meal begun, cut at the next tick, the sword back and its
  charge started anew, so every blow struck at 1.2; the enderman took 33 blows and 26 s instead of 7 and 7 s. The enderman of the
  drill hurt the bot in neither arm (health 17 throughout; its swings, if any, on the shield): the run's three blows through the
  lowered shield are not measured here.
- The meal topic's server tests with the round on (`npm run test:file -- src/body/soundMeal27d.itest.ts
  src/body/wallMeal27c.itest.ts src/body/smallCubeMeal17i2.itest.ts`, 2026-12-16): all three pass. 27d (the walls' last minute,
  two blazes heard and not seen): the fix's meal at +3.1 s with health 8.6 as before. 27c (the walls' meals after the last shield):
  passes. 17i2 (one or two small magma cubes about the bot at health 12): the fix arm eats 1 to 4 meals a rep and swats with the
  sword, no meal cut; a small cube does not stand in the sword's reach long enough to hold a meal for good.
- One eval run with the real model (`npm run eval -- -s e1-ender-pearls -a brain`, 2026-12-16, test server 2, the open
  profile): success, 4 of 4 pearls in 208 s, no death, 3 model calls. The bot was never hungry (health and bar full), so no
  meal was wanted and the round's hold did not act: the run shows the hunt as before, not the fix. Its trace has the misreport of
  section 5 once more: "the enderman 16 blocks away not killed in 14.9 s: stopped: magma_cube in sight ...; pearls 3 (+1)".
- `npm run typecheck`: clean. `npm test` (6148 tests, with the drill running beside it on the same machine): 8 failed, none of
  this round's. Three supervisor tests fail on macOS with Windows paths whatever the change (`boxControl.test.ts`,
  `programs.test.ts`, `supervisor.test.ts`: `C:\checkout`, `system32\taskkill.exe`; run alone, the same three). Five are timings
  under load: `lavaHandover10z.test.ts` ("escape_lava 174 ms after the cut", 150 allowed) and `vines19f5.test.ts` (two) green when
  run again, three times each with `MEAL1` on and off; `offLoop28c3.test.ts` and `offLoop28c4.test.ts` (the brain's loop held
  12 to 14 ms where the line's stall is looked for) green once again for 28c4; 28c3 fails again alone, with `MEAL1=off` as well (the same 12 ms: a stall test of the brain's
  file shares, nothing of the body's).

## 5. Open points (not changed here)

- The kill counted as lost after a cut (section 2.2): `huntEnderman` could take `deathOf` for `killed` and its words when the
  fight was stopped or cut. Wrong words for the model and the trace; no behaviour.
- A turn toward an enderman heard (section 2.6): in this run once in about 15, so not built. A whole run with more hunts would say
  whether it is worth it, and whether the hunt's look round may stop for a near one heard before a far one seen.
- 4791 to 4823: "to the forest seen at (-131, 51, -120) ... floor at (-113, 63, -121)" written about 308 times in 32 s while the
  bot stood (a stand of 33.5 s). Not looked into.
- Other mobs: of the 130 "in reach" cuts 18 were other mobs' (skeletons, zombies, spiders, wither skeletons and others); the
  hold is the same for them. A fight the reflexes run themselves already held the meal (a reaction under way).
