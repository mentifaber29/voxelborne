# pub5: the README and the guide against the code and the owner's decisions

2026-12-19, for the public copy (pub1.md). Reviewers read the README and the guide's pages against the code (getting
started, the agent's pages, operations, the settings page), each finding checked by a second reviewer. 85 findings
applied, some in part; about 15 skipped as refuted, optional or the owner's call.

## The change

- **The owner's decisions** (pub4.md): the dragon count in one sentence, in the README and the guide's first page; the
  bot uses no operator's or cheat command (README, the first page, Getting started, Worlds and servers, Safety, How it
  works, Extending); the dashboard page says it is built for one setup.
- **Against the code**: commands, flags, defaults, ports and settings as the code has them; the settings page has a row
  for every setting a user changes.
- `README.md` and 17 pages (14 pages and 3 of `guide/reference/`).
- `src/core/guide.test.ts` reads a page with either line end (a checkout with CRLF failed its lan2 test before).

## pub5b

The settings page said that "Default" is the value of an absent or empty line. Three settings of the building part
take an empty line as it is (`WORLD_API_PORT`: any free port; `BUILD_STRUCTURES_DIR`: no folder, so no structure is
read; `WORLD_API_BOT`: an observer with no name), and `BRAIN_AGENT_NAMES` set and empty names no sub-agent, as its
row says. The page says so now. That the three take an empty line as a value is a bug of the code, listed as a
follow-up and not changed here.

## Checked

- `src/core/guide.test.ts` 8 of 8 (7 and one failure before), `src/core/setupSkill.test.ts` 12 of 12.
- `npm run build` in `guide/`: built, no dead link. `npm run typecheck`: clean.
