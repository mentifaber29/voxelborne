# Round chat2: every chat line in the agent's voice and in the language it is spoken to in

The owner, 2026-12-07:

> Every chat message of the agent carries his personality (tone, style), the Talker's answers and
> the status lines too. He always answers in the language he was spoken to in. As far as possible
> without hard-coded lines [...] CODE_LINE in desk.ts recognises these lines from teammates as
> information; that has to keep working.

and, on the plan:

> actually all agents should always work with personality and with answering in the language, so
> that that's the default, only for my evals it should be switched off then so that i see the
> behaviour there neutrally without the personality's influence and it stays comparable

## 1. What there was

The agent wrote into the chat on three ways, and one of them used its profile:

1. **Status lines** (chat1, `chatLine.ts`): the `chat` field's description gave "I am looking
   around." and "I am looking for 5 gold." as examples, and the model wrote those whatever its
   profile said. The language followed the owner's latest words; the profiles said "Always write
   English".
2. **Lines the code writes** (`talker.ts`, `agent.ts`; the list is `CODE_LINE` in `desk.ts`): "Got
   it: ...", "Done: ...", "On my way to you." and the rest, fixed English text.
3. **Answers with `say`**: in a task's context the profile stands in the memory digest; a chat turn
   (`Talker.turnFor`), which is what a player sees most, got the system prompt, the line and the
   facts, and no profile.

Whether an agent had a profile at all was a matter of its name: a file `profiles/<Name>.md`, or its
owner's `profile.md`. `EvalBot` and `<root>_s<n>` have no file, so an eval run had none, by its
names and not by a switch; `--bot Alex` had none either.

## 2. What was built

- **A switch**, `BRAIN_PERSONALITY=on|off` (`src/brain/personality.ts`): the process's setting,
  read with on as the fallback by `npm run agent` and a team's worker processes, with off by an
  eval run (`setUp` in `src/eval/agents/brainAgent.ts`). Off, `MemoryStore.profile()` gives ""
  whatever the name and the files say. On, an agent without a profile of its own or its name's gets
  `profiles/_default.md` with `{name}` as its name. A process that never read the setting (a unit
  test, a series file) is as before: a profile by file or name, no default.
- **Everything else hangs on "the agent has a profile"**, so with the setting off every text the
  model reads is as before, word for word:
  - a chat turn's message gets the profile and the language rule (`talkVoice` in
    `src/brain/talk/voice.ts`) between the new lines and the facts; the system prompt and the
    talking tools stay, so the request snapshot and the prompt's budget are untouched;
  - a task's "Players spoke while you worked" message gets one line (`taskVoice`): answer in the
    profile's voice and the speaker's language;
  - the `chat` field's description asks for the profile's way of writing and leaves the examples of
    a report out (`fieldDescription(kind, words, voice)`); the language still follows the owner;
  - a line the code writes for a person goes through `Voice.phrase`: one short model call (system
    `VOICE_SYSTEM`, one tool `say_line`) with the profile, the code's line and the player's latest
    words; the client is `TaskAgentOptions.voiceLlm`, which the CLI and the worker process set to
    the router's small model when `BRAIN_ROUTER_MODEL` names one, else the working model. The
    code's own line is said when the call fails, takes longer than 6 s, gives no line, or the
    budget is spent.
- **`CODE_LINE` is untouched.** A code line for another agent (a teammate, an agent of the process)
  is said as written and costs no call: every one of these lines is a whisper to one player, so an
  agent never reads a line that was put into a voice for a person.
- **The profiles** lost "Always write English, whatever language others use." (all twelve): the
  language is the code's rule, said after the profile.

## 3. Checked

- `npm run typecheck`: clean.
- `npm test`: 4808 tests, 5 failed. Three fail on the line before this round too
  (`src/supervisor/boxControl.test.ts`, `supervisor.test.ts`, `programs.test.ts`: Windows paths on
  macOS); two of `src/body` (`vines19f5`, `lavaHandover10z`) failed in the full run and pass alone
  (10 of 10, 2 of 2).
- `src/brain/talk/voice.test.ts` (12 tests): the setting; which profile; no profile names a
  language; the field's text without a profile pinned word for word; a chat turn, an ack and a
  report with and without a profile; a failing, late and empty voice call; a teammate's and a
  sub-agent's line as written with no call; the small model's client.

## 4. Open

- **No run with a real model yet.** The texts are model-facing; a short run with a profile and an
  owner writing German is to be looked at.
- **A promise without an action**: the Talker gives an owner's line a second call when the model's
  words promise something and it called no tool (`PROMISE` in `talker.ts`). The pattern knows
  English words ("I'll", "on my way"); an answer in another language or in a profile's casual
  English ("on it") is not seen as a promise. Not changed here: no case from a run yet.
- **An ack is later**: with a profile "Got it" and "On my way" are said after the voice's call (a
  second or two on a small model), and may come after a `say` of the same answer.
- **A personality run of an eval** needs `BRAIN_PERSONALITY=on` now, beside `EVAL_BOT_USERNAME`,
  `BRAIN_PROFILES_DIR` and `BRAIN_CHAT=on`. The scenarios that wait for "Got it" and "Done"
  (`w10-chat-task`, `w15-chat-unclear`, `w18-team-chat-task`) fail by their checks in such a run:
  the lines are the agent's own.
- An eval run's voice calls go to the working model: the router's small client is not handed to an
  eval's agents.
