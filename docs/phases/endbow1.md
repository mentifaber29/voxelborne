# Round endbow1: the bow and the arrows on the way into the End and in it (30 traces read; two narrow changes at the End kit's step)

Branch `rework/phase-endbow1` from the line `f3546ef2`. Worktree `.worktrees/endbow1`. Two test servers (slots 3 and 1, made
by this round's jobs with `npm run test:file -- --keep`, left up). No eval run, no model call. Files: `tools/endbow1/` (the tools of
section 1; not in the published repository), `src/body/endBow.ts` (new), hunks in `src/body/earlyGear.ts` and `src/body/endKit.ts`,
`src/body/endbow1.test.ts`, `src/body/endbow1.itest.ts`, this record. `archery.ts`, `dragonCharge.ts` and `reflexes.ts` are
not touched (the rounds dive1, cover1 and settle1 work there).

**The owner's word (2026-12-14, translated):** "Can you look at old runs that came into the End too, how it stood there
with bow and arrows: did the bot own a bow, which belongs to the basic kit? And did it carry arrows? Were these used, and
the possible ones crafted before the entry? Does it use them in the End even when it does not carry the minimum count? It
should, at least."

**In short.** 32 whole runs reached the End; 30 have a trace on disk. 13 of the 30 carried a bow in, 14 carried arrows
with no bow to shoot them, 3 carried neither. **In the End the bow is never held back:** no count of arrows locks it there
in the code, no trace has the lock's words there, and all 13 shot what they carried, also 2, 2, 4, 5, 6 and 9 arrows. Two
things were left unmade at the step in with a bow carried, and both are changed here, each behind a knob that is on:

- the one flint that is kept "for the portal's light" while no flint and steel is carried (13o) was kept at the End's
  portal too: three runs stepped in with that flint and the feathers for it, 4 arrows each. At the End's portal and in
  the End no flint is kept now (`endBowKnobs.everyFlint`);
- the flint for the feathers left was never made of gravel after the Nether, in none of the 30 runs, although the owner
  asked for it (11k), the stronghold pack tells the model to, and the body keeps 16 gravel for exactly that. Six of the 13
  bow runs stood at the portal with feathers, gravel and too little flint (z29c: 19 feathers, 16 gravel, 2 arrows). The
  End kit's step at the portal now makes that flint of the gravel carried, then the arrows (`endBowKnobs.gravelFlint`).

What is most often missing is the bow itself: 17 of 30 had none, 12 of them because they never held 3 string and met no
skeleton's bow. That is the owner's to decide (a string source is a new hunt): question 1 below.

## 1. What was read, and how

The run statistics (`~/.cache/voxelborne/run-stats.jsonl`) name 32 whole runs (`z1-dragon-from-nothing` and the cm4 lanes)
with the milestone `end`. Their traces lie in the wins' archive, the coordinator's snapshots and `runs-cm4` (all under
`~/.cache/voxelborne/`); two are not on disk any more (z11f-s5r2 and z13i-s3; 14d's record has z13i-s3's numbers: a bow, 4 arrows and 20 gravel into the End).

- `tools/endbow1/traces.py`: the runs of the statistics that reached the End and where each trace lies.
- `tools/endbow1/endbow.py`: one trace read for the bow and the arrows. From the `state` records (the inventory every
  5 s): the bow, the arrows, feathers, flint, gravel, sticks, wood and string over the run, at the step into the End and in
  it; arrows made (fewer feathers, less flint, more arrows from one state to the next; the model's when a program of its
  with `mc.craft("arrow")` ran then, else the body's) and arrows used (fewer arrows). From `brain_tool`: the programs and
  their results (the bow's uses in the observation: a bow that is not new was a skeleton's; the lock's words; "no bow").
  From `mc_call` and `crystal_book`: each crystal gone inside a call of `mc.shoot` with a bow and an arrow carried at its
  start (by arrow) or inside `mc.smashCrystal` (by hand). `--md` prints the table of section 2, `-v` one run's timeline.
- `tools/endbow1/flint.py`: the model's programs that make flint of gravel, by the part of the run.

What the trace does not say: `mc_call` has no arguments, so an arrow's target is not known; the table splits the arrows
by the fight's halves instead (while crystals stood, after the tenth was gone).

## 2. The table

Code is the commit the run played. "More arrows" is what the makings carried at the step in would still have made, in
arrows: as the code counted then (13o's flint kept), with every flint, and with the gravel carried made into flint too
(a gravel block gives its flint or itself back, so each block is one flint in the end), each capped by the feathers and by
the sticks the wood makes.

| Run | Outcome | Code | Bow at the entry (first carried at min: how) | Arrows at the entry | Makings at the entry (feathers, flint, gravel, sticks, planks, logs; f&s: a flint and steel) | More arrows of the makings: as the code counted / with every flint / with the gravel's flint too | Arrows made before the entry by the body + by the model's craft; made in the End | Arrows used in the End (while crystals stood / after the tenth), left at the end | Crystals by arrow / by hand | mc.smashCrystal calls with a bow and arrows carried | Minutes in the End |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| z11f-s5r2 | died | c39660f | trace not on disk |
| z13e-s5 | success | df303ec1 | yes (84.0: picked up, a skeleton's drop with 57 of 384 uses) | 23 | 4 f, 0 fl, 16 gr, 2 st, 0 pl, 0 lg, f&s | 0 / 0 / 8 | 24 + 0; 0 | 23 (22 / 1), 0 left | 10 / 0 | 0 | 8.8 |
| z13i-s3 | died | df303ec1 | trace not on disk |
| z15d-s4 | success | 20e3637f | no | 2 | 0 f, 2 fl, 16 gr, 0 st, 0 pl, 2 lg | none: no bow (with one 0 / 0) | 0 + 0; 0 | 0 (0 / 0), 2 left | 0 / 10 | 0 | 24.9 |
| z17h-s9 | success | f6d87da5 | no | 10 | 12 f, 2 fl, 16 gr, 2 st, 8 pl, 1 lg | none: no bow (with one 8 / 48) | 0 + 0; 0 | 0 (0 / 0), 10 left | 0 / 10 | 0 | 39.0 |
| z18c-s3 | success | b04da667 | yes (253.5: picked up, a skeleton's drop with 69 of 384 uses) | 34 | 7 f, 1 fl, 16 gr, 1 st, 0 pl, 3 lg | 0 / 4 / 28 | 32 + 0; 4 | 39 (19 / 20), 0 left | 10 / 0 | 0 | 27.3 |
| z18d-s5 | success | b04da667 | yes (59.8: picked up, a skeleton's drop with 14 of 384 uses) | 9 | 12 f, 0 fl, 0 gr, 3 st, 2 pl, 2 lg, f&s | 0 / 0 / 0 | 4 + 0; 0 | 9 (9 / 0), 0 left | 5 / 5 | 1 | 22.9 |
| z19a-s1 | died | e8efd24d | no | 18 | 9 f, 0 fl, 16 gr, 34 st, 0 pl, 0 lg, f&s | none: no bow (with one 0 / 36) | 0 + 0; 0 | 0 (0 / 0), 18 left | 0 / 4 | 0 | 91.0 |
| z20c-s3 | success | 58b554ce | yes (9.3: made by the body of 3 string) | 21 | 25 f, 0 fl, 0 gr, 1 st, 0 pl, 6 lg | 0 / 0 / 0 | 4 + 8; 0 | 22 (21 / 1), 0 left | 8 / 2 | 4 | 11.3 |
| z21a | false_claim | 4cf14b9f | no | 0 | 18 f, 3 fl, 16 gr, 2 st, 0 pl, 17 lg | none: no bow (with one 12 / 72) | 0 + 0; 0 | 0 (0 / 0), 0 left | 0 / 10 | 0 | 79.6 |
| z22a | success | 69573e66 | no; crafted by the model's program in the End at 284.6 | 0 | 3 f, 4 fl, 3 gr, 2 st, 1 pl, 19 lg | none: no bow (with one 12 / 12) | 0 + 0; 12 | 12 (0 / 12), 0 left | 0 / 10 | 0 | 24.7 |
| z22d | died | 69573e66 | no | 10 | 9 f, 0 fl, 0 gr, 1 st, 3 pl, 3 lg | none: no bow (with one 0 / 0) | 0 + 0; 0 | 0 (0 / 0), 10 left | 0 / 10 | 0 | 182.6 |
| z23f | success | bb0c2db4 | yes (132.7: picked up, a skeleton's drop with 25 of 384 uses) | 2 | 0 f, 0 fl, 0 gr, 1 st, 0 pl, 19 lg | 0 / 0 / 0 | 0 + 0; 0 | 2 (2 / 0), 0 left | 1 / 9 | 0 | 27.5 |
| z23b | success | bb0c2db4 | no | 2 | 4 f, 6 fl, 1 gr, 3 st, 1 pl, 4 lg | none: no bow (with one 16 / 16) | 0 + 0; 0 | 0 (0 / 0), 2 left | 0 / 10 | 0 | 26.9 |
| z23e | success | bb0c2db4 | no | 11 | 20 f, 7 fl, 16 gr, 1 st, 0 pl, 19 lg | none: no bow (with one 28 / 80) | 0 + 8; 0 | 0 (0 / 0), 11 left | 0 / 10 | 0 | 32.1 |
| z23a | success | bb0c2db4 | no (had one 73.7 to 75.4) | 6 | 13 f, 2 fl, 3 gr, 1 st, 0 pl, 8 lg | none: no bow (with one 8 / 20) | 0 + 0; 0 | 0 (0 / 0), 6 left | 0 / 10 | 0 | 41.0 |
| z25b | success | dfcd9f95 | no; crafted by the model's program in the End at 225.2 | 3 | 23 f, 5 fl, 16 gr, 2 st, 3 pl, 3 lg | none: no bow (with one 20 / 84) | 0 + 0; 20 | 23 (9 / 14), 0 left | 6 / 4 | 0 | 23.1 |
| z25a | success | dfcd9f95 | yes (261.3: picked up, a skeleton's drop with 167 of 384 uses) | 35 | 2 f, 1 fl, 0 gr, 3 st, 3 pl, 25 lg | 0 / 4 / 4 | 24 + 4; 0 | 35 (13 / 22), 0 left | 10 / 0 | 0 | 8.5 |
| z25c | died | dfcd9f95 | no | 9 | 26 f, 5 fl, 16 gr, 1 st, 0 pl, 19 lg | none: no bow (with one 20 / 84) | 0 + 0; 0 | 0 (0 / 0), 9 left | 0 / 5 | 0 | 10.8 |
| z26b | success | 94a8e02d | no | 8 | 17 f, 3 fl, 16 gr, 0 st, 1 pl, 5 lg | none: no bow (with one 12 / 68) | 0 + 0; 0 | 0 (0 / 0), 8 left | 0 / 10 | 0 | 28.2 |
| z27e | success | ea5cfa01 | yes (78.2: picked up, a skeleton's drop with 54 of 384 uses) | 39 | 6 f, 0 fl, 12 gr, 0 st, 0 pl, 0 lg | 0 / 0 / 0 | 28 + 0; 0 | 39 (20 / 19), 0 left | 10 / 0 | 0 | 21.5 |
| z27f | success | ea5cfa01 | yes (234.4: crafted by the model's program) | 29 | 0 f, 2 fl, 16 gr, 3 st, 0 pl, 8 lg | 0 / 0 / 0 | 0 + 24; 0 | 29 (21 / 8), 0 left | 10 / 0 | 0 | 10.7 |
| z27b | success | ea5cfa01 | no | 12 | 23 f, 7 fl, 0 gr, 1 st, 1 pl, 6 lg | none: no bow (with one 28 / 28) | 0 + 0; 0 | 0 (0 / 0), 12 left | 0 / 10 | 0 | 37.7 |
| z28a | success | c8d85c7e | yes (287.0: picked up, a skeleton's drop with 39 of 384 uses) | 5 | 6 f, 0 fl, 0 gr, 2 st, 2 pl, 7 lg | 0 / 0 / 0 | 0 + 0; 0 | 5 (5 / 0), 0 left | 1 / 9 | 2 | 29.4 |
| z29c | success | 6eb85cfd | yes (226.8: picked up, a skeleton's drop with 34 of 384 uses) | 2 | 19 f, 0 fl, 16 gr, 2 st, 3 pl, 2 lg | 0 / 0 / 64 | 0 + 0; 0 | 2 (2 / 0), 0 left | 2 / 8 | 0 | 26.0 |
| z30c | success | 22754d68 | no | 0 | 0 f, 0 fl, 2 gr, 0 st, 0 pl, 22 lg, f&s | none: no bow (with one 0 / 0) | 0 + 0; 0 | 0 (0 / 0), 0 left | 0 / 10 | 0 | 32.6 |
| z30e | success | 22754d68 | no | 3 | 20 f, 4 fl, 16 gr, 1 st, 3 pl, 18 lg, f&s | none: no bow (with one 16 / 80) | 0 + 0; 0 | 0 (0 / 0), 3 left | 0 / 10 | 0 | 34.1 |
| z30b | success | 22754d68 | yes (62.7: made by the body of 3 string) | 6 | 14 f, 0 fl, 0 gr, 3 st, 0 pl, 16 lg | 0 / 0 / 0 | 4 + 0; 0 | 6 (6 / 0), 0 left | 3 / 7 | 0 | 17.8 |
| z30d | success | 22754d68 | no | 2 | 11 f, 0 fl, 0 gr, 0 st, 3 pl, 2 lg | none: no bow (with one 0 / 0) | 0 + 0; 0 | 0 (0 / 0), 2 left | 0 / 10 | 0 | 30.0 |
| z30a | success | 22754d68 | yes (218.1: picked up, a skeleton's drop with 1 of 384 uses) | 12 | 18 f, 0 fl, 3 gr, 0 st, 0 pl, 9 lg | 0 / 0 / 12 | 4 + 0; 0 | 16 (16 / 0), 0 left | 8 / 2 | 2 | 29.0 |
| cm4ge-02 | timeout | a555372c | no | 2 | 6 f, 10 fl, 0 gr, 2 st, 0 pl, 17 lg, f&s | none: no bow (with one 24 / 24) | 0 + 0; 0 | 0 (0 / 0), 2 left | 0 / 6 | 0 | 9.5 |
| cm4ga-03 | timeout | a555372c | yes (150.5: made by the body of 3 string) | 4 | 5 f, 1 fl, 16 gr, 1 st, 4 pl, 9 lg | 0 / 4 / 20 | 4 + 0; 4 | 6 (5 / 1), 2 left | 3 / 7 | 5 | 27.8 |

## 3. The owner's four questions

**1. Did the bot own a bow?** 13 of 30 carried one into the End. Where it came from: 9 picked up a skeleton's (a worn bow:
1 to 167 of 384 uses left when first carried; z30a's had 1 use left, and it met a second skeleton's with 201 uses six
minutes before the portal), 3 were made by the body of 3 string (z20c-s3 at 9 min, z30b at 63, cm4ga-03 at 150), 1 was
crafted by the model (z27f). Of the 17 without:

- 12 never held 3 string and no skeleton left a bow (string at most 0 to 2 in the whole run);
- 4 held the string and ran code from before room1 (2026-12-12, `ba80e440`: the bow made in every world, string never
  thrown): z19a-s1 stepped in with 6 string, z22a and z25b with 3 (their model crafted the bow in the End, 0 and 6 crystals
  shot), z27b had 4 on the way and none at the portal;
- 1 gave its bow away: z23a's model put a skeleton's bow into a chest 100 s after picking it up, with gravel and bones
  (`mc.deposit({..., bow: "all", ...})`, 75.4 min).

Since room1 (9 runs, z28a on): 5 with a bow, 4 without, and none of the 4 ever held 3 string (0, 0, 1, 0). So the code no
longer loses a bow it could have; what is missing is string.

**2. Did it carry arrows?** 27 of 30 did. With a bow: 2, 2, 4, 5, 6, 9, 12, 21, 23, 29, 34, 35, 39: three runs had the
gate's 32. Without a bow (useless there): 2, 2, 2, 2, 3, 3, 6, 8, 9, 10, 10, 11, 12, 18.

**3. Were the possible arrows crafted before the entry?** What the code counted as possible, yes: with a bow carried, no
run stepped in with a craft the gear moment or the End kit's step would have made. What it did not count:

- **13o's flint.** With no flint and steel carried one flint is kept back from the arrows ("the portal's light": a Nether
  portal a ghast put out). It was kept at the End's portal too. z18c-s3 (7 feathers), z25a (2) and cm4ga-03 (5) stepped in
  with that flint: 4 arrows each. z18c-s3's and cm4ga-03's model crafted them itself in the fight (cm4ga-03 after 27 minutes
  of towers, two of them shot before its time limit); z25a's stayed a flint. z29c's room threw its kept flint 3 minutes
  before the step in, with 19 feathers and 2 arrows carried.
- **Flint of gravel.** The owner's word of 11k (2026-11-26): "on the way to the End, after he has thrown the eyes of
  ender, he should make the remaining feathers into arrows too and get the flints needed for it out of gravel". 11k left it
  to the model (the stronghold pack's line, `helpers.flintFromGravel`), and the body keeps 16 gravel "for that flint"
  (`junk.ts` `SPOIL_KEEP`). `flint.py`: every run recalled the archery or the stronghold pack; a program called the helper or set
  gravel down itself before the Nether in 6 runs, in the End in 1 (z19a-s1, with no bow), and **on the stronghold's leg in
  none of the 30**. Six of the 13 bow runs
  stood at the portal with feathers, gravel and too little flint:

  | Run | Arrows | Feathers | Flint | Gravel | Sticks' wood | More arrows with the gravel |
  | --- | --- | --- | --- | --- | --- | --- |
  | z29c | 2 | 19 | 0 | 16 | yes | 64 |
  | z18c-s3 | 34 | 7 | 1 | 16 | yes | 28 |
  | cm4ga-03 | 4 | 5 | 1 | 16 | yes | 20 |
  | z30a | 12 | 18 | 0 | 3 | yes | 12 |
  | z13e-s5 | 23 | 4 | 0 | 16 | 2 sticks | 8 |
  | z27e | 39 | 6 | 0 | 12 | none | 0 |

- **Feathers with neither flint nor gravel** in 4 bow runs (z18d-s5 12, z20c-s3 25, z28a 6, z30b 14 feathers). Nothing
  carried makes arrows of them; gravel would have to be fetched (question 2 below).

Without a bow the body makes no arrows (18n: arrows count only with a bow to shoot them), which is right; the feathers and
flint such runs carried (z23e 20 and 7, z25c 26 and 5, z27b 23 and 7, z30e 20 and 4) are the bow's cost, not the arrows'.

**4. Were the arrows used in the End, also below the minimum?** Yes, in every run with a bow. The code has no minimum in
the End: `bowLock.ts` `bowLockReason` returns null there whatever the count (the 64 hold only outside the End, in a run
for the dragon); `mc.shoot` needs a bow and one arrow; an end crystal goes to `mc.smashCrystal` only with no bow or no
arrow (`crystalHand.ts` `shootOrSmash`); the gate's 32 arrows are one of three ways in, not a rule for the fight. The
traces agree: no result in the End has the lock's words, and the 13 runs shot every arrow they carried (cm4ga-03 had 2
left when its 3 hours were over). With 2, 2, 4, 5, 6 and 9 arrows the runs shot 1 to 5 crystals and broke the rest by hand.
`mc.smashCrystal` was called with a bow and 1 to 3 arrows still carried in 5 runs (14 calls): the model's choice at caged
crystals and one beyond the bow's reach, no refusal.

What the arrows are worth, from the wins: with a bow and 20 or more arrows the End took 8.5, 8.8, 10.7, 11.3, 21.5 and
27.3 minutes (median 11.0); with a bow and fewer, 17.8 to 29.4 (median 26.8); with no bow at the step in, 23.1 to 41.0
(median 31.1; two of these made a bow in the End). The ten crystals took 13 to 22 arrows where all ten were shot.

## 4. What the code does for the bow and the arrows (the line `f3546ef2`)

- **The bow.** In a run for the dragon the gear moment makes a bow of 3 string and 3 sticks as soon as they are carried
  (13o before the Nether; room1: in every world), string is never thrown, one bow is kept by the room. Nothing hunts for
  string (the owner's "no extra hunts"); a skeleton's bow is picked up with its drops.
- **Arrows on the way.** With a bow carried the gear moment crafts arrows of the feathers and flint carried in every world
  (14d), one flint kept while no flint and steel is carried (13o). The chicken watcher gathers the feathers. Flint from
  gravel is the model's (the stronghold pack); the body keeps 16 gravel.
- **The lock.** Outside the End, in a run for the dragon, no arrow is shot under 64 (ghasts excepted, 13o). In the End the
  bow is free.
- **At the end portal** (`endKit.ts` `endKitAtPortal`, inside `mc.enterPortal`): the gear moment's spare pickaxe and
  arrows; with fewer than 32 arrows that shoot, the stronghold's stone bricks mined to 192 blocks (5 minutes a call at
  most); a pickaxe for the uses; a meal. Then the gate: 32 arrows with a bow, or 192 blocks, or the pickaxes; a sword, a
  water bucket, the meals (4 with the arrows' way, else 12).
- **In the End.** `mc.shoot` at a crystal or the dragon with whatever is carried; with no bow or no arrow the crystal by
  hand from cover; the portal fight shoots the dragon in flight when a bow and arrows are carried.

## 5. What changed

Both in the End kit's step at the portal, each behind a knob of `src/body/endBow.ts` `endBowKnobs` (on by default; off is
the line `f3546ef2`). The knobs are development knobs (read from the environment for a measurement), not settings.

**`everyFlint` (`END_EVERY_FLINT=off`: 13o's flint kept everywhere).** `earlyGear.ts` `bowPlan`: the flint kept for a
portal's light is not kept at the End kit's step (`GearView.atEndPortal`, set by `endKitAtPortal`) and in the End
(`dimension`). Before that, in the overworld and the Nether, 13o's flint stays as it was.

**`gravelFlint` (`END_GRAVEL_FLINT=off`: none made).** A new step 1b of `endKitAtPortal`, after the spare pickaxe and the
arrows of the flint carried, before the bricks: with a bow carried, feathers beyond the flint carried, gravel, and sticks
or wood for them, the body makes flint of the gravel carried and then the arrows.

- How much (`gravelFlintPlan`, pure): the feathers left, the gravel, the sticks the wood makes (a plank 2, a log 8), and
  so many that the arrows come to a stack (64, the lock's own number) at most. With no flint carried its stack needs a
  free slot.
- How (`flintOfGravel`): as the pack's `helpers.flintFromGravel` (6f, 11k): a gravel block set down on the ground within
  reach (`blocks.ts` `placeNearby`) and mined again, until the flint wanted is carried, the gravel is used up, 5 minutes
  are over (`END_FLINT_MS`, the bricks' own limit) or 3 rounds failed in a row. Never beside lava, water, fire or a portal
  on any side or under them (`flintCellRefusal`: the drop pops where the block stood, and the end portal's room has the
  portal's lava and the open portal), and within 3 blocks of where it began (the first drill's bot was 11 blocks off after
  46 rounds: the nearest free cell lay on the same side each round, and it stepped to each drop).
- A wait declared to the standstill watch while it lasts (`standstill.ts` `beginWait`): 12k reads a block set down and
  dug again with the items as before as "work undone", and between two flints 30 s pass about 1 time in 5.
- Then the arrows of all the flint (`bowPlan`, `makeEarlyGear`). `BowMake.planksFrom.logs`: the sticks' logs are counted
  (16 crafts take 16 sticks: 2 logs; with one log's 4 planks the stick craft failed). With the knob off: one log, the line.
- Only the gravel carried. None is looked for or fetched.
- With 32 or more arrows after it, the gate's arrows' way holds and step 2 (the bricks, up to 5 minutes of mining) drops
  out, as the gate's own rule has it. The gate's numbers are not touched.

**Model-facing text, said plainly.** New, and only while the new step runs: three `end_kit` event lines (its start: what is
carried, how much flint for how many arrows, the limit, that a cut call goes on at the next `mc.enterPortal`; its end:
flint made, rounds, seconds, gravel left; a cut), and the observation's line of what the body does now (`stepDoing`,
sync1: "making flint of the gravel carried at the end portal for the End's arrows before it steps in (3 of 16 flint so
far)"). They are needed: without them a call of minutes at the portal reads as a hang (sync1's case). With no flint to
make, every request is as before. No pack, no line of `apiReference.ts` and no tool text is changed: the stronghold
pack's line (make the flint on the walk) is still true, and `mc.enterPortal`'s line already says the kit step makes "the
arrows".

**Not changed** (the brief's list): the bow lock outside the End; the gate's 32 arrows, 192 blocks and pickaxes, the food,
the sword, the water bucket; the crystals by hand; the chicken watcher; every health threshold and shield rule; no hunt
for string, feathers or gravel.

## 6. Tests

**Unit** (`src/body/endbow1.test.ts`, 7 tests, the kits those of the traces):

- the bow in the End: free with 1, 2, 8, 31 and 63 arrows in a run for the dragon, locked outside the End under 64 with
  the same counts (a ghast free); with no arrow or no bow the crystal goes by hand (pinned, nothing changed);
- the gate's numbers unchanged: 32 arrows with a bow are the arrows' way, 12 arrows with 192 blocks go in by the blocks;
- `everyFlint`: z18c-s3's, z25a's and cm4ga-03's kits make 4 arrows more at the portal and in the End; on the stronghold's
  leg and in the Nether 13o's flint stays; knob off: the line at the portal and in the End;
- no arrows without a bow, no bow without 3 string (z25c's kit: nothing; z19a-s1's kit today: the bow and the arrows);
- `gravelFlintPlan` on the six kits of section 3 and its caps (the feathers, the gravel, the sticks' wood, a stack of
  arrows, a free slot), a crossbow, both knobs off and on;
- the sticks' logs (16 crafts: 2 logs; knob off: one, the line);
- where the gravel is set down (never beside lava, water or a portal, within 3 of where it began).

`endKit14d.test.ts`'s pins of 13o's flint ("a flint kept without a flint and steel": 1 of 2 on the leg) hold unchanged.

**Server** (`src/body/endbow1.itest.ts`): an end portal built in the arena as 19k's, the End run on, the gate's kit whole
by the blocks' way, and on top what the run carried for the bow at its step in; `mc.enterPortal()` through
`Body.runProgram` with the standstill watch on. The line is both knobs off, the fix both on; 4 reps an arm, 24 of 24
green. Arrows carried into the End:

| Kit | Line (4 reps) | Fix (4 reps) | Flint made of gravel | Rounds | The flint's seconds | The call's seconds, line / fix |
| --- | --- | --- | --- | --- | --- | --- |
| z25a: 35 arrows, 2 feathers, 1 flint, no gravel | 35, 35, 35, 35 | 39, 39, 39, 39 | none to make | | | 2.1 to 2.4 / 7.2 to 8.2 |
| cm4ga-03: 4 arrows, 5 feathers, 1 flint, 16 gravel | 4, 4, 4, 4 | 24, 24, 24, 24 | 4, 4, 4, 4 of 4 | 46, 40, 107, 19 | 98, 86, 228, 40 | 2.0 to 2.1 / 114, 100, 243, 55 |
| z29c: 2 arrows, 19 feathers, no flint, 16 gravel | 2, 2, 2, 2 | 62, 50, 50, 50 | 15, 12, 12, 12 of 16 | 141, 137, 139, 143 | 300 (the limit) | 2.0 to 2.1 / 315 to 317 |

All 24 stepped into the End. In the fix arm no flint was left over, no gravel was lost (the gravel left and the flint made
add up to the gravel carried in every rep), no gravel block stood about the portal afterwards, and the standstill watch
cut no call. 772 rounds gave 67 flint (1 in 11.5; the game's 1 in 10), 2.10 to 2.19 s a round with no shovel. z29c's kit
ends at the 5 minutes with 1 to 4 gravel left; its 50 to 62 arrows are over the gate's 32, so the bricks' mining would not
follow in a run.

**Neighbours on the fix** (one job, test server 1): 9 of 9 files green, 42 tests: `endKitPortal14d.itest.ts` 2 of 2 (the
End kit's step with no arrow: the spare, the bricks, a meal), `endGate19k.itest.ts` 12 of 12 (z19a-s1's kit with 6
string, 9 feathers and 16 gravel is still refused: it has no table and no wood for one, so no bow is made and no flint),
`endGate19k2.itest.ts` 8 of 8, `bodyNowSync1.itest.ts` 3 of 3 (the bricks' mining said and named), `room1.itest.ts` 5 of
5, `earlyGear7f.itest.ts` 6 of 6, `ghastBow13o.itest.ts` 3 of 3 (the lock's one exception), `crystalHand11f.itest.ts` 2 of
2 (the crystals by hand on the real island: 9 broken, 0.4 damage each, no death), `endKit14d.itest.ts` 1 of 1. The unit
neighbours (`endKit14d`, `endKit18n`, `endGate19k`, `endGate19k2`, `room1`, `ghastBow13o`, `bowLock`, `earlyGear`,
`descentKit20g`, `standstill10k`, `standstill12k`, `bodyNowSync1`, the packs' and the reference's tests and the other
files that plan the early gear): 239 of 239.

**Typecheck and the whole unit suite.** `npm run typecheck` clean. `npx tsx --test --test-concurrency=1 "src/**/*.test.ts"`
once (33 minutes, beside the neighbours' job): 5,977 tests, 5,970 passed, 5 skipped, 2 failed: the two of
`managers.test.ts` that are red on Windows on the line ("the site managers are started once ...", "a manager whose process
ends badly ..."). After it only comments changed (the measurement in `endBow.ts`'s header).

**Test servers.** Slot 3 (made by this round's first job) and slot 1 (made by its second, used again by the third) are left
up with `--keep`.

## 7. Open points

- The flint's making was measured in the arena on flat stone, not in a stronghold's portal room: there the silverfish
  spawner's mobs cut the call (the reflexes), and the next `mc.enterPortal` goes on with the rest, as the bricks' mining
  does. Not seen in a game or a run.
- A gravel block that was set down when a cut came stays where it stands (one block of 16); the next call sets down the
  next.
- A crossbow counts as the gate's bow (19k) but `mc.shoot` shoots a `bow` only; the flint step asks for a `bow`. No run
  carried a crossbow into the End.
- `descentKit.ts` counts every flint toward the arrows' way before the descent while `bowPlan` keeps 13o's one there:
  the descent's check can read 4 arrows more than are made before the portal. With `everyFlint` they are made at the
  portal; left as it is.
- The room's advisor may throw flint (z29c: its one flint, at the portal). The kit's lines name the feathers and "flint
  from gravel", not the flint carried. Not touched: model-facing text.
- z30a carried a skeleton's bow with 1 of 384 uses for 100 minutes and met a better one by luck 6 minutes before the
  portal. A bow that breaks at its first shot in the End is not looked for anywhere.
- The arrows' sticks come from one kind of log (`bowPlan`'s `planksFrom`, as before): a kit whose logs of that kind are
  fewer than the sticks take fails the stick craft, the flint stays carried and the line says so.
- Two of the 32 runs have no trace on disk any more.

## 8. Questions for the owner

1. **String for the bow.** 17 of 30 runs came to the End without a bow, 12 of them because they never held 3 string and
   met no skeleton's bow; since room1 that is the only reason left (4 of 9). The bow is in the basic kit, but nothing gets
   its string: a spider's drop by chance, a cobweb cut with the sword (the stronghold's corridors and mineshafts have
   them). Should the body get string on purpose (cobwebs in sight on the stronghold's leg, spiders at night), or stay with
   what falls to it? A new hunt is yours to decide; nothing is built.
2. **Gravel for the flint.** 11k's word is to get the flint out of gravel and to go in without it when none is found.
   The body now uses the gravel it carries; 4 of 13 bow runs carried feathers and no gravel at all (6 to 25 feathers).
   Should the body take gravel it sees on the stronghold's leg (a river bed, a beach on the way) when it carries a bow
   and feathers without flint? Not built: it is a gathering the model was told to do and never did.
3. **Arrows without a bow.** 14 runs carried 2 to 18 arrows and feathers and flint for up to 28 more with no bow. Is that
   fine as it is (they cost a slot or two), or should the model be told at the portal that they are of no use without 3
   string?
4. **The model's deposit of the bow** (z23a, once, before room1): should `mc.deposit` refuse the run's one bow in a run
   for the dragon, as the room refuses to throw it?

## The coordinator's review (2026-12-14)

**Merged** into main with `--no-ff` (4879e996), beside cell1, rloop1, settle1 and dive1. The merge had no conflict.

- **The four questions are answered from the traces, run by run.** The tools in `tools/endbow1/` read each trace's
  inventory states, programs and crystal records. The table has every column the brief asked for.
- **The two changes are narrow, and each has its knob.** Both act only at the End kit's step at the portal and in the End:
  - 13o's flint is no longer kept there.
  - The flint for the feathers left is made of the gravel carried, as 11k asked.

  Outside the End's portal nothing changes. The gate's numbers, the bow lock, the crystals by hand and the watchers are as
  they were.
- **The gravel is dug with the hand.** `tools.ts chooseTool` takes the hand where no tool is quicker, so a pickaxe wears
  nothing at the 50 to 140 rounds. That was checked in the code, not measured.
- **Model-facing text:** only the step's own event lines and its line of what the body does now (sync1). No pack, tool
  text or `apiReference.ts` line changed.
- **The owner answered the round's questions the same day; round endbow2 builds his answers:**
  - arrows only with a bow carried or 3 string for one, the model's craft included;
  - the flint made with no time limit, until no more arrows can be made or 32 are carried;
  - a spider watcher from the stronghold's reckoning until the End, while no bow can be had;
  - gravel gathered on the way while flint and gravel are under 8;
  - the last bow never put into a chest.

  So this round's 5-minute limit and its stack of 64 are replaced there.
- **Checks by the coordinator on the merged main** (cell1, rloop1, settle1, dive1 and endbow1 together):
  - `npm run typecheck` is clean.
  - The unit files of endbow1, endKit14d, earlyGear, bowLock, crystalHand, dive1, settle1, cell1 and guide: 63 of 63 pass.
  - On a new test server (removed afterwards), 3 of 3 tests pass:

    | Drill | Result |
    | --- | --- |
    | `endbow1.itest.ts`, cm4ga-03's kit, fix arm, 1 rep | into the End with 24 arrows (4 before); 4 of 4 flint in 46 rounds, 95.7 s; the standstill watch cut nothing |
    | `endKitPortal14d.itest.ts` | `END_KIT` off and on, both green |

- **The round's test servers** (slots 1 and 3, left up with `--keep`) are removed: slot 1 by the drill's own claim, slot 3
  by the coordinator.
