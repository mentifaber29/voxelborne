# mode14: a task's modes end with the task

Round of 2026-12-30. The check before a publication (`docs/phases/pub18.md`) had found that the body keeps a task's modes
after the task. The owner (translated): "It would be better if the bot gave it up again once the task is reached. But when
one kills the warden in a city one still has to get out: would the ancient city's skills be gone then, and would it be
unsafe without the mode? How is that best solved?"

## The case

A task mode changes rules of the body for one kind of task (`src/body/taskMode.ts`). The brain told the body a task's modes
at the task's start (`Brain.loop` in `src/brain/loop.ts`) and nothing at its end, so the body kept them until the next
task began. The comments there said "a mode ends with its task"; it did not. An agent of `npm run agent` that waited after a
task of the deep dark, perhaps for hours and still in the city, had:

- the ancient city's zone off (`cityOpen`): no sneaking walk of its own in the city, none of pass1's holds on a city's ground;
- the first two warnings of a sculk shrieker passed over (`carefulFrom`), where every other task leaves a shrieker's reach at
  the first;
- and, after a task of the iron golem, its own golem let be and the iron for one kept from the chores.

An eval run is one task and ends with it, so no measurement saw this.

## What the mode is, and what is left without it

The owner's question. In the deep dark the mode takes rules of the body away so that the model can work in a city: the zone,
two of the three warnings. What it adds is the model's knowledge (the pack) and, at a chest, the wool. Without the mode the
body has the rules of every task, and those are the careful ones:

- a program's `mc.goTo` inside a city's zone is the sneaking walk (pass1), which digs and sets blocks only where no sculk
  sensor hears it;
- the chores, the night's bed and the meal wait on a city's ground and with a sensor in hearing (pass1, pass2);
- every warning is kept away from: the body walks out of the warned shriekers' reach, sneaking once the warning's ten
  seconds are over (16f, pass2).

That a task without the mode gets out of a city is measured: `ac9-city-leave` starts 40 blocks from a city's middle with a
task that says nothing of the city and ends at the surface over the start. Eight runs at four cities, two waves
(`docs/phases/mode4.md`): 8 passed, no warden called, no death, no run warned.

So the bot is not left without help when the mode ends. The ways out of a city after a kill, and what each has:

1. **Inside the task.** The task is over when the model finishes it. A task that says "and come back up" has the mode until
   then.
2. **A next task or an order** is routed anew. Where the router reads it as work in a city, it has the mode and the model the
   pack again. Where it is a walk to somewhere else ("come to me", "come back up"), it has none: the zone holds and the
   walk sneaks by itself, as in `ac9-city-leave`. Which of the two a bare "leave the ancient city" gets is no labelled case
   of the router's series; either way the body has what the way out takes.

## The change

The brain takes a task's modes back from the body when the task's run ends, however it ends: finished, given up, stopped, at
a limit, in an error (`Brain.end` and the error's path in `src/brain/loop.ts`: `setTaskModes([])`). The next task's start
tells the body its own, as before.

Nothing of a mode's rules changes while its task runs, and a task without a mode is as it was.

## Checks

- Unit tests (`src/brain/mode1.test.ts`): a task of the mode tells the body the mode at its start and none at its end; a task
  without one tells none twice; a run that ends in an error takes the mode back too.
- The typecheck and the unit tests of the repository (`docs/phases/pub18.md` has the counts).
- On a test server, with no model (`src/eval/taskEndMode14.itest.ts`, the probes `rules` and `line`; on 30 December 2026,
  on the owner's word: a server test and a run with a model before the round is published). The bot in survival inside
  city A of the tests' seed, at the start of `ac9-city-leave` with the city's kit, the server in peaceful; one task of the
  deep dark's mode run by the loop with a scripted model (a plan, a program, the finish), and the body read before it,
  while it ran and after its end:

  | | The body's modes | The city's zone holds | `mc.goTo` to the city's middle |
  | --- | --- | --- | --- |
  | before the task | none | yes | refused ("deeper into the ancient city about ...") |
  | while the task runs | `deep_dark` | no | not refused |
  | after its end | none | yes | refused, in the same words |

  The body after the task is the body of before it in every field read, in each of the file's seven runs. Then, with no
  task, the walk a way out begins with, `mc.goTo` to the surface over the stand, given 40 s. It was run in four worlds
  (a new world of the tests' seed has its sculk sensors placed anew). In two the body sneaked its way up: the sneak key
  held in 485 of the 491 and in 485 of the 492 samples in which it moved, 10 blocks from y -49 to -39, the call ended by
  its time with the sneaking walk's own words ("in the zone of the ancient city ... the body walks sneaking, which no
  sculk sensor hears and which is slow ... No way was lost"). In the two others the sneaking walk found no path within
  10 s and said so ("walks there sneaking, digging and building nothing a sculk sensor hears"), the body not moved. The
  server's warning level was 0 before and after each. The line, the same walk for 15 s with the mode put back on the
  body by hand (what it had while it waited after such a task before the round), in three worlds: the key held in 0 of
  169, 0 of 249 and 0 of 169 samples, 6 to 10 blocks moved, the plain walk's timeout.
- With a model, one check run (the probe `model` of the same file: the eval's runner and its staying agent on a test
  server of its own, claude-haiku-5-5, easy, the `vanilla` profile): two tasks one after the other at city A, 50 blocks
  from its middle, as a player gives them. The first is `ac7-city-portal`'s (a Nether portal built and lit inside the
  city); once the portal is lit the harness gives the second, `ac9-city-leave`'s ("get out to the surface", which says
  nothing of the city). Passed in 416 s with 26 calls of the model, no death and no warning of a shrieker:
  - the router gave the first task the mode (its reason: the work itself happens inside an ancient city) and the second
    none (a survival trip up; "the agent keeps out of ancient cities and wardens by itself");
  - the first task walked by `mc.sneakTo`, built and lit the portal and finished after 157 s (18 calls); the second began
    3 s later with no mode in its trace's record;
  - the second task's first `mc.goTo` to the surface was the sneaking walk of every task, which found no path and said so
    in the zone's words ("walks there sneaking, digging and building nothing a sculk sensor hears"); the model then went
    straight up with five calls of `mc.pillar(30)`, from y -48 to y 102, and walked the rest. The first of those pillars
    stood in the city's zone, where a set block is heard by a sculk sensor in hearing; none warned in this run.
  The two tasks were three seconds apart, so the run shows the two tasks' rules and not a long wait between them; the
  server test above is what measures the body after a task's end. No call's prompt was over 100,000 tokens (the longest
  71,213), about $0.03 at the list's prices.

## Open

- Seen on a test server in one city, in peaceful, and in one run with a model (see Checks). Not measured is the moment
  with warnings counted: a task of the deep dark that ends inside a city with one or two warnings and the body within a
  warned shrieker's reach. From then the body does what it does in every other task there, and walks out of that reach.
- `mc.pillar` from inside a city's zone is refused by nothing and sets a block a step (the run with a model went out
  that way, 150 blocks up, with no warning). It is every task's and older than the round; whether a sensor near the
  pillar's foot warns was not measured.
- An agent that waits inside a city has its idle routines, with the mode or without: the walk about of a few steps by day
  (`src/body/wander.ts`) asks for no sculk sensor near, and a walked step is heard. Read in the code, not tried; the round
  changes nothing of it.
- A task that is stopped and taken up again has no mode in between. For the iron golem that frees the iron kept for a golem
  still to be built: the chores may make gear of it while the agent waits.
- A director's run (`--director`) has one loop a milestone: between two the body has no mode for a moment.
- The phase "buried" of `mc.buryWarden`, under which the reflex tick ends early, is the skill's own and can still outlast its
  task by up to six minutes (`src/body/trapPhase.ts`).
- The mark of a run for the ender dragon (`setEndRun`) is older, set at a task's start alone, and stays as it is.
