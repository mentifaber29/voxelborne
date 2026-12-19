# Round ag2: agents beside each other on a server are teammates

On main after `a97f5422`, in the shared checkout (only ag2's files and hunks are in its commit). Checked by unit tests and
three times in a game with the real model (section 5).

## 1. The case

ag1's game (`docs/phases/ag1.md`, section 5): Leo heard Emma's status line as an owner's ("Emma (owner): need a few logs,
back in a sec"). Each agent was its own process on pool server 3, Emma started beside Leo; with no owner named every
player is an owner, and an agent of another process that nobody named was a player. So the two could talk, but as each
other's owner: no brake on a chat between them (a teammate's line costs a call at most every 15 s, an owner's every time),
every status line of one an owner's line to the other (with `BRAIN_LISTEN=auto` every line is heard while one player is
online), a hit counted as a player's, and either could give the other tasks and orders.

## 2. The owner's word (2026-12-11)

"Agents beside each other are automatically teammates": as proposed, rather than leaving them each other's owners.

## 3. The change

- **The seats** (`src/server/agentSeats.ts`, new). Every agent process of `npm run agent` keeps a file beside the server's
  lock, `<lockDir>/server-<host>-<port>.agents/<pid>-<token>.json`: its agents, its sub-agents in the game and its status
  lines of the last minute (`said`: speaker, words as chat1 compares them, time; 60 at most), with pid, machine, process
  start and `seenAt` as a lock holder has. Written every 5 s (tmp file and rename) and read then; a file of a process that
  is gone on this machine, or 10 minutes old, is taken out by whoever reads it; one 30 s old no longer counts. Names are
  read as players' names only (16 letters, digits or `_`), 32 at most, the file at most the lock's size. `leave()` at the
  process's end and at its `exit`. `lock.ts`'s `holderState` takes the four fields it reads, so a seat is tested as a
  lock is (no behaviour change).
- **The process** (`src/brain/cli.ts`). It takes its seat after the lock (or the seat beside, ct3), tells the hive's
  sub-agents in the game, and prints "Agents beside on this server (ag2: ...)". With every player an owner the agents and
  sub-agents of the seats beside are known agents (`knownAgents`): never owners, never a player's hit. Every root agent
  gets `serverMates`: the world's board (the team's own when it has one) and the names of the seats beside.
- **The agent** (`src/brain/agent.ts`). The teammates are the team's own and the seats', read anew at each heartbeat
  (`syncMates`; the heartbeat runs with `serverMates` too). A change is told to the body (whom `mc.give` hands items to,
  the "some wood" rule's teammates) and written as `agent_mates` (the console: "teammates now: ...; joined the server:
  ...; left it: ..."). The `team` is the board and those mates while there is one, null for an agent alone on its server:
  its contexts then have no team section, as before. `postTeamTask` and `shareTask` are given with `serverMates` too.
- **The hive** (`src/brain/spawn/hive.ts`). A sub-agent does not inherit `serverMates`: the seats' agents are the root's
  teammates, not its sub-agents'. A root's `allowGiveTo` goes through the member's watch, so the agent's list (owners and
  teammates) keeps the root's family beside it (`giveList`); without it a teammate who joined took the root's sub-agents
  off the list where owners are named.
- **The desk** (`src/brain/talk/desk.ts`). `TalkConfig.teammates` may be a function, asked at each line; the patterns are
  made anew when the list changed.
- **Status lines across processes** (`src/brain/talk/chatLine.ts`). A status line is noted before it is said, and the
  note writes the seat at once (`chatLinesElsewhere`'s `said`); a line heard is a status line when this process said it
  or a seat beside says so, read anew at the hearing (`AgentSeats.saidAt`). Each counts once for each agent that hears it
  (`isChatLine`'s `hearer`): in the second game Emma's status line was her question and her program asked it again in the
  same words two seconds later, and Leo took both for the status line.
- **A line to a teammate is a whisper** (`src/brain/talk/talker.ts`). The `say` tool to a teammate whispers, whatever the
  model asked: a teammate's public line names nobody to the other (5d: teammates talk in whispers, and "a line naming
  another member only is not for this agent, even in a conversation"), so in the first game Emma never heard Leo's public
  answer. This holds for a team of one process too (5d), where a model asked for public chat before. The tool's result
  says "(whisper)"; the tool's schema and the request snapshot are unchanged.

An eval run has no seat: its agents are as before.

## 4. Tests and checks

- `src/server/agentSeats.test.ts` (5): two processes see each other's agents and not their own; the sub-agents read anew;
  a gone or stale entry; malformed names and files; the status lines read at the hearing, by speaker and words, a minute.
- `src/brain/team/besideAg2.test.ts` (4): the desk reads its teammates at each line (an owner before, a teammate after,
  a player again when gone); a `TaskAgent` with `serverMates` (no team alone, `agent_mates`, the give list, the board's
  heartbeat, the chat turn's teammate lines, `say` to a teammate a whisper though the model asked for public chat); a
  hive root and its sub-agent (the give lists `Ada, Alex_s1, Emma` and `Ada, Alex`; with the watch's `allowGiveTo` taken
  back out the root's list was `Ada, Emma`); a status line of another process said to nobody, once for each hearer, and
  the same words again a question.
- `src/brain/talk/chatLine.test.ts`: the once for each hearer.
- `npm run typecheck` clean. The chat, team, spawn and lock tests by name (`team`, `talk`, `own1`, `own2`, `listen`,
  `chatLine`, `beside`, `hits`, `addressee`, `spawn`, `workers`, `lock`, `agentSeats`, `besideAg2`): 185 of 185.
  `src/core/guide.test.ts` and `setupSkill.test.ts`: 18 of 18. `npm test`: see section 7.

## 5. In the game (the owner's word of 2026-12-11: "no, rework it so ...")

As in ag1: a second supervisor of the round's code on 8781 (its own directory in the session's scratchpad; the owner's on
8780 untouched), pool server 3 (its world of 2026-12-04) started from its Servers tab, each agent launched from the
Control page with the box's image built from the checkout, gpt-6-luna.

1. Seats and status lines only (the first build): Leo with no goal printed "none now"; Emma beside with "Collect 3 logs."
   printed "Leo", and Leo "teammates now: Emma; joined the server: Emma". Emma's task finished at once (logs in hand).
   Then `--add "Ask Leo in chat whether he carries a crafting table, wait for his answer, then finish." --bot Emma`:
   her status line "gonna ask leo a quick question" was heard by Leo as a teammate's line naming him and answered
   publicly ("no crafting table on me, just dirt ...") before her question; her question (a program's `mc.chat`) fell in
   his 15 s and was not answered; his public answer named nobody to her, and she waited in 60 s programs until stopped
   (13 model calls; her task cancelled by hand).
2. With the seats' status lines and the whisper: Emma said the question as her plan's status line and her program said
   the same words two seconds later; Leo took both for the status line and said nothing. She waited into the night, fled
   creepers, skeletons and drowned into water and died there; stopped (25 calls, 678k of 721k input tokens cached), her
   task cancelled.
3. With the once for each hearer: Emma's status line "gonna ask leo about a crafting table real quick" (Leo: no owner,
   not addressed, no call; Emma was known as an agent before the heartbeat made her a teammate), her question "leo, do
   you carry a crafting table?" (teammate, addressed, one call of Leo's), his answer as a whisper though his model asked
   for public chat ("nope, just carrying seven dirt ..."), her thanks back in a whisper (Leo: within his 15 s, no call),
   her task finished 9 s after it began. Emma 6 calls, Leo 1. Both stopped from Running; the seats' directory gone with
   the last of them, Leo's "teammates now: none; left it: Emma" when she had gone.

Afterwards server 3 stopped from its Servers tab (its world stays), the round's six run containers removed, the second
supervisor ended, no task of Emma's or Leo's open in the world's queues. Both agents' logs had a
`MaxListenersExceededWarning` (25 `death` and `physicsTick` listeners on the bot): not looked into, not this round's.

## 6. Open points

- A task that began while its agent was alone learns of a teammate who joined only from the lines it hears, labelled
  so: the team's section and tools of a context are chosen at its start.
- A joiner is known as an agent within the seat's 5 s and as a teammate within about ten (the heartbeat's 5 s after).
- With owners named, the sub-agents of the processes beside are players (only the seats' agents are teammates).
- A seat is looked into only on the machine that wrote it, as a lock is: an agent of another machine on the server stays
  a player. Not tried: three or more processes, sub-agents of one beside another, a town's site managers (the first now
  has the others as teammates, as they had it), a board task taken by an agent beside.
- The dashboard shows no board for such a team, and each process lists its own agents only.
- The same words said again within the minute after a status line are words of their own, whoever says them; a line
  noted whose saying failed would make the next line of those words a status line.

## 7. `npm test`

5,561 tests, 5,554 pass, 3 fail: the three supervisor tests that fail on this Mac before the round too (they expect
Windows paths: "stop and remake are refused while the lock is held ...", "the guard and taskkill ...", "the state: up,
partly, down ..."). `lavaHandover10z.test.ts`, which failed once under load in a run before, passed.

## 8. An eval of a team in one process

The whisper to a teammate holds for a team of one process too, so `w19-team-handover` ran once (the owner's go of
2026-12-11; test server 2, a new world of the tests' seed, removed afterwards): success after 56 s, 7 model calls, no
death (`runs/2026-12-11_w19-team-handover_brain`). EvalBot_2 asked its teammate for the iron in a whisper (its
model asked for one itself, so the forced whisper was not needed), EvalBot's one chat call gave the order `give`, its ack
went back as a whisper and was a note, no call. No seat: an eval run takes none.
