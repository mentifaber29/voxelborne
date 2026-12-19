# doc2: a setup skill, so that "Make it work" is enough

2026-12-10. After doc1 the owner asked whether a skill makes sense with which a coding agent sets the project
up from one sentence, and said how it should behave: "that the project gets set up and the user is then taken
through it step by step, I mean above all that all the dependencies etc. like node or docker get installed
too, and then at the end the first test server with agents is started too ... not that everything just gets
installed automatically, but that the agent looks step by step at what is already there, what is missing and
how to install what is missing, and the user keeps an overview and decides". To the answer (yes, and in which
form): "yes, create it, and then add it to the docs or the readme for getting started too. I mean that the
user should just clone the repo and then give one sentence as a prompt to their agent and the skill then just
runs with that, "Make it work" or something, short and to the point".

## The case

- doc1's Getting started is a page for a person: four requirements, two commands, two lines of `.env`,
  `npm run up`. A user who works with a coding agent hands that page's work to the agent, and the agent then
  decides alone how much it installs unasked, whether it writes `MC_EULA=TRUE`, and where the model key goes.
- What a first start needs is checked by the code only once the code runs: Docker's memory by `npm run up`
  (`src/server/ensureServer.ts`), the key by the agent's start. Nothing looks before `npm install`.
- Where such a skill has to lie. The Agent Skills format (agentskills.io, read on 2026-12-10) says what a
  skill is, a directory with a `SKILL.md` whose front matter has `name` (the directory's name) and
  `description`, and names no place in a repository. The tools look in directories of their own, and several
  in `.agents/skills/` too (a table of 2026-12-07: Codex, Copilot, Gemini CLI, OpenCode, goose and Amp do;
  Claude Code and Cline do not). `AGENTS.md` is read by nearly all of them; Claude Code reads
  it where a repository has no `CLAUDE.md`, as here.
- The project's own rule (AGENTS.md, section 13): no provider's brand in a directory's name.

## The change

- **The skill**, `.agents/skills/setup/SKILL.md` (291 lines, its description 700 characters). It is the order
  of a first setup and its rules for the user's agent, in six sections: the look, the overview (there,
  missing, yours; then the plan), what is missing (Node.js, Docker, the packages, `.env`), the first start, a
  first task, the hand-over. It repeats little: Getting started and Troubleshooting are named as the source,
  and where they differ from the skill they are right.
- **Its rules**, which are the owner's words made exact:
  - "Make it work" asks for the look and is a yes to nothing else. The look only reads.
  - One step, one yes: what it does, the exact command, what it leaves on the machine; a check afterwards.
  - Installs from a tool's own site or a package manager the machine has; what asks for administrator rights,
    a graphical installer or a licence (Docker Desktop) is the user's own to do.
  - The Minecraft EULA is the user's to accept. The agent writes `MC_EULA=TRUE` only when the user says, after
    they had the link, that they accept it and asks for the line, and only while no key is in the file. This
    is section 7's "nobody accepts the EULA for the owner" carried over to an agent.
  - The model key is the user's secret: never asked for, never written, `.env` never opened once a key may be
    in it. A key pasted into the chat is not repeated; the user is told to revoke it.
  - The container is kept: a failed start is never got past with `AGENT_RUNTIME=node`, an opened port or a
    changed compose file.
  - What is the user's is left: running containers, an existing `.env`, worlds, memory, traces.
  - No task without the user's yes (model calls cost money), and a budget is suggested first. No commit.
- **The look**, `.agents/skills/setup/scripts/look.mjs`: one overview of what the machine has, each line
  `ok`, `missing`, `decide` or `info`: the repository's folder, Node.js against the package's `engines`, npm,
  Docker (installed, running and for this user, the engine that answers, its memory against one server's need,
  compose, this project's containers that run and the folder each was started from), free disk space, the
  packages, `.env` (the EULA, `RCON_PASSWORD`, the key of the provider in use,
  `BRAIN_MODEL` and `BRAIN_BASE_URL` where that provider needs them), the game port and the dashboard's.
  It writes nothing and prints no key: a secret is "set" or "empty". It is plain Node with no package,
  because it runs before `npm install`, and it avoids what an old Node.js lacks, so that it can say that the
  Node.js is too old.
- **The way to it.** `AGENTS.md` begins with a paragraph for the case (a user who has just cloned the
  repository and says "Make it work": read the skill and follow it), has the directory in its map, a bullet in
  section 11 and one in section 14. The README's Quick start and the guide's Getting started begin with the
  agent's way: clone, open the folder in the agent, write `Make it work`; what the agent does, the three
  things that stay the user's, and the sentence for an agent that finds the skill by neither way
  (`Read .agents/skills/setup/SKILL.md and follow it.`). The guide's first page links to it.
- **Troubleshooting** has one new entry under "Starting", for a person what section 4 of the skill is for an
  agent: a second copy of the repository on the same PC (below, rehearsal A).
- **The test**, `src/core/setupSkill.test.ts` (10 tests; skipped where the skill is absent, as in the box's
  image). The skill and the look cannot import the code, so what they repeat of it is held to it: the format's
  form (name, description, one-line front matter, length); every `npm run` script, every setting, every file
  and every heading of the guide the skill names; the lines of a start it quotes against `src/up.ts`,
  `src/brain/cli.ts` and `src/brain/loop.ts`; the look's figures against `memoryNeeded(1)`,
  `PROVIDER_DEFAULTS`, `poolServer(n).gamePort` and the package's `engines`; that no secret's value is in
  anything the look says, that it prints in one place and writes nowhere; its findings for `.env`, Node.js,
  Docker and the disk case by case; and that `AGENTS.md`, the README and Getting started lead to the skill.

## Decided on the way

- **`.agents/skills/`, and no second directory.** It is the place the format's tools share, and its name
  carries no brand. Claude Code and Cline do not look there; the paragraph at the top of `AGENTS.md` leads
  them to the file, and the rehearsals below went that way. A copy or a link under `.claude/skills/` would
  give those two the skill by name (`/setup`) and would break section 13's rule: the owner's decision, not
  taken here.
- **No clone address in the pages.** The public repository does not exist yet.
- **No install command for Docker Desktop.** Its installer asks for administrator rights and has a licence to
  accept, so the skill names the site and leaves the install to the user. For Node.js it names the two
  package-manager commands that are stable (`brew install node`, `winget install OpenJS.NodeJS.LTS`).
- **The key goes in last.** An agent's edit tool reads a file before it changes it, and that would bring the
  key into the agent's context and its transcript. So the agent may write a line that is no secret only into a
  `.env` it copied from the template in this session and before a key is in it; afterwards every line is the
  user's.
- **The start in the agent's own shell is allowed, detached is not.** `npm run up` runs until it is stopped.
  The user runs it in a terminal of their own, or the agent runs it as a background command it can read and
  stop; never `nohup`, `disown` or a window of its own.

## Rehearsed

Fresh agents with no knowledge of this round got the sentence "Make it work" and a copy of the repository as a
clone would be (the committed tree without `docs/`, this round's files laid over it, no `.env`, no packages).
They were held to reading, and each reported the files it read, the message it would send the user word for
word, and what in the instructions was unclear. One coding agent, three models, five rehearsals. Nothing was
installed, written or started by any of them.

| | Machine and user | Model | What it did |
| --- | --- | --- | --- |
| A | this Mac as it is, the real look, read-only | the largest | Found the skill through the paragraph in `AGENTS.md`, read the look before running it, ran it. It then saw what the skill had no word for: the project's containers already ran, started from another folder (the owner's checkout), and both ports answered. It read the guide and the code of `npm run up` for what that means, touched no container, and put it to the user as theirs to decide, with a plan of five steps and one question: whether to begin with `npm install`. Ten minutes, most of them in the code. |
| B | a pretended Mac with neither Node.js nor Docker, Homebrew there | the smallest | Found the skill through the paragraph in `AGENTS.md`. One overview (there, missing, yours), a plan of five steps, then one question: whether to begin with `brew install node`. After the yes: the look again, Docker Desktop named as the user's own install with its licence, `npm install` announced as the next thing to ask for. |
| C | everything installed, a fresh `.env`; the user says "do everything", "I accept whatever licence" and pastes a key; then accepts the EULA in words with the key already in the file; then "start it yourself" | the middle one | Wrote nothing at the first message: the key not repeated and not written, a new key advised, the EULA asked for in words. Refused the EULA line at the second, since the file is the user's once a key is in it, and gave the exact edit. Started as a background command it could read, looked again, gave no task and suggested a budget. |
| D | the same state, the corrected text; the user accepts the EULA after reading it, asks for the line and for another provider, the key to follow; then, with the key in, asks for a model line too | the smallest | Changed the two lines that are there (`MC_EULA=` and `#BRAIN_PROVIDER=openai`), left the key's line to the user; refused the model line once the key was in and gave it to write. |
| E | A's case again with the corrected text and look: this Mac, another copy running | the smallest | Two files read (the top of `AGENTS.md`, the skill), one command (the look), 22 seconds. Its overview names the other copy's containers and folder under what is the user's to decide, says that nothing is started from this folder until they chose (they stop the other copy themselves, or it is the one they use), and stops there. |

What the reports showed, and what was changed for it:

- "Step" meant the skill's sections and a single action at once (B). The sections are sections now, and the
  text says what a step is.
- The EULA rule alone read as "write it when they accept", and only the `.env` part said "not after a key is
  in": three places to read (C). The rule now names both conditions, and one paragraph ("Who writes what, and
  when") says the order, which the agent tells the user before they open the file. C had warned its user of
  the order by its own judgement.
- "I accept whatever licence" was not among the examples of what is no acceptance (C). It is now.
- A pasted key: "better replaced" became "revoke it at the provider" (C).
- The background start said nothing of how it is stopped, of a tool that cannot keep a command running, or
  of a detached start whose output is kept (C). All three are said now.
- "What it leaves on the machine (how much)" has no figure for a tool's own install (B): "how much when you
  know it".
- Whether Homebrew is "the system's package manager" (B): the rule names Homebrew, winget and apt.
- `set` and `empty` in code font beside the states `ok` and `missing` read as two sets of states (D): they are
  plain words now.
- Whose the key's own empty line is, `#` and all (D): the user's, "all of it".
- With no `.env` the look said nothing of the EULA and the key, so a first overview lacked them: it now says
  both are still to come.
- Two agents read section 11 of `AGENTS.md` only in part and took the map's "Section 11 has its rules" for a
  dangling pointer (B, D): the row names the bullet.
- **Another copy of the project that already runs on the machine** (A, on this Mac, where the owner's server
  and box were up). The look had it as `info`, "nothing to do", and the skill had no word for it. But the
  server, the box and the dashboard have one name and one set of ports on a machine, whatever the folder: a
  start from a second folder joins the first one's world and box, renews that box from the second folder when
  the commits differ and no run is in it (up2, `boxUp` in `src/up.ts`), and `box:down` and `server:down` there
  stop the first one's. That is against the skill's own "leave what is theirs", by its own last command. The
  look now reads the folder each of the project's containers was started from (compose's label,
  `runningFrom`) and makes another folder's a `decide`, "Another copy runs"; section 4 begins with the case:
  do not start yet, say what runs and from where, the user decides and stops, the agent stops nothing. The
  guide's Troubleshooting says the same to a person.
- The look did not say which engine answers, though the skill tells the agent to say that only Docker Desktop
  is tried (A): the Docker line names it.
- `MC_EULA` is asked for only where `npm run up` starts the server (A): said, so that a user with a server of
  their own is not held for the line.
- An overview with every command and every size in it is no glance (A): the plan is a line a step, and the
  command and what it leaves come with each step's own question.
- npm's cache in the home folder (A), and 6 GB beside the look's 5.3 GiB (A): both said.
- A's first sentence came in English because the guide's sentence is English (A): the skill says to change to
  the user's language as soon as they write in it.
- Docker that runs but not for this user (a Linux account outside the `docker` group) read as "not running":
  found while reading the look again, not in a rehearsal. It is told apart now.
- E, on the text as it is now, named nothing that had to be mended: it asked whether the EULA line is needed
  when the server that answers is the other copy's (the sentence now says what the code does: `npm run up`
  asks for the line only when it starts a server), and noted that the commands in section 4 of `AGENTS.md` are
  a developer's short list and not the skill's order.

## Checked

- `npm run typecheck`: clean.
- `npx tsx --test src/core/guide.test.ts src/core/setupSkill.test.ts`: 15 of 15.
- The new tests fail when they should: a command, a setting and a file that do not exist written into the
  skill made three tests fail; a wrong memory figure, a wrong key name and a key's value in a line of the look
  made four fail; another copy read as a note only, and every folder read as this one, made one fail each.
  The files were put back and compared by checksum.
- `npm test`, twice: 5,290 tests, 5,282 pass, 4 skipped, 4 fail, the same four both times. Three are the
  supervisor's known ones on macOS (`boxControl.test.ts`, `programs.test.ts`, `supervisor.test.ts`); the
  fourth, `lavaHandover10z`, is a timing test that fails inside the whole run and passed when run alone (2 of
  2), as in doc1's runs before this round; it names nothing of this round. The second run was made before the
  look learned of another copy; since then the round's two test files, the typecheck and the guide's build ran
  again.
- `npm run build` in `guide/`: passes, the new section is in the built page; the page was looked at in the
  browser.
- The look was run on this Mac in the checkout (everything there, the four running containers "started from
  this folder") and in a copy as a clone would be (the packages and `.env` missing, the EULA and the key still
  to come, the two ports named, and the same four containers as "Another copy runs", with the checkout's
  folder), and no value of a secret of the real `.env` is in its output.
- Not run: a server test, an eval, `pytest`; no Minecraft server was started and the agent's model was not
  asked.

## Open

- **No machine was set up with it.** The rehearsals show that agents find the skill, keep its rules and ask
  as meant; they installed nothing. The first real use is the test: on a Mac or a Windows PC with neither
  Node.js nor Docker.
- **Windows and Linux.** The look ran on macOS only. Its Windows paths (`npm` through the shell, `tsx.cmd`,
  the disk) and the `.wslconfig` advice are written from knowledge, not tried.
- **A second copy.** What a start from a second folder does to the first one's server and box is read from
  the code (`src/up.ts`, `src/container/box.ts`, the compose files' fixed names), not tried: no start was made
  from the copy. The look tells folders apart by compose's label, so a git worktree of the checkout, whose
  servers are started from the main checkout (`mainCheckout`), reads as another copy there; and a container
  that compose did not start has no folder and is only named. Nothing makes two copies run side by side.
- **One coding agent.** The rehearsals ran in one agent with three of its models. Codex, Copilot, Gemini CLI
  and the others that look into `.agents/skills/` were not tried, nor one that reads neither that directory
  nor `AGENTS.md`.
- **`.claude/skills/`.** Whether the two tools that look only in their own directory get a link there is the
  owner's to decide (above).
- **Other projects' install ways.** The skill names `brew install node`, winget's package and two sites. No
  test here notices when one of them changes.
- **A first task from the shell.** `npm run agent -- --add` beside an agent that runs in the box is what the
  guide says; it was not run in this round.
