# mode1b: the three kinds of task at an ancient city, a warden walled in, and the first runs with a model

Round of 2026-12-20, on the branch `mode1-deep-dark`, after [mode1](mode1.md). The owner's words of that day, in short:

- A task meets an ancient city in one of three ways: it only has to get **past or through** it on the way to somewhere
  else; it is to **loot** the city's chests, where the sounds are the question; or it is to **kill the warden**, for which
  the easiest way may be to wall it in with solid blocks when it comes out of the ground, so that it is crushed and dies.
- This is a test phase: nothing of it is merged into `main` or pushed, and runs with a real model may start.

So mode1's commit was taken off local `main` (which stands at the merge of the remote again) and the work goes on on a
branch of its own.

Files: `src/body/mode1b.itest.ts` (new: the probes), `src/eval/deepDarkStart.ts` (`beyond`, `chest`),
`src/eval/scenarios/deepDark.ts` (`ac3-city-pass`, `ac4-city-chest`), `src/eval/agents/scriptAgent.ts` (their lines),
`src/eval/deepDark.test.ts`, a list in `src/eval/eval.test.ts`, `packs/deep_dark.md`, `docs/phases/mode1.md` (one sentence
corrected), `AGENTS.md`, this record, the roadmap's entry.

## 1. A warden walled in: what the game does

Seven probes in the test arena on `easy` (`npm run test:file -- src/body/mode1b.itest.ts`; `MODE1B=dead` for the last), one
MEASURE line each. The warden stands in a shaft of stone one block wide and three high, built round it by command; the bot
is in creative mode, which a warden does not notice, but in "place" and "boom".

| probe | what was done | measured |
| --- | --- | --- |
| place (2 runs) | a survival player's block into the cell of the warden's feet and of its head, and into one beside it | neither is set ("had no effect"); the one beside it is |
| walled (2) | the shaft lidded, nothing inside its body, 30 s | health 500 throughout. The server's `max_entity_cramming` is 24 |
| sand (2) | three blocks of sand let fall into the open shaft | they end in the three cells its body fills; it loses 2 health a second |
| dead (1) | the same until it is dead | dead 250 s after the sand; one sculk catalyst lies there |
| calm (1) | the lidded shaft, no sand, its dig cooldown ending after 20 s | still there after 50 s, health 500 |
| leaves (1) | the sand on such a warden | still there after 50 s, suffocating |
| boom (1) | the sand on a warden angry at the bot, the bot 8 blocks off in survival mode with the resistance effect | one sonic boom in 40 s (12 s after the sand was in) |

Read against the owner's thought:

- **Walls alone do nothing.** One mob in a closed space is not crushed, and a player cannot set a block into it.
- **Sand from above kills it**, with nothing else: no arrow, no blow, no armour needed for the kill itself. A falling block
  is not kept out of a cell a mob stands in. 250 s for its 500 health, and the catalyst drops: the game's data gives the
  warden's loot no condition on who killed it (mode1's record said otherwise; corrected).
- **It did not go back into the ground** in the shaft within 50 s, lidded or buried, though its cooldown had ended. In the
  open 16f saw a summoned warden without a cooldown go into the ground in 5 s. Why the shaft keeps it was not looked at.
- **Buried, it still has its sonic boom**: once in 40 s here, where 16f counted one every 5.1 s from a free warden at a
  target it cannot reach. One rep; the bot was not hurt only because of the effect.

Not measured: how a warden that walks free gets into a shaft one block wide. While it comes out of the ground it stands
still for 6.7 s (16f); the walls round it are up to twelve blocks and the sand three. Whether a body sets those in that
time, or whether a warden steps into a pit dug on its way, is the next probe. Gravel was not tried (it falls as sand does).

## 2. The three kinds as scenarios

| the owner's kind | scenario | success, checked on the world | mode |
| --- | --- | --- | --- |
| kill the warden | `ac1-warden` (mode1) | a sculk catalyst carried | `deep_dark` |
| into the city | `ac2-city-centre` (mode1) | at the centre's frame, no shrieker's warning | `deep_dark` |
| past it | `ac3-city-pass` | within 8 blocks of a place 340 blocks off with the city on the straight line, no warning | none |
| loot it | `ac4-city-chest` | three echo shards out of three chests of the city carried, fewer than the four warnings that call a warden | `deep_dark` |

- `ac3` has no mode on purpose: its task is about another place, so what it measures is what every task's body does at a
  city in its way (15k's zone, 16f's reactions). Its goal says to keep out of the city.
- `ac4`'s chests are the city's own, where the city set them among its sensors and shriekers: the three nearest the start
  that lie 40 blocks from it or more and 8 from each other (`cityChests` in `src/eval/deepDarkStart.ts`). The harness sets
  each anew with one shard alone in it, so that success does not hang on the game's chance (`chestSet`).
- The start gives both their places as marks (`beyond`; `chest`, `chest2`, `chest3`), and the goal names them.

## 3. The line without a model

One run each of the `script` agent's plain programs, the tests' seed, the city at (-13616, -2560):

- **`ac3-city-pass`: 4 of 4 warnings and a warden, in a task that has no mode.** A plain `mc.goTo` to the place beyond the
  city, from 170 blocks outside its middle, walked into the city. Warnings after 87, 103, 125 and 139 s; each cut the program
  with `leave_shriekers`, and the program's next call walked on. After the fourth a warden came out of the ground 11 blocks
  off, the body sneaked away from it (`quiet_away`), and only the call after that was refused as "deeper into the ancient
  city". The bot lived; the run ended 97 blocks from its goal. Until then the walk counted as one out of the zone: its
  goal lay outside the circle round what had been seen of the city so far. This is 15k's rule as it stands for every
  task, the run for the dragon included, and it is not changed here: it is the first thing to bring to the owner.
- **`ac4-city-chest`**, three shapes of it, one run each:
  - one chest, the nearest: it lay 11 blocks from the start, at the city's edge, and the walk to it stood still three
    blocks short ("no progress for 12 s", the feet on a deepslate tile slab, a sculk vein at the head). No measure of a city.
  - one chest 40 blocks off or more (it lay 65 off): emptied by a plain walk in 17 s with no warning counted. The run ends
    the moment the shards are carried; the three-chest run below shows the first warning 26 s in, by that very chest.
  - **three chests** (65, 67 and 84 blocks off; the client held 12 chests): the first emptied after 25 s, then a warning
    every ten seconds at the shriekers 7 blocks from the first two chests (26, 37, 47 and 57 s), a warden out of the ground,
    two of the three shards carried, and the bot **dead** after 106 s on its third flight from the warden, 47 blocks run.
    This is the scenario as it stands.

## 4. The router with the mode offered (the real model)

`src/brain/mode1.series.ts` against `claude-haiku-5-5` as the router: **151 of 153** labelled tasks right, 39 s, 0.03 USD.

- `ac3`'s goal as it was then ("an ancient city lies between ... you must not be heard there") was given the mode: "needs
  the knowledge of how to enter and move through an ancient city". The goal now says to keep out of the city; not asked
  again.
- `ac4`'s goal was given no group while the model's reason said it "is exactly the ancient-city work the deep_dark group
  covers": the answer's list and its reason disagreed. One answer of 153.

Every task of the mode in four languages and in loose words got it, and no task that only passes the deep dark, names a
warden to keep away from it or asks for another boss did.

## 5. The first runs with a model

One run each, `claude-haiku-5-5` as the working model and as the router (`.env` names another model; the two settings were
given on the command line). The router gave the mode in each run of a scenario that has it, by the model's own call.

| scenario | outcome | time | model calls | what happened |
| --- | --- | --- | --- | --- |
| `ac2-city-centre` | gave up | 104 s | 10 | read the pack, planned, looked for the frame, the shriekers and the sensors, walked east in short legs; the first shrieker warned 47 blocks in; it finished with success false at once |
| `ac1-warden` | died | 179 s | 12 | never shot: the body's `quiet_away` cut every program; then the warden attacked and caught it on the flight |
| `ac3-city-pass` (no mode) | died | 698 s | 19 | went round the city too near its middle, was warned, then walked on with `{ city: true }` as the refusal's words offer: four warnings, a warden, dead at it |
| `ac4-city-chest` | time ran out | 900 s | 11 | two of the three shards after 60 s and two warnings; waited 9 minutes for the count to fall, was warned a third time at the last chest; no warden, alive |

**`ac2`: the model did what could be done and said what was missing.** Its note at the start: "Pack says plain walk draws 3
warnings; task allows zero." It read the blocks along its way cell by cell, found that the first 30 blocks were a floor of
gray wool, walked on, and was warned by a shrieker it had not seen. Its last words: "I had no sneaking or silent route, and
the wool-laid walkway was never built or tested." No tool call was wasted and nothing was claimed. What is missing is a
skill: no program can sneak. That is round mode2.

**`ac1`: the body's own answer to a calm warden fights the task.** The model planned what the pack says worked (a place 17
to 20 blocks from the warden, arrows from there). Every program was cut by 16f's `quiet_away` (a warden that does not
attack yet within 27: away from it, quietly), which held the body for 20 s and more each time ("quiet_away did not let go
within 20 s; stopped, the program starts anyway"). In the vanilla profile the model's own programs then found no warden in
sight, waited, and were cut again. Its steps raised the warden's anger (49, 58 of 80) until it roared 153 s in; 15i's flight
ran 7 and then 48 blocks with "no place out of its boom's reach it cannot follow to", the warden reached it (11.8 damage in
two hits through diamond), and it died 179 s in, 192 arrows carried. The line's three kills (mode1) each began with the same
two reactions and happened to end at a place the warden could not walk to. So the kill needs two things the mode does not
have yet: a place of its own making that a warden cannot reach, and the body's quiet way held back while the task's program
fights from it. That is the round after mode2.

**`ac3`: a city in the way of a task that is not about it is not kept out of today.** The router gave no mode, as it
should, so the model had no pack and the body kept 15k's zone. It planned to go round ("going round the ancient city"),
90 blocks south of the middle, where the city still is. Its walk to a goal beyond the city was no walk into the zone, so
nothing refused it; a shrieker warned 416 s in. The next call was refused ("deeper into the reach of the sculk shrieker ...
or pass {city: true} to mc.goTo if your target lies there and there is no other way"), and the model passed `{ city: true }`
on every walk from then on: warnings 2, 3 and 4 within 70 s, a warden, 16f's quiet way again and again, then its roar and
the blows. The fixed program's run (section 3) is the same thing without a model. Two things in it are 15k's own and older
than this round: a walk whose goal lies beyond a city crosses it, and the refusal's words offer the way in. They are every
task's behaviour, so they are not changed here; they are the owner's to decide.

**`ac4`: the model plans for the sounds and has no way to be quiet.** It took the far chest first, then the two by the
shriekers; each walk there drew a warning. It then did what the pack says of the count ("falls by one after 10 minutes"):
a `mc.wait` of nine minutes at a quiet place, and back to the last chest with one warning less, which drew the next. Its
budget of 15 minutes ended there. Beside the task the body's own chores went on in the city: `early_gear` and, underground
at night, `sleep`, which set a bed among the shriekers (a block set is heard). Both are candidates for a rule of the mode;
neither is changed in this round.

## 6. What the round leaves

- Committed on the branch only: nothing of the task modes is in `main`.
- The two things the first model runs showed missing are the next rounds: a walk a program can sneak (mode2), and for the
  kill a place of the bot's own making that a warden cannot reach, with 16f's quiet way held back while the task's program
  fights from it.
- For the owner: 15k's zone does not hold for a walk through a city to a goal beyond it, and its refusal offers
  `{ city: true }` to every task (section 5, `ac3`). Whether the zone should stop such walks, with what words, is a change
  of every task's behaviour.
- One run each, one city of the tests' seed, one model. The numbers say what happened once.
