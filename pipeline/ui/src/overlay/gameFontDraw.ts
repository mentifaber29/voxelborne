/* The game's font for the overlay's chat (ov3b), the browser's half: the font's
   table and pictures fetched from the control service (which reads them from the
   owner's own client jar; none is in the repository), the glyphs measured off a
   canvas, and chat rows drawn on one, pixel for pixel as the game draws them:
   each row a dark bar the chat's whole width, the text with its shadow.
   src/overlay/gameFont.ts has the rules (widths, where a message breaks). */
import { CHAT_UNITS, GameFont, type FontPicture, type GameFontTable } from "../../../../src/overlay/gameFont";

export { CHAT_UNITS, GameFont };

/** The font ready to draw with: the measured glyphs and each provider's picture. */
export interface LoadedFont {
  font: GameFont;
  pictures: Array<HTMLImageElement | null>;
  /** A picture in one colour, made once: the game's pictures are white. */
  tinted: Map<string, HTMLCanvasElement>;
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

function pictureOf(image: HTMLImageElement | null): FontPicture | null {
  if (!image) return null;
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(image, 0, 0);
  const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
  return { width: canvas.width, height: canvas.height, solid: (x, y) => data[(y * canvas.width + x) * 4 + 3] !== 0 };
}

/** The game's font from the control service at `base` ("/control"); null without a client jar there. */
export async function loadGameFont(base: string): Promise<LoadedFont | null> {
  try {
    const response = await fetch(`${base}/font`);
    if (!response.ok) return null;
    const table = (await response.json()) as GameFontTable;
    if (!Array.isArray(table.providers) || table.providers.length === 0) return null;
    const pictures = await Promise.all(table.providers.map((p) => loadImage(`${base}/textures/${p.texture}`)));
    if (pictures.every((p) => p === null)) return null;
    return { font: new GameFont(table, pictures.map(pictureOf)), pictures, tinted: new Map() };
  } catch {
    return null;
  }
}

function tinted(loaded: LoadedFont, provider: number, colour: string): HTMLCanvasElement | null {
  const key = `${provider} ${colour}`;
  const have = loaded.tinted.get(key);
  if (have) return have;
  const image = loaded.pictures[provider];
  if (!image) return null;
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(image, 0, 0);
  context.globalCompositeOperation = "source-in";
  context.fillStyle = colour;
  context.fillRect(0, 0, canvas.width, canvas.height);
  loaded.tinted.set(key, canvas);
  return canvas;
}

/** A row of the chat: its text (one row, already broken), its colour and how much of it is left to see (1: all). */
export interface ChatRow {
  text: string;
  colour: string;
  opacity: number;
}

/** The game's shadow: the text's colour at a quarter, one unit right and down. */
function shadowOf(colour: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(colour);
  if (!m) return "#3f3f3f";
  return `#${[m[1], m[2], m[3]].map((h) => Math.floor(parseInt(h, 16) / 4).toString(16).padStart(2, "0")).join("")}`;
}

function drawText(context: CanvasRenderingContext2D, loaded: LoadedFont, text: string, colour: string, x: number, y: number, px: number): void {
  let pen = x;
  for (const ch of text) {
    const glyph = loaded.font.glyph(ch);
    if (glyph) {
      const p = loaded.font.table.providers[glyph.provider];
      const image = loaded.pictures[glyph.provider];
      const source = tinted(loaded, glyph.provider, colour);
      if (image && source && glyph.width > 0) {
        const cellW = Math.floor(image.naturalWidth / p.rows[0].length);
        const cellH = Math.floor(image.naturalHeight / p.rows.length);
        context.drawImage(source, glyph.col * cellW, glyph.row * cellH, glyph.width, cellH, pen, y + glyph.top * px, glyph.width * glyph.scale * px, cellH * glyph.scale * px);
      }
    } else if (!(ch in loaded.font.table.advances)) {
      // A character the jar's pictures do not have: the system's font, in the cell the row leaves it.
      context.fillStyle = colour;
      context.font = `${7 * px}px sans-serif`;
      context.textBaseline = "alphabetic";
      context.fillText(ch, pen, y + 7 * px, 5 * px);
    }
    pen += loaded.font.advance(ch) * px;
  }
}

/**
 * Draws the rows on the canvas, the first at the top, and sizes it for them: `unit` CSS pixels a
 * pixel of the font, brought to whole pixels of the screen so that the glyphs stay sharp.
 */
export function drawChat(canvas: HTMLCanvasElement, loaded: LoadedFont, rows: readonly ChatRow[], unit: number): void {
  const ratio = window.devicePixelRatio || 1;
  const px = Math.max(1, Math.round(unit * ratio));
  const width = (CHAT_UNITS.width + 2 * CHAT_UNITS.pad) * px;
  const height = Math.max(1, rows.length * CHAT_UNITS.line * px);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  canvas.style.width = `${width / ratio}px`;
  canvas.style.height = `${height / ratio}px`;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.clearRect(0, 0, width, height);
  context.imageSmoothingEnabled = false;
  rows.forEach((row, index) => {
    const top = index * CHAT_UNITS.line * px;
    context.globalAlpha = 0.5 * row.opacity;
    context.fillStyle = "#000";
    context.fillRect(0, top, width, CHAT_UNITS.line * px);
    context.globalAlpha = row.opacity;
    const x = CHAT_UNITS.pad * px;
    const y = top + CHAT_UNITS.textTop * px;
    drawText(context, loaded, row.text, shadowOf(row.colour), x + px, y + px, px);
    drawText(context, loaded, row.text, row.colour, x, y, px);
  });
  context.globalAlpha = 1;
}

/**
 * One line of text with its shadow, as the game draws a boss bar's title (ov6): the canvas sized to
 * the text, `unit` CSS pixels a pixel of the font, brought to whole pixels of the screen.
 */
export function drawLabel(canvas: HTMLCanvasElement, loaded: LoadedFont, text: string, colour: string, unit: number): void {
  const ratio = window.devicePixelRatio || 1;
  const px = Math.max(1, Math.round(unit * ratio));
  let advance = 0;
  for (const ch of text) advance += loaded.font.advance(ch);
  const width = Math.max(1, (advance + 1) * px);
  const height = 9 * px;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  canvas.style.width = `${width / ratio}px`;
  canvas.style.height = `${height / ratio}px`;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.clearRect(0, 0, width, height);
  context.imageSmoothingEnabled = false;
  drawText(context, loaded, text, shadowOf(colour), px, px, px);
  drawText(context, loaded, text, colour, 0, 0, px);
}
