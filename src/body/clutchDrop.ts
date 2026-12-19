// Round 10j (docs/phases/10j.md), the owner's word of 2026-11-25: "build into the pathfinding that it can also go down
// 4-high edges by placing a block at its landing spot, so it falls only 3 and takes no damage (it stood 5 minutes on the
// Nether portal and could not get down). Like the fall reflex with water, just a block instead, at 4-block falls." And:
// "it can place the block in free fall, the way water works."
//
// mineflayer-pathfinder drops a walk off an edge onto a floor at most maxDropDown (4) under the feet's cell: a fall of 3,
// which does no damage. A floor one deeper (a fall of 4, 1 damage) is no move of its. z10a-s5 (119 to 122 min) stood on
// its portal's top beam at feet 42, the floor all round at 37: every walk "no move from here" until the model bridged and
// dug its own step by hand.
//
// The planner's part (planClutchDrops): a straight drop off an edge whose floor lies exactly one deeper than the plugin's
// (a fall of 4), a block carried, the body's cells down the way free (nothing dug), the cell on the floor free to take a
// block (air, a plant, a snow layer of 1: walkOn.ts), the floor a block with a top, nothing in the step rules that forbids
// the take-off or the landing (lava beside, the void's or a cliff's edge are priced; lava in the way is no free cell, lava
// is never the floor): the move lands on the block it places in the fall, a fall of 3. Only that depth: a deeper floor
// leaves a fall of 4 or more with one block, which hurts. The body's part (catchDropsWithABlock), as the fall reflex places
// water (fallBreak.ts): at the take-off the block in hand; in the fall the look down at the floor's top, and the block
// placed on it right after the tick whose position the server has brings that top within reach and sight.
import type { Bot } from "mineflayer";
import type { Movements } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { eyeOf, fallDamage, lookAngles, REACH, SAFE_FALL, topOf } from "./fallBreak";
import { expectStepOff, letGoOfTheJump, noteClutchBlock, setFlightDropCatcher } from "./nav";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number, toBreak?: unknown[], toPlace?: unknown[], parkour?: boolean) => PlanNode;

/** The plugin's maxDropDown: a floor this far under the feet's cell is the deepest its own drop lands on (a fall of 3). */
export const PLUGIN_FLOOR_DEPTH = 4;
/** The clutch's floor: one deeper (a fall of 4 without the block, 3 with it). */
export const CLUTCH_FLOOR_DEPTH = PLUGIN_FLOOR_DEPTH + 1;
/** On top of the move (1) and the place cost: a little dearer than walking round where that is about as long. */
export const CLUTCH_EXTRA_COST = 2;
/** At this health or under no clutch drop is planned: a missed block is a fall of 4 (1 damage). */
export const CLUTCH_MIN_HEALTH = 2;
/** The ticks the take-off may take from the moment the bot stands at its edge (the plugin's step off, a turn). */
const TAKE_OFF_MS = 2500;

// 26b (docs/phases/26b.md): z26d (snap-94a8e02d, 2026-12-11, 88.12 min). The model's mc.place walked the bot off a fungus's crown
// by a clutch drop; a piglin 2.9 off cut the program in the fall, and the defend's shield fight began in the air. The fall's air
// steering below pressed the forward key toward the column's middle; the landing let go of nothing, nobody else held the legs (the
// walk was stopped, the fight stands), and the fight turned the body to the piglin every 50 ms: the bot walked after it 5 blocks to
// the rim over the lava sea in 2.1 s (the fall record's ticks: "g f" from the landing on, the plan the place's, none newer), until
// the rim guard's clicks let go of the keys there. The blows that came at the rim threw it 7.2 down into the lava. The forward
// key the steering pressed is let go at the landing, as a player's hand leaves the key when the drop is over; the walk that goes
// on after it (the plugin's plan) presses its own keys at its next tick. CLUTCHKEY26B=off: the line (the key left as it is).
export const clutchKeyKnobs = {
  letGo: (process.env.CLUTCHKEY26B ?? "on").trim().toLowerCase() !== "off"
};

/** 26b (pure): whether the landing lets go of the forward key: the fall's steering pressed it and it is still down (clutchKeyKnobs.letGo). */
export function letGoAtLanding(steered: boolean, forwardDown: boolean, knob = clutchKeyKnobs.letGo): boolean {
  return knob && steered && forwardDown;
}
/** A fall of a clutch drop is followed this long at most. */
const FALL_MS = 3000;

/**
 * gap1b: the walls' block (wallBlocks.ts), read when a flight's drop is asked: a static import closed a cycle (wallBlocks.ts reads
 * pillar.ts's PILLAR_BLOCKS at its load, pillar.ts loads nav.ts, nav.ts walkOn.ts, walkOn.ts this file), and where pillar.ts was
 * loaded first its list was not there yet (26 unit test files failed to load in the shared checkout).
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const walls = (): typeof import("./wallBlocks") => require("./wallBlocks") as typeof import("./wallBlocks");

// gap1b (docs/phases/gap1b.md; tobycm1 run 02, the owner's word of 2026-12-13 on it: "Yes, 4 blocks are quite normally possible,
// because he places a block before the landing and so takes no damage"). Run 02's flight from a zombie at health 9 was held at a
// drop of 4 by the lava guard (17e: "forward would fall 4.0 in a flight, more than it may (3)"; every key let go, sneak held), the
// zombie hit it there (9 to 6.5), and its blows put it down the drop all the same (6.5 to 5.5), the zombie after it: walls with the
// zombie in the pit, dead. It carried 1 cobblestone and 57 terracotta, and its flight's plan had no clutch drop. 17e's own
// exception is the block placed in the fall, and that exception was the planned walk's only. Now a
// flight's drop the guard would hold for 17e (a fall over 3 and no more than 4, which the block's height takes to 3) is the
// clutch's where the clutch catches it: a block to place carried (the walk's, else the walls' block, wallBlocks.ts 12n: a player
// clutches with whatever full block it carries), the cell on the floor free to take it (replaceable, no liquid, no mob in it), the
// floor a block with a full top, no lava under it or beside the landing, over CLUTCH_MIN_HEALTH, the body at the drop's column
// (the take-off's arming). Then the guard gives the keys (lavaGuard.ts GuardOptions.flightDrop), the take-off is armed as a
// planned one is (the step off announced: expectStepOff and noteClutchBlock, FLIGHT_TAKE_OFF_MS, taken back at once when the
// take-off is given up or the body lands), and the fall places the block as 10j's does. Anything else the guard holds as before. Not the water bucket: the fall reflex (fallBreak.ts) acts from a fall
// that takes 2 (ACT_FROM_DAMAGE), and a fall of 4 takes 1. GAP1B=off: the line (the flight's drop held, as 17e had it).
export const flightClutchKnobs = { on: (process.env.GAP1B ?? "on").trim().toLowerCase() !== "off" };
/** gap1b: how long a flight's drop armed for the clutch waits for its take-off (the guard sees it a few ticks ahead). */
export const FLIGHT_TAKE_OFF_MS = 1500;
/** gap1b: the furthest off the drop's column the body may stand when it is armed (the arming gives up beyond 1.6). */
export const FLIGHT_OFF_COLUMN = 1.5;

/** gap1b: the cell the block goes into, as the clutch reads it. */
export type FlightCell = "free" | "taken" | "liquid" | "mob";

/**
 * gap1b (pure): why a flight's drop the lava guard would hold for 17e is none the clutch catches, or null when it is one (see
 * flightClutchKnobs). `fall`: the guard's fall onto the floor; `lava`: lava under the floor's top or beside the landing.
 */
export function flightDropCatch(o: { on: boolean; fall: number; block: string | null; cell: FlightCell; floor: boolean; lava: boolean; health: number; offColumn: number }): string | null {
  if (!o.on) return "off";
  if (o.fall > SAFE_FALL + 1 + 1e-6) return `a fall of ${o.fall.toFixed(1)}, more than a block takes to ${SAFE_FALL}`;
  if (!o.block) return "no block to place";
  if (o.cell !== "free") return o.cell === "mob" ? "a mob in the landing's cell" : o.cell === "liquid" ? "a liquid in the landing's cell" : "the landing's cell takes no block";
  if (!o.floor) return "no floor to set the block on";
  if (o.lava) return "lava at the landing";
  if (o.health <= CLUTCH_MIN_HEALTH) return `health ${o.health} (a missed block's fall)`;
  if (o.offColumn > FLIGHT_OFF_COLUMN) return "not at the drop's column yet";
  return null;
}

/** A node of the plugin's plan, as its Move. `clutch`: the cell the block goes into (the clutch drop's, 10j). */
export interface PlanNode {
  x: number;
  y: number;
  z: number;
  remainingBlocks: number;
  cost: number;
  toBreak: unknown[];
  toPlace: unknown[];
  clutch?: { x: number; y: number; z: number };
}

type PBlock = { position?: Vec3; safe?: boolean; physical?: boolean; replaceable?: boolean; liquid?: boolean; boundingBox?: string; name?: string };
interface Self {
  bot: Bot;
  placeCost: number;
  getBlock(pos: Vec3Like, dx: number, dy: number, dz: number): PBlock;
  exclusionStep(block: PBlock): number;
  exclusionPlace(block: PBlock): number;
  getNumEntitiesAt(pos: Vec3Like | undefined, dx: number, dy: number, dz: number): number;
  getMoveDropDown(node: PlanNode, dir: { x: number; z: number }, neighbors: PlanNode[]): void;
}

/**
 * The clutch drop from `node` along `dir` (planClutchDrops), pushed onto `neighbors` when it may be taken: the feet's,
 * the head's and the body's cells down the way free (safe, no liquid) from the step's cell to the landing's, the cell on
 * the floor free to take a block (replaceable, no liquid), the floor a block (physical), CLUTCH_FLOOR_DEPTH under the
 * feet's cell, a block carried (node.remainingBlocks), no entity in the way, and no step rule or place rule at or over
 * 100 (lava beside the landing, a no-place zone): lands on its block, the node CLUTCH_FLOOR_DEPTH - 2 under.
 */
export function clutchMove(self: Self, node: PlanNode, dir: { x: number; z: number }, neighbors: PlanNode[]): void {
  if (node.remainingBlocks < 1) return;
  const free = (dy: number): PBlock | null => {
    const b = self.getBlock(node, dir.x, dy, dir.z);
    return b.safe && !b.liquid ? b : null;
  };
  // The head's and the feet's cells of the step, then the way down to the landing's feet (CLUTCH_FLOOR_DEPTH - 2 under).
  const cells: PBlock[] = [];
  for (let dy = 1; dy >= -(CLUTCH_FLOOR_DEPTH - 2); dy--) {
    const b = free(dy);
    if (!b) return;
    cells.push(b);
  }
  const into = self.getBlock(node, dir.x, -(CLUTCH_FLOOR_DEPTH - 1), dir.z);
  if (!into.replaceable || into.liquid || into.physical) return;
  const floor = self.getBlock(node, dir.x, -CLUTCH_FLOOR_DEPTH, dir.z);
  if (!floor.physical) return;
  if (self.getNumEntitiesAt(node, dir.x, -(CLUTCH_FLOOR_DEPTH - 1), dir.z) > 0) return;
  const step = cells[1];
  const landing = cells[cells.length - 1];
  let cost = 1 + self.placeCost + CLUTCH_EXTRA_COST;
  cost += self.exclusionStep(step);
  if (cost >= 100) return;
  cost += self.exclusionStep(landing);
  if (cost >= 100) return;
  cost += self.exclusionPlace(into);
  if (cost >= 100) return;
  const x = node.x + dir.x;
  const z = node.z + dir.z;
  const move = new Move(x, node.y - (CLUTCH_FLOOR_DEPTH - 2), z, node.remainingBlocks - 1, cost, [], []);
  move.clutch = { x, y: node.y - (CLUTCH_FLOOR_DEPTH - 1), z };
  neighbors.push(move);
}

/**
 * 10j: the clutch drop among the movements' moves: where the plugin's own drop off an edge finds no landing in a
 * direction (getMoveDropDown), the clutch drop is weighed there (clutchMove). Not at CLUTCH_MIN_HEALTH or under. On the
 * movements given (an own property: their copies take it along, as nav.ts's wrappers; a copy with no scaffolding counts
 * no block and plans none).
 */
export function planClutchDrops(bot: Bot, movements: Movements): void {
  const plugin = Object.getPrototypeOf(movements) as Self;
  (movements as unknown as Self).getMoveDropDown = function (this: Self, node: PlanNode, dir: { x: number; z: number }, neighbors: PlanNode[]): void {
    const before = neighbors.length;
    plugin.getMoveDropDown.call(this, node, dir, neighbors);
    if (neighbors.length > before || bot.health <= CLUTCH_MIN_HEALTH) return;
    // Not in a plan over the ground as it is (nav.ts bridgingMovements, the lava bridges' plan: no digging, no towers, no
    // block but the bridges'; its legs on land are walked, and planned again, by the walk's own movements): with the clutch
    // in it the delta's bridges were planned elsewhere (deltaApproach: 57.2 off the bricks, 2 of 2, against the line's 45.7).
    const own = this as unknown as { canDig: boolean; allow1by1towers: boolean };
    if (!own.canDig && !own.allow1by1towers) return;
    clutchMove(this, node, dir, neighbors);
  };
}

/** One clutch drop as the body took it (for the trace and the tests). */
export interface ClutchReport {
  /** The cell the block was for, and the feet's y at the take-off. */
  cell: Vec3Like;
  fromY: number;
  /** Ticks from leaving the ground: first in reach, the block sent, landed. */
  inReachTick: number | null;
  placedTick: number | null;
  landedTick: number | null;
  /** The block's name, and whether the client saw it there at the landing. */
  block: string | null;
  seen: boolean;
  landedY: number | null;
  /** The fall as the game counts it, and the health before and after. */
  fell: number;
  healthBefore: number;
  healthAfter: number | null;
  why: string[];
}

const reports = new WeakMap<Bot, ClutchReport[]>();

/** The clutch drops the body took (the last 20), newest last. */
export function clutchReports(bot: Bot): ClutchReport[] {
  return reports.get(bot) ?? [];
}

interface Armed {
  cell: Vec3;
  fromY: number;
  /** gap1b: a flight's drop: the block named for it (the walk's or the walls'). */
  block?: string;
  readyAt: number;
  report: ClutchReport | null;
  startTick: number;
  apexY: number;
  /** 26b: the fall's steering pressed the forward key. */
  steered?: boolean;
}

/**
 * A point on the floor's top face to click from the eyes, and whether it is within REACH and the ray from the eyes meets
 * the floor block's top first (as the server aims a click from the eyes it knows): the face's middle when the eyes see it
 * (a look straight down over the column, its yaw toward the column's middle), else the face's point nearest the eyes
 * (inside its edges by 0.05).
 */
function topInSight(bot: Bot, floor: Vec3, eye: Vec3): { aim: Vec3; distance: number; seen: boolean } {
  const raycast = (bot.world as unknown as { raycast: (from: Vec3, dir: Vec3, range: number) => (Block & { face?: number }) | null }).raycast.bind(bot.world);
  const meets = (aim: Vec3): { aim: Vec3; distance: number; seen: boolean } => {
    const distance = eye.distanceTo(aim);
    if (distance > REACH) return { aim, distance, seen: false };
    const hit = raycast(eye, aim.minus(eye).normalize(), distance + 0.3);
    return { aim, distance, seen: !!hit && hit.position.equals(floor) && hit.face === 1 };
  };
  const middle = meets(new Vec3(floor.x + 0.5, floor.y + 1, floor.z + 0.5));
  if (middle.seen) return middle;
  const clamp = (v: number, lo: number): number => Math.min(lo + 0.95, Math.max(lo + 0.05, v));
  const nearest = meets(new Vec3(clamp(eye.x, floor.x), floor.y + 1, clamp(eye.z, floor.z)));
  return nearest.seen || nearest.distance < middle.distance ? nearest : middle;
}

/** Off-centre (blocks) over the drop's column the fall's air steering lets be. */
const STEER_FROM = 0.2;

/** The walk's block (the plugin's pick, nav.ts keepStoneForPickaxes), carried, or null. */
function walkBlock(bot: Bot): { name: string; type: number } | null {
  const movements = bot.pathfinder?.movements as unknown as { getScaffoldingItem?: () => { name: string; type: number } | null } | undefined;
  return movements?.getScaffoldingItem?.() ?? null;
}

/**
 * The block the walk builds with into the hand (gap1b: the one `named`, a flight's drop's): at once from the hotbar, else
 * equipped.
 */
function blockInHand(bot: Bot, named?: string): string | null {
  const id = named ? bot.registry.itemsByName[named]?.id : undefined;
  const item = named ? (id !== undefined && bot.inventory.items().some((i) => i.type === id) ? { name: named, type: id } : null) : walkBlock(bot);
  if (!item) return null;
  if (bot.heldItem?.type === item.type) return item.name;
  const slots = bot.inventory.slots;
  for (let s = 36; s <= 44; s++) {
    if (slots[s]?.type === item.type) {
      bot.setQuickBarSlot(s - 36);
      return item.name;
    }
  }
  const held = bot.inventory.items().find((i) => i.type === item.type);
  if (held) void bot.equip(held, "hand").catch(() => undefined);
  return item.name;
}

/**
 * 10j: the body's part of the clutch drop. The plan's clutch nodes are read from each plan the plugin makes
 * (path_update): its node's height set back where the walk stands on the block (the plugin's post-processing puts a node
 * with no floor of its own one lower), and its take-off cell kept. On the ground in a take-off cell: the block into the
 * hand and the step guard told (nav.ts expectStepOff). Off the ground from there: the look kept down at the floor's top
 * each tick after the plugin's own, and the block placed on it right after the first position sent from which it is in
 * reach and in sight; the landing reported ("clutch_drop").
 */
export function catchDropsWithABlock(bot: Bot): void {
  let takeOffs: Array<{ from: Vec3; cell: Vec3; fromY: number }> = [];
  // gap1b: a flight's drop the guard let through for the clutch (flightDropCatch), its take-off until `until`.
  let flightTakeOffs: Array<{ from: Vec3; cell: Vec3; fromY: number; until: number; block: string }> = [];
  const allTakeOffs = (): Array<{ from: Vec3; cell: Vec3; fromY: number; block?: string }> => {
    if (flightTakeOffs.length === 0) return takeOffs;
    const now = Date.now();
    flightTakeOffs = flightTakeOffs.filter((k) => k.until > now);
    return [...takeOffs, ...flightTakeOffs];
  };
  let armed: Armed | null = null;
  let ticks = 0;
  // gap1b: a reason the flight's drop is held, said once in 10 s.
  let said = { why: "", at: 0 };
  // gap1b: asked by the lava guard for a flight's drop it would hold for 17e (nav.ts setFlightDropCatcher, lavaGuard.ts flightDrop).
  setFlightDropCatcher(bot, (cell: Vec3, fall: number): boolean => {
    const e = bot.entity;
    if (!e?.position || !e.onGround) return false;
    if ((armed && armed.cell.equals(cell)) || allTakeOffs().some((k) => k.cell.equals(cell))) return true;
    const block = walkBlock(bot)?.name ?? walls().wallBlock(bot);
    const into = bot.blockAt(cell);
    const floor = bot.blockAt(cell.offset(0, -1, 0));
    const lavaAt = (x: number, y: number, z: number): boolean => /lava/.test(bot.blockAt(new Vec3(x, y, z))?.name ?? "");
    const lava = lavaAt(cell.x, cell.y - 1, cell.z) || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => lavaAt(cell.x + dx, cell.y, cell.z + dz) || lavaAt(cell.x + dx, cell.y + 1, cell.z + dz));
    // The server refuses a block whose box an entity's box meets (the pathfinder's passable entities aside: items, orbs, arrows).
    const passable = (bot.pathfinder?.movements as unknown as { passableEntities?: Set<string> } | undefined)?.passableEntities;
    const mob = Object.values(bot.entities).some((m) => {
      if (m === e || !m.position || passable?.has(m.name ?? "") || m.type === "projectile" || m.name === "item" || m.name === "experience_orb") return false;
      const r = (m.width ?? 0.6) / 2;
      return m.position.x + r > cell.x && m.position.x - r < cell.x + 1 && m.position.z + r > cell.z && m.position.z - r < cell.z + 1 && m.position.y < cell.y + 1 && m.position.y + (m.height ?? 1.8) > cell.y;
    });
    const cellRead: FlightCell = !into || into.boundingBox !== "empty" ? "taken" : /water|lava|bubble_column/.test(into.name) ? "liquid" : mob ? "mob" : "free";
    const why = flightDropCatch({
      on: flightClutchKnobs.on,
      fall,
      block,
      cell: cellRead,
      floor: !!floor && floor.boundingBox === "block" && topOf(floor) === floor.position.y + 1,
      lava,
      health: bot.health,
      offColumn: Math.hypot(e.position.x - (cell.x + 0.5), e.position.z - (cell.z + 0.5))
    });
    if (why) {
      if ((why !== said.why || Date.now() - said.at > 10_000) && why !== "off" && why !== "not at the drop's column yet") {
        said = { why, at: Date.now() };
        bot.emit("lava_guard" as never, `a flight's drop of ${fall.toFixed(1)} at (${cell.x}, ${cell.y}, ${cell.z}) held: ${why} (gap1b)` as never);
      }
      return false;
    }
    said = { why: "", at: 0 };
    const feet = new Vec3(Math.floor(e.position.x), Math.floor(e.position.y + 0.01), Math.floor(e.position.z));
    flightTakeOffs.push({ from: feet, cell: cell.clone(), fromY: feet.y, until: Date.now() + FLIGHT_TAKE_OFF_MS, block: block! });
    noteClutchBlock(bot, true, FLIGHT_TAKE_OFF_MS);
    expectStepOff(bot, FLIGHT_TAKE_OFF_MS);
    bot.emit("lava_guard" as never, `a flight's drop of ${fall.toFixed(1)} at (${cell.x}, ${cell.y}, ${cell.z}) let through: ${block} placed in the fall (gap1b)` as never);
    return true;
  });
  bot.on("path_update" as never, ((results: { path?: PlanNode[] }) => {
    const path = results?.path ?? [];
    const found: typeof takeOffs = [];
    for (let i = 0; i < path.length; i++) {
      const n = path[i];
      if (!n.clutch) continue;
      // The plugin lowered a node with no floor under it by one (postProcessPath): it stands on the block placed.
      if (n.y < n.clutch.y + 1) n.y = n.clutch.y + 1;
      const prev = i > 0 ? path[i - 1] : bot.entity?.position;
      if (!prev) continue;
      found.push({ from: new Vec3(Math.floor(prev.x), Math.floor(prev.y + 0.01), Math.floor(prev.z)), cell: new Vec3(n.clutch.x, n.clutch.y, n.clutch.z), fromY: n.clutch.y + CLUTCH_FLOOR_DEPTH - 1 });
    }
    takeOffs = found;
  }) as never);
  const finish = (a: Armed, why?: string): void => {
    const r = a.report;
    armed = null;
    // gap1b: a flight's drop landed (or ended) takes its step off back.
    if (a.block) expectStepOff(bot, 0);
    // 26b: the forward key the fall's steering pressed let go (clutchKeyKnobs.letGo).
    if (letGoAtLanding(a.steered === true, bot.controlState.forward)) bot.setControlState("forward", false);
    if (!r) return;
    if (why) r.why.push(why);
    r.landedTick ??= ticks - a.startTick;
    r.landedY = Math.round(bot.entity.position.y * 100) / 100;
    r.fell = Math.round((a.apexY - bot.entity.position.y) * 100) / 100;
    const block = bot.blockAt(a.cell);
    r.seen = !!block && block.boundingBox === "block";
    const list = reports.get(bot) ?? [];
    list.push(r);
    if (list.length > 20) list.shift();
    reports.set(bot, list);
    const healthBefore = r.healthBefore;
    // The server's health after the landing comes a moment later.
    setTimeout(() => {
      r.healthAfter = bot.health;
      const say = `${r.placedTick !== null ? `${r.block} placed on the floor at (${a.cell.x}, ${a.cell.y - 1}, ${a.cell.z}) ${r.placedTick} ticks into the fall` : `no block placed (${r.why.join("; ") || "never in reach"})`}; landed at y ${r.landedY} after ${r.fell} (${r.seen ? "on the block" : "on the floor"}); health ${healthBefore} -> ${bot.health} (a fall of 4 hurts ${fallDamage(4)})`;
      bot.emit("clutch_drop" as never, say as never);
    }, 400);
  };
  bot.on("physicsTick", () => {
    ticks++;
    const e = bot.entity as (Bot["entity"] & { isInWater?: boolean; isInLava?: boolean }) | undefined;
    if (!e?.position) return;
    const feet = new Vec3(Math.floor(e.position.x), Math.floor(e.position.y + 0.01), Math.floor(e.position.z));
    // The take-off: in its cell, or over the drop's column at its height with the box still on the edge.
    const atTakeOff = (k: { from: Vec3; cell: Vec3; fromY: number }): boolean => k.from.equals(feet) || (feet.x === k.cell.x && feet.z === k.cell.z && feet.y === k.fromY);
    if (!armed) {
      const offs = allTakeOffs();
      if (!e.onGround || offs.length === 0) return;
      const t = offs.find(atTakeOff);
      if (!t) return;
      armed = { cell: t.cell, fromY: t.fromY, readyAt: Date.now(), report: null, startTick: ticks, apexY: e.position.y, ...(t.block ? { block: t.block } : {}) };
      // 17e (nav.ts noteClutchBlock): a take-off with no block to place in the fall is no step off the guard lets a flight take.
      // gap1b: a flight's drop for FLIGHT_TAKE_OFF_MS only (the guard's 17e back after it).
      const ms = t.block ? FLIGHT_TAKE_OFF_MS : TAKE_OFF_MS;
      noteClutchBlock(bot, blockInHand(bot, t.block) !== null, ms);
      expectStepOff(bot, ms);
    }
    const a = armed;
    if (e.onGround || e.isInWater || e.isInLava) {
      if (a.report) {
        finish(a);
        return;
      }
      // Given up on the ground: the plan has it no more (a new plan's jump is not taken back), too long, or away from it.
      if (!allTakeOffs().some((k) => k.cell.equals(a.cell)) || Date.now() - a.readyAt > (a.block ? FLIGHT_TAKE_OFF_MS : TAKE_OFF_MS) || Math.abs(e.position.y - a.fromY) > 0.6 || Math.hypot(e.position.x - (a.cell.x + 0.5), e.position.z - (a.cell.z + 0.5)) > 1.6) {
        // gap1b: a flight's drop given up takes its step off back (17e's worst of 4 again for every other way at once).
        if (a.block) expectStepOff(bot, 0);
        armed = null;
        return;
      }
      // A step off, not a jump nor a sprint (after the plugin's keys this tick): a jump's height is fallen too (a fall of 4 on
      // the block, 1 damage: the stone ledges' first runs), and a sprint carries the body past the column before it lands.
      if (bot.controlState.jump || bot.controlState.sprint) {
        bot.setControlState("sprint", false);
        letGoOfTheJump(bot);
      }
      return;
    }
    if (!a.report) {
      // Off the ground: a fall of this clutch only near its column and from its height.
      const near = Math.hypot(e.position.x - (a.cell.x + 0.5), e.position.z - (a.cell.z + 0.5)) <= 1.4 && e.position.y <= a.fromY + 1.3;
      if (!near) {
        if (a.block) expectStepOff(bot, 0);
        armed = null;
        return;
      }
      a.startTick = ticks;
      a.apexY = Math.max(e.position.y, a.fromY);
      a.report = { cell: { x: a.cell.x, y: a.cell.y, z: a.cell.z }, fromY: a.fromY, inReachTick: null, placedTick: null, landedTick: null, block: blockInHand(bot, a.block), seen: false, landedY: null, fell: 0, healthBefore: bot.health, healthAfter: null, why: [] };
    }
    if (Date.now() - a.readyAt > TAKE_OFF_MS + FALL_MS) {
      finish(a, "the fall took too long");
      return;
    }
    // The look down at the floor's top, after the plugin's own look this tick: the position packet takes it along.
    const cx = a.cell.x + 0.5;
    const cz = a.cell.z + 0.5;
    if (a.report.placedTick === null) {
      const floor = a.cell.offset(0, -1, 0);
      const { aim } = topInSight(bot, floor, eyeOf(e.position));
      const look = lookAngles(eyeOf(e.position), aim);
      void bot.look(Math.hypot(e.position.x - cx, e.position.z - cz) > 0.05 ? lookAngles(e.position, new Vec3(cx, e.position.y, cz)).yaw : look.yaw, look.pitch, true);
    }
    // Over the column until the landing, the plugin's keys overruled (its plan, made again in the air when the block
    // appears, walks on toward its goal and took the body off the block: a fall of 4 beside it): no jump, no sprint, forward
    // toward the column's middle only while off it and not already coming back (the air's push is small, 0.02 a tick).
    const off = Math.hypot(e.position.x - cx, e.position.z - cz);
    const back = off > 1e-3 ? ((cx - e.position.x) * e.velocity.x + (cz - e.position.z) * e.velocity.z) / off : 0;
    bot.setControlState("sprint", false);
    letGoOfTheJump(bot);
    for (const k of ["back", "left", "right"] as const) if (bot.controlState[k]) bot.setControlState(k, false);
    if (off > STEER_FROM && back < 0.1) {
      bot.entity.yaw = lookAngles(e.position, new Vec3(cx, e.position.y, cz)).yaw;
      bot.setControlState("forward", true);
      a.steered = true;
    } else if (bot.controlState.forward) bot.setControlState("forward", false);
  });
  // Right after the tick's position (and look) went to the server: the block placed if the floor's top is in reach and sight.
  bot.on("move", () => {
    const a = armed;
    if (!a?.report || a.report.placedTick !== null) return;
    const r = a.report;
    const floorPos = a.cell.offset(0, -1, 0);
    const floor = bot.blockAt(floorPos);
    const into = bot.blockAt(a.cell);
    if (!floor || floor.boundingBox !== "block" || (into && into.boundingBox === "block")) return;
    const eye = eyeOf(bot.entity.position);
    const { aim, seen } = topInSight(bot, floorPos, eye);
    if (!seen) return;
    r.inReachTick ??= ticks - a.startTick;
    const name = blockInHand(bot, a.block);
    if (!name || bot.heldItem?.name !== name) {
      if (!r.why.includes("the block was not in hand yet")) r.why.push("the block was not in hand yet");
      return;
    }
    r.placedTick = ticks - a.startTick;
    r.block = name;
    const place = (bot as unknown as { _genericPlace: (b: Block, face: Vec3, o: Record<string, unknown>) => Promise<unknown> })._genericPlace;
    void place.call(bot, floor, new Vec3(0, 1, 0), { forceLook: "ignore", delta: aim.minus(floorPos), swingArm: "right" }).catch((error: unknown) => {
      r.why.push(`the place was refused: ${error instanceof Error ? error.message : String(error)}`);
    });
  });
}
