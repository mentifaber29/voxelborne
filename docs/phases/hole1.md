# Round hole1: the body against itself in a hole

The owner, 2026-12-08, an hour after the beach village's task had ended:

> why is dieter still stuck in the building task right now, he's standing in the hole and somehow can't get out
> although everything is clear

> is the bot's movement probably restricted in the building task, so that he can't place a block to get
> out? check that

No: there was no task any more, and nothing held a block back. Three things of the body and of the idle routine undid
each other.

## The case

The run: `runs/2026-12-08_agent_Dieter.jsonl`, times in its seconds.

| When | What |
| --- | --- |
| 6234 | The task ("Build two additional houses, a large open restaurant, and an observation tower ...") ends: "limit: turn limit of 300 reached". Dieter stands near (175, 64, 81) with a wooden axe, 64 sand, 46 dirt, a furnace, two crafting tables; no pickaxe, no plank. It is dusk. The building site's rule (`tidyBuildSite`, w16) is still on: it is set when a task starts and nothing turns it off when one ends. |
| 6236 to 6240 | The idle routine digs in for the night (`src/brain/idle.ts`): three down at (175, 60, 81), sandstone over the head. |
| 6241 to 6246 | `dig_out`: "below ground with no pickaxe and nothing to make one (...): up to the surface by hand", "out at the surface by hand: y 60 to 64 in 5 s". The routine: "no longer in the hole at (175, 60, 81)". |
| 6250 to 6258 | The routine digs in again at (174, 61, 84). `clean_up`: "2 of its helper blocks (a tower, a bridge, a step: a building site is left clean) within 24 blocks", "dug back 1 of the blocks it placed to stand on and walk over". |
| 6264 to 6650 | The same round 14 times: 14 holes dug, 11 times "no longer in the hole", each hole at or under the last, down to y 52. |
| 6650 to 7140 and on | Morning, the routine has nothing to come out of. In the pit all that left: `dig_out` "y 52 to 60 in 5 s" with a block of dirt set, ten seconds later `clean_up` "2 of its helper blocks ... (the nearest 8 off)", "dug back 1 ...", "now at (175.5, 52, 81.5)". A round every 20 s, 25 and more of them, the dirt in the hotbar 46, 47, 46, 45. |
| 6913, 6942 | The owner in chat: "just build yourself up out of the hole", "at the end you just have to build up one more block". Dieter, with no task, has the talk tools only: "I can only chat here right now, not set a block". |

## The causes

1. **The climb out took the bot out of its own shelter.** `dig_out` (14s, `src/body/digOut.ts`) is the owner's emergency
   for a bot lost in a cave with no pickaxe and nothing to make one. A hole three deep with a block over the head reads
   the same to it (`undergroundAt`: covered and no sky light), and nothing told it that the idle routine had just dug
   that hole on purpose. After a survival task the bot nearly always carries a pickaxe, so the two had not met; after a
   building task it carries none.
2. **The clean-up took down the climb's own way out.** Blocks a reaction placed are dug back once it is safe (5l), in
   the overworld only on a building site (w16). The step or column `dig_out` sets is such a block (`by: "dig_out"`, and a
   helper block as the pathfinder's own). To dig it the clean-up walks back to it, down into the hole; the bot is below
   ground again, and the climb begins anew.

Not a cause: the build task (it had ended), the build hands, a held hand or a no-place zone. A chat turn while idle has
only the talk tools, as designed: the body is the routine's and the reflexes' then.

## The change

- `src/body/digOut.ts`: `shelterAt(bot, hole)` names the hole the idle routine sits in; `inShelter` is the routine's own
  measure of "still in its hole" (within 1.5 of the floor cell's middle). `judgeDigOut` returns nothing while
  `sheltered`. `digOutKnobs.shelter` off: the line before.
- `src/brain/idle.ts`, `src/brain/brainBody.ts` (`BrainBody.shelter`): the routine tells the body the hole after a
  dig-in, and null when the bot is no longer in it, after the morning's way out, and when the routine ends (a task
  came: from then the emergency holds again, as it should for a bot in a hole with a task and no pickaxe).
- `src/body/placed.ts`: `WAY_OUT_BY` (`dig_out`), `wayOut(e)`: such a block is neither the body's pillar to come down
  (`ownToTidy`) nor one to dig back (`ownToDigBack`), on a building site or off it. `placedKnobs.wayOutKept` off: the
  line before.

## Measured

`src/brain/shelterHole.itest.ts`, a block of dirt 17 across and 12 deep laid in the sky, Dieter's pockets, the site's
rule on, peaceful (the case is the body against itself). Each case with both knobs off and on.

| Case | Line | Fix |
| --- | --- | --- |
| Night: on the top at dusk, the idle routine running, 75 s | dug in once; `dig_out` begun twice in the shelter (a minute apart) | dug in once; no `dig_out`; in its hole at the end |
| Day: at the foot of a shaft 7 deep under a lid, 90 s | 3 `dig_out`, 5 `clean_up`, twice below ground again; at the end at y 158 in the shaft, the clean-up at work | 1 `dig_out`, no `clean_up`, never below ground again; on the top (y 163), the climb's 2 blocks standing |

Two things of the test place, said in the file: the client keeps the sky's light at 15 in every cell of a block laid in
the sky, so the night's case reads the light as a generated world has it (0 under a full block); and the climb itself
finds no way there ("no way up: no dry ground over the bot within 12 blocks"), so the night's line shows the reaction
taking the bot in its shelter, not the 14 holes that followed each climb in Dieter's world.

## Tests

- `src/body/digOut14s.test.ts`: the shelter (Dieter's pockets: the climb below ground, none in its shelter, the knob
  off), `inHole`, `shelterAt`.
- `src/body/placed.test.ts`: the climb's step and column are no pillar to come down and none to dig back, on a site and
  off it; the plan from where Dieter stood at y 60 has nothing of the climb; a reaction's cover and a program's tower as
  before; the knob off.
- `src/brain/idle.test.ts`: the routine names its hole after the dig-in, null in the morning and at its end.
- `src/brain/shelterHole.itest.ts`: above (`npm run test:file`).
- `npm run typecheck` clean; `npm test`: 5068 of 5072 pass; the four that fail are known and none of this round (three of `src/supervisor`, Windows paths on macOS, and `lavaHandover10z`). The server test: 4 of 4.

## Open

- The building site's rule stays on after a building task's end until the next task starts. With it on, the pillar the
  routine comes out of its hole on in the morning is a helper block of a site and is taken down again; the bot then
  stands in its open hole three deep (not below ground: no reflex, and a walk leads out). Not seen, not changed.
- A bot that finds itself under a block with no hole of its own at dusk ("a block over the head": the routine digs
  nothing) is in no shelter the body knows: below ground with no pickaxe it is climbed out, as in a cave.
- Dieter's process of that day runs the old code: the fix needs the box's image built anew and the agent started
  again.
- A building task of this size does not fit a task's 300 turns in survival (the tower's package, 7 by 7 and 18 high,
  500 blocks, was never begun: its wood and sandstone were not there). The limit is a constant of `npm run agent`
  (`DEFAULT_LIMITS` in `src/brain/loop.ts`), no setting. Since lim1 an owner's task has none.
