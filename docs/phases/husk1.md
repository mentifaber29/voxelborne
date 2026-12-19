# Round husk1: husks in the full kit's fight

A follow-up of 8p (docs/phases/8p.md), done by the coordinator as a small change.

## The owner's word (2026-12-04)

The owner asked whether a husk is handled at all, as a melee mob or otherwise. Husks were already handled like zombies
everywhere but in 8p's full-kit fight. The owner then answered: "yes, take husks into the fight in the full kit".

## How a husk was handled before

Like a zombie, by name, in:
- `shield.ts` `SHIELDED_PLAIN`: 7s's shield rule (shield up until its blow, then the sword);
- `plainCrowd.ts` `CROWD_KINDS`: 7z's crowd at hand (3 without armour, 4 with);
- `zombieWave.ts` `WAVE_KINDS`: 10m's waves;
- `pillarUp.ts` `PILLAR_PROOF`: a pillar keeps it off;
- `loneFast.ts` `BABY_RUNNERS`: a baby outruns a flight;
- `spiderPair.ts` `SLOW_MELEE`, `kinStand.ts` `STAND_KIN`, `spawners.ts` `PUT_OUT_KINDS`, `lavaBridge.ts` `GROUND_BOUND`.

`src/brain/idle.ts` `BURN_IN_THE_SUN` leaves it out, rightly: a husk does not burn by day, so the morning's hole waits for
it.

The one place without it was 8p's full-kit fight. `plainCrowd.ts` `KIT_KINDS` was `["zombie"]`, with the note "husks and
drowned not measured". So in full iron, with an iron sword and a shield, one husk in a crowd of four (or four husks) at
hand was 7z's crowd to run from, while five zombies were fought.

By vanilla's numbers a husk is the desert's zombie: 20 health, a blow of 3 and the same pace. It does not burn by day, and
its blow adds a few seconds of Hunger.

## The change

`src/body/plainCrowd.ts`:
- `kitKindKnobs = { husk: true }`;
- `kitKind(name)`: a zombie, and with the knob a husk;
- `kitFights` asks `kitKind` for each mob of the crowd at hand.

`src/body/reflexes.ts` `readDanger` counts the zombies near (the up to `KIT_FIGHTS_UP_TO`, 5, within 16) by `kitKind`.

Nothing else changed:
- no shooter in sight;
- nothing else in the crowd (a spider or a drowned keeps 7z's crowd);
- the defend one at a time by the shield rule;
- the low-health flight as ever;
- out of the full kit, 7z's rules.

The knob off is the line.

## Tests

- **Unit:** `kitHusk1.test.ts` (new) covers `kitKind`, `kitFights` with husks, and `readDanger` in the full kit with 4
  and 5 husks or husks and zombies at health 20, 13 and 9, against the line and out of the kit; six run from; a skeleton
  in sight. In `zombieKit8p.test.ts` the two husk lines now run with the knob off (the line, as 8p left it).
- **Server:** `zombieDungeon8p.itest.ts`, `DUNGEON8P=husk1`, in 8p's open hall (29 by 29, under rock, by day). The full
  kit is a golden helmet with iron, an iron sword and a shield. The mobs are summoned at hand, and the tree's own rules
  run (mode "rule"). 2 reps a cell, 60 s at most, on server 9.

| Case | Arm | Alive | Health lost | Last one dead at | Crowd flights | Hurts | Food at the end |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 4 husks | line | 2/2 | 1.2, 5.2 | 25.4, 40.1 s | 1, 2 | 5, 10 | 20, 17 |
| 4 husks | fix | 2/2 | 1.4, 1.4 | 18.4, 17.3 s | 0, 0 | 5, 5 | 19, 20 |
| 2 husks + 2 zombies | line | 2/2 | 1.1, 2.8 | 23.9, 54.8 s | 1, 4 | 6, 10 | 20, 20 |
| 2 husks + 2 zombies | fix | 2/2 | 1.2, 1.2 | 18.7, 18.6 s | 0, 0 | 5, 5 | 20, 20 |
| 5 husks | line | 2/2 | 2.3, 3.9 | 53.3, 47.4 s | 3, 3 | 9, 10 | 17, 17 |
| 5 husks | fix | 2/2 | 6.5, 2.1 | 26.1, 20.8 s | 0, 0 | 9, 8 | 17, 20 |
| 3 husks + 2 zombies | line | 2/2 | 7.6, 3.4 | 4 left, 4 left | 5, 5 | 16, 9 | 16, 16 |
| 3 husks + 2 zombies | fix | 2/2 | 1.4, 4.4 | 21.6, 24.7 s | 0, 0 | 8, 11 | 19, 17 |

The fix fights and ends the group in 17 to 26 s. Health lost is 1.2 to 6.5, a mean of 2.5; on the line it is a mean of
3.4. The line runs, comes back and runs again: it needs 24 to 55 s, twice not done within the 60 s, and takes up to 16
hits. The husks' Hunger shows as at most 3 food points on either arm. All alive.

## Checks

- `npx tsc --noEmit` clean.
- The unit suite (`--test-concurrency=2`): 3,836 of 3,838, 2 skipped, none failed.

## Open points

- Drowned stay out of the full kit's fight (not asked; 6d's rule is to flee from drowned).
- The Hunger of a husk's blow is not read on its own; the food logic sees the bar fall as with any loss.

## The coordinator's review

The coordinator built this round, so it had no separate review. The checks were run on the branch from main 5838d8aa:
- `tsc` clean;
- the unit suite: 3,836 of 3,838, none failed;
- `zombieDungeon8p.itest.ts` `DUNGEON8P=husk1` on server 9: 8 of 8 passed (the table above).

Merged.
