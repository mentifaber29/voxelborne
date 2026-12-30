import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { JUMP_TURN_DEG_PER_TICK, SETTLE_TICKS, aim, aimAt, installLookFirst, lookMeets, sentLookMeets, serverEyesOf } from "./aim";
import { bambooKnobs, stalkMiddle } from "./bamboo";
import { WEB_CUTTER_ONLY, carriesWebCutter, cobwebKnobs, firstWebCrossed, webCrossed } from "./cobweb";
import { dragonHead, isDragon } from "./dragon";
import { confirmDig, digConfirmKnobs, installHandHold, watchCell } from "./digConfirm";
import { noteDig } from "./digSpans";
import { watchDig, type DigWatchHooks } from "./digWatch";
import { ActionError } from "./errors";
import { floorDigKnobs, floorDigRefusal, minYOf } from "./floorDig";
import { voidAllowed } from "./voidDeath";
import { gazeFreePoint, guardGaze } from "./gaze";
import { directionOf, heldByCrosshair, lookAtPoint, sparingSwing, type Blocker } from "./neutralSwing";
import { crosshairKnobs, crosshairReport, outlineAt, outlineOnLine, planHit, plantClick, type CellBlock, type OutlineHit } from "./crosshair";
import { floatingDigRefusal, floatingPlaceRefusal } from "./floatingFloor";
import { placeRefusal } from "./noPlaceZone";
import { spawnDigRefusal, spawnPlaceRefusal } from "./spawnCell";
import { portalFrameRefusal } from "./portalFrame";
import { opensOnClick } from "./windows";
import { noteSwing } from "./strikeLog";
import { noteBlowDealt } from "./reactionLockCounts";
import { keepDigStop } from "./digStop";

/**
 * What a survival player can reach, as the vanilla client decides it: the crosshair picks the
 * first block whose shape the ray from the eyes meets within 4.5 (block_interaction_range), or an
 * entity whose box it meets within 3 (entity_interaction_range) before any block. A click places
 * against, digs or uses only what was picked, on the face the ray met. The vanilla server checks
 * the distance alone (with a block of slack), so a bot that does not look first can place against
 * the underside of the block it stands on, dig a block behind another one, open a chest through a
 * wall and hit a mob behind glass. This module refuses all of those for every caller: our actions,
 * the reflexes and the pathfinder's own digging and scaffolding.
 */
export const BLOCK_INTERACTION_RANGE = 4.5;
export const ENTITY_INTERACTION_RANGE = 3;
const EYE_HEIGHT = 1.62;

/** The six faces, with prismarine's face numbers (as `raycast` reports them) and a name. */
const FACES = [
  { v: new Vec3(0, -1, 0), n: 0, name: "underside" },
  { v: new Vec3(0, 1, 0), n: 1, name: "top" },
  { v: new Vec3(0, 0, -1), n: 2, name: "north face" },
  { v: new Vec3(0, 0, 1), n: 3, name: "south face" },
  { v: new Vec3(-1, 0, 0), n: 4, name: "west face" },
  { v: new Vec3(1, 0, 0), n: 5, name: "east face" }
];

function faceOf(v: Vec3Like): (typeof FACES)[number] {
  const f = FACES.find((x) => x.v.x === Math.sign(v.x) && x.v.y === Math.sign(v.y) && x.v.z === Math.sign(v.z));
  if (!f) throw new ActionError("invalid_argument", `not a block face: (${v.x}, ${v.y}, ${v.z})`);
  return f;
}

export function faceName(v: Vec3Like): string {
  return faceOf(v).name;
}

/** A place on a block the eyes see: the face, the point the ray meets, and how far it is. */
export interface Sight {
  face: Vec3;
  point: Vec3;
  distance: number;
}

type World = Bot["world"];
type RayHit = Block & { face: number; intersect: Vec3 };

function raycast(world: World, from: Vec3, to: Vec3): { hit: RayHit | null; distance: number } {
  const delta = to.minus(from);
  const distance = delta.norm();
  if (distance < 1e-6) return { hit: null, distance };
  const hit = world.raycast(from, delta.scaled(1 / distance), distance + 1e-3) as RayHit | null;
  return { hit, distance };
}

/** No collision shape on the line from `from` to `to` (the reach rule's ray). */
function collisionFree(world: World, from: Vec3, to: Vec3): boolean {
  const { hit, distance } = raycast(world, from, to);
  return !hit || hit.intersect.distanceTo(from) >= distance - 1e-3;
}

/**
 * xh1 (crosshair.ts): the first outline of a block with no collision shape (grass, a flower, a torch) on the line from `from` to
 * `to`, the cell `skip` not counted; null with the knob off or none met.
 */
function outlineBefore(bot: Bot, from: Vec3, to: Vec3, skip?: Vec3): OutlineHit | null {
  if (!crosshairKnobs.on) return null;
  return outlineOnLine((x, y, z) => bot.blockAt(new Vec3(x, y, z)) as CellBlock | null, from, to, skip ? (c) => c.equals(skip) : undefined);
}

/** xh1: a click breaks the block of this outline hit on the way (crosshair.ts plantClick). */
function clickBreaks(bot: Bot, hit: OutlineHit): boolean {
  return plantClick(hit.name, bot.registry?.blocksByName?.[hit.name]?.hardness);
}

/**
 * The middle of a face of the cube at `pos`, then eight points towards its edges, and last the
 * point of the face nearest to the eyes (just inside its edge): at the edge of reach only that
 * one may be within 4.5, as a player aiming at the near edge finds.
 */
function facePoints(pos: Vec3, face: Vec3, eye?: Vec3): Vec3[] {
  const points: Vec3[] = [];
  const steps = [0.5, 0.12, 0.88];
  const side = (c: number): number => (c > 0 ? 1 : 0);
  for (const a of steps) {
    for (const b of steps) {
      if (face.x !== 0) points.push(pos.offset(side(face.x), a, b));
      else if (face.y !== 0) points.push(pos.offset(a, side(face.y), b));
      else points.push(pos.offset(a, b, side(face.z)));
    }
  }
  if (eye) {
    const near = (v: number, lo: number): number => Math.max(lo + 0.005, Math.min(lo + 0.995, v));
    const p = new Vec3(near(eye.x, pos.x), near(eye.y, pos.y), near(eye.z, pos.z));
    if (face.x !== 0) p.x = pos.x + side(face.x);
    else if (face.y !== 0) p.y = pos.y + side(face.y);
    else p.z = pos.z + side(face.z);
    points.push(p);
  }
  return points;
}

/** The eyes are outside the plane of this face of the cube at `pos`: only then can it face them. */
function facesTheEyes(eye: Vec3, pos: Vec3, face: Vec3): boolean {
  if (face.x !== 0) return (eye.x - (pos.x + (face.x > 0 ? 1 : 0))) * face.x > 1e-6;
  if (face.y !== 0) return (eye.y - (pos.y + (face.y > 0 ? 1 : 0))) * face.y > 1e-6;
  return (eye.z - (pos.z + (face.z > 0 ? 1 : 0))) * face.z > 1e-6;
}

/**
 * The half width of the post of a block that stands in its cell as a post 1.5 high to walk into but
 * only 1 high to the eye (a fence, a stone wall, bars, a pane): its collision is 1.5 high, the shape a
 * player's crosshair meets (its outline) is the post 1 high (5w).
 */
export function postHalfWidth(name: string): number | null {
  if (/_fence$/.test(name)) return 2 / 16;
  if (/_wall$/.test(name)) return 4 / 16;
  if (name === "iron_bars" || /_pane$/.test(name)) return 1 / 16;
  return null;
}

/**
 * The top of a fence's post as a player sees it (5w, the blaze cage builds on the fortress's fences):
 * the crosshair meets the outline, the post's top 1 above the cell's floor, not the 1.5 high collision
 * the client's ray here is made of. Seen when the eyes are above that top and a ray to it meets nothing
 * but the fence itself first, entered above its outline's top (a ray that meets it lower meets its
 * post's or bar's side in the game).
 */
function postTopSight(world: World, eye: Vec3, pos: Vec3, half: number, reach: number): { sight: Sight } | { why: string } {
  const top = pos.y + 1;
  if (eye.y <= top + 1e-6) return { why: "its post's top is above the eyes" };
  let nearest = Number.POSITIVE_INFINITY;
  let blocker: RayHit | null = null;
  for (const [a, b] of [[0, 0], [-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) {
    const point = new Vec3(pos.x + 0.5 + a * half, top, pos.z + 0.5 + b * half);
    const { hit, distance } = raycast(world, eye, point);
    nearest = Math.min(nearest, distance);
    if (distance > reach) continue;
    if (!hit || (hit.position.equals(pos) && hit.intersect.y >= top - 1e-3)) return { sight: { face: new Vec3(0, 1, 0), point, distance } };
    if (!hit.position.equals(pos)) blocker ??= hit;
  }
  if (nearest > reach) return { why: `its post's top is ${nearest.toFixed(1)} from the eyes, beyond the ${reach} a player reaches` };
  if (blocker) return { why: `${blocker.name} at (${blocker.position.x}, ${blocker.position.y}, ${blocker.position.z}) is in the way of its post's top` };
  return { why: "its post's top cannot be seen from the eyes (its side is met first)" };
}

/**
 * Why a face of a block cannot be clicked from `eye`, or null when it can (with where). 20e4: with `accept`, a point the ray meets
 * on the face is taken only when `accept` says so (pastWebs: a line past every cobweb).
 */
export function faceSight(world: World, eye: Vec3, pos: Vec3, face: Vec3Like, reach = BLOCK_INTERACTION_RANGE, accept?: (point: Vec3) => boolean): { sight: Sight } | { why: string } {
  const f = faceOf(face);
  if (f.v.y === 1) {
    const block = world.getBlock(pos) as Block | null;
    const half = block ? postHalfWidth(block.name) : null;
    if (half !== null) return postTopSight(world, eye, pos, half, reach);
  }
  if (!facesTheEyes(eye, pos, f.v)) return { why: `its ${f.name} faces away from the eyes` };
  let nearest = Number.POSITIVE_INFINITY;
  let blocker: RayHit | null = null;
  for (const point of facePoints(pos, f.v, eye)) {
    const { hit, distance } = raycast(world, eye, point);
    nearest = Math.min(nearest, distance);
    if (distance > reach) continue;
    if (hit && hit.position.equals(pos) && hit.face === f.n) {
      if (accept && !accept(hit.intersect)) continue;
      return { sight: { face: f.v.clone(), point: hit.intersect.clone(), distance } };
    }
    if (hit && !hit.position.equals(pos)) blocker ??= hit;
  }
  if (nearest > reach) return { why: `its ${f.name} is ${nearest.toFixed(1)} from the eyes, beyond the ${reach} a player reaches` };
  if (blocker) return { why: `${blocker.name} at (${blocker.position.x}, ${blocker.position.y}, ${blocker.position.z}) is in the way of its ${f.name}` };
  return { why: `its ${f.name} cannot be seen from the eyes` };
}

/**
 * Where the eyes see the block at `pos` within reach: the first face (nearest first) on which a
 * ray from the eyes meets this block before any other, or why there is none. A block without a
 * shape (grass, a torch) counts as seen when nothing solid lies between the eyes and its middle. 20e4: with `accept`, a point
 * the ray meets on the block is taken only when `accept` says so (pastWebs: a line past every cobweb).
 */
export function blockSight(world: World, eye: Vec3, pos: Vec3, reach = BLOCK_INTERACTION_RANGE, accept?: (point: Vec3) => boolean): { sight: Sight } | { why: string; blocker?: Block } {
  const block = world.getBlock(pos) as Block | null;
  if (block && (!block.shapes || block.shapes.length === 0)) {
    const centre = pos.offset(0.5, 0.5, 0.5);
    const { hit, distance } = raycast(world, eye, centre);
    if (distance > reach) return { why: `it is ${distance.toFixed(1)} from the eyes, beyond the ${reach} a player reaches` };
    if (hit && !hit.position.equals(pos)) return { why: `${hit.name} at (${hit.position.x}, ${hit.position.y}, ${hit.position.z}) is in the way`, blocker: hit };
    return { sight: { face: new Vec3(0, 1, 0), point: centre, distance } };
  }
  // 19f: a bamboo stalk is met on its post (bamboo.ts), which no point of its cell's faces meets.
  if (block && bambooKnobs.sight && block.name === "bamboo") return stalkSight(world, eye, pos, reach);
  const faces = FACES.filter((f) => facesTheEyes(eye, pos, f.v));
  let nearest = Number.POSITIVE_INFINITY;
  let blocker: RayHit | null = null;
  for (const f of faces) {
    for (const point of facePoints(pos, f.v, eye)) {
      const { hit, distance } = raycast(world, eye, point);
      nearest = Math.min(nearest, distance);
      if (distance > reach) continue;
      // A block smaller than a cube (a chest, a slab) is met on its own shape, on any face.
      if (hit && hit.position.equals(pos)) {
        if (accept && !accept(hit.intersect)) continue;
        return { sight: { face: FACES.find((x) => x.n === hit.face)?.v.clone() ?? f.v.clone(), point: hit.intersect.clone(), distance } };
      }
      if (hit) blocker ??= hit;
    }
  }
  // The eyes inside it (sand or gravel fallen onto the head): the game's ray starts in the block and
  // meets it there, so a player digs the block its head is in (4o2, the suffocation reflex).
  if (faces.length === 0) return { sight: { face: new Vec3(0, 1, 0), point: eye.clone(), distance: 0 } };
  if (nearest > reach) return { why: `it is ${nearest.toFixed(1)} from the eyes, beyond the ${reach} a player reaches` };
  if (blocker) return { why: `${blocker.name} at (${blocker.position.x}, ${blocker.position.y}, ${blocker.position.z}) is in the way`, blocker };
  return { why: "no face of it can be seen from the eyes" };
}

/**
 * 19f: a bamboo stalk as the crosshair meets it (bamboo.ts): a ray from the eyes to its post's middle, at half its cell's height,
 * then low and high, that meets the post before any other block, within reach. Its outline (6/16 wide, 10/16 with large leaves) is
 * wider than the post: what the ray meets, the crosshair meets. The faces of its cell are no target: the post inside never meets
 * them, so a stalk in plain view was "no face of it can be seen from the eyes" (z19d-s5, 362.8 min).
 */
function stalkSight(world: World, eye: Vec3, pos: Vec3, reach: number): { sight: Sight } | { why: string; blocker?: Block } {
  let nearest = Number.POSITIVE_INFINITY;
  let blocker: RayHit | null = null;
  for (const h of [0.5, 0.15, 0.85]) {
    const m = stalkMiddle(pos, h);
    const { hit, distance } = raycast(world, eye, new Vec3(m.x, m.y, m.z));
    nearest = Math.min(nearest, distance);
    if (distance > reach) continue;
    if (hit && hit.position.equals(pos)) return { sight: { face: FACES.find((x) => x.n === hit.face)?.v.clone() ?? new Vec3(0, 1, 0), point: hit.intersect.clone(), distance } };
    if (hit) blocker ??= hit;
  }
  if (nearest > reach) return { why: `its stalk is ${nearest.toFixed(1)} from the eyes, beyond the ${reach} a player reaches` };
  if (blocker) return { why: `${blocker.name} at (${blocker.position.x}, ${blocker.position.y}, ${blocker.position.z}) is in the way of its stalk`, blocker };
  return { why: "its stalk cannot be seen from the eyes" };
}

/**
 * 20e4 (cobweb.ts cobwebKnobs.sightRound, docs/phases/20e4.md): a click's aim past every cobweb. `first` the sight as read; when
 * its line from `eye` passes a web (cobweb.ts webCrossed, exact), `again` reads it with a filter that takes only points whose
 * line passes none, and that one is taken; with none such, `first` (nothing refused here). A player's crosshair meets a web's
 * outline: the block behind it is clicked past it or not at all.
 */
export function pastWebs<T extends { sight: Sight } | { why: string }>(bot: Bot, eye: Vec3, pos: Vec3, first: T, again: (accept: (point: Vec3) => boolean) => T): T {
  if (!cobwebKnobs.sightRound || !("sight" in first)) return first;
  const nameAt = (x: number, y: number, z: number): string | undefined => bot.blockAt(new Vec3(x, y, z))?.name;
  const clear = (point: Vec3): boolean => !webCrossed(nameAt, eye, point, pos);
  if (clear(first.sight.point)) return first;
  const other = again(clear);
  return "sight" in other ? other : first;
}

/**
 * 20e6 (cobweb.ts cobwebKnobs.digPast, docs/phases/20e6.md): why a dig of the block at `pos` is refused, `seen` its sight past the
 * webs where there is one (pastWebs): the line to the point taken crosses a cobweb (the target's own cell not counted), no point
 * of the block is seen past every web (`again`, when pastWebs did not ask: cobwebKnobs.sightRound off), and neither a sword nor
 * shears is carried. Null otherwise. A player's crosshair meets the web's outline before the block.
 */
export function webHeldDig<T extends { sight: Sight } | { why: string }>(bot: Bot, eye: Vec3, pos: Vec3, seen: T, again: (accept: (point: Vec3) => boolean) => T): string | null {
  if (!cobwebKnobs.digPast || !("sight" in seen)) return null;
  const nameAt = (x: number, y: number, z: number): string | undefined => bot.blockAt(new Vec3(x, y, z))?.name;
  const web = firstWebCrossed(nameAt, eye, seen.sight.point, pos);
  if (!web) return null;
  if (!cobwebKnobs.sightRound && "sight" in again((point) => !webCrossed(nameAt, eye, point, pos))) return null;
  if (carriesWebCutter(bot)) return null;
  return `every line from the eyes to it crosses a cobweb (at ${where(web)} first): ${WEB_CUTTER_ONLY}, and neither is carried`;
}

/**
 * xh1 (crosshair.ts, docs/phases/xh1.md): a dig's sight past every outline (grass, a flower, a torch) before the block, the block's
 * own cell not counted: `seen` when its line meets none; else another point of the block whose line meets none (and no cobweb, as
 * pastWebs); else the plant a click breaks on the way (`plant`, dug first by the caller); else why not. A block with no collision
 * shape of its own (grass, a flower) is met on its outline (crosshair.ts outlineAt), at the middle of one of its boxes.
 */
export function digPast(bot: Bot, eye: Vec3, block: Block, seen: { sight: Sight }, again: (accept: (point: Vec3) => boolean) => { sight: Sight } | { why: string }): { sight: Sight } | { plant: OutlineHit } | { why: string } {
  const pos = block.position;
  const blockAt = (x: number, y: number, z: number): CellBlock | null => bot.blockAt(new Vec3(x, y, z)) as CellBlock | null;
  const before = (p: Vec3): OutlineHit | null => outlineOnLine(blockAt, eye, p, (c) => c.equals(pos));
  let first: OutlineHit | null = null;
  const own = (!block.shapes || block.shapes.length === 0) ? outlineAt(block as CellBlock, pos.x, pos.y, pos.z) : null;
  if (own) {
    for (const box of own) {
      const middle = box.min.plus(box.max).scaled(0.5);
      if (!collisionFree(bot.world, eye, middle)) continue;
      const met = outlineOnLine(blockAt, eye, middle);
      if (!met) continue;
      if (!met.cell.equals(pos)) {
        first ??= met;
        continue;
      }
      if (met.distance > BLOCK_INTERACTION_RANGE) continue;
      const dir = middle.minus(eye).normalize();
      return { sight: { face: seen.sight.face, point: eye.plus(dir.scaled(met.distance)), distance: met.distance } };
    }
    if (!first) return seen;
  } else {
    first = before(seen.sight.point);
    if (!first) return seen;
    const nameAt = (x: number, y: number, z: number): string | undefined => bot.blockAt(new Vec3(x, y, z))?.name;
    const webClear = (p: Vec3): boolean => !cobwebKnobs.sightRound || !webCrossed(nameAt, eye, p, pos);
    const other = again((p) => webClear(p) && !before(p));
    if ("sight" in other) {
      crosshairReport(bot).digPast += 1;
      return other;
    }
  }
  if (clickBreaks(bot, first)) return { plant: first };
  return { why: `the ${first.name} at ${where(first.cell)} is before it in the crosshair (a click meets it first)` };
}

/** The eyes, a little lower while sneaking (as at the edge before bridging). */
export function eyesOf(bot: Bot): Vec3 {
  return bot.entity.position.offset(0, (bot.entity as { eyeHeight?: number }).eyeHeight ?? EYE_HEIGHT, 0);
}

/** The eyes of a bot standing upright with its feet in the cell `node`. */
export function eyesAt(node: Vec3Like): Vec3 {
  return new Vec3(node.x + 0.5, node.y + EYE_HEIGHT, node.z + 0.5);
}

/** An entity's box (or a part's, for the dragon's head), as its low and high corners. */
interface Box {
  min: Vec3;
  max: Vec3;
}

function boxOf(entity: { position: Vec3; width?: number; height?: number; name?: string; metadata?: unknown[] }): Box {
  let width = entity.width ?? 0.6;
  let height = entity.height ?? 1.8;
  // 5x: a slime's or magma cube's box grows with its size (metadata 16: 1, 2 or 4); the registry has
  // the smallest's 0.52, so a big cube's box was a quarter of its own and the sword "out of reach" of
  // one it reached (a player reaches 3 from the eyes to the real box).
  const size = entity.name === "magma_cube" || entity.name === "slime" ? entity.metadata?.[16] : undefined;
  if (typeof size === "number" && size >= 1) {
    width = 0.52 * size;
    height = 0.52 * size;
  }
  const half = width / 2;
  const p = entity.position;
  return { min: new Vec3(p.x - half, p.y, p.z - half), max: new Vec3(p.x + half, p.y + height, p.z + half) };
}

/** wither1: whether the entity's box lies on the line from the eyes to `point`: a player's click there finds it, not the block behind it. */
export function boxInLine(entity: { position: Vec3; width?: number; height?: number }, eye: Vec3, point: Vec3): boolean {
  const { min, max } = boxOf(entity);
  let from = 0;
  let to = 1;
  for (const axis of ["x", "y", "z"] as const) {
    const d = point[axis] - eye[axis];
    if (Math.abs(d) < 1e-9) {
      if (eye[axis] < min[axis] || eye[axis] > max[axis]) return false;
      continue;
    }
    const a = (min[axis] - eye[axis]) / d;
    const b = (max[axis] - eye[axis]) / d;
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  return from <= to;
}

/** The box of what `bot.attack` is given: an entity, or `{ id }` of one of the dragon's parts. */
function targetBox(bot: Bot, target: { id: number; position?: Vec3 }): Box | null {
  const known = bot.entities[target.id];
  if (known?.position) return boxOf(known);
  if (target.position) return boxOf(target as { position: Vec3 });
  // A part of the dragon: numbered after it; the head (id + 1) sits at its estimate.
  const dragon = Object.values(bot.entities).find((e) => isDragon(e) && e.position && target.id > e.id && target.id <= e.id + 8);
  if (!dragon) return null;
  if (target.id === dragon.id + 1) {
    const head = dragonHead(dragon);
    return { min: head.offset(-0.5, 0, -0.5), max: head.offset(0.5, 1, 0.5) };
  }
  return boxOf(dragon);
}

/** Within reach and in sight: a ray from the eyes meets the box within `reach` before any block. */
export function boxSight(world: World, eye: Vec3, box: Box, reach = ENTITY_INTERACTION_RANGE): { ok: true; point: Vec3 } | { ok: false; why: string; blocker?: Vec3 } {
  const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
  const nearest = new Vec3(clamp(eye.x, box.min.x, box.max.x), clamp(eye.y, box.min.y, box.max.y), clamp(eye.z, box.min.z, box.max.z));
  const centre = box.min.plus(box.max).scaled(0.5);
  const points = [nearest, centre, new Vec3(centre.x, box.max.y - 0.1, centre.z), new Vec3(centre.x, box.min.y + 0.1, centre.z)];
  // Points on the faces turned to the eyes, a little inside the edges.
  for (const [axis, lo, hi] of [["x", box.min.x, box.max.x], ["y", box.min.y, box.max.y], ["z", box.min.z, box.max.z]] as const) {
    const v = eye[axis] < lo ? lo : eye[axis] > hi ? hi : null;
    if (v === null) continue;
    const p = centre.clone();
    p[axis] = v;
    points.push(p);
  }
  // 11m (wallWindow.ts): the side faces' foot too, last: a mob's feet seen through a window a block high in a wall, the
  // mob beside the window's cell (the middle of each face behind the wall's head row).
  for (const [axis, lo, hi] of [["x", box.min.x, box.max.x], ["z", box.min.z, box.max.z]] as const) {
    const v = eye[axis] < lo ? lo : eye[axis] > hi ? hi : null;
    if (v === null) continue;
    const p = centre.clone();
    p[axis] = v;
    p.y = box.min.y + 0.1;
    points.push(p);
  }
  const distanceTo = nearest.distanceTo(eye);
  if (distanceTo > reach) return { ok: false, why: `${distanceTo.toFixed(1)} from the eyes, beyond the ${reach} a player reaches` };
  let blocker: RayHit | null = null;
  for (const p of points) {
    const { hit, distance } = raycast(world, eye, p);
    if (distance > reach) continue;
    if (!hit || hit.intersect.distanceTo(eye) >= distance - 1e-3) return { ok: true, point: p };
    blocker ??= hit;
  }
  // 11f: the block in the way too, for a caller that clears it (mc.smashCrystal mines a cage's bars by this very check).
  return blocker
    ? { ok: false, why: `${blocker.name} at (${blocker.position.x}, ${blocker.position.y}, ${blocker.position.z}) is in the way`, blocker: blocker.position.clone() }
    : { ok: false, why: "it cannot be seen from the eyes" };
}

/**
 * 28a (heldShield.ts, docs/phases/28a.md): whether nm1's crosshair rule would hold a hit at `target` now (bot.attack's own seam,
 * below, without the hit): the mob to spare or player before it, or null. Nothing is sent, turned or counted.
 */
export function blowHeldAt(bot: Bot, target: Entity): Blocker | null {
  return heldByCrosshair(bot, target, {
    box: () => targetBox(bot, target),
    eyes: () => eyesOf(bot),
    point: () => {
      const reach = entityInReach(bot, target);
      return reach.ok ? reach.point : null;
    },
    // xh1: nor an outline (grass, a flower) on the way, the crosshair's.
    free: (from, to) => collisionFree(bot.world, from, to) && !outlineBefore(bot, from, to)
  });
}

/** xh2 (fightLook.ts): a point of the entity's box the eyes see within `reach` (the reach rule's sight, farther), or why not. */
export function entitySight(bot: Bot, target: { id: number; position?: Vec3 }, reach: number): { ok: true; point: Vec3 } | { ok: false; why: string } {
  const box = targetBox(bot, target);
  if (!box) return { ok: false, why: "it is not in sight" };
  return boxSight(bot.world, eyesOf(bot), box, reach);
}

/** Can the bot hit or use this entity (or dragon part) from where it stands, as a player could? */
export function entityInReach(bot: Bot, target: { id: number; position?: Vec3 }): { ok: true; point: Vec3 } | { ok: false; why: string } {
  const box = targetBox(bot, target);
  if (!box) return { ok: false, why: "it is not in sight" };
  return boxSight(bot.world, eyesOf(bot), box);
}

const ENFORCED = new WeakSet<Bot>();

type GenericPlace = (reference: Block, face: Vec3, options?: Record<string, unknown>) => Promise<Vec3>;

/** A rejected promise that does not count as unhandled: mineflayer calls some of these without awaiting them. */
function refused<T>(error: ActionError): Promise<T> {
  const promise = Promise.reject(error);
  promise.catch(() => undefined);
  return promise;
}

function where(p: Vec3Like): string {
  return `(${p.x}, ${p.y}, ${p.z})`;
}

/** A node of the pathfinder's plan as the tower rule reads it: its blocks to place (a tower step's in the jump). */
export interface PlanNode {
  x: number;
  y: number;
  z: number;
  toPlace?: Array<{ x?: number; y?: number; z?: number; dy?: number; jump?: boolean }>;
}

/**
 * 8l: whether a dig of `block` is of the tower's own floor for a tower step of `plan` that places into that very cell:
 * the block under the feet (at `position`), or a full block (`fullCube`) in the feet's own cell. The plugin plans a
 * tower step from the cell its feet are in; when the tower's block came in late in the jump (the feet back in its
 * cell), a plan made then (every block change near its path makes one) starts inside that block, and its first step
 * digs it, to place it again: the block the bot stands on once the server has set it on top, or, under load, the block
 * it still stands in (towerShaft8l.itest.ts; the owner's "digs the block under himself again"). No tower step needs
 * either dug: the cell it places into is the feet's, empty.
 */
export function digsTowerFloor(position: Vec3Like, block: Vec3Like, plan: readonly PlanNode[], fullCube = false): boolean {
  if (block.x !== Math.floor(position.x) || block.z !== Math.floor(position.z)) return false;
  const feet = Math.floor(position.y + 0.2);
  if (block.y !== feet - 1 && !(block.y === feet && fullCube)) return false;
  return plan.some((n) => (n.toPlace ?? []).some((t) => t.jump === true && t.x === block.x && t.z === block.z && typeof t.y === "number" && t.y + (t.dy ?? 0) === block.y));
}

/** Why the bot cannot click this block from where it stands, or null when it can. */
function useRefusal(bot: Bot, block: Block, direction?: Vec3): { error: ActionError } | { face: Vec3; cursor: Vec3 } {
  const eye = eyesOf(bot);
  const asked = direction ? faceSight(bot.world, eye, block.position, direction) : null;
  const seen = asked && "sight" in asked ? asked : blockSight(bot.world, eye, block.position);
  if ("why" in seen) {
    return { error: new ActionError("cannot_use", `cannot use ${block.name} at ${where(block.position)}: ${seen.why}`, { block: { name: block.name, position: { x: block.position.x, y: block.position.y, z: block.position.z } } }) };
  }
  return { face: seen.sight.face, cursor: seen.sight.point.minus(block.position) };
}

function entityRefusal(bot: Bot, target: Entity, what: string): ActionError | null {
  const reach = entityInReach(bot, target);
  return reach.ok ? null : new ActionError("unreachable", `cannot ${what} ${target.name ?? `entity ${target.id}`}: ${reach.why}`, { entity: target.id });
}

/**
 * Installs the rule on this bot, under every caller: placing against a block (`_genericPlace`,
 * which placeBlock and placeEntity use), digging, using a block (and what opens one: containers,
 * the crafting table, a bed), and hitting or using an entity. A move a player could not make is
 * refused with an ActionError before anything is sent. Refusals of what callers await are
 * rejections; mineflayer starts some uses without awaiting them, so those are checked one level
 * up (openBlock, craft, sleep, openEntity), where the caller does wait.
 */
export function enforcePlayerReach(bot: Bot): void {
  if (ENFORCED.has(bot)) return;
  ENFORCED.add(bot);
  // And it never looks a calm enderman in the eyes (4l): under every look, as these rules are under every click.
  guardGaze(bot);
  // 17k (digConfirm.ts): the hand kept on a walk's dig till the server has taken it.
  installHandHold(bot);
  // 8b: a click goes with the look that meets what it clicks (aim.ts): the look first, where the body's own does.
  installLookFirst(bot);
  const raw = bot as unknown as {
    _genericPlace: GenericPlace;
    placeBlock: (reference: Block, face: Vec3) => Promise<void>;
    dig: (block: Block, forceLook?: boolean | "ignore", digFace?: unknown) => Promise<void>;
    activateBlock: (block: Block, direction?: Vec3, cursorPos?: Vec3) => Promise<void>;
    openBlock: (block: Block, direction?: Vec3, cursorPos?: Vec3) => Promise<unknown>;
    craft: (recipe: unknown, count?: number, craftingTable?: Block | null) => Promise<void>;
    sleep: (bed: Block) => Promise<void>;
    attack: (target: Entity, swing?: boolean) => void;
    useOn: (target: Entity) => void;
    activateEntity: (target: Entity) => Promise<void>;
    activateEntityAt: (target: Entity, position: Vec3) => Promise<void>;
    openEntity: (target: Entity) => Promise<unknown>;
  };
  const genericPlace = raw._genericPlace.bind(bot);
  raw._genericPlace = async (reference, face, options = {}) => {
    // Into the cell the bot's own box is in (a tower's block, placed in the jump): the server
    // refuses it until the box is above the cell. The pathfinder places as soon as the feet are
    // above the block under the cell, 0.4 in the jump, and every one of those failed and planned
    // again; under a loaded server none got through for 20 s (4o: the portal fight, 0 swings in two
    // shards, after 4n's climbing test lost 6 s so once). It waits for the top of the jump.
    const dest = reference.position.plus(face);
    // 5m: no block into a no-place zone (the bucket-cast portal's construct and a margin), but its own.
    const zoned = placeRefusal(bot, dest);
    if (zoned) return refused(new ActionError("cannot_place", zoned, { position: { x: dest.x, y: dest.y, z: dest.z } }));
    // 6e: no block into the spawn point's feet or head cell (spawnCell.ts): the next respawn would be at the world spawn.
    const spawnRoom = spawnPlaceRefusal(bot, dest);
    if (spawnRoom) return refused(new ActionError("cannot_place", spawnRoom, { position: { x: dest.x, y: dest.y, z: dest.z } }));
    // 23a (floatingFloor.ts, floatingFloorKnobs.noPlace; the owner's word after z23c): no block placed while the bot stands on a
    // floating falling block (gravel, sand, concrete powder with a free cell under it): the update sets it falling.
    const floating = floatingPlaceRefusal(bot);
    if (floating) {
      bot.emit("floating_refused" as never, `place at ${where(dest)}: ${floating}` as never);
      // float1: `floating` marks the refusal, so that mc.place says it (blocks.ts) and not "had no effect".
      return refused(new ActionError("cannot_place", floating, { position: { x: dest.x, y: dest.y, z: dest.z }, floating: true }));
    }
    // A door's panel (or a sign, a torch) leaves the bot's box room: a door goes in at the feet (4o).
    const thin = /door|fence_gate|sign|torch|carpet|pressure_plate|button|lever|rail/.test(bot.heldItem?.name ?? "");
    // 8b: in a jump (the pathfinder's tower places at once in it) the look turns to the face while the jump lifts the box
    // out of the cell, faster than elsewhere, and is held after it only while the jump allows: its window is short.
    let settle: number | undefined;
    if (!thin && overlapsBox(bot, dest)) {
      settle = 0;
      const early = steepPoint(bot.world, eyesOf(bot), reference.position, face, faceMiddle(reference.position, face));
      const turning = options.forceLook !== "ignore" ? aimAt(bot, early, { settle: 0, perTick: JUMP_TURN_DEG_PER_TICK }) : null;
      const above = await waitForTicks(bot, () => !overlapsBox(bot, dest), 12);
      const turned = turning ? await turning : 0;
      if (!above) return refused(new ActionError("cannot_place", `the bot is still in the cell at ${where(dest)}`, { position: { x: dest.x, y: dest.y, z: dest.z } }));
      // A look that turned for it is held a moment for the watchers (aim.ts SETTLE_TICKS), as long as the jump keeps
      // the box well over the cell (falling and within 0.3 of it: the click now).
      if (turned > 0) {
        let held = 0;
        await waitForTicks(bot, () => held++ >= SETTLE_TICKS || (bot.entity.velocity.y < 0 && bot.entity.position.y < dest.y + 1.3), SETTLE_TICKS + 1);
      }
    }
    // A caller that aims at a point of its own keeps it when the eyes see that very point on that
    // face (w2: a slab's or a stair's upper half is the point clicked; a bottom slab's top is half way up).
    const delta = options.delta as Vec3 | undefined;
    if (delta) {
      const { hit, distance } = raycast(bot.world, eyesOf(bot), reference.position.plus(delta));
      if (distance <= BLOCK_INTERACTION_RANGE && hit && hit.position.equals(reference.position) && hit.face === faceOf(face).n) return sneakingAgainst(reference, () => lookThenPlace(reference, face, options, reference.position.plus(delta), settle));
    }
    // 20e4: past every cobweb where the face is seen so (pastWebs).
    const placeEye = eyesOf(bot);
    const seen = pastWebs(bot, placeEye, reference.position, faceSight(bot.world, placeEye, reference.position, face), (accept) => faceSight(bot.world, placeEye, reference.position, face, BLOCK_INTERACTION_RANGE, accept));
    if ("why" in seen) {
      return refused(
        new ActionError("cannot_place", `cannot place against ${reference.name} at ${where(reference.position)}: ${seen.why}`, {
          against: { name: reference.name, position: { x: reference.position.x, y: reference.position.y, z: reference.position.z } }
        })
      );
    }
    // Click where the eyes see the face, not at its middle, which may be hidden.
    const point = steepPoint(bot.world, eyesOf(bot), reference.position, face, seen.sight.point);
    return sneakingAgainst(reference, () => lookThenPlace(reference, face, { ...options, delta: point.minus(reference.position) }, point, settle));
  };
  // 8b: a player's click goes where its crosshair is. A caller that has looked already (forceLook "ignore": the
  // pillar's jump, a cage's or an escape's block in the jump) clicks at once when the look the server has meets the
  // face; any other first turns the look to the point as a player turns it (aim.ts), and the click looks no more.
  const lookThenPlace = async (reference: Block, face: Vec3, options: Record<string, unknown>, point: Vec3, settle?: number): Promise<Vec3> => {
    // A caller with its own look clicks in a jump: no hold after the turn there either.
    if (options.forceLook === "ignore") settle = 0;
    if (options.forceLook !== "ignore" || !sentLookMeets(bot, reference.position, faceOf(face).n, true)) {
      // Off a calm enderman's eyes, another point of the face (4l), as the guard's lookAt took it.
      const free = gazeFreePoint(bot, point);
      if (free) {
        point = free;
        options = { ...options, delta: free.minus(reference.position) };
      }
      await aimAt(bot, point, { settle, perTick: settle === 0 ? JUMP_TURN_DEG_PER_TICK : undefined });
      // Moved meanwhile (a step's drift at the edge, a knock): the look again, from where the server has the eyes, as a
      // vanilla client clicks from the position it last sent (its click comes before its tick's move).
      for (let again = 0; again < 2 && !sentLookMeets(bot, reference.position, faceOf(face).n, true); again++) {
        const eyes = serverEyesOf(bot);
        const seen = pastWebs(bot, eyes, reference.position, faceSight(bot.world, eyes, reference.position, face), (accept) => faceSight(bot.world, eyes, reference.position, face, BLOCK_INTERACTION_RANGE, accept));
        if ("why" in seen) break;
        point = steepPoint(bot.world, eyes, reference.position, face, seen.sight.point);
        options = { ...options, delta: point.minus(reference.position) };
        await aimAt(bot, point, { settle, perTick: settle === 0 ? JUMP_TURN_DEG_PER_TICK : undefined, eyes });
      }
    }
    return genericPlace(reference, face, { ...options, forceLook: "ignore" });
  };
  // A lookAt that mineflayer makes inside `fn` (a dig's, a use's own look at the block's middle) goes to `point`, where
  // the aim turned the look already: no second turn, and the face clicked is the one the eyes see.
  const withLookAt = <T>(point: Vec3, fn: () => T): T => {
    const own = bot.lookAt;
    bot.lookAt = (_point: Vec3, force?: boolean): Promise<void> => {
      bot.lookAt = own;
      return own.call(bot, point, force);
    };
    try {
      return fn();
    } finally {
      bot.lookAt = own;
    }
  };
  // 6t: against a block that opens on a click (a crafting table, a furnace, a chest, a door) a player
  // sneaks, or the click opens it instead of placing. Under every placement (the pathfinder's towers,
  // a cast's or an escape's blocks; blocks.ts place sneaks itself): in z1j a block set against the
  // table the bot had put down opened its screen, and the screen kept open past the death stalled
  // every craft after the respawn (windows.ts).
  const sneakingAgainst = async <T>(reference: Block, place: () => Promise<T>): Promise<T> => {
    const controls = bot as unknown as { getControlState?: (c: string) => boolean; setControlState?: (c: string, s: boolean) => void };
    const sneak = opensOnClick(reference.name) && typeof controls.setControlState === "function" && controls.getControlState?.("sneak") === false;
    if (!sneak) return place();
    controls.setControlState!("sneak", true);
    try {
      return await place();
    } finally {
      controls.setControlState!("sneak", false);
    }
  };
  // A click on air or water places into that cell (the server replaces what is there), which no
  // crosshair can do: a player clicks a face of a solid block beside the cell. The pathfinder's
  // tower does it when its last block did not arrive (refused while the bot was still in the cell):
  // its next step clicks the air where that block should be. Done as a player would, on a seen face.
  const placeBlock = raw.placeBlock.bind(bot);
  raw.placeBlock = (reference, face) => {
    if (!reference || reference.boundingBox === "block") return placeBlock(reference, face);
    const cell = reference.position;
    const eye = eyesOf(bot);
    for (const f of FACES) {
      const beside = bot.blockAt(cell.minus(f.v));
      if (!beside || beside.boundingBox !== "block") continue;
      if ("sight" in faceSight(bot.world, eye, beside.position, f.v)) return placeBlock(beside, f.v.clone());
    }
    return refused(new ActionError("cannot_place", `cannot place against ${reference.name} at ${where(cell)}: a player clicks a face of a solid block, and none beside that cell is in sight`));
  };
  const dig = raw.dig.bind(bot);
  // 8b: digs whose look is still turning (aim.ts) when the dig is stopped are not begun.
  const turningDigs = new Set<{ stopped: boolean }>();
  // 8b: the pathfinder's plan, for its tower steps: after it digs the block over the head where its next step is a
  // tower step up that column, the look turns down at once, as a player's who digs up and then jumps and places: the
  // jump is short, and a turn from straight up begun only in it came with the click (lookAudit8b's pathTower).
  let plan: PlanNode[] = [];
  const planEvents = bot as unknown as { on(event: string, fn: (...args: unknown[]) => void): void };
  planEvents.on("path_update", (...args: unknown[]) => {
    plan = (args[0] as { path?: typeof plan } | undefined)?.path ?? [];
  });
  // Kept over a reset: the dig over the head resets the plugin's path (a block on it changed) before the dig resolves.
  for (const ended of ["path_stop", "goal_reached"]) planEvents.on(ended, () => (plan = []));
  const towerStepNext = (block: Vec3): boolean => {
    const p = bot.entity?.position;
    if (!p) return false;
    const feet = new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z));
    if (block.x !== feet.x || block.z !== feet.z || block.y !== feet.y + 2) return false;
    return plan.some((n) => n.x === feet.x && n.z === feet.z && n.y === feet.y + 1 && (n.toPlace ?? []).some((t) => t.jump));
  };
  // xh1: the digs of a block whose plant in the crosshair is being dug first ("<block> < <plant>"): the same plant again refuses.
  const plantFirst = new Set<string>();
  // dig1 (digWatch.ts): what the dig's watch asks each tick: a point of the block seen from the eyes then, by the same rules as the
  // dig's start (reach, the line free, past webs, past outlines; a plant come before it is no sight), and whether a look meets it.
  const watchHooks = (target: Block): DigWatchHooks => ({
    sight: (eyes) => {
      const again = (accept: (point: Vec3) => boolean): ReturnType<typeof blockSight> => blockSight(bot.world, eyes, target.position, BLOCK_INTERACTION_RANGE, accept);
      const web = pastWebs(bot, eyes, target.position, blockSight(bot.world, eyes, target.position), again);
      if ("why" in web) return { why: web.why };
      const now = crosshairKnobs.on ? digPast(bot, eyes, target, web, again) : web;
      if ("why" in now) return { why: now.why };
      if ("plant" in now) return { why: `the ${now.plant.name} at ${where(now.plant.cell)} came before it in the crosshair` };
      return { point: now.sight.point };
    },
    meets: (eyes, look) => lookMeets(bot, eyes, look, { block: target.position, face: null }),
    where: where(target.position),
    lost: (words) => new ActionError("cannot_dig", words, { block: { name: target.name, position: { x: target.position.x, y: target.position.y, z: target.position.z } } })
  });
  raw.dig = (block, forceLook, digFace) => {
    if (!block) return dig(block, forceLook, digFace);
    // 6e: never the block under the spawn point (spawnCell.ts): every respawn would fall into the hole.
    const spawnFloor = spawnDigRefusal(bot, block.position);
    if (spawnFloor) return refused(new ActionError("cannot_dig", spawnFloor, { block: { name: block.name, position: { x: block.position.x, y: block.position.y, z: block.position.z } } }));
    // frame1 (portalFrame.ts; the owner's word): never the obsidian of a Nether portal's frame, lit or out but whole, whoever
    // digs it (benny1's run 18: mc.pillar's cap dug the bottom row from under it, and the way out of the Nether was gone).
    const frame = portalFrameRefusal(bot, block.position, block.name);
    if (frame) {
      bot.emit("portal_frame_kept" as never, frame as never);
      return refused(new ActionError("cannot_dig", frame, { block: { name: block.name, position: { x: block.position.x, y: block.position.y, z: block.position.z } } }));
    }
    // 23a (floatingFloor.ts, floatingFloorKnobs.noDig; the owner's word): nor a dig beside a floating falling block while the bot
    // stands on one: the break's update sets it falling.
    const floatingDig = floatingDigRefusal(bot, block.position);
    if (floatingDig) {
      bot.emit("floating_refused" as never, `dig ${block.name} at ${where(block.position)}: ${floatingDig}` as never);
      return refused(new ActionError("cannot_dig", floatingDig, { block: { name: block.name, position: { x: block.position.x, y: block.position.y, z: block.position.z } } }));
    }
    // 13j (the owner's "Only the digging"): never the block that holds the bot up over a fall that hurts, lava or the void,
    // whoever digs it (the pathfinder's step begun from on top of its cell: z12b-s8, 13b). The plugin plans again. 19b: into
    // water too (floorDig.ts floorFallRefused: z19c-s3's coal ore over an open cave, its waterfall's water 13 down). 19h3: the
    // void not, in the End with none of the means against the crystals (voidDeath.ts voidAllowed: a death allowed there).
    const floor = floorDigKnobs.hold && bot.entity?.position ? floorDigRefusal(bot.entity.position, block.position, block.name, (q) => {
      const b = bot.blockAt(new Vec3(q.x, q.y, q.z));
      return b ? { name: b.name, full: b.boundingBox === "block" } : null;
    }, minYOf(bot), voidAllowed(bot)) : null;
    if (floor) {
      bot.emit("floor_dig_held" as never, floor as never);
      return refused(new ActionError("cannot_dig", floor, { block: { name: block.name, position: { x: block.position.x, y: block.position.y, z: block.position.z } } }));
    }
    // 8l: not the tower's own floor for a tower step into its cell (digsTowerFloor), while the plugin follows a goal (its
    // plan is kept after a walk ends): it plans again, from on top.
    const pathing = Boolean((bot as unknown as { pathfinder?: { goal?: unknown } }).pathfinder?.goal);
    const fullCube = block.boundingBox === "block" && (block.shapes ?? []).length === 1 && block.shapes[0].every((v, i) => v === (i < 3 ? 0 : 1));
    if (pathing && bot.entity?.position && digsTowerFloor(bot.entity.position, block.position, plan, fullCube)) {
      bot.emit("tower_floor_kept" as never, `${block.name} at ${where(block.position)}` as never);
      return refused(new ActionError("cannot_dig", `cannot dig ${block.name} at ${where(block.position)}: the tower's own floor, for a tower step into its own cell`, { block: { name: block.name, position: { x: block.position.x, y: block.position.y, z: block.position.z } } }));
    }
    // 20e4: past every cobweb where the block is seen so (pastWebs).
    const digEye = eyesOf(bot);
    const digAgain = (accept: (point: Vec3) => boolean): ReturnType<typeof blockSight> => blockSight(bot.world, digEye, block.position, BLOCK_INTERACTION_RANGE, accept);
    const webSeen = pastWebs(bot, digEye, block.position, blockSight(bot.world, digEye, block.position), digAgain);
    if ("why" in webSeen) {
      return refused(new ActionError("cannot_dig", `cannot dig ${block.name} at ${where(block.position)}: ${webSeen.why}`, { block: { name: block.name, position: { x: block.position.x, y: block.position.y, z: block.position.z } } }));
    }
    // xh1 (crosshair.ts): a point no outline stands before (grass, a flower), else the plant in the way dug first, else refused.
    const past = crosshairKnobs.on ? digPast(bot, digEye, block, webSeen, digAgain) : webSeen;
    if ("why" in past) {
      crosshairReport(bot).digRefused += 1;
      return refused(new ActionError("cannot_dig", `cannot dig ${block.name} at ${where(block.position)}: ${past.why}`, { block: { name: block.name, position: { x: block.position.x, y: block.position.y, z: block.position.z } } }));
    }
    if ("plant" in past) {
      const key = `${where(block.position)}<${where(past.plant.cell)}`;
      const plant = bot.blockAt(past.plant.cell);
      if (plantFirst.has(key) || !plant) {
        crosshairReport(bot).digRefused += 1;
        return refused(new ActionError("cannot_dig", `cannot dig ${block.name} at ${where(block.position)}: the ${past.plant.name} at ${where(past.plant.cell)} before it in the crosshair is still there`, { block: { name: block.name, position: { x: block.position.x, y: block.position.y, z: block.position.z } } }));
      }
      crosshairReport(bot).digPlants += 1;
      bot.emit("crosshair_plant" as never, `a dig of ${block.name} at ${where(block.position)}: the ${plant.name} at ${where(plant.position)} before it in the crosshair dug first` as never);
      plantFirst.add(key);
      // The block again once the plant is gone, read anew from where the eyes are then.
      return raw.dig(plant, forceLook).then(
        () => {
          const again = bot.blockAt(block.position) ?? block;
          return raw.dig(again, forceLook, digFace).finally(() => plantFirst.delete(key));
        },
        (error: unknown) => {
          plantFirst.delete(key);
          throw error;
        }
      );
    }
    const seen = past;
    // 20e6 (webHeldDig): seen only through a cobweb and neither a sword nor shears carried: refused, whoever digs (the walks plan
    // no such dig: webWalks.ts keepWalksOffWebs).
    const behind = webHeldDig(bot, digEye, block.position, seen, digAgain);
    if (behind) {
      bot.emit("web_dig_held" as never, `${block.name} at ${where(block.position)}: ${behind}` as never);
      return refused(new ActionError("cannot_dig", `cannot dig ${block.name} at ${where(block.position)}: ${behind}`, { block: { name: block.name, position: { x: block.position.x, y: block.position.y, z: block.position.z } } }));
    }
    // 17k (digConfirm.ts): beside a walk's dig, the server's word on its cell waited for, the hand kept till then; none: the
    // block put back, to be dug again (z17a-s1's place: the server, a few ticks behind, finished the basalt with the next step's
    // netherrack in its hand, 6 s late, or never, and the walk stood at ghost air).
    const confirm = digConfirmKnobs.on && pathing ? { watch: watchCell(bot, block.position), before: block.stateId } : null;
    // 22c2 (standstill.ts digWait): mineflayer's dig noted from its start to its end with the game's time for it, under
    // every dig (a program's, a walk's, a skill's): a dig of more than seconds is a wait to the standstill watch.
    const timed = (start: () => Promise<void>): Promise<void> => {
      const end = noteDig(bot, block);
      const digging = start();
      digging.then(
        () => end(),
        () => end()
      );
      return digging;
    };
    // Beside the dig, not in its promise (the plugin's digging flag: digConfirm.ts's head).
    const confirmed = (digging: Promise<void>): Promise<void> => {
      if (confirm) {
        digging.then(
          () => void confirmDig(bot, confirm.watch, block.position, confirm.before, block.name).catch(() => undefined),
          () => confirm.watch.stop()
        );
      }
      return digging;
    };
    if (forceLook === "ignore") return confirmed(timed(() => dig(block, forceLook, digFace)));
    // 8b: the look turned to the face the eyes see, as a player's, and the dig begun once the server has it (mineflayer's
    // forced look went out with the next tick, after the dig's start); the dig's own look at the face's middle goes there.
    const face = seen.sight.face;
    const steep = steepPoint(bot.world, eyesOf(bot), block.position, face, seen.sight.point);
    const gazeFree = gazeFreePoint(bot, steep, true) ?? steep;
    // xh1: not a point an outline stands before (the steep look down through the grass the bot stands in): the sight's own.
    const point = outlineBefore(bot, digEye, gazeFree, block.position) ? seen.sight.point : gazeFree;
    const turn = { stopped: false };
    turningDigs.add(turn);
    const aimed = async (): Promise<Vec3> => {
      await aimAt(bot, point);
      // Moved meanwhile: the look again, from where the eyes are now.
      let at = point;
      for (let again = 0; again < 2 && !turn.stopped && !sentLookMeets(bot, block.position, null); again++) {
        const eyes = serverEyesOf(bot);
        const webNow = pastWebs(bot, eyes, block.position, blockSight(bot.world, eyes, block.position), (accept) => blockSight(bot.world, eyes, block.position, BLOCK_INTERACTION_RANGE, accept));
        const now = "sight" in webNow && crosshairKnobs.on ? digPast(bot, eyes, block, webNow, (accept) => blockSight(bot.world, eyes, block.position, BLOCK_INTERACTION_RANGE, accept)) : webNow;
        if (!("sight" in now)) break;
        at = steepPoint(bot.world, eyes, block.position, now.sight.face, now.sight.point);
        await aimAt(bot, at, { eyes });
      }
      return at;
    };
    return aimed().then(
      (at) => {
        turningDigs.delete(turn);
        if (turn.stopped) {
          confirm?.watch.stop();
          throw new Error("Digging aborted");
        }
        // dig1 (digWatch.ts): the block followed with the look tick by tick, the end when the progress is there, given up out of sight.
        const digging = confirmed(withLookAt(at, () => timed(() => watchDig(bot, block, () => dig(block, forceLook, face), watchHooks(block)))));
        if (!towerStepNext(block.position)) return digging;
        return digging.then(() => {
          void aim(bot, null, -Math.PI / 2, { settle: 0, perTick: JUMP_TURN_DEG_PER_TICK });
        });
      },
      (error: unknown) => {
        turningDigs.delete(turn);
        confirm?.watch.stop();
        throw error;
      }
    );
  };
  // strike1 (digStop.ts): kept past the stop that each of mineflayer's digs puts on the bot (gone after the first dig before).
  keepDigStop(bot, () => {
    for (const turn of turningDigs) turn.stopped = true;
  });
  const activateBlock = raw.activateBlock.bind(bot);
  raw.activateBlock = (block, direction, cursorPos) => {
    const use = useRefusal(bot, block, direction);
    if ("error" in use) return refused(use.error);
    // 8b: the look on the point clicked first (aim.ts), mineflayer's own look at the block's middle sent there.
    let cursor = cursorPos ?? use.cursor;
    const free = gazeFreePoint(bot, block.position.plus(cursor));
    if (free) cursor = free.minus(block.position);
    const point = block.position.plus(cursor);
    return aimAt(bot, point).then(() => withLookAt(point, () => activateBlock(block, use.face, cursor)));
  };
  const openBlock = raw.openBlock.bind(bot);
  raw.openBlock = async (block, direction, cursorPos) => {
    const use = useRefusal(bot, block, direction);
    if ("error" in use) throw use.error;
    return openBlock(block, direction, cursorPos);
  };
  const craft = raw.craft.bind(bot);
  raw.craft = async (recipe, count, craftingTable) => {
    if (craftingTable) {
      const use = useRefusal(bot, craftingTable);
      if ("error" in use) throw use.error;
    }
    return craft(recipe, count, craftingTable);
  };
  const sleepIn = raw.sleep.bind(bot);
  raw.sleep = async (bed) => {
    const use = useRefusal(bot, bed);
    if ("error" in use) throw use.error;
    return sleepIn(bed);
  };
  const attack = raw.attack.bind(bot);
  // xh1 (crosshair.ts): the break of a plant a click made in place of a hit, while it goes on.
  let plantBreak: Promise<void> | null = null;
  const say = (text: string): void => void bot.emit("crosshair_plant" as never, text as never);
  /** xh1: the hit's crosshair past outlines: turned to a free part, or the click is the plant's break, or held. True: no hit now. */
  const crosshairHeld = (target: Entity): boolean => {
    const box = targetBox(bot, target);
    if (!box || !bot.entity) return false;
    const eyes = eyesOf(bot);
    const reach = entityInReach(bot, target);
    const plan = planHit(
      eyes,
      box,
      directionOf(bot.entity.yaw, bot.entity.pitch),
      reach.ok ? reach.point : null,
      (from, to) => outlineBefore(bot, from, to),
      (from, to) => collisionFree(bot.world, from, to),
      (hit) => clickBreaks(bot, hit),
      ENTITY_INTERACTION_RANGE
    );
    const report = crosshairReport(bot);
    const who = `${target.name ?? "entity"} #${target.id}`;
    if (plan.kind === "asIs") return false;
    if (plan.kind === "turn") {
      const look = lookAtPoint(eyes, plan.point);
      void bot.look(look.yaw, look.pitch, true).catch(() => undefined);
      report.reaimed += 1;
      say(`a hit at ${who} aimed past the ${plan.past.name} at ${where(plan.past.cell)} in the crosshair`);
      return false;
    }
    if (plan.kind === "held") {
      report.held += 1;
      say(`a hit at ${who} held: the ${plan.blocker.name} at ${where(plan.blocker.cell)} in the crosshair before it, no part of it free`);
      return true;
    }
    // The click goes to the plant: broken (the dig's look on it), no hit; with the shield up or its break going on, none.
    if (bot.usingHeldItem || plantBreak) {
      report.held += 1;
      return true;
    }
    const plant = bot.blockAt(plan.plant.cell);
    if (!plant) return true;
    report.broken += 1;
    say(`a hit at ${who} not made: the click broke the ${plant.name} at ${where(plant.position)} in the crosshair before it`);
    const breaking: Promise<void> = bot
      .dig(plant, true)
      .catch(() => undefined)
      .finally(() => {
        if (plantBreak === breaking) plantBreak = null;
      });
    plantBreak = breaking;
    return true;
  };
  raw.attack = (target, swing) => {
    const error = entityRefusal(bot, target, "hit");
    if (error) throw error;
    if (crosshairKnobs.on && crosshairHeld(target)) return;
    // nm1 (neutralSwing.ts, docs/phases/nm1.md): no hit touches a mob to spare that is not its target: the look turned past one
    // in the crosshair, the hit made from a jump with one in the sword's sweep, or held. 28a2: the blow lands on the one in front
    // when that one is hostile to the bot (`hit(other)`: the packet names it), never on one behind it.
    sparingSwing(bot, target, {
      box: () => targetBox(bot, target),
      eyes: () => eyesOf(bot),
      point: () => {
        const reach = entityInReach(bot, target);
        return reach.ok ? reach.point : null;
      },
      free: (from, to) => collisionFree(bot.world, from, to) && !outlineBefore(bot, from, to),
      refusal: () => entityRefusal(bot, target, "hit")?.message ?? null,
      hit: (other) => {
        // strike1 (strikeLog.ts): each blow sent, for the trace's line of the fight.
        noteSwing(bot, target, other ?? target);
        // rloop1 (reactionLock.ts): a blow dealt is a change (a fight that lands hits never counts as circling).
        noteBlowDealt(bot);
        attack(other ?? target, swing);
      }
    });
  };
  const useOn = raw.useOn.bind(bot);
  raw.useOn = (target) => {
    const error = entityRefusal(bot, target, "use");
    if (error) throw error;
    useOn(target);
  };
  const activateEntity = raw.activateEntity.bind(bot);
  raw.activateEntity = (target) => {
    const error = entityRefusal(bot, target, "use");
    return error ? refused(error) : activateEntity(target);
  };
  const activateEntityAt = raw.activateEntityAt.bind(bot);
  raw.activateEntityAt = (target, position) => {
    const error = entityRefusal(bot, target, "use");
    return error ? refused(error) : activateEntityAt(target, position);
  };
  const openEntity = raw.openEntity.bind(bot);
  raw.openEntity = async (target) => {
    const error = entityRefusal(bot, target, "use");
    if (error) throw error;
    return openEntity(target);
  };
}

/**
 * 8b: a top under the eyes (an underside over them) is clicked where the look straight down (up) meets it, as a player
 * placing under its feet looks: not at the face's middle, which from over the block is a look of any yaw at all.
 */
function steepPoint(world: World, eye: Vec3, pos: Vec3, face: Vec3, otherwise: Vec3): Vec3 {
  if (face.y === 0) return otherwise;
  const inset = 0.02;
  if (eye.x < pos.x + inset || eye.x > pos.x + 1 - inset || eye.z < pos.z + inset || eye.z > pos.z + 1 - inset) return otherwise;
  const y = pos.y + (face.y > 0 ? 1 : 0);
  if ((eye.y - y) * face.y <= 0) return otherwise;
  const point = new Vec3(eye.x, y, eye.z);
  const { hit, distance } = raycast(world, eye, point);
  return distance <= BLOCK_INTERACTION_RANGE && hit && hit.position.equals(pos) && hit.face === faceOf(face).n ? point : otherwise;
}

/** The middle of a face of the block at `pos`. */
function faceMiddle(pos: Vec3, face: Vec3): Vec3 {
  return pos.offset(0.5 + face.x * 0.5, 0.5 + face.y * 0.5, 0.5 + face.z * 0.5);
}

/** The bot's box (0.6 wide, 1.8 tall) overlaps the cell. */
function overlapsBox(bot: Bot, cell: Vec3): boolean {
  const p = bot.entity.position;
  const eps = 1e-3;
  return p.x + 0.3 > cell.x + eps && p.x - 0.3 < cell.x + 1 - eps && p.z + 0.3 > cell.z + eps && p.z - 0.3 < cell.z + 1 - eps && p.y + 1.8 > cell.y + eps && p.y < cell.y + 1 - eps;
}

/** Waits up to `ticks` physics ticks for the check; true when it held. */
function waitForTicks(bot: Bot, check: () => boolean, ticks: number): Promise<boolean> {
  if (check()) return Promise.resolve(true);
  return new Promise((resolve) => {
    let left = ticks;
    const onTick = (): void => {
      if (check()) {
        bot.removeListener("physicsTick", onTick);
        resolve(true);
      } else if (--left <= 0) {
        bot.removeListener("physicsTick", onTick);
        resolve(false);
      }
    };
    bot.on("physicsTick", onTick);
  });
}
