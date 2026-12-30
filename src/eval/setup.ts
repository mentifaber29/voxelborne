import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Entity } from "prismarine-entity";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { gazeAt, wearsDisguise } from "../body/gaze";
import { findBlocks, nearbyEntities } from "../body/observe";
import type { RconClient } from "../server/rcon";
import { islandDiff, islandInView } from "./endIsland";
import { parseCount } from "./gameFacts";
import type { ScenarioSetup } from "./scenario";
import { stopHits, watchHits } from "./hits";
import { traceLoopLag } from "./lagTrace";
import { findOceanStronghold } from "./oceanStronghold";
import { startInDeepDark } from "./deepDarkStart";
import { ARENA_START, DRILLS, LEVELS, groundOf, type ArenaSpec } from "./arena/knobs";
import { placeOf, resetArena, sweepEntities, toWorld } from "./arena/ground";
import { layDrill } from "./arena/run";
import { layWaterArena, sweepWater, toWaterWorld, WATER_DRILLS, WATER_SPAWN, type WaterArenaSpec } from "./arena/water";
import { noteSpawnPointSet } from "../body/spawnCell";
import { noteEndReset } from "../body/crystalBook";

const SPREAD_RANGES = [16, 48, 128];

/** Parses "The nearest minecraft:forest is at [-112, 71, 240] (133 blocks away)". Y may be "~". */
export function parseLocate(output: string): { x: number; z: number } | null {
  const match = /\[(-?\d+),\s*(?:~|-?\d+),\s*(-?\d+)\]/.exec(output);
  if (!match) return null;
  return { x: Number(match[1]), z: Number(match[2]) };
}

/** A start area on a 512-block grid, far enough apart that runs do not see each other's changes. */
export function randomOrigin(random: () => number = Math.random): { x: number; z: number } {
  const cell = (): number => Math.floor((random() * 2 - 1) * 40) * 512;
  return { x: cell(), z: cell() };
}

/**
 * A bot can join dead: the run before ended while it lay on the death screen. Its respawn then
 * comes after the start's teleport and puts it back at the old spawn point; on n2 a run started
 * that way at the fortress of the run before. Respawn first.
 */
async function ensureAlive(bot: Bot): Promise<void> {
  if (bot.health > 0 && (bot as Bot & { isAlive?: boolean }).isAlive !== false) return;
  const spawned = new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 15000);
    bot.once("spawn", () => {
      clearTimeout(timer);
      resolve();
    });
  });
  bot.respawn();
  await spawned;
  await sleep(1500);
}

/**
 * True when the bot stands within `range` (plus some slack) of the spot it was sent to. spreadplayers'
 * range bounds each axis (a square round the centre, not a circle): z1g on ba80481 landed at dx 112,
 * dz -122 with range 128, 166 off in a straight line, and the run ended as a harness error.
 */
export function arrivedNear(bot: { entity: { position: { x: number; z: number } } }, x: number, z: number, range: number): boolean {
  const p = bot.entity.position;
  return Math.max(Math.abs(p.x - x), Math.abs(p.z - z)) <= range + 24;
}

/**
 * Waits for the chunks around the bot. Mineflayer's own wait throws after 10 s ("Timeout waiting
 * for 20 chunks to load") when the server is slow to generate new ground, which ended a whole run
 * start as a harness error; a second wait almost always finishes, and the checks after it look at
 * the ground they need themselves.
 */
/** The share of land under the sky round the bot (pure on a block lookup, for the tests): of the columns on a grid of
 * `step` within `radius`, those whose top block from `top` down is not water or ice (sea grass, kelp and the like
 * count as water); columns not loaded are not counted. */
export function landShareAround(
  blockAt: (p: Vec3) => { name: string } | null | undefined,
  centre: { x: number; z: number },
  radius = 64,
  step = 8,
  top = 110,
  bottom = 40
): { share: number; columns: number } {
  const WET = /^(water|ice|packed_ice|blue_ice|frosted_ice|seagrass|tall_seagrass|kelp|kelp_plant|bubble_column)$/;
  let land = 0;
  let columns = 0;
  for (let dx = -radius; dx <= radius; dx += step) {
    for (let dz = -radius; dz <= radius; dz += step) {
      const x = Math.floor(centre.x) + dx;
      const z = Math.floor(centre.z) + dz;
      let name: string | null = null;
      for (let y = top; y >= bottom; y--) {
        const b = blockAt(new Vec3(x, y, z));
        if (b === null || b === undefined) {
          name = null;
          break;
        }
        if (b.name !== "air" && b.name !== "cave_air" && b.name !== "void_air") {
          name = b.name;
          break;
        }
      }
      if (name === null) continue;
      columns++;
      if (!WET.test(name)) land++;
    }
  }
  return { share: columns ? land / columns : 1, columns };
}

/** z1z-s7: a random start with less land than this round it (in the open ocean, no land within 160) is redrawn. */
export const MIN_LAND_SHARE = 0.25;

async function loadChunks(bot: Bot): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await withTimeout(bot.waitForChunksToLoad(), 30000, "chunks did not load within 30 s");
      return;
    } catch {
      await sleep(1000);
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

/** Resolves on the next server-side position correction; resolves false if none arrives in time. */
function nextForcedMove(bot: Bot, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const onMove = (): void => {
      clearTimeout(timer);
      resolve(true);
    };
    const timer = setTimeout(() => {
      bot.removeListener("forcedMove", onMove);
      resolve(false);
    }, timeoutMs);
    bot.once("forcedMove", onMove);
  });
}

/** Below the Nether's bedrock roof (y 127) and above its lava sea (y 31). */
const NETHER_MAX_Y = 100;
const NETHER_RANGES = [16, 32, 48];
const BURNING = new Set(["lava", "fire", "soul_fire", "magma_block"]);

/** True when the bot stands on solid ground with no lava or fire at, under or beside its feet. */
function safeFooting(bot: Bot): boolean {
  const feet = bot.entity.position.floored();
  const floor = bot.blockAt(feet.offset(0, -1, 0));
  if (!floor || floor.boundingBox !== "block" || BURNING.has(floor.name)) return false;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dy = -1; dy <= 1; dy++) {
        const name = bot.blockAt(feet.offset(dx, dy, dz))?.name;
        if (name && BURNING.has(name)) return false;
      }
    }
  }
  return true;
}

/**
 * A spawn point set with /spawnpoint in the Nether did not hold on n3: after a death two minutes
 * in, the bot woke up at the overworld's world spawn, a thousand blocks from any portal. The game's
 * own Nether spawn point is a charged respawn anchor; one goes next to the start, with 4 charges,
 * and the spawn point onto it (set by the command it is "forced": no charge is used up).
 *
 * The game puts a player who respawns at an anchor on a cell beside it, one below or above that,
 * or on top of it, the first with a floor and room for the body; with none, at the world spawn. In
 * 5e's d4 (R338) the bot dug down from its start cell, the one free cell beside the anchor, and
 * its next death woke it in the overworld. Now the anchor stands where the two cells over it are
 * free (cleared if they were rock with nothing burning or flowing above): its own top is a spot to
 * stand up on that the bot cannot dig away (an anchor needs a diamond pickaxe) and seldom fills.
 */
export async function anchorSpawnInNether(bot: Bot, cmd: (command: string) => Promise<string>): Promise<boolean> {
  const feet = bot.entity.position.floored();
  const sides = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
  const unfit = (name: string | undefined): boolean => !name || name === "lava" || name.includes("fire") || name.includes("portal");
  const flows = (name: string | undefined): boolean => !name || name === "lava" || name === "water" || name.includes("fire") || name === "bedrock" || name.includes("portal");
  // A free cell on solid ground first; else any solid block beside the feet, which the anchor
  // replaces: the bot's own cell, free with a floor, is then where it stands up after a death.
  const free = sides.map(([dx, dz]) => feet.offset(dx, 0, dz)).filter((c) => bot.blockAt(c)?.boundingBox === "empty" && bot.blockAt(c.offset(0, -1, 0))?.boundingBox === "block" && !unfit(bot.blockAt(c)?.name));
  const solid = sides.slice(0, 4).map(([dx, dz]) => feet.offset(dx, 0, dz)).filter((c) => bot.blockAt(c)?.boundingBox === "block" && !unfit(bot.blockAt(c)?.name));
  // Its top: the two cells over it free now, or rock that can be cleared with nothing over it that would flow or burn in.
  const topFree = (c: Vec3): boolean => [1, 2].every((dy) => bot.blockAt(c.offset(0, dy, 0))?.boundingBox === "empty" && !unfit(bot.blockAt(c.offset(0, dy, 0))?.name));
  // Nor anything that falls (gravel, sand) right over the cleared cells (5f review).
  const falls = (name: string | undefined): boolean => !!name && /^(gravel|sand|red_sand|suspicious_sand|suspicious_gravel|.*_concrete_powder|anvil|chipped_anvil|damaged_anvil|pointed_dripstone|scaffolding)$/.test(name);
  const topClearable = (c: Vec3): boolean => [1, 2, 3].every((dy) => !flows(bot.blockAt(c.offset(0, dy, 0))?.name)) && !falls(bot.blockAt(c.offset(0, 3, 0))?.name);
  const candidates = [...free, ...solid];
  const ordered = [...candidates.filter(topFree), ...candidates.filter((c) => !topFree(c) && topClearable(c))];
  for (const cell of ordered) {
    const out = await cmd(`execute in minecraft:the_nether run setblock ${cell.x} ${cell.y} ${cell.z} minecraft:respawn_anchor[charges=4]`);
    if (!/Changed the block/.test(out)) continue;
    if (!topFree(cell)) await cmd(`execute in minecraft:the_nether run fill ${cell.x} ${cell.y + 1} ${cell.z} ${cell.x} ${cell.y + 2} ${cell.z} minecraft:air`);
    // 6e: the body keeps it (spawnCell.ts): the anchor not dug, the two cells over it free.
    noteSpawnPointSet(bot, await cmd(`execute in minecraft:the_nether run spawnpoint ${bot.username} ${cell.x} ${cell.y} ${cell.z}`), "the start's respawn anchor", "anchor");
    return true;
  }
  return false;
}

/**
 * The respawn anchor nearest the bot's feet within `radius` blocks, each cell looked at (6u). Not
 * `findBlock`: mineflayer's search (and the body's findBlocksFast, a copy of it) walks the chunk
 * sections by an octahedron of ceil((maxDistance + 8) / 16) sections, at 3 or 4 the bot's own and the
 * six beside it, so a block one step off across a chunk's corner is never looked at. On the Windows
 * pool one Nether start in twenty had its anchor there (feet at (8879, 99, 11680), the anchor at
 * (8880, 100, 11679)), and a death's recharge below would have missed it the same way.
 */
export function anchorNear(bot: Bot, radius = 3): Vec3 | null {
  const id = bot.registry.blocksByName.respawn_anchor?.id;
  if (id === undefined || !bot.entity) return null;
  const feet = bot.entity.position.floored();
  let best: Vec3 | null = null;
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dz = -radius; dz <= radius; dz++) {
        const p = feet.offset(dx, dy, dz);
        if (p.distanceTo(feet) > radius || bot.blockAt(p)?.type !== id) continue;
        if (!best || p.distanceTo(feet) < best.distanceTo(feet)) best = p;
      }
    }
  }
  return best;
}

/** Nothing that kills a bot standing at its spawn point: a start in range of a blaze spawner died ten times in 165 s on n2. */
const START_CLEAR_RADIUS = 24;

/** Blazes and ghasts shoot from far: a start in the sight of one within this range is no start. */
const SHOOTER_CLEAR_RADIUS = 48;
const LONG_RANGE_SHOOTERS = new Set(["blaze", "ghast"]);

/** The ground a Nether biome is made of; mineflayer does not know 1.21.11's biome names (id 59 comes back as ""). */
const BIOME_GROUND: Record<string, string[]> = {
  warped_forest: ["warped_nylium"],
  crimson_forest: ["crimson_nylium"],
  soul_sand_valley: ["soul_sand", "soul_soil"],
  basalt_deltas: ["basalt", "blackstone"]
};

/**
 * True when the bot stands in that biome, told by its ground within 6 blocks. A spot within the
 * range of the biome's nearest point can lie just outside it (a warped forest start with no
 * warped block within 24). A biome without a known ground counts as inside.
 */
function inBiome(bot: Bot, biome: string): boolean {
  const ground = BIOME_GROUND[biome.replace(/^minecraft:/, "")];
  if (!ground) return true;
  return ground.some((g) => findBlocks(bot, g, { maxDistance: 6, count: 1 }).length > 0);
}

function spawnerNear(bot: Bot): string | null {
  const spawner = bot.registry.blocksByName.spawner;
  const found = spawner ? bot.findBlock({ matching: spawner.id, maxDistance: START_CLEAR_RADIUS }) : null;
  if (found) return `a spawner at ${found.position} is within ${START_CLEAR_RADIUS} blocks`;
  // Within a blaze's follow range of a spawner and in sight of the air round it, where its blazes
  // hover (5l: n2's respawn anchor in the 5j review stood 35 blocks from the spawner, 31 above it;
  // the respawn is where a bare bot stands up, and a player sets an anchor somewhere safe).
  const far = spawner ? bot.findBlocks({ matching: spawner.id, maxDistance: BLAZE_FOLLOW_RANGE, count: 4 }) : [];
  const eyes = bot.entity.position.offset(0, 1.62, 0);
  for (const at of far) {
    for (const dy of [1, 3]) {
      const from = at.offset(0.5, dy + 0.5, 0.5);
      const hit = bot.world.raycast(from, eyes.minus(from).normalize(), from.distanceTo(eyes), (b: { boundingBox: string }) => b.boundingBox === "block");
      if (!hit) return `a spawner at ${at} is ${Math.round(from.distanceTo(eyes))} blocks off and its blazes' air sees the spot`;
    }
  }
  return fortressAtHand(bot);
}

/**
 * The kit again at each respawn (ScenarioSetup.rekitOnRespawn, 5l): once the bot stands up after a
 * death, the scenario's give and commands are sent as at the start, and a "rekit" trace line says so.
 */
export function rekitOnRespawn(bot: Bot, rcon: RconClient, setup: ScenarioSetup, trace: (type: string, data?: Record<string, unknown>) => void): void {
  let died = false;
  bot.on("death", () => {
    died = true;
  });
  bot.on("spawn", () => {
    if (!died) return;
    died = false;
    void (async () => {
      // Let the respawn's inventory and position reach the client first.
      await sleep(1000);
      const name = bot.username;
      for (const { item, count } of setup.give ?? []) await rcon.send(`give ${name} ${item} ${count}`);
      for (const command of setup.commands ?? []) await rcon.send(command.replaceAll("{bot}", name));
      // The anchor beside it charged again (a respawn takes a charge; four would end the lives there).
      const anchor = anchorNear(bot, 3);
      if (anchor) await rcon.send(`execute in minecraft:the_nether run setblock ${anchor.x} ${anchor.y} ${anchor.z} minecraft:respawn_anchor[charges=4]`);
      const p = bot.entity.position;
      trace("rekit", { at: [Math.round(p.x), Math.round(p.y), Math.round(p.z)], give: (setup.give ?? []).length, commands: (setup.commands ?? []).length });
    })().catch((error) => trace("rekit_error", { error: String(error) }));
  });
}

/** How far a blaze goes after a player it has seen (its follow range). */
const BLAZE_FOLLOW_RANGE = 48;

/** Outside a fortress's walls by this much: wither skeletons walk its corridors and stand there. */
const FORTRESS_CLEARANCE = 8;
const FORTRESS_BLOCKS = ["nether_bricks", "nether_brick_fence", "nether_brick_stairs", "nether_brick_slab", "nether_brick_wall"];

/**
 * A start (and so its respawn anchor) in or right beside a fortress's corridors: wither skeletons
 * come to it. In 5f's first n3 run the anchor stood by a corridor at the fortress's level, and after
 * the kit was gone the bot was killed by wither skeletons 31 times there, every 10 to 40 s, each time
 * right after it respawned.
 */
function fortressAtHand(bot: Bot): string | null {
  const ids = FORTRESS_BLOCKS.map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => id !== undefined);
  const found = ids.length > 0 ? bot.findBlock({ matching: ids, maxDistance: FORTRESS_CLEARANCE }) : null;
  return found ? `the fortress (${found.name} at ${found.position}) is within ${FORTRESS_CLEARANCE} blocks` : null;
}

/**
 * Why the spot is not a fit start, or null: a spawner or a hostile mob within 24 blocks, or a
 * blaze or ghast within 48 that can see the spot. On n2 a respawn point lay in a blaze's sight
 * at 37 blocks, and the bot burned there again and again.
 */
function threatNear(bot: Bot): string | null {
  const nearSpawner = spawnerNear(bot);
  if (nearSpawner) return nearSpawner;
  const [hostile] = nearbyEntities(bot, { kind: "hostile", maxDistance: START_CLEAR_RADIUS });
  if (hostile) return `${hostile.name} ${hostile.distance} blocks away`;
  const eyes = bot.entity.position.offset(0, 1.62, 0);
  for (const shooter of nearbyEntities(bot, { kind: "hostile", maxDistance: SHOOTER_CLEAR_RADIUS }).filter((e) => LONG_RANGE_SHOOTERS.has(e.name))) {
    const from = new Vec3(shooter.position.x, shooter.position.y + 1, shooter.position.z);
    const hit = bot.world.raycast(from, eyes.minus(from).normalize(), from.distanceTo(eyes), (b: { boundingBox: string }) => b.boundingBox === "block");
    if (!hit) return `${shooter.name} ${shooter.distance} blocks away can see the spot`;
  }
  return null;
}

/**
 * Puts the bot in the Nether, on the ground below the roof, near a structure if asked: the
 * structure is located from the requested origin (divided by 8, as the Nether is), then spreadplayers
 * picks a spot within the range that is neither lava nor fire. Spots next to lava, within 24 blocks
 * of a spawner or with a hostile mob that close are retried.
 */
async function startInNether(
  bot: Bot,
  cmd: (command: string) => Promise<string>,
  nether: NonNullable<ScenarioSetup["nether"]>,
  origin: { x: number; z: number },
  trace: (type: string, data?: Record<string, unknown>) => void
): Promise<void> {
  const name = bot.username;
  let centre = { x: Math.round(origin.x), z: Math.round(origin.z) };
  if (nether.biome) {
    const out = await cmd(`execute in minecraft:the_nether positioned ${centre.x} 64 ${centre.z} run locate biome ${nether.biome}`);
    const found = parseLocate(out);
    if (!found) throw new Error(`could not locate biome ${nether.biome} in the_nether near ${centre.x},${centre.z}: ${out}`);
    centre = found;
    trace("nether_biome", { biome: nether.biome, ...found });
  }
  if (nether.nearStructure) {
    const out = await cmd(`execute in minecraft:the_nether positioned ${centre.x} 64 ${centre.z} run locate structure ${nether.nearStructure}`);
    const found = parseLocate(out);
    if (!found) throw new Error(`could not locate ${nether.nearStructure} in the_nether near ${centre.x},${centre.z}: ${out}`);
    centre = found;
    trace("nether_structure", { structure: nether.nearStructure, ...found });
    // 7t: a biome within reach of the structure (a warped forest by a fortress), else another origin.
    if (nether.nearBiome) {
      const near = await cmd(`execute in minecraft:the_nether positioned ${found.x} 64 ${found.z} run locate biome ${nether.nearBiome.biome}`);
      const biomeAt = parseLocate(near);
      const distance = biomeAt ? Math.round(Math.hypot(biomeAt.x - found.x, biomeAt.z - found.z)) : null;
      trace("nether_near_biome", { biome: nether.nearBiome.biome, at: biomeAt, distance, within: nether.nearBiome.within });
      if (distance === null || distance > nether.nearBiome.within) throw new NoNetherStart(`no ${nether.nearBiome.biome} within ${nether.nearBiome.within} of the ${nether.nearStructure} at ${found.x},${found.z} (${distance ?? "none"})`);
    }
  }
  // What earlier runs left round a fortress, gone before the start is chosen (5l, the user's rule).
  const fortress = nether.nearStructure === "minecraft:fortress";
  if (fortress) {
    const box = fortressScrubBox(centre);
    trace("nether_scrub", { box, removed: await scrubForeignBlocks(cmd, box, NETHER_FOREIGN_BLOCKS) });
  }
  const scrubStart = async (): Promise<void> => {
    if (!fortress && !nether.at) return;
    const box = startScrubBox(bot.entity.position.floored());
    trace("nether_scrub_start", { box, removed: await scrubForeignBlocks(cmd, box, [...NETHER_FOREIGN_BLOCKS, ...FOREIGN_NEAR_START], false) });
  };
  // A bisect in one world (5j): NETHER_START_AT=x,y,z puts the bot on that spot itself, not on one
  // spreadplayers picks at random round the structure (the same fortress gave starts 50 blocks and
  // 54 high apart).
  const pinned = /^(-?\d+),(-?\d+),(-?\d+)$/.exec(process.env.NETHER_START_AT ?? "");
  if (pinned || nether.at) {
    const [x, y, z] = pinned ? pinned.slice(1).map(Number) : [nether.at!.x, nether.at!.y, nether.at!.z];
    const moved = nextForcedMove(bot, 20000);
    await cmd(`execute in minecraft:the_nether run tp ${name} ${x + 0.5} ${y} ${z + 0.5}`);
    if (!(await moved)) throw new Error(`NETHER_START_AT ${x},${y},${z}: no teleport arrived`);
    await loadChunks(bot);
    await entitiesSettled(bot);
    await scrubStart();
    if (!(await anchorSpawnInNether(bot, cmd))) throw new Error(`NETHER_START_AT ${x},${y},${z}: no cell beside it for the respawn anchor`);
    trace("nether_start_pinned", { x, y, z, threat: threatNear(bot) });
    return;
  }
  const range = nether.range ?? NETHER_RANGES[NETHER_RANGES.length - 1];
  // Close in first, then the whole range, then a third more ("about" the range) for the last tries.
  const ranges = [Math.max(4, Math.round(range / 3)), Math.round(range / 2), range, range, Math.round((range * 4) / 3)];
  const refused: Record<string, number> = {};
  // Looking at spots means standing at them for seconds, some near a blaze: on n2 one burned the
  // bot during the search. Protected while it looks; the effects go once a spot is chosen.
  await cmd(`effect give ${name} minecraft:resistance 600 4 true`);
  await cmd(`effect give ${name} minecraft:fire_resistance 600 0 true`);
  try {
    for (let attempt = 0; attempt < NETHER_START_ATTEMPTS; attempt++) {
      const r = ranges[Math.min(Math.floor(attempt / 4), ranges.length - 1)];
      let reason: string | null = null;
      // As by a portal (5p): the floor nearest to y 64 by a random column; another column each try.
      const column = attempt === 0 ? centre : { x: centre.x + Math.round((Math.random() * 2 - 1) * 128), z: centre.z + Math.round((Math.random() * 2 - 1) * 128) };
      const placed = nether.portalArrival ? await arriveAsByPortal(bot, cmd, column) : await spreadInNether(bot, cmd, centre, r);
      if (placed) reason = placed;
      else {
        const near = nether.portalArrival ? { ...column, r: PORTAL_SEARCH_RADIUS } : { ...centre, r };
        // What the blocks alone rule out first, before the wait for the mobs.
        if (normalizeDimension(bot.game?.dimension) !== "the_nether") reason = "not in the_nether";
        else if (!arrivedNear(bot, near.x, near.z, near.r)) reason = "the teleport did not take (the bot is elsewhere)";
        else if (!safeFooting(bot)) reason = "lava or fire next to the spot";
        else if (nether.biome && !inBiome(bot, nether.biome)) reason = `outside ${nether.biome}`;
        else reason = spawnerNear(bot);
        if (!reason) {
          await entitiesSettled(bot);
          reason = threatNear(bot);
          if (!reason) {
            await scrubStart();
            reason = (await anchorSpawnInNether(bot, cmd)) ? null : "no cell beside it for the respawn anchor";
          }
        }
      }
      if (!reason) {
        if (nether.portalArrival) await traceNearestFortress(bot, cmd, trace);
        return;
      }
      const kind = reason.replace(/ at .*| \d.*$/, "");
      refused[kind] = (refused[kind] ?? 0) + 1;
      trace("nether_start_retry", { attempt, range: r, position: bot.entity.position.floored(), reason });
    }
    throw new NoNetherStart(`could not find a safe start in the_nether near ${centre.x},${centre.z} in ${NETHER_START_ATTEMPTS} tries: ${JSON.stringify(refused)}`);
  } finally {
    await cmd(`effect clear ${name} minecraft:resistance`);
    await cmd(`effect clear ${name} minecraft:fire_resistance`);
  }
}

const NETHER_START_ATTEMPTS = 24;

/** spreadplayers round the centre within r, below the roof; why not, or null when the bot stands there. */
async function spreadInNether(bot: Bot, cmd: (command: string) => Promise<string>, centre: { x: number; z: number }, r: number): Promise<string | null> {
  const moved = nextForcedMove(bot, 20000);
  const out = await cmd(`execute in minecraft:the_nether run spreadplayers ${centre.x} ${centre.z} 0 ${r} under ${NETHER_MAX_Y} false ${bot.username}`);
  if (!out.startsWith("Spread ")) return "spreadplayers found no spot";
  if (!(await moved)) return "no teleport arrived";
  await loadChunks(bot);
  return null;
}

/** How far round its target the game looks for the place of a new portal. */
const PORTAL_SEARCH_RADIUS = 16;
/** The height a portal from the overworld's surface aims at (the overworld's own y; the Nether takes x and z by 8). */
const PORTAL_TARGET_Y = 64;

/** A floor with room for the body and a portal's height over it: solid ground, three cells clear, nothing burning or flowing. */
function portalFloor(bot: Bot, x: number, y: number, z: number): boolean {
  const ground = bot.blockAt(new Vec3(x, y - 1, z));
  if (!ground || ground.boundingBox !== "block" || BURNING.has(ground.name) || ground.name === "bedrock") return false;
  for (let dy = 0; dy <= 2; dy++) {
    const cell = bot.blockAt(new Vec3(x, y + dy, z));
    if (!cell || cell.boundingBox !== "empty" || BURNING.has(cell.name) || cell.name === "water") return false;
  }
  return true;
}

/**
 * The bot put where a portal from the overworld's surface would bring it (5p): the game looks within
 * 16 blocks of the target column for the place of a new portal and takes the one nearest to the
 * target (its height the overworld portal's); a player arrives there. Read from the loaded blocks
 * once the bot stands in the column at y 64 (protected by the start's resistance), then a teleport
 * onto that floor. Why not, or null when it stands there.
 */
export async function arriveAsByPortal(bot: Bot, cmd: (command: string) => Promise<string>, column: { x: number; z: number }): Promise<string | null> {
  const moved = nextForcedMove(bot, 20000);
  await cmd(`execute in minecraft:the_nether run tp ${bot.username} ${column.x + 0.5} ${PORTAL_TARGET_Y} ${column.z + 0.5}`);
  if (!(await moved)) return "no teleport arrived";
  await loadChunks(bot);
  let best: { x: number; y: number; z: number; d: number } | null = null;
  for (let dx = -PORTAL_SEARCH_RADIUS; dx <= PORTAL_SEARCH_RADIUS; dx++) {
    for (let dz = -PORTAL_SEARCH_RADIUS; dz <= PORTAL_SEARCH_RADIUS; dz++) {
      if (Math.hypot(dx, dz) > PORTAL_SEARCH_RADIUS) continue;
      for (let y = 32; y <= 120; y++) {
        const d = Math.hypot(dx, y - PORTAL_TARGET_Y, dz);
        if (best && d >= best.d) continue;
        if (portalFloor(bot, column.x + dx, y, column.z + dz)) best = { x: column.x + dx, y, z: column.z + dz, d };
      }
    }
  }
  if (!best) return "no floor for a portal within 16 of the column";
  const there = nextForcedMove(bot, 20000);
  await cmd(`execute in minecraft:the_nether run tp ${bot.username} ${best.x + 0.5} ${best.y} ${best.z + 0.5}`);
  if (!(await there)) return "no teleport arrived";
  await loadChunks(bot);
  return null;
}

/**
 * For the record only (5p): where the nearest fortress is from a random start, by the server's
 * locate, in the trace and never in what the agent is told. The search's measure is how far it had
 * to go.
 */
async function traceNearestFortress(bot: Bot, cmd: (command: string) => Promise<string>, trace: (type: string, data?: Record<string, unknown>) => void): Promise<void> {
  const p = bot.entity.position.floored();
  const out = await cmd(`execute in minecraft:the_nether positioned ${p.x} 64 ${p.z} run locate structure minecraft:fortress`);
  const found = parseLocate(out);
  trace("nether_fortress_nearest", { start: { x: p.x, y: p.y, z: p.z }, fortress: found, distance: found ? Math.round(Math.hypot(found.x - p.x, found.z - p.z)) : null });
}

/**
 * What earlier runs left round a fortress that no Nether generates (5l, the user's rule): kit blocks
 * (cobblestone, cobbled deepslate, dirt, planks), torches, crafting tables and the respawn anchors of
 * earlier starts. They piled up over the runs in the pool's world, and are no scenario a player
 * meets nor one to tune for: replaced with air before every fortress start, in a box round the
 * fortress (fortressScrubBox) and one round the start (startScrubBox). Netherrack and blackstone,
 * which the Nether makes too, stay; so do the fortress's own loot chests: chests go only round the
 * start (FOREIGN_NEAR_START), where earlier runs left theirs.
 */
export const NETHER_FOREIGN_BLOCKS = [
  "minecraft:cobblestone",
  "minecraft:cobbled_deepslate",
  "#minecraft:dirt",
  "#minecraft:planks",
  "minecraft:torch",
  "minecraft:wall_torch",
  "minecraft:crafting_table",
  "minecraft:respawn_anchor"
];
export const FOREIGN_NEAR_START = ["minecraft:chest"];
/** The fortress's box: 96 across round the located fortress (the start's range, 48, each way). */
export const SCRUB_HALF = 48;
/** Its heights: from above the lava sea (31) to above a fortress's highest towers and bridges. */
export const SCRUB_Y = { y0: 32, y1: 120 };
/** Round the start: 25 across, the start's own heights (8 down, 12 up). */
export const START_SCRUB_HALF = 12;

export interface Box {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
}

export function fortressScrubBox(centre: { x: number; z: number }): Box {
  return { x0: centre.x - SCRUB_HALF, y0: SCRUB_Y.y0, z0: centre.z - SCRUB_HALF, x1: centre.x + SCRUB_HALF - 1, y1: SCRUB_Y.y1, z1: centre.z + SCRUB_HALF - 1 };
}

export function startScrubBox(feet: { x: number; y: number; z: number }): Box {
  return { x0: feet.x - START_SCRUB_HALF, y0: Math.max(SCRUB_Y.y0, feet.y - 8), z0: feet.z - START_SCRUB_HALF, x1: feet.x + START_SCRUB_HALF, y1: Math.min(127, feet.y + 12), z1: feet.z + START_SCRUB_HALF };
}

/** A box cut into fills of at most 32 by 32 by 32 (the game's limit is 32768 blocks a fill), as "x0 y0 z0 x1 y1 z1". */
export function fillSlices(box: Box, slice = FILL_SLICE): string[] {
  const out: string[] = [];
  for (let x = box.x0; x <= box.x1; x += slice) {
    for (let z = box.z0; z <= box.z1; z += slice) {
      for (let y = box.y0; y <= box.y1; y += slice) {
        out.push(`${x} ${y} ${z} ${Math.min(x + slice - 1, box.x1)} ${Math.min(y + slice - 1, box.y1)} ${Math.min(z + slice - 1, box.z1)}`);
      }
    }
  }
  return out;
}

/** Replaces `blocks` with air in the box (forceloaded meanwhile when asked); how many of each went. */
export async function scrubForeignBlocks(cmd: (command: string) => Promise<string>, box: Box, blocks: string[], forceload = true): Promise<Record<string, number>> {
  const inNether = (command: string): Promise<string> => cmd(`execute in minecraft:the_nether run ${command}`);
  if (forceload) await inNether(`forceload add ${box.x0} ${box.z0} ${box.x1} ${box.z1}`);
  const removed: Record<string, number> = {};
  try {
    for (const slice of fillSlices(box)) {
      for (const block of blocks) {
        // Forceloaded chunks arrive over a few ticks (a fresh fortress's are generated first): "not loaded" is tried again.
        for (let attempt = 0; attempt < 100; attempt++) {
          const out = await inNether(`fill ${slice} minecraft:air replace ${block}`);
          const filled = /Successfully filled (\d+)/.exec(out);
          if (filled) removed[block.replace(/^#?minecraft:/, "")] = (removed[block.replace(/^#?minecraft:/, "")] ?? 0) + Number(filled[1]);
          if (!filled && !/No blocks were filled|not loaded/i.test(out)) throw new Error(`clearing round the fortress: ${out}`);
          if (!/not loaded/i.test(out)) break;
          await sleep(200);
        }
      }
    }
  } finally {
    if (forceload) await inNether(`forceload remove ${box.x0} ${box.z0} ${box.x1} ${box.z1}`);
  }
  return removed;
}
/** Structures (or biome patches) a random Nether start tries before it gives up. */
const NETHER_START_DRAWS = 3;

/** No fit spot around this structure: a random start can move on to another one. */
export class NoNetherStart extends Error {}

/**
 * Starts from `first`; a random start (not a requested origin) whose structure has no fit spot
 * moves on to another random origin, up to NETHER_START_DRAWS in all. Around some fortresses
 * spawners and magma cubes leave no fit spot in 24 tries: 1 of 20 random fortress starts in the
 * server test loop.
 */
export async function withNetherRedraws(
  first: { x: number; z: number },
  random: boolean,
  start: (centre: { x: number; z: number }) => Promise<void>,
  trace: (type: string, data?: Record<string, unknown>) => void,
  draw: () => { x: number; z: number } = randomOrigin,
  draws = NETHER_START_DRAWS
): Promise<void> {
  for (let n = 1; ; n++) {
    try {
      await start(n === 1 ? first : draw());
      return;
    } catch (error) {
      if (!random || n >= draws || !(error instanceof NoNetherStart)) throw error;
      trace("nether_start_redraw", { draw: n, reason: error.message });
    }
  }
}

/**
 * Waits until the mobs around a new spot have reached the client. Measured at 8 random fortress
 * starts: after the chunks have loaded the entities keep arriving for 3 to 8 s (from 1 to 35 at
 * first up to 85 to 95), with pauses of a second along the way; the 2 s waited before let the
 * check pass a spot whose mobs had not arrived yet. Settled: no new entity for 2 s, at most 10 s.
 */
async function entitiesSettled(bot: Bot): Promise<void> {
  const deadline = Date.now() + 10000;
  let count = Object.keys(bot.entities).length;
  let quietSince = Date.now();
  while (Date.now() < deadline) {
    await sleep(100);
    const now = Object.keys(bot.entities).length;
    if (now !== count) {
      count = now;
      quietSince = Date.now();
    } else if (Date.now() - quietSince >= 2000) {
      return;
    }
  }
}

/**
 * From the surface above a stronghold, down onto the floor of its end portal room: the frames are
 * found in the loaded chunks (findBlocks sees through the ground), and the bot is put on the free
 * cell nearest to the frames that has a floor and no lava under or beside it.
 */
async function enterPortalRoom(bot: Bot, cmd: (command: string) => Promise<string>, trace: (type: string, data?: Record<string, unknown>) => void): Promise<void> {
  const frameId = bot.registry.blocksByName.end_portal_frame.id;
  let frames: Vec3[] = [];
  for (let wait = 0; wait < 20 && frames.length < 12; wait++) {
    frames = bot.findBlocks({ matching: frameId, maxDistance: 160, count: 12 });
    if (frames.length < 12) await sleep(500);
  }
  if (frames.length === 0) throw new Error("no end portal frame within 160 blocks of the stronghold's start");
  const centre = frames.reduce((sum, f) => sum.offset(f.x, f.y, f.z), new Vec3(0, 0, 0)).scaled(1 / frames.length);
  // Strongholds are few, so runs meet the portal an earlier run lit. Every run starts with all 12
  // frames empty (the game fills each with a chance of 1 in 10) and no portal.
  for (const f of frames) {
    const facing = String(bot.blockAt(f)?.getProperties?.().facing ?? "north");
    await cmd(`execute in minecraft:overworld run setblock ${f.x} ${f.y} ${f.z} minecraft:end_portal_frame[facing=${facing},eye=false]`);
  }
  const c = centre.floored();
  await cmd(`execute in minecraft:overworld run fill ${c.x - 2} ${c.y} ${c.z - 2} ${c.x + 2} ${c.y} ${c.z + 2} minecraft:air replace minecraft:end_portal`);
  const lavaNear = (cell: Vec3): boolean => {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let dy = -2; dy <= 1; dy++) if (bot.blockAt(cell.offset(dx, dy, dz))?.name === "lava") return true;
    return false;
  };
  let best: Vec3 | null = null;
  const base = centre.floored();
  for (let dx = -8; dx <= 8; dx++) {
    for (let dz = -8; dz <= 8; dz++) {
      for (let dy = -3; dy <= 3; dy++) {
        const cell = base.offset(dx, dy, dz);
        const floor = bot.blockAt(cell.offset(0, -1, 0));
        const feet = bot.blockAt(cell);
        const head = bot.blockAt(cell.offset(0, 1, 0));
        if (!floor || !feet || !head || floor.boundingBox !== "block" || feet.boundingBox !== "empty" || head.boundingBox !== "empty") continue;
        if (feet.name.includes("portal") || floor.name === "end_portal_frame" || lavaNear(cell)) continue;
        // Outside the ring of frames, as close to it as possible.
        const d = Math.hypot(cell.x + 0.5 - centre.x, cell.z + 0.5 - centre.z);
        if (d < 3) continue;
        if (!best || d < Math.hypot(best.x + 0.5 - centre.x, best.z + 0.5 - centre.z)) best = cell;
      }
    }
  }
  if (!best) throw new Error(`no free floor beside the end portal frames around ${centre}`);
  const moved = nextForcedMove(bot, 10000);
  await cmd(`execute in minecraft:overworld run tp ${bot.username} ${best.x + 0.5} ${best.y} ${best.z + 0.5}`);
  await moved;
  await loadChunks(bot);
  trace("portal_room", { frames: frames.length, centre: { x: Math.round(centre.x), y: Math.round(centre.y), z: Math.round(centre.z) }, start: { x: best.x, y: best.y, z: best.z } });
}

/**
 * What a kit can place, removed from the main island at every reset, so a run does not walk
 * through the towers and stairs of the one before: cobblestone, cobbled deepslate, blackstone,
 * dirt of all kinds, netherrack and stone. The island itself is end stone, obsidian, bedrock and
 * iron bars, none of which these touch. (#stone_crafting_materials is an item tag; a fill refuses it.)
 * 12f: and water, which the island has none of: a bucket's source left by a run or a test spreads over the island, and
 * the reset left it (server 3's island: one source at (-3, 67, 0) beside the exit portal, 898 cells of water round it down
 * to 20 out, in every g3 run of 11r's; g3d-fix-3 died in the breath in it, its walk out stopped in the water).
 */
const KIT_BLOCKS = ["minecraft:cobblestone", "minecraft:cobbled_deepslate", "minecraft:blackstone", "#minecraft:dirt", "minecraft:netherrack", "minecraft:stone", "minecraft:water"];
/** The main island with room around it, and from below its surface to above the highest crystal. */
const ISLAND = { x0: -112, x1: 111, y0: 48, y1: 127, z0: -112, z1: 111 };
/** A fill changes at most 32768 blocks: slices of 32 by 32 by 32. */
const FILL_SLICE = 32;

/** Removes KIT_BLOCKS from the island; returns how many blocks went. */
async function clearIsland(cmd: (command: string) => Promise<string>): Promise<number> {
  const inEnd = (command: string): Promise<string> => cmd(`execute in minecraft:the_end run ${command}`);
  await inEnd(`forceload add ${ISLAND.x0} ${ISLAND.z0} ${ISLAND.x1} ${ISLAND.z1}`);
  let removed = 0;
  try {
    for (let x = ISLAND.x0; x <= ISLAND.x1; x += FILL_SLICE) {
      for (let z = ISLAND.z0; z <= ISLAND.z1; z += FILL_SLICE) {
        for (let y = ISLAND.y0; y <= ISLAND.y1; y += FILL_SLICE) {
          const box = `${x} ${y} ${z} ${Math.min(x + FILL_SLICE - 1, ISLAND.x1)} ${Math.min(y + FILL_SLICE - 1, ISLAND.y1)} ${Math.min(z + FILL_SLICE - 1, ISLAND.z1)}`;
          for (const block of KIT_BLOCKS) {
            // Forceloaded chunks arrive over a few ticks: "not loaded" is tried again.
            for (let attempt = 0; attempt < 50; attempt++) {
              const out = await inEnd(`fill ${box} minecraft:air replace ${block}`);
              const filled = /Successfully filled (\d+)/.exec(out);
              if (filled) removed += Number(filled[1]);
              if (!filled && !/No blocks were filled|not loaded/i.test(out)) throw new Error(`clearing the island: ${out}`);
              if (!/not loaded/i.test(out)) break;
              await sleep(200);
            }
          }
        }
      }
    }
  } finally {
    await inEnd(`forceload remove ${ISLAND.x0} ${ISLAND.z0} ${ISLAND.x1} ${ISLAND.z1}`);
  }
  return removed;
}

/** More cells off the reference than runs leave (452 on server 1 after dozens of them): another seed, or the client's view is wrong. */
const ISLAND_MAX_FIXED = 20000;
/** Above the island's middle, where the client's view (10 chunks) covers all of it. */
const ISLAND_VIEWPOINT = { x: 0.5, y: 120, z: 20.5 };
/** How long the reset waits for the island's chunks to reach the client (about a second, measured). */
const ISLAND_VIEW_MS = 15000;

/**
 * Puts the island's end stone back as the game made it (endIsland.ts): fills what earlier runs dug
 * (the way up from the arrival platform, pits, the breath reflex's holes) and removes what they
 * placed (end stone towers and bridges). The respawn rebuilds only the pillars and cages, so
 * without this every server's island drifts its own way, and starts on two servers differ. The bot
 * looks at the island from above its middle, the reset sets only the cells that differ, and it
 * reads the island again afterwards. Any other block is left as it is.
 */
async function restoreIsland(bot: Bot, inEnd: (command: string) => Promise<string>): Promise<Record<string, unknown>> {
  const started = Date.now();
  const at = (p: { x: number; z: number }): boolean => Math.hypot(bot.entity.position.x - p.x, bot.entity.position.z - p.z) < 1;
  await inEnd(`tp ${bot.username} ${ISLAND_VIEWPOINT.x} ${ISLAND_VIEWPOINT.y} ${ISLAND_VIEWPOINT.z}`);
  for (let wait = 0; wait < 100 && !at(ISLAND_VIEWPOINT); wait++) await sleep(100);
  // Every chunk of the island at the client, not only known: an empty column comes first when a
  // chunk's light arrives before its blocks (12340 cells read as air on server 1 that way).
  const { read, missing } = await islandInView(bot, ISLAND_VIEW_MS);
  const diff = islandDiff(read);
  let refused = 0;
  let skipped: string | null = null;
  if (diff.added + diff.removed > ISLAND_MAX_FIXED) {
    skipped = `${diff.added + diff.removed} cells off the reference, more than runs leave: not this seed's island, or the view is wrong`;
  } else {
    for (const fix of diff.fixes) {
      let out = "";
      for (let attempt = 0; attempt < 20; attempt++) {
        out = await inEnd(`fill ${fix.x0} ${fix.y0} ${fix.z} ${fix.x1} ${fix.y1} ${fix.z} minecraft:${fix.block}`);
        if (!/not loaded/i.test(out)) break;
        await sleep(200);
      }
      if (!/^Successfully filled|^No blocks were filled/.test(out)) refused += 1;
    }
  }
  // What the client sees once the fills have reached it.
  let left = diff;
  for (let wait = 0; wait < 20 && !skipped && diff.fixes.length > 0; wait++) {
    await sleep(250);
    left = islandDiff(read);
    if (left.added + left.removed === 0) break;
  }
  const { x: px, y: py, z: pz } = END_PLATFORM;
  await inEnd(`tp ${bot.username} ${px + 0.5} ${py + 1} ${pz + 0.5} 90 0`);
  for (let wait = 0; wait < 100 && !at({ x: px + 0.5, z: pz + 0.5 }); wait++) await sleep(100);
  return {
    added: diff.added,
    removed: diff.removed,
    boxes: diff.fixes.length,
    ...(refused > 0 ? { refused } : {}),
    ...(missing.length > 0 ? { chunksNotSeen: missing } : {}),
    ...(skipped ? { skipped } : { leftAfter: left.added + left.removed }),
    seconds: Math.round((Date.now() - started) / 100) / 10
  };
}

/** The game makes this 5 by 5 obsidian platform (air three above) for whoever comes through the portal. */
const END_PLATFORM = { x: 100, y: 48, z: 0 };
/** The respawn sequence took 31 s on our server, from the crystal placed to the new dragon. */
const END_RESPAWN_MS = 90000;

/**
 * Resets the End (proposal A) and puts the bot on the arrival platform. The game respawns the
 * dragon only when a player places an end crystal while four crystals stand on the exit portal's
 * rim: the four are summoned, the bot places a fifth on the platform, which starts the sequence,
 * and that one is removed again. The sequence only runs with a player in the End, so the bot waits
 * on the platform, protected, behind barriers that keep the dragon from knocking it into the void.
 */
async function startInEnd(bot: Bot, cmd: (command: string) => Promise<string>, end: NonNullable<ScenarioSetup["end"]>, trace: (type: string, data?: Record<string, unknown>) => void): Promise<void> {
  const name = bot.username;
  const inEnd = (command: string): Promise<string> => cmd(`execute in minecraft:the_end run ${command}`);
  const count = async (selector: string): Promise<number> => parseCount(await cmd(`execute in minecraft:the_end if entity ${selector}`));
  const started = Date.now();
  const { x: px, y: py, z: pz } = END_PLATFORM;
  await cmd(`effect give ${name} minecraft:resistance 600 4 true`);
  await cmd(`effect give ${name} minecraft:fire_resistance 600 0 true`);
  await cmd(`effect give ${name} minecraft:slow_falling 600 0 true`);
  // Facing west, towards the island.
  await inEnd(`tp ${name} ${px + 0.5} ${py + 1} ${pz + 0.5} 90 0`);
  for (let wait = 0; wait < 100 && normalizeDimension(bot.game?.dimension) !== "the_end"; wait++) await sleep(100);
  if (normalizeDimension(bot.game?.dimension) !== "the_end") throw new Error(`the bot is in ${normalizeDimension(bot.game?.dimension)}, not the End, after the teleport`);
  await loadChunks(bot);
  // The platform as the game builds it (an earlier run may have dug into it), fenced in for now.
  await inEnd(`fill ${px - 2} ${py} ${pz - 2} ${px + 2} ${py} ${pz + 2} minecraft:obsidian`);
  await inEnd(`fill ${px - 2} ${py + 1} ${pz - 2} ${px + 2} ${py + 3} ${pz + 2} minecraft:air`);
  const fence = async (block: string): Promise<void> => {
    await inEnd(`fill ${px - 3} ${py + 1} ${pz - 3} ${px + 3} ${py + 3} ${pz - 3} ${block}`);
    await inEnd(`fill ${px - 3} ${py + 1} ${pz + 3} ${px + 3} ${py + 3} ${pz + 3} ${block}`);
    await inEnd(`fill ${px - 3} ${py + 1} ${pz - 2} ${px - 3} ${py + 3} ${pz + 2} ${block}`);
    await inEnd(`fill ${px + 3} ${py + 1} ${pz - 2} ${px + 3} ${py + 3} ${pz + 2} ${block}`);
  };
  await fence("minecraft:barrier");
  await inEnd(`tp ${name} ${px + 0.5} ${py + 1} ${pz + 0.5} 90 0`);

  // The exit portal's rim: the top bedrock four blocks out along x from the portal's centre (0, 0).
  let rimY: number | null = null;
  for (let wait = 0; wait < 40 && rimY === null; wait++) {
    for (let y = 120; y > 0 && rimY === null; y--) if (bot.blockAt(new Vec3(3, y, 0))?.name === "bedrock") rimY = y;
    if (rimY === null) await sleep(250);
  }
  if (rimY === null) throw new Error("the exit portal's chunks did not load");

  const dragons = await count("@e[type=minecraft:ender_dragon]");
  if (dragons > 0) await inEnd("kill @e[type=minecraft:ender_dragon]");
  // The fight counts the dragon as killed when the exit portal lights; a crystal placed before that
  // starts nothing (seen when the reset placed it right after the kill).
  for (let wait = 0; wait < 40 && bot.blockAt(new Vec3(1, rimY, 0))?.name !== "end_portal"; wait++) await sleep(250);
  for (const type of ["end_crystal", "item", "experience_orb", "arrow", "spectral_arrow", "area_effect_cloud", "dragon_fireball", "falling_block"]) {
    await inEnd(`kill @e[type=minecraft:${type},x=0,y=64,z=0,distance=..200]`);
  }
  // The egg the first kill leaves on the portal's pillar.
  await inEnd(`fill 0 ${rimY} 0 0 ${rimY + 8} 0 minecraft:air replace minecraft:dragon_egg`);
  const clearStarted = Date.now();
  const cleared = await clearIsland(cmd);
  trace("end_island_cleared", { blocks: cleared, seconds: Math.round((Date.now() - clearStarted) / 100) / 10 });
  trace("end_island_restored", await restoreIsland(bot, inEnd));
  for (const [dx, dz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) await inEnd(`summon minecraft:end_crystal ${dx + 0.5} ${rimY + 1} ${dz + 0.5} {ShowBottom:0b}`);
  // A crystal placed by the bot on a free corner of the platform; again if nothing has started.
  const placeCrystal = async (corner: Vec3): Promise<void> => {
    await cmd(`give ${name} minecraft:end_crystal 1`);
    for (let wait = 0; wait < 40 && !bot.inventory.items().some((i) => i.name === "end_crystal"); wait++) await sleep(100);
    const crystalItem = bot.inventory.items().find((i) => i.name === "end_crystal");
    if (!crystalItem) throw new Error("the end crystal for the respawn did not arrive");
    await bot.equip(crystalItem, "hand");
    const block = bot.blockAt(corner);
    if (!block) throw new Error("the arrival platform is not loaded");
    await bot.lookAt(block.position.offset(0.5, 1, 0.5), true);
    await bot.activateBlock(block, new Vec3(0, 1, 0));
  };
  const corners = [new Vec3(px + 1, py, pz + 1), new Vec3(px - 1, py, pz - 1), new Vec3(px + 1, py, pz - 1)];
  let placed = 0;
  await placeCrystal(corners[placed++]);

  // The sequence: the pillars one by one, then the dragon, then the four rim crystals go.
  const deadline = Date.now() + END_RESPAWN_MS;
  let placedAt = Date.now();
  let dragon = 0;
  let onRim = 4;
  let total = 0;
  while (Date.now() < deadline) {
    await sleep(1000);
    dragon = await count("@e[type=minecraft:ender_dragon]");
    onRim = await count(`@e[type=minecraft:end_crystal,x=0,y=${rimY},z=0,distance=..6]`);
    total = await count("@e[type=minecraft:end_crystal,x=0,y=64,z=0,distance=..200]");
    if (dragon === 1 && onRim === 0) break;
    // Started: a pillar's crystal appears within a few seconds. Not started: place another.
    if (dragon === 0 && total <= 4 && Date.now() - placedAt > 6000 && placed < corners.length) {
      trace("end_reset_retry", { placed, total });
      await placeCrystal(corners[placed++]);
      placedAt = Date.now();
    }
  }
  const seconds = Math.round((Date.now() - started) / 1000);
  await inEnd(`kill @e[type=minecraft:end_crystal,x=${px},y=${py + 1},z=${pz},distance=..4]`);
  await cmd(`clear ${name} minecraft:end_crystal`);
  if (end.crystals === false) await inEnd("kill @e[type=minecraft:end_crystal,x=0,y=64,z=0,distance=..200]");
  const crystals = await count("@e[type=minecraft:end_crystal,x=0,y=64,z=0,distance=..200]");
  const want = end.crystals === false ? 0 : 10;
  trace("end_reset", { seconds, dragonsBefore: dragons, dragon, crystals, rimY });
  if (dragon !== 1 || onRim !== 0 || crystals !== want) {
    throw new Error(`the End reset did not finish in ${seconds} s: ${dragon} dragons, ${onRim} crystals still on the portal, ${crystals} on the pillars (want ${want})`);
  }
  // 12j: the bot's crystal book as one who watched the reset knows it: every pillar rebuilt with its crystal (open until
  // seen), or (crystals: false, the goal says so) every crystal destroyed (crystalBook.ts).
  noteEndReset(bot, end.crystals !== false);
  await fence("minecraft:air");
  // A death in the End wakes the bot at the world spawn, as a new player's would; an earlier
  // Nether start's respawn anchor would otherwise still hold its spawn point.
  const spawn = bot.spawnPoint;
  noteSpawnPointSet(bot, await cmd(`execute in minecraft:overworld run spawnpoint ${name} ${Math.floor(spawn.x)} ${Math.floor(spawn.y)} ${Math.floor(spawn.z)}`), "the world spawn");
  // The column under the spawn, solid: a hole there stays in the world, and every respawn falls down
  // it (4i: a 27-block shaft under server 3's spawn, dug by a reflex after a death in the End; in the
  // review's run each of six respawns fell down it). The spawn chunks are not kept loaded on these
  // servers (4j: a fill without the forceload answered "That position is not loaded" every time).
  const sx = Math.floor(spawn.x);
  const sy = Math.floor(spawn.y);
  const sz = Math.floor(spawn.z);
  let filled = 0;
  let checked = false;
  await cmd(`execute in minecraft:overworld run forceload add ${sx} ${sz}`);
  try {
    for (const air of ["minecraft:air", "minecraft:cave_air"]) {
      let reply = "";
      for (let i = 0; i < 50; i++) {
        reply = await cmd(`execute in minecraft:overworld run fill ${sx} ${sy - 40} ${sz} ${sx} ${sy - 1} ${sz} minecraft:dirt replace ${air}`);
        if (!/not loaded/i.test(reply)) break;
        await sleep(200);
      }
      if (/not loaded/i.test(reply)) {
        checked = false;
        break;
      }
      checked = true;
      filled += Number(/filled (\d+)/.exec(reply)?.[1] ?? 0);
    }
  } finally {
    await cmd(`execute in minecraft:overworld run forceload remove ${sx} ${sz}`);
  }
  trace("spawn_column", { x: sx, y: sy, z: sz, checked, filled });
  await cmd(`advancement revoke ${name} only minecraft:end/kill_dragon`);
  await cmd(`effect clear ${name} minecraft:resistance`);
  await cmd(`effect clear ${name} minecraft:fire_resistance`);
  await cmd(`effect clear ${name} minecraft:slow_falling`);
}

/** The dragon watcher of the run before, removed at the next setup. */
const dragonWatchers = new WeakMap<Bot, () => void>();

/**
 * Traces the dragon as the bot's client sees it, for reading a run afterwards (4k): a "dragon" line
 * at every change of its health or phase (the game's own, sent to the client; 5 to 7 are sitting),
 * with where it and the bot are. Nothing is shown to the agent. From the client, not over RCON: the
 * server's RCON shares one output among its connections, and an observer polling it beside a run
 * mixed its replies into the run's setup (4k: two setups failed on a reply that was not theirs).
 */
function watchDragon(bot: Bot, trace: (type: string, data?: Record<string, unknown>) => void): void {
  const keys = (bot.registry.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined>).ender_dragon?.metadataKeys ?? [];
  const healthAt = keys.indexOf("health");
  const phaseAt = keys.indexOf("phase");
  if (healthAt < 0 || phaseAt < 0) return;
  let last = "";
  const r1 = (v: number): number => Math.round(v * 10) / 10;
  const onUpdate = (entity: Entity): void => {
    if (entity.name !== "ender_dragon" || !entity.position) return;
    const meta = entity.metadata as unknown[];
    const health = typeof meta[healthAt] === "number" ? (meta[healthAt] as number) : null;
    const phase = typeof meta[phaseAt] === "number" ? (meta[phaseAt] as number) : null;
    const key = `${health} ${phase}`;
    if (key === last) return;
    last = key;
    const p = entity.position;
    const b = bot.entity?.position;
    try {
      trace("dragon", { health, phase, at: [r1(p.x), r1(p.y), r1(p.z)], bot: b ? [r1(b.x), r1(b.y), r1(b.z)] : null, distance: b ? r1(b.distanceTo(p)) : null });
    } catch {
      // The run's trace is closed: nothing more to say.
    }
  };
  bot.on("entityUpdate", onUpdate);
  dragonWatchers.set(bot, () => bot.removeListener("entityUpdate", onUpdate));
}

/** The enderman watcher of the run before, removed at the next setup. */
const endermanWatchers = new WeakMap<Bot, () => void>();

/**
 * Traces the endermen as the bot's client sees them (4l), for reading a run afterwards: an
 * "enderman" line when one notices the bot (its "stared_at" flag, which the game sets the moment it
 * finds itself stared at), gets angry ("creepy": it has a target) or calms down, with where the
 * server has the bot looking against its eyes and who asked for that look (gaze.ts), and whether the
 * bot hit it; a "gaze_turned" line for each stretch of looks the guard turned off an enderman's eyes;
 * and the other players on the server (the user may watch as a spectator, which is no error).
 * Nothing is shown to the agent.
 */
function watchEndermen(bot: Bot, trace: (type: string, data?: Record<string, unknown>) => void): void {
  const keys = (bot.registry.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined>).enderman?.metadataKeys ?? [];
  const staredAt = keys.indexOf("stared_at");
  const creepy = keys.indexOf("creepy");
  if (staredAt < 0 || creepy < 0) return;
  const say = (type: string, data: Record<string, unknown>): void => {
    try {
      trace(type, data);
    } catch {
      // The run's trace is closed: nothing more to say.
    }
  };
  const flags = new Map<number, { noticed: boolean; angry: boolean }>();
  const hitByBot = new Set<number>();
  const r1 = (v: number): number => Math.round(v * 10) / 10;
  const onUpdate = (entity: Entity): void => {
    if (entity.name !== "enderman" || !entity.position) return;
    const meta = entity.metadata as unknown[];
    const now = { noticed: meta[staredAt] === true, angry: meta[creepy] === true };
    const before = flags.get(entity.id) ?? { noticed: false, angry: false };
    flags.set(entity.id, now);
    const event = now.angry && !before.angry ? "angry" : now.noticed && !before.noticed ? "noticed" : !now.angry && before.angry ? "calm" : null;
    if (!event) return;
    const p = entity.position;
    const b = bot.entity?.position;
    say("enderman", { id: entity.id, event, at: [r1(p.x), r1(p.y), r1(p.z)], distance: b ? r1(b.distanceTo(p)) : null, look: gazeAt(bot, entity), hitByBot: hitByBot.has(entity.id), pumpkin: wearsDisguise(bot) });
  };
  const onHurt = (entity: Entity, source?: Entity): void => {
    if (entity?.name === "enderman" && source === bot.entity) hitByBot.add(entity.id);
  };
  const onTurned = (episode: unknown): void => say("gaze_turned", episode as Record<string, unknown>);
  const others = (): string[] => Object.keys(bot.players ?? {}).filter((n) => n !== bot.username);
  const onJoined = (player: { username?: string }): void => say("player_joined", { name: player?.username, others: others() });
  say("players", { others: others() });
  const emitter = bot as unknown as NodeJS.EventEmitter;
  emitter.on("entityUpdate", onUpdate);
  emitter.on("entityHurt", onHurt);
  emitter.on("gazeTurned", onTurned);
  emitter.on("playerJoined", onJoined);
  endermanWatchers.set(bot, () => {
    emitter.removeListener("entityUpdate", onUpdate);
    emitter.removeListener("entityHurt", onHurt);
    emitter.removeListener("gazeTurned", onTurned);
    emitter.removeListener("playerJoined", onJoined);
  });
}

/**
 * Puts the bot into a clean, known state at a fresh spot in the overworld (or the Nether, see
 * ScenarioSetup.nether): survival, empty inventory, full health, daytime, standing on the ground.
 * Everything goes through RCON so the bot itself never needs operator rights.
 * Returns the block the bot stands in.
 */
/** Places a setup chose, per bot (ScenarioContext.marks). */
export const setupMarks = new WeakMap<object, Record<string, Vec3Like>>();

/** One offset tried for k6's return portal: the ground of 5 under its floor, lava under it, lava samples of 10 on the way. */
export interface ReturnPortalSpot {
  offset: number;
  ground: number;
  lavaUnder: boolean;
  lavaWay: number;
}

const spotPasses = (s: ReturnPortalSpot): boolean => s.ground === 5 && !s.lavaUnder && s.lavaWay <= 3;

/**
 * Where k6's return portal goes among the offsets tried, in their order: the first that passes; when
 * none does, the best of them (5m review, the owner's word; it was the first offset, and a run's
 * portal stood at 150 on ground 1 of 5 though 170 had 4 of 5): no lava under first, then the most
 * ground, then the least lava on the way, then the earlier offset.
 */
export function bestReturnPortalOffset(spots: ReturnPortalSpot[]): { offset: number; chosen: "passed" | "best" } {
  const passing = spots.find(spotPasses);
  if (passing) return { offset: passing.offset, chosen: "passed" };
  if (spots.length === 0) throw new Error("no return portal offset tried");
  const best = spots.reduce((a, b) => {
    if (a.lavaUnder !== b.lavaUnder) return a.lavaUnder ? b : a;
    if (a.ground !== b.ground) return a.ground > b.ground ? a : b;
    if (a.lavaWay !== b.lavaWay) return a.lavaWay < b.lavaWay ? a : b;
    return a;
  });
  return { offset: best.offset, chosen: "best" };
}

/**
 * k6's return portal on ground (5m): east of the bot at its height, the first offset where the
 * ground under the floor's middle and corners is solid, not over lava within 4, and at most 3 of 10
 * samples of the way (at the floor's level down to 6 under it) are lava; when none is, the best tried
 * (bestReturnPortalOffset). The portal and its floor built there. Returns the bottom cell of its opening.
 */
async function placeReturnPortal(cmd: (c: string) => Promise<string>, bot: Bot, offsets: number[], trace: (type: string, data?: Record<string, unknown>) => void): Promise<Vec3Like> {
  const p = bot.entity.position.floored();
  const nether = (c: string): Promise<string> => cmd(`execute in minecraft:the_nether run ${c}`);
  const passed = async (x: number, y: number, z: number, block: string): Promise<boolean> => /passed/i.test(await nether(`execute if block ${x} ${y} ${z} ${block}`));
  const solidAt = async (x: number, y: number, z: number): Promise<boolean> => {
    for (const b of ["minecraft:air", "minecraft:cave_air", "minecraft:void_air", "minecraft:lava", "minecraft:water", "minecraft:fire"]) if (await passed(x, y, z, b)) return false;
    return true;
  };
  const tried: string[] = [];
  const spots: ReturnPortalSpot[] = [];
  for (const d of offsets) {
    const cx = p.x + d;
    await nether(`forceload add ${p.x} ${p.z - 12} ${cx + 12} ${p.z + 12}`);
    await new Promise((r) => setTimeout(r, 1500));
    const ground = await Promise.all([[0, 0], [-3, -3], [3, -3], [-3, 4], [3, 4]].map(([dx, dz]) => solidAt(cx + dx, p.y - 1, p.z + dz)));
    let lavaUnder = false;
    for (let dy = 2; dy <= 5 && !lavaUnder; dy++) lavaUnder = await passed(cx, p.y - dy, p.z, "minecraft:lava");
    let lavaWay = 0;
    for (let i = 1; i <= 10; i++) {
      const x = p.x + Math.round((d * i) / 11);
      let lava = false;
      for (let dy = 0; dy <= 6 && !lava; dy += 2) lava = await passed(x, p.y - dy, p.z, "minecraft:lava");
      if (lava) lavaWay++;
    }
    const spot = { offset: d, ground: ground.filter(Boolean).length, lavaUnder, lavaWay };
    spots.push(spot);
    tried.push(`${d}: ground ${spot.ground}/5, lava under ${lavaUnder}, lava on the way ${lavaWay}/10`);
    if (spotPasses(spot)) break;
  }
  const { offset: d, chosen } = bestReturnPortalOffset(spots);
  trace("return_portal", { offset: d, chosen, tried });
  const x = p.x + d;
  const cmds = [
    `fill ${x - 3} ${p.y - 1} ${p.z - 3} ${x + 3} ${p.y - 1} ${p.z + 4} minecraft:obsidian`,
    `fill ${x - 3} ${p.y} ${p.z - 3} ${x + 3} ${p.y + 5} ${p.z + 4} minecraft:air`,
    `fill ${x} ${p.y} ${p.z - 1} ${x} ${p.y + 4} ${p.z + 2} minecraft:obsidian`,
    `fill ${x} ${p.y + 1} ${p.z} ${x} ${p.y + 3} ${p.z + 1} minecraft:nether_portal[axis=z]`
  ];
  for (const c of cmds) await nether(c);
  return { x, y: p.y + 1, z: p.z };
}

/**
 * The fortress arena's start (5u, src/eval/arena): the ground reset (ground.ts), the bot at the
 * arena's fixed start with the respawn anchor beside it, and for a drill the drill's seals laid and
 * the bot put at the drill's place (a death there wakes it at the start). Protected while it is put
 * there, as a Nether start is; the drill's mobs, its fire and its health come at the run's beginning
 * (ArenaRun.begin), after the agent started.
 */
async function startInArena(
  bot: Bot,
  cmd: (command: string) => Promise<string>,
  quiet: (command: string) => Promise<string>,
  spec: ArenaSpec,
  trace: (type: string, data?: Record<string, unknown>) => void
): Promise<void> {
  const name = bot.username;
  const place = placeOf(groundOf(spec));
  const drill = spec.drill ? DRILLS[spec.drill] : null;
  const spawners = drill ? drill.spawners : LEVELS[spec.level ?? "easy"].spawners;
  // The reset's hundreds of commands (thousands when the master copy is built) not each in the trace.
  trace("arena_reset", { ...(await resetArena(quiet, place, spawners)) });
  await cmd(`effect give ${name} minecraft:resistance 600 4 true`);
  await cmd(`effect give ${name} minecraft:fire_resistance 600 0 true`);
  try {
    const start = toWorld(ARENA_START, place);
    const moved = nextForcedMove(bot, 20000);
    await cmd(`execute in minecraft:the_nether run tp ${name} ${start.x + 0.5} ${start.y} ${start.z + 0.5}`);
    if (!(await moved)) throw new Error(`the arena's start ${start.x},${start.y},${start.z}: no teleport arrived`);
    await loadChunks(bot);
    await entitiesSettled(bot);
    // What came while the bot arrived (the game's own spawning on the natural ground).
    const killedOnArrival = await sweepEntities(cmd, place);
    if (!(await anchorSpawnInNether(bot, cmd))) throw new Error(`the arena's start ${start.x},${start.y},${start.z}: no cell beside it for the respawn anchor`);
    await sleep(300);
    const anchor = anchorNear(bot, 3) ?? undefined;
    let at = start;
    if (drill) {
      await layDrill(cmd, drill, place);
      at = toWorld(drill.bot, place);
      const there = nextForcedMove(bot, 20000);
      await cmd(`execute in minecraft:the_nether run tp ${name} ${at.x + 0.5} ${at.y} ${at.z + 0.5} ${drill.yaw} 0`);
      if (!(await there)) throw new Error(`the drill's place ${at.x},${at.y},${at.z}: no teleport arrived`);
      await loadChunks(bot);
      await entitiesSettled(bot);
      await sweepEntities(cmd, place);
    }
    trace("arena_start", { ground: place.ground, level: spec.level ?? null, drill: drill?.name ?? null, start: [start.x, start.y, start.z], anchor: anchor ? [anchor.x, anchor.y, anchor.z] : null, at: [at.x, at.y, at.z], killedOnArrival });
  } finally {
    await cmd(`effect clear ${name} minecraft:resistance`);
    await cmd(`effect clear ${name} minecraft:fire_resistance`);
  }
}

/**
 * The water arena's start (6d, src/eval/arena/water.ts): the lake laid (and so reset) by command, the
 * bot's spawn point on the west shore behind its rock, the bot at the drill's place facing its way,
 * protected while it is put there; the drill's drowned come at the run's beginning (WaterArenaRun).
 */
async function startInWaterArena(
  bot: Bot,
  cmd: (command: string) => Promise<string>,
  quiet: (command: string) => Promise<string>,
  spec: WaterArenaSpec,
  trace: (type: string, data?: Record<string, unknown>) => void
): Promise<Vec3Like> {
  const name = bot.username;
  const drill = WATER_DRILLS[spec.drill];
  await cmd(`effect give ${name} minecraft:resistance 600 4 true`);
  await cmd(`effect give ${name} minecraft:water_breathing 600 0 true`);
  try {
    // Over the lake first, so its chunks are the bot's too while they are laid.
    const spawn = toWaterWorld(WATER_SPAWN);
    const over = nextForcedMove(bot, 20000);
    await cmd(`execute in minecraft:overworld run tp ${name} ${spawn.x + 0.5} ${spawn.y + 40} ${spawn.z + 0.5}`);
    if (!(await over)) throw new Error("the water arena: no teleport arrived");
    await cmd(`effect give ${name} minecraft:slow_falling 600 0 true`);
    trace("arena_reset", { ground: "water", ...(await layWaterArena(quiet)) });
    const home = nextForcedMove(bot, 20000);
    await cmd(`execute in minecraft:overworld run tp ${name} ${spawn.x + 0.5} ${spawn.y} ${spawn.z + 0.5}`);
    await home;
    await cmd(`effect clear ${name} minecraft:slow_falling`);
    noteSpawnPointSet(bot, await cmd(`spawnpoint ${name} ${spawn.x} ${spawn.y} ${spawn.z}`), "the arena's shore");
    await loadChunks(bot);
    const at = toWaterWorld(drill.bot);
    const there = nextForcedMove(bot, 20000);
    await cmd(`execute in minecraft:overworld run tp ${name} ${at.x + 0.5} ${at.y} ${at.z + 0.5} ${drill.yaw} 0`);
    if (!(await there)) throw new Error(`the drill's place ${at.x},${at.y},${at.z}: no teleport arrived`);
    await loadChunks(bot);
    await entitiesSettled(bot);
    const killed = await sweepWater(cmd);
    trace("arena_start", { ground: "water", drill: drill.name, spawn: [spawn.x, spawn.y, spawn.z], at: [at.x, at.y, at.z], time: drill.time, killedOnArrival: killed });
    return at;
  } finally {
    await cmd(`effect clear ${name} minecraft:resistance`);
    await cmd(`effect clear ${name} minecraft:water_breathing`);
  }
}

/**
 * 11u (--resume): the bot as the run it goes on with left it, from the server's player data: its inventory,
 * effects, place, dimension, health and spawn point. Nothing cleared, moved, given or set (no time, weather or
 * spawn point, none of the scenario's commands); only the watchers the scenario's start would put on.
 */
async function resumeAsItIs(bot: Bot, setup: ScenarioSetup | undefined, trace: (type: string, data?: Record<string, unknown>) => void): Promise<Vec3Like> {
  if (setup?.end) {
    watchDragon(bot, trace);
    watchEndermen(bot, trace);
  }
  watchHits(bot, trace);
  // Let the inventory and the position reach the client.
  await sleep(1500);
  const p = bot.entity.position.floored();
  trace("setup_resumed", { at: { x: p.x, y: p.y, z: p.z }, dimension: normalizeDimension(bot.game?.dimension), health: bot.health, food: bot.food });
  return { x: p.x, y: p.y, z: p.z };
}

/**
 * fw1: the start of a whole run in a world made for it (Scenario.freshWorld). The bot is where the game put
 * a new player, the world's spawn, with what a new player has, at the world's own time and weather. Nothing
 * is sent to the server: no gamemode, no clear, no teleport, no time, weather, effect or spawn point. What
 * stays is what only listens (the event loop's holds, each hit's source) and the wait for the chunks.
 */
export async function joinAsPlayer(bot: Bot, trace: (type: string, data?: Record<string, unknown>) => void): Promise<Vec3Like> {
  traceLoopLag(bot, trace);
  watchHits(bot, trace);
  await loadChunks(bot);
  await sleep(1500);
  const p = bot.entity.position.floored();
  trace("joined_as_player", { x: p.x, y: p.y, z: p.z, dimension: normalizeDimension(bot.game?.dimension), timeOfDay: bot.time?.timeOfDay ?? null });
  return { x: p.x, y: p.y, z: p.z };
}

export async function prepareBot(
  bot: Bot,
  rcon: RconClient,
  setup: ScenarioSetup | undefined,
  requestedOrigin: { x: number; z: number } | undefined,
  trace: (type: string, data?: Record<string, unknown>) => void,
  options: { resume?: boolean } = {}
): Promise<Vec3Like> {
  dragonWatchers.get(bot)?.();
  dragonWatchers.delete(bot);
  endermanWatchers.get(bot)?.();
  endermanWatchers.delete(bot);
  stopHits(bot);
  // The bot's event loop held up: a line for each hold over 200 ms and what ran (4o).
  traceLoopLag(bot, trace);
  const name = bot.username;
  const cmd = async (command: string): Promise<string> => {
    const out = await rcon.send(command);
    trace("rcon", { command, out });
    return out;
  };

  await ensureAlive(bot);
  await cmd(`gamemode survival ${name}`);
  if (options.resume) return resumeAsItIs(bot, setup, trace);
  await cmd(`clear ${name}`);
  await cmd(`effect clear ${name}`);

  /** The scenario's items and commands (what is worn), once: at the end, or where a start wants them before it sets the bot down. */
  let kitGiven = false;
  const giveKit = async (): Promise<void> => {
    if (kitGiven) return;
    kitGiven = true;
    for (const { item, count } of setup?.give ?? []) {
      await cmd(`give ${name} ${item} ${count}`);
    }
    for (const command of setup?.commands ?? []) {
      await cmd(command.replaceAll("{bot}", name));
    }
  };

  let { x, z } = requestedOrigin ?? randomOrigin();
  /** Further spots to try if spreadplayers refuses the first (all water, say). */
  let alternatives: Array<{ x: number; z: number }> = [];
  if (setup?.end) {
    await startInEnd(bot, cmd, setup.end, trace);
    watchDragon(bot, trace);
    watchEndermen(bot, trace);
    // Each hit's source and the clouds about (4o, E).
    watchHits(bot, trace);
  } else if (setup?.arena) {
    // The fortress arena (5u): its ground reset, the bot at its start (a drill's place for a drill).
    await startInArena(bot, cmd, (c) => rcon.send(c), setup.arena, trace);
    watchHits(bot, trace);
  } else if (setup?.waterArena) {
    // The water arena (6d): the lake laid, the bot at the drill's place, its spawn on the west shore.
    await startInWaterArena(bot, cmd, (c) => rcon.send(c), setup.waterArena, trace);
    watchHits(bot, trace);
  } else if (setup?.deepDark) {
    // mode4b (docs/phases/mode4.md): the kit before the bot is set down. A piece of armour put on by command is heard
    // by a sculk sensor as one a player puts on is (measured: a helmet set 4 blocks from a sensor clicked it and the
    // shrieker beside it warned; a teleport, a give and an effect did not), so a stand with a sensor in hearing began
    // each run with one of the four warnings gone, 2 s in, before the agent had done anything.
    await giveKit();
    // mode1: by a real ancient city (the server's locate from the origin), at its depth; a warden beside it for a fight.
    setupMarks.set(bot, await startInDeepDark(bot, cmd, setup.deepDark, { x, z }, trace, { moved: (ms) => nextForcedMove(bot, ms), loaded: () => loadChunks(bot), sleep, ask: (c) => rcon.send(c) }));
    watchHits(bot, trace);
  } else if (setup?.nether) {
    // A requested origin is in overworld coordinates, an eighth of them in the Nether. A random one is
    // drawn on the Nether's own grid of the same size: dividing the overworld draw by 8 left a few
    // hundred spots, and runs landed on fortresses where earlier runs' armour still lay.
    const centre = requestedOrigin ? { x: Math.round(requestedOrigin.x / 8), z: Math.round(requestedOrigin.z / 8) } : randomOrigin();
    const nether = setup.nether;
    await withNetherRedraws(centre, !requestedOrigin, (c) => startInNether(bot, cmd, nether, c, trace), trace, randomOrigin, nether.nearBiome?.draws ?? NETHER_START_DRAWS);
    // Each hit's source, the shield, the fire and the reaction then (5l: the 5j review runs had none in the Nether).
    watchHits(bot, trace);
  } else if (setup?.strongholdDistance || setup?.portalRoom) {
    const out = setup.strongholdUnderOcean ? "" : await cmd(`execute in minecraft:overworld positioned ${x} 64 ${z} run locate structure minecraft:stronghold`);
    const found = setup.strongholdUnderOcean ? await findOceanStronghold(cmd, trace, { shore: setup.strongholdUnderOcean === "far" ? "far" : "any" }) : parseLocate(out);
    if (!found) throw new Error(`could not locate a stronghold near ${x},${z}: ${out}`);
    if (setup.strongholdDistance) {
      const [min, max] = setup.strongholdDistance;
      // Several directions, in case the first lands in an ocean.
      const spots = Array.from({ length: 6 }, () => {
        const distance = min + Math.random() * (max - min);
        const angle = Math.random() * 2 * Math.PI;
        return { x: Math.round(found.x + Math.cos(angle) * distance), z: Math.round(found.z + Math.sin(angle) * distance) };
      });
      const near = (found as { startNear?: { x: number; z: number } }).startNear;
      if (near) spots.unshift(near);
      ({ x, z } = spots[0]);
      alternatives = spots.slice(1);
      trace("stronghold", { ...found, start: { x, z }, distance: Math.round(Math.hypot(x - found.x, z - found.z)) });
    } else {
      ({ x, z } = found);
      trace("stronghold", { ...found });
    }
  } else if (setup?.village) {
    // 6h: by a real village (the fletcher's arrows): its centre located, the start a walk away from it.
    const structure = setup.village.structure ?? "minecraft:village_plains";
    const out = await cmd(`execute in minecraft:overworld positioned ${x} 64 ${z} run locate structure ${structure}`);
    const found = parseLocate(out);
    if (!found) throw new Error(`could not locate ${structure} near ${x},${z}: ${out}`);
    const [min, max] = setup.village.distance;
    const spots = Array.from({ length: 6 }, () => {
      const distance = min + Math.random() * (max - min);
      const angle = Math.random() * 2 * Math.PI;
      return { x: Math.round(found.x + Math.cos(angle) * distance), z: Math.round(found.z + Math.sin(angle) * distance) };
    });
    ({ x, z } = spots[0]);
    alternatives = spots.slice(1);
    trace("village", { structure, ...found, start: { x, z }, distance: Math.round(Math.hypot(x - found.x, z - found.z)) });
  } else if (setup?.worldSpawn) {
    // The server tells every client where the world spawn is (the compass target).
    ({ x, z } = { x: Math.floor(bot.spawnPoint.x), z: Math.floor(bot.spawnPoint.z) });
    trace("world_spawn", { x, y: bot.spawnPoint.y, z });
  } else if (setup?.biome) {
    const out = await cmd(`execute in minecraft:overworld positioned ${x} 64 ${z} run locate biome ${setup.biome}`);
    const found = parseLocate(out);
    if (!found) {
      throw new Error(`could not locate biome ${setup.biome} near ${x},${z}: ${out}`);
    }
    ({ x, z } = found);
  } else if (!requestedOrigin) {
    // A random start in an ocean (z1m-s2, z1 before it: "could not spread") is no run: other cells then.
    alternatives = Array.from({ length: 5 }, () => randomOrigin());
  }

  if (!setup?.nether && !setup?.end && !setup?.arena && !setup?.waterArena && !setup?.deepDark) {
    // 6a: each hit's source in every start, the overworld's too (trace only; r1 R187's stair death
    // had none: who hit the bot from where was not in its trace).
    watchHits(bot, trace);
    // spreadplayers loads the target chunks itself and refuses water and lava.
    let spreadOutput = "";
    let teleported = false;
    for (const spot of [{ x, z }, ...alternatives]) {
      for (const range of SPREAD_RANGES) {
        const moved = nextForcedMove(bot, 20000);
        spreadOutput = await cmd(`execute in minecraft:overworld run spreadplayers ${spot.x} ${spot.z} 0 ${range} false ${name}`);
        if (spreadOutput.startsWith("Spread ")) {
          teleported = await moved;
          break;
        }
      }
      // z1z-s7: spreadplayers stood the bot on something in the open ocean (no land within 160; it swam 23 min and a
      // drowned killed it). A random start is a new player's, whom the game spawns on land: the next cell then.
      if (teleported && alternatives.length > 0 && spot !== alternatives[alternatives.length - 1]) {
        await loadChunks(bot);
        const here = bot.entity.position;
        const land = landShareAround((p) => bot.blockAt(p), { x: here.x, z: here.z });
        if (land.columns >= 20 && land.share < MIN_LAND_SHARE) {
          trace("start_redrawn", { at: { x: Math.floor(here.x), y: Math.floor(here.y), z: Math.floor(here.z) }, landShare: Math.round(land.share * 100) / 100, columns: land.columns });
          teleported = false;
          continue;
        }
      }
      if (teleported) {
        ({ x, z } = spot);
        break;
      }
    }
    if (!teleported && setup?.portalRoom) {
      // Above an ocean spreadplayers finds no ground, but the portal room is underground anyway:
      // hover high above it, falling slowly, until the chunks have loaded.
      await cmd(`effect give ${name} minecraft:slow_falling 60 0 true`);
      const moved = nextForcedMove(bot, 20000);
      await cmd(`execute in minecraft:overworld run tp ${name} ${x + 0.5} 300 ${z + 0.5}`);
      teleported = await moved;
    }
    if (!teleported) {
      throw new Error(`could not place the bot near ${x},${z}: ${spreadOutput || "no teleport received"}`);
    }
    // A bot that joined in the Nether (the last run ended there) comes back with the teleport; check it did.
    for (let wait = 0; wait < 50 && normalizeDimension(bot.game?.dimension) !== "overworld"; wait++) {
      if (wait === 25) await cmd(`execute in minecraft:overworld run spreadplayers ${x} ${z} 0 ${SPREAD_RANGES[SPREAD_RANGES.length - 1]} false ${name}`);
      await sleep(200);
    }
    if (normalizeDimension(bot.game?.dimension) !== "overworld") {
      throw new Error(`the bot is still in ${normalizeDimension(bot.game?.dimension)} after the teleport to the overworld`);
    }
    // A late respawn can take the bot back after the teleport: check it is where it was sent, once more if not.
    const furthest = SPREAD_RANGES[SPREAD_RANGES.length - 1];
    if (!setup?.portalRoom && !arrivedNear(bot, x, z, furthest)) {
      const again = nextForcedMove(bot, 20000);
      await cmd(`execute in minecraft:overworld run spreadplayers ${x} ${z} 0 ${furthest} false ${name}`);
      await again;
      if (!arrivedNear(bot, x, z, furthest)) throw new Error(`the bot is at ${bot.entity.position.floored()}, not near ${x},${z}, after the teleport`);
    }
    await loadChunks(bot);

    // spreadplayers picks the highest block, which in a forest is a tree top. Drop to the ground below the leaves.
    const dropped = nextForcedMove(bot, 3000);
    await cmd(`execute as ${name} at @s positioned over motion_blocking_no_leaves run tp @s ~ ~ ~`);
    await dropped;
    if (setup?.portalRoom) {
      // 6e, the owner's word (a respawn at the surface, as a player's; not in a cave): the spawn point
      // at the surface over the stronghold, where the way down to the room begins, not in the room.
      await cmd(`execute as ${name} at @s run fill ~ ~ ~ ~ ~1 ~ minecraft:air replace #minecraft:leaves`);
      noteSpawnPointSet(bot, await cmd(`execute as ${name} at @s run spawnpoint @s ~ ~ ~`), "the surface over the stronghold");
      await enterPortalRoom(bot, cmd, trace);
      await cmd(`effect clear ${name} minecraft:slow_falling`);
    }
  }

  await cmd(`time set ${setup?.time ?? "day"}`);
  await cmd("weather clear");
  await cmd(`effect give ${name} minecraft:instant_health 1 10 true`);
  await cmd(`effect give ${name} minecraft:saturation 1 10 true`);
  // A forced spawn point only holds while both of its blocks are free. Under a low canopy the head
  // is inside leaves; the server then drops the spawn point at the first death and the bot respawns
  // at the world spawn, thousands of blocks from its things.
  await cmd(`execute as ${name} at @s run fill ~ ~ ~ ~ ~1 ~ minecraft:air replace #minecraft:leaves`);
  // In the Nether the respawn anchor beside the start already holds the spawn point. In the End
  // there is none (a death respawns in the overworld, as in the game).
  // 6e: the body keeps the spawn cell free and its floor whole (spawnCell.ts), as a player who set it knows where it is.
  // mode1: the deep dark's start has set it at the surface over the stand (deepDarkStart.ts).
  if (!setup?.nether && !setup?.end && !setup?.arena && !setup?.waterArena && !setup?.portalRoom && !setup?.deepDark) noteSpawnPointSet(bot, await cmd(`execute as ${name} at @s run spawnpoint @s ~ ~ ~`), "the start");
  await giveKit();
  if (setup?.returnPortal) {
    const at = await placeReturnPortal(cmd, bot, setup.returnPortal.offsets, trace);
    setupMarks.set(bot, { returnPortal: at });
  }

  // Let the inventory, effects and the final position reach the client.
  await sleep(1500);
  const p = bot.entity.position.floored();
  return { x: p.x, y: p.y, z: p.z };
}
