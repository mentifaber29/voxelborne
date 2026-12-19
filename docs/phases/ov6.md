# ov6: the boss bar in the overlay, and the hotbar centred as in the game

## The case

tobycm14's video (2026-12-19, a whole run that killed the dragon) showed the End fight with no boss
bar: ReplayMod renders the world and no HUD, and the overlay drew none. The owner's word: the End
should look as in the game. On the same day, looking at a probe with the bar, the hotbar stood
visibly right of the bar's middle: the overlay centred the off-hand slot and the hotbar together.

## What the data has

The trace has no record of the bar (the agent never reads it). The recording has every packet the
server sent the bot: in tobycm14's run 79 boss bar packets, one add (title `entity.minecraft.ender_dragon`,
health 1, pink) at 2:30:29 of the recording, 77 changes of health (0.95 at 2:32:04 down to 0 at
2:42:58) and one remove at 2:43:08. No experience packet is in the recording, so an XP bar cannot
be drawn truthfully.

## The change

- `src/overlay/bossBars.ts`: reads `recording.tmcpr` of the .mcpr (each packet: its time, its
  length, the packet), keeps the packets of the boss bar's id for the recording's version (from
  minecraft-data), and reads add, remove, health, title and style. A title is network NBT; a
  translation key is put into English from the client jar's `en_us.json`, else its last word is
  made a name. A packet of that id that does not read as a bar, or a change of a bar never added, is
  passed over: the connection's other phases share ids with the game's.
- `src/overlay/state.ts`: the record `boss_bar` and the state's `bossBars`.
- `src/overlay/video.ts`: after the sync, the bars become records at the trace's time of their
  packet, are laid into a copy of the trace in a temporary directory, and the page is served that
  copy; the pictures are planned from it too, so a change of the bar is a new picture. `--no-boss`
  leaves it out; `--ui-dir` draws with a build of the page of its own.
- `pipeline/ui/src/overlay/BossBars.svelte`: the bar as the game draws it, in the GUI's pixels (a
  hotbar slot is 20): 182 by 5 at 12 from the top, the title 9 higher in white with its shadow, the
  filled part `floor(health x 183)` wide and never more than 182, the next bar 19 lower. The two
  pictures of the bar's colour come from the jar (`gui/sprites/boss_bar/<colour>_background` and
  `_progress`) as `<img>`, so that the renderer waits for them; without a jar the bar is drawn in its
  colour with CSS.
- `pipeline/ui/src/overlay/HotbarView.svelte`: with `gearAside` (the video's page) the off-hand
  slot and the armour row take no room, so the hotbar alone is centred, as in the game.

## Checks

- `npm run typecheck`; the overlay's unit tests (43, five of them new in `bossBars.test.ts`); the
  dashboard's type check and build.
- The reader on tobycm14's recording: 79 changes in 8.6 s, the first and last as listed above.
- Three picture runs of 4K60 over ten seconds of the render each: the End with the bar (health
  about 16 %), the same after the hotbar was centred (bar and hotbar both centred at 960 of 1920),
  and a stretch with three chat lines (the lines stand above the armour row, no overlap).

## Open

- Only the dragon's bar was seen; a wither's or a raid's bar (notched bars, several at once) is
  drawn by the same code and was not looked at. Notched bars draw no notches.
- The hearts and food stay the overlay's own symbols, not the game's pictures.
