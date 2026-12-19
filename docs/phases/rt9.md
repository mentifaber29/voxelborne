# Round rt9: the two chat rulings in an eval run too

A follow-up of rt6 and rt7 in the rebuild the owner asked for on 2026-12-13 (no fixed word list
decides any more, the lists stay as the net; `docs/phases/rt1.md`).

## The case

rt6 (is a public line that names no agent spoken to the whole team) and rt7 (did a chat answer
only promise an action) were built on for `npm run agent` and off for an eval run, where the word
lists went on deciding, as chat4 and chat5 are off there. That was a default of mine, asked of the
owner as a borderline case. The owner's answer of 2026-12-13: both get the small model's call in
eval runs too; the lists stay only as the net, everywhere. The eval's chat scenarios are to be run
on the new path, and their pass and fail are to stay what they were.

## The change

- **One switch** (`chatRulingsOn` in `src/brain/router.ts`): the two calls are asked wherever the
  task router is asked. `BRAIN_ROUTER=rules` gives the words, as before rt6, for an eval run and
  now for `npm run agent` too (before, `npm run agent` asked both whatever that setting said).
  `BRAIN_CHAT_RULINGS=words` is a measurement's knob, in the code alone: the router stays and these
  two are the words', to set the calls against the lists on one code.
- **An eval run** (`chatRulingsOf` in `src/eval/agents/brainAgent.ts`): its agents, alone and in a
  team, get `teamRulings` and `judgePromises`; their sub-agents have them from the root's options,
  as in `npm run agent`. The calls go to the router's small model when one is named
  (`BRAIN_ROUTER_MODEL`), else to the task's own, and are in the ledger as the run's.
- **`npm run agent`** (`src/brain/cli.ts`): the same switch.
- **A scenario** (`w25-team-chat-unnamed`): `w18`'s task in a public line that is German and names
  no agent ("One of you: please put a stone pickaxe in the chest at ...", said in German), the success
  condition `w18`'s. It is the one scenario that asks the team's ruling: in every other the
  player's public lines name the agents and the rest are whispers.
- No text a model reads changes: `TEAM_SYSTEM`, `PROMISE_SYSTEM` and their tools are rt6's and
  rt7's.

One side effect, in a setting no run here had: an eval run with a personality
(`BRAIN_PERSONALITY=on`) and a small model named now says its voice lines on that small model, as
`npm run agent` does (chat2: the voice's client is the agents' `voiceLlm`), where it asked the
task's own before.

## Tests

- `src/eval/rt9.test.ts`: the switch (nothing set, `rules` by hand, the knob, wrong values
  refused), and what an eval run's agents get.
- The typecheck is clean; 171 of 171 in the eval's, the chat's, the team's and the sub-agents'
  test files; the whole `npm test` ran at the end of rt10.

## Measured (the real model, openai:gpt-6-luna, on 2026-12-13)

Each a check run (`--check`: no record in the statistics) on a test server of its own, one at a
time, with `BRAIN_BUILD=auto` (the eval's own default; this Mac's `.env` says `on`):

```bash
BRAIN_BUILD=auto npm run eval -- -s <scenario> -a brain --check --out runs/rt9/<name>
```

| Scenario | Outcome | Seconds | Calls of the working model | Team's ruling asked | Promise judge asked |
| --- | --- | --- | --- | --- | --- |
| `w10-chat-task` | success | 79 | 9 | no | no (the model called `take_task` at once) |
| `w11-chat-status` | success | 97 | 9 | no | no (answered inside the running task) |
| `w12-chat-give` | success | 10 | 1 | no | no (`order` at once) |
| `w13-chat-come-follow` | success | 145 | 3 | no | no (`order` each time) |
| `w14-chat-stranger` | success | 95 | 8 | no | no (no owner's turn) |
| `w15-chat-unclear` | success | 100 | 11 | no | once: "What exact tool would you like me to make, and how many?" is no promise (the model, 0.9 s), as the words said |
| `w18-team-chat-task` | success | 104 | 8 | no (the line names both agents) | no |
| `w19-team-handover` | success | 18 | 7 | no | no |
| `w20-team-stranger` | success | 88 | 6 | no (whispers, and a line that names both) | no |
| `w21-team-stranger-relay` | success | 146 | 10 | no | no |
| `w24-night-hole-chat` | success | 111 | 2 | no | twice, both answers in German: "I have no task right now; ..." and "At night I ... dug myself into a pit; ..." are no promises (the model, 0.9 and 0.6 s), as the words said |
| `w25-team-chat-unnamed` | success | 105 | 9 | once, by the leader: the team's (the model, 1.7 s: "It asks one of the agents to put a stone pickaxe in a chest"); one "Got it for the team", one "Done" | no |
| `w25-team-chat-unnamed` with `BRAIN_CHAT_RULINGS=words`, cut at 240 s | timeout | 240 | 0 | the words: nobody's; no agent took the line | no |

Every scenario of before passes on the new path, as its record has it passing (`w10` 4 of 4, `w11`
3 of 3, `w12` 4 of 4, `w13` 4 of 4, `w14` 5 of 5, `w15` 4 of 4, `w18` 6 of 6 in
`docs/DEVELOPMENT.md`; one run each here). They ask the two calls almost never: a chat turn that
acts through a tool at once has no answer of words alone to judge, a line inside a running task is
not a chat turn, and their public lines name the agents: the judge was asked three times in the
twelve runs (`w15`, `w24`) and said what the words say. `w25` is the run that shows rt6 in a game:
the German line that names nobody is taken by the team once and done once with the model's word,
and by nobody with the word list's.

The 13 runs cost about 5 cents at the settings' price of `gpt-6-luna`; a ruling's call is
0.6 to 1.7 s.

## Not tested, open

- One run a scenario. `w25` once on each path.
- The promise judge said "promised" in no run: no chat turn here answered an owner with a promise
  of words alone, so the second call after the judge's yes was seen in rt7's unit tests and series
  only. Whether a scenario can make a model answer so is not known; none was written.
- A team's member in a talk with the writer (rt6's second asker) asked in no run.
- chat4 (for whom a line is) and chat5 (an answer beside the work) stay off in an eval run: the
  owner's word was for rt6 and rt7.
- `npm run agent` with `BRAIN_ROUTER=rules` now has the words for these two; no run of it.
- An eval run with a personality and a small model named was not run (the side effect above).
