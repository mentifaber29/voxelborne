# own2: no report and no code line for an owner who is not on the server

## 1. The case

Found while lan2's four starts were checked (2026-12-11), older than that round and none of its changes: every task
given at the command line ended with a report to a player named `cli`.

```text
agent_task_start   addedBy "cli"   goal "Obtain an iron pickaxe."
agent_task_end     finished
talk_voice         to "cli"   line "Done: Obtain an iron pickaxe - Got six cooked meals, ..."   1133 ms, 526 in, 143 out
talk_report_error  "ActionError: cli is not online"
```

`runs/2026-12-11_agent_Toby.jsonl` (the owner's singleplayer world opened to LAN, port 25566) and
`runs/2026-12-11_agent_Toby.jsonl` (pool server 1, two tasks, both so). A task taken in chat has none of it:
in `runs/2026-12-11_agent_Toby.jsonl` the report went to the player who gave the task, as it should.

Counted over the agents' traces in `runs/` (316 files): a task of `cli` came to an end that is reported (finished, given
up, a limit, an error) in 27 traces. Up to 2026-12-04, before own1: 22 ends, no report tried, no error. Since own1: 7
ends in five traces of 2026-12-11, and every one has the call of the voice and the error. One end costs one model call
(526 to 551 input tokens, 61 to 334 output, 0.8 to 2.5 s; the small model when `BRAIN_ROUTER_MODEL` names one, else the
task's own) and leaves one line that reads as a failure. Nothing arrives in the game.

**The same at a second place**, found by reading and shown with a fake body, in no trace of a run (no trace under
`runs/` has a board task of `cli`): a task put on a team's board from the command line (`--add --team`). The agent that
takes it says "Taken from the board: ... I do it." to whoever put it there, so to `cli`: one call of the voice, then
`talk_tool` with "error: could not say it: cli is not online". The owner's word on it, 2026-12-11: "Yes, fix it".

## 2. The cause

- The giver of a task is free text in the queue (`QueuedTask.addedBy`) and on the board (`BoardTask.for`): a player's
  name for a task taken in chat, an agent's name for a part, and for a task from outside the game whatever its sender
  calls itself: `cli` (the default of `--by`, `src/brain/cli.ts`: `--goal`, `--add`), `dashboard` (the dashboard's task
  form, `ControlHub.addTask`), `harness` (an eval run), `unknown` (nobody said).
- `TaskAgent` (`src/brain/agent.ts`) hands each reported end to `Talker.report` with that name, and `report` lets it
  through for an owner or a teammate. The board's claim goes to `Talker.sayCodeLine` when `speaksWith` says the name
  is an owner or a teammate.
- own1 made every player an owner when none is named: `ChatDesk.isOwner` is then true for every name that is no agent,
  and `speaksWith` for every name but the bot's own. For a line that was heard this is right, because a heard line
  comes from a player on the server (`listenToChat` in `src/body/talk.ts`). For a name out of the queue or off the
  board it is not: `cli` is no agent, so it passed for an owner. Before own1 `cli` was an owner only if somebody named
  it one.
- Since chat2 such a line is put into the agent's voice first (`Voice.phrase`, one short call) and whispered then. The
  whisper to a player who is not on the server throws `not_found` (`whisper` in `src/body/talk.ts`); the agent traces
  a report's as `talk_report_error`, and a code line's comes back as the say tool's error.

**An owner who has left** goes the same way, and did before own1 too: the voice is asked, then the whisper fails. The
round's test showed it before the change: for a report with owners named ("Ada is not online" out of `Talker.report`,
after the voice's call) and with every player an owner (two calls of the voice, the ack's and the report's, for a
player who left while the task's program ran); for an order's failure ("I could not get to you: ...") likewise.

## 3. The change

`src/brain/talk/talker.ts`, one rule at the two places where the agent's code says a line to a person outside a model's
answer and some time after they last spoke:

```ts
/** nobody to whisper to: a person who is not on the server now; never another agent, never a body that cannot tell */
private away(player: string): boolean {
  return !this.isAgent(player) && this.options.config.isOnline?.(player) === false;
}
```

- `Talker.report` (a task's end; a board task every member gave up): after the check for an owner or a teammate,
  `if (this.away(task.by)) return;`.
- `Talker.sayCodeLine` ("Taken from the board: ...", "I threw them to you: ...", "I could not ...: ..."): for such a
  person it returns "not said: `<name>` is not on the server" before anything is asked. The agent's three calls of it do
  not read what it returns.

For such a person nothing is asked of the voice, nothing is whispered and nothing is traced as failed.
`TalkConfig.isOnline` is the body's look at the server's player list (`BrainBody.isOnline`), the list `mc.whisper`
reads before it sends: a line is left out exactly where its whisper would have thrown. No model-facing text is changed,
and the lines' own words are as they were. `src/brain/agent.ts` is not touched.

What it covers:

- A task from the command line or the dashboard, whatever name its sender has (`cli`, `dashboard`, `unknown`, a free
  `--by`), with every player an owner: its end, and for a task on a team's board the line of the agent that takes it.
- An owner who has left when their task ends, named or not; and a player who has left when their order fails (a come
  or a follow that lost them, a give). It is the same line, and under own1's rule a player who left and `cli` cannot
  be told apart anyway: a name that is not on the server is all the code sees of either.

What stays as it was:

- An owner who is on the server: the same lines, in the agent's voice, whispered (the tests hold the ack and the report
  of a task taken in chat, and the claim's line and the report of a board task, with every player an owner).
- Another agent, on the server or not: a teammate, an agent of the process. Its line is the code's own, which costs no
  call; a whisper to one that is gone fails and is traced, as before (`talk_report_error`, the say's error). That says
  something of the team, so it stays.
- A body that cannot say who is on the server (no `isOnline`: the fake body of the unit tests): every line is tried, as
  before. The real body always can.
- An eval run's reports: its owners are named, and a scripted owner who is on the server when the task ends hears
  "Done: ..." as before (personality is off there, so no call was ever made; an owner who is away now gets no failed
  whisper and no error line).
- The acks (`Talker.tell`: "Got it", "Cancelled", "On my way to you."): they answer a line the player has just said.
- `Talker.announce` (sw1: the public line for a building task that is refused), which the command line's tasks get on
  purpose.

Where the end of such a task is read: `agent_task_end` in the trace, the console's "task ended: ..." line, `--list`,
and the facts of a chat turn (mem1: "tasks ended lately"), so an owner who comes back and asks is told.

Why the server's player list and not the name `cli`: `--by` is free text, the dashboard has a name of its own, and with
every player an owner nothing but being there tells a player from any other word. Why not in `ChatDesk.isOwner`: it
rules on every heard line, on tasks, orders and hits, where the speaker is on the server already; these two are where
a name comes out of the queue or off the board, or where time has passed since the player spoke.

## 4. Tests

`src/brain/talk/own2.test.ts` (11), on a fake body whose whisper throws for a player who is not there, as the real
one's does, and an agent with a profile, so that the voice is on.

The report:

- every player an owner, a task by `cli` and one by `dashboard`, through the agent: finished, no call of the voice,
  nothing said, no `talk_voice`, `talk_said` or `talk_report_error` in the trace, three model calls in all (the task's);
- every player an owner, a task taken in chat from Steve: the ack and the report whispered to him in the agent's voice,
  two calls of the voice, as before;
- the same with Steve gone while the task's program runs: the ack and nothing after it, one call;
- a named owner away: nothing; back on the server: the report in the voice; `cli` with owners named: nothing, as ever;
- a teammate: the code line with no call; gone, the whisper's error comes out of `report` as it did (owners named, and
  every player an owner).

The code lines:

- every player an owner, a task put on the team's board by `cli`, through an agent with a team: claimed, finished, no
  call of the voice for the claim or the end, nothing said, no `talk_tool`;
- the same by Steve, who is there: "Taken from the board: ..." and the report whispered to him in the voice, two calls;
- a teammate: the line as written with no call; gone, the say's error as before;
- an order's failure for a player who has left: "not said", no call; there: in the voice (owners named, and every
  player an owner).

And a body without `isOnline`: the report and a code line to `cli` are tried, as before the round.

Red before the changes: for the report four of its seven (`cli` and `dashboard`: one call of the voice each; the player
who left: two calls; the named owner who is away: the whisper's error); for the code lines two of the four new ones
(the board task of `cli`: one call; the order's failure: the say's error).

After them, on this Mac (2026-12-11):

- `npx tsx --test src/brain/talk/own2.test.ts`: 11 of 11.
- `npm run typecheck`: clean.
- `npm test`: 5,325 tests, 5,318 pass, 4 skipped, 3 fail. The three are the ones known red on this Mac, all in
  `src/supervisor/` and none of this round: `boxControl.test.ts` ("the state: up, partly, down; ..."),
  `programs.test.ts` ("the guard and taskkill: ...") and `supervisor.test.ts` ("stop and remake are refused while the
  lock is held ..."). With the report alone changed, before the code lines: 5,321 tests, 5,314 pass, the same three.
- By name once more after the last edits: `src/core/guide.test.ts`, `src/core/setupSkill.test.ts`, the thirteen test
  files of `src/brain/talk/`, `src/brain/team/team.test.ts`, `src/brain/sw1.test.ts`, `src/brain/agent.test.ts`: 160
  of 160.

No run with a model and no server: the change is the absence of a call and of a line, and the unit tests hold both
through the agent.

## 5. Open

- A report for an owner who is away is not kept for their return. They are told when they ask (the facts), not by
  themselves.
- Nothing in the trace says that a line was left out because its owner was away; before, the error line did. An
  order's failure is in `agent_order_end` all the same, a task's end in `agent_task_end`.
- A player who is really named `cli` or `dashboard` and is on the server gets the lines of the command line's tasks
  when every player is an owner.
- `TaskAgent.speaksWith` still says yes to every name when every player is an owner; the Talker holds the rule below
  it. The board's claim was not seen in a game: no team has been started with a task from the command line since own1.
