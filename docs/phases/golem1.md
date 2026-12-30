# golem1: an iron golem built and beaten

A round on the branch `claude/iron-golem-ba013b`, cut from `mode1-deep-dark` (a test phase: nothing of it is in `main`; since 2026-12-29 merged with wither1's on `claude/bosses-golem-wither`). The second
task mode, `iron_golem`. The owner, 2026-12-28 (translated): the bot is to spawn the iron golem itself and then fight it, losing as
little health as possible, so that it could do it without armour too, though normally it wears full iron; "probably a block built into the
wall and fought from there so that it does not hit him, or 3 blocks up and fought from there, although that is probably harder: when the
golem gets one block up it can push him down"; "this has to be tested".

## 1. What the game does (1.21.11)

Read in the game's own code, then seen on the server:

- Four iron blocks in a T and a carved pumpkin or a jack o'lantern as the head, the head last (a pumpkin carved where it stands with
  shears counts as well). The T may stand or **lie flat**. The two cells beside the head and the two beside the foot must be air:
  short grass or a layer of snow there and nothing comes out. The golem stands up in the foot's cell.
- 100 health; an iron ingot gives 25 back; at full health the ingot is not used.
- **A golem a player built takes no player for its target**, struck or not (`PlayerCreated`). Seen: section 3.
- Any other golem strikes back: 7.5 to 21.5 before the difficulty and the armour, and the blow throws the target up. It walks up one
  block without a jump. Its blow reaches 0.83 to the sides of its own box and not above or below it.

## 2. What was built

- `src/body/golemBuild.ts` (pure half `golemPlan.ts`): `buildGolem` and `healGolem`, which know of no fight; the `wither` round
  takes them from here. The T is laid flat: no pillar, no step up, every block set from one stand. Cells a creature stands in are
  left out: the server sets no block there (the first server run failed on that, a second golem in the way).
- `src/body/golemFight.ts`: `mc.fightGolem({ at, golem, fight })`. The bot's own golem is beaten on open ground by the body's
  ordinary fight. Any other from a **hole one wide and two deep** (`golemHole.ts`): dug about 7 blocks from it, one blow, back into
  the hole, beaten from there (`golemStrike.ts`: the bot keeps its place). Up to three lures; at 8 health it stops with an error.
- `src/body/golemPhase.ts`: in the mode alone the reflexes let the bot's own golem and the one of the running call be (`isProvoked` in
  `threats.ts`). Everything else, and every other task, is as before: `ALWAYS_FLEE`, `FIGHT_BACK`, `neutralSwing.ts`, `ownCell.ts` and
  `sandPocket.ts` are untouched. Knob: `GOLEM1_PHASE=off`.
- The mode's entry in `TASK_MODES`, the pack `packs/iron_golem.md`, the line in `MODE_SKILLS`, the scenarios `ig1-golem-built` and
  `ig2-golem-met`, the router's labelled tasks (`src/brain/golem1.series.ts`: section 6).

## 3. The stands, measured

`src/body/golemStandsGolem1.itest.ts` on a test server, easy, the bot in survival (logged), an iron sword (16 blows), no shield, no
reflexes, three repetitions of each case. "Natural": summoned with `PlayerCreated` 0, made angry by one blow of the bot's, which the
test then sets on its stand at full health. Health lost is every hurt added up (20 is a full bar; natural healing goes on beside it).

A **natural** golem:

| Stand | Gear | Fights | Golem killed | Bot died | Health lost | Seconds | Golem at the bot (nearest, middle to middle) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| open ground (`mc.attack`) | none | 3 | 0 | 3 | 22 to 29 (to its death) | 2.6 to 6.5 | 1.1 |
| open ground | full iron | 3 | 1 | 2 | 0 in the one won, 30.8 and 32.3 | 7.3 to 13.0 | 1.3 |
| pillar three high, level ground | none | 3 | 3 | 0 | 0 | 11.6 to 11.8 | 1.5 |
| pillar three high, level ground | full iron | 3 | 3 | 0 | 0 | 11.6 to 11.9 | 1.5 |
| the pillar with a ring one block high round it | none | 3 | 0 | 3 | 28 to 31.3 | 6.3 to 8.6 | on the ring, struck off |
| the pillar with the ring | full iron | 3 | 2 | 1 | 27.2 to 31.7 | 9.1 to 10.7 | on the ring, struck off |
| niche in a wall, opening one high at the head | none | 3 | 3 | 0 | 0 | 11.6 to 11.8 | 2.4 |
| niche | full iron | 3 | 3 | 0 | 0 | 11.6 to 11.8 | 2.5 |
| niche with the way in open, one wide and two high | none | 3 | 3 | 0 | 0 | 11.7 to 11.8 | 2.4 |
| the same | full iron | 3 | 3 | 0 | 0 | 11.5 to 12.0 | 2.4 |
| **hole one wide and two deep** | none | 3 | 3 | 0 | 0 | 11.6 to 11.7 | 0.6: over the hole |
| **hole** | full iron | 3 | 3 | 0 | 0 | 11.5 to 11.7 | 0.6 |
| hole with three of the eight columns round it one higher | none | 3 | 3 | 0 | 0 | 12.0 to 12.4 | 0.5, one block up |
| the same | full iron | 3 | 3 | 0 | 0 | 12.0 to 12.4 | 0.5, one block up |

A golem of the bot's **own** hands (built by `buildGolem`, `PlayerCreated` 1 as the server says), struck:

| Stand | Gear | Fights | Golem killed | Health lost | Seconds | Golem at the bot |
| --- | --- | --- | --- | --- | --- | --- |
| open ground (`mc.attack`) | none | 3 | 3 | 0 | 13.0 to 14.1 | never struck |
| open ground | full iron | 3 | 3 | 0 | 13.7 to 14.9 | never struck |
| pillar, pillar with the ring, niche, open niche, hole | none | 20 | 0 | 0 | given up after 15 | never came: 4.2 at the nearest |
| the same five | full iron | 20 | 0 | 0 | given up after 15 | never came: 4.2 at the nearest |

- **The golem the bot builds itself never strikes back** and does not follow the bot either. A stand is of no use against it: it does not
  come to one. The bot walks up to it and beats it down.
- **The owner was right about the step.** On level ground the pillar is as safe as the niche. With a ring one block high round it the
  golem stood on the ring and struck the bot off the pillar in all six fights; four ended with the bot dead.
- **Niche and hole** are equal: no health lost in any fight, the bot never moved. A way in two high (`deep`) did not let the golem in
  either: it is 1.4 wide.
- **Open ground** against a natural golem is death: 5 of 6, in full iron armour 2 of 3.

The skill uses the hole: it is the niche turned downwards, needs no wall and no block, and is dug in two digs where the bot is. It is used
against a golem that is not the bot's own; for its own the simplest stand is enough.

## 4. The skill, measured

`src/body/golemFightGolem1.itest.ts`, the reflexes on, a program calling `mc.fightGolem`, four repetitions of each kill:

| Golem | Gear | Killed | Health lost | Seconds (the whole call) |
| --- | --- | --- | --- | --- |
| own, from 36 ingots, a pumpkin and shears | none | 4 of 4 | 0 | 23.1 to 23.5 |
| own | full iron | 4 of 4 | 0 | 22.4 to 24.0 |
| natural | none | 4 of 4 | 0 | 16.2 to 17.1 |
| natural | full iron | 4 of 4 | 0 | 16.2 to 18.1 |

The iron (3 to 5 ingots) was picked up each time. The line, with the knob off and in a task without the mode: at the first blow the
body ran from its own golem (`flee: iron_golem 3 blocks away`) and the program was cut, as in every task before the round (two runs each).

On real ground, by the script agent (no model): `ig1-golem-built` 1 of 1 (24 s), `ig2-golem-met` 1 of 2, then 3 of 3 (17 to 19 s,
no armour), the bot's health at 20 in every trace. The one that failed found no ground for the hole: the first rule wanted all eight
columns round it level. A higher column does no harm (the table's last hole), so five of eight are enough now, and the three
runs after that began at the place that had failed (the first within 12 blocks of it).

## 5. Without the mode nothing changed

The system prompt, the router's instructions and its tool, and the router's instructions with the deep dark's mode on have the same digests
as at `9083a1ab`, where the round began (`src/brain/golem1.test.ts` holds them). Changed tests of before: the list of the modes
(`taskModes.test.ts`), the packs' ids, and two places that took the deep dark for the only mode (`mode1.test.ts`, `deepDark.test.ts`).

`npm run typecheck` is clean. Of the unit tests (6,410 passed in the last run of all) these fail, and failed at `9083a1ab` too on the
same machine: `clean1` (four tests: `boatMotion.ts`, `cellBiome`, `stepHeights`, `vanillaTick`), `28c3`, `28c4`, and three of the
supervisor's ("stop and remake are refused ...", "the guard and taskkill ...", "the state: up, partly, down ..."). A few others failed in
the run of all on a busy machine and passed when run alone (`10z`, `25e`, `13b`).

## 6. golem1b: played by a model, and mended (2026-12-29)

The owner's go for runs with a real model came on 2026-12-29. claude-haiku-5-5, check runs (`--check`), test servers of the eval's
own, the tests' seed, easy.

**The router** (`src/brain/golem1.series.ts`, both modes offered): 115 of 115 tasks right, three times (0.062 dollars in all).

**The first six runs**, on `fa444e95`. The router gave the mode and the model read the pack and called `mc.fightGolem` in every one:

| Scenario | Passed | Seconds | Model calls | Fight calls | Health lost |
| --- | --- | --- | --- | --- | --- |
| `ig1-golem-built` | 3 of 3 | 57, 37, 304 | 3, 3, 10 | 1, 1, 3 | 0, 0, 0 |
| `ig2-golem-met` | 3 of 3 | 227, 42, 56 | 13, 3, 4 | 6, 1, 2 | **38.8 (down to 2.5 of 20)**, 0, 0 |

All passed, and two of them only just. What the traces showed, each mended for its case with a knob, and laid on a test server
(`golemFightGolem1.itest.ts`, the cases "golem1b"):

1. **The way back past the golem** (`ig2`, run 1, a snowy slope). The golem had strolled up to the hole while it was dug; the bot struck
   it there, and the way back led past it: two blows. The golem set beside the hole at the last dig: the line lost 3 lives in 6 fights
   and 23.8 and 6.8 health in two more (4 lives in 9 over all runs of the case). A first mend (into the hole first when the golem stood near, looked at once after the dig) was
   no better: 2 lives in 6. Now the lure's blow is struck only with the golem 5.5 or more from the hole, looked at again right before the
   blow, from the hole's side of it and from as far off as the sword reaches; a golem nearer is struck from in the hole or another
   hole is dug: **7 of 7 killed, 0 lost**, 15.8 to 22.8 s. Knob `golemFightKnobs.near` (`GOLEM1_NEAR=off`). So the 16 calls of
   section 4 with nothing lost were on ground where the golem had stayed 7 blocks off: they did not show this.
2. **Cut in the hole and run out of it** (the same run). `heal_up` saw no mob about, since the golem is let be, and cut the call in the
   hole at 13.5 health; the flight then took the bot out of the hole into the golem. Now no `heal_up` and no chore begins while the
   skill fights, and a call that ends with the bot in its hole leaves the golem let be while the bot stands there; the next call goes on
   from it. Server: the line cut by `heal_up` and its next call failed; now the call runs to its time limit, 6 s between two calls
   cost nothing, and the second call kills. Health 8 or less ends the fight in the hole only when a blow has landed there. Knob
   `golemPhaseKnobs.hole` (`GOLEM1_HOLE=off`).
3. **The golem's iron spent** (`ig1`, run 3: 304 s). The body's chores made a shield, a bucket and a spare pickaxe of the 36 ingots, and
   the model mined and smelted for the 7 short. In the mode the chores do not see the iron the golem still needs while none of the
   bot's own stands. Server, 20 s with nothing to do: 8 ingots left on the line, 36 now. Knob `golemPhaseKnobs.iron` (`GOLEM1_IRON=off`).
4. **One hole lured to three times** (`ig2`, run 1: 69 s for nothing). After a lure the golem did not follow, another hole is dug.
5. **Words.** The model named a place for the golem with no floor under it: the error now names one near that fits, and the pack says to
   leave `at` out. It gave `at` and `golem` together: the pack says never. "No ground for the hole" says what to do.
6. **Leaves over the head's cell** hid the ground of an arm (`ig1` after the mends): such a place is not taken (unit test; the script agent
   built and won 2 of 2 near that place after it).

**After the mends** (1 to 5), at the places that had failed:

| Scenario, start | Agent | Passed | Seconds | Model calls | Health lost |
| --- | --- | --- | --- | --- | --- |
| `ig2`, the slope and two places near it | script | 3 of 3 | 23, 22, 23 | 0 | 0 |
| `ig2`, the slope and two places near it | model | 3 of 3 | 101, 80, 55 | 6, 5, 4 | 0, 0, 0 |
| `ig1`, where the iron was spent, and one near it | model | 2 of 2 | 47, 63 | 3, 4 | 0, 0 |

The eleven runs with the model cost 0.038 dollars by the prices of `seriesCost.ts`, the router's own calls not counted; none died.
Natural golems on level ground again after the mends: 12 of 12, 0 lost, bare and in iron, 15.6 to 17.1 s.

After the mends the unit tests fail where they failed before (section 5) and nowhere else, `npm run typecheck` is clean, and the server
tests of the build (7) and of the skill (13) pass.

What still costs calls: a natural golem on a slope is refused at first (`cannot_place`), and the model walks to flatter ground itself;
`leg_logs` and `early_gear`, every task's chores, cut the walk before the fight in most runs.

## 7. golem1c: items on the ground are no creatures (2026-12-29)

Found by the wither's round in two of its fights: on freshly dug ground `buildGolem` failed with "is not free".
`standsIn` left out entities of the types "object", "orb" and "projectile"; minecraft-data 1.21.11 gives an item and an experience orb
the type "other", as it does a boat and a minecart, so each dropped item counted as somebody standing in the cell.
They are left out by name now (`LIES_THERE` in `golemBuild.ts`; the wither's branch makes the same change). Server, 49 items lying
round the place asked for: before the mend "cannot_place", with it the golem stands there after 1.8 s with the items lying
(`golemBuildGolem1.itest.ts`, 8 of 8). An orb is held by a unit test alone: on the server it flies to the bot.

## 8. Not tried, open

- One model only (claude-haiku-5-5), eleven runs, one seed; the starts were wilderness, no village.
- Normal and hard (the blow is harder there; a stand it does not reach is the same), a weapon other than an iron sword.
- Several golems at once, villagers about, other mobs coming to the hole during the fight: the reflexes answer those as ever and cut
  the call.
- The hole wants full blocks 3 by 3, two deep, no column lower and five of eight level, 5.5 to 12 blocks from the golem; on a steep slope
  or in a village street of paths and slabs the call may refuse (`cannot_place`). It does not fall back to a niche or a pillar.
- Why the golem on the slope did not follow two lures is not known. A bot that is struck on the way back all the same goes on
  into the hole; nothing takes it away from the golem before its health is at the reflexes' marks.
- A golem another player built is fought from the hole as a natural one is: the bot cannot see whose it is. It would never come to the
  rim; the call ends after three lures with `timeout`.
