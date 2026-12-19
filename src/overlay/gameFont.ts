/**
 * The game's own font for the overlay's chat lines (ov3b), its pure half: the font's table as the
 * client jar has it, how wide each glyph is, and where a chat line breaks.
 *
 * Why it exists: ov3 drew the chat with the system's fonts, and the owner wants it in the game's
 * (2026-12-12). The repository carries no file of the game (AGENTS.md, section 13), so the font is
 * read where the item icons are read (src/overlay/icons.ts): from the owner's own client jar, at
 * run time. The jar has the default font as bitmaps: `assets/minecraft/font/include/default.json`
 * names three pictures (`textures/font/ascii.png`, `accented.png`, `nonlatin_european.png`), each a
 * grid of cells, and which character stands in which cell; `include/space.json` says how far a
 * space moves on. The control service hands the table out as it is (`/control/font`) and the
 * pictures as any texture; the page measures and draws (pipeline/ui/src/overlay/gameFontDraw.ts).
 *
 * The rules are the game's (checked against the 1.21.11 game's own picture of the same lines, ov3b.md):
 * - a glyph is as wide as its cell's columns up to the last one with a pixel; it moves the pen on
 *   by that width, brought to the font's height, plus one;
 * - the closed chat is 320 wide in the font's own pixels, a line 9 high, the text one under the
 *   line's top; a message that does not fit breaks at a space, and each further row begins with a
 *   space.
 *
 * Pure: no Node, no DOM (pipeline/ui bundles this file as it is). Lengths are in the font's own
 * pixels ("units"): the page decides how many screen pixels one is.
 */

/** One of the font's pictures: `rows` are the characters of its cells, row by row; "\u0000" is an empty cell. */
export interface FontProvider {
  /** The picture's path under textures/, without ".png" (e.g. "font/ascii"). */
  texture: string;
  /** How high a cell is drawn, in units (the picture's cells may be higher or lower). */
  height: number;
  /** The baseline, in units under the glyph's top. */
  ascent: number;
  rows: string[][];
}

/** The font as the jar tells it: the bitmap pictures in the jar's order, and the characters that only move the pen on. */
export interface GameFontTable {
  providers: FontProvider[];
  advances: Record<string, number>;
}

/** The chat's width, a line's height and where the text stands in it, in units (the game's closed chat at its default size). */
export const CHAT_UNITS = { width: 320, line: 9, textTop: 1, pad: 4 } as const;
/** A character the jar's bitmaps do not have (the game takes it from another font, which is not read here). */
export const UNKNOWN_ADVANCE = 6;

const strip = (ref: string): string => ref.replace(/^minecraft:/, "").replace(/\.png$/, "");

/**
 * The font's table from the jar's two files (`font/include/default.json`, `font/include/space.json`);
 * null when the first is no such file. A provider that is no bitmap is left out.
 */
export function readFontTable(defaultJson: string, spaceJson: string | null): GameFontTable | null {
  const providersOf = (json: string | null): unknown[] => {
    if (!json) return [];
    try {
      const list = (JSON.parse(json) as { providers?: unknown }).providers;
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  };
  const providers: FontProvider[] = [];
  for (const p of providersOf(defaultJson)) {
    if (typeof p !== "object" || p === null) continue;
    const o = p as Record<string, unknown>;
    if (o.type !== "bitmap" || typeof o.file !== "string" || !Array.isArray(o.chars)) continue;
    const texture = strip(o.file);
    if (!/^[a-z0-9_/]+$/.test(texture)) continue;
    const rows = o.chars.filter((row): row is string => typeof row === "string").map((row) => Array.from(row));
    if (rows.length === 0 || rows.some((row) => row.length !== rows[0].length)) continue;
    providers.push({ texture, height: typeof o.height === "number" && o.height > 0 ? o.height : 8, ascent: typeof o.ascent === "number" ? o.ascent : 7, rows });
  }
  if (providers.length === 0) return null;
  const advances: Record<string, number> = {};
  for (const p of providersOf(spaceJson)) {
    if (typeof p !== "object" || p === null) continue;
    const o = p as Record<string, unknown>;
    if (o.type !== "space" || typeof o.advances !== "object" || o.advances === null) continue;
    for (const [ch, n] of Object.entries(o.advances as Record<string, unknown>)) if (typeof n === "number" && Number.isFinite(n)) advances[ch] = n;
  }
  if (!(" " in advances)) advances[" "] = 4;
  return { providers, advances };
}

/** A character's place in the font's pictures and how it is drawn. */
export interface Glyph {
  /** Which of the table's providers. */
  provider: number;
  col: number;
  row: number;
  /** The glyph's own width in its cell's pixels: up to the last column with a pixel. */
  width: number;
  /** Units a cell's pixel is drawn as: the provider's height over its cell's. */
  scale: number;
  /** Units under the line's text top at which the cell's top is drawn (a high glyph begins above it). */
  top: number;
  /** Units the pen moves on. */
  advance: number;
}

/** A picture's size and, for a cell's column, whether it has a pixel: what the page reads off a canvas. */
export interface FontPicture {
  width: number;
  height: number;
  /** Whether the pixel at (x, y) of the picture is not fully transparent. */
  solid(x: number, y: number): boolean;
}

/** The font measured: every character of the table with its glyph. */
export class GameFont {
  private readonly glyphs = new Map<string, Glyph>();

  /** `pictures[i]` is the picture of `table.providers[i]`, or null when it could not be read (its characters are unknown then). */
  constructor(readonly table: GameFontTable, pictures: ReadonlyArray<FontPicture | null>) {
    table.providers.forEach((p, index) => {
      const picture = pictures[index];
      if (!picture) return;
      const cellW = Math.floor(picture.width / p.rows[0].length);
      const cellH = Math.floor(picture.height / p.rows.length);
      if (cellW <= 0 || cellH <= 0) return;
      const scale = p.height / cellH;
      p.rows.forEach((chars, row) => {
        chars.forEach((ch, col) => {
          // The first picture that has a character is its picture; an empty cell and a space are none.
          if (ch === "\u0000" || ch === " " || this.glyphs.has(ch) || ch in table.advances) return;
          let width = 0;
          for (let x = cellW - 1; x >= 0 && width === 0; x--) for (let y = 0; y < cellH; y++) if (picture.solid(col * cellW + x, row * cellH + y)) {
            width = x + 1;
            break;
          }
          this.glyphs.set(ch, { provider: index, col, row, width, scale, top: 7 - p.ascent, advance: Math.floor(0.5 + width * scale) + 1 });
        });
      });
    });
  }

  /** The glyph of a character, null for one that only moves the pen on (a space) and for one the pictures do not have. */
  glyph(ch: string): Glyph | null {
    return this.glyphs.get(ch) ?? null;
  }

  /** Units the pen moves on after `ch`. */
  advance(ch: string): number {
    const space = this.table.advances[ch];
    if (space !== undefined) return space;
    return this.glyphs.get(ch)?.advance ?? UNKNOWN_ADVANCE;
  }

  /** A text's width in units. */
  measure(text: string): number {
    let sum = 0;
    for (const ch of text) sum += this.advance(ch);
    return sum;
  }

  /**
   * A chat message as the rows the game's chat shows it in: each at most `width` units wide, broken
   * at a space (which goes with the break), a word wider than a row broken inside it; every row
   * after a break begins with a space, as the game marks it. A line break in the text is one here.
   */
  wrap(text: string, width: number = CHAT_UNITS.width): string[] {
    const out: string[] = [];
    for (const paragraph of text.split("\n")) {
      let rest = Array.from(paragraph);
      let wrapped = false;
      for (;;) {
        const lead = wrapped ? [" "] : [];
        let used = lead.reduce((sum, ch) => sum + this.advance(ch), 0);
        let fit = 0;
        let lastSpace = -1;
        while (fit < rest.length) {
          const step = this.advance(rest[fit]);
          if (used + step > width) break;
          if (rest[fit] === " ") lastSpace = fit;
          used += step;
          fit++;
        }
        if (fit >= rest.length) {
          out.push([...lead, ...rest].join(""));
          break;
        }
        // The row is full: back to the last space, which is not drawn; with none, the word is cut (one character at least).
        const cut = rest[fit] === " " ? fit : lastSpace >= 0 ? lastSpace : Math.max(1, fit);
        out.push([...lead, ...rest.slice(0, cut)].join(""));
        rest = rest.slice(rest[cut] === " " ? cut + 1 : cut);
        wrapped = true;
      }
    }
    return out;
  }
}
