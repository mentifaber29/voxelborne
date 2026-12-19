# Round own1: with no owner named, every player is an owner

The owner, 2026-12-08:

> also, the brain owner mode should be such that by default he listens to everyone in the chat; only
> if one or more player names are specially entered there should he stay restricted to those. users
> mostly use it as singleplayer anyway, and it only works on offline servers anyway. [...] or does the
> agent somehow need an owner always for other reasons after all? otherwise he should be open and
> only listen to those if you specially restrict it manually with user names.

## What an owner is for

Read out of the code before the change, as the answer to the owner's question:

- Who may give tasks and orders (stop, come, give): `ChatDesk.isOwner`, `Talker.refusal`.
- Whom `mc.give` hands items to: owners and teammates only (`body.allowGiveTo`).
- Who gets the reports of a task's end, and whose words set the language of the chat lines.
- What a line costs: an owner's line is always answered by the model, a stranger's at most once a
  minute.
- What `BRAIN_LISTEN=auto` calls a foreign player: anyone online who is no owner and no agent.

None of these needs a *named* owner. Each only needs to tell a player from an agent.

## The change

`TalkConfig.everyone` (`src/brain/talk/desk.ts`): no owner is named, so every player is one.

- `isOwner(name)` is then `!isAgent(name)`: the bot itself, its teammates and the agents known by
  name are never owners, whatever they write.
- `hearsAllOwnerLines()` in `auto`: every line while at most one player is online with the agents;
  with a second one, only lines to the bot (its name, a whisper, a reply).
- `Talker`: the model is told "every player (no owner is named)" where the owners' names stood, and
  that another agent that is no teammate gets an answer at most.
- `TaskAgent`: `allowGiveTo(null)` (anyone), the same in the hive's give lists.
- `src/brain/cli.ts` sets it for `npm run agent` when `BRAIN_OWNERS` and `--owner` name nobody, and
  says so at the start. A town's other site managers (`BRAIN_TOWN_MANAGER_NAMES`) are known agents.
- Sub-agents: `Hive.agentNames()` (its members and the roots' known agents) is every sub-agent's
  list of known agents, in the hive's process and in a worker (the note `agents` over the channel,
  told before an agent starts there and when the list changes). Without it a sub-agent would have
  read its parent's or a sibling's line with its name in it as an owner's order.

An eval run does not set it: with no owner there is none, as before, and with one named only that
one. A process that never set it (a unit test) is as before.

## What it leaves

- An agent of another process that nobody named (a second `npm run agent` on the server without
  `--teammate`) is a player to this one, and so an owner. Name it as a teammate.
- There is no setting any more for "nobody may give it a task in chat" under `npm run agent`; a
  name in `BRAIN_OWNERS` that nobody has does that.
- The servers are in offline mode: a name is no proof of who types. With owners named a stranger
  can still join under an owner's name. Open or named, the game port is not to be opened to people
  one does not trust (AGENTS.md, section 9).

## Tests

- `src/brain/talk/own1.test.ts` (6): the desk's rules, `auto` with one and with two players, an
  agent's line is no owner's, an agent takes a task from any player, and refuses without the switch.
- `src/brain/spawn/workers.test.ts`: the agents' names reach a worker before its agent starts.
- `npm run typecheck` clean; `npm test` 4,819 tests, the four known failures (three Windows paths
  in `src/supervisor`, `lavaHandover10z` in the full run).

No run with a model.
