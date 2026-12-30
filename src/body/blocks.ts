import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { matchesName } from "../core/conditions";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { guarded, sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { nestKeepsOut } from "./nest";
import { collectKeepsOut } from "./outpost";
import { HURTING_FALL, dropWay, floorDigKnobs, floorFallRefused, minYOf, underFeet, type FloorRead } from "./floorDig";
import { equipUnlocked, gained, inventoryCount } from "./items";
import { requireBlockIds, requireItem, toolsForBlock } from "./knowledge";
import { BLOCK_REACH, GoalReach, REACH, defaultNavTimeout, distanceToBlock, eyePosition, onNarrowPerch, requirePos, runGoal, stopNavigation, walkVetoOf } from "./nav";
import { guardWords } from "./wallHold";
import { chaseInWater, goUnderWater, swimAt, underWaterGoTo } from "./swim";
import { holdsWater } from "./breathing";
import { breakKnobs, breaksWithoutDrop, chooseTool, dugByHand } from "./tools";
import { catchHidesOre, ceilingDropFalls } from "./ceilingGold";
import { carriedNow, carriesPickaxe, needsPickaxe, noPickaxeWords } from "./pickaxePlan";
import { readyToWorkUnderWater } from "./underwater";
import { standForDig, withKeel } from "./waterDig";
import { blockSight, eyesOf, faceSight } from "./vanilla";
import { WEB_CUTTER_ONLY, bodyWebRefusal, cobwebKnobs, webCrossed, webOnLine } from "./cobweb";
import { cellReadOf, webFreeLine } from "./spawnerSide";
import { lavaOntoBot } from "./lavaFlow";
import { lavaThroughPortal, pocketKnobs } from "./portalPocket";
import { spawnPlaceRefusal } from "./spawnCell";
import { portalFrameRefusal } from "./portalFrame";
import { flammableFloorKnobs, flammableFloorRefusal } from "./flammableFloor";
import { mineVein, veinKind, type VeinResult } from "./vein";
import { opensOnClick } from "./windows";
import { fightFloorBarred, fightFloorKnobs, floatingFallUnder, inFight } from "./fightEdge";
import { float1Knobs } from "./floatingFloor";
import { nicheCell, tableHoleCell } from "./cook";
import { bedRoomKnobs, clearRoomFor, freeForPlacing } from "./placeRoom";
import { dryFloodRefusal, floodRefusal, placeRefusal, stationRefusal } from "./wayOut";
import { dropLanding, dropRest, dropsNote, fallsAway, joinDropsLeft, type DropLeft } from "./oreDrops";
import { ROOM_RESERVE } from "./roomChoice";
import { backPending, freeSlotsOf, makeRoom, makeRoomKnobs, roomForDrop, roomForItem, roomThrownSince, throwBack, thrownByBody, withRoomPurpose } from "./makeRoom";
import { voidAllowed } from "./voidDeath";
import { stationBackKnobs } from "./stationBack";
import { stepsAside } from "./placeAside";
import type { Entity } from "prismarine-entity";
import { fellKnobs, finishTrunk, isTrunk, type FellResult } from "./fellTree";
import { builtLogsWords, isLogKind, lookOf, treeLog, treeLogKnobs } from "./treeLog";
import { placedAt } from "./placed";

const AIR = new Set(["air", "cave_air", "void_air"]);
const LIQUIDS = new Set(["water", "lava", "bubble_column"]);
/** Blocks a new block may simply replace. */
export const REPLACEABLE = new Set([
  ...AIR,
  ...LIQUIDS,
  "short_grass",
  "grass",
  "tall_grass",
  "fern",
  "large_fern",
  "dead_bush",
  "snow",
  "vine",
  "seagrass",
  "tall_seagrass",
  "fire",
  "soul_fire",
  "leaf_litter",
  "short_dry_grass",
  "tall_dry_grass",
  "bush",
  "glow_lichen",
  "hanging_roots",
  "crimson_roots",
  "warped_roots",
  "nether_sprouts"
]);

/** Blocks that fall when nothing holds them up: a dug one lets the column above drop by one. */
const FALLS = ["sand", "red_sand", "gravel", "suspicious_sand", "suspicious_gravel", "*_concrete_powder", "anvil", "chipped_anvil", "damaged_anvil", "dragon_egg"];

const FACES = [new Vec3(0, 1, 0), new Vec3(0, -1, 0), new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)];
const WATERY = new Set(["water", "bubble_column", "kelp", "kelp_plant", "seagrass", "tall_seagrass"]);

/** Faces of the block at `pos` that touch lava. */
export function lavaAround(bot: Bot, pos: Vec3): Vec3Like[] {
  return FACES.map((f) => pos.plus(f)).filter((p) => bot.blockAt(p)?.name === "lava").map((p) => ({ x: p.x, y: p.y, z: p.z }));
}

/** True when water touches the block: digging it means working under water. */
export function underWater(bot: Bot, pos: Vec3): boolean {
  return FACES.some((f) => WATERY.has(bot.blockAt(pos.plus(f))?.name ?? ""));
}

/** The top of the lava over `p` (the highest lava cell of its column), within 8. */
function lavaColumnTop(bot: Bot, p: Vec3Like): number {
  let y = p.y;
  while (y < p.y + 8 && bot.blockAt(new Vec3(p.x, y + 1, p.z))?.name === "lava") y++;
  return y;
}

/**
 * Lava touching the block: without allowLava never dug (lava_nearby); with it dug unless the lava
 * would run onto the bot from where it stands (5z: lavaFlow.lavaOntoBot; the lava beside the feet,
 * the head or over them). Before 5z the refusal said "Pass { allowLava: true } to dig anyway", and in
 * r1 the model did that for the block beside its feet with lava heard behind it, twice in two runs
 * (5s's R298, the coordinator's R025): the lava ran onto the bot both times, the second time
 * it died. `planned`: the body's own construct (castPortal's cells), whose lava's way is planned.
 */
function refuseLava(bot: Bot, pos: Vec3, name: string, options: { allowLava?: boolean; lavaPlanned?: boolean } = {}): void {
  const lava = lavaAround(bot, pos);
  // 22c (portalPocket.ts, pocketKnobs.frame): a frame block of a lit portal brings the portal down, and its cells open to the lava
  // beside them (z22c: the frame block beside the bot in the portal, dug with nothing touching it; the lava in front of the
  // portal's cells ran into them and the bot burned there).
  const portal = pocketKnobs.frame ? lavaThroughPortal((p) => bot.blockAt(p), pos, bot.entity.position, String(bot.game?.dimension ?? "")) : null;
  const portalLava = portal?.lava ?? [];
  if (lava.length === 0 && portalLava.length === 0) return;
  const data = { position: { x: pos.x, y: pos.y, z: pos.z }, lava: [...lava, ...portalLava.map((p) => ({ x: p.x, y: p.y, z: p.z }))] };
  const besideOnto = options.lavaPlanned || lava.length === 0 ? null : lavaOntoBot((p) => bot.blockAt(p), pos, bot.entity.position, String(bot.game?.dimension ?? ""));
  const portalOnto = options.lavaPlanned ? null : (portal?.onto ?? null);
  if (!besideOnto && portalOnto) {
    throw new ActionError(
      "lava_nearby",
      `${name} at ${fmt(pos)}: dug, the lava would run onto the bot (${portalOnto}), so it is not dug, allowLava or not. Wall that lava off first (a block into each lava cell beside the portal's cells), or dig from where it does not reach`,
      { ...data, onto: portalOnto, portal: portal!.opened.length }
    );
  }
  const onto = besideOnto;
  const touches = lava.length > 0 ? `${name} at ${fmt(pos)} touches lava at ${lava.map(fmt).join(", ")}` : `${name} at ${fmt(pos)} holds a lit portal with lava beside its cells at ${portalLava.slice(0, 3).map(fmt).join(", ")}`;
  if (onto) {
    const top = Math.max(...lava.map((l) => lavaColumnTop(bot, l)));
    throw new ActionError(
      "lava_nearby",
      `${touches}: dug, the lava would run onto the bot (${onto}), so it is not dug, allowLava or not. To look at lava you hear behind a wall, open the wall above the lava's level, where it lies below your feet: the lava there goes up to y ${top}, so stand with the feet at y ${top + 1} or higher (mc.pillar(n) up to it) and dig the two blocks towards it at the feet and the head, a doorway to look through; deep down the lava lakes lie at y -55 and below`,
      { ...data, lavaTop: top, onto }
    );
  }
  if (options.allowLava) return;
  throw new ActionError("lava_nearby", `${touches}; digging it lets the lava out into the hole (from where the bot stands it would not reach the bot): { allowLava: true } digs it`, data);
}

const OPEN_BELOW = (name: string | undefined): boolean => name === undefined || AIR.has(name) || name.endsWith("_leaves") || REPLACEABLE.has(name);

/** Does the bot carry anything the pathfinder may stand on to climb (dirt, cobblestone and the like)? */
function carriesScaffolding(bot: Bot): boolean {
  const ids = new Set((bot.pathfinder?.movements as { scafoldingBlocks?: number[] } | undefined)?.scafoldingBlocks ?? []);
  return bot.inventory.slots.some((item, i) => i >= 5 && item !== null && item !== undefined && ids.has(item.type));
}

/**
 * Whether some spot on the ground nearby has the block within arm's reach: a solid block to stand
 * on with two free cells above it, from which the eyes are within reach of the block's centre.
 * Only meaningful for a block that hangs in the open (a log high in a tree, the rest of a trunk
 * whose base is gone); a buried block is reached by digging and needs no such spot.
 */
function groundSpotInReach(bot: Bot, pos: Vec3): boolean {
  const centre = pos.offset(0.5, 0.5, 0.5);
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      for (let y = pos.y + 1; y >= pos.y - 7; y--) {
        const ground = bot.blockAt(new Vec3(pos.x + dx, y, pos.z + dz));
        if (!ground || ground.boundingBox !== "block") continue;
        const feet = bot.blockAt(new Vec3(pos.x + dx, y + 1, pos.z + dz));
        const head = bot.blockAt(new Vec3(pos.x + dx, y + 2, pos.z + dz));
        if (!feet || !head || feet.boundingBox === "block" || head.boundingBox === "block") continue;
        const eye = new Vec3(pos.x + dx + 0.5, y + 1 + EYE_HEIGHT, pos.z + dz + 0.5);
        if (eye.distanceTo(centre) <= REACH) return true;
        break;
      }
    }
  }
  return false;
}

const EYE_HEIGHT = 1.62;

/** Trunks and stems: a column of them stands on the ground, and what is above the base hangs once the base is gone. */
const TRUNK = /_(log|stem|wood|hyphae)$/;

/**
 * How many open cells (air, leaves, plants) lie under the block before solid ground; for a trunk,
 * the trunk under it counts as open too. Before 4f every block of the same kind counted, and for a
 * block that the ground is made of (end stone, stone) that made the top of the ground the highest
 * up and the bottom of a pit the nearest the ground: `collect` took the deepest first and dug the
 * bot down (49 end stone on a flat floor of it left a pit 3 to 4 deep, in the arena).
 */
function heightAboveGround(bot: Bot, pos: Vec3, sameKind: (name: string) => boolean): number {
  const trunk = TRUNK.test(bot.blockAt(pos)?.name ?? "");
  let height = 0;
  for (let y = pos.y - 1; y >= pos.y - 12; y--) {
    const name = bot.blockAt(new Vec3(pos.x, y, pos.z))?.name;
    if (name === undefined) break;
    if (!OPEN_BELOW(name) && !(trunk && sameKind(name))) break;
    height += 1;
  }
  return height;
}

/** Placed blocks that are worth remembering where they are. */
const REMEMBERED_BLOCKS = ["crafting_table", "furnace", "chest", "trapped_chest", "barrel", "*_bed"];

const DROP_SETTLE_MS = 600;
/** 7w: an ore's drop still falling after the settle is waited for this long at most before a walk to it. */
const DROP_LAND_MS = 1500;
/** 7w: an ore's drop resting more than this below the feet is not walked (or dug) down to by the dig's pickup (loot.ts MINED_DOWN's). */
const NEAR_DROP_DOWN = 3;
const PICKUP_TIMEOUT_MS = 8000;
/**
 * 20g3: a drop in the water taken from land (pickUpNewDrops's `dry`) is waited for this long at most while it rises. A block's
 * drop falls through the air of its cell before the water runs in, sinks to the bottom, and rises from there slowly (the
 * game adds 0.0005 a tick to its speed up, 0.98 of it kept: the drill's drops 0.1 up in the first 1.5 s, half a block in
 * about 3 s, from 2 deep about 5 s).
 */
const DROP_RISE_MS = 6000;
/**
 * 20g3: a drop in the water whose height has not changed for this long is not waited for further: it lies held to the bottom
 * (a block dug under a flooded one fills with falling water, which pushes items down: the drill's drops of the bank's lower
 * stones lay at the bottom 2 under the bank's stands for 8 s and more, as in the game no player on the bank takes them).
 */
const DROP_STUCK_MS = 2500;
/** 20g3: where an item comes to float, over the bottom of the top cell of its column of water (just under the surface). */
export const FLOAT_DEPTH = 0.6;
const PICKUP_RADIUS = 6;
/** The words of the walk to a dug block's drop (runGoal's what): bareCave.ts's guard lets it pick a near one up in a cave (9q). */
export const PICK_UP_DROP = "pick up drop";

function posOf(block: Block): Vec3Like {
  return { x: block.position.x, y: block.position.y, z: block.position.z };
}

function fmt(p: Vec3Like): string {
  return `(${p.x}, ${p.y}, ${p.z})`;
}

/**
 * What to dig a block with (see chooseTool: the fastest tool that makes it drop, sparing iron
 * and better for blocks that need them). Returns null for the bare hand; throws missing_tool
 * when nothing carried makes the block drop, unless allowNoDrop is set (or the block is snow, 17b: tools.ts dugByHand).
 */
export function pickTool(bot: Bot, block: Block, allowNoDrop: boolean): string | null {
  // 17b (tools.ts dugByHand, the owner's word): snow is dug with the hand like dirt when no shovel is carried, never refused.
  const anyway = allowNoDrop || dugByHand(block.name);
  const choice = chooseTool(bot, block, anyway);
  if (choice.harvests || anyway) return choice.item?.name ?? null;
  const { tools } = toolsForBlock(bot, block.name);
  // 9f: no pickaxe at all: how one is made, or why none can be (pickaxePlan.ts's words).
  const pickaxe = tools.some((t) => t.endsWith("_pickaxe")) && !carriesPickaxe(bot) ? noPickaxeWords(carriedNow(bot)) : null;
  throw new ActionError("missing_tool", `${block.name} drops nothing without a tool; needs one of: ${tools.join(", ")}${pickaxe ? `. ${pickaxe}` : ""}`, {
    block: block.name,
    tools
  });
}

/**
 * 17b2 (tools.ts breakKnobs): mine's tool, a dig that only breaks breaking what drops nothing with what is carried (snow, a
 * cobweb) but for a block a pickaxe harvests; a dig for the drop (forDrop: mc.collect's) refusing it. The refusal's words say why.
 */
export function pickForDig(bot: Bot, block: Block, options: MineOptions): string | null {
  const breaks = options.forDrop !== true && breaksWithoutDrop(bot, block);
  try {
    return pickTool(bot, block, options.allowNoDrop === true || breaks);
  } catch (error) {
    if (!breakKnobs.on || !(error instanceof ActionError) || error.code !== "missing_tool") throw error;
    // 20e2 (cobweb.ts cobwebKnobs.mineCutter): mc.mine does not break a cobweb without a sword or shears either.
    if (options.forDrop === true && breaksWithoutDrop(bot, block)) error.message += block.name === "cobweb" && cobwebKnobs.mineCutter ? `: ${WEB_CUTTER_ONLY}` : `: mc.collect is for the drop; mc.mine breaks it without one`;
    else if (options.forDrop !== true && carriesPickaxe(bot) && needsPickaxe(bot, block)) error.message += `: mc.mine does not break it with what you carry, its drop would be lost (allowNoDrop: true breaks it anyway)`;
    throw error;
  }
}

/** 20e3: what cuts a cobweb (the registry's harvest tools: the swords and shears), for a refusal's data. */
function webTools(bot: Bot): string[] {
  return Object.keys(bot.registry.blocksByName.cobweb?.harvestTools ?? {}).map((id) => bot.registry.items[Number(id)]?.name).filter((n): n is string => !!n);
}

export function itemEntityIds(bot: Bot): Set<number> {
  const ids = new Set<number>();
  for (const entity of Object.values(bot.entities)) {
    if (entity.name === "item") ids.add(entity.id);
  }
  return ids;
}

/**
 * Where the game picks an item up: the player's box (0.6 wide, 1.8 high) grown by 1 sideways and 0.5
 * up and down meets the item's (0.25): its middle within 1.425 sideways of the player's, its bottom
 * from 0.75 under the feet to 2.3 over them. `sideways` leaves a margin; `at` is where the player
 * stands (its feet), or a cell's middle for a walk's plan.
 */
export function inPickupReach(at: Vec3Like, item: Vec3Like, sideways = 1.4): boolean {
  return Math.abs(item.x - at.x) <= sideways && Math.abs(item.z - at.z) <= sideways && item.y >= at.y - 0.6 && item.y <= at.y + 2.2;
}

/**
 * A walk that ends where the drop is picked up, not in its cell (6c): a drop in a hole at head height
 * in a wall is taken from in front of the wall. Walking into its cell dug head room through the rock
 * over it (the vein's server test: three stone dug for 8 ore at the first try, the bot on top of the
 * vein, and the digs opened faces of ore beside it). Planned with the cell's middle, to `sideways`.
 */
class GoalPickup extends goals.Goal {
  constructor(
    private readonly item: Vec3,
    private readonly sideways: number
  ) {
    super();
  }

  heuristic(node: { x: number; y: number; z: number }): number {
    const dx = Math.max(0, Math.abs(this.item.x - (node.x + 0.5)) - this.sideways);
    const dz = Math.max(0, Math.abs(this.item.z - (node.z + 0.5)) - this.sideways);
    const dy = this.item.y < node.y - 0.6 ? node.y - 0.6 - this.item.y : this.item.y > node.y + 2.2 ? this.item.y - node.y - 2.2 : 0;
    return Math.sqrt(dx * dx + dz * dz) + dy;
  }

  isEnd(node: { x: number; y: number; z: number }): boolean {
    return inPickupReach({ x: node.x + 0.5, y: node.y, z: node.z + 0.5 }, this.item, this.sideways);
  }
}

/**
 * The walks to a drop with `near` (6c), one after the other while it is not given: to within 1.4 of
 * the cell's middle, to within 0.7, then into the drop's cell as without `near`. A walk ends a little
 * off the middle (the bot at 2.4 for a cell's 2.5: a drop 1.38 from the middle was 1.48 from the bot
 * and not given), so the second; at 1.3 for the first, a drop 0.87 into the far corner of a hole's
 * cell, 1.37 from the cell in front, sent the walk digging the stone beside it (opening ore's faces).
 */
const PICKUP_STAGES = [1.4, 0.7];

/** 20g3: the blocks whose cell is water to the pathfinder's moves (breathing.ts holdsWater's, but the waterlogged). */
const WATER_CELLS = ["water", "bubble_column", "seagrass", "tall_seagrass", "kelp", "kelp_plant"];

/**
 * 20g3 (gatherFood.ts, docs/phases/20g3.md): runs `walk` with the pathfinder kept out of the water (no swim, no wade, no jump in):
 * the water's blocks avoided as the plugin avoids fire (blocksToAvoid: no move into a cell of them, no drop or diagonal step
 * down that lands in one; the drill's walks so dropped into a bank stone's flooded cell, from a tower, and stepped down into
 * one), no move to a node with water at its feet, its head or under its feet (the waterlogged too: swim.ts tunnelMovements's
 * rule), nor onto a cell `also` names; at a walk's pace with no jumps across gaps and no blocks placed (no sprint to slide on
 * past the stand at the water's edge, no tower to drop from). With `dig` false no block dug on the way either: the land as it
 * lies.
 */
export async function withNoWaterSteps<T>(bot: Bot, walk: () => Promise<T>, also?: (cell: Vec3) => boolean, dig = true): Promise<T> {
  type Rules = { allowSprinting?: boolean; allowParkour?: boolean; allow1by1towers?: boolean; canDig?: boolean; scafoldingBlocks?: number[]; blocksToAvoid?: Set<number>; exclusionAreasStep?: Array<(block: { position?: Vec3 }) => number> };
  const m = bot.pathfinder?.movements as unknown as Rules | undefined;
  const steps = m?.exclusionAreasStep;
  if (!m || !steps) return walk();
  const wet = (p: Vec3): boolean => holdsWater(bot.blockAt(p));
  const rule = (block: { position?: Vec3 }): number => (block.position && (wet(block.position) || wet(block.position.offset(0, -1, 0)) || also?.(block.position)) ? Infinity : 0);
  const was = { sprint: m.allowSprinting, parkour: m.allowParkour, towers: m.allow1by1towers, dig: m.canDig, scaffold: m.scafoldingBlocks };
  const avoided = WATER_CELLS.map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => id !== undefined && !(m.blocksToAvoid?.has(id) ?? true));
  m.allowSprinting = false;
  m.allowParkour = false;
  m.allow1by1towers = false;
  m.scafoldingBlocks = [];
  if (!dig) m.canDig = false;
  for (const id of avoided) m.blocksToAvoid?.add(id);
  steps.push(rule);
  try {
    return await walk();
  } finally {
    const i = steps.indexOf(rule);
    if (i >= 0) steps.splice(i, 1);
    for (const id of avoided) m.blocksToAvoid?.delete(id);
    m.allowSprinting = was.sprint;
    m.allowParkour = was.parkour;
    m.allow1by1towers = was.towers;
    m.canDig = was.dig;
    m.scafoldingBlocks = was.scaffold;
  }
}

/**
 * 20g3: where a drop at `p` comes to float: in the water, at FLOAT_DEPTH over the bottom of the top water cell of its column
 * (it rises to just under the surface; the walk to take it from land is planned to there, not to where it lies on the
 * bottom); out of the water, where it is.
 */
export function floatsAt(blockAt: (p: Vec3) => Block | null, p: Vec3): Vec3 {
  let cell = p.floored();
  if (!holdsWater(blockAt(cell))) return p.clone();
  for (let i = 0; i < 16 && holdsWater(blockAt(cell.offset(0, 1, 0))); i++) cell = cell.offset(0, 1, 0);
  return new Vec3(p.x, Math.max(p.y, cell.y + FLOAT_DEPTH), p.z);
}

/**
 * Walks onto item entities that appeared near `around` since `knownIds` was taken.
 * Returns how many of them it had to leave behind (out of reach, or the time ran out).
 * With `onlyAtFeet` it takes only what lies where it stands and walks to nothing. With `near` (the
 * vein, 6c) it walks only until the drop is within the game's pickup reach (GoalPickup).
 * 20g3: with `dry` (a block water touches mined from the bank, gatherFood.ts) a drop is taken from land only: a walk on the
 * land as it lies, no step into the water and no dig (withNoWaterSteps, GoalPickup), to where it comes to float in the game's
 * pickup reach (floatsAt), unless the bot stands there already; then it is waited for while it rises from the bottom
 * (DROP_RISE_MS). Planned to where it lay on the bottom, the drill's walks found no stand in reach of it, or dug down into the
 * bank beside the water for it. No such walk: left. Never swum or waded for (the owner's word: only where he would not have to
 * swim for it).
 * fell1: with `falls` (a trunk's log, fellTree.ts) a drop still in the air is walked to where it comes to rest, the floor under
 * it, not to where it hangs: the client hears an item's place about once a second, so right after the dig a log's drop is seen
 * where the log was, cells up in the trunk's place, and with blocks carried the walk built a tower there for it (the run of
 * 2026-12-07: two dirt set under birches whose every log was in reach from the ground). Not taken there, it is looked at once more.
 */
export async function pickUpNewDrops(ctx: ActionContext, around: Vec3, knownIds: Set<number>, onlyAtFeet = false, near = false, dry = false, falls = false): Promise<number> {
  const { bot } = ctx;
  await sleep(ctx, DROP_SETTLE_MS);
  const deadline = Date.now() + PICKUP_TIMEOUT_MS + (dry ? DROP_RISE_MS : 0);
  const gaveUpOn = new Set<number>();
  /** With `near`: how many of PICKUP_STAGES each drop has had (all of them: into its cell). */
  const stage = new Map<number, number>();
  /** With `near`: the drops waited for until they lay (7w). */
  const waitedOut = new Set<number>();
  /** 8j: what a room made here threw out: no drop, not gone for, not counted as missed. */
  const thrownHere = new Set<number>();
  /** fell1: with `falls`: the drops gone for at where they come to rest, once each. */
  const metAtRest = new Set<number>();
  while (Date.now() < deadline) {
    throwIfAborted(ctx);
    // 10l: nor what a room threw out lately anywhere (z10a-s5: each kill's pickup went for the last kill's thrown junk).
    const thrownBefore = thrownByBody(bot);
    const drop = Object.values(bot.entities)
      .filter((e) => e.name === "item" && !knownIds.has(e.id) && !gaveUpOn.has(e.id) && !thrownHere.has(e.id) && !thrownBefore.has(e.id) && e.position.distanceTo(around) <= PICKUP_RADIUS)
      .sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position))[0];
    if (!drop) return gaveUpOn.size;
    // 7w: with `near` (an ore's drops), one still falling is waited for until it lies, and looked at again from
    // there: a walk planned to where it hung in the air went nowhere (z1y-s8, drops over a cave).
    // 7w, the owner's word: a drop that comes to rest further down than a step or two is not walked or dug down
    // to (the server test's walk, planned to where the drop hung in the ore's cell, dug the wall); it is left and said
    // (digOne's dropsLeft). Where it comes to rest is read from the blocks under it (the client hears an item's place
    // about once a second only, so its height alone does not tell whether it still falls).
    if (near && !waitedOut.has(drop.id)) {
      waitedOut.add(drop.id);
      if (!liesOnABlock(bot, drop.position)) {
        if (restsBelowReach(bot, drop.position)) {
          gaveUpOn.add(drop.id);
          continue;
        }
        await settled(ctx, drop.id, Math.min(deadline, Date.now() + DROP_LAND_MS));
        continue;
      }
    }
    if (near && restsBelowReach(bot, drop.position)) {
      gaveUpOn.add(drop.id);
      continue;
    }
    // 8j: a drop no slot takes (z2g-s3: the sheep's mutton by a full inventory) is not walked to in vain: room is made
    // first (the model says what can go, makeRoom.ts), thrown away from the drop; with none made it is left, as a full
    // inventory took nothing up before either. The thrown items are no drops to go for.
    const stack = droppedStack(drop);
    if (stack && !roomForItem(bot, stack.name)) {
      const room = await roomForDrop(ctx, stack.name, drop.position);
      for (const id of room.made?.thrownIds ?? []) thrownHere.add(id);
      if (!room.fits) {
        gaveUpOn.add(drop.id);
        continue;
      }
    }

    const k = stage.get(drop.id) ?? 0;
    // 20g3: with `dry` the stages of `near` too (to the game's pickup reach, never into the drop's cell in the water).
    const reach = (near || dry) && k < PICKUP_STAGES.length ? PICKUP_STAGES[k] : null;
    // fell1: a log's drop in the air: where it comes to rest (the first look at it only; then it is where the client has it).
    const rest = falls && reach === null && !metAtRest.has(drop.id) && !liesOnABlock(bot, drop.position) ? dropRest((c) => bot.blockAt(c), drop.position) : null;
    if (rest) metAtRest.add(drop.id);
    const lies = rest ?? drop.position;
    const takenWhereItStands = reach !== null ? inPickupReach(bot.entity.position, drop.position) : lies.distanceTo(bot.entity.position) <= 1;
    if (!takenWhereItStands) {
      if (onlyAtFeet) {
        gaveUpOn.add(drop.id);
        continue;
      }
      // Merge of fell1 and 23a3: the cell asked is where the walk goes (`lies`: a trunk's drop in the air at its rest, else the drop's place).
      // 23a3 (fightEdge.ts fightFloorKnobs.drops; docs/phases/23a3.md): in a fight (inFight: a kill's pick-up in the defend,
      // fight_close, answer_hit), a drop on a floating floor over lava or a drop the health does not outlive is left: the fight's
      // plan steps on no such cell (nav.ts), and its walk went for the cell nearest it (a rim) or searched until its time was out.
      if (fightFloorKnobs.drops && inFight(bot) && fightFloorBarred(floatingFallUnder((c) => bot.blockAt(c), lies.offset(0, 0.2, 0)), bot.health)) {
        gaveUpOn.add(drop.id);
        continue;
      }
      const p = lies.floored();
      try {
        // 20g3: from land only (`dry`): to where it comes to float in the game's pickup reach, on the land as it lies (no step
        // into the water, no dig), unless there already; then waited for while it rises into that reach.
        if (dry) {
          const sideways = reach ?? PICKUP_STAGES[PICKUP_STAGES.length - 1];
          const now = (): Vec3 | null => bot.entities[drop.id]?.position ?? null;
          const afloat = floatsAt((c) => bot.blockAt(c), now() ?? drop.position);
          if (!inPickupReach(bot.entity.position, afloat, sideways)) {
            await withNoWaterSteps(bot, () => runGoal(ctx, new GoalPickup(afloat, sideways), Math.max(2000, deadline - Date.now()), PICK_UP_DROP), undefined, false);
          }
          // Until it is in that reach, or gone; not while it lies still (held at the bottom), nor once afloat out of that reach.
          let lastY = now()?.y ?? 0;
          let since = Date.now();
          const rises = (): boolean => {
            const at = now();
            if (!at || inPickupReach(bot.entity.position, at, sideways)) return true;
            if (Math.abs(at.y - lastY) > 0.01) {
              lastY = at.y;
              since = Date.now();
            }
            const afloatOut = at.y >= floatsAt((c) => bot.blockAt(c), at).y - 0.1 && (Math.abs(at.x - bot.entity.position.x) > sideways || Math.abs(at.z - bot.entity.position.z) > sideways);
            return afloatOut || Date.now() - since >= DROP_STUCK_MS;
          };
          await waitFor(ctx, rises, Math.max(0, Math.min(DROP_RISE_MS, deadline - Date.now())), 50);
          // Out of that reach still: risen (afloat, or on land), the next stage's nearer walk (a walk ends a little off its cell's
          // middle); held on the bottom (or past the last stage), left.
          const at = now();
          if (at && !inPickupReach(bot.entity.position, at, sideways)) {
            const risen = at.y >= floatsAt((c) => bot.blockAt(c), at).y - 0.1;
            if (risen && k + 1 < PICKUP_STAGES.length) stage.set(drop.id, k + 1);
            else gaveUpOn.add(drop.id);
            continue;
          }
        } else {
          // In water the drop floats up and the pathfinder moves only level: swim at it (4o). From a dry
          // place beside the water (a tunnel, a nook): into the water by the swim's plan, which opens the
          // wall between if one is there and counts the air there and back (4o2).
          const dropWet = holdsWater(bot.blockAt(drop.position.floored()));
          const botWet = holdsWater(bot.blockAt(bot.entity.position.floored())) || holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored()));
          if (chaseInWater(bot, drop.position)) await swimAt(ctx, () => bot.entities[drop.id]?.position ?? null, Math.max(2000, deadline - Date.now()));
          else if (dropWet && !botWet) {
            await goUnderWater(ctx, { x: drop.position.x, y: Math.floor(drop.position.y), z: drop.position.z }, { range: 1, way: "swim" });
            await swimAt(ctx, () => bot.entities[drop.id]?.position ?? null, Math.max(2000, deadline - Date.now()));
          } else await runGoal(ctx, reach !== null ? new GoalPickup(drop.position.clone(), reach) : new goals.GoalBlock(p.x, p.y, p.z), Math.max(2000, deadline - Date.now()), PICK_UP_DROP);
        }
      } catch (error) {
        if (error instanceof ActionError && error.code === "aborted") throw error;
        gaveUpOn.add(drop.id);
        continue;
      }
    }
    // Standing on it: the server picks it up once the item's pickup delay has passed.
    const carried = JSON.stringify(countInventory(bot.inventory.slots));
    const taken = await waitFor(ctx, () => !bot.entities[drop.id], 1500, 50);
    if (!taken) {
      if (reach !== null && !onlyAtFeet) stage.set(drop.id, k + 1);
      // fell1: not where it was to come to rest (it lies on a leaf, or beside): once more, from where the client has it now.
      else if (!rest) gaveUpOn.add(drop.id);
      continue;
    }
    // The inventory update follows the pickup by a tick or two.
    await waitFor(ctx, () => JSON.stringify(countInventory(bot.inventory.slots)) !== carried, 500, 25);
  }
  // Out of time: whatever new drop still lies there was missed.
  const thrownLately = thrownByBody(bot);
  return Object.values(bot.entities).filter((e) => e.name === "item" && !knownIds.has(e.id) && !thrownHere.has(e.id) && !thrownLately.has(e.id) && e.position.distanceTo(around) <= PICKUP_RADIUS).length;
}

/** The stack an item entity holds, or null (one gone before its metadata came has none: loot.ts's stackOf). */
export function droppedStack(entity: Entity): { name: string; count: number } | null {
  try {
    const item = (entity as unknown as { getDroppedItem?: () => { name: string; count: number } | null }).getDroppedItem?.();
    return item ? { name: item.name, count: item.count } : null;
  } catch {
    return null;
  }
}

/** 8j: the item a block drops when dug (the game data's first), for the room's request; the block's own name when it lists none. */
export function dropOfBlock(bot: Bot, blockName: string): string {
  const block = bot.registry.blocksByName[blockName] as unknown as { drops?: Array<number | { drop?: number | { id?: number } }> } | undefined;
  const first = block?.drops?.[0];
  const id = typeof first === "number" ? first : typeof first?.drop === "number" ? first.drop : first?.drop?.id;
  return (id !== undefined ? bot.registry.items[id]?.name : undefined) ?? blockName;
}

export interface MineOptions {
  /** Dig even if the block will drop nothing with the tools at hand (e.g. to clear a way). */
  allowNoDrop?: boolean;
  /**
   * carry1 (placeRoom.ts tableHoleByHand, crafting.ts setDownStation; the owner's word of 2026-12-16): the niche a crafting table
   * is set into, dug with no pickaxe carried: by hand, no pickaxe made for it first (pickaxeFirst: the table's craft is mostly
   * that pickaxe). With allowNoDrop.
   */
  handHole?: boolean;
  /**
   * 17b2 (tools.ts breakKnobs): the dig is for the block's drop (mc.collect's): a block that drops nothing with what is carried is
   * refused. Without it a dig only breaks, and such a block (snow, a cobweb) is broken all the same, but for a block a pickaxe
   * harvests (stone with no pickaxe, an ore with too weak a one).
   */
  forDrop?: boolean;
  /** false: leave the drop where it falls, e.g. a bar mined from a pillar, whose drop falls to the ground far below. Default true. */
  pickUp?: boolean;
  /** 20g3 (gatherFood.ts): the drop taken from land only, never swum or waded for (pickUpNewDrops's `dry`). */
  dryPickup?: boolean;
  /**
   * Dig even if lava touches the block, unless the lava would run onto the bot from where it stands
   * (5z). Without it such a block is refused with lava_nearby.
   */
  allowLava?: boolean;
  /** The body's own construct (castPortal): the lava's way is planned, no check that it reaches the bot. */
  lavaPlanned?: boolean;
  /**
   * An ore (6c, the owner's rule): go on with the rest of its vein, the ore of the same kind next to
   * what was dug that comes into sight (src/body/vein.ts). Off unless asked: mc.mine and mc.collect ask
   * for it unless the program passes vein: false; the body's own digs (a site, a tunnel) never do.
   */
  vein?: boolean;
  /**
   * 20d3 (tableKit.ts round, docs/phases/20d3.md): blocks never dug in the way to it (clearLineTo refuses such a one with
   * cannot_dig): the fetch of a table a cut left breaks no obsidian and no portal's frame for it (the owner's 109). 20d4
   * (stationBack.ts, docs/phases/20d4.md, the owner's 142): every take-back of the body's own station passes them, and the walk
   * to reach (digOne) breaks none of them either.
   */
  spare?: readonly string[];
  /**
   * 20e4 (spawnerSide.ts webFreeLine, docs/phases/20e4.md; spawners.ts putOutSpawner with no sword or shears): the line-of-sight
   * dig takes a line from the eyes to a face of the block that passes no cobweb, and digs the rock on it (at most as many as
   * it digs anyway), as a player aims past a web; with no such line it is refused (cannot_dig).
   */
  webFree?: boolean;
  /**
   * w15: a tree's log: go on with the rest of its trunk, under and over it (src/body/fellTree.ts), so that no
   * crown is left hanging. mc.mine and mc.collect do unless the program passes trunk: false; the body's own digs never.
   */
  trunk?: boolean;
}

export interface MineResult {
  mined: { name: string; position: Vec3Like };
  /** w15: the rest of the trunk felled after this log: how many more logs. */
  trunk?: { logs: number; left?: string };
  /** Items that ended up in the inventory because of this dig. Empty if nothing dropped or was picked up. */
  collected: Record<string, number>;
  /** Present when drops appeared but could not be picked up (they fell out of reach, or away from the one-wide tower the bot stands on). */
  missedDrops?: number;
  /** 7w: an ore's drops the pickup left, where each lies now and how far it fell (oreDrops.ts); the body gathers them only within a short walk. */
  dropsLeft?: DropLeft[];
  /** 7w: the same in a sentence. */
  dropsNote?: string;
  /** 7w: blocks set under ores first so that their drops did not fall away (a shaft or a cave under them). */
  caughtDrops?: number;
  /** Under water (4o): what was done for the dig first (down onto the floor, a breath from a door). */
  underWater?: string;
  /** The rest of the ore's vein (6c): how many more blocks were dug, which, and why it stopped. */
  vein?: VeinResult;
  /** 8j: what was thrown out to make room for the drops, and the model's reason. */
  madeRoom?: string;
}

/**
 * 20d4 (MineOptions.spare, stationBack.ts): `walk` with the bot's movements never breaking the blocks named `spare` (a copy, as
 * the cage's and the walk round's are; restored after). Nothing spared: `walk` as it is. Also cook.ts fetchLoad's way and walk to
 * the body's own furnace (7x's fetch back).
 */
export async function walkSparing<T>(bot: Bot, spare: readonly string[], walk: () => Promise<T>): Promise<T> {
  const ids = spare.map((name) => bot.registry.blocksByName[name]?.id).filter((id): id is number => id !== undefined);
  const pf = (bot as unknown as { pathfinder?: { movements?: object; setMovements(m: object): void } }).pathfinder;
  const usual = pf?.movements as { blocksCantBreak?: Set<number> } | undefined;
  if (!pf || !usual || !usual.blocksCantBreak || ids.length === 0) return walk();
  const copy = Object.assign(Object.create(Object.getPrototypeOf(usual)) as typeof usual, usual);
  copy.blocksCantBreak = new Set([...usual.blocksCantBreak, ...ids]);
  pf.setMovements(copy);
  try {
    return await walk();
  } finally {
    pf.setMovements(usual);
  }
}

/**
 * Digs whatever lies between the eyes and the block at `pos` until the block is in sight, nearest
 * first, at most six blocks: what a player does to get at an ore in the rock. Refuses a block that
 * cannot be dug, one that lava touches, and the block under the feet with a drop under it.
 */
async function clearLineTo(ctx: ActionContext, pos: Vec3, name: string, allowLava: boolean, lavaPlanned = false, maxDigs = 6, spare: readonly string[] = [], webFree = false): Promise<void> {
  const { bot } = ctx;
  for (let i = 0; i < 6; i++) {
    // 20e4 (MineOptions.webFree, spawnerSide.ts webFreeLine): a line to a face past every cobweb, the rock on it dug nearest
    // first; in sight on it: done. None: refused (the ray's blocker below may lie behind a web: on the place webbed all round
    // a niche's dig took the spawner so, through its web, docs/phases/20e4.md).
    const free = webFree ? webFreeLine(cellReadOf(bot), eyesOf(bot), pos, { floor: bot.entity.position.floored().offset(0, -1, 0), maxDigs }) : null;
    if (webFree && !free) {
      throw new ActionError("cannot_dig", `${name} at ${fmt(pos)}: no line from the eyes to it passes no cobweb (within ${maxDigs} blocks dug in the way); ${WEB_CUTTER_ONLY}`, { block: name });
    }
    if (free && free.digs.length === 0) return;
    const seen = blockSight(bot.world, eyesOf(bot), pos);
    // 20e3 (cobweb.ts cobwebKnobs.bodyDigs, webOnLine, docs/phases/20e3.md): a cobweb between the eyes and the point they see is
    // in the way (the ray passes it, a player's crosshair meets its outline): cut with a sword or shears, else refused.
    const web = !free && "sight" in seen && cobwebKnobs.bodyDigs ? webOnLine((x, y, z) => bot.blockAt(new Vec3(x, y, z))?.name, eyesOf(bot), seen.sight.point, pos) : null;
    if (web) {
      const words = bodyWebRefusal(bot, "cobweb", web);
      if (words) throw new ActionError("missing_tool", `${name} at ${fmt(pos)} is behind a cobweb at ${fmt(web)}: ${WEB_CUTTER_ONLY}, and neither is carried`, { inTheWay: { name: "cobweb", position: web }, block: "cobweb", tools: webTools(bot) });
    }
    if (!free && !web && ("sight" in seen || !seen.blocker)) return;
    const blocker = bot.blockAt(free ? new Vec3(free.digs[0].x, free.digs[0].y, free.digs[0].z) : web ? new Vec3(web.x, web.y, web.z) : (seen as { blocker: Block }).blocker.position);
    if (!blocker) return;
    if (i >= maxDigs) throw new ActionError("cannot_dig", `${name} at ${fmt(pos)} is behind ${blocker.name} at ${fmt(blocker.position)} after ${maxDigs} dug in the way`, { inTheWay: { name: blocker.name, position: posOf(blocker) } });
    if (LIQUIDS.has(blocker.name) || blocker.hardness === null || blocker.hardness < 0) {
      throw new ActionError("cannot_dig", `${name} at ${fmt(pos)} is behind ${blocker.name} at ${fmt(blocker.position)}, which cannot be dug`, { inTheWay: { name: blocker.name, position: posOf(blocker) } });
    }
    // 20d3 (MineOptions.spare): a block the caller keeps whole (the table fetch's obsidian and portal frames) is not dug.
    if (spare.includes(blocker.name)) {
      throw new ActionError("cannot_dig", `${name} at ${fmt(pos)} is behind ${blocker.name} at ${fmt(blocker.position)}, which is not broken for it`, { inTheWay: { name: blocker.name, position: posOf(blocker) } });
    }
    const feet = bot.entity.position.floored();
    if (blocker.position.equals(feet.offset(0, -1, 0)) && bot.blockAt(feet.offset(0, -2, 0))?.boundingBox !== "block") {
      throw new ActionError("cannot_dig", `${name} at ${fmt(pos)} is seen only through the block under the feet, with a drop under it`, { inTheWay: { name: blocker.name, position: posOf(blocker) } });
    }
    refuseLava(bot, blocker.position, blocker.name, { allowLava, lavaPlanned });
    // 9f: as the block itself (digOne): a pickaxe first for what lies in the way.
    if (!carriesPickaxe(bot) && needsPickaxe(bot, blocker)) await (await import("./pickaxeFirst")).pickaxeFirst(ctx, blocker, `dig ${blocker.name} in the way to ${name}`);
    const tool = pickTool(bot, blocker, true);
    await ctx.hand.run(async () => {
      if (tool) await equipUnlocked(ctx, tool);
      stopNavigation(bot);
      await guarded(ctx, bot.dig(blocker, true), { timeoutMs: bot.digTime(blocker) + 5000, cancel: () => bot.stopDigging(), what: `digging ${blocker.name} in the way` });
    });
    await waitFor(ctx, () => bot.blockAt(blocker.position)?.name !== blocker.name, 2000, 50);
  }
}


/**
 * Refuses to dig the block that holds the bot up when what lies under it is a fall that hurts.
 * A player can dig the block it stands on, but none who is careful does it out on a bridge or a
 * tower with the ground far below: in g1 (4c, and again in 4e) the model mined the block the bot
 * stood on 21 up, out on its own structure, and the bot "fell from a high place".
 */
function refuseFallFromUnderTheFeet(bot: Bot, pos: Vec3, name: string): void {
  // 13j: floorDig.ts's rule (lava and the void under it at any depth too), the words as before. 19b: water no longer breaks
  // the fall (floorDig.ts floorFallRefused, floorDigKnobs.water): z19c-s3's coal ore over an open cave, its water 13 down.
  // 19h3: the void under it not, in the End with none of the means against the crystals (voidDeath.ts voidAllowed: a death
  // allowed there; z19a-s1's mc.mine of the end stone under its feet at 379.6 min).
  const u = underFeet(bot.entity.position, pos, floorRead(bot), minYOf(bot));
  if (!u || !floorFallRefused(u, floorDigKnobs.water, u.into === "void" && voidAllowed(bot))) return;
  const under =
    u.into === "ground"
      ? `${u.fall - 1} blocks of air under it: digging it is a fall of ${u.fall} blocks (a fall hurts from ${HURTING_FALL})`
      : u.into === "water"
        ? `${u.fall - 1} blocks of air under it and water at their bottom: digging it is a fall of ${u.fall} blocks`
        : u.into === "lava"
          ? `lava ${u.fall - 1} under it`
          : u.into === "void"
            ? "the void under it"
            : "no ground known under it";
  throw new ActionError(
    "cannot_dig",
    `${name} at ${fmt(pos)} holds the bot up, with ${under}. Get down another way: pillar(-n) where a solid column is under the feet, or goTo the ground`,
    { block: { name, position: { x: pos.x, y: pos.y, z: pos.z } }, fall: u.fall }
  );
}

/** The world as floorDig.ts's rule reads it: a cell's name and whether it is a full block, null when not loaded. */
function floorRead(bot: Bot): FloorRead {
  return (q) => {
    const b = bot.blockAt(new Vec3(q.x, q.y, q.z));
    return b ? { name: b.name, full: b.boundingBox === "block" } : null;
  };
}

/**
 * 19b (the owner's word on z19c-s3: no dig of the block under the feet that leads to a fall; and no cave out of full gear):
 * the dig of the block that holds the bot up is a walk down the cells under it (floorDig.ts dropWay), judged by the walks'
 * judge of the call's context (bareCave.ts caveWalkVeto, for the model's mine and collect, their veins and the strip
 * mine's mines: out of full gear or with no food, no way into an open cave), which a dig from where the bot stands was not
 * (8u). A drop the fall rule lets pass (onto ground, or into water, less than HURTING_FALL) into an open cave is refused so.
 */
function refuseDropIntoCave(ctx: ActionContext, pos: Vec3, name: string): void {
  if (!floorDigKnobs.cave) return;
  const veto = walkVetoOf(ctx);
  if (!veto) return;
  const { bot } = ctx;
  const p = bot.entity.position;
  const u = underFeet(p, pos, floorRead(bot), minYOf(bot));
  if (!u) return;
  const refusal = veto(dropWay(pos, u), "success", `dig ${name} at ${fmt(pos)} from on top of it (a drop of ${u.fall} into the cells under it)`, p);
  if (refusal) throw refusal;
}

/**
 * Digs the block at a position with the best carried tool and picks up what it drops; with
 * `vein` and an ore, then the rest of its vein (6c).
 */
export async function mine(ctx: ActionContext, position: Vec3Like, options: MineOptions = {}): Promise<MineResult> {
  const t0 = Date.now();
  // An ore with its vein: its drops taken from where they are in pickup reach (GoalPickup), the first's too.
  const startName = options.vein ? startBlockName(ctx, position) : undefined;
  // 8j: what a request for room made in the dig's pickup names as gathered (the ore's drop).
  const purpose = { asking: `mine ${startName ?? "a block"}${options.vein ? " with its vein" : ""}`, wanted: startName ? [dropOfBlock(ctx.bot, startName)] : [] };
  const first = await withRoomPurpose(ctx.bot, purpose, () => digOne(ctx, position, options, 6, veinKind(startName) !== null));
  const kind = options.vein && options.pickUp !== false ? veinKind(first.mined.name) : null;
  if (!kind) {
    const made = roomThrownSince(ctx.bot, t0);
    return made ? { ...first, madeRoom: made } : first;
  }
  const { bot } = ctx;
  const before = countInventory(bot.inventory.slots);
  const drop = dropOfBlock(bot, first.mined.name);
  const veinPurpose = { asking: `the vein of ${first.mined.name}`, wanted: [drop] };
  const vein = await withRoomPurpose(bot, veinPurpose, () => mineVein(new Vec3(first.mined.position.x, first.mined.position.y, first.mined.position.z), kind, {
    bot,
    // Each block as mine digs one, with all its refusals; one block at most cleared in the way.
    dig: async (cell) => {
      const r = await digOne(ctx, cell, {}, 1, true);
      return { name: r.mined.name, ...(r.missedDrops ? { missedDrops: r.missedDrops } : {}), ...(r.dropsLeft ? { dropsLeft: r.dropsLeft } : {}), ...(r.caughtDrops ? { caughtDrops: r.caughtDrops } : {}) };
    },
    stepTo: async (cell) => {
      try {
        await runGoal(ctx, new goals.GoalBlock(cell.x, cell.y, cell.z), 6000, "step into the vein's opening");
        return true;
      } catch (error) {
        if (error instanceof ActionError && error.code === "aborted") throw error;
        return false;
      }
    },
    checkAborted: () => throwIfAborted(ctx),
    freeSlots: () => freeInventorySlots(bot),
    // 8j: room for the vein's drops (the model says what can go, makeRoom.ts); a drop that goes into its stack needs no slot.
    // throw1 (makeRoomKnobs.veinAway): and away from the vein's last dug cells, where it goes on (Toby's coal vein of 2026-12-15:
    // the dirt thrown was walked over at the next blocks and picked up again).
    makeRoom: async (dug) => {
      await makeRoom(ctx, { away: [first.mined.position, ...(makeRoomKnobs.veinAway ? dug.slice(-4) : [])] });
    },
    // throw2 (makeRoom.ts throwBack): what came back of the body's throws out again at once, away from where the vein goes on.
    throwBack: async (dug) => {
      if (backPending(bot)) await throwBack(ctx, { away: [first.mined.position, ...dug.slice(-4)] });
    },
    fits: () => roomForItem(bot, drop),
    eyes: () => eyesOf(bot)
  }));
  const collected = { ...first.collected };
  for (const [name, n] of Object.entries(gained(before, countInventory(bot.inventory.slots)))) collected[name] = (collected[name] ?? 0) + n;
  const missed = (first.missedDrops ?? 0) + (vein.missedDrops ?? 0);
  // 7w: the drops left of the first and of the vein, and the blocks set under them.
  const left = joinDropsLeft(first.dropsLeft, vein.dropsLeft);
  const caught = (first.caughtDrops ?? 0) + (vein.caughtDrops ?? 0);
  const { dropsLeft: _left, dropsNote: _note, caughtDrops: _caught, ...rest } = first;
  const made = roomThrownSince(bot, t0);
  return { ...rest, collected, ...(missed > 0 ? { missedDrops: missed } : {}), ...(left.length > 0 ? { dropsLeft: left, dropsNote: dropsNote(left) } : {}), ...(caught > 0 ? { caughtDrops: caught } : {}), vein, ...(made ? { madeRoom: made } : {}) };
}

/** The name of the block at a position, or undefined (a bad position is digOne's to refuse). */
function startBlockName(ctx: ActionContext, position: Vec3Like): string | undefined {
  try {
    return ctx.bot.blockAt(requirePos(position, "mine position").floored())?.name;
  } catch {
    return undefined;
  }
}

/** Free slots in the main inventory and the hotbar (junk.ts has the same; it imports what imports this). */
function freeInventorySlots(bot: Bot): number {
  let free = 0;
  for (let i = bot.inventory.inventoryStart; i < bot.inventory.inventoryEnd; i++) if (!bot.inventory.slots[i]) free += 1;
  return free;
}

/**
 * One block: the walk within reach, what lies in the way (at most `maxClear` blocks), the dig, the
 * pickup (with `nearPickup` from where the drop is in pickup reach, GoalPickup).
 */
async function digOne(ctx: ActionContext, position: Vec3Like, options: MineOptions = {}, maxClear = 6, nearPickup = false): Promise<MineResult> {
  const { bot } = ctx;
  const pos = requirePos(position, "mine position").floored();
  const block = bot.blockAt(pos);
  if (!block) {
    throw new ActionError("not_found", `the block at ${fmt(pos)} is not loaded; go closer first`);
  }
  if (AIR.has(block.name)) {
    throw new ActionError("not_found", `nothing to mine at ${fmt(pos)}: it is ${block.name}`);
  }
  if (LIQUIDS.has(block.name) || block.hardness === null || block.hardness < 0) {
    throw new ActionError("cannot_dig", `${block.name} at ${fmt(pos)} cannot be dug`);
  }
  // frame1 (portalFrame.ts): never the obsidian of a Nether portal's frame; said here before any walk or pickaxe is made
  // for it (the hook under the dig refuses it too, vanilla.ts).
  const frame = portalFrameRefusal(bot, pos, block.name);
  if (frame) throw new ActionError("cannot_dig", frame, { block: { name: block.name, position: { x: pos.x, y: pos.y, z: pos.z } } });
  // 9f: a block that needs a pickaxe with none carried: one made first, of the best there is (pickaxeFirst.ts). carry1: not for
  // the crafting table's niche dug by hand (MineOptions.handHole).
  if (!carriesPickaxe(bot) && needsPickaxe(bot, block) && options.handHole !== true) await (await import("./pickaxeFirst")).pickaxeFirst(ctx, block, `mine ${block.name}`);
  pickForDig(bot, block, options); // fail before walking there
  // 20e3 (cobweb.ts cobwebKnobs.bodyDigs, docs/phases/20e3.md): the body's own dig of a cobweb (a build's hands, any mine or collect
  // of the body's) only with a sword or shears, as the model's mc.mine since 20e2 (api.ts); never by hand.
  const webWords = bodyWebRefusal(bot, block.name, pos);
  if (webWords) throw new ActionError("missing_tool", webWords, { block: "cobweb", tools: webTools(bot) });
  refuseLava(bot, pos, block.name, options);
  // 7i: not a block that lets water into the air over the bot's head in the water (wayOut.ts); again at the dig.
  // 11q: nor, dry, a block over the head that holds water back from falling down the column onto it.
  const flooding = (): string | null => floodRefusal((p) => bot.blockAt(p), bot.entity.position, pos) ?? dryFloodRefusal((p) => bot.blockAt(p), bot.entity.position, pos);
  const floodNow = flooding();
  if (floodNow) throw new ActionError("cannot_dig", floodNow, { position: { x: pos.x, y: pos.y, z: pos.z } });
  // 11m: not a wall of the bot's own shelter while two or more that strike stand at it (wallHold.ts).
  const shutWall = guardWords(bot, pos);
  if (shutWall) throw new ActionError("cannot_dig", shutWall, { position: { x: pos.x, y: pos.y, z: pos.z } });
  // A block in the open air with no ground spot in reach needs something to climb on; without it
  // the search for a way up would only burn time.
  const inReachNow = distanceToBlock(eyePosition(bot), pos) <= BLOCK_REACH;
  if (!inReachNow && OPEN_BELOW(bot.blockAt(pos.offset(0, -1, 0))?.name) && !groundSpotInReach(bot, pos) && !carriesScaffolding(bot)) {
    throw new ActionError("unreachable", `${block.name} at ${fmt(pos)} hangs out of reach above the ground; carry dirt or cobblestone to climb on, or pick another one`, {
      position: { x: pos.x, y: pos.y, z: pos.z }
    });
  }

  // In reach first (the pathfinder digs its way there), then, as a player tunnels to an ore it
  // cannot see, dig what lies between the eyes and it, nearest first. Before 4d the dig went
  // through those blocks: the server does not look.
  if (distanceToBlock(eyePosition(bot), pos) > BLOCK_REACH) {
    // Under water the pathfinder plans no move down or up: the swim (4o).
    if (underWaterGoTo(bot, { x: pos.x + 0.5, y: pos.y + 1, z: pos.z + 0.5 })) await goUnderWater(ctx, { x: pos.x + 0.5, y: pos.y + 1, z: pos.z + 0.5 }, { range: 3 });
    // 20d4 (MineOptions.spare, stationBack.ts): the take-back's walk to reach breaks none of the spared blocks either.
    const spared = stationBackKnobs.spare ? (options.spare ?? []) : [];
    if (distanceToBlock(eyePosition(bot), pos) > BLOCK_REACH) await walkSparing(bot, spared, () => runGoal(ctx, new GoalReach(pos, REACH), defaultNavTimeout(bot.entity.position.distanceTo(pos)), `reach ${block.name} at ${fmt(pos)}`));
  }
  await clearLineTo(ctx, pos, block.name, options.allowLava === true, options.lavaPlanned === true, maxClear, options.spare, options.webFree === true);
  refuseFallFromUnderTheFeet(bot, pos, block.name);
  refuseDropIntoCave(ctx, pos, block.name);
  const floodThere = flooding();
  if (floodThere) throw new ActionError("cannot_dig", floodThere, { position: { x: pos.x, y: pos.y, z: pos.z } });
  // 7w: an ore whose drop would fall away (a shaft or a cave under it, z1y-s8): a carried block under it first
  // (what the dig brought is counted from before it).
  const ore = options.pickUp !== false && veinKind(block.name) !== null;
  const beforeCatch = countInventory(bot.inventory.slots);
  const caught = ore ? await catchUnder(ctx, pos) : false;
  // wdig1 (waterDig.ts; the owner's word): from the water, a block to stand on first, its top one under the water's top (the eyes
  // out of it: a dry dig), as a player digs there; none to be had: the keel at the dig below.
  const stood = await standForDig(ctx, pos, (item, cell) => place(ctx, item, cell, { stayPut: true, noLean: true }));
  // Under water: standing, and the air for the dig (4o).
  const ready = await readyToWorkUnderWater(ctx, () => {
    const b = bot.blockAt(pos);
    return b ? bot.digTime(b) / 1000 : 0;
  });
  const underWater = [stood, ready].filter((s): s is string => !!s).join("; ") || null;

  const before = caught ? beforeCatch : countInventory(bot.inventory.slots);
  const knownDrops = itemEntityIds(bot);
  const name = block.name;
  // From a narrow perch (a one-wide tower) the walk to a drop that fell would leave it (g1: from a
  // tower beside a cage the walk to a bar's drop went up into the cage, beside the crystal, and a
  // fireball's cloud killed the bot there, with no way out).
  const perched = onNarrowPerch(bot);
  // 7w: the ore's own drops, the items that appear in its cell, followed wherever they fall.
  const ours = ore ? spawnsIn(bot, pos) : null;

  await ctx.hand.run(async () => {
    const current = bot.blockAt(pos);
    if (!current || current.name !== name) {
      throw new ActionError("failed", `the block at ${fmt(pos)} changed to ${current?.name ?? "unloaded"} before it could be mined`);
    }
    const tool = pickForDig(bot, current, options);
    // From close by the bot may see lava that was not loaded or not there when it set out; and from
    // where it stands now the lava may run onto it (5z).
    refuseLava(bot, pos, name, options);
    if (tool) await equipUnlocked(ctx, tool);
    // A pathfinder that is still digging its own way would abort this dig.
    stopNavigation(bot);
    // Mineflayer's own dig time, which bot.dig waits out: it counts eyes under water (five times
    // slower), not standing on the ground (five times again), enchantments and effects. A time
    // limit that assumed dry ground gave up on obsidian dug in water after 14 s of its 47.
    const digMs = bot.digTime(current);
    // wdig1: with the feet in water the dig's pace follows each tick's (dig1: eyes in or out, afloat or standing): the limit is
    // the slowest, eyes in and afloat.
    const wet = holdsWater(bot.blockAt(bot.entity.position.offset(0, 0.05, 0).floored()));
    const held = bot.heldItem;
    const slowest = wet ? current.digTime(held?.type ?? null, false, true, true, held?.enchants ?? [], bot.entity.effects) : digMs;
    try {
      // wdig1: no jump while it stands; afloat it sinks and swims up a little now and then (waterDig.ts withKeel).
      await withKeel(bot, pos, () => guarded(ctx, bot.dig(current, true), { timeoutMs: Math.max(digMs, Number.isFinite(slowest) ? slowest : digMs) + 5000, cancel: () => bot.stopDigging(), what: `digging ${name}` }));
    } catch (error) {
      if (error instanceof ActionError) throw error;
      throw new ActionError("cannot_dig", `digging ${name} at ${fmt(pos)} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  const gone = await waitFor(ctx, () => bot.blockAt(pos)?.name !== name, 2000, 50);
  if (!gone) {
    throw new ActionError("failed", `${name} at ${fmt(pos)} is still there after digging`);
  }

  const missed = options.pickUp === false ? 0 : await pickUpNewDrops(ctx, pos.offset(0.5, 0.5, 0.5), knownDrops, perched, nearPickup, options.dryPickup === true, fellKnobs.ground && isTrunk(name));
  const left = ours ? await dropsLeftOf(ctx, ours.stop(), pos) : [];
  const missedAll = Math.max(missed, left.length);
  return {
    mined: { name, position: posOf(block) },
    collected: gained(before, countInventory(bot.inventory.slots)),
    ...(missedAll > 0 ? { missedDrops: missedAll } : {}),
    ...(left.length > 0 ? { dropsLeft: left, dropsNote: dropsNote(left) } : {}),
    ...(caught ? { caughtDrops: 1 } : {}),
    ...(underWater ? { underWater } : {})
  };
}

/** How long the items that appear in a dug cell are noted at most (a dig that failed stops it so). */
const SPAWNS_MS = 30_000;

/** 7w: notes the item entities that appear in `cell` from now on (an ore's drops) until stop(), which says them. */
function spawnsIn(bot: Bot, cell: Vec3): { stop: () => Set<number> } {
  const ids = new Set<number>();
  const middle = cell.offset(0.5, 0.5, 0.5);
  const onSpawn = (e: Entity): void => {
    // A block's drop appears within half a block of its cell's middle; a neighbour's (a walk's dig) a block off.
    if (e.name === "item" && e.position && e.position.distanceTo(middle) <= 0.9) ids.add(e.id);
  };
  bot.on("entitySpawn", onSpawn);
  const stop = (): Set<number> => {
    clearTimeout(timer);
    bot.removeListener("entitySpawn", onSpawn);
    return ids;
  };
  const timer = setTimeout(stop, SPAWNS_MS);
  return { stop };
}

/** 7w: where an item in the air comes to rest (the blocks under it) is more than NEAR_DROP_DOWN below the feet, or in lava or out of the look. */
function restsBelowReach(bot: Bot, p: Vec3): boolean {
  const landing = dropLanding((c) => bot.blockAt(c), p.floored());
  if (landing.into === "lava" || landing.into === "unknown") return landing.fall >= 1;
  return landing.y < Math.floor(bot.entity.position.y + 0.05) - NEAR_DROP_DOWN;
}

/** An item lying on a full block's top (not in the air over it). 10g: killLoot.ts's too. */
export function liesOnABlock(bot: Bot, p: Vec3): boolean {
  const top = Math.round(p.y);
  if (Math.abs(p.y - top) > 0.06) return false;
  return bot.blockAt(new Vec3(Math.floor(p.x), top - 1, Math.floor(p.z)))?.boundingBox === "block";
}

/**
 * A drop at rest: on a block's top, or its height the same over this long (the client hears an item's place about
 * once a second: a shorter stillness is a falling item between two of its updates).
 */
const DROP_STILL_MS = 1200;
/** The longest a fall is waited out (48 blocks take about 2.5 s). */
const DROP_FALL_MS = 3500;

/** Waits until the item entity `id` has stopped falling (or is gone, or the deadline passed). */
export async function settled(ctx: ActionContext, id: number, deadline: number): Promise<void> {
  const { bot } = ctx;
  let y = bot.entities[id]?.position?.y;
  let since = Date.now();
  while (Date.now() < deadline) {
    const e = bot.entities[id];
    if (!e?.position) return;
    if (liesOnABlock(bot, e.position)) return;
    if (y === undefined || Math.abs(e.position.y - y) > 0.01) {
      y = e.position.y;
      since = Date.now();
    } else if (Date.now() - since >= DROP_STILL_MS) return;
    await sleep(ctx, 50);
  }
}

/**
 * 7w: the ore's drops (`ids`, those that appeared in its cell) the pickup left: each waited for until it lies,
 * then said (where, how far it fell) and handed to the gather reflex as loot within a short walk (loot.ts, "mined_drop_left").
 */
async function dropsLeftOf(ctx: ActionContext, ids: ReadonlySet<number>, cell: Vec3): Promise<DropLeft[]> {
  const { bot } = ctx;
  const deadline = Date.now() + DROP_FALL_MS;
  const left: DropLeft[] = [];
  for (const id of ids) {
    if (!bot.entities[id]) continue;
    await settled(ctx, id, deadline);
    const e = bot.entities[id];
    if (!e?.position) continue;
    let stack: { name: string; count: number } | null = null;
    try {
      stack = (e as unknown as { getDroppedItem?: () => { name: string; count: number } | null }).getDroppedItem?.() ?? null;
    } catch {
      stack = null;
    }
    // Still in the air as the client last heard it: where it comes to rest, by the blocks under it.
    const p = e.position.floored();
    const at = liesOnABlock(bot, e.position) ? p : new Vec3(p.x, dropLanding((c) => bot.blockAt(c), p).y, p.z);
    left.push({ item: stack?.name ?? "item", count: stack?.count ?? 1, at: { x: at.x, y: at.y, z: at.z }, fell: Math.max(0, cell.y - at.y) });
    try {
      (bot.emit as (event: string, data: unknown) => boolean)("mined_drop_left", id);
    } catch {
      // a listener's trouble is not the dig's
    }
  }
  return left;
}

/** What a catch is made of: the most carried of these (descend.ts's fillers, the common rock). */
const CATCH_BLOCKS = ["cobblestone", "cobbled_deepslate", "dirt", "andesite", "diorite", "granite", "tuff", "netherrack", "blackstone", "stone", "deepslate"];

/**
 * 7w: before an ore is dug whose drop would fall away from the bot (oreDrops.ts fallsAway: into lava, or to rest
 * three or more below the feet: a shaft or a cave's dark under it), a carried throwaway block is set into the
 * open cell under it, against a face the eyes see within reach (no walk for it), as a player catches an ore's
 * drop over a drop; the drop then lies in the ore's own cell. False when it was not needed or not possible.
 */
async function catchUnder(ctx: ActionContext, ore: Vec3): Promise<boolean> {
  const { bot } = ctx;
  const lookup = (p: Vec3): { name: string; boundingBox: string } | null => bot.blockAt(p);
  const feetY = Math.floor(bot.entity.position.y + 0.05);
  const landing = dropLanding(lookup, ore);
  if (!fallsAway(landing, feetY)) return false;
  // 17f2 (ceilingGold.ts ceilingDropFalls): nether gold ore in a ceiling over the pickup's reach: no catch up there (the drop
  // would rest in the roof out of reach); it falls to the floor under it, where the gather reflex fetches it. 18g: not with
  // nothing under it within a build up's reach (open space down to a far floor): the catch, as for any ore.
  if (ceilingDropFalls(bot, ore, landing.into, landing.y)) return false;
  // 18g (ceilingGold.ts catchHidesOre): gold in a roof seen only from below: a block under it would cover the face the dig needs.
  if (catchHidesOre(bot, ore)) return false;
  const under = ore.offset(0, -1, 0);
  const cell = bot.blockAt(under);
  if (!cell || !AIR.has(cell.name)) return false;
  const block = CATCH_BLOCKS.map((n) => ({ n, c: inventoryCount(bot, n) })).filter((x) => x.c > 0).sort((a, b) => b.c - a.c)[0]?.n;
  if (!block) return false;
  // A face to place against, seen and in reach from where the bot stands: no walk for the catch.
  const eye = eyesOf(bot);
  const inReach = NEIGHBOURS.some((offset) => {
    const n = bot.blockAt(under.plus(offset));
    if (!n || n.boundingBox !== "block" || LIQUIDS.has(n.name) || opensOnClick(n.name)) return false;
    const face = offset.scaled(-1);
    const middle = n.position.offset(0.5 + face.x * 0.5, 0.5 + face.y * 0.5, 0.5 + face.z * 0.5);
    return eye.distanceTo(middle) <= BLOCK_REACH && "sight" in faceSight(bot.world, eye, n.position, face);
  });
  if (!inReach) return false;
  try {
    await place(ctx, block, under);
    return true;
  } catch (error) {
    if (error instanceof ActionError && error.code === "aborted") throw error;
    return false;
  }
}

export interface CollectOptions {
  /** How far to look for matching blocks. Default 48. */
  maxDistance?: number;
  /** Also take blocks that lava touches. Without it they are skipped. */
  allowLava?: boolean;
  /** Set by the vanilla perception profile (5g): only blocks this says are in sight are taken. */
  seenBy?: (cell: Vec3) => boolean;
  /** An ore's whole vein with each block (6c): `count` is then a minimum, not a limit. */
  vein?: boolean;
  /** w15: false: a log only, its trunk's rest left (fellTree.ts). */
  trunk?: boolean;
  /**
   * 17f (ceilingGold.ts, set by api.ts in the Nether): the cells skipped (nether gold ore in a ceiling) and why, in words.
   * 17f2: `before`, what is done before a cell taken is mined (the walk under gold in a ceiling taken).
   */
  skipCell?: { test: (cell: Vec3) => boolean; words: string; before?: (cell: Vec3) => Promise<void> };
  /**
   * 20g3 (gatherFood.ts's stone and coal): the drop of each block water touches (underWater, read before its dig) taken from
   * land only, never swum or waded for (MineOptions's); a dry block's as ever.
   */
  dryPickup?: boolean;
  /**
   * site1 (siteRules.ts, set by api.ts): blocks left where they are whatever their distance (a building site's ground, in
   * building work the ones water touches): `test` gives the reason's key or null, `words` the not_found's part for the
   * counts by key. Asked inside the search, so that the 64 nearest are the nearest of what is left.
   */
  leaveOut?: { test: (cell: Vec3) => string | null; words: (left: Record<string, number>) => string };
}

/** Blocks under water count as this much further away, so dry ones are taken first. */
const UNDER_WATER_PENALTY = 24;
/** Each open cell beyond three under a block counts as this much further away. */
const HIGH_UP_PENALTY = 8;
/**
 * Each block deeper than the one under the feet where collecting started counts as this much
 * further away, so a block that lies everywhere is taken off the top in a wide shallow layer, not
 * dug out under the bot. Before 4f the nearest went first, and that is always the next one down:
 * 49 end stone collected on a flat floor of it left the bot at the bottom of a pit 3 to 4 deep
 * (measured in the arena), and in the g1 review a fireball's cloud killed it in such a pit.
 */
const DEEPER_PENALTY = 6;
/** After this many unreachable blocks in a row collect stops instead of burning the program's time. */
const MAX_UNREACHABLE_IN_A_ROW = 3;

export interface CollectResult {
  /** How many blocks were mined. This counts blocks, not items: check `collected` for what arrived. */
  mined: number;
  collected: Record<string, number>;
  /** Present when drops appeared but could not be picked up (they fell out of reach). */
  missedDrops?: number;
  /** 7w: ore drops the pickups left, where they lie (MineResult's). */
  dropsLeft?: DropLeft[];
  dropsNote?: string;
  /** 8j: what was thrown out to make room while collecting, and the model's reason. */
  madeRoom?: string;
}

/**
 * Mines `count` blocks whose name matches the pattern ("*" wildcard allowed), nearest first,
 * and picks up the drops. Blocks that cannot be reached are skipped.
 */
export async function collect(ctx: ActionContext, blockName: unknown, count = 1, options: CollectOptions = {}): Promise<CollectResult> {
  const { bot } = ctx;
  const ids = requireBlockIds(bot.registry, blockName);
  if (!Number.isInteger(count) || count < 1) {
    throw new ActionError("invalid_argument", `collect count must be a positive integer, got ${String(count)}`);
  }
  // 8j: a request for room made while collecting names what is collected (the blocks' drops).
  const drops = [...new Set(ids.slice(0, 8).map((id) => dropOfBlock(bot, bot.registry.blocks[id]?.name ?? String(blockName))))];
  const t0 = Date.now();
  const r = await withRoomPurpose(bot, { asking: `collect ${count} ${String(blockName)}`, wanted: drops }, () => collectBlocks(ctx, ids, blockName, count, options));
  const made = roomThrownSince(bot, t0);
  return made ? { ...r, madeRoom: made } : r;
}

/** w15: the felling said to the program where the bot climbed for it or left some of it: why more logs came than it asked for. */
function tellFelled(ctx: ActionContext, at: Vec3Like, felled: FellResult): void {
  if (felled.stepped === 0 && felled.cameDown === 0 && !felled.left) return;
  const steps = felled.cameDown > 0 || felled.stepped > 0 ? `, climbing on blocks of its own, ${felled.cameDown} of them taken back` : "";
  try {
    ctx.report?.({ type: "reflex", name: "tree", detail: `felled the trunk at (${at.x}, ${at.z}) whole: ${felled.logs} more log${felled.logs === 1 ? "" : "s"}${steps}${felled.left ? `; the rest stays: ${felled.left}` : ""}` });
  } catch {
    // the report's trouble is not the tree's
  }
}

/** w15: a trunk's log that no walk reaches, and the logs with it, cut from in the trunk's place; null when it is none or nothing came of it. */
async function fellHanging(ctx: ActionContext, position: Vec3Like, options: { allowLava?: boolean }): Promise<MineResult | null> {
  const at = new Vec3(Math.floor(position.x), Math.floor(position.y), Math.floor(position.z));
  const name = ctx.bot.blockAt(at)?.name ?? "";
  if (!isTrunk(name)) return null;
  const before = countInventory(ctx.bot.inventory.slots);
  const felled = await finishTrunk(ctx, at, name, (p) => mine(ctx, p, { allowLava: options.allowLava === true }));
  tellFelled(ctx, at, felled);
  if (felled.logs === 0) return null;
  return { mined: { name, position: { x: at.x, y: at.y, z: at.z } }, collected: gained(before, countInventory(ctx.bot.inventory.slots)), trunk: { logs: felled.logs - 1, ...(felled.left ? { left: felled.left } : {}) } };
}

/**
 * w15: mc.mine's dig, and for a tree's log the rest of its trunk (fellTree.ts): the village run's agents cut their
 * wood log by log with mc.mine as often as with mc.collect, and left the same crowns hanging.
 */
export async function mineAndFell(ctx: ActionContext, position: Vec3Like, given: MineOptions = {}): Promise<MineResult> {
  // site4 (treeLog.ts): a building's log (no crown of a tree at it) is mined alone: a house's post is not taken whole with its beam.
  const options = given.trunk !== false && treeLogKnobs.fell && builtLogAt(ctx, position) ? { ...given, trunk: false } : given;
  let r: MineResult;
  try {
    r = await mine(ctx, position, options);
  } catch (error) {
    // What an earlier cut left hanging: out of reach of a walk, taken from under it (fellTree.ts).
    const hung = options.trunk !== false && error instanceof ActionError && error.code === "unreachable" ? await fellHanging(ctx, position, options) : null;
    if (!hung) throw error;
    return hung;
  }
  if (options.trunk === false || !isTrunk(r.mined.name)) return r;
  const at = new Vec3(Math.floor(r.mined.position.x), Math.floor(r.mined.position.y), Math.floor(r.mined.position.z));
  const felled = await finishTrunk(ctx, at, r.mined.name, (p) => mine(ctx, p, { allowLava: options.allowLava === true }));
  tellFelled(ctx, at, felled);
  return felled.logs > 0 || felled.left ? { ...r, trunk: { logs: felled.logs, ...(felled.left ? { left: felled.left } : {}) } } : r;
}

/** site4: whether the cell holds a building's log (treeLog.ts); false for anything else and for a position that is none. */
function builtLogAt(ctx: ActionContext, position: Vec3Like): boolean {
  if (!position || ![position.x, position.y, position.z].every((v) => typeof v === "number" && Number.isFinite(v))) return false;
  try {
    return treeLog(lookOf((p) => ctx.bot.blockAt(p)), new Vec3(Math.floor(position.x), Math.floor(position.y), Math.floor(position.z)), undefined, (p) => placedAt(ctx.bot, p) !== undefined) === "built";
  } catch {
    return false;
  }
}

async function collectBlocks(ctx: ActionContext, ids: number[], blockName: unknown, count: number, options: CollectOptions): Promise<CollectResult> {
  const { bot } = ctx;
  const maxDistance = Math.min(Math.max(1, options.maxDistance ?? 48), 128);
  const before = countInventory(bot.inventory.slots);
  const skipped = new Set<string>();
  // The search area stays where the collecting started, so the bot cannot drift away tree by tree.
  const anchor = bot.entity.position.clone();
  /** The block under the feet where collecting started: what lies deeper is taken last. */
  const startFloor = Math.floor(anchor.y + 0.05) - 1;
  let mined = 0;
  let missed = 0;
  let dropsLeft: DropLeft[] = [];
  let lastProblem = "";

  let lavaSkips = 0;
  let intoLavaSkips = 0;
  let cellSkips = 0;
  let unreachableInARow = 0;
  // 17a (outpost.ts collectKeepsOut): the most of them left inside a pillager outpost's zone at one look, for the words.
  let outpostLeft = 0;
  let nestLeft = 0;
  const sameKind = (name: string): boolean => ids.includes(bot.registry.blocksByName[name]?.id ?? -1);
  // site1: the cells left out by the caller's rule, by reason (each cell once, however often the search meets it).
  const leftOut = new Map<string, Set<string>>();
  const siteKept = options.leaveOut
    ? (block: { position?: Vec3 }): boolean => {
        const p = block.position;
        if (!p) return true;
        const why = options.leaveOut!.test(p);
        if (!why) return true;
        let cells = leftOut.get(why);
        if (!cells) leftOut.set(why, (cells = new Set()));
        cells.add(p.toString());
        return false;
      }
    : null;
  // site4 (treeLog.ts, the owner's word): a building's logs (no crown of a tree at them: a player's house, a village's, a
  // wreck's) are left out inside the search, so that the 64 nearest are trees' logs; the words say how many and where.
  const askTree = treeLogKnobs.collect && ids.some((id) => isLogKind(bot.registry.blocks[id]?.name ?? ""));
  const treeSeen = new Map<string, "tree" | "built">();
  const builtLeft = new Map<string, Vec3>();
  const look = lookOf((p) => bot.blockAt(p));
  const treeKept = (p: Vec3): boolean => {
    if (treeLog(look, p, treeSeen, (c) => placedAt(bot, c) !== undefined) !== "built") return true;
    builtLeft.set(p.toString(), p.clone());
    return false;
  };
  const kept =
    siteKept || askTree
      ? (block: { position?: Vec3 }): boolean => (siteKept ? siteKept(block) : true) && (!askTree || !block.position || treeKept(block.position))
      : null;
  // Every matching block seen so far; one that is gone after our actions counts as mined, whoever
  // dug it. The pathfinder digs a log above for head room when it walks to a drop, and that log's
  // item arrives too; counting only our own digs would then ask for one block too many.
  const seen = new Map<string, Vec3>();
  const gone = new Set<string>();
  // Falling blocks are the exception: when one is dug the column above drops, its top place is air
  // for good, and that would count twice. For them only our own digs count.
  const falls = FALLS.some((pattern) => bot.registry.blocksArray.some((b) => ids.includes(b.id) && matchesName(pattern, b.name)));
  let ownDigs = 0;
  const recount = (): void => {
    if (falls) {
      mined = ownDigs;
      return;
    }
    for (const [key, p] of seen) {
      if (!gone.has(key) && !sameKind(bot.blockAt(p)?.name ?? "")) gone.add(key);
    }
    mined = Math.max(gone.size, ownDigs);
  };
  while (mined < count) {
    throwIfAborted(ctx);
    const here = bot.entity.position;
    // Nearest first, but dry before wet (digging under water runs the bot out of air) and near the
    // ground before high up (the rest of a trunk whose base is gone is out of reach without blocks).
    const cost = (p: Vec3): number => {
      const height = heightAboveGround(bot, p, sameKind);
      return p.distanceTo(here) + (underWater(bot, p) ? UNDER_WATER_PENALTY : 0) + Math.max(0, height - 3) * HIGH_UP_PENALTY + Math.max(0, startFloor - p.y) * DEEPER_PENALTY;
    };
    const found = bot.findBlocks({ point: anchor, matching: ids, maxDistance, count: 64 + intoLavaSkips, ...(kept ? { useExtraInfo: kept } : {}) });
    for (const p of found) if (!seen.has(p.toString())) seen.set(p.toString(), p);
    const open = found.filter((p) => !skipped.has(p.toString()) && (!options.seenBy || options.seenBy(p)));
    // 17a (z17b-s2: out of an outpost's zone, the model's collect of logs went back to the trees at its edge, where its
    // pillagers come out): none inside a zone the bot is outside of (outpostKnobs.collect), as gatherFood's prey there.
    const outside = open.filter((p) => !collectKeepsOut(bot, p));
    outpostLeft = Math.max(outpostLeft, open.length - outside.length);
    // nest1 (nest.ts): nor any in a nest of cave spider spawners.
    const candidates = outside.filter((p) => !nestKeepsOut(bot, p));
    nestLeft = Math.max(nestLeft, outside.length - candidates.length);
    // 17f: the nearest first as before; a cell skipCell names is skipped for the call (asked only of the ones in turn).
    let next: Vec3 | undefined;
    for (const { p } of candidates.map((c) => ({ p: c, cost: cost(c) })).sort((a, b) => a.cost - b.cost)) {
      if (!options.skipCell?.test(p)) {
        next = p;
        break;
      }
      skipped.add(p.toString());
      cellSkips += 1;
    }
    if (!next) {
      const collected = gained(before, countInventory(bot.inventory.slots));
      const lava = (lavaSkips > 0 ? `; ${lavaSkips} skipped because lava touches them` : "") + (intoLavaSkips > 0 ? `; ${intoLavaSkips} skipped because their drops would fall into the lava under them (a block mined over lava is lost, and a bridge's block cuts the bridge)` : "") + (cellSkips > 0 && options.skipCell ? `; ${cellSkips} ${options.skipCell.words}` : "");
      const because = lastProblem ? ` (last problem: ${lastProblem})` : "";
      const outpost = outpostLeft > 0 ? `; ${outpostLeft} left inside the pillager outpost's zone (it spawns pillagers day and night: take them elsewhere)` : "";
      const nest = nestLeft > 0 ? `; ${nestLeft} left inside a nest of cave spider spawners (take them elsewhere)` : "";
      const builtStanding = [...builtLeft.values()].filter((p) => sameKind(bot.blockAt(p)?.name ?? "")).sort((a, b) => a.distanceTo(here) - b.distanceTo(here));
      const built = builtLogsWords(builtStanding.length, builtStanding[0] ?? null);
      const left = Object.fromEntries([...leftOut].map(([why, cells]) => [why, cells.size]));
      const site = options.leaveOut && leftOut.size > 0 ? options.leaveOut.words(left) : "";
      throw new ActionError("not_found", `mined ${mined} of ${count} ${String(blockName)}; no more${options.seenBy ? " in sight" : ""} within ${maxDistance} blocks of where collecting started${lava}${outpost}${nest}${site}${built}${because}`, { mined, collected, ...(leftOut.size > 0 ? { leftOut: left } : {}), ...(built ? { builtLogs: builtStanding.length } : {}) });
    }
    if (!options.allowLava && lavaAround(bot, next).length > 0) {
      skipped.add(next.toString());
      lavaSkips += 1;
      continue;
    }
    // 12z: a block whose drop falls into the lava under it gathers nothing, and over a lava sea it is mostly the bot's own
    // bridge, its way back (z11x-s2: collect("netherrack", 32) at its bridge's end mined 4 of the bridge, every drop into the
    // lava, the way back cut; z11n-s5: 24 mined, 2 gathered). A player takes such blocks on land.
    if (dropLanding((p) => bot.blockAt(p), next).into === "lava") {
      skipped.add(next.toString());
      intoLavaSkips += 1;
      continue;
    }
    // throw2 (makeRoom.ts throwBack): what came back of the body's throws out again at once, away from the next block.
    if (backPending(bot)) await throwBack(ctx, { away: [next] });
    // 8j: the reserve of free slots kept while collecting (the model says what can go, makeRoom.ts), thrown away from the block.
    if (freeSlotsOf(bot) < ROOM_RESERVE) await makeRoom(ctx, { away: [next] });
    try {
      // 17f2: gold in a ceiling taken: the walk under it first (ceilingGold.ts walkUnderCeilingGold).
      if (options.skipCell?.before) await options.skipCell.before(next);
      const r = await mine(ctx, next, { allowLava: options.allowLava === true, vein: options.vein === true, forDrop: true, ...(options.dryPickup && underWater(bot, next) ? { dryPickup: true } : {}) });
      missed += r.missedDrops ?? 0;
      if (r.dropsLeft) dropsLeft = joinDropsLeft(dropsLeft, r.dropsLeft);
      // The vein's blocks of the kind asked for count too (6c): the count is a minimum then.
      ownDigs += 1 + Object.entries(r.vein?.blocks ?? {}).filter(([name]) => sameKind(name)).reduce((n, [, c]) => n + c, 0);
      // w15: a trunk begun is felled whole, the logs under and over this one too (fellTree.ts): the count is a minimum, as with a vein.
      if (options.trunk !== false && isTrunk(r.mined.name) && sameKind(r.mined.name)) {
        const felled = await finishTrunk(ctx, next, r.mined.name, (p) => mine(ctx, p, { allowLava: options.allowLava === true }));
        ownDigs += felled.logs;
        tellFelled(ctx, next, felled);
      }
      recount();
      unreachableInARow = 0;
    } catch (error) {
      recount();
      // A tool problem applies to every block of this kind; other failures only to this one.
      if (!(error instanceof ActionError) || ["aborted", "missing_tool", "invalid_argument"].includes(error.code)) throw error;
      // w15: a trunk's rest that an earlier cut left hanging is taken from under it, not skipped.
      if (error.code === "unreachable" && options.trunk !== false) {
        const hung = await fellHanging(ctx, next, options);
        if (hung) {
          ownDigs += 1 + (hung.trunk?.logs ?? 0);
          recount();
          unreachableInARow = 0;
          continue;
        }
      }
      skipped.add(next.toString());
      lastProblem = error.message;
      if (["unreachable", "stuck", "timeout"].includes(error.code)) {
        // What is above an unreachable block of the same kind (the rest of the trunk) is no easier.
        for (let y = next.y + 1; y <= next.y + 12 && sameKind(bot.blockAt(new Vec3(next.x, y, next.z))?.name ?? ""); y++) skipped.add(new Vec3(next.x, y, next.z).toString());
        unreachableInARow += 1;
        if (unreachableInARow >= MAX_UNREACHABLE_IN_A_ROW) {
          const collected = gained(before, countInventory(bot.inventory.slots));
          throw new ActionError(
            "not_found",
            `mined ${mined} of ${count} ${String(blockName)}; the next ${MAX_UNREACHABLE_IN_A_ROW} nearest could not be reached (last problem: ${lastProblem}). Try from another spot, or carry dirt or cobblestone to climb on`,
            { mined, collected }
          );
        }
      }
    }
  }
  return { mined, collected: gained(before, countInventory(bot.inventory.slots)), ...(missed > 0 ? { missedDrops: missed } : {}), ...(dropsLeft.length > 0 ? { dropsLeft, dropsNote: dropsNote(dropsLeft) } : {}) };
}

const NEIGHBOURS = [new Vec3(0, -1, 0), new Vec3(0, 1, 0), new Vec3(-1, 0, 0), new Vec3(1, 0, 0), new Vec3(0, 0, -1), new Vec3(0, 0, 1)];

export interface PlaceResult {
  placed: { name: string; position: Vec3Like };
}

export interface PlaceOptions {
  /**
   * 20b (flammableFloor.ts, docs/phases/20b.md): a block the game burns is refused where it would be a floor that lava sets
   * alight, the fire-proof block carried named instead: the model's mc.place (z20b-s2: spruce planks over the lava sea, burned
   * under the feet). The body's own floors are fire-proof blocks already; its walls choose their blocks themselves.
   */
  floorCheck?: boolean;
  /**
   * 8f: a seal of water (digDown's): when the position holds water, the walk into position steps into no water two deep
   * and onto no cell over such, and digs no block with water under it but the one over the position (withDryWalk). z2c-s7 (37.6
   * min): the walk to a face in sight of the water under the stair's next step left the bot in the water under it, its
   * stair's foot a hole one cell across it never got out of; on the line in the server test the same walks dug round the
   * stair's foot and dropped into the aquifer beside it.
   */
  keepWaterShut?: boolean;
  /**
   * 8n: the server's own answer to the click, a refusal (mineflayer's "Server refused to place ...", a tick or two after
   * it), thrown at once instead of the 2 s wait for the block: the walls' click into a cell a mob stands in (bunker), whose
   * next try (the mob knocked out of the cell) cannot wait.
   */
  quickRefusal?: boolean;
  /**
   * 9x: no walk into position: a face in sight from where the bot stands (or leaning out over its edge) or a refusal. The
   * blaze cage's lava fill (blazeCage.ts makeRoomSafe) chose its stand away from the lava (cageLava.ts); the walk to a
   * place to click from could take it beside the lava.
   */
  stayPut?: boolean;
  /**
   * 11p: no leaning out over the edge for a face beside the block the bot stands on (leanOver): the fence at a rim with a
   * hoglin at hand (rimFence.ts) clicks only what it sees from where it stands.
   */
  noLean?: boolean;
  /**
   * 20e4 (spawners.ts lightSpawner with no sword or shears, docs/phases/20e4.md): a face counts as seen only on a line from the
   * eyes that passes no cobweb (cobweb.ts webCrossed): a torch is not set by a click through a web.
   */
  webFreeClick?: boolean;
}

/**
 * Places a carried block at an exact position. There must be a solid block next to that
 * position to place against; a floating position needs a support block first.
 */
export async function place(ctx: ActionContext, itemName: unknown, position: Vec3Like, options: PlaceOptions = {}): Promise<PlaceResult> {
  const { bot } = ctx;
  const item = requireItem(bot.registry, itemName);
  const pos = requirePos(position, "place position").floored();
  if (!bot.inventory.slots.some((slot, i) => i >= 5 && slot?.name === item.name)) {
    throw new ActionError("missing_item", `no ${item.name} in the inventory`, { item: item.name });
  }
  // 6e: the spawn point's room, said before any walk (the hook under the click refuses it too, but the
  // click's error is waited out below as a lost confirmation).
  const spawnRoom = spawnPlaceRefusal(bot, pos);
  if (spawnRoom) throw new ActionError("cannot_place", spawnRoom, { position: { x: pos.x, y: pos.y, z: pos.z } });
  // 20b (flammableFloor.ts, z20b-s2): no block the game burns set as a floor where lava sets it alight, said before any walk.
  const burns = options.floorCheck ? flammableFloorRefusal((p) => bot.blockAt(p), item.name, pos, countInventory(bot.inventory.slots)) : null;
  if (burns) throw new ActionError("cannot_place", burns, { position: { x: pos.x, y: pos.y, z: pos.z } });
  // 7i: never into the bot's own body, nor over its head in the water, its way up to air (wayOut.ts); again
  // below at the click, from where the walk left it. old2 (placeAside.ts): the feet's or the head's cell on dry ground
  // is stepped out of first (the walk below), as a player steps aside and places; the click's check still holds.
  const ownWay = (): string | null => placeRefusal((p) => bot.blockAt(p), bot.entity.position, pos);
  const refusedNow = ownWay();
  if (refusedNow && !stepsAside((p) => bot.blockAt(p), bot.entity.position, pos, options.stayPut === true)) {
    throw new ActionError("cannot_place", refusedNow, { position: { x: pos.x, y: pos.y, z: pos.z } });
  }

  // The solid blocks touching the position, and which of their faces towards it the eyes see: a
  // player clicks a face it sees, never the underside of the block it stands on.
  const supports = (): Array<{ block: Block; seen: boolean; why: string }> => {
    const target = bot.blockAt(pos);
    if (!target) {
      throw new ActionError("not_found", `the position ${fmt(pos)} is not loaded; go closer first`);
    }
    if (!REPLACEABLE.has(target.name)) {
      throw new ActionError("cannot_place", `${fmt(pos)} is occupied by ${target.name}`, { occupiedBy: target.name });
    }
    const found: Array<{ block: Block; seen: boolean; why: string }> = [];
    const eye = eyesOf(bot);
    // 20e4 (webFreeClick): only a line past every cobweb.
    const nameAt = (x: number, y: number, z: number): string | undefined => bot.blockAt(new Vec3(x, y, z))?.name;
    for (const offset of NEIGHBOURS) {
      const neighbour = bot.blockAt(pos.plus(offset));
      if (!neighbour || neighbour.boundingBox !== "block" || LIQUIDS.has(neighbour.name)) continue;
      const pastWebs = options.webFreeClick ? (point: Vec3): boolean => !webCrossed(nameAt, eye, point, neighbour.position) : undefined;
      const sight = faceSight(bot.world, eye, neighbour.position, offset.scaled(-1), undefined, pastWebs);
      found.push({ block: neighbour, seen: "sight" in sight, why: "why" in sight ? sight.why : "" });
    }
    if (found.length === 0) throw new ActionError("cannot_place", `nothing to place against at ${fmt(pos)}: no solid block touches it. Place a supporting block next to it first.`);
    return found;
  };
  // The one to click: a seen face, one that does not open on a click first.
  const pick = (): Block | null => {
    const seen = supports().filter((s) => s.seen);
    return (seen.find((s) => !opensOnClick(s.block.name)) ?? seen[0])?.block ?? null;
  };
  supports();

  // Stand where a face to place against is in reach and in sight, and not inside the position.
  const standsInside = (): boolean => {
    const feet = bot.entity.position.floored();
    return (feet.x === pos.x && feet.z === pos.z && (feet.y === pos.y || feet.y + 1 === pos.y)) || false;
  };
  // A face beside the block the bot stands on (or one under it in its column) is seen by leaning out
  // over the edge, sneaking, as a player does; the bot steps back onto the middle afterwards.
  let leaning: Vec3 | null = null;
  if (!options.noLean && !standsInside() && !pick()) leaning = await leanOver(ctx, pos, () => pick() !== null);
  if (!leaning && (standsInside() || !pick())) {
    if (options.stayPut) {
      const why = supports().map((s) => `${s.block.name} at ${fmt(s.block.position)}: ${s.why}`).join("; ");
      throw new ActionError("cannot_place", `no face to place ${item.name} at ${fmt(pos)} against is in sight from ${fmt(bot.entity.position.floored())} (${why}), and no walk to another (stayPut)`);
    }
    // The typings demand every option although the goal fills in defaults.
    const goalOptions = { range: BLOCK_REACH, LOS: true } as unknown as ConstructorParameters<typeof goals.GoalPlaceBlock>[2];
    const goal = new goals.GoalPlaceBlock(pos, bot.world, goalOptions);
    // The walk into position never digs what the block is to be placed against beside or below it,
    // nor the block under the bot: from a tower's top it dug the tower down under the bot to reach a
    // side face, and in g1 4e (round 2 run 8) the bot fell 19 there. A block over the position may
    // go: digging the next step of a staircase is how the face under it comes into sight.
    // 8f: a seal of water: the walk keeps out of the water and off every cell over it.
    const shut = options.keepWaterShut === true && LIQUIDS.has(bot.blockAt(pos)?.name ?? "");
    const kept = new Set(supports().filter((sup) => sup.block.position.y <= pos.y).map((sup) => sup.block.position.toString()));
    const under = bot.entity.position.offset(0, -0.5, 0).floored();
    kept.add(under.toString());
    await withUnbreakable(bot, kept, () =>
      withDryWalk(bot, shut ? pos : null, () =>
        runGoal(ctx, goal, defaultNavTimeout(bot.entity.position.distanceTo(pos)), `get in position to place at ${fmt(pos)}`).catch((error: unknown) => {
          if (error instanceof ActionError && error.code === "aborted") throw error;
        })
      )
    );
  }

  const carriedBefore = inventoryCount(bot, item.name);
  let refusedBy = "";
  try {
  await ctx.hand.run(async () => {
    const refusedThere = ownWay();
    if (refusedThere) throw new ActionError("cannot_place", refusedThere, { position: { x: pos.x, y: pos.y, z: pos.z } });
    const reference = pick();
    if (!reference) {
      const why = supports().map((s) => `${s.block.name} at ${fmt(s.block.position)}: ${s.why}`).join("; ");
      throw new ActionError("cannot_place", `no face to place ${item.name} at ${fmt(pos)} against is in sight from ${fmt(bot.entity.position.floored())} (${why}); a player clicks only a face it sees, so stand where one is`);
    }
    const face = pos.minus(reference.position);
    await equipUnlocked(ctx, item.name);
    stopNavigation(bot);
    // Clicking a table, furnace or chest opens it instead of placing; sneaking places against it.
    const sneak = opensOnClick(reference.name);
    if (sneak) {
      bot.setControlState("sneak", true);
      await sleep(ctx, 150);
    }
    try {
      await guarded(ctx, bot.placeBlock(reference, face), { timeoutMs: 8000, what: `placing ${item.name}` });
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
      // float1 (floatingFloor.ts float1Knobs.cut; tobycm1 run 10-r2: "placing netherrack ... had no effect" four times on one
      // gravel over a lava lake): the floating floor's refusal sent nothing; said as it is, at once.
      if (float1Knobs.cut && error instanceof ActionError && (error.data as { floating?: boolean } | undefined)?.floating) throw error;
      // placeBlock can time out waiting for its own confirmation although the block is there; the world decides below.
      if (error instanceof Error && /^Server refused to place/.test(error.message)) refusedBy = error.message;
    } finally {
      if (sneak && !leaning) bot.setControlState("sneak", false);
    }
  });
  } finally {
    if (leaning) await stepBackFromTheEdge(ctx, leaning);
  }

  if (refusedBy && options.quickRefusal && REPLACEABLE.has(bot.blockAt(pos)?.name ?? "air")) {
    throw new ActionError("cannot_place", `placing ${item.name} at ${fmt(pos)} had no effect, the server refused it; the position still holds ${bot.blockAt(pos)?.name ?? "nothing"}`);
  }
  const placed = await waitFor(ctx, () => {
    const now = bot.blockAt(pos);
    return now && !REPLACEABLE.has(now.name) ? now : null;
  }, 2000, 50);
  if (!placed) {
    throw new ActionError("cannot_place", `placing ${item.name} at ${fmt(pos)} had no effect; the position still holds ${bot.blockAt(pos)?.name ?? "nothing"}`);
  }
  // The server reports the used-up item a moment after the block; wait so the inventory is current on return.
  await waitFor(ctx, () => inventoryCount(bot, item.name) < carriedBefore, 1500, 50);
  const where = { x: pos.x, y: pos.y, z: pos.z };
  if (REMEMBERED_BLOCKS.some((pattern) => matchesName(pattern, placed.name))) {
    ctx.report?.({ type: "placed", block: placed.name, position: where, dimension: normalizeDimension(bot.game?.dimension) });
  }
  return { placed: { name: placed.name, position: where } };
}

type WalkBlock = { name?: string; position?: Vec3; getProperties?: () => Record<string, unknown> };

/**
 * 8f: runs `walk` with the pathfinder kept out of deep water for the seal of the water at `seal` (null: as it is): no
 * step into water two deep or onto a cell over it (the bot sinks in), and no dig of a block with water under it, but the
 * one over the water to be sealed (4d: dug, the face under it comes into sight), which only opens the water the click
 * then shuts.
 * The plugin's own dontCreateFlow keeps it from a block with water over or beside it. The server test's walk to a seal
 * east of the stair's foot dug the stone over the aquifer's source beside it and dropped in.
 */
async function withDryWalk<T>(bot: Bot, seal: Vec3 | null, walk: () => Promise<T>): Promise<T> {
  const movements = bot.pathfinder?.movements as unknown as { exclusionAreasStep?: Array<(block: WalkBlock) => number>; exclusionAreasBreak?: Array<(block: WalkBlock) => number> } | undefined;
  const steps = movements?.exclusionAreasStep;
  const breaks = movements?.exclusionAreasBreak;
  if (!seal || !steps || !breaks) return walk();
  const wet = (b: WalkBlock | null | undefined): boolean => !!b && (LIQUIDS.has(b.name ?? "") || b.getProperties?.().waterlogged === true);
  const lid = seal.offset(0, 1, 0);
  // Water two deep or more in the cell and under it, or under the cell and under that: the bot sinks in (a puddle a block
  // deep over the ground it stands in, as 4d's seal of one water cell beside the stair does).
  const at = (p: Vec3, dy: number): boolean => wet(bot.blockAt(p.offset(0, dy, 0)));
  const step = (block: WalkBlock): number => (block.position && ((wet(block) && at(block.position, -1)) || (at(block.position, -1) && at(block.position, -2))) ? Infinity : 0);
  const dig = (block: WalkBlock): number => (block.position && !block.position.equals(lid) && at(block.position, -1) ? 100 : 0);
  steps.push(step);
  breaks.push(dig);
  try {
    return await walk();
  } finally {
    const i = steps.indexOf(step);
    if (i >= 0) steps.splice(i, 1);
    const j = breaks.indexOf(dig);
    if (j >= 0) breaks.splice(j, 1);
  }
}

/** Runs `walk` with the pathfinder forbidden to dig the given cells (cells as Vec3's toString). 20e4: spawners.ts's too. */
export async function withUnbreakable<T>(bot: Bot, cells: Set<string>, walk: () => Promise<T>): Promise<T> {
  const movements = bot.pathfinder?.movements as unknown as { exclusionAreasBreak?: Array<(block: { position?: Vec3 }) => number> } | undefined;
  const list = movements?.exclusionAreasBreak;
  const rule = (block: { position?: Vec3 }): number => (block.position && cells.has(block.position.toString()) ? 100 : 0);
  list?.push(rule);
  try {
    return await walk();
  } finally {
    if (list) {
      const i = list.indexOf(rule);
      if (i >= 0) list.splice(i, 1);
    }
  }
}

/**
 * Leans out over the edge of the block the bot stands on, sneaking (which keeps it on the block),
 * until a side face beside `pos` is in sight: the side of the block it stands on, or of one under
 * it in its column. When one is, the bot is left leaning and sneaking, and the place it stood is
 * returned to step back to. Null, back where it stood, when no such face comes into sight.
 */
async function leanOver(ctx: ActionContext, pos: Vec3, seen: () => boolean): Promise<Vec3 | null> {
  const { bot } = ctx;
  if (!bot.entity.onGround) return null;
  const feet = bot.entity.position.offset(0, 0.05, 0).floored();
  // The faces to lean out to: of a solid block in the bot's column, below its feet, with the
  // target beside it across that face.
  const dir = new Vec3(pos.x - feet.x, 0, pos.z - feet.z);
  if (Math.abs(dir.x) + Math.abs(dir.z) !== 1 || pos.y >= feet.y) return null;
  const support = bot.blockAt(pos.minus(dir));
  if (!support || support.boundingBox !== "block") return null;
  // Leaning out needs the air over the edge: the body's room beside the feet and the head.
  const open = (p: Vec3): boolean => bot.blockAt(p)?.boundingBox === "empty";
  if (!open(new Vec3(pos.x, feet.y, pos.z)) || !open(new Vec3(pos.x, feet.y + 1, pos.z))) return null;
  const p = bot.entity.position.clone();
  stopNavigation(bot);
  await bot.look(Math.atan2(-dir.x, -dir.z), 0, true);
  bot.setControlState("sneak", true);
  bot.setControlState("forward", true);
  try {
    await waitFor(ctx, seen, 1500, 25);
  } finally {
    bot.setControlState("forward", false);
  }
  if (seen()) return p;
  await stepBackFromTheEdge(ctx, p);
  return null;
}

/** Back to where the bot stood before leaning out, still sneaking, then upright. */
async function stepBackFromTheEdge(ctx: ActionContext, to: Vec3): Promise<void> {
  const { bot } = ctx;
  try {
    const p = bot.entity.position;
    await bot.look(Math.atan2(-(to.x - p.x), -(to.z - p.z)), 0, true);
    bot.setControlState("sneak", true);
    bot.setControlState("forward", true);
    await waitFor(ctx, () => Math.hypot(bot.entity.position.x - to.x, bot.entity.position.z - to.z) < 0.2, 1500, 10).catch(() => false);
  } finally {
    bot.setControlState("forward", false);
    bot.setControlState("sneak", false);
  }
}

/**
 * Places a carried block on the ground somewhere within reach and returns where it went.
 * For things whose exact spot does not matter: a crafting table, a furnace, a torch.
 */
export async function placeNearby(ctx: ActionContext, itemName: unknown, options: { refuse?: (cell: Vec3) => string | null } = {}): Promise<PlaceResult> {
  const { bot } = ctx;
  const item = requireItem(bot.registry, itemName);
  // 7i: nothing set down from the water (wayOut.ts): z1p-s2's furnace and chest at the bottom of a pool, the head
  // under water for 14 s; z1q-s5's crafting table on the one dry step out of a pit.
  const wet = stationRefusal((p) => bot.blockAt(p), bot.entity.position, item.name);
  if (wet) throw new ActionError("cannot_place", wet);
  const feet = bot.entity.position.floored();
  const candidates: Vec3[] = [];
  // 20b2 (flammableFloor.ts, the owner's word): a block the game burns is set down nowhere lava would set it alight as a floor.
  const nearby = flammableFloorKnobs.nearby;
  const carried = nearby ? countInventory(bot.inventory.slots) : {};
  let burning = 0;
  let siteRefusal: string | null = null;
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (dx === 0 && dz === 0) continue; // never the column the bot stands in
        const cell = feet.offset(dx, dy, dz);
        const here = bot.blockAt(cell);
        const below = bot.blockAt(cell.offset(0, -1, 0));
        const above = bot.blockAt(cell.offset(0, 1, 0));
        if (!here || !below || !above) continue;
        // On solid ground, with room above so the block does not wall the bot in. 14w (placeRoom.ts): thin cover (a snow
        // layer, short grass) is room too: the block placed replaces it, as the game's click does.
        if (!freeForPlacing(here) || below.boundingBox !== "block" || opensOnClick(below.name) || !freeForPlacing(above)) continue;
        // Not in a passage one block wide (it would wall the way; crafting.ts's setDownStation's rule since 6s):
        // there the niche below is dug instead.
        const solidAt = (c: Vec3): boolean => bot.blockAt(c)?.boundingBox === "block";
        const corridor = [0, 1].some((up) => {
          const c = cell.offset(0, up, 0);
          return (solidAt(c.offset(1, 0, 0)) && solidAt(c.offset(-1, 0, 0))) || (solidAt(c.offset(0, 0, 1)) && solidAt(c.offset(0, 0, -1)));
        });
        if (corridor) continue;
        if (nearby && flammableFloorRefusal((p) => bot.blockAt(p), item.name, cell, carried)) {
          burning += 1;
          continue;
        }
        // site1 (siteRules.ts): a spot the caller's rule refuses (a building site's chest: dry, on top, beside its store).
        const refused = options.refuse?.(cell);
        if (refused) {
          siteRefusal ??= refused;
          continue;
        }
        candidates.push(cell);
      }
    }
  }
  candidates.sort((a, b) => a.distanceTo(feet) - b.distanceTo(feet));

  let lastError: ActionError | null = null;
  const floorCheck = nearby ? { floorCheck: true } : {};
  for (const cell of candidates.slice(0, 6)) {
    try {
      return await place(ctx, item.name, cell, floorCheck);
    } catch (error) {
      if (!(error instanceof ActionError) || error.code !== "cannot_place") throw error;
      lastError = error;
    }
  }
  // In a narrow tunnel no free cell is there: a niche dug into the wall beside the feet first, as a player
  // does (cook.ts's nicheCell, as mc.craft and mc.smelt do since 6s; the owner, 2026-11-22: "solve it in the body").
  const niche = nicheCell(
    {
      at: (x, y, z) => {
        const b = bot.blockAt(new Vec3(x, y, z));
        return b ? { name: b.name, full: b.boundingBox === "block", hardness: (b as unknown as { hardness?: number | null }).hardness ?? null } : null;
      }
    },
    feet,
    bot.inventory.items().some((i) => i.name.endsWith("_pickaxe"))
  );
  // site1: no niche for what the caller's rule refuses there (a building site's chest is not set into a tunnel's wall).
  const nicheRefused = niche && options.refuse ? options.refuse(new Vec3(niche.cell.x, niche.cell.y, niche.cell.z)) : null;
  siteRefusal ??= nicheRefused;
  if (niche && !nicheRefused) {
    const cell = new Vec3(niche.cell.x, niche.cell.y, niche.cell.z);
    try {
      if (niche.dig) await mine(ctx, cell, { allowNoDrop: true });
      return await place(ctx, item.name, cell, floorCheck);
    } catch (error) {
      if (ctx.signal.aborted || !(error instanceof ActionError)) throw error;
      lastError = error;
    }
  }
  // 14w, the owner's word ("there is no such thing as no way to place a crafting table"): none free and no niche, the room
  // made (placeRoom.ts: a block or two cleared beside the feet, else a short hole first).
  if (bedRoomKnobs.dig && item.name === "crafting_table") {
    try {
      const room = await clearRoomFor(ctx, item.name, false);
      return await place(ctx, item.name, room.cells[0], floorCheck);
    } catch (error) {
      if (ctx.signal.aborted || !(error instanceof ActionError)) throw error;
      lastError = error;
    }
  }
  // carry1 (cook.ts tableHoleCell, placeRoom.ts tableHoleByHand; the owner's word of 2026-12-16: "placenearby may also
  // place the crafting_table, making room by digging by hand"): none of those and no pickaxe carried, a crafting table's niche
  // in a block that wants a pickaxe, dug by hand (MineOptions.handHole), as crafting.ts setDownStation's last way. Not where the
  // caller's rule refuses it (site1).
  const hole = tableHoleCell(bot, item.name);
  const holeRefused = hole && options.refuse ? options.refuse(hole) : null;
  siteRefusal ??= holeRefused;
  if (hole && !holeRefused) {
    try {
      await mine(ctx, hole, { allowNoDrop: true, handHole: true });
      return await place(ctx, item.name, hole, floorCheck);
    } catch (error) {
      if (ctx.signal.aborted || !(error instanceof ActionError)) throw error;
      lastError = error;
    }
  }
  // 20b2: the spots passed over by the lava said (the words of 20b's refusal: it burns there).
  const byLava = burning > 0 ? `; ${burning} spot${burning === 1 ? "" : "s"} passed over beside the lava (${item.name} burns: lava sets it alight there)` : "";
  // site1: the rule's own words first: they say where the block goes instead.
  if (siteRefusal) throw new ActionError("cannot_place", `no spot within 3 blocks for the ${item.name}: ${siteRefusal}${lastError ? ` (and where it was tried: ${lastError.message})` : ""}${byLava}`);
  throw new ActionError("cannot_place", lastError ? `no spot nearby took the ${item.name}: ${lastError.message}${byLava}` : `no free spot on solid ground within 3 blocks for the ${item.name}, nor a niche to dig beside${byLava}`);
}
