// A tiny bitmap font for labels drawn into the images the model reads (5v: the fortress search's
// views and its sketch): capital letters, digits and a few signs, 5 by 7 pixels each, scaled up.
// No dependency: the images are plain RGB buffers (view.ts, png.ts).

type Rgb = readonly [number, number, number];

/** Each glyph as 7 rows of 5 pixels ("#" set). */
const FONT: Record<string, string[]> = {
  A: [" ### ", "#   #", "#   #", "#####", "#   #", "#   #", "#   #"],
  B: ["#### ", "#   #", "#   #", "#### ", "#   #", "#   #", "#### "],
  C: [" ### ", "#   #", "#    ", "#    ", "#    ", "#   #", " ### "],
  D: ["#### ", "#   #", "#   #", "#   #", "#   #", "#   #", "#### "],
  E: ["#####", "#    ", "#    ", "#### ", "#    ", "#    ", "#####"],
  F: ["#####", "#    ", "#    ", "#### ", "#    ", "#    ", "#    "],
  G: [" ### ", "#   #", "#    ", "# ###", "#   #", "#   #", " ####"],
  H: ["#   #", "#   #", "#   #", "#####", "#   #", "#   #", "#   #"],
  I: [" ### ", "  #  ", "  #  ", "  #  ", "  #  ", "  #  ", " ### "],
  J: ["  ###", "   # ", "   # ", "   # ", "   # ", "#  # ", " ##  "],
  K: ["#   #", "#  # ", "# #  ", "##   ", "# #  ", "#  # ", "#   #"],
  L: ["#    ", "#    ", "#    ", "#    ", "#    ", "#    ", "#####"],
  M: ["#   #", "## ##", "# # #", "# # #", "#   #", "#   #", "#   #"],
  N: ["#   #", "##  #", "# # #", "#  ##", "#   #", "#   #", "#   #"],
  O: [" ### ", "#   #", "#   #", "#   #", "#   #", "#   #", " ### "],
  P: ["#### ", "#   #", "#   #", "#### ", "#    ", "#    ", "#    "],
  Q: [" ### ", "#   #", "#   #", "#   #", "# # #", "#  # ", " ## #"],
  R: ["#### ", "#   #", "#   #", "#### ", "# #  ", "#  # ", "#   #"],
  S: [" ####", "#    ", "#    ", " ### ", "    #", "    #", "#### "],
  T: ["#####", "  #  ", "  #  ", "  #  ", "  #  ", "  #  ", "  #  "],
  U: ["#   #", "#   #", "#   #", "#   #", "#   #", "#   #", " ### "],
  V: ["#   #", "#   #", "#   #", "#   #", "#   #", " # # ", "  #  "],
  W: ["#   #", "#   #", "#   #", "# # #", "# # #", "# # #", " # # "],
  X: ["#   #", "#   #", " # # ", "  #  ", " # # ", "#   #", "#   #"],
  Y: ["#   #", "#   #", " # # ", "  #  ", "  #  ", "  #  ", "  #  "],
  Z: ["#####", "    #", "   # ", "  #  ", " #   ", "#    ", "#####"],
  "0": [" ### ", "#   #", "#  ##", "# # #", "##  #", "#   #", " ### "],
  "1": ["  #  ", " ##  ", "  #  ", "  #  ", "  #  ", "  #  ", " ### "],
  "2": [" ### ", "#   #", "    #", "   # ", "  #  ", " #   ", "#####"],
  "3": ["#####", "   # ", "  #  ", "   # ", "    #", "#   #", " ### "],
  "4": ["   # ", "  ## ", " # # ", "#  # ", "#####", "   # ", "   # "],
  "5": ["#####", "#    ", "#### ", "    #", "    #", "#   #", " ### "],
  "6": ["  ## ", " #   ", "#    ", "#### ", "#   #", "#   #", " ### "],
  "7": ["#####", "    #", "   # ", "  #  ", " #   ", " #   ", " #   "],
  "8": [" ### ", "#   #", "#   #", " ### ", "#   #", "#   #", " ### "],
  "9": [" ### ", "#   #", "#   #", " ####", "    #", "   # ", " ##  "],
  " ": ["     ", "     ", "     ", "     ", "     ", "     ", "     "],
  "-": ["     ", "     ", "     ", "#####", "     ", "     ", "     "],
  ".": ["     ", "     ", "     ", "     ", "     ", " ##  ", " ##  "],
  ":": ["     ", " ##  ", " ##  ", "     ", " ##  ", " ##  ", "     "],
  "?": [" ### ", "#   #", "    #", "   # ", "  #  ", "     ", "  #  "],
  "+": ["     ", "  #  ", "  #  ", "#####", "  #  ", "  #  ", "     "],
  "/": ["    #", "    #", "   # ", "  #  ", " #   ", "#    ", "#    "],
  "^": ["  #  ", " ### ", "# # #", "  #  ", "  #  ", "  #  ", "  #  "]
};

export const GLYPH_W = 5;
export const GLYPH_H = 7;

/** The width in pixels of a text at a scale (one pixel's gap between glyphs). */
export function textWidth(text: string, scale: number): number {
  return text.length === 0 ? 0 : (text.length * (GLYPH_W + 1) - 1) * scale;
}

/** Sets one pixel, inside the image only. */
function put(rgb: Uint8Array, width: number, height: number, x: number, y: number, c: Rgb): void {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const k = (x + y * width) * 3;
  rgb[k] = c[0];
  rgb[k + 1] = c[1];
  rgb[k + 2] = c[2];
}

/** A filled rectangle, clipped to the image. */
export function fillRect(rgb: Uint8Array, width: number, height: number, x0: number, y0: number, w: number, h: number, c: Rgb): void {
  for (let y = Math.max(0, y0); y < Math.min(height, y0 + h); y++) for (let x = Math.max(0, x0); x < Math.min(width, x0 + w); x++) put(rgb, width, height, x, y, c);
}

/** Text at (x, y), its top-left corner, in capitals; glyphs it lacks are left blank. */
export function drawText(rgb: Uint8Array, width: number, height: number, x: number, y: number, text: string, scale: number, c: Rgb): void {
  let cx = x;
  for (const ch of text.toUpperCase()) {
    const glyph = FONT[ch];
    if (glyph) {
      for (let row = 0; row < GLYPH_H; row++) {
        for (let col = 0; col < GLYPH_W; col++) {
          if (glyph[row][col] !== "#") continue;
          for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) put(rgb, width, height, cx + col * scale + sx, y + row * scale + sy, c);
        }
      }
    }
    cx += (GLYPH_W + 1) * scale;
  }
}

/**
 * A label in a box, centred on (x, y) and kept inside the image: the box in `bg` with a one-pixel
 * border in `fg`, the text in `fg`. Returns the box drawn.
 */
export function drawLabel(rgb: Uint8Array, width: number, height: number, x: number, y: number, text: string, scale: number, fg: Rgb, bg: Rgb): { x: number; y: number; w: number; h: number } {
  const pad = Math.max(1, scale);
  const w = textWidth(text, scale) + 2 * pad + 2;
  const h = GLYPH_H * scale + 2 * pad + 2;
  const x0 = Math.min(Math.max(0, Math.round(x - w / 2)), Math.max(0, width - w));
  const y0 = Math.min(Math.max(0, Math.round(y - h / 2)), Math.max(0, height - h));
  fillRect(rgb, width, height, x0, y0, w, h, fg);
  fillRect(rgb, width, height, x0 + 1, y0 + 1, w - 2, h - 2, bg);
  drawText(rgb, width, height, x0 + 1 + pad, y0 + 1 + pad, text, scale, fg);
  return { x: x0, y: y0, w, h };
}

/** A line from (x0, y0) to (x1, y1), `thick` pixels wide (Bresenham, a square brush). */
export function drawLine(rgb: Uint8Array, width: number, height: number, x0: number, y0: number, x1: number, y1: number, c: Rgb, thick = 1): void {
  let x = Math.round(x0);
  let y = Math.round(y0);
  const xe = Math.round(x1);
  const ye = Math.round(y1);
  const dx = Math.abs(xe - x);
  const dy = -Math.abs(ye - y);
  const sx = x < xe ? 1 : -1;
  const sy = y < ye ? 1 : -1;
  let err = dx + dy;
  const r = Math.floor((thick - 1) / 2);
  for (let i = 0; i < 100000; i++) {
    fillRect(rgb, width, height, x - r, y - r, thick, thick, c);
    if (x === xe && y === ye) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}
