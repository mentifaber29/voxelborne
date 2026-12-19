# pub6: the setup skill and its look against the code

2026-12-19, for the public copy (pub1.md). A reviewer read the setup skill (`.agents/skills/setup/`), its look and the
small example and README files against the code, each finding checked by a second reviewer.

## The change

- **The look** (`scripts/look.mjs`) runs no `npm` command: it finds npm on the PATH and reads its version from npm's
  own `package.json` (the run of `npm` it made before could write npm's logs).
- A `BRAIN_PROVIDER` that is no built-in provider is shown only when it is an entry of the providers file, read as the
  agent finds it (`BRAIN_PROVIDERS_FILE` of the shell or `.env`, else `llm-providers.json`); any other value is
  "missing" and is not printed. The provider is read in lower case.
- The game port the look asks at is pool server 1's or that of `.env`'s `MC_SERVER`, as `npm run up` reads it: an
  `MC_PORT` written in `.env` alone is not `npm run up`'s.
- The dashboard's port is `BOX_CONTROL_PORT`, `CONTROL_PORT` only with `AGENT_RUNTIME=node`; the memory a server needs
  names WSL 2's `memory=` too.
- `SKILL.md`: its description, a model key's place, the port paragraph and the hand-over as the code has them.
- `cloud/run.env.example`, `cloud/profiles/README.md`, `src/build/fixtures/README.md`: as the code has them; no run
  folder of the maintainer's.

## Checked

- `src/core/setupSkill.test.ts`, 12 of 12.
- The look on Windows 11 with Docker installed and stopped: every line as expected, no key or provider value printed
  (pub4b).
