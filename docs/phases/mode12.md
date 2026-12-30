# mode12: a fight cut for a spawner nobody put out, and a dungeon's chest taken for a city's

A small round on the branch `mode1-deep-dark` (a test phase: nothing of it is in `main`), the owner's yes to the two findings of
[`mode11`](mode11.md)'s last run at the fourth ancient city (section 3, D).

## 1. The fight beside a spawner

The case: a dungeon's zombie spawner 5 blocks from the bot, 150 blocks from the city's middle, a zombie at hand. The body's `defend`
was begun and cut seven times in five seconds, each time for "a spawner to put out", and the spawner was not touched.

The cause: since 8g a fight or a chore beside a spawner gives way to breaking it. The tick has two places for that: one cuts what
runs, one begins `break_spawner`. The one that begins it asks whether the chore is held (`choreHeld`: a warden near, 16k; an ancient
city's ground, pass1; a sculk sensor in hearing, pass2). The one that cuts did not ask. Where the chore is held the fight was cut for
nothing, begun by the next tick, and cut again.

The change: the cut asks the same question (`spawnerKnobs.heldAsked` in `src/body/spawners.ts`, one condition in `src/body/reflexes.ts`;
`MODE12_SPAWNER=off` is the line). It acts in every task, and only where the chore is held: everywhere else the fight gives way and the
spawner is broken as before. What holds the chore is unchanged: beside a sculk sensor the spawner stays, a dig there is heard.

Measured on a test server (`src/body/spawnerHeldMode12.itest.ts`: a zombie spawner that spawns nothing 4 blocks off, a zombie of 60
health, iron gear, no program running), one run each:

| Probe | `defend` begun | cut for the spawner | Zombie dead after | Lowest health | Spawner |
| --- | --- | --- | --- | --- | --- |
| Line, a sculk sensor 11 off | 10 | 9 | 17.9 s | 18.8 | left |
| Fix, the same | 1 | 0 | 13.8 s | 20 | left |
| Fix, no sensor | 1 | 0 | 13.8 s | 20 | broken first |

## 2. The scenario's chests

`ac4-city-chest` puts its shards into the chests nearest the stand at a city's depth. At the fourth city, from the stand west of it, the
nearest was the dungeon's, and the task named it as a chest of the city in four runs: mode4's two (out of time, one of them with that
chest's shard alone), mode10's (given up 53 blocks short of it) and the last of mode11's (passed in 835 s). Now a chest within 8
blocks of a spawner (a trial chamber's too) is left out (`withoutDungeons` in `src/eval/deepDarkStart.ts`); the trace's
`deep_dark_start` says how many (`chestsOfDungeons`). A city has no spawner. The scenario alone changed, nothing the bot does. Runs at
that stand from here on have another chest in the dungeon's place, 28 blocks off: no run there is to be compared with those before.

One check run there with claude-haiku-5-5 on the round's code: four of the nine chests held stood beside a spawner and were left out;
passed in 206 s with 6 calls (mode11's last run: 835 s, 20), three shards, one warning (the first chest, 28 from the stand, has two sensors no wool
shuts off), no warden, no health lost. The fight of section 1 did not come up in it.

## 3. Tests

- Server tests: `spawnerHeldMode12` 3 of 3, twice (the line's cuts 9 and 9, the fix's 0 and 0); `spawnerBare8g` 4 of 4 (the skeleton
  dungeon 8g was made for: the spawner mined or its room lit as before), `sensorsPass2` 4 of 4, `spawnerFacts` 8 of 8.
- Unit tests: 6410 pass, 8 fail, all of them among the nine that fail without the round too (mode11, section 4).

## 4. Open

- With the chore held the spawner goes on: a fight beside one near a city is fought to its end and the next zombies come. The body says
  so to the model once (the event `spawner`), and what to do there is the model's.
- A chest of another structure with no spawner near it (a trial chamber's corridor) would still be taken for the city's.
