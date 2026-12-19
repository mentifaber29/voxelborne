// ov3b: the game's font for the overlay's chat, its pure half: the jar's table read, the glyphs
// measured off a picture, and a chat message broken into rows as the game's chat breaks it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CHAT_UNITS, GameFont, readFontTable, UNKNOWN_ADVANCE, type FontPicture } from "./gameFont";

const DEFAULT = JSON.stringify({
  providers: [
    { type: "bitmap", file: "minecraft:font/accented.png", height: 12, ascent: 10, chars: ["À\u0000"] },
    { type: "bitmap", file: "minecraft:font/ascii.png", ascent: 7, chars: ["ab", "il"] },
    { type: "ttf", file: "minecraft:font/other.ttf" },
    { type: "bitmap", file: "minecraft:../secret.png", ascent: 7, chars: ["x"] }
  ]
});
const SPACE = JSON.stringify({ providers: [{ type: "space", advances: { " ": 4, "‌": 0 } }] });

/** A picture from rows of text: "#" a pixel, anything else none. */
function picture(rows: string[]): FontPicture {
  return { width: rows[0].length, height: rows.length, solid: (x, y) => rows[y]?.[x] === "#" };
}

// Cells of 8 by 8: "a" 5 wide, "b" 5 wide, "i" 1 wide, "l" 2 wide.
const ASCII = picture([
  "........" + "#.......",
  ".###...." + "#.......",
  "....#..." + "####....",
  ".####..." + "#...#...",
  "#...#..." + "#...#...",
  ".####..." + "####....",
  "........" + "........",
  "........" + "........",
  "#......." + "##......",
  "........" + ".#......",
  "#......." + ".#......",
  "#......." + ".#......",
  "#......." + ".#......",
  "#......." + ".#......",
  "........" + "........",
  "........" + "........"
]);
// One row of two cells, 9 by 12: the accented A 5 wide, the second cell empty.
const ACCENTED = picture(["..#......" + ".........", ...Array.from({ length: 11 }, () => "#...#...." + ".........")]);

test("ov3b: the jar's table: the bitmaps in their order, the space's advance; what is no bitmap of the game's textures is left out", () => {
  const table = readFontTable(DEFAULT, SPACE);
  assert.ok(table);
  assert.deepEqual(table.providers.map((p) => [p.texture, p.height, p.ascent, p.rows.length, p.rows[0].length]), [["font/accented", 12, 10, 1, 2], ["font/ascii", 8, 7, 2, 2]]);
  assert.deepEqual(table.advances, { " ": 4, "‌": 0 });
  // Without the space's file a space is the game's 4 all the same.
  assert.equal(readFontTable(DEFAULT, null)?.advances[" "], 4);
  assert.equal(readFontTable("{}", SPACE), null);
  assert.equal(readFontTable("not json", null), null);
});

test("ov3b: a glyph is as wide as its last column with a pixel, and moves the pen on by that plus one", () => {
  const table = readFontTable(DEFAULT, SPACE);
  assert.ok(table);
  const font = new GameFont(table, [ACCENTED, ASCII]);
  assert.deepEqual(font.glyph("a"), { provider: 1, col: 0, row: 0, width: 5, scale: 1, top: 0, advance: 6 });
  assert.equal(font.advance("b"), 6);
  assert.equal(font.advance("i"), 2);
  assert.equal(font.advance("l"), 3);
  assert.equal(font.advance(" "), 4);
  // A higher picture's glyph begins above the line's text top by what its baseline lies lower.
  assert.deepEqual(font.glyph("À"), { provider: 0, col: 0, row: 0, width: 5, scale: 1, top: -3, advance: 6 });
  // An empty cell and a space have no glyph; a character of no picture moves on by a fixed width.
  assert.equal(font.glyph("\u0000"), null);
  assert.equal(font.glyph(" "), null);
  assert.equal(font.advance("中"), UNKNOWN_ADVANCE);
  assert.equal(font.measure("a b"), 16);
  // A picture that could not be read: its characters are unknown, the others stay.
  const half = new GameFont(table, [null, ASCII]);
  assert.equal(half.glyph("À"), null);
  assert.equal(half.advance("a"), 6);
});

test("ov3b: a message breaks at a space, which goes with the break; each further row begins with a space", () => {
  const table = readFontTable(DEFAULT, SPACE);
  assert.ok(table);
  const font = new GameFont(table, [ACCENTED, ASCII]);
  assert.deepEqual(font.wrap("ab ab"), ["ab ab"]);
  // "ab" is 12 wide, a space 4: "ab ab" is 28 and fits 28, not 27.
  assert.deepEqual(font.wrap("ab ab", 28), ["ab ab"]);
  assert.deepEqual(font.wrap("ab ab", 27), ["ab", " ab"]);
  assert.deepEqual(font.wrap("ab ab ab", 30), ["ab ab", " ab"]);
  // The row is full exactly at a space ("ilil" is 10 wide): the space goes with the break.
  assert.deepEqual(font.wrap("ilil il", 10), ["ilil", " il"]);
  // A word wider than a row is cut inside it; the rows after it carry the leading space's width.
  assert.deepEqual(font.wrap("ababab", 12), ["ab", " a", " b", " a", " b"]);
  // The text's own line break is a row's end, with no leading space after it.
  assert.deepEqual(font.wrap("ab\nab", 100), ["ab", "ab"]);
  assert.deepEqual(font.wrap(""), [""]);
  // No row is wider than the chat, whatever the text.
  for (const row of font.wrap("ab il ab ".repeat(40))) assert.ok(font.measure(row) <= CHAT_UNITS.width, `"${row}" is ${font.measure(row)} wide`);
});
