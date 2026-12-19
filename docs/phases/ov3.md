# Round ov3: the chat's lines in the overlay

2026-12-12, on `main` after below1 (`bb6dfd10`).

What the owner wants (translated): "I see no chat lines in the render either. Are they not made in a
render? I would like them in the video too."

## 1. The case

The owner renders the pieces of tobyclara2's run 06 (second start, the dragon killed) in ReplayMod on
his Windows PC, 4K at 60 frames a second, and lays the overlay over them (ov2). In the replay viewer
the bot's chat lines are on the screen (`<Toby> I am starting with wood and basic tools, ...`); in the
rendered video there is none.

## 2. The cause

ReplayMod renders the world alone. Its render settings (ReplayMod 2.6.28 for 1.21.11) have name tags,
the alpha channel, the camera's stabilising, the anti-aliasing and the encoder's arguments, and nothing
for the game's HUD or its chat, and its render draws neither. So no setting brings the chat into a
render.

The lines are in the run's trace all the same: the eval's runner writes every line the bot's client
gets as `chat {position, message}` (`src/eval/runner.ts`: `messagestr`). In this run 159 records: 139
with `position` "chat" (all the bot's own), 17 "system" (advancements, "Respawn point set") and 3
"game_info" (the line over the hotbar: "Sleeping through this night").

## 3. The change

The overlay draws the chat from the trace, as it draws the hotbar and the card.

- `src/overlay/state.ts`: the state has `chat`, the last `CHAT_KEEP` (10) lines, each `{text, at,
  system}`. The reducer reads `chat` records; "game_info" is no chat line and leaves the state
  itself. `chatShown(state, now, visibleMs)` is what a view draws at a moment: each line for 10
  seconds after it came (the game's 200 ticks), the last second fading in five steps, then gone.
  `chatChanges(at, visibleMs)` names the moments a line looks otherwise.
- `src/overlay/videoPlan.ts`: `changeTimes` has those moments too (its fourth argument: how long the
  page shows a line, null for a page without the chat), so the renderer looks at the page at each
  step of a fade and at a line's end. A fade in steps, not frame by frame: five pictures a line.
- `pipeline/ui/src/overlay/ChatLines.svelte`, placed by `OverlayPage.svelte` at the bottom left over
  the hotbar's height: a dark bar a line, the newest at the bottom, the server's own lines in yellow.
  The page's parameters `chat=0`, `chatSeconds`, `chatWidth`; `window.overlay.info()` says `chat`, so
  that the renderer refuses a built page from before the round instead of writing a video without
  the lines.
- `src/overlay/video.ts`: `--no-chat` and `--chat-seconds <n>` (default 10).

Not the game's font: the overlay has no file of the game (AGENTS.md, section 13) and draws with the
system's fonts, as the card does. (Since ov3b the font is read from the owner's client jar:
`docs/phases/ov3b.md`.)

## 4. Checks

- Unit tests: `src/overlay/state.test.ts` (the records read, the ten lines kept, the ten seconds and
  the fade, `chatChanges` against `chatShown` millisecond by millisecond for three lengths),
  `src/overlay/videoPlan.test.ts` (`changeTimes` against `chatShown` over a whole trace). The four
  test files of `src/overlay`: 35 of 35.
- `npm run typecheck` and `svelte-check` of `pipeline/ui`: no error. `npm test`: 5,685 of 5,696 with 7
  red, none in `src/overlay` (three of `src/body` whose files another session was changing, and four
  of the box and the supervisor).
- On the owner's test render (12.6 s of the first piece, 3840x2160 at 60, the path's start given as
  `--start 7.5`): 39 looks, 35 pictures, 30 s in all. The first line is on the picture from the frame
  at 4.167 s; in the owner's screen recording of the same stretch in the replay viewer it appears at
  4.185 s of the render's time, a frame later. With `--chat-seconds 4` the line is whole at 7.0 s,
  fading at 7.5 and 8.0 s and gone at 8.3 s; with `--no-chat` there is none.

## 5. Open

- Only an eval's trace has `chat` records (the runner writes them). A trace of `npm run agent` has
  none, so its overlay shows no chat; the live overlay page of an agent process neither.
- A line longer than the chat's width wraps; ten long lines at once would reach up into the picture's
  middle. Not seen in this run (its lines come minutes apart).
- The lines of a team's other bots carry `bot` in the trace and are not the root bot's: not drawn.
- Not rendered on Windows by this round, and no whole piece of 30 minutes with it.
