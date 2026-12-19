# Round drw1: a drowned in the sword's reach is struck at once, in the water too

Branch `rework/phase-drw1` from main `7f651a3b` (24c3 merged), worktree `.worktrees/drw1` (`.env` copied, `node_modules` a
junction). Server tests with `npm run test:file -- --keep`, one job at a time behind the CPU gate
(`tools/coordinator/gate.mjs`), beside the other rounds (24d2, 24c4, mon1, zone1, swim1 and others). Scratch, not committed: the
session's scratchpad `drw1/` (the job scripts `job.sh` to `job4.sh`, the edit scripts `edits/*.py`, the trace reader
`drownhurts.py`, the table `table.py` and the shield's count `shieldblows.py`, the views of the place `topview.ts` and
`sidecut.ts`, the copy of z24a's region file `region/r.1.1.mca` and its big dump `z24a-big.json.gz`, the jobs' outputs
`runs/*.txt` and the per-tick samples `logs/<job>/`).

## 1. The case

The owner's word of 2026-12-08:

> "While watching the fight against drowneds I also noticed that the fighting behaviour is very strange, at least when the bot
> swims at the water's surface and fights it: he always lets himself get hit first before he strikes back himself. That is very
> dangerous behaviour, he can just strike quite normally, as he does otherwise, as soon as the mob is in reach. Why does he
> always wait so long, or let himself be hit? This must be adjusted"

The order: a drowned within the sword's reach is struck at once, in the water too, on the sword's cooldown; the bot never waits
for the drowned's blow first. Away from drowned (6d, 6i, flee first), no chase into the water, the trident drowned out of reach
fled from (19a, 14n), 7s's zombie window on land and the defend reflex's rules for land stay.

What the traces show (the hurt records with the reaction that held the body, `drownhurts.py`):

- **z24a** (the line `0fa94fb2`, snap `snap-0fa94fb2`, 167.47 to 167.91 min, at night 23398, full iron, the shield in the off
  hand, the iron sword held): treading at (637.6, 62, 656.6), 4 cells off a gravel bank one over the water's top. The flight
  (`flee_drowned`, "drowned 9.6 blocks away, in the water") swam for the bank and stood still: `flight_stall` "the swim to land:
  0.7 in 4.4 s, drowned 2.9 off", then "0.5 in 1.1 s". The drowned struck at 167.645 (from (639, 61.1, 657.4), 1.7 off) and
  167.676, the shield down both times, no stroke back; "the swim to land cut: it stood still with a drowned at hand". The second
  flight ("drowned 3.8 blocks away, hit by one, in the water (on a crossing)") stood still again ("0.7 in 1.2 s, drowned 2.9
  off") and took two more at 167.743 and 167.760, the shield down, no stroke; out onto the bank at (635, 64, 650) at 167.86. Four
  blows, none answered. The model's next turn: "I am fighting the nearby drowned to make the shore crossing safer."
- The same pattern (blows taken in `flee_drowned` with a drowned at hand, the shield down, no stroke back) in z20a-s1 at 308.18
  min, z19a-s1 at 293.19, z22c, and z18c-s3 at 62.29 (17 hurts under water, some in the `surface` reflex).
- z23e at 47.55 (on land at the shore, not in the water): the defend reflex's fight at a drowned stopped each time "the drowned
  is back in the water: not gone after" (6d). On land; not this round's (section 7).

## 2. The cause

The coordinator's reading holds; all three parts together, read in the code of `7f651a3b`:

1. **The flight struck nothing.** In the water the only reaction to a drowned is `flee_drowned` (`waterThreats.ts fleeDrowned`):
   the answer to hits never answers a drowned while the bot or the drowned is in the water (`reflexes.ts` 1120 to 1121,
   `drownedOutOfBounds`, 6d), and the defend reflex skips such a drowned (2031, 2043 to 2046). A drowned that caught up with the
   swimming bot, or that met it at a bank it could not climb, struck at will. In the open water the flight outswims a drowned
   (2.2 blocks a second at the surface; section 4.1): the blows come where the flight is slow or stands still, at a bank, a
   hole or the flight's first moments with one already at it.
2. **The cornered fight came late.** 8f's `fightCornered` begins only once a leg stood still a second with a drowned at hand
   (`flightStall.ts StallWatch`) or the round's legs got the bot less than `CORNER_NO_GAIN` (1.5) on. Its first blows always
   land before it.
3. **The cornered fight waited for the blow.** `fightCornered` passes `(m) => m.name === "drowned" || shieldedPlain(m)` as the
   plain kind, so a drowned is fought by 7s's zombie window (`shield.ts plainWindow`): with a shield in the off hand the sword
   waits until the drowned at hand has swung (`SWUNG_WITHIN` 700 ms) or has been quiet 3 s (`PLAIN_QUIET_MS`). z24a's cornered
   fights "went out of reach after 2 hits", "after 1 hits". The unit test shows it bare: a drowned in reach that never swings
   is struck 0 times in 1.2 s on the line, the shield up the whole time.

The trident fight (19a's `tridentDodgeKnobs.fight`) is off and untouched. The model's own `mc.attack` at a drowned is not the
case: a bare drowned is no shield-fight kind for `combat.ts attack` (`shieldFightFor`: not melee, not a zombie of
`SHIELDED_PLAIN`), so it is struck on the cooldown there already.
## 3. The change

All of it behind `waterThreats.ts drownedStrikeKnobs = { flight, cornered, shield }`: `flight` and `cornered` on by default, `shield` off;
`setDrownedStrikeArm(fix)` sets `flight` and `cornered` together for the drills (the line: both off).

- **`flight`: the flight's strokes** (`FlightStrikes`, started by `fleeDrowned` beside its `StallWatch` and stopped with it).
  Each physics tick through the whole flight, its legs as they are:
  - the weapon (`combat.ts chooseWeapon`) taken into the hand once a drowned is within `STRIKE_READY` (8, centre to centre),
    under the hand's lock (`equipUnlocked`, 1 s at most), so its cooldown runs before the drowned is in reach
    (`flightTakesWeapon`, pure);
  - the nearest drowned within the sword's reach (`vanilla.ts entityInReach`: from the eyes to its box, in sight; looked for
    within 5) struck once the weapon's cooldown has run since the last stroke and since the weapon came into the hand
    (`combat.ts cooldownMs`: 650 ms a sword, 1100 an axe), the hand free (no lock, no item in use) and the bot not in a boat
    (`flightStrikeNow`, pure). A weapon held as the flight begins counts as held long since.
  - The stroke: the look to the point of its box `entityInReach` gave (`bot.lookAt(point, true)`), `shield.ts strike` (at once
    afloat; on the ground with a mob to spare in the sweep from a jump, nm1), and at the next tick the look back where the leg
    had it, unless the leg's own steering turned it meanwhile. Nothing else of the flight changes: no chase, no stop, no leg
    toward a drowned; the legs, the stall watch, 6i's way over land and 13f's crossing as they were. Of the two ways the brief
    named (strike and turn back to the leg, or stand and fight while it is in reach), the first: the flight's legs never wait,
    and the look is off its leg for one tick a stroke.
  - Paused while 8f's cornered fight runs (it strikes itself); after it, the next stroke a cooldown on.
  - Its words at the flight's end: "struck N times at a drowned (or at K drowned) in reach on the way[, M killed]" (section 6).
- **`cornered`: 8f's cornered fight on the cooldown.** `fightCornered` passes `corneredFightOptions()` to
  `shield.ts fightMeleeWithShield`: `onCooldown`, which opens the stroke's window at once for that fight (no `plainWindow`, no
  wait for the mob's swing or 3 s of quiet). Only `fightCornered` passes it; every other caller of the shield fight (7s's
  zombie window on land, the defend reflex, `combat.ts attack`, the stands) is unchanged. A thrower (a trident drowned) is
  still fought by `fightWithShield` as in 8f.
- **`shield`: the shield between the strokes, off.** On, the shield comes up 150 ms after a stroke and down for the next (it
  delays none: the next stroke comes on its cooldown either way); off (`shieldBetween: false`, the default), it stays down
  through the fight. Built on, measured (section 4.3: no blow blocked in 23 cornered fights) and turned off, by the owner's word
  on the zombie kind ("Not needed for normal zombies, they simply get killed by several direct hits").
- No line of `reflexes.ts` touched (section 8). `flightStall.ts` not touched.
## 4. Measurements

### 4.1 The drill (`src/body/drownStrikeDrw1.itest.ts`)

No drill had the owner's case, so one was added. The reflexes only, no program; vanilla perception; difficulty easy (the test
servers' and the whole runs'); natural spawning off; the drowned summoned with nothing in either hand (`IsBaby:0b`). 6 reps an
arm of each case, 30 s a rep (the hole 60 s). Its cases:

- `open1day`, `open1night`, `open2day`, `open2night`, `open1bare`: the water arena's lake (`src/eval/arena/water.ts`, laid anew
  each rep), the bot at the surface of the open water at local (22, 20, 24), 10 from the west beach; a drowned already at it,
  come up between it and the near shore 2.2 off (local (20, 19, 24)); with `2` a second 3.0 off behind it (local (24, 19, 26));
  by day or at midnight; the kit of a run (full iron, the shield in the off hand, the iron sword held, an iron pickaxe, food,
  blocks, doors), `open1bare` with no shield.
- `z24a`: the real place. The fixture `drw1-z24a-shore` (36 by 22 by 29, read offline from a copy of z24a's own region file
  `r.1.1.mca` with `regionSite.ts`, the world as the run left it) laid in place: deep water (its top cell y 62, the bed y 51) at
  the foot of a gravel bank one over the water's top. The bot treading where the run's flight stood, (637.6, 62, 656.6), at
  midnight, the run's kit (full iron, the shield, the iron sword held); the drowned where the run's struck its first blow from,
  (639, 61.1, 657.4), 1.7 off.
- `cornered`: 8f's hole with no way out (`8f-z2c-stair` and `drownStuck8f.itest.ts`'s `NO_WAY_OUT`), 8f's run's kit (a stone
  sword, the iron pickaxe held, leather and iron, the shield), a drowned 4 off in the aquifer, 60 s.

Counted each rep: the blows taken before the bot's first stroke (health drops; a rep with no stroke counts all its blows); the
seconds from a drowned first in the sword's reach (`entityInReach` each tick) to the first stroke; the strokes (`bot.attack` at a
drowned that went through), the hits landed (damage events of a drowned by the bot) and the kills; the blows in all and in the
water; the shield's blocks (its block sound at the bot); the seconds with a drowned in reach in the water and no stroke for a
second ("idle in reach"); the lowest health; deaths; the first sample on land (out of the water, on the ground). A blow is any
health drop (drowning's too: section 7, point 7).

What the first tries showed (one rep each, not in the tables): with the drowned **coming at the bot from further off** (6 and 2.8
off behind it at the lake's middle, or 5.8 and 6.9 off ahead between it and the near shore), the flight swam off from them at
2.2 blocks a second, round the ones ahead (13f), and none struck it in the water, on the line as on the fix. In z24a's place
from 9.4 off (the run's flight start), the flight got out onto the bank in 6.6 s, the drowned never in reach: the place as the
run left it hours later held no stall. The owner's fight at the surface is the one with a drowned at the bot already: where the
flight is slow or stands (a bank, a hole) or at its first moments. The cases above are that.

Arms: `line` (`flight` and `cornered` off: the code of `7f651a3b`), `fixshield` (all on, the shield between the strokes: the fix
as first built), `fix` (the defaults: all on, the shield down in the cornered fight), and for section 4.3 `cshield` and `cbare`
(the cornered fight alone: `flight` off, `cornered` on, the shield between the strokes or down). Jobs one at a time
behind the gate, each on the first free test server the runner gave it, every one a kept world of the tests' seed (the runner
reuses a kept server only of that seed, healthy, its lock free): `m-line` (26 minutes, test server 5), `m-fix` (the
`fixshield` arm, 27 minutes, test server 4), `m-cshield` and `m-cbare` (29 minutes, test server 2), `m-fix2` (the `fix`
arm, 27 minutes, test server 2). Every case lays its own place each rep (the lake, z24a's bank, 8f's hole), so the server
it ran on is no difference to it; on which servers, section 9.

### 4.2 Line against fix

| case | arm | reps | deaths | blows before the 1st stroke (mean; each rep) | in reach to the 1st stroke, s (median) | strokes | landed | kills | blows all / in the water (mean) | shield blocks (mean) | idle in reach in the water, s (mean) | lowest (mean; min) | on land (reps; mean s) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| open1day | line | 6 | 0 | 1.2 (1 2 1 1 1 1) | 1.85 | 2.8 | 2.8 | 2 | 2.5 / 2.5 | 1.0 | 4.4 | 18.9; 18.8 | 6; 15.0 |
| open1day | fixshield | 6 | 0 | 0.0 (0 0 0 0 0 0) | 0.30 | 4.0 | 4.0 | 6 | 0.0 / 0.0 | 0.0 | 0.4 | 20.0; 20.0 | 6; 6.7 |
| open1day | fix | 6 | 0 | 0.0 (0 0 0 0 0 0) | 0.25 | 4.0 | 4.0 | 6 | 0.0 / 0.0 | 0.0 | 0.4 | 20.0; 20.0 | 6; 6.7 |
| open1night | line | 6 | 0 | 0.8 (1 0 1 1 1 1) | 16.35 | 4.2 | 4.2 | 6 | 1.0 / 1.0 | 0.0 | 2.3 | 19.1; 18.9 | 6; 7.2 |
| open1night | fixshield | 6 | 0 | 0.0 (0 0 0 0 0 0) | 0.20 | 4.0 | 4.0 | 6 | 0.0 / 0.0 | 0.0 | 0.4 | 20.0; 20.0 | 6; 6.7 |
| open1night | fix | 6 | 0 | 0.0 (0 0 0 0 0 0) | 0.20 | 4.0 | 4.0 | 6 | 0.0 / 0.0 | 0.0 | 0.4 | 20.0; 20.0 | 6; 6.7 |
| open2day | line | 6 | 0 | 1.0 (1 1 2 1 1 0) | 2.05 (2 reps no stroke) | 1.2 | 1.2 | 0 | 2.2 / 2.2 | 0.7 | 4.5 | 19.1; 18.9 | 6; 9.3 |
| open2day | fixshield | 6 | 0 | 0.0 (0 0 0 0 0 0) | 0.30 | 4.0 | 4.0 | 6 | 0.0 / 0.0 | 0.0 | 0.5 | 20.0; 20.0 | 6; 6.7 |
| open2day | fix | 6 | 0 | 0.0 (0 0 0 0 0 0) | 0.25 | 4.0 | 4.0 | 6 | 0.0 / 0.0 | 0.0 | 0.4 | 20.0; 20.0 | 6; 6.5 |
| open2night | line | 6 | 0 | 0.5 (1 0 1 0 1 0) | 16.70 | 6.5 | 8.3 | 3 | 2.5 / 0.5 | 0.0 | 2.4 | 18.9; 18.8 | 6; 6.8 |
| open2night | fixshield | 6 | 0 | 0.0 (0 0 0 0 0 0) | 0.30 | 8.2 | 8.2 | 10 | 0.2 / 0.0 | 0.0 | 0.4 | 19.8; 18.9 | 6; 6.8 |
| open2night | fix | 6 | 0 | 0.0 (0 0 0 0 0 0) | 0.30 | 8.0 | 8.0 | 9 | 0.0 / 0.0 | 0.0 | 0.4 | 20.0; 20.0 | 6; 6.5 |
| open1bare | line | 6 | 0 | 0.5 (0 1 1 0 1 0) | 16.80 | 4.2 | 4.2 | 4 | 0.8 / 0.7 | 0.0 | 3.0 | 19.4; 18.9 | 6; 8.3 |
| open1bare | fixshield | 6 | 0 | 0.0 (0 0 0 0 0 0) | 0.30 | 4.0 | 4.0 | 6 | 0.0 / 0.0 | 0.0 | 0.4 | 20.0; 20.0 | 6; 6.5 |
| open1bare | fix | 6 | 0 | 0.0 (0 0 0 0 0 0) | 0.25 | 4.0 | 4.0 | 6 | 0.0 / 0.0 | 0.0 | 0.4 | 20.0; 20.0 | 6; 6.8 |
| z24a | line | 6 | 0 | 0.8 (0 1 1 1 1 1) | 2.20 | 1.7 | 1.7 | 1 | 1.3 / 1.3 | 0.2 | 3.9 | 19.1; 18.9 | 6; 8.8 |
| z24a | fixshield | 6 | 0 | 0.0 (0 0 0 0 0 0) | 0.30 | 1.0 | 1.0 | 0 | 0.0 / 0.0 | 0.0 | 0.3 | 20.0; 20.0 | 6; 4.4 |
| z24a | fix | 6 | 0 | 0.0 (0 0 0 0 0 0) | 0.30 | 2.0 | 2.0 | 0 | 0.0 / 0.0 | 0.0 | 0.4 | 20.0; 20.0 | 6; 6.8 |
| cornered | line | 6 | 0 | 0.2 (0 0 0 0 0 1) | 1.95 | 4.7 | 4.7 | 5 | 3.8 / 3.8 | 0.7 | 10.3 | 18.2; 15.5 | 0; - |
| cornered | fixshield | 6 | 0 | 0.2 (0 0 0 1 0 0) | 0.05 | 5.2 | 5.0 | 6 | 0.3 / 0.3 | 0.0 | 0.7 | 19.6; 18.8 | 0; - |
| cornered | fix | 6 | 0 | 0.0 (0 0 0 0 0 0) | 0.00 | 5.3 | 5.0 | 6 | 0.0 / 0.0 | 0.0 | 0.5 | 20.0; 20.0 | 0; - |

Read:

- **The line lets the drowned strike first**, as the owner saw: a blow before the first stroke in 28 of its 42 reps; in the
  water the bot's only strokes were the cornered fight's, a second or two late (median 1.85 to 2.2 s from in reach), and where
  none came there, the first stroke was the defend reflex's on land 16 to 17 s later; 2.3 to 10.3 s a rep with a drowned in
  reach in the water and no stroke.
- **The fix strikes first**: no blow before the first stroke in 83 of the two arms' 84 reps (`fixshield`'s `cornered` rep 4, the
  iron pickaxe in hand: the sword taken as the flight began, the drowned's blow came 0.1 s before the swap's cooldown had run;
  a player's swap resets the cooldown too). The first stroke 0.2 to 0.3 s after the drowned is in reach: the reflex tick (250
  ms) that starts the flight; in the hole 0 to 0.05 s (the flight already running). After it every 0.7 to 1.7 s while in reach
  (the knock-back puts it at the edge of the reach, 3.2 to 3.4 off); in every open-water rep of the `fix` arm the drowned at
  it dead in 4 strokes of the iron sword, in the water, the last 3.2 to 4.4 s in. Blows taken: none in all 42 reps of the `fix`
  arm (`fixshield`: 3, one before its first stroke and one after it in the hole, one on land at night).
- **The flight loses nothing**: on land as soon or sooner in every case (open1day 15.0 s to 6.7; z24a 8.8 to 4.4 and 6.8; the
  rest within 0.3 s), the stall watch's cornered fight needed in 1 of the `fix` arm's 42 reps against 25 of the line's.
- No death in any of the 126 reps of these three arms.

### 4.3 The shield in the water

The cornered fight alone (`cshield`, `cbare`: the flight's strokes off, so it comes as often as on the line: 23 fights in 18 reps
and 24 in 17), 6 reps each of `open1day`, `z24a` and `cornered`:

| case | arm | deaths | blows before the 1st stroke | in reach to the 1st stroke, s (median) | strokes | kills | blows all (mean) | shield blocks | idle in reach in the water, s | lowest (mean; min) |
|---|---|---|---|---|---|---|---|---|---|---|
| open1day | cshield | 0 | 1.0 | 1.65 | 2.5 | 2 | 1.8 | 0 | 3.8 | 18.9; 18.9 |
| open1day | cbare | 0 | 1.2 | 1.60 | 2.8 | 3 | 2.0 | 0 | 3.7 | 19.1; 18.9 |
| z24a | cshield | 0 | 2.0 | 4.70 | 3.0 | 3 | 3.3 | 0 | 9.2 | 18.9; 18.9 |
| z24a | cbare | 0 | 2.0 | 4.75 | 2.2 | 0 | 2.7 | 0 | 7.8 | 18.9; 18.9 |
| cornered | cshield | 1 | 0.7 | 2.55 | 4.8 | 5 | 10.5 | 0 | 13.6 | 14.2; 0.0 |
| cornered | cbare | 0 | 0.8 | 2.45 | 5.5 | 6 | 6.3 | 0 | 10.9 | 18.0; 13.3 |

- **The shield between the strokes blocked no blow** in 23 cornered fights: the drowned's blow comes right after the bot's
  stroke, while the shield is down (in `cshield` every blow in the water fell at a sample with the shield down, 916 of 4697
  samples in the water had it up). It held no stroke back either (by its build), and the blows with it were not fewer (10.5
  against 6.3 in the hole, 3.3 against 2.7 at z24a, 1.8 against 2.0 in the open). So `shield` is off by default (section 3).
- On the line the zombie window's shield blocked a few (0.7 a rep in the hole, 1.0 in `open1day`): up for the drowned's swing,
  the sword waiting. Not worth its blows: the line took 3.8 and 2.5 a rep there against 0.0 with the fix.
- **The cornered fight alone does not do it**: its first stroke still waits for the stall watch (1 s standing with one at hand),
  so `cshield` and `cbare` took as many blows before their first stroke as the line (0.7 to 2.0). The flight's strokes are what
  answers the owner.
- `cshield`'s death (`cornered` rep 1): drowning, not the drowned. At 6.5 s the flight's walk to land let go of the jump and the
  bot sank 2 blocks out of the hole into the aquifer under its stone ceiling (y 27.3 to 25.3, 3.5 s, the drowned at 4.7 to 2.4);
  from there "no land within 28: swam 0 blocks away", the air ran out, the `surface` reflex found no way up in its 14 s ("stopped:
  reflex time limit", health 3), dead at air -1/20. 8f's own hazard, before any cornered fight (section 7, point 3); the line's
  and the fix's 12 reps of the hole did not meet it.

### 4.4 The neighbours

One rep of the fix (the branch's defaults) each, one job (`n1`, 25 minutes, test server 2): 28 of 29 run green, 1 red, 3
skipped (the shore drill's cases that are off by default). A second job (`n2`, 5 minutes, test server 2) ran those three
(one rep each) and the red one three times: all green.

| file | test | result |
|---|---|---|
| `drownStuck8f.itest.ts` (8f) | descent, trap, drowned | green: alive, lowest 20, no hit |
| | cornered (the hole with no way out) | green: alive, lowest 20, 0 hits; the flight struck 2 and 2 times on the way, the drowned dead (no cornered fight needed) |
| `drowned.itest.ts` (6d) | deep water at night, two with tridents | green: out onto the west shore, lowest 14.6 (3 hurts, the tridents) |
| | at the surface at night, three without and one with a trident between the bot and the near shore | green: out past them, lowest 15.5 (1 hurt); "struck 4 times at a drowned in reach on the way, 1 killed" |
| | on the shore at night, two with tridents in the water | green: inland out of their throw, lowest 20 |
| | on the shore by day, one with a trident | green: no flight |
| | on the shore at night, a drowned walking up | green: fought on land, never into the water (the defend reflex: "the drowned is back in the water: not gone after", section 7 point 1) |
| `shoreDrowned13a.itest.ts` (13a) | edge, corner, attack | green: out of the water 6.1, 3.9 and 14.8 s in; blows 0, 1 and 1 (13a's fix: attack 0 to 1, lowest 17.5 to 20); corner's blow on land at 26.1 s from a drowned at the water's edge (point 1) |
| | spider, low, push (`n2`) | green: out of the water 6.0, 2.3 and 2.0 s in; lowest 20, 5 (its start) and 4.5; blows 0, 0 and 1 (push: the harness's own blow for the drowned as the feet leave the water) |
| `tridentDodge19a.itest.ts` (19a) | swim, far, shore | green: alive, lowest 10.7, 6 and 7.5, every flight before the first trident, walled out of sight (19a's fix: far lowest 0 to 15) |
| `tridentFight19a.itest.ts` (19a) | the flight arm | green: alive, lowest 20, back on land, the drowned 14.9 off |
| `tridentFlight14n.itest.ts` (14n) | z14a-s1 | green: alive at 14.5, lowest 8.9 (14n's fix: 4.1 to 7.8) |
| `water6i.itest.ts` (6i) | 11 of 12 | green |
| | "6f a1" (a1-lid: at sea under granite, 3 doors) | **red** in `n1`: drowned under the lid, "no door placed: could not get onto the block at (13239, 61, 2766)"; no drowned in the case, no `flee_drowned` in the rep (this round's code did not run). The same red in the same words in 13a's neighbours, and on the line in 8a and 10t (10t's A/B: line 3 of 4, fix 3 of 4). Again in `n2`, 3 reps: **3 of 3 green**, lowest 20, to air 1.0 to 1.1 s |

## 5. Tests

- `npm run typecheck` (`tsc --noEmit -p .`): clean.
- `src/body/drownStrikeDrw1.test.ts` (new, 6 tests) with `drownStuck8f.test.ts` (8f's pure decisions, 7): 13 of 13 green.
  `flightStrikeNow` and `flightTakesWeapon` case by case; `corneredFightOptions` for the line, the fix and the shield's switch;
  `FlightStrikes` on a fake bot (a drowned in reach struck at the first tick and again on the cooldown, the look to it and back,
  none out of reach, with the hand held or paused; a pickaxe in hand: the sword taken at 8 off, the first stroke after its
  cooldown; the knob off: nothing); the cornered fight at a drowned in reach that never swings: the line 0 strokes in 1.2 s
  with the shield up, the fix 2 (the first at once), the shield up between them or not by the switch.
- The whole unit suite once (`tsx --test --test-concurrency=2 "src/**/*.test.ts"`, 23 min): 5,029 tests, 5,022 green, 5
  skipped, **2 red: `src/brain/town/managers.test.ts`** ("the site managers are started once, ..." and "a manager whose process
  ends badly is started again, ..."), the two known red on Windows (child processes and their signals); nothing of this round.
- Server tests: the drill of section 4 (126 reps of line, `fixshield` and `fix`, 36 of `cshield` and `cbare`), the neighbours
  of section 4.4 (all green but `water6i`'s known "6f a1" once, green 3 of 3 again).
- No eval run (the brief asked for the drill and the neighbours; an eval calls a model): what the model reads changed only by
  a clause at the end of a reflex's line and the cornered fight's words (section 6). The next whole runs read it.

## 6. Model-facing text

No line of the prompt, a tool's description or an error code changed. What the model reads in a reflex's line changes so:

- `flee_drowned`'s outcome gets one more clause at its end when the flight struck: "struck N time(s) at a drowned in reach on
  the way[, M killed]" (with more than one drowned struck: "at K drowned"). On purpose: the model's next turn should know the
  flight fought, so it does not plan a fight of its own at the drowned (z24a's turn after the flight: "I am fighting the nearby
  drowned to make the shore crossing safer").
- 8f's cornered fight: "fought back at the drowned at hand with `<weapon>` and the shield: ..." says "and the shield" only when
  the shield is carried and `shield` on; by default it is off, so the line no longer names the shield. Its end from
  `shield.ts fightMeleeWithShield` when the mob died, for this fight only (`onCooldown`): "killed it with N hits, on the
  cooldown" (with the shield on: "..., the shield between the strokes") in place of "the shield between its swings". Every
  other caller's words are as before.

## 7. Open points, each with a recommendation

1. **At the shore on land the defend reflex lets a drowned in the water go** ("the drowned is back in the water: not gone
   after", 6d; z23e at 47.55, and seen in the drill's `open*` reps after the bot was out). The bot on the bank, the drowned in
   the water within the sword's reach, strikes it may take with no stroke back. Recommendation: a narrow later round, the
   defend reflex striking a drowned in reach from dry land on the cooldown without a step toward the water (6d's "never into the
   water" kept); not this round's (the defend lines of `reflexes.ts` were not mine to change beyond the drowned lines, and the
   owner's case was the water).
2. **The `surface` reflex strikes nothing** (z18c-s3 at 62.29: hurts under water in `surface`, not in `flee_drowned`). With
   `FlightStrikes` only in the flight, a drowned at a bot that rises for air strikes at will. Recommendation: in a later round,
   start `FlightStrikes` beside the `surface` reaction too (a class that is ready for it: start, pause, stop, its text); it is
   `breathing.ts`'s and `reflexes.ts`'s, not this round's files.
3. **8f's hole: the walk to land let go of the jump** (`cshield`'s death, section 4.3): the bot sank from the hole into the
   aquifer under its stone ceiling, found no land within 28, and drowned in the `surface` reflex's 14 s. Not the drowned's
   blows, and before any cornered fight; the line's and the fix's 12 reps of the hole did not meet it. Recommendation: a
   narrow round with 8f's `cornered` place repeated (12 reps or more) to see how often, then hold the jump in the flight's legs
   in the water under a ceiling; the `surface` reflex's way up was blocked by the ceiling.
4. **The swap to the sword costs one cooldown** (`fixshield`'s `cornered` rep 4: the iron pickaxe in hand, the sword taken as
   the flight began, the drowned's blow 0.1 s before the swap's cooldown had run). A player's swap resets the cooldown too.
   Recommendation: keep (vanilla); the weapon is already taken at 8 off when the drowned comes from further.
5. **z24a's stall was not met in the place as saved**: from the run's flight start (9.4 off) the flight got out onto the bank
   in 6.6 s with the drowned never in reach (the world was saved hours after the run's 167 min; the bank may have changed).
   The `z24a` case starts with the drowned where it struck from. Recommendation: none now; the next whole run's traces show
   whether a flight still stands at a bank with a drowned at it.
6. **The first stroke waits for the reflex tick** (0.2 to 0.3 s in the open: the flight starts at a tick of 250 ms; the
   strokes then run on physics ticks). Recommendation: keep; the drowned's own first blow in the drill never came that early.
7. **The drill counts every health drop as a blow** (drowning's too: `cshield`'s death). Recommendation: if the drill is used
   again for a hole, count the drowned's blows by the damage's source (the `damage_event`'s source id) apart from drowning.
8. **The shield in the water**: off by default on the measurement (section 4.3). Recommendation: keep off; the knob stays for
   a measurement. `drownStuck8f.itest.ts`'s `cornered` test is still named "the shield and blows back" and asserts only that
   the bot lives; its name is 8f's (not renamed: not this round's file).
9. **Five of this round's jobs ran on test server 2**, which the brief named as another round's (section 9): its lock was
   free at each claim and the runner takes the first free slot. Recommendation: the coordinator checks whether a round still
   wanted test server 2's world as it was; a switch for the slot in `test:file` (or a kept server named by the round) would let
   a round keep to its own.

## 8. Files and lines

- `src/body/waterThreats.ts`: the header's imports (`shield.ts strike`, `threats.ts deathOf` and `isDead`, `vanilla.ts
  entityInReach`, `items.ts equipUnlocked`); `fleeDrowned`'s import of `combat.ts` (`chooseWeapon` and now `cooldownMs`, at run
  time as `fightCornered` does); the drw1 block before 8f's section (`drownedStrikeKnobs`, `setDrownedStrikeArm`, `STRIKE_READY`,
  `STRIKE_LOOK`, `flightStrikeNow`, `flightTakesWeapon`, `corneredFightOptions`, `FlightStrikes`); `fightCornered`'s options and
  its words; `fleeDrowned`'s start, pause, words and stop of the strokes.
- `src/body/shield.ts`: `MeleeShieldOptions.onCooldown` and `shieldBetween`; in `fightMeleeWithShield` the window open with
  `onCooldown`, the raise only with `shieldBetween !== false`, and the kill's words of a fight on the cooldown. Only
  `waterThreats.ts fightCornered` passes either.
- `src/body/drownStrikeDrw1.test.ts` (new): the pure decisions and `FlightStrikes` on a fake bot.
- `src/body/drownStrikeDrw1.itest.ts` (new): the drill of section 4.
- `src/body/testing/fixtures/sites/drw1-z24a-shore.json.gz` (new): z24a's bank, read offline from a copy of the run's region
  file.
- `src/body/reflexes.ts`: **no line touched**. `flightStall.ts`: not touched.

## 9. Test servers

This round made no test server: the runner (`npm run test:file -- --keep`) gave each job the first free slot whose server was
up, healthy, of the tests' seed and kept with `--keep` by an earlier run, its lock free at the claim. So the jobs ran on:

- **test server 5** (127.0.0.1:25805, RCON 127.0.0.1:25905): the first tries (`smoke` to `smoke4`) and `m-line`;
- **test server 4** (127.0.0.1:25804, RCON 127.0.0.1:25904): `m-fix` (the `fixshield` arm);
- **test server 2** (127.0.0.1:25802, RCON 127.0.0.1:25902): `m-cshield`, `m-cbare`, `m-fix2` and the neighbours' jobs `n1` and `n2`.

The brief named test servers 1, 2, 3 and 8 as the other rounds'. Test server 2's lock was free each time (24c4 and 24d2, whose
worktrees are gone by now, may have kept it); the runner has no switch to name a slot, and its claim takes the first free one.
These jobs laid their drills' arenas and places into test server 2's world. All three are left up (`--keep`), their locks given
back at each job's end (`n2` the last). **Kept**: test servers 5, 4 and 2, each as this round's jobs left it. Test
server 2 is another round's again now (its lock names `rcl1`'s `npm run test:file`): this round does not touch it any
more. Test servers 5 and 4 were free and up at the round's end; the drill lays its places anew each rep, so any kept test
server of the tests' seed runs it again.

## The coordinator's review

The round's base was main `7f651a3b`. The review checked the branch as committed (`efe8fe70`), then merged main into it (`4b87651f`). main had 24d2 and 24c4 by then, and the merge gave no conflict: 24d2 is all `gatherFood.ts`, 24c4 all `blazeCage.ts`.

- `npx tsc --noEmit` is clean after that merge.
- **Unit tests:** 331 of 331 across the 51 files that import `waterThreats`, `shield` or `flightStall`. `drownStrikeDrw1.test.ts` is among them.

### The code read
- **`waterThreats.ts`:**
  - `drownedStrikeKnobs` is `{ flight: true, cornered: true, shield: false }`.
  - The pure `flightStrikeNow`, `flightTakesWeapon` and `corneredFightOptions`.
  - `FlightStrikes`, started and stopped by `fleeDrowned` only, and paused through 8f's cornered fight.
  - Each physics tick, `FlightStrikes` does this:
    - It takes the weapon into the hand within `STRIKE_READY` (8), under the hand's lock.
    - It strikes the nearest drowned within the sword's reach and in sight, by `vanilla.ts entityInReach`, on the weapon's cooldown, through `shield.ts strike`.
    - It looks back along the leg on the next tick unless the leg turned the look itself.
  - It never strikes while the hand is held (a dig, a block set, an equip), while an item is in use, or from a boat. It does not chase, and the flight's legs are unchanged. This keeps 6d's "away from drowned" and the 19a and 14n trident flights.
- **`shield.ts`:**
  - Two options, `onCooldown` and `shieldBetween`, and the kill's words of a fight on the cooldown.
  - Only `fightCornered` passes them. Every other caller of `fightMeleeWithShield` keeps 7s's zombie window and its words.
- **Not touched:** no line of `reflexes.ts` or `flightStall.ts`. The defend reflex and the answer to hits on land are as before.
- **The shield:** the switch is off by the round's measurement. 0 blocks in 23 cornered fights, and no fewer blows with it. 7s's window for the zombie kind on land is untouched.

### Server test
`drownStrikeDrw1.itest.ts`, `DRW1=open1night,z24a,cornered DRW1_REPS=2 DRW1_ARM=fix`, behind the gate. It ran on test server 3, kept by 24c4's review with no job; it stays up.

| Case | Rep | Outcome | Blows before the first stroke | In reach to stroke | Strokes, landed, kills | Blows in all | Lowest | On land |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| open1night | 1 | alive | 0 | 0.4 s | 4, 4, 1 | 0 | 20 | 7.4 s |
| open1night | 2 | alive | 0 | 0.3 s | 4, 4, 1 | 0 | 20 | 7.3 s |
| z24a | 1 | alive | 0 | 0.3 s | 2, 2, 0 | 0 | 20 | 6.6 s |
| z24a | 2 | alive | 0 | 0.3 s | 2, 2, 0 | 0 | 20 | 6.6 s |
| cornered | 1 | alive | 0 | 0 s | 5, 5, 1 | 7 | 17.8 | never |
| cornered | 2 | alive | 0 | 0 s | 5, 5, 1 | 0 | 20 | never |

These agree with the record's `fix` arm in every case but one.

`cornered` rep 1 took 7 blows (lowest 17.8, alive), none before the first stroke, with 11.2 s idle in reach in the water. They fell between its strokes at 14.1 and 27.7 s, while the `surface` reflex had the body (16.0 to 27.2 s, the air at 9 of 20). The air never ran out, so these were the drowned's blows, not drowning. That is open point 2 met in the review: the `surface` reflex strikes nothing.

### Model-facing text
- `flee_drowned`'s outcome gets "struck N time(s) at a drowned in reach on the way[, M killed]".
- 8f's cornered fight no longer names the shield by default, and its kill says "on the cooldown".
- No prompt, tool description or error code changed, and the request snapshot is unchanged. Watch the words in z25.

### Open points
All are taken with the round's recommendations, by the owner's standing word.
- **Points 1 and 2** go together as round drw2, under the same word of the owner ("strike as soon as the mob is in reach"):
  - on land at the shore, a drowned in the water within reach is struck from dry land on the cooldown, never with a step into the water;
  - the `surface` reflex strikes too (`FlightStrikes` beside it).
  The review's `cornered` rep 1 shows point 2.
- **Point 3** (the walk to land in 8f's hole lets go of the jump, 1 death in 36 of the hole's shield reps) stays a candidate. No run showed it.
- **Points 4 to 8** are kept as recommended: the swap's cooldown is vanilla, the reflex tick stays, the drill's count of blows stays as written, and the shield stays off.
- **Point 9** (test server 2): the drills lay their places anew each rep, and no round needed test server 2's world as it was. Kept servers of the tests' seed are shared by design.

Merged.
