import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { countMeals } from "../core/meals";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { ActionError } from "./errors";
import { villagerLook } from "./villagers";
import { wearsGold } from "./items";
import { requireBlockIds } from "./knowledge";
import { roundPos } from "./nav";
import { dragonPerched, isDragon } from "./dragon";
import { HOSTILE_BY_NAME, isDead, isProvoked, NEUTRAL, onFire } from "./threats";
import { angerReadKnobs, angryAtBot } from "./gaze";
import { isPlayerFoe } from "./playerFoe";
import { isPolarCub, withCub } from "./bears";
import { toolWear, type ToolWear } from "./tools";
import type { HeardSound } from "./hearing";
import { groundItems, type GroundItem } from "./loot";
import { cookingLine, loadNotes, type LoadNote } from "./cook";
import { kitLine } from "./earlyGear";
import { bedWoolLine } from "./woolDye";
import { roomLine } from "./makeRoom";
import { bodyNowSaid } from "./bodyNow";
import { ridingOf, type RidingInfo } from "./mount";
import { forestLine } from "./warpedForest";
import { foodAheadNow, outLine, type FoodAhead } from "./netherOut";
import { netherFoodGateOf } from "./netherFirstFood";
import { KIT_FOOD } from "./netherKit";
import { magmaColumnLine } from "./breathing";
import { castPlaceLine } from "./lavaLakes";
import { fortressLine, isFortressBlock } from "./fortressSight";
import { strongholdLine } from "./strongholdSight";
import { crystalsLine } from "./crystalBook";
import { lavaNote } from "./lavaKind";
import { fatigueLine, fatigueOf, watchFatigue } from "./miningFatigue";
import { monumentKnobs } from "./monument";
import { peacefulNow } from "./peace";

export interface BlockInfo {
  name: string;
  position: Vec3Like;
  distance: number;
}

/** "neutral": leaves the bot alone unless attacked (zombified piglins, endermen, piglins while the bot wears gold). */
export type EntityKind = "player" | "hostile" | "neutral" | "animal" | "item" | "other";

export interface EntityInfo {
  id: number;
  /** "zombie", "cow", "item", or the player's name. */
  name: string;
  kind: EntityKind;
  position: Vec3Like;
  distance: number;
  health?: number;
  /** pvp1 (playerFoe.ts): a hostile that is a player the bot treats as a foe now: the player's name (`name` is "player"). */
  player?: string;
  /** For dropped items: what lies there. */
  item?: { name: string; count: number };
  /** For the ender dragon: it sits on the exit portal (arrows do nothing then; a sword on its head does). */
  perched?: boolean;
  /** Open profile, hostile mobs: whether the eyes see it (an arrow needs that line; 5j). */
  inSight?: boolean;
  /** A blaze charging its fireballs (about 4 s, three fireballs): a shot now means its burst on the bot unblocked (5j). */
  charging?: boolean;
  /** 6h, a villager: its profession as its robe shows it ("none" unemployed, "fletcher", "nitwit"), its level (1 novice to 5 master), a child. 7o: `baby` for a polar bear's cub too. */
  profession?: string;
  level?: number;
  baby?: boolean;
}

export interface Observation {
  position: Vec3Like;
  dimension: string;
  time: { ticks: number; phase: "day" | "night" };
  health: number;
  food: number;
  oxygen: number;
  inWater: boolean;
  /** The bot is on fire (lava, fire, a blaze's fireball); it takes damage until the fire goes out. */
  burning: boolean;
  onGround: boolean;
  heldItem: string | null;
  armor: { head: string | null; chest: string | null; legs: string | null; feet: string | null; offhand: string | null };
  inventory: Record<string, number>;
  freeSlots: number;
  /** Carried items that wear out (tools, weapons, armor) with their uses left, best tier first. */
  tools: ToolWear[];
  /** Block types within 16 blocks horizontally and 8 vertically, nearest first. Sees through walls. 10w: lava's `note` says whether it is a lake (still) or a fall (flowing). */
  blocks: Array<{ name: string; count: number; nearest: Vec3Like; distance: number; note?: string }>;
  /** Entities within 32 blocks, nearest first. */
  entities: EntityInfo[];
  /** Items worth picking up lying on the ground (5l, loot.ts): the goal's and the always-worth ones, nearest first. */
  itemsOnGround?: GroundItem[];
  /** 6j: what the body is cooking and where, a load left behind, or raw food it cannot cook now and why (cook.ts), as a line. */
  cooking?: string;
  /** 7x: the loads in stations the body knows of (cook.ts): for Known places and the death line. */
  stationLoads?: LoadNote[];
  /** 7p: worn armour and a missing spare pickaxe the body cannot make again itself, and what they need (earlyGear.ts), as a line. */
  kit?: string;
  /** 7v: at night in the overworld, wool carried that makes no bed, and what would (woolDye.ts), as a line. */
  bed?: string;
  /** 8j: the inventory at its reserve, or room made lately: what went out and the model's reason (makeRoom.ts), as a line. */
  room?: string;
  /** sync1: what the body does now by itself (a reflex's reaction, a long step inside a call, the night hole; bodyNow.ts), as a line. */
  bodyNow?: string;
  /** mount1 (mount.ts): what the bot sits in or on as a passenger, only while it does: the vehicle, the other riders, whether its seat is the first. */
  riding?: RidingInfo;
  /** 8h: the nearest bubble column among the blocks is over magma: what it does (breathing.ts's magmaColumnLine), as a line. */
  column?: string;
  /** 9c: the cast's own portal, a frame it began, or a lava lake fit for it seen before (lavaLakes.ts's castPlaceLine), as a line. */
  castPlace?: string;
  /** 19j: in the overworld, with fewer meals carried: what going back to the work left in the Nether wants (netherOut.ts foodAheadNow), for the PORTAL line (deathWatch.ts). */
  foodAhead?: FoodAhead;
  /** 19j2: in the overworld, the Nether gate's meals when more than its 16 (the End run's first way in: netherFirstFood.ts), for the PORTAL and FOOD AHEAD lines. */
  netherFoodGate?: number;
  /** peace1: the server says peaceful (peace.ts peacefulNow): no NO FOOD, FOOD LOW or FOOD AHEAD line, no idle hole for the night. Only then. */
  peaceful?: true;
  /** 14h: in the Nether, the meals under the mark of the way back to the portal: out for food now (netherOut.ts outLine), as a line. */
  foodOut?: string;
  /** 9g: in the Nether, a warped forest met in the fortress search with the pearls short (the search stopped for it), at hand: its pearls now, then the search goes on (warpedForest.ts's forestLine), as a line. */
  forest?: string;
  /** 10a: in the Nether, the nearest fortress the eyes saw on this visit (whatever ran then) while the blaze rods are short and no fortress block is among the blocks: mc.findFortress walks back there (fortressSight.ts's fortressLine), as a line. */
  fortress?: string;
  /** 12e: in the overworld, the nearest stronghold the eyes saw (or the bot was inside: Eye Spy), whatever ran then, until the End is entered, not in the portal room (a frame among the blocks): mc.findStronghold goes in there (strongholdSight.ts's strongholdLine), as a line. */
  stronghold?: string;
  /** 12j: in the End, the ten pillars: how many are cleared, and each open one with its place and what the eyes saw at its top (crystalBook.ts's crystalsLine), as a line. */
  crystals?: string;
  /** mon1: the elder guardians' Mining Fatigue on the bot: its level, the time left, what it means (miningFatigue.ts's fatigueLine), as a line. */
  fatigue?: string;
  /** Set when the perception profile limits what is seen (phase 5g): blocks and entities above are then those in sight only. */
  perception?: { mode: "vanilla" | "open"; inSightOnly: boolean; viewDistance?: number };
  /** What the bot heard (vanilla profile): the latest first. */
  heard?: HeardSound[];
  /** What the debug screen (F3) shows a player (vanilla profile). */
  f3?: F3Info;
  /** The debug screen's pie chart (vanilla profile): block entities drawn within 64 blocks per compass direction, through walls. */
  pieChart?: { sectors: Record<string, number>; total: number; range: number; farRange?: number };
}

/** The debug screen's lines a player reads: facing, biome, light, how many entities are drawn of those loaded. */
export interface F3Info {
  /** The compass direction the bot looks in, and the game's own yaw and pitch in degrees (yaw 180 = north, pitch 90 = straight down). */
  facing: { direction: string; yaw: number; pitch: number };
  biome: string;
  /** Light at the feet: from the sky and from blocks (torches, lava, glowstone), 0 to 15. */
  light: { sky: number; block: number };
  /** "E: drawn/loaded" of the debug screen: entities in sight, and all the client knows of. */
  entities: { inSight: number; loaded: number };
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Nearest blocks whose name matches the pattern ("*" wildcard allowed), closest first. Sees through walls. */
export function findBlocks(bot: Bot, pattern: unknown, options: { maxDistance?: number; count?: number } = {}): BlockInfo[] {
  const ids = requireBlockIds(bot.registry, pattern);
  const maxDistance = Math.min(Math.max(1, options.maxDistance ?? 32), 128);
  const count = Math.min(Math.max(1, options.count ?? 10), 200);
  const origin = bot.entity.position;
  return bot
    .findBlocks({ matching: ids, maxDistance, count })
    .map((p) => {
      const block = bot.blockAt(p);
      return { name: block?.name ?? "unknown", position: { x: p.x, y: p.y, z: p.z }, distance: round1(origin.distanceTo(p.offset(0.5, 0.5, 0.5))) };
    })
    .sort((a, b) => a.distance - b.distance);
}

export interface BlockAtResult {
  name: string;
  position: Vec3Like;
  /** True for a full, solid block: something to stand on or to place against. */
  solid: boolean;
  /** The block's state, when it has any: { eye: true, facing: "north" } for an end portal frame, { level: 0 } for a liquid source. */
  properties?: Record<string, string | number | boolean>;
  /** Vanilla perception: the block is not in sight; `name` is then "unseen" and `solid` says nothing. */
  unseen?: boolean;
}

/** The block's state, with whole-number values as numbers (the data gives "0" for a liquid's level); null when it has none. */
export function blockProperties(block: { getProperties?: () => unknown }): Record<string, string | number | boolean> | null {
  const raw = block.getProperties?.() as Record<string, string | number | boolean> | undefined;
  if (!raw || Object.keys(raw).length === 0) return null;
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(raw)) out[key] = typeof value === "string" && /^-?\d+$/.test(value) ? Number(value) : value;
  return out;
}

export function blockAt(bot: Bot, pos: Vec3Like): BlockAtResult | null {
  if (!pos || ![pos.x, pos.y, pos.z].every((n) => typeof n === "number" && Number.isFinite(n))) {
    throw new ActionError("invalid_argument", `blockAt needs {x, y, z}, got ${JSON.stringify(pos)}`);
  }
  const p = new Vec3(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z));
  const block = bot.blockAt(p);
  if (!block) return null;
  const result: BlockAtResult = { name: block.name, position: { x: p.x, y: p.y, z: p.z }, solid: block.boundingBox === "block" };
  const properties = blockProperties(block);
  if (properties) result.properties = properties;
  return result;
}


function kindOf(bot: Bot, entity: Entity): EntityKind {
  // At runtime `type` also takes values the typings do not list ("animal", "passive", ...).
  const type: string = entity.type;
  // pvp1 (playerFoe.ts): a player whose hits came thick is a foe for some minutes: hostile to every reflex, as a mob that attacks.
  if (type === "player") return isPlayerFoe(bot, entity) ? "hostile" : "player";
  if (entity.name === "item") return "item";
  const name = entity.name ?? "";
  // 28a2 (gaze.ts angryAtBot, docs/phases/28a2.md; model-facing): an enderman is "hostile" while it is angry at the bot by the shared
  // read (provoked, or its target a player and that the bot: stared at by it), not only provoked: in z28e #35310 stood angry at the
  // bot in front of it through the fight and read "neutral" all along. One angry at an endermite or the dragon stays "neutral".
  if (NEUTRAL.has(name) && !(name === "piglin" && !wearsGold(bot))) return (name === "enderman" && angerReadKnobs.bot ? angryAtBot(bot, entity) : isProvoked(bot, entity)) ? "hostile" : "neutral";
  if (type === "hostile" || HOSTILE_BY_NAME.has(name)) return "hostile";
  // 5s: one that attacked the bot (threats.ts: a polar bear, a wolf, a goat), for 30 s.
  if (isProvoked(bot, entity)) return "hostile";
  // 7o: an adult polar bear with a cub near takes a player within 10 as its target (bears.ts).
  if (name === "polar_bear" && withCub(bot, entity)) return "hostile";
  if (type === "animal" || type === "passive" || type === "water_creature" || type === "ambient") return "animal";
  return "other";
}

export function describeEntity(bot: Bot, entity: Entity): EntityInfo {
  const kind = kindOf(bot, entity);
  const info: EntityInfo = {
    id: entity.id,
    name: kind === "player" ? entity.username ?? "player" : entity.name ?? "unknown",
    kind,
    // pvp1: a player that is a foe keeps the entity's own name ("player") for the reflexes' tables; who it is stands here.
    ...(kind === "hostile" && entity.type === "player" && entity.username ? { player: entity.username } : {}),
    position: roundPos(entity.position),
    distance: round1(bot.entity.position.distanceTo(entity.position))
  };
  if (typeof entity.health === "number" && kind !== "item") {
    info.health = entity.health;
  }
  if (kind === "item") {
    const dropped = entity.getDroppedItem?.();
    if (dropped) info.item = { name: dropped.name, count: dropped.count };
  }
  if (isDragon(entity)) info.perched = dragonPerched(bot, entity);
  // A blaze's flags byte (metadata 16, bit 1) is set while it charges its three fireballs (5j).
  if (entity.name === "blaze") {
    const flags = (entity as unknown as { metadata?: unknown[] }).metadata?.[16];
    info.charging = typeof flags === "number" && (flags & 1) === 1;
  }
  // 7o: a polar bear's cub (hurt, it sets every adult about on the bot; its mother near takes the bot as its target).
  if (isPolarCub(entity)) info.baby = true;
  const look = villagerLook(entity);
  if (look) {
    info.profession = String(look.profession);
    info.level = look.level;
    if (look.baby) info.baby = true;
  }
  return info;
}

/** Entities around the bot, nearest first. `name` filters by exact entity name ("zombie", "item"), "*" wildcard allowed. */
export function nearbyEntities(bot: Bot, options: { maxDistance?: number; name?: string; kind?: EntityKind } = {}): EntityInfo[] {
  const maxDistance = options.maxDistance ?? 32;
  const pattern = options.name?.replace(/^minecraft:/, "");
  const matcher = pattern ? new RegExp(`^${pattern.split("*").map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`) : null;
  const out: EntityInfo[] = [];
  for (const entity of Object.values(bot.entities)) {
    if (entity === bot.entity || !entity.position) continue;
    // A dying mob lies there for a second: no target, no threat.
    if (isDead(bot, entity)) continue;
    if (bot.entity.position.distanceTo(entity.position) > maxDistance) continue;
    const info = describeEntity(bot, entity);
    // pvp1: a player that is a foe is found by the player's name too.
    if (matcher && !matcher.test(info.name) && !(info.player !== undefined && matcher.test(info.player))) continue;
    if (options.kind && info.kind !== options.kind) continue;
    out.push(info);
  }
  return out.sort((a, b) => a.distance - b.distance);
}

export const AIR = new Set(["air", "cave_air", "void_air"]);
export const SCAN_HORIZONTAL = 16;
export const SCAN_VERTICAL = 8;
export const MAX_BLOCK_TYPES = 40;
const MAX_ENTITIES = 20;

function scanBlocks(bot: Bot): Observation["blocks"] {
  const origin = bot.entity.position.floored();
  const byName = new Map<string, { count: number; nearest: Vec3Like; distSq: number }>();
  const cursor = new Vec3(0, 0, 0);
  const lava: Vec3Like[] = [];
  for (let dy = -SCAN_VERTICAL; dy <= SCAN_VERTICAL; dy++) {
    for (let dx = -SCAN_HORIZONTAL; dx <= SCAN_HORIZONTAL; dx++) {
      for (let dz = -SCAN_HORIZONTAL; dz <= SCAN_HORIZONTAL; dz++) {
        cursor.set(origin.x + dx, origin.y + dy, origin.z + dz);
        const stateId = bot.world.getBlockStateId(cursor);
        if (stateId === undefined || stateId === null) continue;
        const name = bot.registry.blocksByStateId[stateId]?.name;
        if (!name || AIR.has(name)) continue;
        if (name === "lava") lava.push({ x: cursor.x, y: cursor.y, z: cursor.z });
        const distSq = dx * dx + dy * dy + dz * dz;
        const entry = byName.get(name);
        if (!entry) {
          byName.set(name, { count: 1, nearest: { x: cursor.x, y: cursor.y, z: cursor.z }, distSq });
        } else {
          entry.count += 1;
          if (distSq < entry.distSq) {
            entry.distSq = distSq;
            entry.nearest = { x: cursor.x, y: cursor.y, z: cursor.z };
          }
        }
      }
    }
  }
  const note = lava.length > 0 ? lavaNote(bot, lava) : "";
  return [...byName.entries()]
    .map(([name, e]) => ({ name, count: e.count, nearest: e.nearest, distance: round1(Math.sqrt(e.distSq)), ...(name === "lava" && note ? { note } : {}) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, MAX_BLOCK_TYPES);
}

/** Parts of the snapshot a perception profile looks at its own way (phase 5g); unset, the usual ones. */
export interface ObserveParts {
  blocks?: () => Observation["blocks"];
  entities?: () => EntityInfo[];
}

/** Everything the agent gets to know about its situation in one snapshot. */
export function observe(bot: Bot, parts: ObserveParts = {}): Observation {
  const slots = bot.inventory.slots;
  const nameAt = (slot: number): string | null => slots[slot]?.name ?? null;
  let freeSlots = 0;
  for (let i = bot.inventory.inventoryStart; i < bot.inventory.inventoryEnd; i++) {
    if (!slots[i]) freeSlots += 1;
  }
  const entity = bot.entity as Entity & { isInWater?: boolean };
  const blocks = parts.blocks ? parts.blocks() : scanBlocks(bot);
  return {
    position: roundPos(bot.entity.position),
    dimension: normalizeDimension(bot.game?.dimension),
    time: { ticks: bot.time.timeOfDay, phase: bot.time.isDay ? "day" : "night" },
    health: round1(bot.health),
    food: bot.food,
    oxygen: bot.oxygenLevel ?? 20,
    inWater: Boolean(entity.isInWater),
    burning: onFire(bot.entity),
    onGround: bot.entity.onGround,
    heldItem: bot.heldItem?.name ?? null,
    armor: { head: nameAt(5), chest: nameAt(6), legs: nameAt(7), feet: nameAt(8), offhand: nameAt(45) },
    inventory: countInventory(slots),
    freeSlots,
    tools: toolWear(bot),
    blocks,
    entities: (parts.entities ? parts.entities() : nearbyEntities(bot)).slice(0, MAX_ENTITIES),
    ...onGroundOf(bot),
    ...cookingOf(bot),
    ...kitOf(bot),
    ...bedOf(bot),
    ...roomOf(bot, freeSlots),
    ...columnOf(bot, blocks),
    ...castPlaceOf(bot),
    ...foodAheadOf(bot),
    ...netherFoodGateOfObs(bot),
    ...(peacefulNow(bot) ? { peaceful: true as const } : {}),
    ...forestOf(bot),
    ...foodOutOf(bot),
    ...fortressOf(bot, blocks),
    ...strongholdOf(bot, blocks),
    ...crystalsOf(bot),
    ...fatigueOfObs(bot),
    ...bodyNowOfObs(bot),
    ...ridingOfObs(bot)
  };
}

/** mount1 (mount.ts): the seat, only while the bot sits in or on something. */
function ridingOfObs(bot: Bot): { riding?: RidingInfo } {
  const riding = ridingOf(bot);
  return riding ? { riding } : {};
}

/** sync1 (bodyNow.ts): the line of what the body does now, only while it does something. */
function bodyNowOfObs(bot: Bot): { bodyNow?: string } {
  const line = bodyNowSaid(bot);
  return line ? { bodyNow: line } : {};
}

/** mon1: Mining Fatigue on the bot (miningFatigue.ts; its watch begins with the first look). */
function fatigueOfObs(bot: Bot): { fatigue?: string } {
  if (!monumentKnobs.fatigue) return {};
  watchFatigue(bot);
  const line = fatigueLine(fatigueOf(bot));
  return line ? { fatigue: line } : {};
}

/** 12e: a stronghold the eyes saw (strongholdSight.ts). */
function strongholdOf(bot: Bot, blocks: Observation["blocks"]): { stronghold?: string } {
  const line = strongholdLine(bot, blocks.some((b) => b.name === "end_portal_frame"));
  return line ? { stronghold: line } : {};
}

/** 12j: the End's pillars cleared and open (crystalBook.ts). */
function crystalsOf(bot: Bot): { crystals?: string } {
  const line = crystalsLine(bot);
  return line ? { crystals: line } : {};
}

/** 10a: a fortress the eyes saw on this visit, while the rods are short (fortressSight.ts). */
function fortressOf(bot: Bot, blocks: Observation["blocks"]): { fortress?: string } {
  const line = fortressLine(bot, blocks.some((b) => isFortressBlock(b.name)));
  return line ? { fortress: line } : {};
}

/** 19j: what going back to the work left in the Nether wants, in the overworld while fewer meals are carried (netherOut.ts). */
function foodAheadOf(bot: Bot): { foodAhead?: FoodAhead } {
  if (normalizeDimension(bot.game?.dimension) !== "overworld") return {};
  const ahead = foodAheadNow(bot);
  return ahead && countMeals(countInventory(bot.inventory.slots)) < ahead.need ? { foodAhead: ahead } : {};
}

/** 19j2: the gate's meals in the overworld when more than KIT_FOOD (netherFirstFood.ts; read in every dimension, so its watch starts with the first observation). */
function netherFoodGateOfObs(bot: Bot): { netherFoodGate?: number } {
  const gate = netherFoodGateOf(bot);
  if (normalizeDimension(bot.game?.dimension) !== "overworld") return {};
  return gate > KIT_FOOD ? { netherFoodGate: gate } : {};
}

function castPlaceOf(bot: Bot): { castPlace?: string } {
  const line = castPlaceLine(bot);
  return line ? { castPlace: line } : {};
}

/** 14h: the meals under the mark of the way back in the Nether (netherOut.ts). */
function foodOutOf(bot: Bot): { foodOut?: string } {
  const line = outLine(bot);
  return line ? { foodOut: line } : {};
}

/** 9g: a warped forest met in the fortress search: its pearls first (warpedForest.ts). */
function forestOf(bot: Bot): { forest?: string } {
  const line = forestLine(bot);
  return line ? { forest: line } : {};
}

/** 8h: the nearest bubble column seen is over magma (z2f-s2: the model took one for its way out of a flooded cavern). */
function columnOf(bot: Bot, blocks: Observation["blocks"]): { column?: string } {
  const seen = blocks.find((b) => b.name === "bubble_column");
  if (!seen) return {};
  const line = magmaColumnLine(bot.blockAt(new Vec3(seen.nearest.x, seen.nearest.y, seen.nearest.z)), seen.nearest);
  return line ? { column: line } : {};
}

function roomOf(bot: Bot, free: number): { room?: string } {
  const line = roomLine(bot, free);
  return line ? { room: line } : {};
}

function bedOf(bot: Bot): { bed?: string } {
  const line = bedWoolLine(countInventory(bot.inventory.slots), normalizeDimension(bot.game?.dimension), bot.time?.timeOfDay ?? 6000);
  return line ? { bed: line } : {};
}

function kitOf(bot: Bot): { kit?: string } {
  const line = kitLine(bot);
  return line ? { kit: line } : {};
}

function cookingOf(bot: Bot): { cooking?: string; stationLoads?: LoadNote[] } {
  const line = cookingLine(bot);
  const loads = loadNotes(bot);
  return { ...(line ? { cooking: line } : {}), ...(loads.length > 0 ? { stationLoads: loads } : {}) };
}

function onGroundOf(bot: Bot): { itemsOnGround?: GroundItem[] } {
  const items = groundItems(bot);
  return items.length > 0 ? { itemsOnGround: items } : {};
}
