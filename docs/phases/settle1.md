# Round settle1: the hit as soon as the look is on the box, and the enderman at hand fought

On main at `e60f487e` (hog1), in the worktree `.worktrees/settle1`, branch `rework/phase-settle1`. The owner's word of
2026-12-14 (translated): "Look closely at the enderman death. Why could he not simply aim at them and kill them? Why must the look
be calm? He should simply strike when he is looking at it." A first agent of the round began part (a) and was stopped; its work was
reviewed and kept. The server tests ran on test server 8 (127.0.0.1:25808), made by this round's first `npm run test:file --
--keep` and kept up for the later ones. The drill's logs and the readers (`hits.py`, `sum.py`, `tail.py`) stay in the session's
scratchpad and are not committed.

In short:

- **(a) The owner's order is built.** xh2's gate (`fightLook.ts hitAllowed`) asked two things of a hit: the look the server has
  meets the mob's box, and that look has settled (15 degrees at most over 3 ticks, waived after 300 ms). The settling is gone in
  every fight that asks the gate: the hit goes out as soon as the look meets the box. "Meets the box" stays, with xh2c's block a
  click breaks first and strike1's hostile mob first. Knob `settleKnobs.strikeOnBox` (`SETTLE1=off`: the line).
- **(b) Why so few swings came out.** The settling held the hit 5 times in the run, 178 ms at most each: about a second of the
  24 s. The lost time had another cause. Both of the body's enderman fights fight one fixed enderman, and their sword's window opens
  only after that one's own swing. While the one fought stood out of the sword's reach, the other struck at the bot, and its swings
  opened no window. The defend struck nothing for about 7 s, its shield taking a blow a second. Each fight_close ended "it went out
  of reach after 1 hits" while the other struck from beside the shield. The fix: while the one fought is out of reach, an angry
  enderman at hand that just swung is fought from that swing on (`enderAside.ts`). Knob `asideKnobs.on` (`SETTLE1_ASIDE=off`: the
  line).
- **Measured** (section 5, test server 8). The drill's `apart` case, built for the run's 7 s (the one fought set out of reach,
  the other let go at hand), 6 reps an arm: the line struck nothing for 2 to 15.8 s while the other's blows came (4 to 7 hurts a
  rep, the lowest 7.8 to 11.2, it killed in 13.7 to 28.8 s); the fix switched at the other's first swing in every rep (lowest
  17.8, killed in 9.6 to 9.7 s, 1 hurt a rep). On the run's crown and on the floor, two endermen at hand, 6 reps an arm of line,
  settle and fix: no death in any arm and no difference beyond the spread; the bot swings about once a second near an enderman in
  every arm, and the settling held 9 hits in 12 line reps.
- **Neighbours** (section 5, test server 8): xh2's own assertion that no hit goes out mid-swing failed with the order built (1 of
  12 hits) and now holds only with the settling asked; every other drill passed. In 10u's case of three angry endermen without full
  gear (a death the owner accepts) both arms died alike (22 and 23 of 28), but with the knobs on the bot lost health faster while
  they stood at it (1.45 against 1.09 a second, p 0.02). The logs do not tie it to the switches; the cause was not found (section 6).
- Nothing the model reads changed. The fights' words are the line's; a switch is told to the trace only (`enderman_aside`).

## 1. The case: cm4gc-02

Run cm4gc-02 (batch cm4, code `a555372c`, `z1-complete-minecraft`, the Toby profile, easy, vanilla perception), died at
108.8 min in the Nether at (10, 70, 163), "Toby was slain by Enderman", in `mc.pearlHunt`. The trace is
`~/.cache/voxelborne/runs-cm4/snap-a555372c/cm4gc-02/2026-12-14_z1-complete-minecraft_brain/run-01.jsonl`. Gear: a golden
helmet (0.7), an iron chestplate, leggings and boots, the shield at 0.5 in the off hand, an iron sword at 0.46; health 20, food 19.

**The place.** The program result before the fight reads "Position (7.7, 70.2, 161.7) ... warped_wart_block 165 @7,69,162 ...;
netherrack @7,70,160". The bot stood on the crown of a huge warped fungus, not on the forest floor. The shroomlight at (8, 69, 163)
that one held hit met is part of that crown.

Times below are seconds before the trace's `death` record (6526.7 s). The brief's times are about 1.1 s earlier on the same scale.

| time | what |
| --- | --- |
| -24.0 | the hunt's walk stops: "an angry enderman 1 blocks away"; `defend` starts (25 s), on #19171 |
| -23.65 | hurt by #19171, 20 to 17.8, the shield up |
| -23.9 to -21.2 | the defend's first spell on #19171: 3 swings (the spell's record at -18.24 says 2185 ms, 3 swings, nothing held) |
| -22.5, -21.3 | health 15.5, 13.5 (no `hurt` record for either) |
| -21.5 to -14.6 | **no swing**. No hurt either: 13.5 heals to 14.5 at -19.85. The shield's durability falls from 0.49 to 0.47, 0.46, 0.44, 0.43, 0.41 and 0.40, at -21.54, -20.24, -19.24, -18.24, -17.23 and -14.59: six blows on the shield. The bot does not move ((8, 70, 164) in the state records at -22.6, -17.5, -12.5). |
| about -14.5 | one swing at #19171 (the spell's record at -11.29: 1 swing) |
| -14.30 | health 12 |
| -12.45 | `defend` ends "stopped: health 10/20"; `fight_close` starts: "health 10/20 with enderman 0.9 blocks away: within reach, fought rather than hidden from" |
| -12.35 | hurt by #19241 from 0.3 off, 12.2 to 10, the shield up |
| about -11.5 | one swing at #19241 (spell record at -8.25) |
| -8.06 | fight_close ends: "it went out of reach after 1 hits"; the next starts ("health 8/20 with enderman 0.8 blocks away") |
| -7.72 | hurt by #19171 from 1.0 off, 7.8 to 5.6 |
| about -8 to -5.5 | the spell on #19171: held once "off" ("the look the server has (yaw 79.6, pitch 69.9), meets shroomlight at (8, 69, 163) first") and twice "unsettled", 1 swing |
| -3.52 | hurt by **#19241** from 1.0 off, 5.6 to 3.4, while the fight was on #19171 |
| -3.30 | fight_close ends: "it went out of reach after 1 hits"; the next starts ("health 3/20 with enderman 0.7 blocks away"), on #19241 |
| -2.6 to 0 | the spell on #19241: 4 swings, held 3 times "not settled" (178 ms at most) |
| -1.81 | hurt by #19241, 3.4 to 1.2 |
| 0 | dead |

Of the blows that hurt, 5 have a `hurt` record (a damage event that names the mob); the health fell 10 times. A blow on the raised
shield sends no damage event. So the trace does not say who struck the blows the shield took.

## 2. The questions

### Q1: the 7 s of the defend with no swing (about -21.5 to -14.6)

- **The look gate: refuted.** The defend's enderman fight (`endermanFight.ts fightEnderman`, through `defendFight`,
  `endermanHere`, `fightEndermanThenPearl`) does not ask the gate. No hold, no `neutral_swing` (28a2's blow to the one in front),
  no `crosshair_plant` in the span. 28a's held shield and nm1's crosshair rule do not apply.
- **The cause: the fight's window, fixed on one enderman.** `fightEnderman` fights the id it was given to the end. Its sword's
  window opens only after that one's own swing within 5 blocks (`SWING_WINDOW_MS`, 450 ms), or after `QUIET_STRIKE_MS` (3 s)
  continuously in its reach, or with no shield carried. In the span the shield took a blow a second and the bot did not move, so
  an enderman stood at the bot and swung. Had #19171 swung in reach, the window would have opened; had it stood 3 s in reach, the
  quiet rule would have struck. Neither happened, so #19171 stood out of the sword's reach, and the blows were #19241's. Its swings
  opened no window: it was not the one fought.
  - This is read from the code and the trace's durabilities; the run has no recording of the bot's view. The drill shows the
    same pattern (section 5).

### Q2: fight_close's "it went out of reach after 1 hits"

**Confirmed from the trace.** fight_close's shield fight (`shield.ts fightMeleeWithShield`) also fights one fixed mob, opens its
window only after that mob's swing (700 ms) or after `QUIET_SWING_MS` (1.5 s) without one, and ends when that mob has been out of
reach for 2 s. Each of the three fight_close reactions struck once, and the one struck was out of reach soon after (an enderman
moves on its own, and the blow's knockback pushes it off). The other stood at the bot meanwhile: at -3.52 #19241 struck from 1.0
off while the fight was on #19171, and the next fight_close took #19241 at 0.7. The distance in a fight_close's words is of the
enderman nearest at its start.

### Q3: the look into the floor

One hold "off" of at most 175 ms at yaw 79.6, pitch 69.9: a steep look at a close enderman's feet. The fight's look aims at its
reach point, the box's lowest point in reach for a mob at 1 block (the bot's eyes are 1.62 up), and the ray met the shroomlight of
the floor before the box, which had moved on. This is the gate's rule as the owner keeps it ("meets the box": a block before the
box takes the click, as in the game). One hold of 175 ms is not a cause of the death. Not changed.

### Q4: the settling

The order (a) is built: section 3. In the run the settling held 5 hits (2 in the spell on #19171, 3 in the last on #19241), 178 ms
at most each.

## 3. The change

### (a) The hit without the settling (`fightLook.ts`)

`gateAnswer` takes `settle`: false answers "hit" for a look on the box whatever the settling. `hitAllowed` passes
`settle: !settleKnobs.strikeOnBox`. Every fight that asks the gate has it: `combat.ts attack` (not the dragon, which never asked
the gate), `shield.ts fightMeleeWithShield` and `fightWithShieldHere` (blazes and other ranged kinds). "Off" is unchanged:
`breaksBefore` (xh2c) and `hostileBefore` (strike1) still let their looks pass, and every other look that does not meet the box is
held. The settling's report counts (`unsettled`, `waived`) stay and read 0 with the knob on.

Knob: `settleKnobs.strikeOnBox`, on by default; `SETTLE1=off` is xh2's settling, the line `e60f487e`.

### (b) The enderman at hand (`enderAside.ts`, `endermanFight.ts`, `reflexes.ts`, `shield.ts`)

The rule, `asideSwinger` (pure): while the enderman a fight is on is out of the sword's reach, of the other endermen angry at the
bot (`gaze.ts angryForBody`), known by the profile's rule (`endermanFight.ts endermanKnown`: seen, heard, or its hit) and in the
sword's reach now, the one whose swing at hand (within 5 blocks) came last within the fight's window is fought from that swing on.
Its swing opens the window, so it is struck at once. With the one fought in reach nothing changes, and so does nothing with two in
reach: one at a time, by the shield rule, as before. It reads swings, not hurts: a blow on the raised shield sends no damage event,
so `chaseStriker.ts strikerAtHand` (12r's striker) cannot see these blows.

- `watchEndermanSwings` keeps each enderman's last swing within 5 blocks, per bot, from the first fight that asks.
- **The defend** (`fightEndermanThenPearl` gives `aside: asideKnobs.on` to `fightEnderman`): the fight's own loop switches its
  id, takes the new one's swing as its window, and resets its reach and sight timers. The fight returns the one fought last
  (`EndermanFight.target`), and the pearl is looked for where that one died.
- **fight_close** for an enderman with the shield (`fightEndermenAtHand`): `fightWithShield` with 12r's `aside` option (checked
  at its loop's top, ends the fight with `aside`: its id) and a new `swungAt` (`MeleeShieldOptions`: the window open from that
  swing). Up to 6 such fights within the reaction's 10 s.
- The words the model reads stay the line's: the defend's text as before, fight_close's the last fight's text. A switch goes to
  the trace as `enderman_aside` (`noteAside`; `src/eval/runner.ts`, as `neutral_swing`): the fight, the one now fought with its
  distance and its swing's age, the one left with its distance.

Knob: `asideKnobs.on`, on by default; `SETTLE1_ASIDE=off` is the line.

Not changed: the owner's enderman rules (fight them, never flee; 15c's nook), the health thresholds, the shield rules, the hunt's
fight (`endermen.ts`) and the lava bridge's, the dragon fight.

## 4. Model-facing text

None changed. The defend's and fight_close's outcome texts are the line's. `enderman_aside` is a trace record only. No prompt,
tool, pack or observation line was touched, so the request snapshot is unchanged.

## 5. Tests and measurements

### Unit tests

- `settle1.test.ts` (new, 5 tests): `gateAnswer` with `settle` false and left out; `hitAllowed` with a look just turned onto the
  box (passes with the knob on, held "unsettled" with it off) and with a look past the box (held "off" in both);
  `asideSwinger`: the swinger chosen only with the target out of reach and the knob on; none for a swing out of the window, a swing
  never seen, a calm one, one out of reach or one not known; of two, the later swing.
- `fightLook.test.ts` (xh2c's test) and `strike1.test.ts` ("strike1 (tobycm1 run 56)"): these pin the settling, so they set
  `settleKnobs.strikeOnBox = false` for their run and put it back.

### The drill: `settle1.itest.ts`

`src/body/settle1.itest.ts` (new). A box in the Nether's sky at (5600, 150, -5600): warped nylium over netherrack, the biome
warped forest, barrier walls, shroomlights in the floor round the bot, a few warped stems. The run's gear with its durabilities
(the shield at 0.5, the sword at 0.46), health 20, food 19 with no saturation, easy, vanilla perception. Two endermen, summoned
still, let go and made angry at the bot by a blow of 1 named the bot's (A first, B 300 ms later). The reflexes from the start; the
model's rhythm of the run beside them (`mc.pearlHunt` 5 s after the first reaction, again after each cut). The arms: `line`
(both knobs off: `e60f487e`), `settle` (only the settling dropped), `aside` (only the enderman at hand), `fix` (both on). The
arms' order turned every other rep. Each rep counts the bot's attack packets, the endermen's swings within 5, the health drops,
the shield's blocks, the gate's holds by reason, the switches (`enderman_aside`), and the kills on the server's word. The
readers in the scratchpad add the time an angry enderman stood within 3 of the bot ("near"), the swings in it, and the longest
stretch of it with no swing.

The cases:

- `close`: A 1.3 off in front, B 1.6 off behind the bot's left, on the floor.
- `crown`: the same on a crown of warped wart blocks 10 over the floor (the run's place).
- `apart`: the run's Q1 as a mechanism. A 1.3 off, made angry; B still behind. One second after the first reaction began (the
  defend on A), A is set still on a netherrack pillar 11 east with its feet 5 up: seen, angry, out of the sword's reach, and
  beyond the 10 blocks the defend walks toward its enderman, so the bot stands as it stood in the run. Then B is let go and made
  angry. The model's program is a wait. The rep ends with B dead.
- `apartlow`: as `apart`, with health 10 from the start, so that the first reaction is fight_close.
- `spread` (A 1.3 off, B 4 off) was written and not measured.

**`close` and `crown`, 6 reps an arm, 45 s a rep at most** (2026-12-14, 19 minutes, test server 8):

| case, arm | dead | lowest health (each rep) | mean lowest | killed | near (s) | swings in it | hurts | longest near with no swing (s) | held off / unsettled |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| crown, line | 0 | 20, 12.2, 8.8, 14.4, 10, 7.8 | 12.2 | 9 of 12 | 69.4 | 68 (0.98/s) | 24 | 1.2 to 2.5 | 2 / 6 |
| crown, settle | 0 | 3.4, 10, 10, 7.8, 5.6, 10 | 7.8 | 9 of 12 | 77.1 | 70 (0.91/s) | 36 | 1.4 to 3.3 | 1 / 0 |
| crown, fix | 0 | 10, 7.8, 12.2, 7.8, 12.2, 13.4 | 10.6 | 9 of 12 | 70.0 | 66 (0.94/s) | 28 | 1.2 to 2.6 | 3 / 0 |
| close, line | 0 | 7.8, 5.6, 8.8, 5.6, 10, 12.2 | 8.3 | 12 of 12 | 77.2 | 80 (1.04/s) | 35 | 1.2 to 1.3 | 2 / 3 |
| close, settle | 0 | 12.2, 14.4, 12.2, 12.2, 12.2, 1.2 | 10.7 | 12 of 12 | 86.2 | 82 (0.95/s) | 28 | 1.3 to 2.0 | 0 / 0 |
| close, fix | 0 | 7.8, 10, 12.2, 5.6, 7.8, 10 | 8.9 | 12 of 12 | 78.3 | 81 (1.03/s) | 34 | 1.2 to 1.9 | 3 / 0 |

- Blows that hurt an enderman (the server's damage events caused by the bot): crown line 84, settle 89, fix 83; close line 97,
  settle 99, fix 100. Both endermen dead by 13.0 to 17.4 s in every arm where both stayed near (two fix reps 43.7 and 44.4 s:
  one enderman teleported off and came back late).
- No death in 36 reps, and no difference between the arms beyond the spread of the reps. The bot swings about once a second while
  an enderman is near, in every arm: the window after the enderman's swing, not the gate, sets the pace. The settling held 9 hits
  in the line's 12 reps (and waived 2); with the knob on it held none.
- The kills on the crown are 9 of 12 in every arm: an enderman that teleported down off the crown and stayed under it.
- In both cases most blows that hurt in the defend came from the enderman it was not fighting: of its 149 health drops in all
  arms, 99 came within 0.2 s of a swing of the other alone. At 96 of the 98 of these with a distance in the log, the one it fought
  stood within 3 (feet to feet): in reach, so the aside rule does not apply. The defend fights one
  at a time, as the owner's rules have it, and this round leaves that alone (section 6).
- An earlier smoke on the crown, 2 reps an arm with only the settling dropped (the aside rule not built yet), had the line dead
  twice: fight_close fixed on one enderman 2 to 5 off, often out of reach, while the other struck from 0.03 to 1.6 off every
  second, five and six blows in a row with none struck back. The measure's 6 line reps on the crown did not show it again.

**`apart`, 6 reps an arm, 30 s a rep at most** (2026-12-14, 4 minutes, test server 8):

| arm | dead | lowest health | B killed at (s) | hurts | longest with B at hand and no swing (s) | switches |
| --- | --- | --- | --- | --- | --- | --- |
| line | 0 | 7.8, 7.8, 11, 11.2, 11, 11.2 | 15.2, 28.8, 27.7, 14.3, 13.7, 14.4 | 31 (4 to 7 a rep) | 2, 3.1, 15.8, 5, 5, 5 | 0 |
| fix | 0 | 17.8 in each | 9.6 to 9.7 | 6 (1 a rep) | 1.2 to 1.3 | 1 a rep |

- **The line is the run's Q1.** The defend stays on A on its pillar; B's swings open no window, and the bot strikes nothing. Five
  reps end the defend at health 10 or 11 ("stopped: health 10/20"), and fight_close then kills B. In the sixth (rep 3) most of
  B's blows met the shield, and the defend stood 15.8 s without a swing until its 20 s ran out ("it still lives after 20 s and 1
  blows").
- **The fix** switches in every rep 2.7 to 2.8 s in, at B's first swing at hand (B 1.3 to 1.6 off, its swing 0 to 52 ms before;
  A 12 off), and kills B in 9.6 to 9.7 s with its 7 swings met by the shield: "killed it with 8 blows, its 7 swings met with the
  shield up (0 of them hurt)". The one hurt of each rep is B's first blow, before the switch.
- A first try put the pillar 6 east, within the defend's walk, and ran no program: the line's defend walked toward the pillar,
  early_gear began after B's death, and the test process ran out of heap in the rep after (4 GB, during the next rep's setup). Not
  followed further: the pillar was moved beyond the walk and the program made a wait. That try ran on test server 2 (section 6).

**`apartlow`, 3 reps an arm** (health 10 from the start; 1 minute, test server 8):

| arm | dead | lowest health | B killed at (s) | hurts | longest with B at hand and no swing (s) | reactions |
| --- | --- | --- | --- | --- | --- | --- |
| line | 0 | 7.6, 5.4, 4.4 | 10.7, 10.2, 10.3 | 8 | 2.6, 1.1, 1.4 | fight_close on A ends "it went out of reach after 1 hits" at 3.3 to 3.4 s, the next takes B |
| fix | 0 | 6.6, 7.8, 4.4 | 10.0, 9.9, 9.4 | 6 | 1.3, 1.2, 1.0 | one fight_close; the switch to B at 2.7 to 2.8 s (B 1.3 to 2.1 off) |

fight_close's switch works in each rep, and here it gains little: fight_close on the line ends 2 s after its enderman left the
sword's reach, and the next one takes B within a second. In the run that cost came twice in its last 9 s.

### Neighbours

One file at a time on test server 8 through the scratch wrapper, the gate before each, 2026-12-14, 105 minutes. Each drill
runs its own round's arms (its "line" and "fix" are that round's knobs); settle1's knobs are at their defaults (on) in both,
but where named.

| drill | file, settings | pass / fail | what it showed |
| --- | --- | --- | --- |
| xh2 | `fightLook.itest.ts`, 2 reps | 0 / 1, then 1 / 0 | The first run failed on xh2's own assertion "husk fix: a hit mid-swing" (1 !== 0): the owner's order, a hit as soon as the look is on the box. The assertion now holds only with the settling asked (`SETTLE1=off`); the rest of the test as it was. Again with it: pass. Husk fix 12 hits, all on the box, mid-swing 1 and 0 in the two runs (the line's 1 and 3), the look on the box 100 %; pig fix 8 hits all on the box, 4 and 3 held "off". |
| xh1 | `crosshair.itest.ts`, 2 reps | 1 / 0 | Every case's fix as xh1 measured: hits on the mob, none through a plant. |
| strike1 | `strike1.itest.ts`, 2 reps | 4 / 0 | entry and turn: the fix's first blow 0.05 to 0.12 s, the longest with none 0.70 to 0.77 s, the zombie dead, the roof kept. front shield and front sword: the fix's blows go to the near zombie (first blow 0 to 0.28 s, longest with none 1.0 to 2.5 s, killed); the line held "off" 61 to 184 times. |
| snow1 | `snow1.itest.ts`, 2 reps | 1 / 0 | As snow1: hits on the mob, the snow broken in the fix. |
| 28a | `heldShield28a.itest.ts`, 2 reps | 2 / 0 | defend: the line died 1 of 2, the fix 0 of 2 (lowest 20 and 14.2, 25 blows held by the guard), as 28a; close: alike in both. |
| 28a2 | `front28a2.itest.ts`, 2 reps | 2 / 0 | ender: the fix 2 of 2 killed both (6 and 8 blows), the longest stretch with no blow 3.1 s; skeleton: alike. |
| 12l | `endermanCount12l.itest.ts`, site and plain, 2 and 3 endermen, 2 reps, the tree's own answer | 8 / 0 | No death in 8; every enderman killed (2 of 2, 3 of 3); lowest 5.3 to 20; the nook taken at three on the site (2 of 2). |
| 10u | `endermanGroup10u.itest.ts` | see below | |
| wall1 | `wallHoldWall1.itest.ts`, 2 reps | 4 / 0 | The zombie in the cell killed at 4.2 to 5.2 s in both arms, no death. |
| 8v | `skeletons8v.itest.ts`, fight2h12, 1 rep | 1 / 0 | Alive, lowest 12, no hit (its fight is `shooterFight`, which does not ask the gate). |
| 27a | `blazeCage27a.itest.ts`, 2 reps | 4 / 0 | The cage's emergency alike in both arms (lowest 6.1 to 7.1, no death). |
| 22d2 | `dragonLow21g.itest.ts`, z22d's island, drive off, an enderman at the first sitting (`LOW21G_ENDERMAN=sitting`), 240 s, 2 runs | 1 / 0 | The portal fight's striker fight (`fightWithShield`, which asks the gate) answered the enderman 0 s after its first blow in both runs; 2 and 4 blows, the lowest 9.8 and 16.7, no death (22d2's fix: 3, 0, 1 blows, lowest 17.5). |

The dragon fight's own head hits and the crystals do not ask the gate (`bot.attack`, `crystalHand.ts`), nor does
`shooterFight`: not run beyond the above.

**10u** (`endermanGroup10u.itest.ts`: z10m-s7's kit, a golden helmet with one use left, iron, a stone sword, not full gear;
three angry at once, its "site" and "plain"; the drill asserts nothing on its MEASURE lines, every job passed). The chain's first
job ran the drill's default arm, "line", which is 10u's group flight (`endermanGroupKnobs.answer` "flee"): both reps died, as 10u
measured for the flight; not counted. Then at the tree's own answer (`ENDER10U_ARM=auto`, 12l's), settle1's knobs off (line) and
on (fix), four batches for 69 minutes, the last one line and fix in turn, 28 reps an arm (24 of them with a tick log). The
drill now writes the round's switches into its log (`enderman_aside`, one listener; nothing else of it changed).

| arm | reps | dead | endermen killed (of 3 a rep) | mean seconds to the death | switches | health lost a second near (the logged reps) | shield up near |
| --- | --- | --- | --- | --- | --- | --- | --- |
| line | 28 | 22 (3/4, 7/8, 6/8, 6/8) | 25 | 16.5 | 0 | 1.09 | 85 % |
| fix | 28 | 23 (4/4, 8/8, 6/8, 5/8) | 20 | 14.1 | 20 | 1.45 | 81 % |
| settle only (`SETTLE1_ASIDE=off`) | 8 | 6 | 9 | 14.6 | 0 | 1.17 | 84 % |
| aside only (`SETTLE1=off`) | 8 | 5 | 7 | 11.7 | 4 | 1.45 | 81 % |

"Near": an angry enderman within 2.5 of the bot in a defend or fight_close (the tick log, every 4th tick). 12l measured 7 of 8
dead in this case at the same answer; three at once is a death the owner accepts. The deaths are alike; the health lost a
second near is higher with the round's knobs on (1.45 against 1.09, a permutation test over the reps p 0.02). It is not tied
to the switches as far as the logs tell:

- In the fix's reps the rate before a rep's first switch is 1.22 a second, after it 1.33.
- Where the two arms run the same code, the defend before any switch (the defend does not ask the gate, and the rule acts only
  at a switch), the fix's reps lost 1.12 a second and the line's 0.97 (p 0.42).
- The settling dropped alone left fight_close's rate as the line's (1.01 against 1.02 a second).
- Each switch went to an enderman at hand 0.7 to 2.4 off that swung 0 to 689 ms before; the one left stood 3.4 to 33.5 off (24 switches in the fix and aside arms).

So the cause of the higher rate was not found, and it may be the spread of a case with three endermen at the bot: the same code
differed by 15 % between the arms in the defend. It is an open point (section 6).

### Typecheck and the unit suite

- `npm run typecheck`: clean (after the last change; `npx tsc --noEmit` after every change before).
- The whole unit suite once, `npx tsx --test --test-concurrency=1 "src/**/*.test.ts"`, 33 minutes with settle1's knobs at
  their defaults: 5942 tests, 5935 pass, 2 fail, 5 skipped. The two are the known reds on Windows, `src/brain/town/managers.test.ts`
  ("the site managers are started once, ..." and "a manager whose process ends badly is started again, ..."): their processes end
  by SIGINT there. None of the reds that come under load failed this time.

## 6. Not tested, open points

- **The defend with both endermen in reach** fights the one it began with, and the other's blows come round the shield: in the
  drill most of the defend's hurts (section 5). Not changed: the owner's rules fight endermen one at a time by the shield rule
  (12l, 15c). Whether the defend should take the one that swings is a question for the owner.
- **The pearl picked up with another angry enderman at hand**: `fightEndermanThenPearl` walks to the dead one's pearl with the
  shield down. One early line rep on the floor took two open blows so (14.4 to 10, the other 0.6 to 1.0 off). Not changed.
- **fight_close's steps out of the push** (16q's rim guard, `stepBackFromEdge`) took about 1.7 s without a blow on the crown in the
  smokes. The owner's rule; not changed.
- **Fights not given the rule**: the pearl hunt's own fight (`endermen.ts`, inside `mc.pearlHunt`), the lava bridge's, `mc.attack`.
  fight_close's rule holds in the End too (its endermen are fought by the same branch); the defend's only where `endermanHere`
  says (the overworld and the Nether).
- **The missing hurts**: of the run's 10 health drops only 5 have a `hurt` record. A blow on the shield sends no damage event; why
  some open blows have none was not looked into.
- **The heap**: the `apart` case's first try (the pillar within the defend's walk, no program, early_gear after B's death) ran the
  test process out of heap in the rep after. Not followed (section 5).
- **10u's three at once with the knobs on**: the bot lost health faster while the endermen stood at it (1.45 against 1.09 a
  second over 24 reps an arm), with the deaths alike (23 and 22 of 28). The logs do not tie it to the switches: the rate before a
  rep's first switch is about the rate after it, the defend before any switch (the same code in both arms) differed by 15 %
  between the arms, and the settling dropped alone left fight_close's rate as the line's. Whether it is the round's is not known;
  more reps of 10u with the arms in turn, or a recording of the bot's view, would tell.
- **Not seen in a game or a whole run.** The rule was measured in the drill only.
- **Test server 2**: the `apart` case's first try was started with `npm run test:file -- --keep`, and the runner took test server 2,
  a server another job had left up with `--keep` (made before this round's first run), instead of this round's server 8:
  it takes the first slot with no job. It ran 3 reps there (its arena in the Nether's sky at (5600, 150, -5600)) and left it up as
  it was. Every later run went through a scratch wrapper (`tools/.settle1Run.ts`, not committed) that claims slot 8 only.
- **Test server 8** (127.0.0.1:25808, the tests' seed) is left up, made by this round's first run.

## The coordinator's review

**Merged** into main with `--no-ff` (a373c453), beside cell1 and the owner's rloop1. The merge had no conflict.

- **Part (a) is the owner's order and is built as he said.** The settling is gone wherever the gate is asked; the look must
  still meet the box, with xh2c's and strike1's passes. One knob, `SETTLE1=off`.
- **Part (b) mends a clear error the investigation found in the run.** The defend's enderman fight stood 7 s without a swing:
  the enderman it fought was out of reach, and the other one struck the raised shield about once a second. Fighting the
  enderman at hand keeps the owner's one-at-a-time rule; it only changes which one that is while the first cannot be reached.
  - It reads swings, not hurts, because a blow on the shield sends no damage event.
  - It has its own knob, `SETTLE1_ASIDE=off`.
  - Nothing the model reads changed; a switch goes to the trace only, as `enderman_aside`.
- **The 10u signal is an honest open point, not a reason to hold the round.** Three angry endermen at once, not full gear,
  28 reps an arm:
  - deaths: line 22, fix 23;
  - health lost per second with an enderman within 2.5: line 1.09, fix 1.45; aside alone 1.45, settling alone 1.17.
  The round could not tie the difference to the switches: the two arms already differed by 15% before any switch, where their
  code is the same. Three at once is a case the owner accepts deaths in (12l's 7 of 8). If whole runs show more enderman
  deaths, `SETTLE1_ASIDE=off` is the first thing to try.
- **One rule was broken in the round, without harm.** One drill try took test server 2, a server another round had left up
  with no job on it, and ran 3 reps there. No job held it and nothing was lost; every later job used the round's own slot 8.
- **Checks by the coordinator on the merged main** (cell1, rloop1 and settle1 together):
  - `npm run typecheck` is clean.
  - The unit files of all three rounds and their neighbours: 94 of 94 pass. These are `settle1`, `fightLook`, `strike1`,
    `cell1`, `reactionLock`, `shield`, the enderman files and `guide.test.ts`.
  - The drills together on a new test server (removed afterwards), fix arm, 2 reps each: 6 of 6 tests pass, no death.

    | Drill and case | Result |
    | --- | --- |
    | settle1 `apart` | lowest health 17.8 both reps; B killed at 9.6 and 9.7 s; the gate held no hit for the settling |
    | settle1 `close` | both endermen killed; lowest health 14.4 and 7.8 |
    | cell1 `cell` | zombie killed with its first strike at 0.3 to 0.4 s |
    | cell1 `brute` | brute killed; lowest health 7.9 and 3.8 |

- **Test server 8**, which the round left up with `--keep`, was removed by the coordinator.
