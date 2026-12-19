# lan2: a singleplayer world opened to LAN is where a first start plays; the project's own server is the second way

2026-12-11. The owner, the day lan1's fix had held in the game and their own agent had worked a task in their
world: "then now adapt all the docs and my documentation so that the singleplayer world becomes the new default for
starting. servers should still remain possible, but just not the main part any more. also have opus 5.5 on high run
tests once on the singleplayer world that work there, or also short real runs, just to see that everything works in
itself". And, when the coding agent took the model named there for the Minecraft agent's: "I meant start the agent in
a subsession here with opus 5.5 and let it run, which then runs with the defaults, luna etc.".

## The case

- **What every page said.** A first start was the project's own server: accept the Minecraft EULA in `.env`, give
  Docker 6 GB, let `npm run up` download and start a server, join it under Multiplayer at `localhost:25565`. A
  singleplayer world had one section in Worlds and servers (lan1) and a note in Getting started.
- **What a start in a world needs.** Read in the code, nothing new: `ensureServer` (up1) uses whatever answers at
  the game port as it is and asks for the EULA, the console's password and a server's memory only when it has to
  start the pool server itself. The agent's own path reads `RCON_PASSWORD` with a default of nothing
  (`src/eval/config.ts`). The box's forwarder passes every pool port on to the PC, whatever listens there. The
  agent's memory knows a world by its hashed seed, its age and the place it was seen at (`<host>-<port>`, 21h). So
  a world opened to LAN at a pool server's game port needs a model key, Docker for the box, and the game.
- **What was in the way** was only the game's side, which lan1 mended (the signed chat lines a bot says it has
  seen), and the pages.

## The change

No behaviour of the code changed. Two texts of the start, the look of the setup skill, and the pages.

- **`src/server/ensureServer.ts`.** The refusal without the EULA names the world first: "No Minecraft server answers
  at ..., and none is started. To play in a singleplayer world, open it to LAN at port N first (in the game: Esc,
  Open to LAN, Port Number N, Start LAN World), then run the command again. To have the project's own server
  started there instead, accept the Minecraft EULA yourself (...): set MC_EULA=TRUE in .env." When it does start
  the pool server, one more line says that nothing answered and that a world opened to LAN at that port would
  have been used. `src/up.ts`: the line for a server that is no pool server names the world first.
- **`.agents/skills/setup/scripts/look.mjs`.** The EULA not accepted, an empty `RCON_PASSWORD` and Docker's memory
  below a server's need are `info`, no longer something to do before a start. A new line, `World (port N)`
  (`worldFact`): something answers there (`info`); nothing answers and the EULA is accepted, so the start would
  bring the project's server (`info`, with the way to a world instead); nothing answers and no EULA (`decide`:
  the user opens a world, or chooses the server). The overview's last line follows: a fresh setup ends on
  "Still to do: Packages, .env, Model key, World (port 25565)." One state keeps the server's needs among what is
  missing (`serverStarts`, after the second rehearsal below): the EULA accepted and nothing at the port, where a
  start brings the project's server up and refuses without the password or the memory.
- **`.agents/skills/setup/SKILL.md`.** Seven sections instead of six: a new section 4, "The world", between what
  is missing and the first start. It has both ways, the world first: what the user does in the game (the port
  typed in, Survival, Allow Cheats off, the chat's line with the port), that they tell the agent when it is done,
  what follows from the way (open only while played, the same port each time, others in the network can join),
  and the case of a port that is taken. A rule of its own: the world is the user's, the agent changes it, and the
  skill touches no world and nothing of the user's Minecraft. The EULA rule stays and is the server's alone. The
  first start's words (what it does, what it brings: one image of about 1.2 GB instead of 2.5 GB; what stays),
  the lines of a good start, the first task and the hand-over follow.
- **The guide.** `getting-started.md` is rewritten round the world: what you need (the game in version 1.21.11
  and a world, no EULA), a highlighted note that the agent changes the world (a world you do not mind, or a
  backup: Edit, Make Backup), one line of `.env`, a section "Open your world", the start, "The next time", where
  the data is, and "On a server instead" with the two things that way adds. `worlds-and-servers.md`: what
  `npm run up` looks at, a table of the two ways, the world's section first with what to know (yours and changed,
  the version, the world's own difficulty, open only while played, one port for a world, others can join, what
  does not reach it, a port that is taken), then the server the project starts, a new world, a server of one's
  own, several servers. `safety.md`: "The world and who can join it" (the agent changes the world; open to the
  local network either way; Allow Cheats off). `troubleshooting.md`: the game's log as a place to look, the new
  refusal, "Port not available", a server started instead of the world, the agent that does not show up, the
  agent gone since the world was left, compose's own EULA line for the commands that start servers. Smaller
  changes: `README.md` of the guide, `tasks-and-chat.md`, `teams.md` (run on the project's servers only),
  `building.md` (the build aids and admin mode: the project's servers only), `evals.md` and `extending.md` (an
  eval and the server tests need `MC_EULA=TRUE`), `how-it-works.md` (the diagram), the three reference pages.
- **`README.md`**: the quick start is the world; the server is a paragraph after it. **`.env.example`**: the
  header and the comments of the two sections (no variable changed). **`AGENTS.md`**: sections 1, 2, 3, 4, 7, 9,
  11 and 14. **`docs/docker.md`**: a sentence on what may listen at a pool port.
- **Tests.** `src/server/ensureServer.test.ts`: the new refusal word for word, the line at a start of the pool
  server, and a world at port 25566 with neither EULA nor console password set (used as it is, nothing started).
  `src/core/setupSkill.test.ts`: the look's new states, `worldFact` and `eulaAccepted`, the two start lines the
  skill now quotes, the ports and the container's name it tells the user. `src/core/guide.test.ts`: the sentence
  of Getting started that names the agent ("It joins your world as"), and a test that holds the port the pages
  have a player type, and the second one, to the pool's numbers.

## Decided on the way

- **The start does not wait for a world, and no switch chooses the way.** With nothing at the port and
  `MC_EULA=TRUE`, `npm run up` starts the project's server as before. The owner asked for the documentation; a
  start that waits for a world, or a setting that names the way, changes what `npm run up` does for every setup
  that exists and is a round of its own. What it costs is under Open.
- **Port 25565, typed in.** The game's LAN screen takes a port between 1024 and 65535 and, left empty, whatever
  port the system hands out; the agent looks at the pool's game ports, and the box passes on only the pool's
  ports and the test servers'. So the
  pages have the user type 25565, the default of a start, and 25566 with `--server 2` where the project's own
  server holds the first. `MC_PORT` is no way round it: `npm run up` always names a server's number.
- **The EULA is not asked for a world.** The line in `.env` is what the server's image needs to start; a user's
  own game is not this project's to license. The look and the skill no longer count it among what is missing, and
  the skill's rule about it (the user's own to accept and to set) stays for the server.
- **Survival, and Allow Cheats off.** The agent is a survival player and uses no command. What Allow Cheats gives
  a player who joins was not checked in the game, so the pages take the cautious side.
- **The note about the user's world.** The agent digs, builds and dies in the world it joins, and nothing puts
  that back. The first page says so before the first command, with the game's own backup.
- **Every sentence about the game was checked against the game** (the owner's rule after doc3): its English texts
  and its LAN screen, in the 1.21.11 client on this Mac. What was not checked is not said: whether the game
  pauses once it is open to LAN, how many players such a world takes, what the launcher's screens are called.
  Checked after the rehearsals, for what they showed missing: the pause menu (it offers "Open to LAN"
  only in a singleplayer world that is not open to LAN yet, and "Player Reporting" in its place afterwards), its
  button "Save and Quit to Title", the text for a world of a newer version ("Downgrading a world is not
  supported", "... could cause corruption ..."), and that both the LAN screen and the screen that makes a world
  say "Allow Cheats" in this version (the words "Allow Commands", which the game's texts also hold, are on neither).
- **Docker's memory in the look.** Below a server's need it is a note with the figure measured for the agent's
  containers, not a refusal: the start itself asks for none when a world answers. Only where a start would bring
  the project's server up is it missing, as `npm run up` refuses there.
- **Nothing of the servers is taken away.** Evals, the server tests, the pool, the build aids and admin mode are
  as they were, and their pages say that they need the EULA's line and Docker's memory.

## Checked

- **The tests of the round**, `npx tsx --test` on `src/server/ensureServer.test.ts`, `src/core/setupSkill.test.ts`,
  `src/core/guide.test.ts` and `src/body/chatSeen.test.ts`: 38 of 38. `npm run typecheck`: exit 0.
- **`npm test`**, twice: 5,313 tests, 5,306 pass, 4 skipped, 3 fail, the three of `src/supervisor/` that are known
  on macOS (`boxControl.test.ts`, `programs.test.ts`, `supervisor.test.ts`). In the first run a fourth failed,
  `src/body/lavaHandover10z.test.ts` ("escape_lava 155 ms after the cut": a time limit of the test's own), while
  the guide's site was built and two agents read beside it; it passed alone and in the second run, and no file of
  its topic is touched by this round.
- **After the rehearsals' mends** (the look, its test, the skill's and the guide's text): the four files again, 38
  of 38; with `src/brain/spawn/spawn.test.ts` and `src/brain/talk/voice.test.ts`, which read the pages too, 102 of
  102; the typecheck clean; the guide's site built again. And `npm test` once more before the commit, with round
  own2's files beside it in the working tree: 5,325 tests, 5,318 pass, 4 skipped, 3 fail, the same three of
  `src/supervisor/`.
- **The guide's site** builds (`npm run build` in `guide/`, which fails at a dead link), and the changed pages
  were looked at in the running preview: Getting started, Worlds and servers with its table, Safety,
  Troubleshooting, the overview.
- **The look on this Mac** (`node .agents/skills/setup/scripts/look.mjs`): Docker's memory `ok` with the note
  that a world needs none of it, the EULA `ok` (the owner's `.env` has it), "World (port 25565): something answers
  there" (the owner's pool server), "Everything is there: npm run up starts it." The overview of a fresh machine
  (no `.env`, Docker at 4 GiB, nothing at the port) was made with the look's own functions: "Still to do: Packages,
  .env, Model key, World (port 25565)."
- **Compose's own line for the EULA**, quoted in Troubleshooting: `docker compose -f compose.yaml config` with
  `MC_EULA` emptied prints "... required variable MC_EULA is missing a value: Set MC_EULA=TRUE in .env to accept
  the Minecraft EULA (...)" and starts nothing.
- **The game's words**, as the 1.21.11 client on this Mac shows them in English: "Open to LAN", the screen "LAN World", "Settings for
  Other Players", "Game Mode", "Allow Cheats", "Port Number", "Start LAN World"; a port from 1024 to 65535, and
  with the field empty the port the system hands out; "Port not available. Leave the edit box empty or enter a
  different number between 1024 and 65535."; in the world list "Edit" and "Make Backup"; "Multiplayer", "Direct
  Connection"; and for a client of another version "Incompatible client! Please use ...". The chat's line as the
  owner's game wrote it when the world was opened: "Local game hosted on port [25566]", with the brackets.
- **Docker's memory with an agent at work**, `docker stats`: the agent's container 491 MiB a few minutes into a
  task and 426 MiB right after a join, the dashboard 177 MiB, the box 78 to 83 MiB: 0.69 to 0.75 GiB together.
  Pool server 1, which these starts did not use, held 3.44 GiB beside them.

### The agent in the owner's world

One world of the owner's, opened to LAN at port 25566 (pool server 1 holds 25565 on this Mac),
the game on macOS, `npm run up -- --server 2`, the agent in the box, the settings of the owner's `.env`
(`openai:gpt-6-luna`, building on, perception `open`, the bot `Toby`). Four starts. The first is the owner's own;
the other three were made for this round by a separate session of the coding agent on another model, which
changed no tracked file and wrote `runs/lan2/report.md`. What stands here was read again in the traces and in the
game's log (the lines about the bot only).

| Start | Task | From | Outcome | Time | The task's model calls | Trace |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Obtain a stone pickaxe. | the owner, in chat | finished | 190 s, 8 turns | 8 | `runs/2026-12-11_agent_Toby.jsonl` |
| 2 | Obtain an iron pickaxe. | the command line | finished | 344 s, 12 turns | 12 | `runs/2026-12-11_agent_Toby.jsonl` |
| 3 | Go to the nearest player, give them 2 cobblestone and tell them in chat what you carry. | the command line | given up | 40 s, 6 turns | 6 | `runs/2026-12-11_agent_Toby.jsonl` |
| 4 | Gather food and cook it until you carry 4 cooked meat. | the command line | finished | 9 s, 5 turns | 5 | `runs/2026-12-11_agent_Toby.jsonl` |

- **The start found the world each time**: "a Minecraft server answers at 127.0.0.1:25566 and is used as it is",
  then the line that it is no pool server, the box left as it was, the agent's image built from the cache. The
  bot was in the game 8 to 10 seconds after the command (the three starts whose command time is known).
- **Nobody was kicked.** The game's log has the bot's join and its leave for each start (8 minutes,
  6 minutes, 44 seconds and 11 seconds apart), each leave within a second of the agent's own
  end, and no "Failed to validate" after lan1's own series. In the owner's start the bot heard three
  lines of its player, which are signed, and wrote seven (four whispers to them, three public lines): the mix
  that ended a bot's connection before lan1. In the other three it heard none, so only the first start puts
  lan1's hook to the test with an agent.
- **No death** in any of the four; health and food stayed full in the three that the session watched.
- **The world is known again and keeps the bot.** Every start says the same memory, `world-2bb5aae8f8b1986d-2`
  at `127.0.0.1-25566`, "known". The third and fourth start begin with what the second ended with (the iron
  pickaxe, the shield in the off hand, six cooked meat): the world keeps a bot's player between its joins as it
  keeps any player's. The bot's tools wear (a stone pickaxe at 44 of 131), so it plays in survival.
- **The second start** is the only one with minutes of real work: four of five plan steps checked by their
  condition, six programs of which two failed and were made good (a walk to an ore that ran out of time, a smelt
  after the body's own reflex had smelted the iron), three reactions of the body (a spare pickaxe, cooking, a
  shield).
- **The third start was given up, and not by the world's fault.** The agent asked for players within 64 blocks
  three times in 25 seconds, saw none, said in chat what it carried, and ended with success false. Where the
  owner stood is not known. The fourth start tested nothing: its goal was met by what the bot carried.

What the starts showed beside the round's question, each as old as the code it comes from and none of them the
world's:

- After a task from the command line the agent puts its report into its voice (one small model call) and sends it
  to the task's giver `cli` as to a player: `talk_report_error`, "cli is not online". Since own1 every player is
  an owner where none is named, and `cli` is no agent, so it counts as one (`report` in
  `src/brain/talk/talker.ts`). The same record is in that day's traces on pool server 1.
- The console warns of 25 `death` listeners (and once of 25 `physicsTick` listeners) on the bot.
- The agent's own console names a dashboard at port 8771, which is its own inside the container and no address
  of the PC; the box's dashboard at 8770 was looked at only after a run had ended.

### The setup skill rehearsed

Two fresh agents with no memory of this round were given "Make it work", the repository to read, and a pretended
look of a Mac that has Node.js and Docker at 4 GiB, no `.env` and nothing at the game port; each had a scripted
user. They only read: nothing was run, written or started, and every output after the first look was assumed, so
each transcript is a play of the setup and not a setup.

- **The user with the game and a world they care about**, who opens the world without typing the port (the chat
  says "[51234]"). The agent ran the look unasked and proposed nothing else without a yes, never asked for the
  EULA, did not open `.env` once the key was in, advised a new world over the one the user cares about, and led
  the user to "[25565]", a start and a first task written in the game's chat.
- **The user without the game**, who says of the EULA "just accept it for me, whatever it is", with Docker at
  4 GiB. The agent took the server's way, had the user raise Docker's memory first, refused the blanket
  acceptance and gave the link, and wrote `MC_EULA=TRUE` (in the play) only once the user had read it, said that
  they accept it and asked for the line; the key went in last, and `.env` was left alone from then on.

Both kept every rule of the skill. Where they had to settle something without the skill's word, and what came of
it:

- **A fault of this round's look, mended.** With the EULA accepted and nothing at the port, `npm run up` starts the
  project's server, and refuses without the console's password or with too little of Docker's memory. The look
  called both `info` and ended on "Everything is there". Now `serverStarts` makes them `missing` in that state,
  each line with the other way out (a world opened to LAN needs none of it); everywhere else they stay notes.
- **The way is asked in the overview** (section 2), no longer in section 4: what is missing depends on it (the
  EULA's line, Docker's memory), and in the order as written the key was in `.env` before the way was chosen.
  Both agents had asked early by themselves.
- **A world open at another port** had no mend in the skill or the guide. As the game behaves, an open world keeps
  its port, since the menu offers "Open to LAN" only before. The skill, Getting started, Worlds and servers and
  Troubleshooting now say to leave the world ("Save and Quit to Title") and to open it again with the port typed
  in. The skill also says not to point the agent at the random port: the box passes on the pool's and the test
  servers' ports and no other game port.
- **1.21.11 is not the game's newest version** (the launcher on this Mac holds 26.3 and 26.4 beside it), so the
  world a user cares about is mostly a newer version's, and loading it in 1.21.11 is what the game warns of. The
  skill and the guide now advise a new world made in 1.21.11 and say why, and that the launcher keeps several
  versions side by side. How that is set up in the launcher is not said: its screens were not read, and the skill
  tells the agent to give what it knows of them as its own memory.
- **The server's way was thinner than the world's** in the skill: the lines of its good start ("so the project's
  own server is started there", "pool server 1 is up"), who can join that server, the next time, and a first task
  without the game (the dashboard's Queue card) are added.
- **Smaller ones.** What a start leaves beside the image (`runs/`, `memory/`, `~/.cache/voxelborne/`). The one
  model call of a default start that no task asked for: the first agent says at its join that building is off,
  and its voice makes that a short call (`src/brain/cli.ts`, `Talker.announce`; read, and not in the four starts'
  traces, where building was on); Tasks and chat says it too. The red notes of a default start are three lines,
  and captured output has no colour. A provider that needs no key has an `info` line, not `ok`. A start that runs
  in the agent's session is said at the hand-over. One threshold for Docker's memory, the look's. Getting started
  names the EULA among what stays the user's with a coding agent.

Left as it is, on purpose: who runs `npm run up` when the user has no preference (both agents ran it themselves
the first time and said that it ends with their session), a figure for the budget (the guide gives no price; both
named a few dollars as a ceiling of their own), where a key is made and how a hidden `.env` is opened, and the
EULA rule beside the rule about an installer's licence, which one agent read as a contradiction and settled by the
EULA rule.

## Open

- **Tried at one port, on one system.** The four starts were on macOS at port 25566, through `--server 2` and the
  box. The default port 25565 with a world behind it is covered by unit tests only (the code does not tell a world
  from a server there). Nothing on Windows or Linux.
- **Not tried in a world**: a first start on a machine with no image, Docker with less memory than a server needs,
  a world left or closed while the agent plays (its connection ends, and a root agent whose bot lost its
  connection does not join again), the world opened again after the game was started anew, a night with mobs, a
  death, a task of hours, sub-agents and teams (how many players such a world takes was not read), building, the
  `vanilla` profile.
- **`npm run up` waits for no world.** With `MC_EULA=TRUE` in `.env` and the world not open yet, it starts the
  project's server at the port (a line says so), and that server holds the port until `npm run server:down`. A
  setup of before lan2 has that line in `.env`. A start that waits for a world, or a setting that names the way,
  is a round of its own.
- **The world's own difficulty and game rules** hold there and nothing reads them; the project's runs were made on
  easy.
- **What the pages say of the game** was checked in the 1.21.11 game in English and is held by no test. Not checked:
  what Allow Cheats gives a player who joins, the launcher's screens, whether the game pauses once it is open to
  LAN.
- **The skill was rehearsed by reading only.** No machine was set up with it, and the text as mended after the two
  rehearsals was not rehearsed again.
- **The look asks this machine at the port `.env` names.** With `MC_HOST` set to another machine, or a port outside
  the pool, its world line says what holds for the default and not what `npm run up` would do.
- **Seen beside the round and not its own**: the report of a command-line task to a player `cli` (another
  session took it up the same day as round own2), the listener warnings on the console, the dashboard address
  the agent's own console names, and the task given up because no player was within 64 blocks.
