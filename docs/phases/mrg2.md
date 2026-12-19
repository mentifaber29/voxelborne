# Round mrg2: the remote's main merged into the local line

Branch `merge/remote-2026-12-09` from main `5f59406c`, worktree `.worktrees/mrg2` (`.env` copied, `node_modules` a junction).
The owner asked for the merge: he fixed and changed things on GitHub's `main`, among them a bot stuck in a hole that water
pushes it into (shaft1, hole1), and wants them on the local line. Nothing was pushed.

Scratch, not committed: the session's scratchpad `mrg2/` (the job script `job.sh`, the two chains, the jobs' outputs
`runs/*.txt`, the unit suite's log) and `gate.log` in the worktree.

## 1. The merges

| Commit | What |
| --- | --- |
| `d88eb219` | `git merge --no-ff origin/main` (`a91b1fb9`) into `5f59406c`. Merge base `186f6f1d`; 22 commits of the remote (112 files), 79 of the local line (58 files). |
| `868c71a9` | `git merge --no-ff main` (`f86069d7`), on the coordinator's word while this round ran: main had gained rcl2 (`cook.ts`, `gatherFood.ts` `backToLoad`, its tests and record, its roadmap entry). `main` is an ancestor of the branch, so it can fast-forward. |

**Conflicts: none, in either merge.** Git merged the six files both sides changed by itself (`src/body/nav.ts`,
`reflexes.ts`, `swim.ts`, `observe.ts`, `src/brain/render.ts`, `docs/DEVELOPMENT.md`; in the second merge
`docs/DEVELOPMENT.md` alone). Nothing of either side was dropped and no line was written by hand: **no mend was needed.**

What the remote brings, by where it acts:

- **In every run, an eval's too:** shaft1 (`outOfWater`), frame1 (a portal frame's obsidian is never dug), hole1's two
  rules of the body (`digOut.ts`: no climb out of the idle routine's own shelter; `placed.ts`: the climb's blocks are never
  tidied away), store1 (a chest under a full block is no store), ct53 (the build executor).
- **Only with a building site known or in building work:** site1.
- **Only for `npm run agent`:** pvp1 (`watchPlayerHits`), the stuck check's acting part (`BRAIN_STUCK=body`), lim1, sub3,
  sub4, mem1, gear1, hole1's idle half. An eval run has `BRAIN_STUCK=watch` (trace lines `brain_stuck`, `reaction_loop`
  only) and no watch of players' hits, so what is measured there is the body of before plus the first group.
- **Tools:** up2, ov2, hold1 (records).

## 2. The six shared files, read against both sides' diffs from the base

### `src/body/reflexes.ts`

- **Remote:** pvp1's `strikeBack` (the one blow back at a player's hit: at the tick's top after `noteTrail`, and on the hit's
  own event), `isMob` true for a player that is a foe, stuck1's `choreHeld` (the old one renamed `wardenHolds`; the new one is
  the warden's hold or the loop watch's) and `noteLoop` in `react`.
- **Local:** drw1 and drw2 (`drownedLeftAlone` in place of `drownedOutOfBounds` at three places, `strikeFromShore` in the
  defend, `besideTheWayUp` round both `surface` starts), zone1 (`leave_outpost` with `below`, the new `leave_bastion`, its
  name in `RUNNING`).
- **The tick's order in the merged file:** `strikeBack` (1668) → `surface` (2022, 2029) → the hostiles' list (2080) →
  `leave_outpost`, `leave_bastion` (2418, 2421) → `defend` (3400) → `clean_up`, `dig_out` (3596, 3684).
- **A player foe and the drowned rules do not meet.** A foe is `kind: "hostile"` with the entity's own name `player`
  (`observe.ts` `describeEntity`). `drownedOutOfBounds`, `strikableFromShore` and so `drownedLeftAlone` ask
  `entity.name === "drowned"` first, and the strokes beside the way up aim at drowned only. So a foe in or at the water is
  fought as a mob of another kind is, and no drowned rule is loosened by it.
- **A player foe and the zone rules:** `judgeLeave` and `judgeBastionLeave` hold the walk out while any hostile is at hand
  (`LEAVE_AT_HAND`). A foe at hand holds it as a mob does and is the defend's; one further off does not, and the walk out
  goes first, shield down (`RUNNING`), as with a mob. That is pvp1's rule ("hostile to every reflex as a mob is") and zone1's
  together; neither undoes the other.
- **The one blow back** is no reaction and is held while one has the body (`reacting: this.acting`), a fight runs or the
  hand is busy. So it never strikes into drw2's stand at the shore, the strokes beside the way up or a walk out of a zone.
- **`choreHeld`:** the local rounds added no call of it (13 calls at the base and on the local line; the remote turned one
  into `wardenHolds`, the cut of a chore under way, and the merged file has the remote's 12). Each of the 12 means "a
  warden near, or the chore circles", which only keeps a chore from beginning. `leave_bastion` is no chore of `WARDEN_CHORES`, so the loop watch never counts it.

### `src/body/nav.ts`

- **Remote:** one line, frame1's `portalFrameBreakCost` pushed onto the movements' `exclusionAreasBreak`.
- **Local:** mon1 (`endOut` in `walkThere`, the result's `monument` note), walk1 (`walkStage` in `stagedGoto`).
- **Together:** walk1's search at a low food runs on a copy of the movements (`walkFlow.ts` `walkingCopy`:
  `Object.assign` onto the same prototype). The copy is shallow, so it shares the exclusion arrays, frame1's among them: a
  walk planned at a walk digs no frame either. `walkStage` wraps the stage's `goto` and plans nothing of its own.
- mon1's moved end is the `toward` of the walk's way out (`walkOutOfWater(ctx, { x, y, z }, ...)` reads the moved `x`, `z`),
  so shaft1's way out of a pit leads toward the zone's edge, not into the zone.

### `src/body/swim.ts`

- **Remote:** shaft1 only (`stepToDig`'s `falling`, `lidToOpen`, `waterTop`, `digAfloat`, `digStepOpen`, `upToTheTop`,
  `openLid`, and their order in `outOfWater`).
- **Local:** mon1 only (`GoalDownTo.spread`, `DOWN_SPREAD`, `ASIDE_LEGS` and the Mining Fatigue refusal in `digTunnel`, the
  end out of the zone in `swimAcross`, the dive point and the refusal in `diveInto`).
- **No function is both sides'.** They meet in two places:
  1. **The callers of `outOfWater`.** The local line calls it from `gatherFood.ts` (three places, 24d2), `boatWater.ts`
     and the flight from drowned (`waterThreats.ts` 1286, drw1's file). Each of them gets shaft1's two new tries where it
     had "no way out" before: the lid dug from below (not with `dig: false`), then up to the water's top. Nothing is taken
     from them. In a flight the lid's dig is the flight's leg and ends with its signal.
  2. **mon1's rule "no dig under water is begun under Mining Fatigue III"** and shaft1's lid. `openLid` has no
     `fatigueRefusal` of its own. It does not need one for its first block: its air count
     (`digUnderWater(...).seconds`, `digFloating(...).seconds`) reads the bot's effects, so under the fatigue the dig
     counts hundreds of seconds, more than any air, and the lid is not begun (the eyes are in water in a pit that has no
     air over it). The lid's later blocks and the step (`digStepOpen`, as `digOpen` before it) are dug with the head in
     the air: slow under the fatigue, never a drowning. No server test put a lidded pit into an elder guardian's 50; it
     was read, not measured (open point 4).

### `src/body/observe.ts` and `src/brain/render.ts` (model-facing)

- **Remote:** pvp1: a player foe is `hostile` with `player: <name>`, found by that name too; its entity line reads
  `player <name> #id hostile (a foe now: it attacked you)`; the event `struck` has its line (`struckLine`).
- **Local:** mon1: the observation's `fatigue` line, rendered right under the health line.
- **Together:** both stand, in different parts of the text (the status block, the entities' list, the events). Nothing is
  said twice: gear1 and mem1 write into a chat turn's facts (`talk/talker.ts`, `talk/lately.ts`), not into the observation,
  and the stuck check's advice ends a call's result (`loop.ts`). mem1's "what happened lately" takes every `reflex` event
  as it comes, so the local rounds' new reactions (`leave_bastion`, the strokes from the shore) appear there with no table
  to extend.
- The request snapshot `src/brain/llm/openaiRequests.snapshot.json` is byte for byte the base's on both sides and in the
  merge: neither side changed a pinned request. The snapshot's test passes. The prompt's budget test passes.

### `docs/DEVELOPMENT.md`

Every line either side added since the base is in the merged file (158 of the remote's, 147 of the local line's, 17 of
rcl2's; counted line by line), and each round has exactly one roadmap entry: 24b4, 24c2, 24c3, 24d2, 24c4, drw1, zone1,
rcl1, mon1, walk1, drw2, rcl2 from the local line; stuck1 to stuck4, lim1, sub3, sub4, mem1, gear1, pvp1, hole1, shaft1,
store1, site1, frame1, ct53, up2, ov2, hold1 from the remote. The local line's block stands before `husk1`, the remote's
entries after it, as each side had placed them.

### Other files where one side calls the other's code

- `src/body/body.ts` (local, `installWalkFlow` after `setupNavigation`): the remote does not touch it.
- `src/body/airPocket.ts` (local, mon1's refusal in `pocketWays`): shaft1's `openLid` imports `digFloating` from it,
  unchanged by mon1.
- `src/body/api.ts`, `blocks.ts`, `digOut.ts`, `placed.ts`, `keepClear.ts`, `vanilla.ts`, `threats.ts` (remote): the local
  rounds call none of the changed functions in a new way. site1's rules sit in `api.ts`'s bindings (`mc.collect`,
  `mc.digDown`, `mc.stripMine`, `mc.place`), so the body's own digs of the local rounds (the stronghold's stair, the
  tunnel) are not asked.
- `src/body/shield.ts`, `waterThreats.ts`, `bastion.ts`, `outpost.ts`, `monument.ts`, `gatherFood.ts`, `cook.ts` (local):
  the remote does not touch them.

## 3. Checks

- **`npx tsc --noEmit -p .`:** clean on `d88eb219` and again on `868c71a9`.
- **The whole unit suite** on `d88eb219` (`npx tsx --test --test-concurrency=2 "src/**/*.test.ts"`, 22.4 minutes):
  5201 tests, 5192 pass, 5 skipped, **4 fail**:
  - 2 known: `src/brain/town/managers.test.ts` (Windows).
  - **2 new, not the merge's:** `src/overlay/headless.test.ts` (ov2), "browserPlaces: where each system installs a
    browser built on Chromium" and "a program is found by its name on the PATH ...". Red alone too. `src/overlay` is the
    remote's byte for byte (`git diff origin/main HEAD -- src/overlay` is empty) and the local line has no file there, so
    the merge cannot have caused them. The cause is Windows: `headless.ts` joins paths with `node:path` of the machine it
    runs on, and the tests ask for another system's places (`browserPlaces("darwin", ...)` gives
    `\Applications\Google Chrome.app\...` on Windows; `onPath("ffmpeg", env, "linux")` splits the PATH at `:` and cuts
    `C:` off the directory). ov2's record says it was not tried on Windows. Not mended here (no cause of the merge; open
    point 1).
  - The timing tests named in the brief (`pathBudget`, `cosmetics`, `lavaHandover10z`, `difficultyReview`) passed.
- **After the second merge** (`868c71a9`): the unit tests of the files it changed and their neighbours
  (`reclaimRcl2`, `reclaimRcl1`, `gatherFood`, `gatherFood24d`, `gatherFood24d2`, `cook`): 70 of 70. The whole suite was
  not run again: rcl2 changes two files the remote does not touch, and its tests passed on main.

## 4. Server tests

All on `868c71a9` (both merges in), each a job of its own behind the CPU gate (`tools/coordinator/gate.mjs`, every gate
"go" after 47 s), `npm run test:file -- --keep`, `env -u OPENAI_API_KEY`. **All on test server 1** (127.0.0.1:25801, left
up by an earlier job with `--keep`, no lock on it then; it stays up, with no lock). No job failed, so none was run again
and no scratch worktree of `origin/main` was needed.

**The remote's drills on the merged line** (one rep each, the files' default):

| File | Result | Figures |
| --- | --- | --- |
| `src/body/floodedPit.itest.ts` | 3 of 3 (`idle` skipped by default) | stone: knobs off "no path ...; and swimming: cannot swim there" in 0.1 s, on: on the land in 11.7 s, lowest air 18. Sand: 17.3 s, one sand dug as it came down. Lid: 21.7 s, the two dirt dug from below, lowest air 6. The remote's record has 11.6, 17.3 and 21.5 s. |
| `src/build/floodedPitHands.itest.ts` | 2 of 2 | knob off: nothing built; on: out by a step dug into the wall, three blocks set. |
| `src/brain/shelterHole.itest.ts` | 4 of 4 | night: `dig_out` 2 on the line against 0, the bot in its shelter in both. Day: `dig_out` 3 and `clean_up` 5 with 2 times back below on the line, against 1, 0 and 0, the climb's 2 blocks standing. |
| `src/body/portalFrame.itest.ts` | 3 of 3 | `mc.pillar` under a lit portal's bottom row keeps the frame with the rule on and digs it with it off; a frame that is out but whole is kept by `mc.mine`, the hook and the pathfinder; a corner and a ring with a gap are dug. |
| `src/body/playerFoe.itest.ts` | 4 of 4 | off: five hits are nothing to the body. On: one hit struck back once, the player still a player; four hits make a foe the reflexes fight, its death ends it; at low health a foe is answered as a mob. |
| `src/body/siteRules.itest.ts` | 9 of 9 | gather: 12 sand from the plot on the line, 12 from off the site with the rule; shore: the 3 wet ones left; short: `not_found` with the site named; chests: the second refused beside the store; no shaft from the plot. |
| `src/body/reactionLoop.itest.ts` | 2 of 2 | fix: `dig_out` began 6 times in 202 s and was then held and said; line: 7 times in 172 s, nothing said. |

**The local rounds' drills that cross the shared files:**

| File and switches | Result | Figures |
| --- | --- | --- |
| `src/body/walk1.itest.ts`, `WALK1_ARMS=fix WALK1_REPS=1 WALK1_WAYS=flat,cave WALK1_GAPS=g1d3,g3food` | 5 of 5 (10 skipped by the switches) | flat: 69 m in 12.8 s, sprint stops 0, standing 0 ticks, handed on 8 of 8 stages. Cave: 76.6 m in 15.7 s, the same. `g1d3`: ran over, no fall. `g3food`: bridged, no jump planned, no fall. The game's step against `vanillaStep.ts`: passes. |
| `src/body/monumentMon1.itest.ts`, `MON1_PARTS=end,fatigue MON1_ARMS=fix MON1_REPS_END=1 MON1_REPS_FATIGUE=1` | 3 of 3 (2 skipped) | end, by boat: ended 82 from the middle, out of the elders' 50 (the nearest 64.3), 0 guardian hits. End, swimming: 84 from the middle (the nearest 70.7), 0 hits. Fatigue: the dive refused at once with the words, lowest air 18. |
| `src/body/drownReachDrw2.itest.ts`, `DRW2=shore1,corneredsword DRW2_REPS=1 DRW2_ARM=fix` | 2 of 2 | shore1: 0 blows, 4 strokes from the shore, 1 kill, 0.00 s in the water, lowest 20. corneredsword: air in 1.3 s, no stall, 1 blow (at 6.0 s, in the flight after), lowest 18.8. |
| `src/body/zone1.itest.ts`, `ZONE1_CASES=site17a ZONE1_ARMS=fix ZONE1_REPS=1` | 1 of 1 | east start: `leave_outpost` at 0.3 s, out at 14.2 s (12.25 s in the zone), 0 bolts, lowest 20, alive after 360 s. The round's review had 12.3 s and 0 bolts for the same start. |

The brief's switches for `zone1.itest.ts` name no case, and the file's default case (`where`) only prints a spawn and an
outpost on a server of clara1's seed. `site17a` is the case on the tests' seed that the round's own review ran, so it was
added.

**Two more, for section 5** (two reps each, the fix arm):

| File and switches | Result | Figures |
| --- | --- | --- |
| `drownReachDrw2.itest.ts`, `DRW2=cornered DRW2_REPS=2` | 2 of 2 alive | **both stalled**: the first blow at 1.1 s, the first `surface` "still under water" after 9.1 and 9.0 s, air at 10.0 and 9.9 s by the second `surface` ("swam 2 blocks to the nearest air ... by the swim's plan (0.5 s)"), lowest air -1, 5 drowning hurts, lowest health 18.0. drw2's record: 10.0 and 10.2 s. |
| `drownStrikeDrw1.itest.ts`, `DRW1=cornered DRW1_REPS=2` | 2 of 2 alive | 0 blows, 5 strokes, 1 kill, lowest 20 in both; "land never": every flight ends "the swim to land ... did not get out", as on the line. The sink into the aquifer (drw1's point 3) was not met. |

One `MaxListenersExceededWarning` a process ("25 physicsTick listeners", the cap 24 of `doorWalk.ts`) stands in six of the
thirteen logs, the remote's drills (`floodedPit`, `shelterHole`, `reactionLoop`) and the local ones (`drw2`, both
`cornered`). drw2's record has the same warning on the local line before the merge. A warning, nothing else (open point 5).

## 5. Does shaft1 or hole1 cover drw2's stall under a roof?

**No. Neither covers it; the round for it is still needed.**

- **What shaft1 changed** is `swim.ts` `outOfWater`: the way out that `mc.goTo`'s walk, the build hands and the flight's
  leg onto a bank ask for. Its record says in words that the air reflex was left as it is.
- **What stalls** is `reflexes.ts` `swimUp` (the `surface` reaction: `breatheUnderWater(ctx, () => swimUp(ctx, trail))`,
  the jump alone for 9 s). Neither side touched it; it is the base's text. `outOfWater` is not called on that way.
- **Measured on the merged line:** `DRW2=cornered`, 2 of 2 reps stalled as before (section 4): the knock at 1.1 s, "still
  under water" after 9 s, air at 10 s.
- **shaft1's lid does not apply in 8f's hole either:** `lidToOpen` is for water with no air over any of its cells, and the
  hole has its air column beside the stone the bot is knocked under.
- **hole1** is about dry holes: the idle routine's night shelter (`digOut.ts`, `idle.ts`) and the climb's blocks
  (`placed.ts`). Nothing of it acts in water.
- **drw1's point 3** (the flight's walk to land lets go of the jump, and the bot sinks out of the hole into the aquifer):
  not covered either. shaft1's way out is asked only once the flight has found land and swum to it; that death had "no
  land within 28". An aquifer is more than `PIT_CELLS` (600) of water, so no lid is looked for there.
- **What shaft1 does give that round:** `upToTheTop` and `waterTop` (`swim.ts`) are what drw2's recommendation asks of
  `swimUp`: the swim's plan to the nearest cell of water with air over it. The round can call them where the jump's rise
  stops under a block, in place of writing the search anew (`upToTheTop` is private to `swim.ts` today: exported then).

## 6. Open points, each with a recommendation

1. **Two unit tests of ov2 are red on Windows** (`src/overlay/headless.test.ts`; section 3). The remote's own, on this PC
   only, no gameplay.
   - Recommendation: a small follow-up to ov2 before the final regression check, so that the suite's known reds stay the
     two of `managers.test.ts`: `browserPlaces` and `onPath` join with `path.posix` or `path.win32` by the platform they are
     asked for (and split the PATH by that platform's separator), or the test asks only for the host's own platform.
2. **`swimUp` stalls under a roof after a knock** (drw2's point 1): still open, measured again here (section 5).
   - Recommendation: the narrow round as drw2 planned it, now with shaft1's `upToTheTop` to call. Measure with
     `DRW2=cornered` (2 of 2 stall on the merged line). It waits for swim1 as before (swim1 works in `underwater.ts` and
     `swim.ts`); the merge adds no further reason to wait.
3. **drw1's point 3** (the walk to land in 8f's hole lets go of the jump): still open, not met in 2 reps here.
   - Recommendation: with point 2's round, as drw2's record says.
4. **shaft1's lid under Mining Fatigue** was read, not measured (section 2, `swim.ts`): the lid's first block is not begun
   under the fatigue by its own air count, but no words say why.
   - Recommendation: none now. If a run ever shows a pit in an elder's 50, give `openLid` mon1's `fatigueRefusal`, one
     line.
5. **The listener warning** (25 `physicsTick` listeners, cap 24). Not new on the local line; the remote's drills show it
   on the merged line. Not measured on `origin/main` alone.
   - Recommendation: with the next round that touches `doorWalk.ts` or `nav.ts`, count the standing listeners once and
     set the cap above them. No hurry: Node prints it once a process and does nothing else.
6. **shaft1 reaches the local rounds' callers of `outOfWater`** (24d2's `gatherFood` on land, `boatWater.ts`, the flight
   from drowned): each gets the lid and the swim up to the water's top where it had no way out before. Read as an
   addition; of these only drw1's `cornered` was run here.
   - Recommendation: in the final regression check, look at `onLand24d2.itest.ts` (its sea case) and
     `drownStuck8f.itest.ts` first when the water's drills are read.
7. **The stuck check's body part acts for `npm run agent`** (`BRAIN_STUCK=body`): a chore of `WARDEN_CHORES` that begins
   six times in five minutes for the same reason within 16 blocks waits ten minutes. That holds for the chores the local
   rounds changed too (`cook`, `gather`, `pick_up`, `early_gear`). An eval run only writes `reaction_loop` into its trace.
   - Recommendation: after z25, search its traces for `reaction_loop`. A finding on a chore that was getting somewhere is
     a case for the owner before the hold is trusted in his games.
8. **The whole unit suite ran on `d88eb219`,** not again after rcl2 came in (section 3).
   - Recommendation: none beyond the final regression check, which runs it on the line anyway.
9. **The remote's `AGENTS.md`** is in (the local line did not touch the file). It does not yet name the local rounds'
   files in its tables (`walkFlow.ts`, `miningFatigue.ts`, `drownedReach.ts`).
   - Recommendation: the coordinator's, with the next documentation pass; nothing depends on it.

## The coordinator's review

**Both sides came in whole.** Checked on the branch as handed in (`3303e2cd`):
- **The remote's code:** what the branch adds to local main under `src/` (87 files, +8,100 / -122) is byte for byte as large as the remote's change from the base (`186f6f1d..a91b1fb9`).
- **The local line's code:** what the branch holds beyond `origin/main` under `src/` (50 files, +10,102 / -192) is as large as the local line's change from the base.
- **No side lost a line,** and no line was written by hand. `main` (`f86069d7`) and `origin/main` (`a91b1fb9`) are both ancestors of the branch.
- **The request snapshot** is the base's on both sides and on the branch.
- **`src/overlay`** is the remote's unchanged.

### Checks
- `npx tsc --noEmit` is clean on `3303e2cd`.
- **`src/overlay/headless.test.ts`** run alone: 2 red ("browserPlaces ..." and "a program is found by its name on the PATH ..."), as the record says. They are ov2's tests asking for macOS and Linux paths with the host's `node:path`, the remote's as it stands. The merge did not cause them.

### The record's runs
The coordinator accepts them as run: 13 server-test jobs on the merged line, all green, on test server 1.
- The remote's seven new drills.
- The local rounds' drills on the shared files: walk1, mon1, drw2 shore1 and corneredsword, zone1 site17a.
- drw2 `cornered` and drw1 `cornered`.

### Open points
All are taken with the record's recommendations.
- **Point 1** (ov2's two Windows reds): a small follow-up before the final check. Choose `path.posix` or `path.win32` by the platform the test asks for.
- **Points 2 and 3** (`swimUp`'s stall under a roof, drw1's sink into the aquifer): shaft1 and hole1 do not cover them, measured on the merged line (`DRW2=cornered` stalled 2 of 2). They are one round after swim1, which may reuse shaft1's `upToTheTop` and `waterTop`.
- **Point 6** (shaft1 now serves the local `outOfWater` callers): `onLand24d2.itest.ts` and `drownStuck8f.itest.ts` are looked at first in the final check. That check runs every server test anyway.
- **Point 7** (`BRAIN_STUCK=body`): z25's traces are searched for `reaction_loop`.
- **Point 9** (`AGENTS.md`): it does not yet name `walkFlow.ts`, `miningFatigue.ts`, `drownedReach.ts`, `heldShooter.ts` and the other new files. They are added in one pass after the open rounds are merged.
- **Points 4, 5 and 8:** kept as recommended.

main is moved to the branch by fast-forward. Nothing is pushed.
