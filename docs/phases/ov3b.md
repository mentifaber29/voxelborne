# Round ov3b: the overlay's chat lines in the game's font

2026-12-12, on `main` after ov3 (`21d2d28e`).

What the owner wants (translated): "Can the chat's text be shown in Minecraft's font, or is that not
possible because of copyright? Or another font that looks more pixelated?" Told the way below, the
owner chose the game's font.

## 1. The case

ov3 drew the chat's lines with the system's fonts, because the repository holds no file of the game
(AGENTS.md, section 13). In the owner's render the lines read as a web page's text over the game's
picture.

## 2. The way

No file of the game comes into the repository, and none is needed there: the overlay already reads
the item icons from the owner's own client jar at run time (`src/overlay/icons.ts`, ov1), and the
font lies in the same jar. In the 1.21.11 client the default font is bitmaps:
`assets/minecraft/font/include/default.json` names three pictures
(`textures/font/nonlatin_european.png`, `accented.png`, `ascii.png`), each a grid of 16 cells a row,
and the character of each cell; `font/include/space.json` gives a space its 4. The third part of the
game's default font (`include/unifont`, every other character) is not read.

A free pixel font in the repository was the other way: it would not be the game's, and its licence
(the Open Font License) is none of those AGENTS.md allows without the owner's word.

## 3. The change

- `src/overlay/gameFont.ts` (pure, bundled by the page as it is): `readFontTable` makes the table
  from the jar's two files; `GameFont` measures each glyph off its picture (as wide as its cell up to
  the last column with a pixel; the pen moves on by that width, brought to the font's height, plus
  one) and breaks a message into rows (`wrap`: 320 of the font's pixels wide, at a space, which goes
  with the break; each further row begins with a space). `CHAT_UNITS`: the chat 320 wide, a row 9
  high, the text one under its top.
- `src/overlay/icons.ts`: `IconSource.fontTable()`. `src/control/server.ts`: `GET /control/font`
  hands the table out as JSON; the pictures go out as any texture (`/control/textures/font/ascii`).
- `pipeline/ui/src/overlay/gameFontDraw.ts`: the table and the pictures fetched, the glyphs measured
  off a canvas, the rows drawn on one in whole screen pixels: a dark bar a row over the chat's whole
  width, the text with the game's shadow (the colour at a quarter, one pixel right and down). A
  character the pictures do not have is drawn in the system's font in its cell.
- `ChatLines.svelte`: with the font, a canvas (its `data-rows` says what it shows, so that the
  renderer's comparison of the page's HTML still tells a changed picture); without, ov3's text.
  `OverlayPage.svelte`: the font is loaded before the first picture; `chatFont=0`, `chatUnit` (2 px a
  pixel of the font at the page's 1280 by 720: the hotbar's scale); `info().font`.
- `src/overlay/video.ts`: `--chat-font system` keeps ov3's look; a line of the console says which
  font the chat is in, and why when it is not the game's.

Without a client jar on the machine that renders (or with a page built before the round) the chat is
in the system's font, as the icons fall back to tiles with names: nothing is refused.

## 4. Checks

- Unit tests: `src/overlay/gameFont.test.ts` (the table read, what is no bitmap of the game's
  textures left out; widths and advances off made-up pictures; the break at a space, at the exact
  width, inside a long word, at a line break; no row wider than the chat) and
  `src/control/server.test.ts` (the route with a jar, with a jar without the font, without a jar).
  With the other files of `src/overlay` and `src/core/guide.test.ts`: 56 of 56. `npm run typecheck`
  and `svelte-check` of `pipeline/ui`: no error.
- On the owner's test render (ov3's, 3840x2160 at 60): "chat in the game's font", 39 looks and 35
  pictures as before. The line stands in two rows, broken where the game breaks it ("... then I
  will" / " secure the equipment ..."). Against the owner's screen recording of the replay viewer,
  brought to the same size: the glyphs begin at the same places up to the recording's own scale (the
  rows 871 and 922 pixels wide there, 858 and 909 here: 1.015 both; the first glyphs 16, 18, 18, 18
  apart there, 15, 18, 18, 18 here).
- `--chat-seconds 4`: whole at 7.0 s, fading at 7.5 and 8.0 s, gone at 8.3 s, as ov3.
  `--chat-font system` and a jar that does not exist (`MC_CLIENT_JAR`): the system's font, said so.

## 5. Open

- Characters outside the jar's three pictures (Chinese, emoji: the game's unifont) are drawn in the
  system's font. This run's lines are English.
- The game's colours and styles inside a line (a name in colour, bold) are not in the trace's text:
  a line is white, the server's own yellow, as ov3.
- The chat stands where ov3 put it (16 px from the left, over the hotbar's height), not at the
  game's own place at the left edge. Its size follows the page, not the GUI scale of the owner's
  game.
- Tried with the 1.21.11 client jar only. Not rendered on Windows, and no whole piece of 30 minutes.
