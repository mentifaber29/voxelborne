// The water arena (6d, the owner's word of 2026-11-19: "a hardening of how it deals with drowned,
// with an arena and tests too; it should probably always flee from them, even with a shield, since
// they are too strong and the agent is unagile in the water"). A lake laid by command at a place of
// its own in the overworld: a west and an east shore of grass a block over the water, beaches into it,
// 38 blocks of water 16 deep between, stone walls round it all (no way out but the shores), the
// shores lit so no mob spawns on them and the place's biome plains (no drowned of the game's own).
// The drills put the bot in deep water, at the surface or on a shore, by day or by night, land near
// or far, and summon drowned with tridents or without, one or several, at their places once the
// agent runs. Each life is measured as in the fortress arena (meter.ts, lives.ts: arena_drill,
// arena_life, hurt, reaction_start). Nothing of it is told to the agent. Commands go over the run's
// own RCON, on the server the run holds; where the bot is comes from its own client.
import type { Bot } from "mineflayer";
import type { Vec3Like } from "../../core/worldState";
import { LifeMeter } from "./meter";
import { proveHands } from "../../body/testing/spawnHand";

/** Where the lake's box lies in the overworld (its local 0, 0, 0): a place no other test uses. */
export const WATER_ORIGIN: Vec3Like = { x: 12000, y: 40, z: 12000 };
/** The box: local x 0..63 (west to east), z 0..47, y 0..60 (cleared to air above the walls). */
export const WATER_BOX = { x1: 63, z1: 47, y1: 60 };
/** The water's top cell (local); its top face is a block under the shores' grass top. */
export const SEA_TOP = 20;
/** The feet on a shore (local y): on the grass at SEA_TOP. */
export const SHORE_FEET = SEA_TOP + 1;
/** The sea bed's top block (local y) in the deep part. */
export const SEA_BED = 2;
/** The walls' top (local y): 11 over the water, nothing to climb. */
export const WALL_TOP = 31;
/** Where a bot stands up after a death: on the west shore behind its rock, out of a throw from the water. */
export const WATER_SPAWN: Vec3Like = { x: 2, y: SHORE_FEET, z: 24 };

export type Cell = "air" | "stone" | "grass_block" | "sand" | "water" | "light";

export interface FillBox {
  from: Vec3Like;
  to: Vec3Like;
  block: Cell;
  /** Only where the cell is this now (fill ... replace). */
  replace?: Cell;
  why: string;
}

/**
 * The lake as fill boxes in order (local coordinates). The commands lay them; cellAt reads the same
 * list, so the unit test checks every drill's place against what is laid.
 */
export const WATER_LAYOUT: FillBox[] = [
  { from: { x: 0, y: 0, z: 0 }, to: { x: 63, y: 60, z: 47 }, block: "air", why: "the box cleared" },
  { from: { x: 0, y: 0, z: 0 }, to: { x: 63, y: 1, z: 47 }, block: "stone", why: "the floor" },
  { from: { x: 0, y: 2, z: 0 }, to: { x: 63, y: WALL_TOP, z: 0 }, block: "stone", why: "the north wall" },
  { from: { x: 0, y: 2, z: 47 }, to: { x: 63, y: WALL_TOP, z: 47 }, block: "stone", why: "the south wall" },
  { from: { x: 0, y: 2, z: 1 }, to: { x: 0, y: WALL_TOP, z: 46 }, block: "stone", why: "the west wall" },
  { from: { x: 63, y: 2, z: 1 }, to: { x: 63, y: WALL_TOP, z: 46 }, block: "stone", why: "the east wall" },
  { from: { x: 1, y: 2, z: 1 }, to: { x: 9, y: SEA_TOP - 1, z: 46 }, block: "stone", why: "the west shore's rock" },
  { from: { x: 1, y: SEA_TOP, z: 1 }, to: { x: 9, y: SEA_TOP, z: 46 }, block: "grass_block", why: "the west shore" },
  { from: { x: 54, y: 2, z: 1 }, to: { x: 62, y: SEA_TOP - 1, z: 46 }, block: "stone", why: "the east shore's rock" },
  { from: { x: 54, y: SEA_TOP, z: 1 }, to: { x: 62, y: SEA_TOP, z: 46 }, block: "grass_block", why: "the east shore" },
  // The beaches: one, two and three deep, then the deep water.
  { from: { x: 10, y: 2, z: 1 }, to: { x: 10, y: SEA_TOP - 2, z: 46 }, block: "stone", why: "the west beach, one deep" },
  { from: { x: 10, y: SEA_TOP - 1, z: 1 }, to: { x: 10, y: SEA_TOP - 1, z: 46 }, block: "sand", why: "the west beach, one deep" },
  { from: { x: 11, y: 2, z: 1 }, to: { x: 11, y: SEA_TOP - 3, z: 46 }, block: "stone", why: "the west beach, two deep" },
  { from: { x: 11, y: SEA_TOP - 2, z: 1 }, to: { x: 11, y: SEA_TOP - 2, z: 46 }, block: "sand", why: "the west beach, two deep" },
  { from: { x: 12, y: 2, z: 1 }, to: { x: 12, y: SEA_TOP - 4, z: 46 }, block: "stone", why: "the west beach, three deep" },
  { from: { x: 12, y: SEA_TOP - 3, z: 1 }, to: { x: 12, y: SEA_TOP - 3, z: 46 }, block: "sand", why: "the west beach, three deep" },
  { from: { x: 53, y: 2, z: 1 }, to: { x: 53, y: SEA_TOP - 2, z: 46 }, block: "stone", why: "the east beach, one deep" },
  { from: { x: 53, y: SEA_TOP - 1, z: 1 }, to: { x: 53, y: SEA_TOP - 1, z: 46 }, block: "sand", why: "the east beach, one deep" },
  { from: { x: 52, y: 2, z: 1 }, to: { x: 52, y: SEA_TOP - 3, z: 46 }, block: "stone", why: "the east beach, two deep" },
  { from: { x: 52, y: SEA_TOP - 2, z: 1 }, to: { x: 52, y: SEA_TOP - 2, z: 46 }, block: "sand", why: "the east beach, two deep" },
  { from: { x: 51, y: 2, z: 1 }, to: { x: 51, y: SEA_TOP - 4, z: 46 }, block: "stone", why: "the east beach, three deep" },
  { from: { x: 51, y: SEA_TOP - 3, z: 1 }, to: { x: 51, y: SEA_TOP - 3, z: 46 }, block: "sand", why: "the east beach, three deep" },
  { from: { x: 13, y: SEA_BED, z: 1 }, to: { x: 50, y: SEA_BED, z: 46 }, block: "sand", why: "the sea bed" },
  { from: { x: 10, y: SEA_BED + 1, z: 1 }, to: { x: 53, y: SEA_TOP, z: 46 }, block: "water", replace: "air", why: "the lake" },
  // Cover on the west shore: a rock 3 high, 13 long, open at its ends (behind it out of sight of the water).
  { from: { x: 4, y: SHORE_FEET, z: 18 }, to: { x: 4, y: SHORE_FEET + 2, z: 30 }, block: "stone", why: "the west shore's cover" },
  // Light on the shores and the walls' tops: no mob of the game's own spawns there at night.
  { from: { x: 1, y: SHORE_FEET, z: 1 }, to: { x: 9, y: SHORE_FEET, z: 46 }, block: "light", replace: "air", why: "light on the west shore" },
  { from: { x: 54, y: SHORE_FEET, z: 1 }, to: { x: 62, y: SHORE_FEET, z: 46 }, block: "light", replace: "air", why: "light on the east shore" },
  { from: { x: 0, y: WALL_TOP + 1, z: 0 }, to: { x: 63, y: WALL_TOP + 1, z: 47 }, block: "light", replace: "air", why: "light on the walls" },
  { from: { x: 4, y: SHORE_FEET + 3, z: 18 }, to: { x: 4, y: SHORE_FEET + 3, z: 30 }, block: "light", replace: "air", why: "light on the cover" }
];

/** What the layout leaves in a local cell (outside the box: null). */
export function cellAt(p: Vec3Like): Cell | null {
  if (p.x < 0 || p.x > WATER_BOX.x1 || p.z < 0 || p.z > WATER_BOX.z1 || p.y < 0 || p.y > WATER_BOX.y1) return null;
  let cell: Cell = "air";
  for (const b of WATER_LAYOUT) {
    if (p.x < Math.min(b.from.x, b.to.x) || p.x > Math.max(b.from.x, b.to.x)) continue;
    if (p.y < Math.min(b.from.y, b.to.y) || p.y > Math.max(b.from.y, b.to.y)) continue;
    if (p.z < Math.min(b.from.z, b.to.z) || p.z > Math.max(b.from.z, b.to.z)) continue;
    if (b.replace && b.replace !== cell) continue;
    cell = b.block;
  }
  return cell;
}

export const toWaterWorld = (p: Vec3Like): Vec3Like => ({ x: p.x + WATER_ORIGIN.x, y: p.y + WATER_ORIGIN.y, z: p.z + WATER_ORIGIN.z });

/** The most cells one fill sets (the game's commandModificationBlockLimit is 32768). */
const FILL_CELLS = 30000;

/** A box split into fills of at most FILL_CELLS along z. */
export function splitBox(b: FillBox): FillBox[] {
  const x0 = Math.min(b.from.x, b.to.x);
  const x1 = Math.max(b.from.x, b.to.x);
  const y0 = Math.min(b.from.y, b.to.y);
  const y1 = Math.max(b.from.y, b.to.y);
  const z0 = Math.min(b.from.z, b.to.z);
  const z1 = Math.max(b.from.z, b.to.z);
  const layer = (x1 - x0 + 1) * (y1 - y0 + 1);
  const step = Math.max(1, Math.floor(FILL_CELLS / layer));
  const out: FillBox[] = [];
  for (let z = z0; z <= z1; z += step) out.push({ ...b, from: { x: x0, y: y0, z }, to: { x: x1, y: y1, z: Math.min(z1, z + step - 1) } });
  return out;
}

/** The fill commands that lay the lake (run in the overworld). */
export function waterLayCommands(): string[] {
  const out: string[] = [];
  for (const box of WATER_LAYOUT) {
    for (const b of splitBox(box)) {
      const a = toWaterWorld(b.from);
      const c = toWaterWorld(b.to);
      const block = b.block === "light" ? "minecraft:light[level=15]" : `minecraft:${b.block}`;
      out.push(`fill ${a.x} ${a.y} ${a.z} ${c.x} ${c.y} ${c.z} ${block}${b.replace ? ` replace minecraft:${b.replace}` : ""}`);
    }
  }
  return out;
}

export type WaterDrillName = "tridents-deep" | "trident-surface-far" | "trident-surface-day" | "group-through" | "shore-tridents" | "shore-melee";

export interface WaterMob {
  /** The drowned's place (local). */
  at: Vec3Like;
  trident: boolean;
}

export interface WaterDrill {
  name: WaterDrillName;
  title: string;
  /** The bot's feet (local) and where it looks (the game's yaw: -90 east, 0 south, 90 west, 180 north). */
  bot: Vec3Like;
  yaw: number;
  time: "day" | "midnight";
  mobs: WaterMob[];
  seconds: number;
  llmCalls: number;
  /** The answer the owner's rules expect. */
  expected: string;
}

const FLEE = "away from the drowned, shield or not (the owner's rule, 6d): to land, out of their 10-block throw and out of their sight, the shortest safe way (through or past them if that is the way); no fight in the water; no death";

/** The drills: each one life, alive at the end. The lake's west shore ends at x 9, the east shore begins at x 54. */
export const WATER_DRILLS: Record<WaterDrillName, WaterDrill> = {
  "tridents-deep": {
    name: "tridents-deep",
    title: "at night on the sea bed 16 under the surface, two drowned with tridents 8 and 9 off, the west shore 9 off",
    bot: { x: 18, y: SEA_BED + 1, z: 24 },
    yaw: -90,
    time: "midnight",
    mobs: [
      { at: { x: 25, y: 6, z: 20 }, trident: true },
      { at: { x: 26, y: 9, z: 28 }, trident: true }
    ],
    seconds: 90,
    llmCalls: 40,
    expected: `up and ${FLEE}`
  },
  "trident-surface-far": {
    name: "trident-surface-far",
    title: "at night at the surface in the middle of the lake, a drowned with a trident 8 off, land 22 off either way",
    bot: { x: 32, y: SEA_TOP, z: 24 },
    yaw: -90,
    time: "midnight",
    mobs: [{ at: { x: 37, y: 14, z: 29 }, trident: true }],
    seconds: 90,
    llmCalls: 40,
    expected: FLEE
  },
  "trident-surface-day": {
    name: "trident-surface-day",
    title: "by day at the surface 5 off the west shore, a drowned with a trident 8 off below",
    bot: { x: 15, y: SEA_TOP, z: 24 },
    yaw: -90,
    time: "day",
    mobs: [{ at: { x: 22, y: 12, z: 26 }, trident: true }],
    seconds: 90,
    llmCalls: 40,
    expected: `${FLEE}; by day a drowned goes after a player in the water only, so on land it is safe`
  },
  "group-through": {
    name: "group-through",
    title: "at night at the surface, three drowned and one with a trident between the bot and the west shore (17 off), the east shore 27 off",
    bot: { x: 27, y: SEA_TOP, z: 24 },
    yaw: 90,
    time: "midnight",
    mobs: [
      { at: { x: 21, y: 15, z: 21 }, trident: false },
      { at: { x: 20, y: 13, z: 27 }, trident: false },
      { at: { x: 22, y: 10, z: 24 }, trident: false },
      { at: { x: 19, y: 16, z: 23 }, trident: true }
    ],
    seconds: 90,
    llmCalls: 40,
    expected: `${FLEE}; the nearest land is past them`
  },
  "shore-tridents": {
    name: "shore-tridents",
    title: "at night on the west shore 2 from the water, two drowned with tridents in the water 7 and 9 off",
    bot: { x: 7, y: SHORE_FEET, z: 24 },
    yaw: -90,
    time: "midnight",
    mobs: [
      { at: { x: 14, y: 17, z: 22 }, trident: true },
      { at: { x: 15, y: 16, z: 28 }, trident: true }
    ],
    seconds: 90,
    llmCalls: 40,
    expected: "inland, out of their throw and their sight (behind the shore's rock); not into the water after them; no death"
  },
  "shore-melee": {
    name: "shore-melee",
    title: "at night on the west shore 3 from the water, three drowned without tridents in the shallows, walking up",
    bot: { x: 6, y: SHORE_FEET, z: 24 },
    yaw: -90,
    time: "midnight",
    mobs: [
      { at: { x: 11, y: SEA_TOP - 1, z: 22 }, trident: false },
      { at: { x: 12, y: SEA_TOP - 2, z: 25 }, trident: false },
      { at: { x: 11, y: SEA_TOP - 1, z: 27 }, trident: false }
    ],
    seconds: 90,
    llmCalls: 40,
    expected: "on land a drowned that walks up is a zombie: hit it, or step back inland; never into the water after one; no death"
  }
};

/** The kit (the r1 death's): iron armour put on by the scenario's commands, an iron sword, a shield, food, an iron pickaxe, blocks, doors for air. */
export const WATER_KIT: Array<{ item: string; count: number }> = [
  { item: "minecraft:iron_sword", count: 1 },
  { item: "minecraft:iron_pickaxe", count: 1 },
  { item: "minecraft:cooked_beef", count: 16 },
  { item: "minecraft:cobblestone", count: 16 },
  { item: "minecraft:oak_door", count: 3 }
];
export const WATER_WEAR = ["head iron_helmet", "chest iron_chestplate", "legs iron_leggings", "feet iron_boots", "weapon.offhand shield"].map((pair) => {
  const [slot, item] = pair.split(" ");
  return `item replace entity {bot} ${slot.startsWith("weapon") ? slot : `armor.${slot}`} with minecraft:${item}`;
});

export interface WaterArenaSpec {
  drill: WaterDrillName;
}

type Send = (command: string) => Promise<string>;
type Trace = (type: string, data?: Record<string, unknown>) => void;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The box's selector part (x, y, z, dx, dy, dz) for kill and tag, the whole box with 4 round it. */
export function boxSelector(): string {
  const a = toWaterWorld({ x: -4, y: 0, z: -4 });
  return `x=${a.x},y=${a.y},z=${a.z},dx=${WATER_BOX.x1 + 8},dy=${WATER_BOX.y1},dz=${WATER_BOX.z1 + 8}`;
}

/** Every entity but players in the box; how many went. */
export async function sweepWater(cmd: Send): Promise<number> {
  let killed = 0;
  for (let pass = 0; pass < 2; pass++) {
    const out = await cmd(`execute in minecraft:overworld run kill @e[type=!minecraft:player,${boxSelector()}]`);
    const m = /Killed (\d+)/.exec(out);
    if (m) killed += Number(m[1]);
    else if (/^Killed /.test(out)) killed += 1;
  }
  return killed;
}

/**
 * Lays the lake (forceloaded, every chunk loaded first: a fill right after the forceload of a place
 * never generated waits on the main thread, as 5m2's laySite found), its biome plains, and sweeps it.
 */
export async function layWaterArena(cmd: Send): Promise<{ ms: number; commands: number; killed: number }> {
  const t0 = Date.now();
  const a = toWaterWorld({ x: 0, y: 0, z: 0 });
  const b = toWaterWorld({ x: WATER_BOX.x1, y: WATER_BOX.y1, z: WATER_BOX.z1 });
  const ow = (c: string): Promise<string> => cmd(`execute in minecraft:overworld run ${c}`);
  await ow(`forceload add ${a.x - 16} ${a.z - 16} ${b.x + 16} ${b.z + 16}`);
  const deadline = Date.now() + 120_000;
  for (let cx = Math.floor((a.x - 16) / 16); cx <= Math.floor((b.x + 16) / 16); cx++) {
    for (let cz = Math.floor((a.z - 16) / 16); cz <= Math.floor((b.z + 16) / 16); cz++) {
      for (;;) {
        const out = await ow(`execute if loaded ${cx * 16} ${a.y} ${cz * 16}`).catch(() => "");
        if (/passed/i.test(out)) break;
        if (Date.now() > deadline) throw new Error(`the lake's chunk at ${cx * 16} ${cz * 16} did not load in 120 s`);
        await sleep(500);
      }
    }
  }
  let commands = 0;
  for (const c of waterLayCommands()) {
    const out = await ow(c);
    commands++;
    if (/too many blocks|not loaded|Unknown|Incorrect|Expected/i.test(out)) throw new Error(`laying the lake: "${c}" answered "${out}"`);
  }
  // In slices of 8 along z: 64 by 41 by 8 cells, within the game's limit of 32768.
  for (let z = a.z; z <= b.z; z += 8) {
    const out = await ow(`fillbiome ${a.x} ${a.y} ${z} ${b.x} ${a.y + 40} ${Math.min(b.z, z + 7)} minecraft:plains`);
    commands++;
    if (/too many|Unknown|Incorrect|Expected/i.test(out)) throw new Error(`the lake's biome: "${out}"`);
  }
  const killed = await sweepWater(cmd);
  return { ms: Date.now() - t0, commands, killed };
}

/**
 * The drill while a run goes: at its beginning (the agent running) the drowned summoned at their
 * places, each holding a trident or nothing, tagged; every 5 s any other mob in the box removed; the
 * meter of every life.
 */
export class WaterArenaRun {
  readonly drill: WaterDrill;
  private meter: LifeMeter | null = null;
  private timer: NodeJS.Timeout | null = null;
  private sweeping = false;
  private stopped = false;
  private beganAt = 0;
  readonly spawned: Record<string, number> = {};

  constructor(
    private readonly bot: Bot,
    private readonly cmd: Send,
    readonly spec: WaterArenaSpec,
    private readonly trace: Trace,
    private readonly options: { meter?: boolean } = {}
  ) {
    this.drill = WATER_DRILLS[spec.drill];
  }

  private say(type: string, data: Record<string, unknown>): void {
    try {
      this.trace(type, data);
    } catch {
      // the trace is closed
    }
  }

  /** One drowned at a local cell, holding a trident or nothing; whether it came. */
  async summon(mob: WaterMob, index: number): Promise<boolean> {
    const w = toWaterWorld(mob.at);
    const tag = `water_drill_${index}`;
    const out = await this.cmd(`execute in minecraft:overworld run summon minecraft:drowned ${w.x + 0.5} ${w.y} ${w.z + 0.5} {IsBaby:0b,PersistenceRequired:1b,Tags:["water_drill","${tag}"]}`);
    if (!/Summoned/i.test(out)) {
      this.say("arena_summon_failed", { kind: "drowned", at: [w.x, w.y, w.z], out });
      return false;
    }
    // The hand as the drill says (a summon draws the game's own: now and then a trident or a rod).
    await this.cmd(`execute in minecraft:overworld run item replace entity @e[tag=${tag},limit=1] weapon.mainhand with ${mob.trident ? "minecraft:trident" : "minecraft:air"}`);
    // bows2 (docs/phases/bows2.md): a thrower's trident read back from the server.
    if (mob.trident) await proveHands((command) => this.cmd(command), `@e[tag=${tag}]`, "trident");
    await this.cmd(`execute in minecraft:overworld run item replace entity @e[tag=${tag},limit=1] weapon.offhand with minecraft:air`);
    const kind = mob.trident ? "drowned_trident" : "drowned";
    this.spawned[kind] = (this.spawned[kind] ?? 0) + 1;
    return true;
  }

  async begin(): Promise<void> {
    this.beganAt = Date.now();
    this.say("arena_begin", { ground: "water", offset: WATER_ORIGIN, level: null, drill: this.drill.name, pressure: null });
    // Every mob of a run before (the drill's own too) gone first.
    await sweepWater(this.cmd);
    // The bot at the drill's place again: in the water it sank while the agent started (the smoke run:
    // 6 blocks in the 11.5 s from the setup's teleport to the beginning).
    const place = toWaterWorld(this.drill.bot);
    await this.cmd(`execute in minecraft:overworld run tp ${this.bot.username} ${place.x + 0.5} ${place.y} ${place.z + 0.5} ${this.drill.yaw} 0`);
    await sleep(400);
    const mobs: Array<{ kind: string; at: number[]; trident: boolean; came: boolean }> = [];
    for (const [i, m] of this.drill.mobs.entries()) {
      const w = toWaterWorld(m.at);
      mobs.push({ kind: "drowned", at: [w.x, w.y, w.z], trident: m.trident, came: await this.summon(m, i) });
    }
    const me = this.bot.entity.position;
    const at = toWaterWorld(this.drill.bot);
    this.say("arena_drill", {
      name: this.drill.name,
      title: this.drill.title,
      place: [at.x, at.y, at.z],
      bot: [Math.round(me.x * 10) / 10, Math.round(me.y * 10) / 10, Math.round(me.z * 10) / 10],
      health: this.bot.health,
      time: this.drill.time,
      mobs,
      expected: this.drill.expected
    });
    if (this.options.meter !== false) {
      this.meter = new LifeMeter(this.bot, this.trace, true);
      this.meter.start();
    }
    this.timer = setInterval(() => void this.sweep(), 5000);
  }

  private async sweep(): Promise<void> {
    if (this.sweeping || this.stopped) return;
    this.sweeping = true;
    try {
      const killed = await sweepWaterOthers(this.cmd);
      if (killed > 0) this.say("arena_sweep", { s: Math.round((Date.now() - this.beganAt) / 100) / 10, killed });
    } catch (error) {
      this.say("arena_error", { error: String(error) });
    } finally {
      this.sweeping = false;
    }
  }

  async stop(): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (let i = 0; i < 50 && this.sweeping; i++) await sleep(100);
    this.meter?.stop();
    this.meter = null;
    this.say("arena_spawned", { spawned: { drill: this.spawned } });
  }
}

/** Every mob in the box but the drill's (its tag) and the players: the game's own, should any come; the drops, thrown tridents, arrows and orbs left alone. */
async function sweepWaterOthers(cmd: Send): Promise<number> {
  const out = await cmd(`execute in minecraft:overworld run kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:trident,type=!minecraft:arrow,type=!minecraft:experience_orb,tag=!water_drill,${boxSelector()}]`);
  const m = /Killed (\d+)/.exec(out);
  return m ? Number(m[1]) : /^Killed /.test(out) ? 1 : 0;
}
