# Round wall1: the hold in the flight's walls fights a plain mob in the bot's cell

Directly on `main`, in a side session of the owner's session of 2026-12-10, while an agent of `npm run up` played on pool
server 1 (the box). Other sessions changed other files in the same checkout at the same time (site3, doc1). This round's
commit holds only its own files and its own hunk of `docs/DEVELOPMENT.md`.

## 1. The case

The owner: "dieter just died now because he was walled in to fight against mobs, which had also worked well, but then
another zombie came and he just stood there motionless and did nothing until the zombie killed him", and after a
first wrong reading of mine: "but the zombie was standing right inside him, in the 1-block-wide cell".

`runs/2026-12-10_agent_Dieter.jsonl` (`npm run agent`, night, a birch forest about (1447, 89, 352)). Dieter wore
leather leggings and nothing else, had a shield in the off hand, an iron sword and dirt, no food (food 10, so no healing).

| t (s) | What happened |
| --- | --- |
| 1788.9 | defend, a zombie 2.2 off |
| 1790.1 | defend stopped for the group: "weight 2 of 2; at night with little armour a plain mob weighs 1" |
| 1790.9 | flee_group (a zombie, two spiders, "weight 3 of 2", 90 s): no way out, walled in where he stood (5 dirt in the first second) |
| 1792.1 to 1802.5 | the sword in hand, its durability 0.45 to 0.39: the fight in the walls' wait; rotten flesh picked up at 1798.1 (the first zombie dead) |
| 1795.5, 1796.5 | health 13 to 10.5 to 8 |
| about 1804.5 | 8 s with no hurt: the walls done, noWayEnd's hold |
| 1812.6 to 1815.7 | health 5.5, 3, 1, 0; "Dieter was slain by Zombie" at (1447.7, 89, 352.3) |
| 1815.7 | reaction_end flee_group "stopped: the bot died" |

The model's next program (a `mc.goTo`) waited behind the reaction (`holdingWalls`) and ran only after the death.

The world as saved (`server-data/world/region/r.2.0.mca`, a copy read offline): the cell (1447, 89, 352) closed at 89
and 90 on all four sides (dirt, the ground, a birch log to the east), air at 91 (no roof). The ground to the south and west
is a block higher (its top at 89): a zombie can step onto the wall and drop into the cell.

## 2. The cause

The hold loop of `noWayEnd` (`src/body/reflexes.ts`, round 11m) fights a mob whose box is in the bot's cell (`insideCell`) at
once, by the shield rule. It picked that mob from `strikersAtWalls` (`src/body/wallHold.ts`). That list keeps only the kinds the
walls keep out (`strikesAtWalls`: the shield rule's melee and axe mobs and a big cube). A zombie is a plain mob, so it is not on
the list. The window reads the same list. With the zombie in the cell the loop tried to eat (nothing to eat), slept 500 ms and
started again, for up to its 60 s.

Nothing else stepped in. flee_group ran until the death (no reaction_end before it), so no other reaction began. The 9m
standing watch spares a bot that is walled in (`sealedAround`: four sides at the feet and the head). The model's program waits
behind the hold.

Why the walls had no roof (`roofKnobs.always`, 18k) the trace does not say. The walls' notes (`walls` events) are traced only
in an eval run (`src/eval/runner.ts`), not in `npm run agent`.

## 3. The change

- `src/body/wallHold.ts`: the knob `wallHoldKnobs.insidePlain` (on), the type `InsideMob` and the pure decision
  `strikerInside(cell, mobs, plainToo)`. Of the mobs, nearest first, it takes the first whose box is in the cell (`insideCell`)
  and that is either of 11m's kinds or, with the knob on, a plain mob that strikes at hand.
- `src/body/reflexes.ts`: `insideStrikerOf(bot, cell)` reads the hostiles within `AT_WALLS` (6). It marks 11m's kinds
  (`strikersAtWalls`) and the plain strikers (`plainStriker`: shield kind "plain", no shooter, no cube, no enderman, nothing
  that is always fled), and the hold's fight inside takes its pick. The fight is 11m's own (`fightMeleeWithShield`, 6 s a
  round).
- The window and the guard keep 11m's kinds. With the knob off the pick is the old one: the same list in the same order
  (`strikersAtWalls` and `nearbyEntities` both sort by distance) and the same `insideCell`.

## 4. Tests

- `src/body/wallHoldWall1.test.ts` (3 tests):
  - Dieter's zombie in the cell is picked, and so is a spider; a wither skeleton is picked as before.
  - With the knob off only 11m's kinds are picked.
  - Nothing is picked beyond a wall, over the walls' top, or for a shooter in the cell; the list's order decides between two.
- `src/body/wallHold11m.test.ts` green beside it.
- `npm run typecheck` green.
- `npm test`: 5262 tests, 5 red. Three are supervisor tests of Windows paths, taskkill and a remake's compose call; they are
  red on HEAD too (site2's record). The other two, `vines19f5` and `lavaHandover10z`, are timings under the load of the whole
  run and green when run alone.
- `src/body/wallHoldWall1.itest.ts` on a test server (`npm run test:file`). The drill: a closed stone room in the arena (inside 7
  by 7, a ceiling), Dieter's kit, health 20, easy. Two zombies held with NoAI in two corners, 4.2 off, are the group. The flight
  runs at once as the reaction's body (`fleeGroupForTests`, `plain`) and walls the bot in at about 2 s (9 blocks: the eight walls
  and a roof). Then a zombie with its AI is summoned into the bot's cell, and the drill watches for 20 s. The drill's walls have
  a roof and Dieter's had none: the case is the zombie in the cell, however it came there.

  | Arm | Rep | Died | Lowest health | Zombie's blows | Bot's hits on it | Zombie killed |
  | --- | --- | --- | --- | --- | --- | --- |
  | off (the line) | 1 | yes | 0 | 14 | 0 | no |
  | off (the line) | 2 | yes | 0.2, then 0 | 14 | 0 | no |
  | on | 1 | no | 17.2 | 2 | 4 | at 4.1 s |
  | on | 2 | no | 17.6 | 1 | 4 | at 4.1 s |

  The line's reps are Dieter's death: one blow a second, the bot never strikes back.
- 11m's server test was not run: for 11m's kinds the pick is unchanged (section 3), and its unit tests are green.
- No run with a model.

## 5. Open

- Why Dieter's walls had no roof. Tracing the walls' notes in `npm run agent` would show it next time.
- A mob in the cell of a kind that neither list reads (one that is always fled, a small cube, a shooter) is still not fought
  inside, and the 9m watch still spares a bot that is walled in.
- He carried no food at night and wore leggings only: not this round.
