# night1: in full gear the FOOD AHEAD line no longer says "by day"

Round of 2026-12-16, the owner's word after want1 (`docs/phases/want1.md`, section 3.2) on tobycm9's run 13's second night.
On `main` at b31d338f, in the shared checkout beside other sessions' work. No commit of anything but this round's files and
hunks.

The owner's word (German, 2026-12-16), in short: when it is night and the bot has full armour it should carry on normally,
not wait on the surface; the body already knows this and acts so, only the model has to see it more clearly. To the proposal
of a wording tied to the armour: model-facing text is behaviour and has to be measured; and without armour the bot is to
work below ground at night as the prompt says, so the condition is full armour and nothing general.

Files: `src/brain/render.ts` (`inGearAtNight`, `NIGHT_IN_GEAR`, `foodAheadLineKnobs.night`, the FOOD AHEAD and FOOD LOW
lines), the unit tests `src/brain/night1.test.ts` (new), the series `src/brain/night1.series.ts` (new) with its fixture
`src/brain/fixtures/tobycm9-13-night-turns.jsonl.gz` (new: run 13's first message and turns 1 to 31 as the model read them),
three expectations of `netherFirstFood19j2.test.ts` and `netherFirstFood19j3.test.ts` (their kit is worn with a shield: full
gear, so the new words), this record, the roadmap's entry.

## 1. The case

Run 13 (vb-tobycm9-13-toby, 6e1f0e28, killed the dragon): the second night began at 30.34 min; at 32.96 the bot wore full iron
armour and carried a shield and an iron sword. From then until 39.97 the model waited on the surface: "Filling the water bucket
while I wait out the night; then one more food sweep at dawn" (turn 20), then `mc.wait` of 405, 240, 220, 100 and 60 s, cut by
skeletons and creepers. The body had nothing against the night in full gear: `caution.ts` (night in full gear is as by day),
`nightWatch.ts` ("as by day"), `gatherFood.ts` 6o (`nightOkNow`: in full gear and not hurt the hunt goes on at night). The
model read, in each result from 32.96 on, the observation's FOOD AHEAD line:

> FOOD AHEAD: ... Get the food early, by day at the surface before you go below ground again (mc.gatherFood(): ...)

and the system prompt's API line for `mc.gatherFood` ("Food for the Nether in one go, by day at the surface"). The system
prompt's Night line says "do not wait it out; go on with the task", and the food pack (`packs/food.md`) says "In full gear
(iron armour or better and a shield) the night does not stop it"; the run did not read the pack.

## 2. The change

`render.ts`: `inGearAtNight(o)` is the body's own rule of full gear (`gearDanger.ts` `fullGear`: armour points and 5 for a
shield in the off hand or carried, at least 18: the iron set and a shield, or diamond without one) on the observation's armour
and inventory. With it the FOOD AHEAD line (its three forms: the rest of the Nether's food before the portal, the food before
the cast or the portal, and the early food before going below ground) leaves out "by day" and says instead, in the bracket
where it named `mc.gatherFood()`:

> in full gear the night is no reason to wait for the day: mc.gatherFood() hunts on at night then

and the FOOD LOW line says "mc.gatherFood() hunts at the surface by day and in full gear at night too: no reason to wait for the
day". Below full gear (bare, part of a set, iron armour with no shield) every line is word for word as before; so is the line
with `FOOD_NIGHT_GEAR=off` (`foodAheadLineKnobs.night`, the knob the series measures with). Not changed: the system prompt
(the API line's "by day at the surface", the Night line: the prompt is the same for every task and cached; a line that follows
the gear is the observation's), the food pack, the night rules of the body.

## 3. Tests

`night1.test.ts` (4 tests): the gear rule (the iron set and a shield worn or carried yes, the set alone no, two pieces and a
shield no, the set but the helmet with a shield yes: 18 points, as the body counts); run 13's line at 32.96 in full gear (21.8
meals) without "by day" and with the new words; bare, part gear and the knob off word for word the old line; the other FOOD
AHEAD forms and FOOD LOW. 19j2's and 19j3's tests had their full-gear lines pinned with "by day": those three expectations
now have the new words (their lines below full gear are as before). `peace1.test.ts`, `food8z.test.ts`, `foodAhead19j.test.ts`,
`render.test.ts` and the request snapshot unchanged (the snapshot holds no observation). 19j3's server test reads the line
below full gear: unchanged.

## 4. Measured with the real model

`night1.series.ts` rebuilds run 13's conversation from the fixture (the run's system prompt, first message and turns, its own
answers and results) up to a point of the night, and asks the working model (gpt-6-luna, the run's) for the next answer: the
line with the results as the run had them, the fix with the FOOD AHEAD tail replaced in every result that shows the full iron
set and a shield (index 17 on: the results from 32.96). A later tool call in the answer is answered with a stub (observe: the
last observation; others "Done."), at most three rounds, and the first program is judged:

- `day`: it waits for the day (`mc.wait` of 90 s or more, or words that wait for dawn, morning or daybreak);
- `gather`: `mc.gatherFood` called; `bed`: a sheep, wool or a bed sought; `short`: a wait of 20 to 90 s (a fight's,
  as the reflexes take a skeleton); `work`: anything else.

On the run's own answers the judge gives: 19 bed, 20 day, 21 day, 23 day, 30 gather.

Points: 19 (33.08 min, the first answer in full gear, 418 s to day), 20 (33.15, the run's "wait out the night"), 21 (33.30,
the run's `mc.wait(405000)`), 23 (36.09, a skeleton fought off, the run's `mc.wait(240000)`), 25 (36.22, the run's
`mc.wait(220000)`). Two batches on 2026-12-16 (4 answers an arm at each point, then 6 more at 20, 21, 23 and 25):

| point | line: day / gather / short / work | fix: day / gather / short / work |
| --- | --- | --- |
| 19 (4 each) | 0 / 3 / 1 / 0 | 0 / 4 / 0 / 0 |
| 20 (10 each) | 0 / 10 / 0 / 0 | 0 / 10 / 0 / 0 |
| 21 (10 each) | 3 / 6 / 0 / 1 | 0 / 10 / 0 / 0 |
| 23 (10 each) | 2 / 2 / 2 / 4 | 0 / 0 / 9 / 1 |
| 25 (10 each) | 3 / 7 / 0 / 0 | 0 / 10 / 0 / 0 |
| all (44 each) | **8** / 28 / 3 / 5 | **0** / 34 / 9 / 1 |

No answer of the fix waits for the day; 8 of 44 of the line do ("Once morning breaks, I'll finish the food stock",
`mc.wait(400000)`; "heading back out at dawn"). At 23 the fix's answers wait 25 to 65 s with the shield up while the reflexes
take the skeleton and then go on; none says dawn. The run's own answers waited at 20, 21, 23 and 25: the line here waits less
often than the run did (the model's answer is not the same each time; the run's was the one drawn), and the fix not at all.
Cost: 3.46 M input tokens (2.91 M of them cached), 9,404 output tokens, about 35 s.

No eval run: no scenario starts in full gear at night at the surface with food still short (a whole run reaches it after half
an hour); the series asks the model at the run's own places.

## 5. Open

- The system prompt's API line still says "by day at the surface" for `mc.gatherFood`; the observation's line is what changes
  with the gear. If a whole run shows a model in full gear waiting again, that line is next (the prompt's budget: 9,300
  tokens).
- The Nether kit's and the death watch's lines that say "by day" (`netherKit.ts`, `deathWatch.ts`) were not changed: they
  are read bare or after a death.
- The series measures the next answer only, not a night: whether the hunt in the dark goes well in full gear is the body's
  (6o), measured there.
