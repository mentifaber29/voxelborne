# Round room1: 192 plain blocks kept, junk thrown first, a bow of 3 string in the End run

Main `1976cc5e`, worked in the shared checkout. The owner's word of 2026-12-12 after cmp1-haiku's death in the Nether
(translated):

> "with 192 even: the 32 were only ever meant as a reserve and not as a maximum. Above all he should first throw away useless
> things he really does not need, like spider eyes or bones. ... Also see to it that a bow is in the base kit for the End run
> too, that is, that he makes one simply when he has none yet as soon as he has the material, the 3 strings for it. He often
> throws strings away and so almost never has a bow, and cannot make one before the step into the End."

Three behaviours, each behind its knob. Two older rules hold: no hunt for a bow or string before the Nether (the owner's word of
2026-11-20), and the bow lock outside the End under 64 arrows (`bowLock.ts`). The bow is made of the string already carried, and
string is never searched for.

## 1. The cases

### 1.1 cmp1-haiku: plain blocks thrown "beyond the 32"

Trace `runs/cloud/cmp1-haiku/vb-cmp1-haiku-01-toby/run-01.jsonl`, the End run with vanilla perception, read offline.

- **Before the Nether.** The junk reflex (`junk_out`, `junk.ts KEEP_BLOCKS` 128) threw plain blocks down to 128 several times,
  the last at 87.1 min. The bot went in with 125 cobblestone.
- **In the Nether** the room asked the model three times (2 free, 4 wanted). Each time the model took "the 32" from the
  request's kit line as the amount to keep:

| min | the model's answer | its reason (cut) |
| --- | --- | --- |
| 90.2 | leaf_litter 1, smoker 1, cobblestone 61 | "the 61-cobblestone stack is beyond the 32 wanted while the 64 left still covers the pillars" |
| 91.1 | golden_sword 1, iron_pickaxe 1 (2/250), netherrack 50 | "46 netherrack (60 cobblestone still cover the 32 plain blocks wanted)" |
| 92.8 | leaf_litter 1, smoker 1, cobblestone 57 | "64 cobblestone still stays above the 32 wanted for pillars and bridges" |

The answers never named the spider eye or the bone carried the whole time. At 87.0 the model threw 4 string ("the bow is
already made").

At 91.7, with 110 blocks carried, the fortress search had still offered its lava bridges. From 93.2 on, every lava bridge was
refused, with 26 to 34 blocks carried: "its far side not within the 33 blocks carried (8 kept in reserve)". A bridge is begun only
when the far shore lies within what is carried less 8. At 97.4 the bot stood 35 blocks over the lava sea with no way on. A
ghast's fireball knocked it off, 44 blocks down into the lava, and it died at 97.5 min.

### 1.2 The local batches: string thrown, no bow made

The batches of 2026-12-08 to 12-11 (tobyclara1, clara1, benny1): 193 traces, 121 runs, read with the scratch scripts
`strings.py` and `bows.py`.

- **String.** 35 runs threw string for room, 210 string in all, in 55 throws. Every throw was the model's answer. 23 of them
  came with no bow carried. By world: 36 throws in the overworld, 14 in the Nether, 5 in the End.
- **The bow.** The room threw a bow three times: tobyclara1-10 at 152.1, benny1-13-r3 at 88.9 and benny1-24-r4 at 103.5. Of the
  8 runs that reached the End, 3 carried a bow.
- **tobyclara1-02** (the dragon's winner) threw its 8 string in the End at 180.3 ("not needed for the End fight"). Its very
  next program was `mc.craft("bow", 1)`, and it failed: "Bow materials are gone". At 181.4 the model walked back to the drop
  ("I found the discarded string") and made the bow at 181.49, more than a minute of the fight with the dragon looking on.
- **13o's bow** (`earlyGear.ts bowPlan`) was made within minutes of the third string in every run where that string came before
  the Nether, and never after the Nether:
  - tobyclara1-04 carried 3 or more string and no bow from 217.1 to 257.0 min;
  - tobyclara1-09 did the same from 251.0 to 280.7, then threw 7 string;
  - clara1-02 did the same from 270.2 to 284.4.

## 2. The causes

- **The 32.** `PLAIN_KEPT` (roomChoice.ts, 10l) was the body's own throw's floor. The room request's kit line said "32 or more
  cobblestone or other plain blocks", and the reserve check (dia1) counted "plain blocks: 32 wanted". The model read both as a
  cap: everything beyond the 32 could go.
- **Junk.** Nothing threw junk before the model was asked. The junk reflex keeps no spider eye (`SPOIL_KEEP` 0), but it acts
  only at 2 free slots or fewer and only for spoil that no kit line names. The room left it all to the model, and the model
  threw blocks and tools instead.
- **String and the bow.** 13o made the bow only in the overworld before the Nether (no rod and no eye carried). Nothing kept
  string. The kit line said "For the End: the bow" without saying where it comes from.

## 3. The change

| Knob (env) | File | The fix | The line (off) |
| --- | --- | --- | --- |
| `roomKitKnobs.plain` (`ROOM_PLAIN_192`) | roomChoice.ts, makeRoom.ts | 192 plain blocks kept when room is made, in every world. `plainKeptNow()` sets the body's own throw (`leastNeeded`) and the reserve check ("plain blocks: 192 wanted"). The kit gets a line of its own: "192 of those carried are kept when room is made, in every world (a reserve kept, not a number to gather)". The End line loses its "32 or more". | 32 |
| `roomKitKnobs.junkFirst` (`ROOM_JUNK_FIRST`) | roomChoice.ts `JUNK_FIRST`, `junkFirst`; makeRoom.ts `junkStacksOf`, `junkFirstThrow` | Before the model is asked, the body throws whole the stacks of spider eye, bone, poisonous potato, leaf litter, moss carpet, short grass, cobweb and pointed dripstone. It does this at a moment the room calls safe, away from where the bot goes, and only with a model to ask (8j: nothing thrown by guessing). Kept: a kind the call gathers, a kind the goal or the step names (`namesItem`: "spider eyes", "bones", "bone meal"), anything the throw keeps or holds back, and a bone while the bed's wool needs bone meal (`bedBones`, woolDye.ts). The model is asked only for the slots still short, with the junk left out. The request ahead (8t) counts the junk's slots as free and leaves the junk out of its slots. One event (`room_made` with `junkFirst`) and one line: "threw out ... first (junk first: ...)". Rotten flesh is not on the list: it is the body's last food (7l). | the model's word on every slot |
| `bowKitKnobs.anywhere` (`BOW_ANYWHERE`) | bowKit.ts, earlyGear.ts `bowPlan` | In the End run the gear moment makes the bow in every world once 3 string are carried and no bow is. The sticks come from planks or a log, and a crafting table is used as for every craft there. Reason: "the End run's bow, 3 string, no bow". | 13o: in the overworld before the Nether only |
| `bowKitKnobs.string` (`ROOM_END_STRING`) | makeRoom.ts `roomKeeps` | In the End run the room's throw never takes string, whatever the model names. It says so: "kept by the body: string (the bow's string: never thrown in the End run)". The kit's End line: "the bow (the body makes it of 3 string carried when none is carried; string is never thrown out)". | the model's word |
| `bowKitKnobs.bow` (`ROOM_END_BOW`) | roomReserves.ts | In the End run one bow is a reserve: the best one is kept, and a second may go. | none |

**Model-facing text changed on purpose** (the room request's kit lines, the reserve lines' counts, two pack lines):

- `kitLines()`: the plain-block line (new), and the End line (its bow, and no "32 or more").
- `packs/archery.md` (the bow's line): "The bow is part of the kit of a run for the dragon (the owner's word, room1): with none
  carried the body makes it of 3 string carried in every world, the Nether and the End too, and string is never thrown out for
  room."
- `packs/nether.md`: "With 3 string carried (before the Nether or in it) the body makes the bow by itself".

None of these was measured with a model (see 5).

**Not changed:**

- The junk reflex's 128 (`junk.ts KEEP_BLOCKS`; its End-run 192 from the stronghold on stays). The owner did not say whether it
  moves too: a question in 6. Answered the same day: it moves, room1b (section 7).
- `loot.ts ALWAYS_WORTH`: the gather reflex still walks to a bone.
- The fortress search's edges and bridges.

## 4. Tests

### 4.1 Unit tests

`room1.test.ts` (14), on the runs' own inventories:

- **cmp1-haiku at 90.2.**
  - fix: spider eye, bone and leaf litter thrown first, no model asked, free 2 to 5, 125 cobblestone kept;
  - line: leaf litter, smoker, 61 cobblestone (the trace's throw);
  - 192 alone: the model asked ("plain blocks: 192 wanted, 125 carried"), the cobblestone kept, free 2 to 4.
- **At 91.1.**
  - fix: spider eye and bone, no model asked, free 2 to 4;
  - line: 50 netherrack thrown;
  - 192 alone: netherrack kept, the iron pickaxe of 2/250 thrown.
- **The junk short of the room**: the model asked for the rest with the junk out of its slots, and both said in the made
  room's words.
- **The junk's keeps**: no model, what the call gathers, what the step names, the bed's bone.
- **The request ahead**: none while the junk covers the need; otherwise it goes out without the junk.
- **tobyclara1-02 at 180.3 in the End.**
  - fix: the bone first, the warped planks thrown, the 8 string kept and said;
  - line: the string thrown.
- **String kept** only in the End run and only with its knob on.
- **The bow reserve**: one kept, the better of two; none outside the End run or with its knob off.
- **`bowPlan`**: a bow in the Nether, the End and the overworld after the rods; none with 2 string, without an End run or with a
  bow carried; 13o's words with the knob off.
- **The kit's words**: the fix's and the line's exact lines.
- **`leastNeeded`** with 188 and 302 plain blocks.
- **The made room's words.**

**Older tests put on room1's line through the knobs.** Each pins an older round's case on its own inventory: bones, spider eyes
or leaf litter in it, the 32, 13o's reasons, the 8t request ahead with 2 bones. Each file says so in a comment, and room1's tests
measure the same rules with the knobs on.

- Unit tests: `roomChoice.test.ts`, `room20f2.test.ts`, `room20f3.test.ts`, `roomFood25f.test.ts`, `pearlRoam10l.test.ts`,
  `roomAhead.test.ts`, and the "no bow after the Nether" assertions of `endKit14d.test.ts` and `ghastBow13o.test.ts`.
- Server tests: `craftRoom20f2`, `descentKit20g`, `diamondGearDia1`, `helmetAhead20d`, `helmetAhead20d2`, `legLogs20f2`,
  `pearlRoam10l`, `room20f3`, `room8j`, `roomReservesDia1`, `upgrade7a` (`.itest.ts`).

`npm run typecheck`: clean. `npm test`, first run: 5646 tests, 5628 pass, 4 skipped, 14 fail. Eleven of the failures were the 8t
file's; it passes 13 of 13 once put on the line. The other 3 are in `src/supervisor/programs.test.ts` and `supervisor.test.ts`:
Windows paths (`C:\checkout`, `system32\taskkill.exe`) and a compose call. They fail alone on this Mac too, and they import
nothing of this round.

`npm test`, last run: 5637 pass, 5 fail. Three are the supervisor's 3 above. The other two are `lavaHandover10z.test.ts` and
`vines19f5.test.ts`; both passed in the first run and pass 3 of 3 alone. They are timed, the machine's load average was 6.3, and
they import nothing of this round.

### 4.2 Server tests

`room1.itest.ts` (`npm run test:file -- src/body/room1.itest.ts`, a test server of its own, 2 reps an arm): 4 of 4 pass.

| case | line (2 of 2 alike) | fix (2 of 2 alike) |
| --- | --- | --- |
| junk (90.2) | the model asked once, throws leaf litter, smoker, 61 cobblestone; 64 left, the spider eye and the bone kept; free 2 to 5 | no model asked; spider eye, bone, leaf litter thrown; 125 cobblestone and the smoker kept; free 2 to 5 |
| plain (91.1, junk first off) | kept 32: golden sword, iron pickaxe, 50 netherrack thrown; free 2 to 5 | kept 192: the 50 netherrack kept, the sword and the 2/250 pickaxe thrown; free 2 to 4 |
| string (180.3, the End run) | 4 warped planks and 8 string thrown, the 2 eyes kept (20f3); free 1 to 3 | the bone first, then the warped planks; 8 string kept, 2 eyes kept; free 1 to 3 |
| bow (rods carried, 3 string) | the gear plan has no bow ("after the Nether"); 3 string, no bow | the plan "the End run's bow"; a bow made (2 planks into sticks, the table carried); 0 string |

The arena is the overworld's sky for every case, though the trace's places were the Nether and the End. So the reserves' rules
for the Nether were not in play; the End run's mark was.

The older room server tests on room1's line, in one call: `npm run test:file -- src/body/room20f3.itest.ts
src/body/craftRoom20f2.itest.ts src/body/roomReservesDia1.itest.ts src/body/room8j.itest.ts`, with `ROOM20F3_REPS=1` and
`CRAFT20F2_REPS=1`. 16 of 16 pass:

- room20f3: 3 of 3;
- craftRoom20f2: 6 of 6;
- roomReservesDia1: 1 of 1;
- room8j with 8t: 6 of 6.

Put on the line but not run this round: `descentKit20g`, `diamondGearDia1`, `helmetAhead20d`, `helmetAhead20d2`, `legLogs20f2`,
`pearlRoam10l`, `upgrade7a`. With every room1 knob off, the code there is the line's; the unit tests above pin that.

## 5. Not measured

- **No run with a model.** No eval or cloud run was made (none without the owner's go). Not known yet:
  - what the model does with the new kit line and the 192 in the reserve lines;
  - whether it asks for room more often now that fewer blocks may go;
  - whether a run then carries too many blocks.
- **The junk reflex** still threw plain blocks beyond 128 at 2 free slots or fewer, in every world. In cmp1-haiku's Nether (125
  cobblestone and 50 netherrack) it would have thrown 47 of the room's 192. Since room1b it keeps 192 (section 7).

## 6. Open

1. **The junk reflex's 128** (`junk.ts KEEP_BLOCKS`): should it move to 192 too? The owner's word named the room's reserve.
   Answered on 2026-12-12: yes (room1b, section 7).
2. **The bone in the gather reflex** (`loot.ts ALWAYS_WORTH`): it is still always worth picking up, so a bone thrown as junk can
   be walked to again by a later gathering. Only the items of the throw itself are no drops to go for (`noteThrown`, 10
   minutes).
3. **The junk list is a constant.** It holds the owner's two, a poisonous potato, and the ground's spoil the junk reflex keeps
   none of. Anything else stays the model's word.

## 7. room1b: the junk reflex keeps 192 too

The owner's answer to question 1 of section 6, 2026-12-12 (translated): "yes, set the junk reflex to 192 too".

**The case.** In cmp1-haiku the junk reflex threw plain blocks down to 128 eight times, from 33.8 to 87.1 min. Among its
throws were 362, 282, 57, 62, 64, 14 and 67 cobblestone. The bot came into the Nether at 89.7 min with 125 cobblestone, and the
room's throws there began from that (section 1.1).

**The change** (`junk.ts`):

| Knob | Off (the line) | On (room1b) |
| --- | --- | --- |
| `junkKeepKnobs.room1b`, `JUNK_KEEP_192` | 128 plain blocks kept (`KEEP_BLOCKS`) | 192 (`KEEP_BLOCKS_ROOM1B`, `keepBlocksNow`) in every world and task |

- `keepBlocksOf` gives `keepBlocksNow()` outside the End's gate. Inside it, the End's 192 stay, and never fewer than
  `keepBlocksNow()`. So 20g2's "128 before the stronghold" is the line's now; with room1b it is 192 throughout.
- `junkSurplus` keeps `keepBlocksNow()` by default, so `mc.obsidian`'s check for spoil follows too.
- The junk reflex's own throw is unchanged otherwise: when (2 free slots or fewer), what (plain blocks by preference, spoil
  kinds), where (lava, off the level, the open way).
- **Model-facing text:** `packs/obsidian.md` says "keeps 192 plain blocks". The junk reflex's own line says the number it keeps
  (`192 plain blocks kept`), as before.
- **Not changed:** `oreSearch.ts STONE_ENOUGH` (128). It is the ore search's word that the rock dug is not wanted for its blocks.
  With 128 to 191 carried, a stone `mc.collect` on an ore step is still refused, though the junk reflex would keep up to 192.
  Only its comment changed.

**Tests.**

- Unit: `room1.test.ts` has one more test, on cmp1-haiku's throws at 87.05 and 68.34. At 87.05 (195 cobblestone and a granite)
  the line threw 67 cobblestone and the fix throws 3. At 68.34 (185 cobblestone, 16 dirt, 16 leaf litter) the line threw the 57
  cobblestone, the dirt and the leaf litter, and the fix throws 9 dirt and the leaf litter. In the End run, the fix keeps 192
  before the stronghold and after it; the line keeps 128 before it. 15 of 15 pass.
- Old unit tests that pin the 128 were put on the line (`junkKeepKnobs.room1b = false` at module level): `junk.test.ts`,
  `descentKit20g2.test.ts`, `endGate19k2.test.ts`, `room20f3.test.ts`. They pass 26 of 26.
- Old server tests that pin the 128 were put on the line the same way: `survival`, `woodReserve`, `junkStronghold20g2`,
  `loot10g`, `obsidian` (`.itest.ts`).
- Server: `room1.itest.ts` case `junk192` (cmp1-haiku's 35 stacks at 87.05, 1 free) runs the junk reflex's own decision
  (`junkWanted`) and throw (`throwOutJunk`). Two reps per arm, all alike:
  - line: "threw out 1 granite, 67 cobblestone (spoil; 128 plain blocks kept); free slots 1 to 4". These are the words of
    cmp1-haiku's trace at 87.1 min, word for word.
  - fix: "threw out 1 granite, 3 cobblestone (spoil; 192 plain blocks kept); free slots 1 to 3", with 192 cobblestone carried.
  - In both arms the spider eye and the bone stay: the junk reflex does not throw them; the room's junk first does.
- In the same call, the old server tests on the line: `junkStronghold20g2` 4 of 4, `woodReserve` 1 of 1, `loot10g` 6 of 6,
  `obsidian` 7 of 7. `survival.itest.ts` was put on the line and not run.
- `npm run typecheck`: clean. `npm test`: 5655 tests, 5646 pass, 4 skipped, 5 fail. Three are the supervisor's Windows
  tests (section 4.1). The other two are in `choreGhast10h2.test.ts`; their words there are "hit back (no shield, no walk)"
  from another session's change still open in the checkout (`ghastHitBack.ts`, `hurtStanding.ts`, `lavaBridge.ts`,
  `reflexes.ts`). That change is in none of this round's files.
