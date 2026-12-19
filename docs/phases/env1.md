# env1: `.env` is no list of flags

2026-12-19. The owner, before the repository is published (translated): "My env should not have all the flags
either; they should either simply be the default, technically, or be moved out somehow, but not into the .env."

## The case

- `.env.example` had 372 lines: 17 settings set and 80 more as commented lines with their explanations, the
  whole list of the project's knobs. A user copies it to `.env`, so every `.env` made from it was that list.
- Of the 17 set lines, all but the model's key, the model and the two lines of the project's own server
  (`MC_EULA`, `RCON_PASSWORD`) set what the code does anyway or were empty: `MC_HOST`, `MC_SERVER`,
  `MC_USERNAME`, `MC_SERVER_VERSION`, `MC_SEED`, `MC_DIFFICULTY`, `MC_LOCK_DIR`, `EVAL_BOT_USERNAME`,
  `BRAIN_REASONING_EFFORT`, `BRAIN_MEMORY_DIR`, `BRAIN_COMPACT_AT_TOKENS`, `MC_VANILLA`.
- One did not: `MC_VERSION=1.21.11`, while the code's default was `auto` (the settings page said 1.21.11).

## The change

- `.env.example` holds what a start needs set, 31 lines: the model's provider, its key and the model, and the two
  lines of the project's own server. Its head says where every other setting is: its default in the code and its
  row on `guide/reference/settings.md`, by topic; a line added to `.env` still sets it, and the shell wins.
- `MC_VERSION`'s default in the code is `1.21.11` (`src/eval/config.ts`), so a user who never set it gets what the
  template gave; `auto` stays a value to set. No other default changed.
- `AGENTS.md` (sections 3, 4 and 11), the guide's pages that said what the example holds and
  `cloud/run.env.example` say it the new way. Section 11 has the rule for a new setting: its default in the code,
  its row on the settings page, no line in `.env.example`.

## A `.env` of before

It keeps working: its lines set what the code's defaults are. The lines above can go, and so can every commented
line; what stays is the model's provider, key and model and, for the project's own server, `MC_EULA` and
`RCON_PASSWORD`. A setting a user changed on purpose stays as a line of its own.

## Checked

- `src/core/guide.test.ts` holds `.env.example` to the start's lines and every row of the settings page to a
  variable the code reads; `src/core/setupSkill.test.ts` holds the lines the setup skill has a user fill in to
  the example. Both pass; `npm run typecheck` is clean. The whole unit suite ran on the public copy at the end of
  the publication's rounds (pub1.md, section "The public copy").
