import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { normalizeDimension } from "../core/worldState";
import { biomeAt } from "./biome";
import { drawLabel, drawLine } from "./glyphs";
import { encodePng } from "./png";
import { seeThroughName, eyePosition, viewDistance } from "./sight";

/**
 * An image of the bot's own view (phase 5g, the cost test of B.3): a ray per pixel from the eyes
 * through the loaded blocks, each block a flat colour by its kind, shaded by its face and by the
 * light in front of it, fading into the fog or the sky at the view distance; mobs as coloured boxes.
 * No dependency (the rendering is plain arithmetic, the PNG zlib): a headless WebGL view
 * (prismarine-viewer through node-canvas-webgl or a headless browser) would look like the game but
 * needs native or browser downloads, and on this machine the CPU is shared with five servers.
 */

export interface ViewOptions {
  width?: number;
  height?: number;
  /** Vertical field of view in degrees (the game's default 70). */
  fov?: number;
  /** mineflayer's yaw and pitch in radians; default where the bot looks. */
  yaw?: number;
  pitch?: number;
  /** How far the rays go; default the view distance (the Nether's fog: 80). */
  maxDistance?: number;
  /** Labels drawn where these points are in the view (5v: the search's options), when in front and inside it. */
  marks?: ReadonlyArray<{ x: number; y: number; z: number; label: string }>;
  /** A caption in the top-left corner (5v: the view's direction). */
  caption?: string;
}

export interface ViewImage {
  png: Buffer;
  width: number;
  height: number;
  ms: number;
  /** Cells looked up, for the cost. */
  steps: number;
}

type Rgb = [number, number, number];

const PALETTE: Array<[RegExp, Rgb]> = [
  [/^grass_block$/, [95, 140, 55]],
  [/^(short_grass|tall_grass|fern|large_fern|bush)$/, [80, 130, 50]],
  [/leaves$/, [55, 100, 40]],
  [/^(dirt|coarse_dirt|rooted_dirt|farmland|dirt_path|podzol|mycelium)$/, [130, 95, 65]],
  [/^(mud|packed_mud|mud_bricks)$/, [90, 75, 70]],
  [/^(sand|sandstone|smooth_sandstone|cut_sandstone|suspicious_sand)$/, [218, 206, 160]],
  [/^(red_sand|red_sandstone)$/, [190, 102, 33]],
  [/^(gravel|suspicious_gravel)$/, [130, 125, 122]],
  [/^(clay)$/, [160, 166, 179]],
  [/terracotta$/, [152, 94, 67]],
  [/_log$|_wood$|stem$|hyphae$/, [105, 82, 52]],
  [/_planks$|_slab$|_stairs$|_fence$|crafting_table|chest|barrel|bookshelf/, [160, 130, 80]],
  [/^(snow|snow_block|powder_snow)$/, [240, 248, 250]],
  [/ice$/, [150, 185, 250]],
  [/^water$|^bubble_column$|kelp|seagrass/, [60, 100, 220]],
  [/^lava$/, [230, 100, 20]],
  [/^(deepslate|cobbled_deepslate|polished_deepslate|deepslate_.*|tuff.*|reinforced_deepslate)$/, [78, 78, 84]],
  [/^(stone|cobblestone|mossy_cobblestone|andesite|polished_andesite|stone_bricks|smooth_stone|furnace|.*_ore)$/, [125, 125, 125]],
  [/^(diorite|polished_diorite|calcite)$/, [190, 190, 188]],
  [/^(granite|polished_granite)$/, [150, 105, 85]],
  [/^bedrock$/, [70, 70, 70]],
  [/^netherrack$|^nether_quartz_ore$|^nether_gold_ore$/, [105, 42, 42]],
  [/^(nether_bricks|nether_brick_.*|cracked_nether_bricks|chiseled_nether_bricks)$/, [60, 30, 45]],
  [/^red_nether_bricks/, [70, 8, 10]],
  [/^(soul_sand|soul_soil)$/, [82, 63, 50]],
  [/^(basalt|polished_basalt|smooth_basalt)$/, [75, 74, 80]],
  [/blackstone/, [42, 36, 42]],
  [/^magma_block$/, [150, 70, 30]],
  [/^glowstone$|^shroomlight$|^ochre_froglight$/, [235, 190, 110]],
  [/^crimson_nylium$/, [130, 30, 30]],
  [/^warped_nylium$/, [40, 115, 100]],
  [/^nether_wart_block$/, [118, 5, 5]],
  [/^warped_wart_block$/, [22, 120, 122]],
  [/^(end_stone|end_stone_bricks)$/, [220, 222, 160]],
  [/^(obsidian|crying_obsidian)$/, [20, 15, 30]],
  [/purpur/, [170, 125, 170]],
  [/^spawner$/, [30, 40, 50]],
  [/wool$|concrete$|carpet$/, [200, 200, 200]],
  [/^(torch|wall_torch|lantern|campfire|fire|soul_fire|soul_torch|soul_lantern)$/, [255, 200, 90]],
  [/flower|tulip|poppy|dandelion|orchid|allium|azure|daisy|cornflower|lily|rose/, [200, 80, 90]]
];

const EMISSIVE = /^(lava|glowstone|shroomlight|magma_block|torch|wall_torch|lantern|soul_lantern|fire|soul_fire|campfire|soul_campfire|sea_lantern|jack_o_lantern|ochre_froglight|end_rod|nether_portal)$/;

function colourOf(name: string): Rgb {
  for (const [pattern, rgb] of PALETTE) if (pattern.test(name)) return rgb;
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return [90 + (h % 100), 90 + ((h >> 8) % 100), 90 + ((h >> 16) % 100)];
}

/** Fog and sky colours by biome (the game's own fog colours for the Nether's). */
const NETHER_FOG: Record<string, Rgb> = { nether_wastes: [51, 8, 8], crimson_forest: [51, 3, 3], warped_forest: [26, 5, 26], soul_sand_valley: [27, 71, 69], basalt_deltas: [104, 95, 112] };

interface Cell {
  name: string;
  /** Hidden by it: an opaque block; water and see-through blocks only tint. */
  solid: boolean;
  water: boolean;
  rgb: Rgb;
  emissive: boolean;
}

/** Shading by the face hit: top full, the sides darker, the bottom darkest (as the game shades). */
const FACE_SHADE = [0.6, 0.6, 1.0, 0.5, 0.8, 0.8];

export function renderView(bot: Bot, options: ViewOptions = {}): ViewImage {
  const view = prepareView(bot, options);
  view.rows(0, view.height);
  return view.finish();
}

/**
 * The same view rendered a few rows at a time with the event loop let run between (5v): one view
 * takes 200 to 1,100 ms of a core, and the fortress search renders several at a decision point
 * while the bot's physics and keepalives must go on. `sliceMs` is the most one slice holds the loop.
 */
export async function renderViewAsync(bot: Bot, options: ViewOptions = {}, sliceMs = 40): Promise<ViewImage> {
  const view = prepareView(bot, options);
  let j = 0;
  while (j < view.height) {
    const t0 = Date.now();
    let rows = 0;
    while (j < view.height && (rows === 0 || Date.now() - t0 < sliceMs)) {
      view.rows(j, j + 4);
      j += 4;
      rows += 4;
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  // Its ms: the time it held the loop (its slices), not the time between them.
  return view.finish();
}

interface PreparedView {
  width: number;
  height: number;
  /** Renders rows j0 to j1 (not included). */
  rows(j0: number, j1: number): void;
  /** Outlines, labels, the PNG. */
  finish(): ViewImage;
}

function prepareView(bot: Bot, options: ViewOptions): PreparedView {
  const started = Date.now();
  const width = options.width ?? 384;
  const height = options.height ?? 216;
  const fov = ((options.fov ?? 70) * Math.PI) / 180;
  const yaw = options.yaw ?? bot.entity.yaw;
  const pitch = options.pitch ?? bot.entity.pitch;
  const maxDistance = options.maxDistance ?? viewDistance(bot);
  const eye = eyePosition(bot);
  const dimension = normalizeDimension(bot.game?.dimension);
  const nether = dimension === "the_nether";
  const end = dimension === "the_end";
  const night = !nether && !end && !bot.time.isDay;
  const biome = biomeAt(bot, eye);
  const sky: Rgb = nether ? (NETHER_FOG[biome] ?? [51, 8, 8]) : end ? [20, 14, 26] : night ? [12, 14, 32] : [125, 170, 250];
  const fogStart = nether ? maxDistance * 0.1 : maxDistance * 0.7;
  // The game's default brightness lifts dark places: the Nether reads red-brown, not black.
  const ambient = nether ? 0.6 : end ? 0.45 : 0.12;
  const dayLight = night ? 0.25 : 1;

  // The camera: forward, right and up from the yaw and pitch (north is -z, yaw grows to the west).
  const forward = new Vec3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  const right = new Vec3(Math.cos(yaw), 0, -Math.sin(yaw));
  const up = new Vec3(right.y * forward.z - right.z * forward.y, right.z * forward.x - right.x * forward.z, right.x * forward.y - right.y * forward.x);
  const tanV = Math.tan(fov / 2);
  const tanH = tanV * (width / height);

  const cells = new Map<number, Cell>();
  const registry = bot.registry as unknown as { blocksByStateId: Record<number, { name: string }> };
  const cellAt = (id: number): Cell => {
    let c = cells.get(id);
    if (!c) {
      const name = registry.blocksByStateId[id]?.name ?? "air";
      const air = name === "air" || name === "cave_air" || name === "void_air" || name === "light" || name === "barrier" || name === "structure_void";
      const water = name === "water" || name === "bubble_column";
      c = { name, solid: !air && !water && !seeThroughName(name), water, rgb: colourOf(name), emissive: EMISSIVE.test(name) };
      cells.set(id, c);
    }
    return c;
  };
  const world = bot.world as unknown as { getBlockStateId(p: Vec3): number | null | undefined; getSkyLight?(p: Vec3): number; getBlockLight?(p: Vec3): number };

  // Mobs and players in reach, as boxes.
  const boxes = Object.values(bot.entities)
    .filter((e) => e !== bot.entity && e.position && e.position.distanceTo(eye) <= maxDistance && e.name !== "item" && e.name !== "experience_orb")
    .map((e) => {
      const w = (e.width ?? 0.6) / 2;
      const kind = String(e.type);
      const rgb: Rgb = kind === "player" ? [60, 90, 220] : kind === "hostile" ? [200, 40, 40] : kind === "animal" || kind === "passive" ? [200, 170, 130] : [170, 170, 170];
      return { min: [e.position.x - w, e.position.y, e.position.z - w], max: [e.position.x + w, e.position.y + (e.height ?? 1.8), e.position.z + w], rgb };
    });

  const rgb = new Uint8Array(width * height * 3);
  const depth = new Float32Array(width * height);
  const cursor = new Vec3(0, 0, 0);
  const front = new Vec3(0, 0, 0);
  let steps = 0;
  let busy = Date.now() - started;
  const rows = (j0: number, j1: number): void => {
    const t0 = Date.now();
    for (let j = j0; j < Math.min(j1, height); j++) {
      const v = (1 - (2 * (j + 0.5)) / height) * tanV;
      for (let i = 0; i < width; i++) {
        const u = ((2 * (i + 0.5)) / width - 1) * tanH;
        let dx = forward.x + u * right.x + v * up.x;
        let dy = forward.y + u * right.y + v * up.y;
        let dz = forward.z + u * right.z + v * up.z;
        const len = Math.hypot(dx, dy, dz);
        dx /= len;
        dy /= len;
        dz /= len;
        // The nearest box the ray meets.
        let boxT = Infinity;
        let boxRgb: Rgb | null = null;
        for (const b of boxes) {
          let t0 = 0;
          let t1 = maxDistance;
          const o = [eye.x, eye.y, eye.z];
          const d = [dx, dy, dz];
          let ok = true;
          for (let a = 0; a < 3 && ok; a++) {
            if (Math.abs(d[a]) < 1e-9) {
              if (o[a] < b.min[a] || o[a] > b.max[a]) ok = false;
            } else {
              let ta = (b.min[a] - o[a]) / d[a];
              let tb = (b.max[a] - o[a]) / d[a];
              if (ta > tb) [ta, tb] = [tb, ta];
              t0 = Math.max(t0, ta);
              t1 = Math.min(t1, tb);
              if (t0 > t1) ok = false;
            }
          }
          if (ok && t0 < boxT) {
            boxT = t0;
            boxRgb = b.rgb;
          }
        }
        // Through the cells (Amanatides and Woo).
        let x = Math.floor(eye.x);
        let y = Math.floor(eye.y);
        let z = Math.floor(eye.z);
        const stepX = dx > 0 ? 1 : -1;
        const stepY = dy > 0 ? 1 : -1;
        const stepZ = dz > 0 ? 1 : -1;
        const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
        const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
        const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;
        let tMaxX = dx !== 0 ? (dx > 0 ? x + 1 - eye.x : eye.x - x) * tDeltaX : Infinity;
        let tMaxY = dy !== 0 ? (dy > 0 ? y + 1 - eye.y : eye.y - y) * tDeltaY : Infinity;
        let tMaxZ = dz !== 0 ? (dz > 0 ? z + 1 - eye.z : eye.z - z) * tDeltaZ : Infinity;
        let t = 0;
        let face = 2;
        let water = 0;
        let colour: Rgb = sky;
        let hitT = maxDistance;
        let px = x;
        let py = y;
        let pz = z;
        for (;;) {
          if (t > maxDistance || t > boxT) break;
          cursor.set(x, y, z);
          steps += 1;
          const id = world.getBlockStateId(cursor);
          if (id === null || id === undefined) break;
          const c = cellAt(id);
          if (c.water) water = Math.min(0.7, water + 0.08);
          else if (c.solid) {
            // The light in the cell in front of the face, as the game lights a face.
            front.set(px, py, pz);
            const sky15 = world.getSkyLight?.(front) ?? 15;
            const block15 = world.getBlockLight?.(front) ?? 0;
            const light = c.emissive ? 1 : Math.max(ambient, Math.pow(Math.max(block15 / 15, (sky15 / 15) * dayLight), 1.3));
            const shade = c.emissive ? 1 : FACE_SHADE[face] * light;
            colour = [c.rgb[0] * shade, c.rgb[1] * shade, c.rgb[2] * shade];
            hitT = t;
            break;
          }
          px = x;
          py = y;
          pz = z;
          if (tMaxX < tMaxY && tMaxX < tMaxZ) {
            x += stepX;
            t = tMaxX;
            tMaxX += tDeltaX;
            face = stepX > 0 ? 1 : 0;
          } else if (tMaxY < tMaxZ) {
            y += stepY;
            t = tMaxY;
            tMaxY += tDeltaY;
            face = stepY > 0 ? 3 : 2;
          } else {
            z += stepZ;
            t = tMaxZ;
            tMaxZ += tDeltaZ;
            face = stepZ > 0 ? 5 : 4;
          }
        }
        if (boxRgb && boxT < hitT) {
          colour = boxRgb;
          hitT = boxT;
        }
        // Water in between tints, the fog takes over toward the view distance.
        let [r, g, b] = colour;
        if (water > 0) {
          r = r * (1 - water) + 40 * water;
          g = g * (1 - water) + 70 * water;
          b = b * (1 - water) + 160 * water;
        }
        const fog = colour === sky ? 1 : Math.min(1, Math.max(0, (hitT - fogStart) / Math.max(1, maxDistance - fogStart)));
        depth[i + j * width] = colour === sky ? Infinity : hitT;
        const k = (i + j * width) * 3;
        rgb[k] = Math.round(r * (1 - fog) + sky[0] * fog);
        rgb[k + 1] = Math.round(g * (1 - fog) + sky[1] * fog);
        rgb[k + 2] = Math.round(b * (1 - fog) + sky[2] * fog);
      }
    }
    busy += Date.now() - t0;
  };
  const finish = (): ViewImage => {
    const t1 = Date.now();
    // Outlines where the distance jumps (an edge of a wall, a bridge, a tower against what is behind),
    // as a player reads shapes by their edges more than by their flat colour.
    for (let j = 0; j < height - 1; j++) {
      for (let i = 0; i < width - 1; i++) {
        const d = depth[i + j * width];
        const dr = depth[i + 1 + j * width];
        const dd = depth[i + (j + 1) * width];
        const jump = (a: number, b: number): boolean => (a === Infinity) !== (b === Infinity) || (a !== Infinity && b !== Infinity && Math.abs(a - b) > Math.max(1.5, 0.06 * Math.min(a, b)));
        if (jump(d, dr) || jump(d, dd)) {
          const k = (i + j * width) * 3;
          rgb[k] = Math.round(rgb[k] * 0.35);
          rgb[k + 1] = Math.round(rgb[k + 1] * 0.35);
          rgb[k + 2] = Math.round(rgb[k + 2] * 0.35);
        }
      }
    }
    // The labels (5v): each at its point's place in the view, a short stem down to the point.
    for (const mark of options.marks ?? []) {
      const d = new Vec3(mark.x - eye.x, mark.y - eye.y, mark.z - eye.z);
      const along = d.x * forward.x + d.y * forward.y + d.z * forward.z;
      if (along < 1) continue;
      const u = (d.x * right.x + d.y * right.y + d.z * right.z) / along / tanH;
      const v = (d.x * up.x + d.y * up.y + d.z * up.z) / along / tanV;
      if (Math.abs(u) > 1 || Math.abs(v) > 1) continue;
      const px = ((u + 1) / 2) * width;
      const py = ((1 - v) / 2) * height;
      const scale = width >= 400 ? 2 : 1;
      drawLine(rgb, width, height, px, py, px, py - 12 * scale, [255, 255, 255], scale);
      drawLabel(rgb, width, height, px, py - 12 * scale - 8 * scale, mark.label, scale, [255, 255, 255], [20, 20, 120]);
    }
    if (options.caption) drawLabel(rgb, width, height, 0, 0, options.caption, width >= 400 ? 2 : 1, [255, 255, 255], [0, 0, 0]);
    const png = encodePng(width, height, rgb);
    return { png, width, height, ms: busy + (Date.now() - t1), steps };
  };
  return { width, height, rows, finish };
}
