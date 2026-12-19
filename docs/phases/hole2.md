# Round hole2: the night hole is left alone, and a building site's rule ends with its task

The owner, 2026-12-15, watching Toby on his server through a night of the game:

> it's night and he walls himself in. that's intended, but he only ever stays walled in for a short while, then digs
> himself out again, goes somewhere else and does the same, and that the whole night through. what's happening here ? is
> some net perhaps taking him out of this "loop" while waiting in the hole, and that's why he repeats it ?

No net took him out: a chore did, the clean-up of a building site that had no task any more. The net under circling
chores (stuck1's `loop_hold`) ended the circle after its sixth round.

The owner's decision the same day, on the choice between a narrow hold of `clean_up` in the hole and the two causes:
both causes, as one round. (1) The building site's rule ends with the building task. (2) In the night hole only what
saves the bot begins.

## The case

The run: `runs/2026-12-15_agent_Toby.jsonl`, times in seconds since the run began.

| When | What |
| --- | --- |
| 258 to 301 | "build a fishing village here with 10 buildings ...": a task of the groups `building` and `settlement`, cancelled from the dashboard 43 s later. The building site's rule (`tidyBuildSite`, w16) is on from its start; nothing turns it off at its end. No task after it, only orders ("come here", "follow me") and chat. |
| 566 to 588, 1149 to 1352 | Two nights (the owner set the time): dug in, out in the morning on a pillar of three, `clean_up` "on its own pillar 3 up" took the pillar down again each time: the bot back in its open hole (hole1's open point). |
| 1808 to 2069 | The third night: dug in at (-488, 61, -204) and 261 s in the hole undisturbed. No helper block stood anywhere then. |
| 2069 to 2078 | "come here": `mc.goTo` out of the hole to the owner at (-480.5, 67, -194.6), 11 off. The walk's way up out of the hole is the pathfinder's: helper blocks. |
| 2078 to 2088 | The order done, no task: the idle routine digs in where the bot stands, (-481, 64, -195). |
| 2088.7 | `clean_up`, 0.1 s after the dig-in: "4 of its helper blocks (a tower, a bridge, a step: a building site is left clean) within 24 blocks (the nearest 11 off), nothing about any more". It walks the bot out of its hole. Outside, "stopped: skeleton in sight 36 blocks away". |
| 2093.6 | The routine: "no longer in the hole at (-481, 64, -195)", and digs in where the bot stands. In the hole no skeleton is in sight: safe again, `clean_up` again. |
| 2088 to 2236 | Five holes in 160 s ((-481, 64), (-482, 62), (-483, 62), (-485, 63), (-488, 59)), a sixth refused. The helper blocks stay 2 to 6: each way out of a hole sets new ones. Twice `settle_limit`: "clean_up did not let go within 20 s". |
| 2248 | `loop_hold`: "clean_up began 6 times in 3 min round (-489, 65, -203) for the same reason": stuck1's net holds the chore for ten minutes. rloop1 and the standstill watch said nothing, rightly (the bot moved, a chore is no reaction of theirs). |
| 2302 on | Another matter: a creeper. Two dig-ins cut after a second by `flee`, 13 flights in two minutes, 200 blocks west into a pillager outpost. Not this round's. |

## The causes

1. **The building site's rule outlived its task.** `TaskAgent.work` set it by the task's route at a task's start
   (`src/brain/agent.ts`), and nothing turned it off: a cancelled, finished or failed building task left it on until
   the next task began. With no task the overworld's clean-up, meant for a site that is being built, took down
   whatever the body set to stand on: the morning's pillar out of the night hole, a walk's steps.
2. **A chore began in the night hole.** The clean-up, the gathering, the pick-up and the other chores between
   programs begin when the body is free and it is safe. In a closed hole it is always safe by their measure (no mob in
   sight), and the body is free: the routine's program has ended. The hole was known to the body since hole1
   (`shelterAt`), but only the climb out from below ground asked.

Not a cause: stuck1's and rloop1's nets, the standstill watch, the idle routine (each of its dig-ins was right).

## The change

**1. The rule ends with the task** (`src/brain/agent.ts` `TaskAgent.leaveSite`). At the end of a task that builds (its
route's groups or `partOf` name `building`), after the end is told and the lines held for it are answered:

- the helper blocks about are taken down once by code: `BrainBody.tidyHelpers`, ct35's `takeHelpersDown`, as a
  builder that leaves the game does. For `SITE_LEAVE_MS` (45 s) at the most. An order, a task that waits to be worked
  and the agent's stop cut it; a write of the queue that brings no task (a cancel of a waiting one) does not. Lines
  heard meanwhile are answered with the words of a task that just ended (no new text for the model);
- then the rule is off, whatever became of the tidying: where it was not safe, the time was over or it was cut, the
  rest stays standing. The record `agent_site_left` says what was done, how long it took and what cut it.

Not for a task set aside (the urgent one or the order does not wait; the task sets the rule again when it goes on,
and its blocks are still listed) and not when the agent stops, before the tidying or in the middle of it (a sub-agent
that is closed tidies as it leaves, with the rule on: `Hive.leaveOnce`, ct35; with the rule off that tidying would
find nothing to do). A sub-agent whose building part ended tidies here now and finds nothing left to do when it
leaves.

`src/brain/brainBody.ts`: while `tidyHelpers` works, the chores between programs wait (`holdIdle`, as under a build in
the background): the reflexes' own `clean_up` would begin beside it for the same blocks, two walks on one body. This
holds for ct35's leaving builder too.

**2. In the night hole only what saves the bot begins** (`src/body/shelterHole.ts` `quietInHole`, `shelterKnobs.quiet`;
one line in the tick of `src/body/reflexes.ts`). The tick already has the place: under a build in the background
(`idleHeld`) "the chores between programs below wait, the reflexes above act as ever". The same return holds now while
the bot sits in the hole the idle routine named (the routine's own measure, within 1.5 of the floor cell's middle).
Below it, and so waiting: `pick_up`, `nether_gold`, `junk_out`, `diamond_gear`, `room`, `clean_up`, `end_exit`,
`gather`, `boat_back`, `endermen`, `nether_food`, `sleep`, `arm_up` (the quiet one), `fill_bucket`, `leg_logs`,
`dig_out`, `early_gear`, `better_sword`, `make_sword`, `chickens`, `cook`. Above it, unchanged: lava, fire, air, a
fall, every flight and fight, the sword made as a mob comes, eating.

The seat's rule (mount1, `quietInSeat`) was looked at as the model and not reused: it returns higher in the tick,
before the flights and fights, which is right in a boat and wrong in a hole (the owner: "flight, lava, air and fighting
stay as they are").

An owner's word works at night as before, and that is the routine's doing, not this round's: an order or a task ends
the idle routine, which un-names the hole (`shelter(null)` at its abort), so the hold ends with it; after a short
order the bot digs in again. The routine also un-names the hole when the bot is no longer in it (a flight) and in the
morning.

## Measured

`src/brain/nightHole2.itest.ts`, on a test server of its own (slot 1, the tests' seed, peaceful), three runs of the
file on 2026-12-15, the third on the round's final code. The site is a block of dirt in the sky, 17 by 12 and 12
deep, so that the hole and the tower are the bot's own and nothing else is about. The bot has what Toby carried. It
sets a tower of three (`mc.pillar(3)`: helper blocks) and walks 8 blocks off; then the idle routine has a night of
60 s.

- **The body alone**: the site's rule is on, as after Toby's cancelled task; `shelterKnobs.quiet` off (the line) and on.
- **The agent whole**: a `TaskAgent` with a scripted model works a task that the router calls a building task, sets
  the tower in it, and the task is cancelled from a second handle of the queue, as the dashboard did. The line is the
  seam as before the round (no tidying at the end, the rule only ever set on, the knob off); the fix is the code as it
  is.

| Case | Dig-ins | Left its hole | `clean_up` began | In its hole at the end | Helper blocks standing | The rule at the end |
| --- | --- | --- | --- | --- | --- | --- |
| body, line | 2, 2, 2 | 1, 1, 1 | 2, 1, 1 | yes | 0 | on |
| body, fix | 1, 1, 1 | 0, 0, 0 | 0, 0, 0 | yes | 3 (the tower: the chore waits) | on |
| agent, line | 2, 2, 2 | 1, 1, 1 | 2, 2, 2 | yes | 0 | on |
| agent, fix | 1, 1, 1 | 0, 0, 0 | 0, 0, 0 | yes | 0 (taken down at the task's end) | off |

(The numbers of the runs in their order.) In the line the clean-up's own words are Toby's: "3 of its helper blocks (a
tower, a bridge, a step: a building site is left clean) within 24 blocks (the nearest 9 off), nothing about any more".
It walked the bot out of its hole, the routine said `left_hole` and dug in again (the bot ended 2 blocks lower than
with the fix); with the tower gone the circle ends there, where Toby's went on with each way out setting new blocks.
No other reaction began in any case, and the bot died in none.

**How long the tidying takes** (the owner: not measured, check it and bound it). The tower of three, 8 blocks off:
"dug back 2 of the blocks it placed to stand on and walk over; came down 2 blocks of its pillar" in 7.8, 7.8 and 7.7 s,
and the idle routine began that much later. It is bounded at 45 s (`SITE_LEAVE_MS`, the bound a builder that leaves
has since ct35), and an order or a task ends it at the agent's next poll. A site with many helper blocks was not
timed: there the bound cuts it and the rest stays standing.

Unit tests: `npx tsx --test src/brain/siteLeaveHole2.test.ts` 13 of 13, `src/body/choresHole2.test.ts` 2 of 2; the
typecheck clean; `npm test`: 5981 of 5995 pass, 4 skipped, 10 fail, none of them this round's: three of
`src/supervisor` (Windows paths; red on the commit before too), `offLoop28c4`'s first (red on the commit before too,
"the line held the loop 12 ms"), four of `src/build/packageTools.test.ts` (green on the commit before; another
session's work in `packageTools.ts` and `worldEyes.ts` lay uncommitted in the checkout), and `lavaHandover10z` and
`offLoop28c3`'s first, which pass when run alone (their timing under the whole run's load).

## Open

- What the tidying leaves (it was not safe, 45 s were over, an order or a task cut it) stays standing for good:
  nothing takes it down later. The list of placed blocks is the process's memory, as before.
- While it tidies at a task's end the agent neither works nor idles: no dig-in for the night in those seconds. The
  reflexes act as ever, lines are answered, an order or a task cuts it.
- In the hole every chore between programs waits, not only the ones that lead away: no gear is made there, nothing is
  cooked, and what lies at the hole's rim is picked up in the morning. One return in the tick, the place a build in
  the background has; a list of chores that may begin in a hole was not asked for and not built.
- Only the hole the idle routine named holds anything: a hole a model's own program dug is unknown to the body.
- Measured on a test server in peaceful, at a site built by command, with no model: not seen in a game. The owner's
  agent running that day had the code of before.
- An eval run's building task that goes through the staying agent tidies at its end too, inside the run's time. No
  eval was run for it.
- stuck1's `loop_hold` stays the net under a chore that circles; nothing of it changed.
- The creeper of the same run (from 2302 s: two dig-ins cut by `flee`, 13 flights in two minutes, 200 blocks west
  into a pillager outpost) is another matter and was not looked at.

## Tests

- `src/brain/siteLeaveHole2.test.ts`: a building task finished, given up, cancelled, a part of one: the tidying once
  with 45 s, then the rule off, after the task's end is told; no tidying for a task that builds nothing; nothing to
  take down and a body that cannot; a tidying that throws; a task that comes cuts it and a cancel of a waiting task
  does not; an order cuts it and runs; the agent's stop leaves the rule, before the tidying and in it; a task set
  aside.
- `src/body/choresHole2.test.ts`: `quietInHole` at Toby's first hole: named and in it, a little off the middle, out at
  the surface, un-named; the knob off; a bot with no entity.
- `src/brain/nightHole2.itest.ts`: on a test server, the body alone and the agent whole, each with the line and the fix.
