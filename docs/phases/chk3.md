# Round chk3: four server tests red on main, green before the owner's merge

Branch `rework/phase-chk3` from main `1fd351c3`, worktree `.worktrees/chk3` (`.env` copied, `node_modules` a junction). Beside
chk2 (its three reds before `f86069d7`): none of its files touched. Server jobs one at a time behind the CPU gate
(`tools/coordinator/gate.mjs`), each with `--keep`. The runner takes whichever kept test server no job holds: chk3's jobs ran on
test servers 1 to 7 (25801 to 25807), all left up by earlier runs with `--keep` but 6, which j8 made; all stay up. Scratch, not
committed: the session's scratchpad `chk3/` (the job script `job.sh`, the chains, every job's log `j*.log`, the list `jobs.txt`).

The coordinator's final check before z25 (2026-12-09) found four server tests green on `7f651a3b` (twice) and on `f86069d7`
(twice) and red on main (twice). After `f86069d7` came the owner's GitHub line (mrg2), held1 and swim1.

**The owner's two orders of 2026-12-10** (through the coordinator, in the middle of the round; they override the brief):

> "The tests are there to check behaviour, after all; if they then fail, it's rather the bot's behaviour that is wrong
> because of new changes, isn't it? The digging right at the shore: the rule is only meant to apply to buildings and not
> just whenever he wants to dig something there, that has to be fixed. That he no longer walls himself in or eats in
> fights must not happen either if it worked before, and it has to be fixed."

1. site1's gathering margin holds in building work only (section 5).
2. Fix the behaviour, not the tests; a test changes only where its setup is shown broken, with the evidence (sections 2 to 4).

## 1. The four reds and what broke them

| Test | Broken by | How it is known | What changed |
| --- | --- | --- | --- |
| `blazeCrowd.itest` "burning at low health among blazes (5l)" | no change after `f86069d7`: a race in the reflexes' first two seconds that both lines lose now and then, more often under load | the tick read out rep by rep; `f86069d7`'s `src` run in the same drill under the same load (section 2) | the bot: the crowd's break-off before the guard (`crowdFirst.ts`, knob `crowdFirstKnobs.overGuard`) |
| `lipReach24b3.itest` "z24c fix 6" ("the shield on") | no change after `f86069d7`: the test's kit puts the shield on before the client holds it | the same failure on `f86069d7` (the coordinator's run pre2, "deep fix 8"); no change since touches the off hand or the kit; the client seen holding no shield right after the gives (section 3) | the test's kit (setup) |
| `spawnerFacts.itest` "the spawn volume" ("a spawn at 7, 0 across") | no change after `f86069d7`: the test's watch counts blazes that are no spawn | the place of the counted blaze; a drill that brings it back; the line's own runs count such blazes too (section 4) | the test's watch and cleanup (setup) |
| `builtGuard.itest` "a road of gravel and a bank" | site1 (mrg2), `siteRules.ts`: the gathering margin for every task | the refusal's words; the knob (section 5) | site1's rule, by the owner's word: building work only (`siteRulesKnobs.gatherBuildingOnly`); the test as it was |

## 2. blazeCrowd: the break-off lost to the guard

### 2.1 The case

The test: three blazes summoned round the bot at (6, 2), (-6, 2) and (0, -7), 2 up; health 12 by an 8 of damage, set alight, the n3
kit; the reflexes on for 40 s. It wants a break-off (walls, a meal, the fire waited out) and the bot alive. main's red (the
coordinator's run `cmp/main`): no reaction at 1.1 s, a guard from about 1.5 s ("a blaze's burst due from 7.3 blocks; shield raised
4.2 s"), then `off_blaze_rim`, the guard again, a meal: alive at 16, no break-off. `7f651a3b` and `f86069d7`: a break-off before
1.1 s.

### 2.2 What it is

The break-off's rule (5l, 5n; `reflexes.ts`): health 16 or less, 6 or more lost within 5 s, two or more shooters **known** in sight
(12m, the owner's word: a mob seen, heard with nothing between, its hit, its shot). The guard (5j, shield.ts) at a burst due or a
fireball coming stands before it in the tick, and a guard holds the body up to 8 s without the break-off being asked.

The drill `burnCrowdChk3.itest.ts` is the test's case as reps (12 s each; the first reaction and when, whether a break-off came),
`CHK3_HOG` holds the process's thread 150 ms of every 250 ms while the reflexes run, as the coordinator's load of eleven test
servers does. The tick read out (a temporary line, not committed: every blaze and how it is known):

- the tp's yaw faces the bot away from all three blazes; none is seen at the start. They become known by their sounds (heard),
  the look turns to one and sees it, the next one's sound comes;
- a blaze's burst is due, or its first fireball comes, 1.2 to 2.5 s after the reflexes' start (the guard's first starts in the
  drill's reps: 1.16, 1.43, 1.43, 1.67, 1.68, 1.70, 1.71, 2.47 s);
- the health climbs back by 1 every half second (a full food bar), over 16 at about 2 s; the 8 of damage leaves the 5 s window at
  about 3.5 s.

A rep in which the second blaze is not known when the first burst is due starts the guard. The guard's branch stands before the
break-off's in the tick, so even a tick at which both hold gives the body to the guard (j8, knob off, rep 9: at 1.70 s one blaze
seen and one heard, health 15.2, 8 lost within 5 s: health, loss and two blazes known as the break-off asks; the guard took the
tick, "a blaze's burst due from 7 blocks"). The guard holds the body about 4 s; when it ends the health is over 16 and the loss
within 5 s under 6, and no break-off comes for the rest of the 40 s (j7's `main-hog3` rep 7 the same, its guard at a fireball
coming at 1.70 s).

### 2.3 Not a change of main

- None of the changes after `f86069d7` is on this path: pvp1's `strikeBack` returns where no player hit the bot; the stuck
  check's chore gate is off in every server test (`stuckBody()` "off" unless set) and holds only `WARDEN_CHORES` (`break_off`,
  `guard` and the meal are none); held1 acts at `fleeWith`'s held end only; swim1 in water only; nothing of perception, hearing,
  the guard or the break-off changed.
- `f86069d7`'s whole `src` checked out in the worktree and the drill run under the same load (j4, j5): the same race.

| Arm (drill, load emulated) | Reps | No break-off within 12 s | The guard first |
| --- | --- | --- | --- |
| main, no load (j1) | 4 | 0 | 0 |
| main (j3, j6, j7) | 26 | 4 | 5 |
| `f86069d7` (j4, j5) | 20 | 1 | 1 |
| chk3, knob off (j8) | 16 | 1 | 1 |
| chk3, knob on (j9, j25) | 48 | **0** | 1 (cut after 0.37 s, the break-off at 1.80 s) |

main 4 of 26 against `f86069d7` 1 of 20 is within chance (Fisher's p about 0.4); the coordinator's two reds on main and four greens
on the line are the same race under heavier load.

### 2.4 The change

`crowdFirst.ts` (new), `crowdFirstKnobs.overGuard` (on): where the crowd's break-off holds at a tick, a guard does not begin (the
break-off's branch takes the tick), and a guard under way is cut for it ("health falling fast among shooters: the walls first",
its walls at the next tick, no quiet half second between). The break-off's reading moved unchanged into
`Reflexes.crowdBreakOffNow`, read once a tick for both. Where it does not hold (one shooter known, no blocks, walls that cannot go
up, health over 16), the guard is as before. The owner's rules stay: only known mobs count (12m), the walls only where they go up
(7d), walking shooters are fled (6x), among many blazes the walls through the fire (10e).

Model-facing text: the cut guard's reflex event now ends with "stopped: health falling fast among shooters: the walls first"
where the guard gave way (a line the model reads in a program's events). Nothing else.

### 2.5 Measured

The drill under the emulated load, line against fix (the table in 2.3):

| Arm | Reps | No break-off within 12 s | The guard first | The break-off's start |
| --- | --- | --- | --- | --- |
| the line: main, `f86069d7`, chk3 with the knob off (j3 to j8) | 62 | 6 | 7 | |
| chk3, the knob on (j9, j25) | 48 | **0** | 1, cut for the break-off | the first reaction in 47 of 48, 0.4 to 1.7 s in |

Fisher's exact test, one-sided: 0 of 48 against 6 of 62, p about 0.03; against main's 4 of 26 alone, p about 0.013.

`blazeCrowd.itest.ts` whole on the fix, twice (j10 beside `breakOff.itest.ts` and a 12h file; j22 alone): "burning at low health
among blazes" green both times, the break-off its first reaction:

- j10: "health 13/20, 8 lost in 5 s, on fire, 2 shooters in sight; walled in where it stood (10 blocks placed); the fire out,
  health 13 to 16", then "eat: ate cooked_beef", alive at 20 (as on `7f651a3b` and `f86069d7`, each run of theirs the same);
- j22: "health 16/20, 11 lost in 5 s, 2 shooters in sight; walled in where it stood (10 blocks placed); the fire out, health 16 to
  19", alive at 20. No meal: the meal reflex asks for a bar at 14 or under, under 18 while hurt, or a health under 14 with the
  bar not full; this break-off began at 16 and healed to 19 with the bar at 18 or more.

The break-off's own tests in the file ("the break-off's walls", "the break-off's meal", "several blazes at once", "a program at a
crowd of blazes") green both times. Two reds in those runs, neither the knob's:

- "gathering what a fight left (5l)" (j10, j22): `timed out waiting for: the blaze killed`, the same message as on `f86069d7`
  (the coordinator's run pre). The bot's health there stays at 19 or more (1 of damage a blaze), so the break-off never holds and
  `guardGivesWay` is false at every tick: the knob cannot reach the case. Measured as a drill of its own, `gatherChk3.itest.ts`
  (the test's three blazes as reps, without the file's tests before it): all three killed in 6 of 8 reps with the knob on (j30),
  4 of 8 with it off (j31), 3 of 8 on `7f651a3b`'s `src` (j34). The same miss on every line; section 7, point 1.
- `breakOff.itest.ts` "the break-off back into its walls (5n)" (j10): "4 blocks placed" where it wants 2; red on `7f651a3b` with
  the same words (the coordinator's run base).

The neighbours of the guard and the blaze fight (the brief's "the guilty change's own drill"; there is none, no change being
guilty, so the files nearest the change): `blaze.itest.ts` (j23) 15 of 17, its two reds ("projectile: a skeleton shooting from a
pen", "plain full-charge hits on the blaze") red on `7f651a3b` and on main as well (the coordinator's runs); `blazeRim11y.itest.ts`
(j24) 5 of 5.

## 3. lipReach24b3: the kit's shield

### 3.1 The case

The red is in the test's kit, before a rep begins: `timed out waiting for: the shield on` at `kit (lipReach24b3.itest.ts:117)`, the
wait after the kit's `readyShield`. The coordinator's runs of 2026-12-09 (16 reps a run, all on a machine with eleven test servers):

| Line | Runs | Reps red, and where |
| --- | --- | --- |
| `7f651a3b` | 2 | 0 of 32 |
| `f86069d7` | 2 | 1 of 32 ("deep fix 8", the same message) |
| main | 1 (cmp) + 1 (chk1's whole run) | 1 of 16 ("z24c fix 6"); chk1's run "z24c fix 4" and "fix 5", their messages not kept |

### 3.2 The cause: the setup

The kit gives the items by RCON commands (four `item replace`, 17 gives, then `give shield 1`) and calls `readyShield` once, right
after the last answer. `readyShield` puts on a shield the client carries; with none carried it returns false and does nothing. The
client gets the items over the game's own connection, which may come after the commands' answers. Where the client held no shield
yet, nothing put one on, and the 4 s wait ran out.

- Seen: chk3's kit logs what the client held right after the gives. In lipReach's own runs (j15, j16, j28: 32 kits) the client
  held **0 of the 3 shields** right after the gives three times: twice in j16, whose kit then waited and put the shield on, and
  once in j28 on the kit of before, which then failed with main's words (`timed out waiting for: the shield on`, "deep fix 2").
- Not a change of main: the same failure on `f86069d7`; nothing between `f86069d7` and main touches the off hand, `readyShield`,
  the kit or the arena (`git diff f86069d7 1fd351c3`: the only new off-hand lines are in other tests; swim1's `equipUnlocked` is
  a tool for a dig in water).
- So the test's setup is broken (it reads the client's inventory before the client has it), not the behaviour under test (the
  escape's edge, which the rep measures only after the kit).

### 3.3 The change

`lipReach24b3.itest.ts`'s kit: it waits until the client holds the three shields (10 s at most), then calls `readyShield` until
the off hand holds one (8 s at most), each try after the first said in the log. `LIP24B3_KIT=line` is the kit of before.
`shieldKitChk3.itest.ts` (new) is the kit alone as a drill. No change of the body.

### 3.4 Measured

| Arm | Kits | The shield on within 4 s | The client held no shield right after the gives |
| --- | --- | --- | --- |
| the kit drill, line (j26) | 40 | 35 | 5, the five misses |
| the kit drill, fix (j27) | 40 | **40** | 2, waited for and then put on at the first try |
| `lipReach24b3.itest`, line kit (j15, j28) | 24 | 23 (the red: "deep fix 2", `timed out waiting for: the shield on`) | 1, the red |
| `lipReach24b3.itest`, fix kit (j16) | 8 | **8** | 2, put on |

Fisher's exact test, one-sided, on the drill: 0 of 40 against 5 of 40, p about 0.03. Every miss of the line is a kit at which
the client held none of the shields yet; no rep of the escape itself changed (each rep's measure lies after its kit). The kit
drill's first runs (j13, j14, 20 reps an arm with the load emulated) were not faithful: a rep's death left its items where the
next rep respawned, and the bot picked them up before the gives (20 of 20 in both arms); the drill now kills the dropped items
at the stand before the gives.

## 4. spawnerFacts: blazes that are no spawn

### 4.1 The case

`spawnerFacts.itest.ts` (5w) measures a blaze spawner in a walled Nether site at (1200, 60, 1200), 24 across, barriers round. Its
watch counts every blaze that comes into the client's view (`entitySpawn`) as a spawn of the spawner. main's run: the volume
measure, `"dx":[-3.75,7]`, failed with `a spawn at 7, 0 across` (a spawner's spawns lie within 4 across: SpawnRange 4, read by the
file's first test).

### 4.2 The cause: the setup

- The counted blaze stood at exactly (7, 0, 0) from the spawner's centre: the cell to which the file's last measure (the nearby
  cap) moves its six blazes (`tp @e[tag=held] X + 7.5, Y, Z + 0.5`; summoned with `NoAI:1b, PersistenceRequired:1b`). It was no
  spawn: a spawner puts none 7 off.
- main ran on test server 8, kept up; 7f651a3b's run of the same file had ended there about 65 minutes before (the coordinator's
  lane 8: `base/spawnerFacts`, then `main/spawnerFacts`). Its cleanup killed the six (`kill` in the
  site's box), then the arena's reset, then the forceload removed.
- The line counts such blazes too: 7f651a3b's cage measure (`"dz":[-2.09,126]`, a `-5` level) and f86069d7's room measure
  (`"dz":[-2.1,127]`) each counted a blaze 126 to 127 off along z and 5 below, a fortress's blaze at the edge of the client's
  tracking range; those measures have room for one stray, so they stayed green.
- Not a change of main: between `f86069d7` and main nothing in the test's path changed (`git diff f86069d7 1fd351c3` on the test,
  the arena, `src/server`: only chk1's twelve slots in `testSlots.ts`).

How one of the six outlived the kill: a mob that is killed dies for 20 ticks and is saved with its chunk while it dies; where the
chunk is let go before those ticks are over (on a loaded server the reset between the kill and the forceload's removal can take
less than 20 of its ticks), the next load of the chunk brings it back into view, dying. `spawnerLeftChk3.itest.ts` (new) shows it:
six blazes summoned as the cap measure summons them, seen, killed, the bot away to the overworld and the chunks let go (line: at
once; fix: 3 s after the kill), 3 s later the chunks loaded again and the bot back for 5 s.

| Arm (j17b, j17c) | Reps | The six killed back in view | as what | The server's count of them (`execute if entity`) |
| --- | --- | --- | --- | --- |
| line: let go at once | 6 | all six in 6 of 6 reps (36 of 36) | at exactly (7, 0, 0), NoAI, health 0 | 0 |
| fix: let go 3 s after the kill | 6 | 0 of 36 | | 0 |

Both arms also saw 4 to 8 of the world's own blazes a rep (health 20, no NoAI), 23 to 64 blocks across from the cell: a fortress's,
beyond any site of 24 across.
The server never counts a dying mob, so the measures' server counts stay right; only the client's watch counted them.

### 4.3 The change (the test's watch and cleanup)

- The watch leaves out a blaze that appears beyond the site's barriers (`insideTheSite`, the site's box) and one with NoAI in its
  metadata (`heldBlaze`: mob flags at index 15, bit 1; the cap measure now checks that its six read so), each said in a line
  (`FACTS not the spawner's: ...`). A spawner's spawn can be neither.
- The cleanup waits `DEATH_MS` (3 s) after its kill before the chunks are let go, and the start waits as long after laying the site
  and kills what came with the chunks, before the first measure.
- `SPAWNER_FACTS_ARM=line`: the watch and the cleanup of before.

No change of the body.

### 4.4 Measured

| Arm | Runs | Tests | The volume | Blazes left out, and why |
| --- | --- | --- | --- | --- |
| line (`SPAWNER_FACTS_ARM=line`, j17, server 2) | 1 | 8 of 8 | 120 spawns, dx -3.86 to 3.74, dz -3.75 to 3.70 | (the line counts all) |
| fix (j18, server 3) | 1 | 8 of 8 | 121 spawns, dx -3.39 to 3.71, dz -3.57 to 3.54 | none came; the cap measure's six read as held |
| fix (j29, server 5) | 1 | 8 of 8 | 121 spawns, dx -3.80 to 3.11, dz -3.68 to 3.77 | none came; the six read as held |

The drill of the mechanism (4.2): line 36 of 36 back in view, fix 0 of 36. main's red is not drawn again on demand: it needs a
kept server whose last run of the file let its six go dying, and the runner hands out whichever kept server is free.

## 5. builtGuard: site1's margin in building work only

### 5.1 The case and the cause

The test (w23): a road of gravel three wide and nine long before the bot, kept by `keepClear` as `road-1`, and a bank of six gravel
eight blocks farther off; a survival task's `mc.collect("gravel", 4)` is to take the bank's, `mc.mine` to refuse a cell of the road,
and the road to lie as it lay. On main the collect came back `not_found: mined 0 of 4 gravel; ... nothing is gathered within 16
blocks of a building site (road-1) ...`: site1's gathering margin (mrg2, `siteRules.ts`, the owner's word of 2026-12-08 after the
beach village) held for every agent of the process once a site was known, a survival task's gathering too. The knob says it:
`siteRulesKnobs.gather` off, the collect takes the bank's.

### 5.2 The change (the owner's word of 2026-12-10)

`siteRulesKnobs.gatherBuildingOnly` (on): the margin holds in building work only, the same building work site1's other rules
already ask (`siteWork()` in `api.ts`: a task that builds or a part of one, `isBuildingTask`, or a build site being tidied,
`siteTidy`). `gatherHolds(building)` in `siteRules.ts` is asked by `gatherLeftOut` (mc.collect's search) and `digStartRefusal`
(mc.digDown, mc.stripMine), which now takes the task's building work as its fourth argument. Outside building work mc.collect,
mc.digDown and mc.stripMine gather near a site as before site1. Untouched: a building's, a road's and a wall's own cells stay
guarded for every agent (`keepClear.ts guardedAt`, w17: mc.mine refuses a road cell, the walk digs none), the water rule and the
chests' rules (building work only, as site1 made them). The owner's word stands in `siteRules.ts`'s header; AGENTS.md section 8's
sentence on the margin says the same now.

Model-facing text: `SITE_RULES_SAID` is unchanged. It is read only where the model builds (the planner's answer in
`packageTools.ts`, a district's in `townTools.ts`, the planning step's hint for a building task), and there the margin holds as it
said. The refusals of mc.collect ("nothing is gathered within 16 blocks of a building site ..."), mc.digDown and mc.stripMine are
no longer said outside building work (there is nothing to refuse).

`builtGuard.itest.ts`: the w23 test as it was (no change of its geometry or its assertions). A test added: the same road and bank in
building work (`tidyBuildSite(bot, true)`): mc.collect comes back `not_found` with site1's words (`nothing is gathered within 16
blocks of a building site (road-1)`), the bank and the road lie as they lay. `CHK3_SITE_ARM=line` sets the knob off for the
measure.

### 5.3 Measured

| Arm | Runs | w23's road and bank | chk3's road and bank in building work | the other two |
| --- | --- | --- | --- | --- |
| line (`gatherBuildingOnly` off, j12) | 4 | red 4 (`not_found: mined 0 of 4 gravel`, main's message) | green 4 | green 4 |
| fix (j11) | 4 | green 4 (`mined 4`; the road cell refused; with no bank `not_found`) | green 4 | green 4 |

site1's own drill, `siteRules.itest.ts`, twice on the fix (j20, j21): 9 of 9 both times. Its cases run as building work
(`tidyBuildSite(bot, true)` before each): the fix arms refuse as before, the line arms (site1's knobs off) take as before.

## 6. Tests

- `npx tsc --noEmit -p .`: clean, after the last edit.
- Unit tests of the touched files and their nearest readers (`siteRules.test.ts`, `crowdFirst.test.ts`, `packageTools.test.ts`,
  `townTools.test.ts`): 51 of 51.
- The whole unit suite once, `tsx --test --test-concurrency=2 "src/**/*.test.ts"` (npm test's files), on the final code (comments
  changed since): 5229 tests, 5222 pass, 5 skipped, 2 fail: the known two of `src/brain/town/managers.test.ts`.
- Server tests, each `npm run test:file -- --keep` behind the gate (the job's name, its arm, the result):

| Job | File (arm) | Result |
| --- | --- | --- |
| j1, j2 | `burnCrowdChk3` and `blazeCrowd` on main, no load | 4 of 4; 10 of 10 |
| j3 to j9, j25 | `burnCrowdChk3` (main, `f86069d7`, knob off, knob on; the load emulated) | every rep passes (the drill measures); section 2 |
| j10 | `blazeCrowd`, `breakOff`, a 12h file (fix) | 14 of 16: "gathering what a fight left", "the break-off back into its walls" (both on a line before too) |
| j22 | `blazeCrowd` (fix) | 9 of 10: "gathering what a fight left" |
| j23 | `blaze.itest.ts` (fix) | 15 of 17, the two reds of `7f651a3b` and main |
| j24 | `blazeRim11y.itest.ts` (fix) | 5 of 5 |
| j30, j31 | `gatherChk3` (knob on, off) | every rep passes (the drill measures); section 2.5 |
| j32 | `skeletons8v.itest.ts` (fix) | 15 of 15; no guard cut for a break-off in any case |
| j33 | `blazeCage.itest.ts` (fix) | 9 of 9; no guard cut for a break-off |
| j34 | `gatherChk3` on `7f651a3b`'s `src` (checked out for the job, `src` put back after: no change left) | every rep passes (the drill measures); 3 of 8 all killed |
| j11, j12 | `builtGuard.itest.ts`, 4 runs an arm (fix; line) | 4 of 4 each run; 3 of 4 each run, the w23 test red with main's words |
| j20, j21 | `siteRules.itest.ts` (fix) | 9 of 9, twice |
| j13, j14, j26, j27 | `shieldKitChk3` (line, fix; 20 reps with the load, then 40 without) | every rep passes (the drill measures); section 3.4 |
| j15, j28 | `lipReach24b3.itest.ts`, the kit of before | 8 of 8; 15 of 16, "deep fix 2" red with main's words |
| j16 | `lipReach24b3.itest.ts`, chk3's kit | 8 of 8 |
| j17 | `spawnerFacts.itest.ts` (line) | 8 of 8 |
| j18, j29 | `spawnerFacts.itest.ts` (fix) | 8 of 8, twice |
| j17b, j17c | `spawnerLeftChk3` (line, fix) | every rep passes (the drill measures); section 4.2 |

## 7. Open points

1. **"gathering what a fight left (5l)"** (`blazeCrowd.itest.ts`): red in the file's runs on `f86069d7` (1 of 2) and on chk3 (2 of
   2), green on `7f651a3b` (2 of 2) and main (2 of 2); in the drill `gatherChk3` a blaze left alive in 4 of 8 reps on the line and
   2 of 8 with the knob, and in 5 of 8 on `7f651a3b`'s `src` (j34), the line the coordinator compares against. Each miss: the
   defend reflex's walk to a rod after a kill takes the bot 2 to 4 blocks from where the test summons the next blaze, its hit (a
   `damage` command "by" the blaze) is read as a shot from 4 blocks (`take_cover`, no cover found), and nothing fights a blaze
   that does not move (NoAI). Not one of the four, and not the knob's (the health stays at 19 or more), and not new: the drill
   misses as often on `7f651a3b`. In the whole file the test passed 4 of 4 on `7f651a3b` and main and failed 3 of 4 on `f86069d7`
   and chk3, few runs for a miss this common in the drill; why the file's runs differ from the drill's is not known.
   Recommendation: a round of its own on the test's setup (each blaze summoned beside the bot where it stands then, or the rods
   gathered only after the third kill), with the owner asked first whether a blaze that hits from 4 blocks and does not move is to
   be fought rather than hidden from; not a change of the body in passing.
2. **"the break-off back into its walls (5n)"** (`breakOff.itest.ts`): "4 blocks placed" where it wants 2, red on `7f651a3b` with
   the same words. Recommendation: a round of its own; it is older than the line the coordinator compares against.
3. **`blaze.itest.ts`'s two reds** ("projectile: a skeleton shooting from a pen", "plain full-charge hits on the blaze"): red on
   `7f651a3b` and on main too. Recommendation: as 2.
4. **The crowd's race, what is left of it.** The break-off still needs two shooters known (12m, the owner's rule); a rep in which
   the second blaze becomes known only after the health is back over 16 gets no break-off with the knob on either. None in 48
   reps. Recommendation: keep the rule; watch `break_off` against `guard` in the blaze fights of the next whole runs.
5. **Building work for site1** is site1's own definition: a task the router gives the building group (else the goal's words) or a
   part of one, or a build site being tidied. A sub-agent that fetches sand for a build is building work only where its part is
   routed so. Recommendation: keep; look at the next building run's gatherers.
6. **`readyShield` right after the gives** stands in 67 server-test files that give a shield by command (173 call it). Only
   lipReach24b3 was shown to fail on it. Recommendation: mend a file where it shows the red; a shared kit helper that waits for
   the client later, if more show it.
7. **Kept servers carry what a run left.** The runner hands a job whichever kept test server is free, so a mob or a block of one
   file's run can meet the next file's (spawnerFacts' red came from that). Recommendation: tests that summon persistent mobs wait
   out the death before the chunks are let go (as spawnerFacts now does); the coordinator's comparisons on fresh servers.
8. **The test servers 1 to 7** are left up (`--keep`). Recommendation: the coordinator clears them when no job holds them.

## The coordinator's review

Base main `1fd351c3`; main has not moved since, so nothing was merged into the branch.

- `npx tsc --noEmit` is clean.
- **Unit tests** of the touched files (`siteRules`, `crowdFirst`, `packageTools`, `townTools`): 51 of 51. The round's run of the whole suite has only the two known `managers.test.ts` reds.

### The code read
- **`siteRules.ts`:** `gatherHolds(building)` holds the gathering margin to building work (`siteWork()`). It is asked in `gatherLeftOut`, in `digStartRefusal` and in `api.ts`'s `offTheSites`. `keepClear`'s own guard of built cells (`guardedAt`) is untouched. With `gatherBuildingOnly` off, site1's line holds, word for word.
- **`reflexes.ts`:**
  - The break-off's reading moved unchanged into `crowdBreakOffNow`. It is read once a tick (`crowdNow`).
  - The guard does not begin while it holds.
  - A guard under way is cut for it, with `choreCutNow` set as the other cuts there.
  - No other branch moved.
- **Model-facing text:** a guard cut for the break-off ends "health falling fast among shooters: the walls first". There is no prompt or tool change.
- **The test changes**, each with evidence of a broken setup (the owner's rule of 2026-12-10: behaviour is fixed, a test only with evidence):
  - `lipReach24b3`'s kit waits for the shields at the client; the red came where the client held 0 of 3.
  - `spawnerFacts` waits out a killed blaze's death before chunks are let go, and counts its own spawner's blazes. Killed blazes came back with a chunk in 36 of 36.
  - Both keep the old setup behind an env arm.

### Server test
The four files on test server 1 (kept): 46 tests, 37 pass, 8 skipped (the arms not asked), 1 fail.
- `builtGuard`: both tests green, the new building-work test too.
- `lipReach24b3`: fix 1 to 8 all green.
- `spawnerFacts`: both of main's reds green ("the blaze spawner, measured" in 620 s; "the spawn volume" green).
- `blazeCrowd`:
  - "burning at low health among blazes", "the break-off's walls" and "the break-off's meal" are green.
  - "gathering what a fight left" is red ("three blazes killed by the reflexes, rods lying round ... the bot gathers them all"), as in the round's own runs. Its open point 1 says this is older than the remote merge (gatherChk3: a blaze left alive in 5 of 8 reps on `7f651a3b`).

### Open points
All are taken with the round's recommendations, by the owner's standing word. Two exceptions:
- **Point 1** goes back to the round at once as chk3b, so that the test turns green (the owner's word of 2026-12-10: every test green). A blaze that hits the bot at close range while it gathers is fought as a player fights it, within the shield and heal rules.
- **Point 2** (`breakOff`'s "back into its walls", `blaze.itest`'s two reds) lies with round old3, which works on the old reds.
