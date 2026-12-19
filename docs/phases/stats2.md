# Round stats2: a void death read as the void, not a fall

## The owner's word (2026-12-05)

On 19h4's open point 6 (the coordinator's 139), "the statistics read 'fell out of the world' as the kind 'fall', not
'void' ... Fix it?": **yes, a small round.** With an `EXTRACTOR_VERSION` bump, which re-extracts the records.

Statistics only: nothing the agent does or the model reads changes; no server test, no eval run.

## The case

- `src/stats/record.ts kindOfCause` read a death message's kind with a list of patterns, the fall's
  (`/fell|fall|hit the ground|kinetic energy/`) before the void's (`/out of the world|void/`). The game's void message
  "fell out of the world" matched "fell" first: kind `fall`, and so label `fall` (`deathLabel` names a mob only for a blow,
  a shot, a blast or a spell). The dashboard's Runs page groups deaths by the label
  (`pipeline/ui/src/agents/RunsApp.svelte`, `countBy(deaths, d => d.label)`), so a void death was counted under "fall".
- The game's other void message, "didn't want to live in the same world as `<mob>`" (the void within a moment of a mob's hit,
  which then has the kill credit), matched no pattern at all: kind `other`, no killer.
- The game's own words (1.21.11): the death messages of `minecraft-data`'s `pc/1.21.11/language.json` (101 of them, the
  one in `node_modules`), and the game's damage types: `out_of_world` has no `death_message_type`, only `fall` and
  `ender_pearl` have `fall_variants`. So a void
  death always says one of the two `death.attack.outOfWorld` messages, never one of the fall variants.
- In the store (a copy of `~/.cache/voxelborne/run-stats.jsonl` of 2026-12-05: 349 runs, 224 deaths): three
  "fell out of the world", all read as `fall`, all in the End: z13i-s3 (z1, 330.6 min), z11f-s5r2 (z1, 69.4 min, a
  resumed run, kept out of the figures since 11u) and g3few8-2 (g3-few-arrows, 9.4 min). No "same world as".

## The change

1. **The void before the fall** (`record.ts kindOfCause`): `/out of the world|same world as|void/` is tested just before
   the fall's pattern (it was after the magic's). Lava, drowning, shots and blasts still come first; none of their
   messages has these words.
2. **The void's mob** (`record.ts readCause`, the reading of `readDeathMessage` without the bot's name, now its own
   function): the killer's pattern also takes "the same world as `<mob>`". The label stays `void` (`deathLabel` as before:
   a void death, like a fall, is grouped by its kind).
3. **`EXTRACTOR_VERSION` 2** (`types.ts`): every record a backfill or a run's end extracts from a trace says 2, and
   differs from the stored record of 1, so the backfill writes it anew.
4. **The stored messages read again** (`record.ts rereadDeaths`, the backfill in `cli.ts`). A bump re-extracts only the
   runs whose traces a backfill reads. The store's records point at the traces they were read from; on 2026-12-05 14 of
   the 349 were still there (the coordinator's snapshot folders in Temp go, and the box's `/app/runs/...` paths are the
   container's). Every folder on this machine with a trace in it (157 traces) reaches 146 of the 365 runs a backfill over
   them makes; two of the three void deaths (z11f-s5r2, g3few8-2) have no trace anywhere (their folders are empty). A
   death with a message takes its kind and killer from the message alone, and the record keeps the message (`cause`). So
   after the traces, the backfill reads each stored death's message again with the current reader, and writes the run
   when one reads otherwise now: its deaths' `killer`, `kind` and `label` anew, the rest as stored, its `extractor` as it
   was (the number says which extraction read its trace). A death with no message (named by its last hurt) is left. Only
   runs that change are written, so a second backfill writes nothing.

No knob: the common brief's knob lets a server test measure a behaviour of the body line against fix; this is the
extraction of stored traces, and its line is the extractor of 1, measured against the fix below on copies of the store.

Model-facing text: none. The dashboard: no type and no label changed (`void` was in `DEATH_KINDS`; the tab writes a kind
in small letters, "void").

## Measurements, line against fix

### Every death message of the game

Each of the 101 death messages of 1.21.11 (`%1$s` the bot, `%2$s` "Ender Dragon", `%3$s` an item), read by
`readDeathMessage` on the line (c6361645) and on the fix:

| Message | Line | Fix |
| --- | --- | --- |
| `death.attack.outOfWorld` "fell out of the world" | fall, no mob | **void**, no mob |
| `death.attack.outOfWorld.player` "didn't want to live in the same world as Ender Dragon" | other, no mob | **void**, Ender Dragon |
| the other 99 | | the same kind, mob and label |

The 16 fall messages (`death.attack.fall[.player]`, `death.attack.flyIntoWall[.player]`, the seven `death.fell.accident.*`,
`death.fell.assist[.item]`, `death.fell.finish[.item]`, `death.fell.killer`) are falls in both arms.

### The store, re-extracted (copies; the live file was never written)

Both arms backfilled a copy each of the store over the same 157 traces (`~/.cache/voxelborne/coordinator`,
`~/.cache/voxelborne/wins`, the three Temp scratchpad folders with traces, the main checkout's `runs/`):

| | Line (extractor 1) | Fix (extractor 2) |
| --- | --- | --- |
| Runs after the backfill | 365 (16 added) | 365 (16 added) |
| From a trace: updated, unchanged | 4, 137 | 130, 11 (the same run's trace a second time) |
| Deaths read anew from the stored message | – | 2 |
| Deaths | 225 | 225 |
| Deaths that read otherwise than the line's | – | 3 |
| Anything else that differs (trace paths aside) | – | none |

The three, all "fell out of the world" in the End:

| Run | Scenario | Minute | Line | Fix | How |
| --- | --- | --- | --- | --- | --- |
| z13i-s3 | z1 | 330.6 | fall | void | re-extracted from its trace (snap-df303ec1 in a Temp scratchpad) |
| z11f-s5r2 | z1, resumed (not in the figures) | 69.4 | fall | void | its stored message read again (trace gone) |
| g3few8-2 | g3-few-arrows | 9.4 | fall | void | its stored message read again (trace gone) |

The Runs page's deaths by cause (`aggregate.ts countBy` over `deathRows`):

| | Line | Fix |
| --- | --- | --- |
| z1, the tab's default filter (254 runs, 206 deaths) | fall 8 | fall 7, void 1 |
| Every scenario (365 runs, 225 deaths) | fall 12 | fall 9, void 3 |

The re-read alone, a backfill over an empty folder on a third copy: the same three deaths void (3 lines appended, nothing
else; z1 by default fall 7, void 1), and a second backfill wrote nothing.

## Checks

- Unit tests `src/stats/voidKindStats2.test.ts` (6): the two void messages (with and without a mob), the 16 fall messages
  still falls with their mobs, the world border's message neither void nor fall, a run's void deaths grouped under void
  (also one with no message and the last hurt `out_of_world`), `rereadDeaths` (a stored record of extractor 1: the void
  read again, a death with no message and one that reads the same untouched, the allowed deaths too, no change twice), and
  the backfill itself (`cli.ts` in a child process on a temporary store: a run with its trace re-extracted to 2, a run
  without one read again, an unchanged one left, a second backfill writes nothing).
- `npx tsc --noEmit -p .` clean.
- `src/stats/*.test.ts`, `src/control/server.test.ts`: 44 of 44; `src/eval/*.test.ts`, `src/supervisor/programs.test.ts`:
  105 of 105.
- `pipeline/ui` (its `node_modules` a junction to the main checkout's for the run, removed after with `rmdir`):
  `npm run check` 0 errors, 0 warnings (752 files); `npm run build` built.
- The unit suite on the branch (`npx tsx --test --test-concurrency=1 "src/**/*.test.ts"`, at 562dc975): 4,246 of 4,248
  passed, 2 skipped (the pipeline's service, `PIPELINE_V1_URL` not set), none failed (45.3 min, beside the other rounds).

## For the merge

The live store is re-read by a backfill after the merge, from the main checkout:

- `npm run stats -- backfill <an empty folder>` re-reads the stored messages only: the three deaths above become void,
  three lines appended, nothing else.
- `npm run stats -- backfill <folders with traces>` also re-extracts every run whose trace it finds (extractor 2). Over
  the 157 traces of today it also adds 16 runs the store has not got: aborted z1 runs of the coordinator's (z9n-s1,
  z11c-s2r, z11f-s5, z11l-s5, z12i-s8, z12j-s7, z13q-s7, z13w-s6, z13x-s3, z14b-s2, z14d-s4, z14k-s2, z14l-s3, z14m-s5,
  z15j-s3, z15k-s6; the tab's "finished runs only" hides them), and updates 4 stored while they ran (z9j-s1, z9k-s2,
  z9m-s7, z9t-s7: `running`, now `aborted`). That is the backfill as it was, not this round's.

## Open points and questions for the owner

1. **Other death messages of 1.21.11 that read wrong** (seen in the table of all 101, not changed here, the round is the
   void's): `was speared by <mob>` (the spear of 1.21.11; one in the store, bw5-settlement's "was speared by Zombie") is
   `other`, not a blow by its mob; `was smashed by <mob>` (the mace) `other`; `was roasted in dragon's breath [by Ender
   Dragon]` `other`, not the dragon's magic; `was killed by magic` reads as a blow by "magic"; `was squashed by a falling
   anvil/block`, `was skewered by a falling stalactite` read "a falling anvil" etc. as the mob; `was obliterated by a
   sonically-charged shriek` (the warden) names "a sonically-charged shriek"; `died because of <mob>`,
   `walked into the danger zone due to <mob>` name none. Read them right too (another bump)? Recommendation: the spear and the dragon's
   breath at least, the ones z1 can meet.
2. **The world border's "left the confines of this world"** stays `other` (the border at 30 million blocks is no void);
   pinned in the tests.
3. **The re-read in the backfill** is new: it runs on every backfill, over the whole store, and writes only where a
   stored message reads otherwise now. A future change of `readDeathMessage` reaches the old records the same way; a
   change of anything else needs the traces, as before.
4. **The live store** is not written by this round; the coordinator's backfill after the merge does it (above).

## The coordinator's review

A statistics-only round (no body, no model-facing text), reviewed light as the owner's rule for small changes allows: merged
into `main` (c6361645) without a conflict; `npx tsc --noEmit` clean; `src/stats/*` and `src/control/server.test.ts` 44 of 44;
the round's own full suite 4,246 of 4,248 (2 skipped, none failed). The added re-read (`rereadDeaths`) is kept: without it two
of the three void deaths stay "fall" for good (their traces are gone), which is what the owner's 139 asked to end. The live
store is backfilled after the merge (`npm run stats -- backfill <an empty folder>`, a copy of the store kept first). The
round's question 2 (other misread messages: the spear, dragon's breath, the mace, "magic", falling blocks, the shriek) is put
to the owner. Merged.
