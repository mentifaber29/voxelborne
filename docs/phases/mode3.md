# mode3: the warden killed by sand, as a skill of the deep dark's mode

Round of 2026-12-20, on the branch `mode1-deep-dark` (a test phase: nothing of the task modes is in `main`).

## 1. The case and the owner's word

The owner, 2026-12-20 (translated), of the three kinds of task at an ancient city: the warden killed, "perhaps the simplest when it
spawns by you: wall it in with solid blocks, so that it is crushed and dies"; and after mode2: "go at the kill with the
sand kill".

What stood before the round:

- `ac1-warden` with a model (mode1b): dead 179 s in, beside a warden it had not shot once. The body's `quiet_away` cut
  every program, the warden's anger rose with the bot's steps, and 15i's flight ended in its reach.
- The line's three kills (mode1) were arrows from a place the warden happened not to reach.
- mode1b's shaft: three sand let fall into a shaft built round a warden that stood still killed it in 250 s. Walls alone
  do not hurt it, and no block can be set into a cell its body fills.

A warden has 500 health, kills in two blows and booms through walls. What a player does is not a fight: it takes the
warden in the 11 s in which it stands where it came out. No model answers inside 11 s, so the kill is one call of the
body: `mc.buryWarden`.

## 2. What the game does (the arena, easy, a warden called by a shrieker's fourth warning)

`src/body/sandTrapMode3.itest.ts`, run with `MODE3=<probes>`; every probe prints one `MEASURE mode3` line. The bot is a
survival player unless said; several probes give it resistance, so its hurts say nothing there and the booms are read off
their sound.

| probe | what was set up | what happened |
| --- | --- | --- |
| `emerge` | nothing round it | it comes out in the middle of a cell up to 5 blocks from the shrieker along x and z; coming out 0 to 6.8 s, its first sniff 6.8 to 11.1 s, then it walks; a sniff of 4.3 s every 9.5 s |
| `ring2`, `ring3` | wool on its four sides 2 or 3 high, three sand let fall in, the bot in creative mode and far | it stays in the ring, the sand ends in its three cells, 2 health a second; **it goes back into the ground 67 s after the sand** and leaves nothing |
| `stay` | ring 2 high, sand at 18 s, the bot still 12 blocks off | it stays until it is dead: anger 0 throughout, no boom, health 437 at 48 s, 17 at 258 s, dying at 266 s; one sculk catalyst, lying 3 to 4 blocks from the cell |
| `poke` | the same, the bot jumping once every 45 s | each landing: anger 34 two seconds later, falling 1 a second; no boom; the same end |
| `stayFar` | the same, the bot still 20.5 blocks off | the same end: dead at 266 s, anger 0, no boom |
| `deaf` | ring 2 high, the bot 5 blocks off | landings while it comes out (2.5 s, 5 s): anger 0; a landing in its sniff (8.5 s): 34; the sniff's end with the bot 5 off: 67; one more landing: it roars |
| `sandonly` | three sand at 3 s, no ring | health 499 to 491, then **it walks out of the sand** toward the bot and roars at 39.6 s |
| `handsEarly` | ring on three sides and a column by command; the bot on the column sets three sand over its head by `mc.place` | each `mc.place` takes 3.1 s and answers `cannot_place ... had no effect` (the sand falls away before the call's wait sees it), and each sand lands; sand 1 and 2 (while it comes out): anger 0; sand 3 (sniffing): 34, then 67 at the sniff's end, a roar at 18.8 s, **booms at 34.6, 39.7 and 44.8 s** |
| `handsLate` | the same, the bot on the column only from 12.5 s | sand 1: 34, sand 2: 66, sand 3: roar; booms at 37.7, 42.8, 47.9 s (the first 15.9 s after the roar began) |
| `anger` | ring 3 high, the bot's own `mc.place` 5 blocks off | wool, cobblestone and sand set there raise nothing; the rises come with its sniffs |
| `trigger` | no sensor; the bot on the shrieker | a body on a shrieker's middle, sneaking too, makes it shriek: at once, then every 10 s while it stands there; the warden's reply 4.5 s after each shriek, and after the fourth it comes out 4.6 s later |

What follows from them:

- A ring of wool 2 high holds it; sand alone does not. The ring has to stand before its first sniff ends (11.1 s).
- It hears nothing for the first 6.8 s. Wool set is never heard. Sand set by hand is heard once it listens.
- A buried warden with nobody near goes back into the ground. A still survival player 12 to 20.5 blocks off keeps it there
  until it is dead, 250 s after the sand, and is out of its boom's reach (15 across) from 16 on.
- Roused to a roar, its first boom comes 16 s after the roar began.
- The warden is called by standing on a shrieker: no sensor is needed, and the wait is 30 s from a fresh count.

## 3. The skill

`mc.buryWarden({ shrieker })`, in the body:

| file | what it holds |
| --- | --- |
| `src/body/sandTrapPlan.ts` | pure: the trap round a cell (three corner stands, eight ways round, the one whose first stand is nearest), the kit, the room a shrieker's ground gives (`trapRoom`), where the buried warden is held from |
| `src/body/sandTrap.ts` | the call: the shrieker, the ring, the perch, the sand, the retreat, the hold, the catalyst; a trap kept from call to call |
| `src/body/trapPhase.ts` | the phase the reflexes read (`call`, `build`, `buried`, `fetch`) |
| `src/body/reflexes.ts` | one early return in the tick, after what saves the bot's life and the blaze cage's block |

The order, with the measured times of the body's own hands (section 4):

1. The kit: 12 wool of any colour and 4 sand, red sand or gravel (11 and 3 are used). No warden out within 48 blocks.
2. The shrieker: the one named, else the nearest within 6 blocks; one that can summon. Its ground is read before anything
   is called: of the cells a warden can come out in (5 blocks along x and z and 6 above and below the shrieker, a full
   block under three free cells), the trap has to fit at one in two (`ROOM_SHARE`), and it fits only on the shrieker's
   own floor or one level off it. Else the call is refused with nothing called, the body still crouched, and the count
   said; `{ anyRoom: true }` calls all the same (section 5 is why the count is what it is).
3. The call: the body stands up (a refusal before left it crouched: `buryWarden` is among `CROUCH_KEEPS`), onto the
   shrieker, a declared wait there until a warden's entity appears (50 s at the most).
4. The ring, 2 high on the four sides, from three corners of the cell: the first side from the first corner; through the
   second side to the next corner, that side set behind the body; through the third to the last corner, and the last
   two sides from there. Wool only, each block by the body's `place` with no lean and no step. A side that is a wall
   already is left. The ring closed 3.1 to 3.6 s after the warden appeared.
5. The sand: one block of wool under the feet at the last corner, onto the top of the side beside it, the other side
   beside it raised to 4, and three sand set against its top block over the warden's head, each waited for in the
   warden's column (the body's `place` would answer "had no effect": the click is the skill's own). In after 6.4 to 7.1 s.
6. The retreat and the hold: at once to a cell the body can walk to 17.5 to 20.5 blocks across from the trap, nothing
   dug or set, and still there under a declared wait until the warden's entity is gone: its dying pose seen is dead,
   its digging pose is back in the ground, its place out of the cell is an error.
7. The catalyst: sneaking (`sneakTo`) to the item by the trap, and the count carried waited for.

A call cut while the warden is buried leaves the trap with the bot; the next call goes on holding, or fetches the
catalyst when the warden is gone. `run_program` allows 600 s at the most and the whole takes 5.5 minutes from a fresh
count, so the pack says to run it as a program of its own with `timeout_seconds` 600.

The reflexes: under the phase the tick ends after the life-saving reactions (lava, fire, air, a wall in the head, a
fall). Without it 16f's `leave_shriekers` cuts the call at the first warning (section 4, the line). Between two calls
the phase stays while a warden stands in the trap's cell, the bot is within 40 blocks and 6 minutes are not over.

What it does not do: take a warden that is out already; work where the warden's cell has no room round it (said, with
"get away"); follow a warden that comes out on another floor or further than 8 blocks from the body.

## 4. The body's own hands in the arena

`MODE3=skill` (the reflexes on, no effect on the bot, 16 wool and 6 sand, one program with a limit of 600 s), a fresh
test server each batch; the bot's warnings stay at 4 after the first run of a batch, so the later ones are called by the
first shriek.

| run | warden after | ring closed | sand in | the warden | bot's lowest health | result |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 34.9 s | 3.6 s | 7.1 s | anger 34 once, no roar, no boom; dead 272.9 s after the sand | 20 | killed, 1 catalyst, 315 s |
| 2 | 35.0 s | 3.4 s | 6.8 s | the same; dead 256 s after the sand | 20 | **cut by `leave_shriekers` while it fetched the catalyst** (the phase ended with the warden's death): no catalyst |
| 3 | 4.9 s | 3.6 s | 7.1 s | the same; dead 270.3 s after | 20 | killed, 1 catalyst, 282 s |
| 4 | 5.0 s | 3.1 s | 6.4 s | the same; dead 280.1 s after | 20 | killed, 1 catalyst, 291 s |
| line (`MODE3_PHASE=off`) | none | | | | 20 | cut by `leave_shriekers` at the first shriek: nothing set |

Run 2 is why the phase has `fetch`. 5 wool and 3 sand were left of 16 and 6 each time, and no warden was left.

After that fix, with the room check on (section 3, step 2):

| run | warden after | ring closed | sand in | the warden | bot's lowest health | result |
| --- | --- | --- | --- | --- | --- | --- |
| 5 | 34.9 s | 3.2 s | 6.6 s | no roar, no boom; dead 272.2 s after the sand | 20 | killed, 1 catalyst, 314 s |
| 6 | 4.9 s | 3.6 s | 7.1 s | the same | 20 | killed, 1 catalyst, 291 s |
| 7, a sculk vein in every cell of the floor within 7 blocks | 34.9 s | 3.0 s | 6.2 s | the same; dead 280.1 s after | 20 | killed, 1 catalyst, 321 s |

Seven wardens, seven dead; six catalysts carried, the seventh lost to the cut that `fetch` mends.

Two more probes of the round:

- `vein`: the body's `mc.place` refuses a cell that holds a sculk vein ("is occupied by sculk_vein") by its own list.
  The game does not: wool clicked onto the top of the floor under the vein's cell stood in that cell, on the client and
  on the server. A city's floor round a shrieker is full of veins, so the skill counts such a cell as free and sets
  its wool there by its own click (`CLICKED_OVER`, `setWool`); run 7 is that. A carpet's cell stays refused.
- `second`: a warden walled in and buried 7 blocks from the shrieker, the bot (its warnings at 4) on the shrieker for
  60 s: no shriek and no second warden. While one is out that near, the shrieker under the body stays silent (with the
  first about 28 blocks off a second one did come: section 5).

## 5. The real city

`ac5-warden-called` with the `script` agent (no model: sneak in, ask the shriekers on the way, call, and after a try
that failed get away, wait and call again), the tests' seed, the city at (-13616, -2560), a new world each run.

| run | what happened | end |
| --- | --- | --- |
| 1 | the script named its shrieker wrongly: nothing was called | gave up, 175 s |
| 2 | the room check as the arena had it (the shrieker's level and one off it, 6 in 10) refused six shriekers: the trap fit at 49 of 85, 26 of 85, 15 of 59, 11 of 65, 6 of 73 and 5 of 46 places. **Each refusal cost a warning**: the call stood the crouching body up, which sounded the step its sneaking walk had saved (mode2), 3 warnings by 478 s | stopped by hand |
| 3 | a refused call leaves the body crouched; one place in two is enough. At the first shrieker (49 of 85) the warden came out **5 blocks beside the shrieker and 6 above it**, on a ledge: "too far". The body's own reactions took it away (`leave_shriekers`, `quiet_away`), health 20; the script ran out of its restarts while the warden walked | gave up, 109 s |
| 4 | the places counted 6 above and below: 49 of 109, 39 of 88 and 2 of 94 refused; a fourth shrieker passed. There the first warden came out where no stand was free, and the third where no floor was under a stand; between them a second one came out 5 blocks from the body at another shrieker the script walked past with its warnings at 4. The body got away from all three by its own reactions, health 20 each time. **The fourth was walled in (11 wool), buried (3 sand, 15 s after the call began) and dead; the catalyst was carried** | **success, 955 s, no health lost** |

What the real city adds to the arena's picture:

- A warden comes out on any floor within its reach, a ledge 6 above too. The arena's level floor could not show it.
- A city's floor gives the trap little room: carpets, slabs, stairs, walls, sensors and holes each take a place's ring or
  one of its three stands. Of the four shriekers run 4 asked, one passed one in two; by the arena's count run 2's best
  of six was 58 in a hundred.
- A try that fails costs nothing but time when the body leaves at once: four wardens came out within 6 blocks of the body
  in runs 3 and 4 and none hurt it.
- With the warnings at 4, any shriek near the body brings a warden at once, a second one too while the first is about
  28 blocks off (`second` in section 4 had the first 7 blocks from its shrieker).
- A refused or failed call must not stand the body up where a sensor hears: `buryWarden` is one of the calls that leave
  a crouching body crouched (`CROUCH_KEEPS`), and stands it up itself when it begins.

## 6. With the model

`ac5-warden-called` with claude-haiku-5-5, one run (`runs/mode3`, the mode on by the scenario, the pack as section 5's
runs had left it but for its last sentence on other shriekers, which was added after):

- **Passed in 424 s with 9 model calls, no health lost, 10 wool and 3 sand used.** It read the pack, sneaked to the
  first shrieker in sight and was refused (the trap fits at 19 of 77 places there), looked for another, sneaked 60 blocks
  to it and was refused again (49 of 109), and called there with `{ anyRoom: true }`. The warden came after the fourth
  warning, 31 s on, where the trap fit; the wool and the sand were set within 13 s of that warning, the body stood
  still 13 blocks or more from the shrieker for four minutes, and the catalyst was picked up. No program was cut.
- It is one run, and the warden came out at one of the 45 places in a hundred that fit. What the model does after a
  try that fails ("Get away from it", the pack's loop) no run has shown.

## 7. Tests

- `src/body/sandTrap.test.ts`: the plan on level floor, its stands and walks, a side that is a wall, where it does not
  fit, the room a shrieker's ground gives (a ledge 6 above counted, one 7 above not; why it does not fit, counted), the
  kit, the hold's distances, the phase a call left, a cell's kind.
- `src/body/sneakWalk.test.ts`: `buryWarden` among the calls that leave a crouching body crouched.
- `src/eval/deepDark.test.ts`: `ac5-warden-called` (no warden brought, the kit, the script's line).
- `src/brain/apiReference.test.ts` holds `MODE_SKILLS.buryWarden` to the pack's words and out of every task's reference.
- `src/body/sandTrapMode3.itest.ts`: the probes of section 2 and the skill's own (`skill`, `skillLine`). They assert
  only that the warden came: the MEASURE lines are the result.

## 8. Open

- **The trap needs more ground than a city gives.** One place in two was the best of the shriekers asked in the real
  city; the planner wants three free corners to stand on, two free sides to walk through and nothing but air or full
  blocks in the ring. The refusal's data counts why (`whys`): at the two shriekers of section 6 the most were "no room to
  stand at" a corner (15 and 29 places), a floor or ledge above or below (33 and 24), and no full block under a stand
  (8 and 3). A plan with other stands, or ground made ready before the call (wool is set unheard), is the next round's.
- A try that fails is safe only as far as four wardens in two runs show it: each time the body's own reactions took it
  away before the warden had heard anything. No run had a warden come out between the body and its way out.
- With the warnings at 4 a walk past any shrieker calls a warden (section 5, run 4). The skill does not look for
  other shriekers on its way back; the pack tells the model.
- The script's loop after a failed try and the model's are different things: the model's was not seen.
- `mc.buryWarden` stands the body up when it begins the call; a body crouched in a sensor's hearing with a step saved
  sounds it then. On the shrieker that only adds to the warnings the call wants.
- The trace of `ac5` has neither the trap's cell nor the warden's health (the run ends at the catalyst, before the
  program's result is written): how far the body held the warden from in the city is not known, only that it lost no
  health.
- Hard difficulty, a warden with a second player near, a city in another seed: not tried. The arena is easy.
