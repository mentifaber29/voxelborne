// Round xh1 (docs/phases/xh1.md). The owner's word (2026-12-12, translated): "he may only hit or dig what he is looking at right
// now, in his direct line of sight"; the case: animals hit through grass. vanilla.ts's reach rule read sight with mineflayer's
// world.raycast, which meets collision shapes only: grass, flowers, crops, saplings, vines and the like have none, so the body hit a
// chicken standing in grass, and dug a block behind a flower, through them.
//
// What the 1.21.11 client does: the crosshair is a ray from the eyes along the look that meets the blocks' outlines, fluids
// not counted, up to the block reach; an entity on the ray is taken only when it is nearer than the block met (distance
// squared below the block hit's). A ray that starts inside an outline meets it at once. A left click on a block starts its
// breaking, and the client breaks at once a block whose progress reaches 1 at the start: a plant of hardness 0. Held down, the
// breaking goes on only while the crosshair stays on that block; off it, the breaking is stopped.
//
// The rule (vanilla.ts, under every caller):
// - A hit (bot.attack): the ray it goes along (the look asked when it meets the target within reach, else the reach rule's point)
//   meets an outline before the target's box: the look is turned to a part of the box the crosshair meets first (`planHit`),
//   else the click goes to what is in the way: a plant (`plantClick`: vegetation, snow, coral, fire, at most 0.2 hard) is broken
//   (the body's dig of it, the look on it), the hit not made; anything else (a torch, a sign, a rail) holds the hit. Both are no
//   error: bot.attack returns as after a hit (nm1's held hit), and the caller's next swing hits.
// - A dig (bot.dig): the point the dig aims at is one no outline stands before (the target's own cell not counted); with none, a
//   plant in the way is dug first, then the block; anything else refuses the dig ("in the crosshair's way").
// Left out (LEFT_OUT): the cobweb (20e4/20e6 keep their own rule for digs; a dig of the web itself is met on it: aim.ts webDigKnobs,
// web1), the portals' planes (the dragon's fountain, a portal's piglins), powder snow and the structure void.
// crosshairKnobs.on (XH1=off: the line, hits and digs through them).
// snow1 (docs/phases/snow1.md, the owner's word of 2026-12-13: the bot sinks in powder snow, and inside it sees nothing but the
// block it is in): powder snow is in the rule. In the 1.21.11 game the block has a collision shape of its own (none, but for
// leather boots or a fall of more than 2.5) and a visual shape of its own (none), but not an outline of its own: a full cube,
// which the crosshair's ray meets, at once from inside. So a player whose eyes are in it hits and digs nothing
// but it, and one outside meets it before what is behind. A click breaks it on the way (0.25 hard: 8 ticks by hand), as a plant:
// held fast, a player's click goes through it in a few ticks; held for good, a body sunk in it would never strike back.
// powderSnowKnobs.on (SNOW1=off: the line, left out: hits and digs through it).
import { Vec3 } from "vec3";
import { SHIFTED_IN_CELL, OUTLINE_SHAPES, type Box6 } from "./outlineShapes";
import { boxPoints, rayEntry, type Box } from "./neutralSwing";

function knobsFromEnv(): { on: boolean } {
  const v = (process.env.XH1 ?? "").trim().toLowerCase();
  return { on: !(v === "off" || v === "line") };
}

/** xh1: the outline rule under hits and digs; off, the line 8971e414 (through grass, flowers and the like). */
export const crosshairKnobs = knobsFromEnv();

/** snow1: powder snow in the rule, broken on the way (see the top); off, left out as xh1 had it. */
export const powderSnowKnobs = { on: (process.env.SNOW1 ?? "on").trim().toLowerCase() !== "off" };

/** Blocks the rule leaves out (see the top). */
const LEFT_OUT = new Set(["cobweb", "nether_portal", "end_portal", "end_gateway", "powder_snow", "structure_void"]);
const leftOut = (name: string): boolean => LEFT_OUT.has(name) && !(name === "powder_snow" && powderSnowKnobs.on);

/** A block as the world gives it: its name, its collision shapes, its state's properties. */
export interface CellBlock {
  name: string;
  shapes?: readonly unknown[] | null;
  getProperties?: () => Record<string, unknown>;
}

/**
 * The client's XZ offset of a block in its cell at (x, z) (the column's hash, as bamboo.ts xzOffset: its low nibbles to
 * -0.25..0.25), clamped to `max`. Checked against the probe's 16 positions per flower in crosshair.test.ts.
 */
export function offsetXZ(x: number, z: number, max = 0.25): [number, number] {
  let l = BigInt.asIntN(64, BigInt(Math.imul(x, 3129871)) ^ (BigInt(z) * 116129781n));
  l = BigInt.asIntN(64, l * l * 42317861n + l * 11n) >> 16n;
  const f = (v: bigint): number => Math.max(-max, Math.min(max, (Math.fround(Number(v & 15n) / 15) - 0.5) * 0.5));
  return [f(l), f(l >> 8n)];
}

/**
 * The outline boxes of a block with no collision shape, in its cell before the offset; null for a block with a collision shape,
 * one not in the table, or one left out.
 */
export function outlineOf(block: CellBlock): readonly Box6[] | null {
  if (leftOut(block.name)) return null;
  if (block.shapes && block.shapes.length > 0) return null;
  const entry = OUTLINE_SHAPES[block.name];
  if (!entry) return null;
  if (entry.boxes) return entry.boxes;
  const props = block.getProperties?.() ?? {};
  const by = entry.by ?? [];
  const key = by.map((p) => `${p}=${String(props[p])}`).join(",");
  const listed = entry.table?.[key];
  if (listed) return listed;
  if (!entry.base) return null;
  const out: Box6[] = [...entry.base];
  for (const p of by) out.push(...(entry.parts?.[`${p}=${String(props[p])}`] ?? []));
  return out.length > 0 ? out : null;
}

/** The outline boxes of the block at (x, y, z) in the world, offset as the client has them; null when it has none. */
export function outlineAt(block: CellBlock | null, x: number, y: number, z: number): Box[] | null {
  if (!block) return null;
  const boxes = outlineOf(block);
  if (!boxes) return null;
  const [ox, oz] = SHIFTED_IN_CELL.has(block.name) ? offsetXZ(x, z) : [0, 0];
  return boxes.map((b) => ({ min: new Vec3(x + b[0] + ox, y + b[1], z + b[2] + oz), max: new Vec3(x + b[3] + ox, y + b[4], z + b[5] + oz) }));
}

/** What the crosshair meets of an outline: the cell, its block's name, how far along the line. */
export interface OutlineHit {
  cell: Vec3;
  name: string;
  distance: number;
}

type BlockAt = (x: number, y: number, z: number) => CellBlock | null;

/**
 * xh1 (pure): the first outline of a block with no collision shape on the line from `from` to `to` (inside one at `from`: met at
 * once, as the client's clip), the cells `skip` says not counted; null when the line meets none. The cells are walked in order
 * (Amanatides-Woo), so the first met is the nearest.
 */
export function outlineOnLine(blockAt: BlockAt, from: Vec3, to: Vec3, skip?: (cell: Vec3) => boolean): OutlineHit | null {
  const d = to.minus(from);
  const length = d.norm();
  if (length < 1e-9) return null;
  const dir = d.scaled(1 / length);
  let x = Math.floor(from.x);
  let y = Math.floor(from.y);
  let z = Math.floor(from.z);
  const step = { x: Math.sign(dir.x), y: Math.sign(dir.y), z: Math.sign(dir.z) };
  const next = (p: number, c: number, s: number, v: number): number => (s === 0 ? Infinity : ((s > 0 ? c + 1 : c) - p) / v);
  let tMax = { x: next(from.x, x, step.x, dir.x), y: next(from.y, y, step.y, dir.y), z: next(from.z, z, step.z, dir.z) };
  const tDelta = { x: step.x === 0 ? Infinity : 1 / Math.abs(dir.x), y: step.y === 0 ? Infinity : 1 / Math.abs(dir.y), z: step.z === 0 ? Infinity : 1 / Math.abs(dir.z) };
  const cells = Math.ceil(Math.abs(d.x)) + Math.ceil(Math.abs(d.y)) + Math.ceil(Math.abs(d.z)) + 3;
  for (let i = 0; i < cells; i++) {
    const cell = new Vec3(x, y, z);
    if (!skip?.(cell)) {
      const boxes = outlineAt(blockAt(x, y, z), x, y, z);
      if (boxes) {
        let best: number | null = null;
        for (const box of boxes) {
          const t = rayEntry(from, dir, box);
          if (t !== null && t <= length + 1e-9 && (best === null || t < best)) best = t;
        }
        if (best !== null) return { cell, name: blockAt(x, y, z)?.name ?? "block", distance: best };
      }
    }
    const tNext = Math.min(tMax.x, tMax.y, tMax.z);
    if (tNext > length) break;
    if (tMax.x === tNext) {
      x += step.x;
      tMax = { ...tMax, x: tMax.x + tDelta.x };
    } else if (tMax.y === tNext) {
      y += step.y;
      tMax = { ...tMax, y: tMax.y + tDelta.y };
    } else {
      z += step.z;
      tMax = { ...tMax, z: tMax.z + tDelta.z };
    }
  }
  return null;
}

/** Plants and the like a player's click breaks on the way to what is behind (with `plantClick`'s hardness). */
const PLANT =
  /(^|_)(grass|seagrass|fern|bush|sapling|propagule|flower|flowers|tulip|orchid|allium|bluet|daisy|rose|dandelion|poppy|torchflower|eyeblossom|cornflower|sunflower|lilac|peony|valley|mushroom|fungus|roots|sprouts|kelp|kelp_plant|vine|vines|vines_plant|lichen|vein|petals|litter|dripleaf|dripleaf_stem|moss|moss_carpet|cane|wheat|carrots|potatoes|beetroots|stem|wart|crop|plant|coral|coral_fan|coral_wall_fan|snow|frogspawn|blossom|clump|fire)$/;

/**
 * xh1 (pure): whether a click on the block in the crosshair breaks it on the way to what is behind, as the body does it: a plant or
 * the like (PLANT) of hardness 0.2 at most (at once, or a few ticks: a vine, snow); never a torch, a rail, a sign, redstone or a
 * tripwire, whose break the rule does not make (the hit is held, the dig refused).
 */
export function plantClick(name: string, hardness: number | null | undefined): boolean {
  if (name === "powder_snow" && powderSnowKnobs.on) return true;
  if (hardness === null || hardness === undefined || hardness < 0 || hardness > 0.2) return false;
  return PLANT.test(name);
}

/** A hit's plan under the rule: as asked, the look turned to `point` first, the plant in the way broken, or held. */
export type HitPlan = { kind: "asIs" } | { kind: "turn"; point: Vec3; past: OutlineHit } | { kind: "break"; plant: OutlineHit } | { kind: "held"; blocker: OutlineHit };

/**
 * xh1 (pure): a hit at `box` from `eyes`. `asked` the look asked (a unit ray), `reachPoint` the reach rule's point (a ray free of
 * collision shapes), `outline` the first outline on a line, `free` no collision shape on a line, `breaks` whether a click breaks
 * that block. Within `reach` (3).
 */
export function planHit(
  eyes: Vec3,
  box: Box,
  asked: Vec3,
  reachPoint: Vec3 | null,
  outline: (from: Vec3, to: Vec3) => OutlineHit | null,
  free: (from: Vec3, to: Vec3) => boolean,
  breaks: (hit: OutlineHit) => boolean,
  reach = 3
): HitPlan {
  const tAsked = rayEntry(eyes, asked, box);
  let entry: Vec3 | null = tAsked !== null && tAsked <= reach ? eyes.plus(asked.scaled(tAsked)) : null;
  if (!entry && reachPoint) {
    const dir = reachPoint.minus(eyes).normalize();
    const t = rayEntry(eyes, dir, box);
    entry = t !== null ? eyes.plus(dir.scaled(t)) : reachPoint;
  }
  if (!entry) return { kind: "asIs" };
  const first = outline(eyes, entry);
  if (!first) return { kind: "asIs" };
  for (const p of boxPoints(eyes, box, entry)) {
    const d = p.minus(eyes);
    const len = d.norm();
    if (len < 1e-6) continue;
    const dir = d.scaled(1 / len);
    const t = rayEntry(eyes, dir, box);
    if (t === null || t > reach) continue;
    const at = eyes.plus(dir.scaled(t));
    if (!free(eyes, at) || outline(eyes, at)) continue;
    return { kind: "turn", point: at, past: first };
  }
  return breaks(first) ? { kind: "break", plant: first } : { kind: "held", blocker: first };
}

/** xh1: what the rule did on this bot (for a test and the record). */
export interface CrosshairReport {
  /** Hits with the look turned to a part of the target no outline stands before. */
  reaimed: number;
  /** Clicks that broke a plant in the way instead of the hit. */
  broken: number;
  /** Hits held: a block not broken by the rule in the way, the shield up, or a plant's break still going on. */
  held: number;
  /** Digs that dug a plant in the way first. */
  digPlants: number;
  /** Digs aimed at another point of the block, past an outline. */
  digPast: number;
  /** Digs refused: something not a plant in the way of every point. */
  digRefused: number;
}

const REPORTS = new WeakMap<object, CrosshairReport>();

/** xh1: the count on this bot. */
export function crosshairReport(bot: object): CrosshairReport {
  let r = REPORTS.get(bot);
  if (!r) {
    r = { reaimed: 0, broken: 0, held: 0, digPlants: 0, digPast: 0, digRefused: 0 };
    REPORTS.set(bot, r);
  }
  return r;
}

/** xh1: the count begun anew (a test's rep). */
export function resetCrosshair(bot: object): void {
  REPORTS.delete(bot);
}
