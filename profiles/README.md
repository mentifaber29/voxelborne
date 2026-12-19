# Profiles

Who an agent is, by its name: `<Name>.md` here is the profile of every agent of that name that has
none of its own. An owner's own words win: what stands in the agent's `profile.md` in the memory
directory (`memory/<world>/agents/<Name>/profile.md`, one per world) is used instead, and this file only
when that one is empty. An agent whose name has no file here gets `_default.md`, with `{name}` as
its name.

The text below the title goes into every context of the agent, at most 2000 characters. It is
model-facing text: it changes how the agent writes in chat and may change what it does.

Every agent has a profile where `BRAIN_PERSONALITY` is on, which it is for `npm run agent` unless
set to `off`. An eval run has none, whatever its bots are called: it measures the plain agent, and
a profile in every context would be a change of every measured run. `BRAIN_PERSONALITY=on` gives
an eval run its profiles (with `EVAL_BOT_USERNAME` and `BRAIN_PROFILES_DIR` for the names and the
files, and `BRAIN_CHAT=on` to see them in chat).

A profile says who the agent is and how it writes, not in which language: an agent answers a player
in the language that player wrote in, and its status lines follow its owner's latest words. That
rule is the code's (`src/brain/talk/voice.ts`), and it stands after the profile.

The names are a root agent `MrBob`, the sub-agents' default names of `npm run agent`
(`DEFAULT_AGENT_NAMES` in `src/brain/spawn/settings.ts`; a test keeps that list and these files the
same) and `Toby`. Without `BRAIN_AGENT_NAMES` set, the sub-agents of `npm run agent` are the people
of that list. `Toby` is the agent of `npm run agent` when no `--bot` and no `MC_USERNAME` names
another (`DEFAULT_BOT_NAME` beside the list). `Dieter` was that agent before; he is the last
of the sub-agents' names since. `BRAIN_PROFILES_DIR` names another directory.
