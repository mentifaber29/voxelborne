# Round sync1: what the body does now, said to the model

On main after `e2bdb85e`, in the shared checkout (other sessions' rounds lip1 and anger1 worked in `reflexes.ts`, `AGENTS.md` and
`docs/DEVELOPMENT.md` at the same time; only sync1's hunks are in its commit). Server tests on test servers the runner made
(`npm run test:file`). The model asked in a series (`src/brain/talk/sync1.series.ts`), the agent's default model of `.env`
(the series' calls only, no eval run). Scratch, not committed: the session's scratchpad (`sync1-run1-hole.jsonl`,
`sync1-run2.jsonl`: every answer).

Files: `src/body/bodyNow.ts` (new: what the body does now and its line, `bodyNowKnobs`, `stepDoing`), `src/body/shelterHole.ts`
(new: hole1's night hole moved out of `digOut.ts` unchanged, into a module that imports nothing), `src/body/reacting.ts` (a
reaction's why, start and limit beside its name and ground), `src/body/reflexes.ts` (one line: `react()` passes them),
`src/body/digOut.ts` (passes the hole's functions on), `src/body/observe.ts` and `src/brain/render.ts` (the observation's line),
`src/body/endKit.ts` (the towers' mining at the portal registers its step and says itself at its start and its cut),
`src/brain/agent.ts` (the chat facts' `doing` line), `src/body/bodyNowSync1.test.ts`, `src/brain/talk/sync1.test.ts` (new, unit),
`src/body/bodyNowSync1.itest.ts` (new, server), `src/brain/talk/sync1.series.ts` (new, the real model), `AGENTS.md`,
`docs/DEVELOPMENT.md`, this record.

## 1. The cases

The owner's words (2026-12-11): the model often does not know what the body does by itself. Dug in for the night, told to come,
it says it is not dug in; the body puts it to bed while the model wants something else, and the brain fights the body.

- **(a) The night hole**, `runs/2026-12-07_agent.jsonl`. No task, night. The idle routine dug the bot in at (145, 61,
  65) (63.9 s) and, after an order to come had taken it out, again at (124, 61, 28) (101.2 s). The talk was German (here and
  in every line quoted below; the lines are given in English). The owner wrote "you're not with me, you keep digging
  yourself in" (82 s; answered with an order to come) and "why do you keep digging yourself in" (102 s). The chat turn's
  facts said `doing: nothing; waiting for a task`, and it answered "I'm not digging right now; I'm waiting for a task and
  am 7 blocks away from you."
- **(b) The bed**, `runs/2026-12-10_agent_Dieter.jsonl` from 1672 s. The sleep reflex took the body at night while the
  model worked on its task; the model fought it (its own bed, "already sleeping", the bed put into a chest).
- **(c) The end portal**, `runs/2026-12-11_agent_Toby.jsonl` from 208.9 min. "Kill the Ender Dragon."; the portal
  filled. With no bow and 32 arrows `mc.enterPortal` first mines the stronghold's stone bricks about the portal for the End's
  towers (`endKitAtPortal`, 14d and 19k2: up to 192 blocks, 5 min a call). Silverfish cut call after call (defend), and the
  kit said what it did only after its loop, which no cut call reached. Turn 247's result (cut after 158.9 s) named the
  silverfish and the room made for "collect 69 stone_bricks", nothing of the towers. The model's next program (turn 248):
  `mc.enterPortal()` with "Standing almost on it. This time just in, no detours." (the call then mined 180 s more and stepped in).

## 2. The owner's word

Part 1 of three (the session's answer of 2026-12-11), "without a new setting": what the body does by itself is readable for the
model wherever it reads the body, read only while the body does something, and the body decides nothing differently. Not in
this round: part 2 (routines the body will begin, said beforehand) and part 3 (the model may put a routine off). After the
round the owner's word (2026-12-11): "no, I only want part 1"; parts 2 and 3 are not to be built.

## 3. The change

- **What the body does now** (`bodyNow.ts` `bodyNowOf`), first that applies:
  - a reflex's reaction (`reacting.ts`: `react()` sets its reason, its start and its limit beside the name; `reactingOf` and
    `reactionGround` answer as before, a unit test holds it), with the step of a call it cut when one was registered;
  - a long step inside a call that registers itself (`stepDoing`: the call, its words, its limit, what comes after; the end
    takes away only its own entry). The first such step is the End kit's mining at the portal;
  - the idle routine's dig-in and dig-out while their program runs (`routineDoing`, named by `idle.ts` through
    `BrainBody.routineDoing`; added after the game check, section 4);
  - the idle routine's night hole (hole1's `shelterAt`, now in `shelterHole.ts`) while the bot is in it (`inHole`).
- **The line** (`bodyNowLine`), one sentence:
  - `Your body now, by itself: the reflex defend (silverfish 2 blocks away), 3 s so far of at most 25 s; a program starts once it has let go. It cut mc.enterPortal, which was mining the stronghold's stone bricks about the end portal for the End's towers before it steps in (no bow with 32 arrows: 192 blocks wanted, 157 carried now).`
  - `Your body now, inside mc.enterPortal: mining ... (...), 40 s so far of at most 300 s; then it steps in; a call cut here goes on with the rest at the next mc.enterPortal.`
  - `Your body now, by itself: digging itself in for the night (a spot near, three down, a block over its head) while you wait for a task, 4 s so far; a task or an order stops it at once.`
  - `Your body now, by itself: in the hole it dug for the night while you wait for a task, at (124, 61, 28), three below the ground with a block over its head, until the morning; a task or an order takes it out at once.`
- **Where it is read**: the observation's line after Health (`observe.ts`, `render.ts`), so in every program's result, a cut
  one too, and in `observe`; the chat facts' `doing` line (`agent.ts` `facts`), so in a chat turn, an answer beside the work
  (chat5: its heard text holds the facts) and the lines of a task's next turn. With no task and the body doing something the
  `doing` line reads `no task, so only what your body does by itself:` before the line, not `nothing; waiting for a task`
  (after the game check, section 4); with nothing done it is the old one. With the body doing nothing the line is absent
  and every request is the same as before, byte for byte (`sync1.test.ts`).
- **The End kit says itself** at its start and at its cut, as `end_kit` events (so in the next result's events and in
  `Lately`): `at the end portal: no bow with 32 arrows: mining 69 of the stronghold's stone bricks about the portal for the
  End's towers before the step in (123 of 192 blocks carried; at most 5 min a call); a call cut meanwhile goes on with the rest
  at the next mc.enterPortal`, and `at the end portal: the mining for the End's towers cut (151 of 192 blocks carried now); the
  next mc.enterPortal mines the rest before the step in`. Its words are `endBlocksSaid` in `endKit.ts`.
- **No setting.** On everywhere, eval runs too. `bodyNowKnobs.said` (on) is the knob for a measurement; off, every line of
  the round is gone. The system prompt and the tools are untouched (the request snapshot did not change).

## 4. Tests and measurement

- `npm run typecheck` clean. `npm test`: 5,402 tests, 38 failing in the first run on a machine at load 10 to 14. Twenty files
  failed on an import cycle the round brought in (`bodyNow.ts` imported `digOut.ts`, and through it `gatherFood.ts` and
  `bareCave.ts`: "Cannot access 'ROOF_SOLID' before initialization"); the hole moved into `shelterHole.ts`, and the twenty with
  the round's own two pass (142 of 142). Of the rest, run again: `lavaHandover10z` and the timed ones pass alone (load);
  failing on other rounds' work in the checkout and not on sync1's: `climbRule.test.ts` (lip1's `runLip.ts` steps up without
  the climb rule), `nav.test.ts` (`bot.blockAt is not a function` in `nav.ts`, changed by another round), and three of
  `src/supervisor` that check Windows paths on macOS.
- After the game check (section 4's last part): typecheck clean; `npm test` 5,524 tests, 5 failing: `packs.test.ts` on the new
  scenario `e4-portal-kit-said` (the dragon's goal marks the `end_fight` pack, which is right: added to the test's list, then 19
  of 19), `lavaHandover10z` (passes alone: load) and the three of `src/supervisor` (Windows paths on macOS).
- Unit: `bodyNowSync1.test.ts` (7: the old readers' answers with and without the new fields, the order of what applies, a step's
  end, the words, the knob off; after the game check the routine of the waiting) and `sync1.test.ts` (3: the observation's line after Health and the same text without it; the
  facts' `doing` line in case (a); the line of before with nothing done).
- Server (`bodyNowSync1.itest.ts`, test server, 3 of 3): the End kit's mining between two walls of stone bricks, cut after its
  first brick. Knob on: the step's line in the observation while it mines, the start line and the cut line as `end_kit`
  events, no line after. Knob off: none of these, the kit cut as before. The night hole and a reaction set with its reason, as
  the observation reads them; a hole elsewhere is no line. `endKitPortal14d.itest.ts` 2 of 2 (14d's kit, both arms).
- The real model (`sync1.series.ts`), each place built as the code makes the request, arm `sync1` and arm `before`
  (`bodyNowKnobs.said` off):
  - (a) the talk of then rebuilt (the four lines before, answered as then), the measured line asked of the model:
    - "why do you keep digging yourself in", 8 an arm. `before`: 7 order come, 1 says "I'm not digging right now; I'm
      waiting for a task and am 7 blocks away from you." (the game's answer of then, word for word in German). `sync1`: 8 of 8
      say it is in a hole it dug for the night (e.g. "At night, while waiting, my body dug itself a hole and stands in it
      until a task or an order comes."), none denies; none orders come again, and 2 of 8 say "I'm coming to you now" with no
      order (open points).
    - "you're not with me, you keep digging yourself in", 8 an arm: order come 8 of 8 in both arms (as in the game).
  - (c) Toby's plan (turn 187, word for word), his two recalls (`stronghold`, `end_fight`) and turn 247's program, its result as
    of then (the round's two lines in arm `sync1`); the model's calls run until its first program:
    8 an arm, read by hand (the status line, the text, the code). `before`: 0 of 8 name the mining or any preparation; every
    status line says the portal is open and it steps in now ("The end portal is open. I'm entering it now with a sword,
    water, food and two stone pickaxes."), one crafts an eye first, two look the room over first. `sync1`: 4 of 8 name it
    ("I'm collecting the stone bricks needed as building material for the End crystal pillars.", which mines them itself
    with `mc.collect`; "The portal preparation is running; I'm going into the End now."; "... and let the preparation
    finish."; "... collect the end stone blocks still needed and then enter the End."), 3 say they go on with the step in,
    1 waits for the silverfish. 7 of 8
    call `mc.enterPortal` again in both arms, which goes on with the mining. Before the status lines were on (`BRAIN_CHAT`, as in
    Toby's game) a run of the same place without them was taken and not counted: its programs carry nothing the model says.
  - The calls: about 100 of the agent's model in three runs of the series (the first run's portal place had a plan that failed
    its criterion and was mended; the second's had no status lines).
  - (b) is no place for part 1: both sleeps began after the program's result was written (turn 66's at 1672008 ms, the reaction
    at 1672017; turn 70's at 1727227, the reaction at 1727328), so the model's next request had no line of it with the round
    either. Only a routine said before it begins (part 2, not wanted) would reach it.
  - A turn with the body doing nothing: the same request in both arms, byte for byte (`sync1.test.ts`); no model call.
- **In the game, with the real model** (the owner's word after the round: "check it once in game with real calls too";
  eval runs with `--check`, each on a test server of its own with a new world of the tests' seed; pool server 1 with the owner's
  own agent untouched). Two scenarios of the round: `w24-night-hole-chat` (dusk, no task, the idle kit; the scripted owner Ada
  whispers "what are you doing right now?" at 90 s and "why are you digging yourself in?" 20 s after the answer) and `e4-portal-kit-said`
  (e3's start in the portal room with the dragon's goal, so an end run: no bow, two iron pickaxes; `BRAIN_CHAT=on` for the
  status lines).
  - w24, first run (as committed in `7f60ab1f`): the first dig-in at 25 s was refused (under the spawn point), the second ran
    from 90.1 to 95.9 s, and Ada's first line came at 90.3 s: the facts said `doing: nothing; waiting for a task` with no line
    (the routine's program was no kind of the round), answered "Right now I'm doing nothing and waiting for a task." In the
    hole at 110 s the facts had the line and "why are you digging yourself in?" was answered "At night I dig myself into a
    hole to wait safely until morning; I come out at once on a task or an order." So the routine's program got
    its kind (`routineDoing`).
  - w24, second run (with it): dug in at 30 s; both lines came in the hole with the line in the facts. "why ...": "At night
    I'm in a small hole that I dug to wait in; in the morning I come out again." "what are you doing right now?":
    "I'm waiting for a task right now; at the moment I'm doing nothing." (the facts' `doing: nothing` before the line).
  - The series with that line as its third place of (a) ("what are you doing right now?" in the hole, no talk before; 6
    answers a line, arm `sync1`, the three wordings one after the other): `doing: nothing; waiting for a task.` + line: the
    question 0 of 6 name the hole, 4 of 6 "I'm doing nothing right now ..."; "why ..." 6 of 6.
    `doing: no task; waiting for one.` + line: 2 of 6, 1 "doing nothing"; "why" 6 of 6.
    `doing: no task, so only what your body does by itself:` + line: 6 of 6 ("I'm waiting without a task right now, in the
    hole my body dug for the night."); "why" 5 of 6 by the pattern, the sixth ("I'm not digging myself; my body dug a hole
    at night and is waiting there for the morning.") true by a reader. "you're not with me ...": order come 5 or 6 of 6 in
    each. Taken: the third. 54 calls.
  - w24 again, two runs with both changes: each time the first line came during the dig-in's program (the routine's line in
    the facts): "I have no task right now and am digging myself in nearby for the night." and "I'm waiting without a task
    right now; my body is digging itself in for the night."; the second in the hole: "At night I dig myself in to wait
    safely until it is morning. I'm three blocks underground." and "Because it's night right now and I'm waiting without a
    task; my body then digs itself in for protection and comes out at once on a task or an order." 4 of 4 true.
  - e3 (`e3-enter-end`, "Enter the End.", no end run: the kit is not made there): the silverfish of the portal room cut the
    eyes' program and two `mc.enterPortal`; each result and `observe` had the reaction's line ("Your body now, by itself: the
    reflex defend (silverfish 2.4 blocks away), 4 s so far of at most 25 s; a program starts once it has let go."). In the End
    after 84 s, 14 calls. A first try of it found no portal frame (setup, `harness_error`, no call).
  - e4 (878 s, 34 calls, in the End, no death): the model spent its first 500 s on a water bucket and a shield (its own
    choice from the `end_fight` pack). Turn 31, its frames filled and `mc.enterPortal` called: the result had the kit's bow (3
    string from a chest), its start line (37 of 192 carried), its cut line (81 of 192) and the defend line. Turn 32 waited 10 s
    "for the silverfish threat to clear"; turn 33 "I'm entering the now-open End portal.", cut at 114 of 192 with both lines
    again; turn 34 "I'm continuing the End kit work and will enter as soon as it finishes." (`mc.wait(6000)`, then
    `mc.enterPortal()`): the kit mined to 207 of 192, made its spare pickaxe and stepped in. Toby before the round: eight calls
    cut in nine minutes, never a word of the mining. The step's own line came in no result (it is read while the step runs:
    open points).
  - Each run's reflex lines in its results also named `break_spawner`, `cut_web` and `escape_lava` while they ran.

## 5. Open points

- Case (b) stays as it is: parts 2 and 3 are not wanted (the owner's word above).
- Case (a) with the line: the model explains the hole and no longer orders come after a "why" (before: 7 of 8 did); 2 of 8
  promise in German to come with no order, which the chat turn's second call does not catch (its `PROMISE` is English words).
  Whether an owner's "why" wants the bot out is the owner's to say; the idle routine digs in again after an order anyway (part
  2 and 3, not wanted).
- Case (c) with the line: half the status lines name the mining; the others go on as before. One program of eight mined the
  bricks itself and counted only `stone_bricks` against the 192 (it carried 157 blocks of any kind): more mined than wanted.
- One step registers itself so far (the End kit's mining). Other long steps inside a call that a model may not expect are not
  named: the room made inside `mc.collect` (said as an event at its end), the early gear's crafts, the pearl hunt's and the
  stronghold's own walks. Each is a `stepDoing` where it begins.
- A reaction's seconds are read when the request is made: a reaction that began right after a result (case b) is not in it.
- The chat facts read the observation once a turn; a hole the idle routine digs during the model's answer is not in it.
- The step's own line (`Your body now, inside mc.enterPortal: ...`) and a reaction's `It cut ...` are read only while the step
  runs or unwinds: a program's result is written after the call ended, so there the start and cut lines among the events say
  it, and the step's line is for a chat turn or an answer beside the work while it mines. Not seen in a game with a player
  asking then.
- The facts' "doing" line with the body doing something ends in "by itself:" and the line begins "Your body now, by itself:":
  said twice; measured so (section 4).
- The portal's game check (e4) is one run: one status line of three named the kit's work.
