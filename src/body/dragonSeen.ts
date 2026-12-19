// Round dive1 (docs/phases/dive1.md): whether the bot's eyes see the dragon, and the look turned to it only then.
//
// The owner's word (2026-12-14): when the dragon makes a dive, the bot still looks at it through blocks and walls, which
// is not vanilla; he should look at the dragon during the dive only when he really sees it, not through blocks.
//
// The case: the charge's shield (dragonCharge.ts shieldGuard, 11r) turned the look to the dragon's place every 50 ms
// while it was within 30, whatever stood between: in the hole 2 deep in the end stone, whose rim is 0.4 over the eyes, in
// the blocks round a stand and walled on a pillar. In the 21 wins' traces 149 of the 168 holes were held with "the shield
// up facing it" (z30c at 139.95 min: dug 2 down at (44, 58, 5), the dragon's closest 5.1). A trace holds no look; the
// drill (dive1.itest.ts) shows it: in the hole the dragon within 30 was behind the end stone in 216 samples of 50 ms and
// the line's look pointed at it in 173 of them, walled on a pillar in 1235 of 1297. A player in a hole sees its walls; the
// head that follows the dragon through them is the client's knowledge of an entity it does not see.
//
// What "the eyes see the dragon" is (the game's own parts, as the 1.21.11 server sets them): the
// dragon is eight boxes round its place, each axis-aligned, set every tick from its heading (h, where its head points;
// s, to its side):
//   body   5 wide, 3 high, 0.5 along h
//   neck   3 wide, 3 high, 5.5 along h         head   1 wide, 1 high, 6.5 along h
//   wings  4 wide, 2 high, 4.5 along s and -s, 2 up
//   tail   three of 2 wide, 2 high, 3.5, 5.5 and 7.5 back along h, 1.5 up
// The head and neck are a block lower while it sits (its head offset, -1); in flight that offset is its height 5 ticks ago
// less now, and they tilt with its climb (6.5 times the sine of 10 degrees a block of climb between 10 and 5 ticks ago): a
// dive of half a block a tick puts the head 0.25 under the level, so in flight they are taken level here, and the tail
// straight behind (it trails its turns by up to 16 ticks). The client knows only the dragon's own place and heading
// (dragon.ts), which is what a player's client draws it from. The dragon is seen when a line from the eyes to a point of
// one of these boxes (its middle or one of its corners, a little inside) is open: no block's shape in the way, iron bars
// let through as for every look of the eyes (sight.ts lineOfSight, 12j). Not the frustum: a player turns its head to a
// dragon in the open behind it, which it hears.
//
// The rule (diveKnobs.seenOnly; off, DRAGON_LOOK_SEEN=off: the line e60f487e): a look made for the dragon's sake is
// turned to it only while it is seen. Not seen, no look is sent and the look stays where it is: after a hold in which it
// was seen, that is the direction it was last seen in; before, where the dig or the last block placed left it (the
// cover's order sets the side toward the dragon last). No turn to a place remembered from before the dig: a dragon that
// dives straight at the bot stays on the bearing it was last seen on, and a head turned there inside a hole faces it
// through the wall all the same. The shield goes up as before (the charge rules are not changed); it blocks a source in
// the half before the look, across. What that costs, measured (docs/phases/dive1.md): in the hole and in blocks round a
// stand nothing told apart from the line. There the dragon's boxes reach the bot only with the dragon at it (1.1 to 2.6
// across, 2 to 3.4 over the feet), where the open top shows it and the look is on it in both arms; the blows the shield
// took with the dragon not seen came from 9.5 to 10.8 off, 0 to 9 degrees off the look that stayed. In the hole no blow
// came in either arm (and one in the wins' 168 holes). Under a bot walled on a low pillar (the feet at 75) the dragon
// passes from one side to the other without being seen: there a look that stays covers one side of the two, and two
// blows of 1.6 in 16 holds came from behind it.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import type { Vec3 } from "vec3";
import { SITTING_PHASES, dragonPhase, isDragon } from "./dragon";
import { eyePosition, lineOfSight } from "./sight";
import { heading, type Box, type P3 } from "./sittingHarm";

export const diveKnobs = {
  /** dive1: a look for the dragon's sake is turned to it only while the eyes see it (the default); off: the line's looks. */
  seenOnly: (process.env.DRAGON_LOOK_SEEN ?? "on").trim().toLowerCase() !== "off"
};

export interface DragonPart {
  name: "body" | "head" | "neck" | "wing" | "tail";
  box: Box;
}

/** A part's box: `width` across round (x, z), `height` up from `bottom` (a part's place is its box's foot). */
function partBox(x: number, z: number, bottom: number, width: number, height: number): Box {
  return { x0: x - width / 2, y0: bottom, z0: z - width / 2, x1: x + width / 2, y1: bottom + height, z1: z + width / 2 };
}

/** While it sits its head and neck are this much lower (the game's head offset). */
const SITTING_HEAD_DROP = 1;

/**
 * The dragon's eight boxes round its place at this heading (`yaw` as the client has it, dragon.ts dragonHead), the body
 * first: what the game hits, hurts with and draws the dragon from. Sitting, the head and neck a block lower; in flight
 * level and the tail straight behind (the header). Pure.
 */
export function dragonParts(dragon: P3, yaw: number, sitting: boolean): DragonPart[] {
  const h = heading(yaw);
  const s = { x: -h.z, z: h.x };
  const front = dragon.y - (sitting ? SITTING_HEAD_DROP : 0);
  const along = (d: number): { x: number; z: number } => ({ x: dragon.x + h.x * d, z: dragon.z + h.z * d });
  const beside = (d: number): { x: number; z: number } => ({ x: dragon.x + s.x * d, z: dragon.z + s.z * d });
  const parts: DragonPart[] = [
    { name: "body", box: partBox(along(0.5).x, along(0.5).z, dragon.y, 5, 3) },
    { name: "neck", box: partBox(along(5.5).x, along(5.5).z, front, 3, 3) },
    { name: "head", box: partBox(along(6.5).x, along(6.5).z, front, 1, 1) },
    { name: "wing", box: partBox(beside(4.5).x, beside(4.5).z, dragon.y + 2, 4, 2) },
    { name: "wing", box: partBox(beside(-4.5).x, beside(-4.5).z, dragon.y + 2, 4, 2) }
  ];
  for (const back of [3.5, 5.5, 7.5]) parts.push({ name: "tail", box: partBox(along(-back).x, along(-back).z, dragon.y + 1.5, 2, 2) });
  return parts;
}

/** A corner's point lies this far inside its box. */
const INSIDE = 0.1;

/** The points of a box a line is tried to: its middle, then its eight corners a little inside. Pure. */
export function boxPoints(box: Box): P3[] {
  const points: P3[] = [{ x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2, z: (box.z0 + box.z1) / 2 }];
  for (const x of [box.x0 + INSIDE, box.x1 - INSIDE]) for (const y of [box.y0 + INSIDE, box.y1 - INSIDE]) for (const z of [box.z0 + INSIDE, box.z1 - INSIDE]) points.push({ x, y, z });
  return points;
}

/**
 * The first of the parts with an open line to one of its points (`open`: nothing between the eyes and the point), or
 * null: the dragon is not seen. The middles of all parts are tried before any corner (a dragon in the open is seen at the
 * first line). Pure.
 */
export function partSeen(parts: readonly DragonPart[], open: (point: P3) => boolean): DragonPart | null {
  const points = parts.map((p) => boxPoints(p.box));
  for (let i = 0; i < parts.length; i++) if (open(points[i][0])) return parts[i];
  for (let i = 0; i < parts.length; i++) for (let k = 1; k < points[i].length; k++) if (open(points[i][k])) return parts[i];
  return null;
}

/** dive1: whether the bot's eyes see some part of the dragon now: an open line from them to one of its boxes (the header). */
export function dragonSeen(bot: Bot, dragon: Entity, eye: Vec3 = eyePosition(bot)): boolean {
  if (!dragon.position) return false;
  const phase = dragonPhase(bot, dragon);
  const parts = dragonParts(dragon.position, dragon.yaw ?? 0, phase !== null && SITTING_PHASES.has(phase));
  return partSeen(parts, (point) => lineOfSight(bot, eye, point, undefined, false, true)) !== null;
}

/**
 * dive1: whether a look made for the dragon's sake is turned to it now (pure): with the knob off always (the line); on,
 * only while it is seen (`seen` is asked only then). False: the look stays where it is.
 */
export function turnsToDragon(seen: () => boolean, seenOnly: boolean = diveKnobs.seenOnly): boolean {
  return !seenOnly || seen();
}

/** dive1: whether a look at `entity` is made now: anything but the dragon as before; the dragon by turnsToDragon. */
export function mayTurnTo(bot: Bot, entity: Entity): boolean {
  return !isDragon(entity) || turnsToDragon(() => dragonSeen(bot, entity));
}
