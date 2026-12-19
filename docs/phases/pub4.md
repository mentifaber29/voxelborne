# pub4: `AGENTS.md` against the code and the owner's decisions for the public copy

2026-12-19, for the public copy (pub1.md). Three reviewers read `AGENTS.md` against the code, each finding checked by a
second one; this round mends what held. 46 findings applied, 8 skipped (refuted, a decision of the owner's, or a bug of
the code that is listed as a follow-up and not changed here).

## The owner's decisions

- **The dragon count**, one sentence (the owner: how often it was done, and that it often fails at the first try):
  "A whole run from an empty inventory, with no human input, has killed the ender dragon at least 40 times so far (as
  of 17 December 2026), but often not at the first try: most runs still end at their first death." The 40: the whole
  runs of the statistics store that killed it, and those of the cloud's batches up to that day.
- **Commands**: the bot "never uses an operator's or a cheat command; the commands every player has, such as a
  whisper (`/tell`), are a player's and the bot uses them" (before: it uses no command, which the whisper contradicted).
- **`docs/` is published** but for the coordinator's notes and the hand-over notes: the map's row and section 12 say so.
- **No machine of the maintainer's**: no "this Mac", no folder of `runs/`, no commit hash, nothing that reads as the
  maintainer's own server, budget or account.

## Beside them

Ports, defaults and settings as the code has them; the request snapshot's rule (a changed tool does not change it);
the stuck check's trace records; the settings the brain's config reads; the plan's conditions; `THIRD_PARTY_NOTICES.md`
in the map; the records named where they exist. A German example of the addressee rule became English.

## pub4b

Section 14: the setup skill's look ran on Windows 11 too (with Docker stopped: pub6), and the Control page assumes
"one setup", not the maintainer's.

## Checked

`src/core/guide.test.ts` and `src/core/setupSkill.test.ts`, 20 of 20.

## pub4c

origin/main got ov6 (the boss bar in the overlay) after the public copy was made. `AGENTS.md` follows it in three
places: the map's row of `src/overlay/` names `bossBars.ts`; section 13 says that the bar's pictures and its title's
English name are read from the user's own client jar at run time, as the icons and the chat's font are; section 14 has
what ov6 left open (the bar only where `npm run overlay` reads a recording, only the dragon's bar seen). Checked: the
guide's and the setup skill's tests.
