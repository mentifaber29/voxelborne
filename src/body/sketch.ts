// A top-down sketch of what the fortress search has seen (5v), for the model that chooses where it
// goes next: north up, the floors seen coloured by their height (green at a fortress's heights, 48
// to 80; blue low, by the lava sea; pale high, under the roof), the lava seen orange, the walls and
// cliffs seen from the side grey, what was never in sight black; the bot's way white, the bot a cyan
// mark with a stroke toward its heading, the options it may choose as lettered boxes, the leads as
// arrows at the edge. Only what the eyes saw (openSpace.ts's SeenSpace); no chunk is read here.
import type { Vec3Like } from "../core/worldState";
import { drawLabel, drawLine, drawText, fillRect, textWidth } from "./glyphs";
import type { SeenSpace } from "./openSpace";
import { encodePng } from "./png";

type Rgb = [number, number, number];

export interface SketchInput {
  here: Vec3Like;
  /** The heading, degrees clockwise from north. */
  heading: number;
  /** The bot's way in this search, oldest first. */
  trail: readonly Vec3Like[];
  /** Places to choose among, lettered. */
  marks: ReadonlyArray<{ x: number; z: number; label: string }>;
  /** Leads with no place (a sound heard, the pie chart): an arrow at the edge, degrees clockwise from north. */
  leads?: ReadonlyArray<{ bearing: number; label: string }>;
  /** A bastion seen: kept away from. */
  avoid?: readonly Vec3Like[];
  /** The image's side in pixels (default 512). */
  size?: number;
}

const UNSEEN: Rgb = [0, 0, 0];
const LAVA: Rgb = [240, 110, 20];
const WALL: Rgb = [105, 95, 95];

/** A floor's colour by its height: blue by the lava sea, green at a fortress's heights, pale up high. */
export function floorColour(y: number): Rgb {
  const stops: Array<[number, Rgb]> = [
    [31, [50, 50, 150]],
    [44, [60, 120, 150]],
    [52, [70, 190, 80]],
    [78, [150, 210, 70]],
    [100, [225, 225, 200]]
  ];
  if (y <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [y1, c1] = stops[i];
    const [y0, c0] = stops[i - 1];
    if (y <= y1) {
      const f = (y - y0) / (y1 - y0);
      return [Math.round(c0[0] + (c1[0] - c0[0]) * f), Math.round(c0[1] + (c1[1] - c0[1]) * f), Math.round(c0[2] + (c1[2] - c0[2]) * f)];
    }
  }
  return stops[stops.length - 1][1];
}

/** The blocks across the sketch: the smallest of these that holds the way, the marks and a margin round the bot. */
const SPANS = [160, 240, 320, 480];

export function sketchSpan(input: Pick<SketchInput, "here" | "trail" | "marks">): number {
  let reach = 64;
  for (const p of input.trail) reach = Math.max(reach, Math.abs(p.x - input.here.x), Math.abs(p.z - input.here.z));
  for (const m of input.marks) reach = Math.max(reach, Math.abs(m.x - input.here.x), Math.abs(m.z - input.here.z));
  const need = 2 * (reach + 16);
  return SPANS.find((s) => s >= need) ?? SPANS[SPANS.length - 1];
}

export function renderSketch(space: SeenSpace, input: SketchInput): { png: Buffer; width: number; height: number; span: number; ms: number } {
  const started = Date.now();
  const size = input.size ?? 512;
  const span = sketchSpan(input);
  const perPixel = span / size;
  const x0 = input.here.x - span / 2;
  const z0 = input.here.z - span / 2;
  const rgb = new Uint8Array(size * size * 3);
  const toPx = (x: number, z: number): [number, number] => [(x - x0) / perPixel, (z - z0) / perPixel];
  // The columns seen, on a grid of the sketch's blocks: the floor's height, lava, a wall. Far off the
  // eyes' rays lie a few blocks apart along the ground, so a gap of up to 2 blocks between seen floors
  // is filled from its neighbours (drawn a little darker): the ground reads as ground, not as dots.
  const n = Math.ceil(span);
  const floorAt = new Float32Array(n * n).fill(NaN);
  const kind = new Uint8Array(n * n); // 0 unseen, 1 floor, 2 lava, 3 wall, 4 filled
  const gx0 = Math.floor(x0);
  const gz0 = Math.floor(z0);
  for (const c of space.columns.values()) {
    const gx = c.x - gx0;
    const gz = c.z - gz0;
    if (gx < 0 || gz < 0 || gx >= n || gz >= n) continue;
    const k = gx + gz * n;
    if (c.floor !== undefined && (c.lava === undefined || c.floor > c.lava)) {
      kind[k] = 1;
      floorAt[k] = c.floor;
    } else if (c.lava !== undefined) kind[k] = 2;
    else if (c.wall !== undefined) kind[k] = 3;
  }
  const filled = new Float32Array(floorAt);
  for (let gz = 0; gz < n; gz++) {
    for (let gx = 0; gx < n; gx++) {
      const k = gx + gz * n;
      if (kind[k] !== 0) continue;
      let sum = 0;
      let count = 0;
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          const x = gx + dx;
          const z = gz + dz;
          if (x < 0 || z < 0 || x >= n || z >= n) continue;
          const j = x + z * n;
          if (kind[j] === 1) {
            sum += floorAt[j];
            count++;
          }
        }
      }
      if (count >= 2) {
        kind[k] = 4;
        filled[k] = sum / count;
      }
    }
  }
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const gx = Math.floor(x0 + i * perPixel) - gx0;
      const gz = Math.floor(z0 + j * perPixel) - gz0;
      const k = gx >= 0 && gz >= 0 && gx < n && gz < n ? gx + gz * n : -1;
      const what = k >= 0 ? kind[k] : 0;
      let colour: Rgb = UNSEEN;
      if (what === 1) colour = floorColour(floorAt[k]);
      else if (what === 4) {
        const c = floorColour(filled[k]);
        colour = [Math.round(c[0] * 0.75), Math.round(c[1] * 0.75), Math.round(c[2] * 0.75)];
      } else if (what === 2) colour = LAVA;
      else if (what === 3) colour = WALL;
      const p = (i + j * size) * 3;
      rgb[p] = colour[0];
      rgb[p + 1] = colour[1];
      rgb[p + 2] = colour[2];
    }
  }
  // A faint grid every 32 blocks, for the distances.
  for (let g = Math.ceil(x0 / 32) * 32; g < x0 + span; g += 32) {
    const [px] = toPx(g, 0);
    for (let j = 0; j < size; j += 3) fillRect(rgb, size, size, Math.round(px), j, 1, 1, [70, 70, 90]);
  }
  for (let g = Math.ceil(z0 / 32) * 32; g < z0 + span; g += 32) {
    const [, py] = toPx(0, g);
    for (let i = 0; i < size; i += 3) fillRect(rgb, size, size, i, Math.round(py), 1, 1, [70, 70, 90]);
  }
  // The way, then the bot and its heading.
  for (let n = 1; n < input.trail.length; n++) {
    const [ax, ay] = toPx(input.trail[n - 1].x, input.trail[n - 1].z);
    const [bx, by] = toPx(input.trail[n].x, input.trail[n].z);
    drawLine(rgb, size, size, ax, ay, bx, by, [255, 255, 255], 2);
  }
  for (const a of input.avoid ?? []) {
    const [ax, ay] = toPx(a.x, a.z);
    drawLine(rgb, size, size, ax - 8, ay - 8, ax + 8, ay + 8, [230, 30, 30], 3);
    drawLine(rgb, size, size, ax - 8, ay + 8, ax + 8, ay - 8, [230, 30, 30], 3);
  }
  const [hx, hy] = toPx(input.here.x, input.here.z);
  const rad = (input.heading * Math.PI) / 180;
  drawLine(rgb, size, size, hx, hy, hx + Math.sin(rad) * 22, hy - Math.cos(rad) * 22, [0, 230, 255], 3);
  fillRect(rgb, size, size, Math.round(hx) - 5, Math.round(hy) - 5, 11, 11, [0, 230, 255]);
  fillRect(rgb, size, size, Math.round(hx) - 2, Math.round(hy) - 2, 5, 5, [0, 0, 0]);
  // The options, lettered, each with a thin line from the bot.
  for (const m of input.marks) {
    const [mx, my] = toPx(m.x + 0.5, m.z + 0.5);
    drawLine(rgb, size, size, hx, hy, mx, my, [255, 255, 0], 1);
    drawLabel(rgb, size, size, mx, my, m.label, 2, [255, 255, 255], [20, 20, 120]);
  }
  // Leads with no place: an arrow toward the edge.
  for (const l of input.leads ?? []) {
    const r = (l.bearing * Math.PI) / 180;
    const ex = hx + Math.sin(r) * size * 0.42;
    const ey = hy - Math.cos(r) * size * 0.42;
    drawLine(rgb, size, size, hx, hy, ex, ey, [255, 120, 255], 2);
    drawLabel(rgb, size, size, ex, ey, l.label, 2, [255, 255, 255], [120, 20, 120]);
  }
  // North, and the scale.
  drawLabel(rgb, size, size, size / 2, 10, "N", 2, [255, 255, 255], [0, 0, 0]);
  const bar = 32 / perPixel;
  fillRect(rgb, size, size, 10, size - 14, Math.round(bar), 3, [255, 255, 255]);
  drawText(rgb, size, size, 14 + Math.round(bar), size - 20, "32", 2, [255, 255, 255]);
  const caption = `${Math.round(span)} BLOCKS`;
  drawText(rgb, size, size, size - textWidth(caption, 2) - 8, size - 20, caption, 2, [200, 200, 200]);
  const png = encodePng(size, size, rgb);
  return { png, width: size, height: size, span, ms: Date.now() - started };
}
