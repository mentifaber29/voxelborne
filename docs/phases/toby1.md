# toby1: the agent nobody named is Toby; Dieter stays a profile and a sub-agent's name

2026-12-10. The owner: "rename my default character from Dieter to Toby after all. dieter can stay as a personality
and for subagents, but Toby should become the default; his personality is still german and the same in manner too,
but a bit younger, about 30. change that in all places where needed and add the new personality".

## The case

- The name of the agent of `npm run agent` that neither `--bot` nor `MC_USERNAME` names was one literal in
  `src/brain/cli.ts` (`|| "Dieter"`). `.env.example` set the same name (`MC_USERNAME=Dieter`), and seven places
  told it to a reader: the README's Quick start, the guide's Getting started, Settings and Troubleshooting, the
  setup skill, the profiles' README and the settings table of `AGENTS.md`. Nothing held them to the code but
  doc2's one line for the skill, and that line compared the skill with `.env.example`, not with the code.
- The sub-agents' default names (`DEFAULT_AGENT_NAMES`) are the names with a profile without the two that
  are roots, MrBob and Dieter: two players of one name cannot be in the game.
- An eval run names its bots itself (`EVAL_BOT_USERNAME`, the scenario): no default of Dieter is there.
- Everything else that says "Dieter" in the code is history or a fixture: comments and tests that cite his
  runs and deaths (`digOut.ts`, `reactionLoop.ts`, `wallHold.ts`, `sitesFile.ts`, ...), and tests that use the
  name for an agent with a profile (`voice.test.ts`, `addressee.test.ts`, `site3.test.ts`, `site5.test.ts`).
  They tell what happened or need a name; none is the default.

## The change

- **The default** is `DEFAULT_BOT_NAME = "Toby"` in `src/brain/spawn/settings.ts`, beside the sub-agents' names,
  and `src/brain/cli.ts` reads it.
- **The profile**, `profiles/Toby.md`: Dieter's text with "of about thirty" where Dieter has "and years of
  experience" (486 characters; the bound is 600). German by what he is, as Dieter: no profile sets a language
  (chat2), and chat3 found that the word in the profile is what kept Dieter to his owner's German.
- **Dieter** keeps `profiles/Dieter.md` unchanged and is the last of `DEFAULT_AGENT_NAMES` now, the eleventh.
- **What tells a user**: `MC_USERNAME=Toby` in `.env.example` and Dieter in its list of the sub-agents' names;
  the README, Getting started, Settings, Troubleshooting (`/msg Toby ...`), the setup skill, the profiles'
  README and the table in `AGENTS.md`.
- **Tests.** `src/core/guide.test.ts` has a test that names those places and holds each to `DEFAULT_BOT_NAME`;
  doc2's line for the skill reads the code's name too. `src/brain/spawn/spawn.test.ts` (the defaults' test):
  the default agent has a profile of its own and is no sub-agent's name, the ten names of before are the
  first ten in their order, Dieter is the last and his profile is as it was, the profile files are exactly
  the sub-agents' names, the default agent and MrBob, and none is cut at the bound.
- **`AGENTS.md`**, section 11: a bullet on what the name of the agent nobody named hangs on, for the next
  time it changes.
- **The owner's own `.env`** named the bot too (`MC_USERNAME=Dieter`, the template's line of before), and a
  setting there wins over the code. That one line was changed to `Toby` by its exact text; nothing else of
  the file was read or changed.

## Decided on the way

- **Dieter last in the list, not first.** `npm run agent` has five agents at once, so a default team shows
  the first four names. Dieter first would have changed who every team's first sub-agent is, which nobody
  asked for; "can ... stay" asks that he stays available. Where an owner's `.env` still names Dieter as
  the root, the list's Dieter is passed over, as every root's name is (`pickName` in `hive.ts`).
- **The profile differs by the age alone.** "the same in manner": the sentences on how he plans and how
  he writes are Dieter's, word for word.
- **Nothing of Dieter's in a world was moved.** In the owner's current world Dieter has his notes
  (`agents/Dieter/knowledge.md`), a journal, plans and a queue with two open tasks (one marked running, one
  waiting), and the server has his player with its inventory and place. Toby is another player there and
  starts with the world's shared memory only (places, chests, sites, the helpers). Whether any of it goes
  over to Toby is the owner's to say.
- **Records and comments keep "Dieter"** where they tell what he did.

## Checked

- `npm run typecheck`: clean.
- The four touched test files (`guide.test.ts`, `setupSkill.test.ts`, `voice.test.ts`, `spawn.test.ts`): 80
  of 80.
- The tests fail when they should: with the code's default set back to Dieter and everything else left,
  three tests fail, one in each of `guide.test.ts`, `setupSkill.test.ts` and `spawn.test.ts`. The file was put
  back and compared by checksum.
- `npm test`: 5,291 tests, 5,283 pass, 4 skipped, 4 fail: the supervisor's three known ones on macOS and
  `lavaHandover10z`, the timing test that fails inside the whole run, as in doc2's runs. None names anything
  of this round.
- `npm run build` in `guide/`: passes.
- Not run: a server test, an eval, `pytest`. No agent was started as Toby, and **the profile was not tried
  with a model**.

## Open

- **Toby's voice is unmeasured.** A profile is model-facing text. What the model writes as Toby, and whether
  "of about thirty" changes anything against Dieter's lines, is seen only in a chat with a model, which costs
  money and waits for the owner's go.
- **A setup that exists stays Dieter.** A user's `.env` copied from the template before this round has
  `MC_USERNAME=Dieter`, and that wins. Nothing tells them; they change the line when they want Toby.
- **A world Dieter played in.** Toby joins as a new player there: no inventory, the world's spawn, no notes
  of his own, an empty queue. Dieter's open tasks stay in his queue. Nothing renames an agent in a world.
- **Two voices alike.** A team of Toby with eleven or more sub-agents has Dieter in it, and the two profiles
  differ by one clause.
