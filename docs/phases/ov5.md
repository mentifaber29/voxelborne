# ov5: the armour drawn by default in the overlay

## The case

tobycm14's video for YouTube (2026-12-18, a whole run of 163 minutes in 4K60) was made with
`npm run overlay -- ... --pictures <dir>` and the defaults. The overlay had the hotbar, health,
food, the activity card and the chat, and no armour: the row of armour pieces left of the hotbar
was drawn only with `--gear` (the overlay page's `gear=1`), off by default because the game's own
HUD shows no armour pieces. The owner's word on seeing the video: the armour belongs in the
overlay, always.

## The change

- `pipeline/ui/src/overlay/OverlayPage.svelte`: `gear` is on unless the query says `gear=0`.
- `src/overlay/video.ts`: the page is asked with `gear=1` unless `--no-gear` is given; `--gear`
  is still taken, so a command of before keeps working.
- `guide/evals.md` names the armour and `--no-gear`.

The dashboard's own views (the Now card, the replay) drew the armour already.

## Checks

A typecheck, the unit tests, the dashboard's build, and the pictures of tobycm14's whole video
drawn again with the default (the trace has 230 records of what the bot wore).
