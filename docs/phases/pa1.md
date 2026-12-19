# Prompt audit pa1: what is old, stale or said twice, out of the system prompt

Branch `rework/prompt-audit` from the working line `rework/phase-4` at `90d5b53` (every round through 6q, 6s and
ov1). Worktree `.worktrees/prompt`. Server 7 for the brain smoke only, under `lockrun`. Scripts and the prompt as it
was in the round's scratchpad, not committed.

## The item

The owner, 2026-11-21 (translated): "You can also raise the system prompt, provided nothing old is still in there
anywhere that could be shortened." So before the prompt grows any more, cut what is old, stale or redundant. The
prompt (`src/brain/prompt.ts` with `src/brain/apiReference.ts`) was read line by line against what that day's rounds
changed (6m, 6n, 6o, 6p, 6q, 6s, 6e, the whole-run give-up hold, the README's roadmap) and against what the model is
told elsewhere at the moment it matters:

- the observation's lines (`render.ts`: NO WEAPON, LOW HEALTH, NO FOOD, Perception, F3, Heard, Tool wear; `woodLine.ts`:
  WOOD; `deathWatch.ts`: KIT, NETHER KIT, NETHER PORTAL, FORTRESS, SPAWNER, BARE AMONG, the things' line; `cook.ts`:
  COOKING; the DIED and respawn events);
- the result's hints (`render.ts`: STATUS_HINT, DEATH_HINT, OTHER_DIMENSION_DEATH_HINT);
- the other messages (`resumedMessage`, the plan's own heading, the journal's heading, the digest's packs line, the
  talker's "Players spoke ...");
- the tools' descriptions (`tools.ts`, `talk/tools.ts`), sent with every request beside the system prompt;
- the error codes' texts and the error messages the body throws;
- the packs (`packs/*.md`).

Each line was checked against the code it describes, not only against the records. Nothing was added.

## The size

Counted as the size test counts (`apiReference.test.ts`: `SYSTEM_PROMPT.length / 4`):

| | characters | tokens |
|---|---|---|
| before (`90d5b53`) | 38,034 | 9,508.5 |
| after | 35,166 | **8,791.5** |
| change | -2,868 | -717 |

By section (tokens, before -> after): How to work 477.5 -> 458.5; the mc API 4,405.25 -> 4,314.75; Plans and tasks
that last 360.25 -> 297.25; Memory 397.75 -> 349.75; Reflexes 592.5 -> 527.75; Players and chat 369.25 -> 277.5;
Death 467.5 -> 346.25; Known limits of the body 365 -> 264.25; Minecraft facts 452 -> 334. The Tools, Programs,
Errors, Team and Example sections are unchanged.

The bound in `apiReference.test.ts` is now **9,100** (8,791.5 and about 300), with a comment: room for the next
rounds once nothing old is left to cut.

## The changes

Line numbers are those of `90d5b53`. Tokens as the test counts (characters / 4), per line where a line had one change.

### `src/brain/prompt.ts`

| # | line | what | kind | why | where it still lives | tokens |
|---|---|---|---|---|---|---|
| 1 | 34, done_when | "A condition that held once counts, even if a later craft uses the items up." | cut | Step 4 two lines above says it: the harness marks steps done "whose condition held at any moment". | How to work, step 4 | -19 |
| 2 | 52, Plans | "If the agent is stopped and started again on the same task, the new context begins with that plan: for every step what was (done, and when) and what is (whether its check holds now)." to "; a new context of the same task begins with it." | shortened | The resumed context says it when it happens: `resumedMessage` ("You are resuming this task, not starting it ... Check it against the situation first") and the plan's own heading ("each step with what was (when code saw its check hold) and what is (its check now)"). | `prompt.ts` `resumedMessage`, `plan.ts` `describeNow` | -34 |
| 3 | 53, Plans | "the last step's done_when, or, when code cannot check the goal (explore an area, make a place safe, light it up), a criterion: what you will observe that shows the goal is reached. Give it with the first update_plan." to "(the last step's done_when, or update_plan's criterion when code cannot check the goal): give it with the first update_plan" | shortened | update_plan's description ("A plan needs a stated end: the last step's done_when, or a criterion") and its criterion parameter ("When the goal cannot be checked by code (explore, make safe, light up): what you will observe that shows it is reached") say it. Kept: cover all of what was asked, criterion_observed from the game, look at all of it. | `tools.ts` UPDATE_PLAN | -22.25 |
| 4 | 55, Plans | "recall searches all of it" | cut | The journal's heading in every context says it ("Journal of earlier tasks, newest first (recall searches all of it)"), and the Tools line on recall. | `tasks/describe.ts`; the Tools section | -6.75 |
| 5 | 64, Memory | the packs line: "with what each is for", ": these instructions do not have its facts", "Once read it stays in this conversation; a later context of the same task is told it was read, and recall brings it back there." | shortened | The digest's packs line says it in every context ("Read the one a task needs with recall and its name ... before you plan that part; it stays in this conversation once read"), and its mark "read for this task in an earlier context, not in this one". "kept out of these instructions" and the pointer rule stay. | `memory/digest.ts` `packsDigest` | -48 |
| 6 | 69, Reflexes | the air reflex: "it swims up, or back the way it came when a ceiling is in the way; with a door carried it breathes from one set at its feet" to "it swims to the nearest air, else breathes from a carried door set at its feet, else digs an air pocket"; the incident "5i: four drownings in flooded caves without one" cut | wrong, fixed | Since 6i the reflex swims to the nearest air first, doors or not, then the door, then the ways without one (the pocket). The door advice kept. | water pack (the air reflex, 6i); `docs/phases/5i.md`, `6i.md` | about -17 |
| 7 | 69, Reflexes | "(its breath, its reach at the exit portal; it never fights the dragon)" | moved | The End only. The pack is marked by the End dimension and by every dragon goal; the line still points to it. | end_fight pack: "What the body does about the dragon by itself: ... It never fights, chases, shoots at, hides from or runs from the ender dragon ... that is left to you." | about -18 |
| 8 | 71, Reflexes | "and the events say which reflex acted and how it ended. Your program was not wrong. ... Look at the situation and run the remaining part again." to "and says what to do" | shortened | The result of every program a reflex interrupted carries the hint (STATUS_HINT.interrupted: "usually by a reflex that dealt with a danger (see the events). The program itself was not wrong: look at the situation and run the remaining part again"). Kept: the items gathered stay. | `render.ts` STATUS_HINT | -29.75 |
| 9 | 76, Players | "Lines players say reach you as a message before your next turn ("Players spoke ..."), with who said it, whether in a whisper, and whether they are an owner." to "What players say reaches you before your next turn ("Players spoke ...")" | shortened | The message itself shows who, whether whispered and whether an owner (`describeSpeaker`, `whoIsWho`). The rule that an owner's line stops a program, and to run the rest again, stays. | `talk/talker.ts`, `talk/desk.ts` `describeSpeaker` | -20.75 |
| 10 | 77, Players | "Say only what is true: where you are and what you do come from the situation, your plan and the queue in the facts given." | cut | The say tool's description says it ("Say what is true: for where you are and what you do, use the situation, your plan and the queue"), and the message ends with "Facts for your answers". | `talk/tools.ts` SAY | -30.5 |
| 11 | 79, Players | "A task you work on is set aside for it and goes on afterwards." | cut | The order tool's description has the same sentence word for word. | `talk/tools.ts` ORDER | -15.75 |
| 12 | 80, Players | "- mc.chat and mc.whisper in programs say lines too; mc.give hands items to an owner or a teammate." | cut | The API's chat, whisper and give entries say what they do, and the Team section says to hand a teammate items with mc.give. | the mc API; the Team section | -24.75 |
| 13 | 86, Death | "then it is gone; dead in the lava itself it burns at once (the death line says so: do not go back for it), in the void it is lost; dead of fire outside the lava it lies there like after any other death. Until then every observation says where the things lie, how far, and how long they last; near the spot, whether any still lie there." to "unless it burned in the lava or fell into the void: the death line and every observation until then say which, where and how long." | shortened | The DIED line says it at the death (in the lava: "burned in the lava: gone, do not go back for it"; else "lies at the death spot for five minutes, unless it burned in the lava or fell into the void", fire and lava beside), the things' line in every observation after (how long more, burned, void, gone, none lie there now), and the death hint. The fresh start and "a death is no reason to give up while the task's time is left" (the owner's) unchanged. | `render.ts` (DIED, DEATH_HINT), `deathWatch.ts` | -51.25 |
| 14 | 87, Death | "Without a weapon the reflexes run from a hostile mob close by, so a mob at the spot breaks the walk off: wait for it to go, or rebuild a weapon first." | cut | Stale and said elsewhere: since 5i and 6p the body makes a sword from what is carried instead of a flight (arm_up); after a respawn the BARE AMONG line says to get away from the mobs and arm away from them; the NO WEAPON line names the sword. | `reflexes.ts` arm_up; `deathWatch.ts` BARE AMONG; `render.ts` NO WEAPON | about -38 |
| 15 | 88, Death | "- When they are gone or out of reach," to "Else", into the bullet above | shortened | One bullet for "fetch or rebuild"; the text after it unchanged. | | about -8 |
| 16 | 89, Death | the incidents "(5f, 5i: a bot drowned in the shaft dug under its start, one fell into the stair dug beside it)" | cut | History; the rule (16 blocks off before digging down) and its reason ("A respawn over a hole falls in") stay. | `docs/phases/5f.md`, `5i.md`, `6e.md` | -24 |
| 17 | 95, Known limits | "What you perceive depends on the perception profile the observation names: open (no such line) sees through walls, vanilla ("Perception vanilla") only what is in sight from the eyes, as a player (the entries above say how each call sees)."; "(the "Heard" line: what, which way, how far, through walls)" to "(the "Heard" line)"; the pie chart's words | shortened | mc.observe's and mc.findBlocks' entries say what each profile sees; the observation's Perception line says it in every vanilla observation ("blocks and entities only in sight from the eyes ...; mc.findBlocks, mc.nearbyEntities and mc.blockAt too"); the Heard and F3 lines name their own contents. Kept: how to find something in vanilla. | the mc API; `render.ts` perceptionLine, heardLine, f3Line | -70.5 |
| 18 | 98, Known limits | "The inventory can lag a few ticks behind a craft or a furnace; the actions wait for it, so check it after they return." | cut | What the body does by itself (phase 2's line): mc.craft waits for each result and syncs the inventory with the server (6h's `syncInventory`, `inventoryQuiet`), mc.smelt waits for the output. | `body/crafting.ts` | -30.25 |
| 19 | 102, Facts | "If later tools follow (more sticks, a second table, furnace fuel), collect 6 or more." | cut | Stale three ways: 6c's reserve of 8 logs always carried (the next line, the WOOD line), 6o's coal as the fuel (the owner's word: not the wood), 6s's table set down and taken back (no second table). | Facts, "Always carry wood"; WOOD line; food pack (coal) | -21.5 |
| 20 | 103, Facts | "restocked (mc.collect("*_log", n)) before going deep or into the Nether and after a death; the WOOD line says when it is short" to "the WOOD line says when it is short and how to restock" | shortened | The WOOD line, in every observation while the reserve is short, says exactly that ("Restock at the nearest trees ... to 8 logs (mc.collect("*_log", n)) before you go deep down or into the Nether, and after a death"). The owner's rule (8 logs of one overworld kind, what for) stays. | `woodLine.ts` | -18 |
| 21 | 105, Facts | "Coal is the best fuel; planks work." | cut | mc.smelt's entry gives the fuels and what each smelts, and it burns what wastes least, coal before planks; "planks work" ran against 6o's word (coal, not the wood). | the smelt entry; food pack (coal) | about -9 |
| 22 | 107, Facts | "chest = 8 planks." merged into line 105; "Store spare items in a chest at your base with mc.deposit and take them with mc.withdraw; memory remembers where the chest is." cut | shortened | The deposit and withdraw entries; Memory ("Code records ... every ... chest ... you place"); Death ("leave spares ... in a chest at your base"). | the mc API; Memory; Death | about -32 |
| 23 | 108, Facts | the recipe "(2 cobblestone and 1 stick, at a crafting table)" | cut | The NO WEAPON line names the sword and its recipe whenever one can be made, and the arm_up reflex makes it when a mob comes. The advice (a sword before going deep) stays; the packs test's "Fights go far better with a sword" kept. | `render.ts` NO WEAPON; `reflexes.ts` arm_up | -12.25 |
| 24 | 109, Facts | "The body digs with the cheapest tool that works and keeps the iron pickaxe for iron, gold, redstone and diamond ores, so" to "and the iron one digs only what a cheaper one cannot:"; "The observation shows the uses left;" cut | shortened, and a wrong detail | mc.mine's entry says it ("iron and better only when nothing cheaper will do"); the code keeps iron for any block no cheaper carried tool harvests, not for a list of ores (`tools.ts` chooseTool); the Tool wear line shows the uses left and ALMOST BROKEN. | the mine entry; `render.ts` Tool wear | -25 |

### `src/brain/apiReference.ts`

| # | entry | what | kind | why | where it still lives | tokens |
|---|---|---|---|---|---|---|
| 25 | mine | "It throws cannot_dig rather than dig the block that holds the bot up over a fall of 4 or more." | cut | The cannot_dig code's text says it ("or the dig would drop the bot a fall that hurts; the message says how to get down instead"). | Errors, cannot_dig | -23.75 |
| 26 | attack | "It refuses an end crystal." | moved | The End only; the pack is marked by the End dimension. | end_fight pack: "mc.attack refuses an end crystal: one hit at arm's length explodes it with the bot beside it." | -6.75 |
| 27 | shoot | "When blocks stand in the arrow's way otherwise, unreachable names every one on its path (error data inTheWay: [{ name, position }]): with those gone the arrow gets through." to ", naming what stands in the arrow's way" | shortened | The unreachable message names them and the result shows the error data (`archery.ts`; `render.ts`'s "error data" line). For a caged crystal the end pack says to mine the bars it names. | `body/archery.ts`; end_fight pack | -33.5 |
| 28 | pillar | "(end stone first: the dragon cannot break it)" and "; by a fortress 3 (mc.goTo walks its ways)" | moved | One serves the End, one the Nether; both packs are marked by their dimension, and the fortress refusal says so itself (`pillar.ts`). | end_fight pack ("mc.pillar and goTo build with end stone first when you carry it"; the dragon breaks cobblestone, not end stone); nether pack ("No pillar at a fortress: there mc.pillar goes up 3 at most ... mc.goTo it: the way goes along the fortress's own stairs and bridges") | -22 |
| 29 | enterPortal | "(the pack "nether"): else missing_kit, saying what to make first" to "(missing_kit; the pack "nether")" | shortened | The missing_kit code's text ("the Nether refused without the full set; the message says what to make first") and the NETHER PORTAL line. The gate's set unchanged: "Into the Nether only with the full set". | Errors, missing_kit; `deathWatch.ts` NETHER PORTAL | -8 |
| 30 | give | "Only to the agent's owners" to "Only to the agent's owners and teammates" | wrong, fixed | The body gives to owners and teammates (`agent.ts`: `allowGiveTo([...owners, ...mates])`; `spawn/hive.ts` the family), and the Team section says to hand a teammate items with mc.give. | | +3.5 |

Sum: -717 tokens (-626.5 in `prompt.ts`'s own text, -90.5 in the API reference).

### Kept on purpose

- The owner's standing rules: the group flight (the night line's "a crowd of zombies run from"; the packs), the
  drowned (the water pack, untouched), the shield by kind (attack's entry), vanilla only (Known limits' first line,
  untouched), no give-up after a death (Death's second sentence, untouched), the gate's set (enterPortal's "Into the
  Nether only with the full set"; the NETHER KIT and PORTAL lines).
- That day's lines, read and left as they are: the night line (6p), the iron line (6q), the far table or furnace (6s),
  the gatherFood and exploreCave entries, the craft and smelt entries (6s).
- The phrases tests pin: "helpers.pickUpAround(spot) walks there and over every item lying around it"
  (`deathWatch.test.ts`), "Wood budget:", "furnace = 8 cobblestone", "Iron ore is most common round y 16", "Tools wear
  out:", "Fights go far better with a sword", "Knowledge packs hold the facts for some kinds of task", and every pack
  pointer the 5o tests look for (`packs.test.ts`).

### The packs

Not changed. Every fact moved out of the prompt was in its pack already (checked line by line: the dragon's reflexes,
the end crystal's refusal and the end stone pillar in end_fight; the fortress pillar in nether; the air reflex's order
in underwater). `packs.test.ts` passes unchanged.

## Questions left (kept, not cut)

1. Known limits: "In a narrow tunnel mc.placeNearby may find no free cell (cannot_place): dig out the block next to
   you ...". Since 6s mc.craft and mc.smelt set their station down themselves and dig a niche for it in a tunnel
   (`crafting.ts` `setDownStation`, `nicheCell`), which was this line's case; mc.placeNearby itself still digs
   nothing. Cut it once placeNearby digs its own niche, or if the model no longer places stations by hand?
2. The Team section (about 220 tokens) serves team runs only, and every solo run pays for it. A pack cannot be
   attached by a teammate's presence today (goal words, a `when:` test of the goal, or a dimension); a test on the
   run's context (teammates named) would let it move into a pack. Worth it?
3. Death: "Save a note about what killed you." Memory records every death by itself (where, what was carried) and
   the journal the server's death message; does the model's own note still add enough?
4. mc.sleep's entry gives the cannot_sleep causes with numbers (time below 12542, monsters within 8), while since 6p
   the body sleeps by itself and the model rarely calls it. Kept as the API's documentation.
5. goTo's "after a fall returns where the bot landed" reads like a walk back; the code reports the fall (`fell` in the
   result, or `failed` naming it: `nav.ts` `fellError`). "after a fall says where the bot landed" would be the same
   length. Left alone as a wording question.
6. Memory, 6s's "A remembered table or furnace marked far is not worth the walk ..." is half said by the digest's own
   line for code's stations ("not worth the walk") and by the craft and smelt entries; kept as 6s's line for the
   model's own saved ones, which carry only ", far".
7. Not my files, for their owners: `src/body/api.ts`'s doc comments are behind the reference in three places
   (gatherFood "default 40", 24 since 6o; smelt "in a furnace within 16 blocks", made on the spot since 6s;
   placeNearby "For tables, furnaces and the like", 6s took that out of the reference). The water pack's "one two
   over it (your own bridge over a lake) is not, from the water: place a block against it one lower first" may be
   stale since 6m (goTo out of the water over a bank one high, or a step dug); not changed here.

## Test runs

- `tsc --noEmit`: clean.
- `npm test`: 1082 tests, 1080 pass, 2 skipped, 0 fail (with the new bound of 9,100).
- `apiReference.test.ts`, `packs/packs.test.ts`, `deathWatch.test.ts` alone: 40 of 40.
- The brain smoke, `npx tsx tools/coordinator/lockrun.ts 7 pa1 -- npx tsx --test --test-concurrency=1
  src/brain/brain.itest.ts` (server 7): 10 of 10 pass in 182 s (the scripted wooden pickaxe,
  memory and compaction, the director, the plan that lasts, the death in the journal, the four idle-night tests, the
  staying agent). These run scripted models: they show the prompt and its tests in place on a server, not how a
  model reads the shorter text. No counted model runs were made.

## The files changed

- `src/brain/prompt.ts`, `src/brain/apiReference.ts`: above.
- `src/brain/apiReference.test.ts`: the bound 9,600 to 9,100, with its comment.
- `docs/phases/pa1.md` (new): this record.

## Review (coordinator)

On the Windows PC, 2026-11-22. The coordinator read the whole diff of `prompt.ts` and `apiReference.ts`:
- every cut line's fact still lives where the table says: a tool description, an error, an observation line, the digest or a pack;
- the three wrong lines are now right (the air reflex's order since 6i, mc.give to teammates, the iron pickaxe used only when nothing cheaper works);
- the owner's standing rules and that day's new lines are untouched.

The size went from 9,508.5 to 8,791.5 tokens (the owner: cut what is old before the prompt grows), and the bound is 9,100.

Checks:
- tsc is clean;
- `npm test`: 1080 of 1082, 2 skipped, 0 fail;
- `brain.itest.ts`: 10 of 10, with scripted models.

No counted model run went with this round. The next z1 runs on the line read the shorter prompt.

The round's question 7 is done at the merge: three doc comments in `src/body/api.ts` (gatherFood's default, smelt's reach, placeNearby).

The other questions stay open for a later audit.

Accepted, and merged into `rework/phase-4`.
