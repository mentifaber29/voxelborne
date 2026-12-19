// Round 10l on the server (docs/phases/10l.md): the owner's words of 2026-11-25 watching z10a-s5. The same file runs on
// the line (969162a) and on the fix: it reads only what both have (mc.pearlHunt, the reflexes, the room advisor, the
// bot's events) and prints a RESULT line per case and rep; ROAM10L_ASSERT=0 for the line (it reports, asserts nothing).
// Cases (ROAM10L: a comma list; all by default; ROAM10L_REPS reps, default 1):
//  - pickup: a forest box in the Nether's sky, the inventory full (36 of 36, no pearl stack), the model's room answer
//    failing (aborted, or the task's cap), a calm enderman at 1 health 8 off, a sword of Looting III: mc.pearlHunt;
//    whether the pearl that dropped was picked up.
//  - pickup-end (10l2): as pickup, and a second pearl summoned 11.5 from where the enderman dies, past the bot (out of the
//    kill's own pickup round its death, in sight): the hunt ends with both picked up, not at the pearls wanted with one lying.
//  - junk: the same full inventory, a model that names the two smallest junk stacks each time, three endermen at 1
//    health one after the other at one place: the room requests, and those for an item a room threw before.
//  - roam: a warped forest of the seed (locate biome), the run's Nether kit with 7 meals (under 8: walk, no sprint),
//    vanilla profile: one mc.pearlHunt of 8 minutes; pearls a minute, pillar looks, lava bridges, boat descents, the
//    height's range, sprint, stares beyond 48, deaths.
//  - wall: an enderman the bot holds angry (provoked) in a shut chamber 12 off: behind the rock within 32: the vanilla
//    profile's hunt does not know it (no fight, no approach, no rock dug).
//  - shield: an enderman made angry (a blow of 1 named the bot's) 10 off on flat ground: mc.pearlHunt's fight, and (defend) the reflexes alone; its
//    blows blocked (the shield's sound event) and taken, the health lost, the time.
//  - narrow: a bridge one wide over a drop of 30 (no lava), a calm enderman on a platform 24 off: the watcher between
//    programs: a stare or none (11l: in an End run, the mode set for the case, as in z10a-s5's dragon run).
//  - death: z10a-s5's place on server 5 (its world: the bridge one wide over the lava sea, laid again from
//    fixtures/sites/10l-z10a-bridge.json.gz): walkback, the model's goTo back to the shore along the bridge with an angry
//    enderman coming; refuse, on the shore with an angry enderman in a boat 30 off, the model's goTo across the lava.
// Run: npx tsx tools/coordinator/lockrun.ts 5 "10l" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/pearlRoam10l.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { bowKitKnobs } from "./bowKit";
import { setEndRun } from "./bowLock";
import { resetEndermanWatch } from "./endermen";
import { forgetSearch } from "./fortressSearch";
import { ENDERMAN_EYE_HEIGHT, lineOfSight } from "./gaze";
import { forgetLavaBridgePause } from "./lavaBridge";
import { forgetRoom } from "./makeRoom";
import { forgetPearlHunt, type PearlHuntResult } from "./pearlHunt";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { roomKitKnobs, setRoomAdvisor, type RoomAdvisor, type RoomRequest } from "./roomChoice";
import { soundName } from "./hearing";
import { readyShield } from "./shield";
import { eyePosition } from "./sight";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite } from "./testing/siteFixture";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { resetWarpedForest, setAside, warpedSightings } from "./warpedForest";

// room1 (roomChoice.ts roomKitKnobs, bowKit.ts bowKitKnobs): this file pins older rounds' cases on their own inventories (bones,
// spider eyes, plain blocks between the kit's 32 and 192, string and no bow in the End run), so room1's rules are at their line
// here; room1.itest.ts measures them against it.
roomKitKnobs.plain = false;
roomKitKnobs.junkFirst = false;
bowKitKnobs.anywhere = false;
bowKitKnobs.string = false;
bowKitKnobs.bow = false;

const ONLY = (process.env.ROAM10L ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.ROAM10L_REPS ?? 1);
const CHECK = process.env.ROAM10L_ASSERT !== "0";
const TREE = process.env.ROAM10L_TREE ?? "fix";

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;

const S = { x: 5200, y: 150, z: -5200 };
const BOX = { x0: S.x - 10, x1: S.x + 40, y0: S.y - 2, y1: S.y + 12, z0: S.z - 14, z1: S.z + 14 };
const BOX_SEL = `x=${BOX.x0},y=${BOX.y0},z=${BOX.z0},dx=${BOX.x1 - BOX.x0},dy=${BOX.y1 - BOX.y0 + 20},dz=${BOX.z1 - BOX.z0}`;
const TAG = "roam10l";
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const N = (dx: number, dy: number, dz: number): Vec3Like => ({ x: S.x + dx, y: S.y + dy, z: S.z + dz });
const fillN = (a: Vec3Like, b: Vec3Like, block: string): Promise<void> => fillIn("the_nether", a, b, `minecraft:${block}`);
const at1 = (n: number): number => Math.round(n * 10) / 10;

before(async () => {
  arena = await openArena("RoamBot");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  setPerception(arena.bot, OPEN);
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`).catch(() => undefined);
  await nether(`forceload remove ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  setPerception(arena.bot, OPEN);
  setRoomAdvisor(arena.bot, null);
  await arena.reset();
  forgetPearlHunt(arena.bot);
  forgetSearch(arena.bot);
  resetWarpedForest(arena.bot);
  resetEndermanWatch(arena.bot);
  forgetRoom(arena.bot);
  forgetLavaBridgePause(arena.bot);
});

// ---- the forest box --------------------------------------------------------------------------------------------

async function buildBox(): Promise<void> {
  const { x0, x1, y0, y1, z0, z1 } = BOX;
  await nether(`forceload add ${x0} ${z0} ${x1} ${z1}`);
  for (const [a, b] of [[y0, y0], [y1, y1]]) await fillN({ x: x0, y: a, z: z0 }, { x: x1, y: b, z: z1 }, "barrier");
  await fillN({ x: x0, y: y0, z: z0 }, { x: x0, y: y1, z: z1 }, "barrier");
  await fillN({ x: x1, y: y0, z: z0 }, { x: x1, y: y1, z: z1 }, "barrier");
  await fillN({ x: x0, y: y0, z: z0 }, { x: x1, y: y1, z: z0 }, "barrier");
  await fillN({ x: x0, y: y0, z: z1 }, { x: x1, y: y1, z: z1 }, "barrier");
  await fillN({ x: x0 + 1, y: y0 + 1, z: z0 + 1 }, { x: x1 - 1, y: y1 - 1, z: z1 - 1 }, "air");
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`);
  await fillN({ x: x0 + 1, y: S.y - 1, z: z0 + 1 }, { x: x1 - 1, y: S.y - 1, z: z1 - 1 }, "warped_nylium");
  await nether(`fillbiome ${x0} ${y0} ${z0} ${x1} ${y1} ${z1} minecraft:warped_forest`);
}

async function toBox(dx = 0, dy = 0, dz = 0, floorBlock = "warped_nylium"): Promise<void> {
  const bot = arena.bot;
  const p = N(dx, dy, dz);
  await nether(`tp ${bot.username} ${p.x + 0.5} ${p.y} ${p.z + 0.5} -90 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.onGround && Math.abs(bot.entity.position.x - (p.x + 0.5)) < 0.5 && bot.blockAt(bot.entity.position.offset(0, -1, 0))?.name === floorBlock, "in the box", 30000);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await sleep(800);
}

let lootingSword: string | null = null;
/** A diamond sword of Looting III by the 1.21 component syntax the server takes (the newer first). */
async function giveLootingSword(): Promise<void> {
  const forms = lootingSword ? [lootingSword] : ['diamond_sword[minecraft:enchantments={"minecraft:looting":3}]', 'diamond_sword[minecraft:enchantments={levels:{"minecraft:looting":3}}]'];
  for (const form of forms) {
    const out = await arena.cmd(`give {bot} minecraft:${form} 1`);
    if (/Gave/.test(out)) {
      lootingSword = form;
      await eventually(() => arena.bot.inventory.items().some((i) => i.name === "diamond_sword"), "the sword");
      return;
    }
  }
  await h.give("diamond_sword");
}

/** The Nether kit (armour worn by command, the shield in the off hand). */
async function kit(o: { meals?: number; boats?: number; looting?: boolean; helmet?: boolean } = {}): Promise<void> {
  for (const [slot, item] of [["head", o.helmet === false ? null : "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    if (item) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  if (o.looting) await giveLootingSword();
  else await h.give("diamond_sword");
  await h.give("iron_pickaxe");
  await h.give("shield", 3);
  if ((o.boats ?? 0) > 0) await h.give("oak_boat", o.boats!);
  if ((o.meals ?? 16) > 0) await h.give("cooked_beef", o.meals ?? 16);
  await h.give("cobblestone", 48);
  await h.give("oak_log", 8);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
}

/** The junk of z10a-s5's forest (the kinds its rooms threw), one stack each into the free slots: 36 of 36 full. */
const JUNK = ["warped_roots", "basalt", "netherrack", "soul_soil", "rabbit_hide", "soul_sand", "warped_fungus", "warped_nylium", "gravel", "bone", "flint", "rotten_flesh", "cobbled_deepslate", "blackstone", "string", "feather", "spider_eye", "andesite", "diorite", "granite", "tuff", "calcite", "dirt", "sand", "magma_block", "nether_sprouts", "crimson_roots", "twisting_vines", "glowstone_dust", "quartz", "gold_nugget", "leather", "paper", "clay_ball", "brick", "stick"];
function freeSlots(bot: Bot): number {
  let free = 0;
  for (let i = bot.inventory.inventoryStart; i < bot.inventory.inventoryEnd; i++) if (!bot.inventory.slots[i]) free += 1;
  return free;
}
async function fillInventory(): Promise<void> {
  const bot = arena.bot;
  let k = 0;
  while (freeSlots(bot) > 0 && k < JUNK.length) {
    const name = JUNK[k++];
    if (bot.inventory.items().some((i) => i.name === name)) continue;
    const count = Math.min(bot.registry.itemsByName[name]?.stackSize ?? 64, 1 + (k % 5) * 7);
    await h.give(name, count);
  }
  await eventually(() => freeSlots(bot) === 0, "36 of 36 full", 8000);
}

let summons = 0;
/** The tag of the last enderman summoned (its own, for a command at it). */
let lastTag = "";
async function summonEnderman(p: Vec3Like, extra = "", dim = "the_nether"): Promise<Entity> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "enderman").map((e) => e.id));
  lastTag = `${TAG}_${++summons}`;
  await inDim(dim as "the_nether", `summon minecraft:enderman ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b,Tags:["${TAG}","${lastTag}"]${extra ? `,${extra}` : ""}}`);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === "enderman" && !before.has(e.id) && e.position && e.position.distanceTo(new Vec3(p.x + 0.5, p.y, p.z + 0.5)) < 4)), "the enderman at the client", 10000);
  return found!;
}

/**
 * The enderman tagged `tag` made angry at the bot as a blow of the bot's makes it (a damage of 1 by the bot: its
 * hurt-by target goal takes the bot; a hurt by a living attacker sends no enderman off), waited for at the client.
 */
async function anger(tag: string, e: Entity): Promise<boolean> {
  const bot = arena.bot;
  for (let i = 0; i < 3; i++) {
    await nether(`damage @e[type=minecraft:enderman,tag=${tag},limit=1] 1 minecraft:player_attack by ${bot.username}`);
    try {
      await eventually(() => !!bot.entities[e.id] && creepy(bot, bot.entities[e.id]), "angry at the bot", 4000);
      return true;
    } catch {
      // again
    }
  }
  return false;
}

function creepy(bot: Bot, e: Entity): boolean {
  const keys = (bot.registry.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined>).enderman?.metadataKeys;
  const i = keys ? keys.indexOf("creepy") : -1;
  return i >= 0 && (e.metadata as unknown[] | undefined)?.[i] === true;
}

const pearls = (): number => arena.bot.inventory.items().filter((i) => i.name === "ender_pearl").reduce((n, i) => n + i.count, 0);
const count = (name: string): number => arena.bot.inventory.items().filter((i) => i.name === name).reduce((n, i) => n + i.count, 0);

interface Watch {
  lines: string[];
  rooms: Array<Record<string, unknown>>;
  watch: Array<Record<string, unknown>>;
  reactions: string[];
  outcomes: string[];
  musts: Array<Record<string, unknown>>;
  search: string[];
  bridges: string[];
  boats: string[];
  pearlDrops: Set<number>;
  hurtBy: Map<number, number>;
  /** The shield's block sound at the bot (1.21.5+: the blocks_attacks component plays it; no entity event 29). */
  blocked: number;
  blowsUp: number;
  blowsDown: number;
  blows: Array<{ by: number; up: boolean }>;
  died: boolean;
  lowest: number;
  /** 14e (review): every line of the case in time (s since the watch began): the hunt's, the search's, the bridges', the reflexes', where the bot is, the forests set aside, the bastion zones, the search's ignored blocks. */
  timeline: string[];
  /** 14e (review): when a forest came to be set aside (11t's forestSetAside), and where the bot was. */
  asides: string[];
  /** 14e (review): the bastion zones as they formed (the fix's bastion.ts; none on the line). */
  zones: string[];
  /** 14e (review): the hunt search's warped blocks ignored (the fix's searchOnce: a forest set aside, a bastion's zone). */
  ignored: string[];
  stop(): void;
}

/** In the box (its walls, from its floor to 20 over its roof). */
function inBox(p: Vec3Like | undefined): boolean {
  return !!p && p.x >= BOX.x0 && p.x <= BOX.x1 + 1 && p.z >= BOX.z0 && p.z <= BOX.z1 + 1 && p.y >= BOX.y0 && p.y <= BOX.y1 + 20;
}

/** Listens to the bot's events for a case. */
function watchBot(): Watch {
  const bot = arena.bot;
  const w: Watch = { lines: [], rooms: [], watch: [], reactions: [], outcomes: [], musts: [], search: [], bridges: [], boats: [], pearlDrops: new Set(), hurtBy: new Map(), blocked: 0, blowsUp: 0, blowsDown: 0, blows: [], died: false, lowest: bot.health, timeline: [], asides: [], zones: [], ignored: [], stop: () => undefined };
  const t0 = Date.now();
  const s = (): string => `${Math.round((Date.now() - t0) / 1000)}s`;
  const deathsBefore = deaths;
  // 14e (review): the case's lines in time, and where the bot was (the bridge's and the pillar's lines name no place of the bot).
  const where = (): string => {
    const p = bot.entity?.position;
    return p ? `(${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)})` : "(?)";
  };
  const tl = (kind: string, text: string): void => void (w.timeline.length < 6000 && w.timeline.push(`${s()} ${where()} [${kind}] ${text}`));
  const onLine = (line: string): void => {
    tl("hunt", line);
    if (w.lines.length < 300) w.lines.push(line);
  };
  const onRoom = (d: Record<string, unknown>): void => void w.rooms.push(d);
  const onWatch = (d: Record<string, unknown>): void => void (w.watch.length < 300 && w.watch.push(d));
  const onReaction = (d: { name: string; why: string }): void => {
    tl("reflex", `${d.name}: ${d.why.slice(0, 200)}`);
    if (w.reactions.length < 100) w.reactions.push(`${s()} ${d.name}: ${d.why.slice(0, 140)}`);
  };
  const onSearch = (line: string): void => {
    tl("search", line);
    w.search.push(/pillar of \d+/.test(line) ? `${s()} ${where()} ${line}` : line);
  };
  const onMust = (d: Record<string, unknown>): void => void (w.musts.length < 40 && w.musts.push({ t: s(), ...d }));
  const onEnd = (d: { name: string; outcome?: string }): void => {
    tl("reflex end", `${d.name}: ${String(d.outcome ?? "").slice(0, 200)}`);
    if (w.outcomes.length < 60) w.outcomes.push(`${s()} ${d.name}: ${String(d.outcome ?? "").slice(0, 220)}`);
  };
  const onBridge = (line: string): void => {
    tl("bridge", line);
    w.bridges.push(`${s()} ${where()} ${line}`);
  };
  const onBoat = (line: string): void => {
    tl("boat", line);
    w.boats.push(line);
  };
  const onIgnored = (line: string): void => {
    tl("ignored", line);
    if (w.ignored.length < 100) w.ignored.push(`${s()} ${where()} ${line}`);
  };
  // 14e (review): once a second, the forests set aside (both trees: 11t) and the bastion zones (the fix's bastion.ts, loaded if
  // there), logged when they change; where the bot is, every 5 s.
  let zonesOf: ((b: Bot) => Array<{ x: number; z: number; radius: number }>) | null = null;
  void import("./bastion").then((m: { bastionZones?: (b: Bot) => Array<{ x: number; z: number; radius: number }> }) => void (zonesOf = m.bastionZones ?? null)).catch(() => undefined);
  // 14e (review): what the client's chunks hold of a bastion's blocks round the bot (through walls: the world, not what was seen),
  // at 10 s and 120 s in either tree and when the fix's first zone forms: a bastion has hundreds and gilded blackstone, a
  // ruined portal a few and obsidian.
  const scanWorld = (when: string): void => {
    const names = ["polished_blackstone_bricks", "cracked_polished_blackstone_bricks", "gilded_blackstone", "chiseled_polished_blackstone", "obsidian", "crying_obsidian"];
    const ids = names.map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => id !== undefined);
    const by: Record<string, number> = {};
    const box = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
    for (const c of bot.findBlocks({ matching: ids, maxDistance: 128, count: 20000 })) {
      const n = bot.blockAt(c)?.name ?? "?";
      by[n] = (by[n] ?? 0) + 1;
      if (n === "obsidian" || n === "crying_obsidian") continue;
      box.x0 = Math.min(box.x0, c.x);
      box.x1 = Math.max(box.x1, c.x);
      box.z0 = Math.min(box.z0, c.z);
      box.z1 = Math.max(box.z1, c.z);
    }
    const world = `${when}: the world within 128 (the client's chunks): ${JSON.stringify(by)}${Number.isFinite(box.x0) ? `, the bricks' box x ${box.x0}..${box.x1} z ${box.z0}..${box.z1}` : ""}`;
    tl("world", world);
    if (w.zones.length < 60) w.zones.push(`${s()} ${where()} ${world}`);
  };
  let asideKey = "";
  let zoneKey = "";
  let ticks = 0;
  const poll = setInterval(() => {
    if (!bot.entity) return;
    try {
      const tick = ticks++;
      if (tick % 5 === 0) tl("at", `health ${Math.round(bot.health)}`);
      if (tick === 10 || tick === 120) scanWorld(`${tick} s in`);
      const aside = warpedSightings(bot).filter((x) => setAside(x)).map((x) => `(${x.at.x}, ${x.at.y}, ${x.at.z})`);
      const ak = aside.join(" ");
      if (ak !== asideKey) {
        asideKey = ak;
        const line = aside.length ? `${aside.length} set aside: ${ak}` : "none set aside";
        tl("aside", line);
        if (w.asides.length < 60) w.asides.push(`${s()} ${where()} ${line}`);
      }
      const zoneList = zonesOf ? zonesOf(bot) : [];
      const zones = zoneList.map((z) => `(${Math.round(z.x)}, ${Math.round(z.z)}) r ${z.radius}`);
      const zk = zones.join(" ");
      if (zk !== zoneKey) {
        const first = zoneKey === "";
        zoneKey = zk;
        const line = zones.length ? `${zones.length} zones: ${zoneList.map((z) => JSON.stringify(z)).join(" ")}` : "no zone";
        tl("zone", line);
        if (w.zones.length < 60) w.zones.push(`${s()} ${where()} ${line}`);
        if (first && zones.length) scanWorld("the first zone");
      }
    } catch {
      // a book not there yet: the next second
    }
  }, 1000);
  // 10l2: only pearls that come to be in the box (an item that comes into the client's tracking range, up to 96 off, is
  // "spawned" too: the line's failed rep counted a pearl lying 72 off at the narrow case's site, from an earlier run).
  const onSpawn = (e: Entity): void => {
    if (e.name !== "item") return;
    setTimeout(() => {
      const item = (e as unknown as { getDroppedItem?: () => { name: string } | null }).getDroppedItem?.();
      if (item?.name === "ender_pearl" && inBox(e.position)) w.pearlDrops.add(e.id);
    }, 300);
  };
  const onHealth = (): void => {
    w.lowest = Math.min(w.lowest, bot.health);
  };
  // The blows: a damage event on the bot names its cause (the protocol's id + 1); a blocked one is the shield's event 29.
  const onDamage = (p: { entityId: number; sourceCauseId?: number; sourceDirectId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const by = (p.sourceCauseId ?? 0) - 1;
    if (by < 0 || bot.entities[by]?.name !== "enderman") return;
    w.hurtBy.set(by, (w.hurtBy.get(by) ?? 0) + 1);
    w.blows.push({ by, up: bot.usingHeldItem });
    if (bot.usingHeldItem) w.blowsUp += 1;
    else w.blowsDown += 1;
  };
  const onStatus = (p: { entityId: number; entityStatus: number }): void => {
    if (p.entityId === bot.entity?.id && p.entityStatus === 29) w.blocked += 1;
  };
  const onSound = (p: { sound?: { soundId?: number; data?: { soundName?: string } }; soundId?: number; x: number; y: number; z: number }): void => {
    const name = soundName(bot, p.sound as never, p.soundId) ?? "";
    if (!/shield\.block/.test(name) || !bot.entity) return;
    if (Math.hypot(p.x / 8 - bot.entity.position.x, p.z / 8 - bot.entity.position.z) <= 2) w.blocked += 1;
  };
  bot.on("pearl_hunt" as never, onLine as never);
  bot.on("room_made" as never, onRoom as never);
  bot.on("enderman_watch" as never, onWatch as never);
  bot.on("reaction_start" as never, onReaction as never);
  bot.on("fortress_search" as never, onSearch as never);
  bot.on("must_pickup" as never, onMust as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("lava_bridge" as never, onBridge as never);
  bot.on("boat_down" as never, onBoat as never);
  bot.on("hunt_search_ignored" as never, onIgnored as never);
  bot.on("entitySpawn", onSpawn);
  bot.on("health", onHealth);
  bot._client.on("damage_event", onDamage);
  bot._client.on("entity_status", onStatus);
  bot._client.on("sound_effect", onSound);
  w.stop = (): void => {
    bot.removeListener("pearl_hunt" as never, onLine as never);
    bot.removeListener("room_made" as never, onRoom as never);
    bot.removeListener("enderman_watch" as never, onWatch as never);
    bot.removeListener("reaction_start" as never, onReaction as never);
    bot.removeListener("fortress_search" as never, onSearch as never);
    bot.removeListener("must_pickup" as never, onMust as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("lava_bridge" as never, onBridge as never);
    bot.removeListener("boat_down" as never, onBoat as never);
    bot.removeListener("hunt_search_ignored" as never, onIgnored as never);
    clearInterval(poll);
    bot.removeListener("entitySpawn", onSpawn);
    bot.removeListener("health", onHealth);
    bot._client.removeListener("damage_event", onDamage);
    bot._client.removeListener("entity_status", onStatus);
    bot._client.removeListener("sound_effect", onSound);
    w.died = deaths !== deathsBefore;
  };
  return w;
}

/** mc.pearlHunt as the model calls it: again whenever a reflex cut it, until it ends other than "time" or `ms` is over. */
async function hunt(options: string, ms: number, sweep = true): Promise<{ results: PearlHuntResult[]; cuts: string[]; calls: number }> {
  const out = { results: [] as PearlHuntResult[], cuts: [] as string[], calls: 0 };
  const t0 = Date.now();
  const deathsBefore = deaths;
  const sweeper = sweep ? setInterval(() => void sweepBox(), 3000) : null;
  arena.body.reflexes.start();
  try {
    while (Date.now() - t0 < ms && deaths === deathsBefore) {
      out.calls += 1;
      const r = await arena.body.runProgram(`return await mc.pearlHunt(${options});`, { timeoutMs: Math.min(600_000, ms - (Date.now() - t0) + 5000) });
      if (r.status === "ok" && r.value && typeof r.value === "object") {
        out.results.push(r.value as PearlHuntResult);
        if ((r.value as PearlHuntResult).stoppedBecause !== "time") break;
      } else out.cuts.push(`${Math.round((Date.now() - t0) / 1000)}s ${r.status}: ${r.error ? `${r.error.code}: ${r.error.message.slice(0, 140)}` : ""}`);
      await sleep(500);
    }
  } finally {
    if (sweeper) clearInterval(sweeper);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  return out;
}

/**
 * The Nether's own mobs in the box swept, its endermen too (they teleport in from under the roof): the test's (tagged)
 * kept. 10l2: the endermen sent down into the void, not killed in the box (a kill there drops a pearl the hunt never met:
 * one of the two "none left lying" reps of the pickup case on the line came with such pearls about).
 */
async function sweepBox(): Promise<void> {
  await nether(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:enderman,type=!#minecraft:boat,${BOX_SEL}]`).catch(() => undefined);
  await nether(`execute as @e[type=minecraft:enderman,tag=!${TAG},${BOX_SEL}] at @s run tp @s ~ -100 ~`).catch(() => undefined);
}

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`RESULT ${name} ${TREE} ${rep}: ${JSON.stringify(data)}`);
}

/** A room advisor that fails as z10a-s5's did (aborted), or at the task's cap. */
function failing(kind: "aborted" | "cap"): RoomAdvisor & { calls: number } {
  const a = {
    calls: 0,
    advise: async (): Promise<{ answer: null; ms: number; inputTokens: number; outputTokens: number; error: string }> => {
      a.calls += 1;
      await sleep(250);
      return { answer: null, ms: 250, inputTokens: 0, outputTokens: 0, error: kind === "aborted" ? "OpenAI request failed: no status Request was aborted." : "the task's 40 requests for room are used up" };
    }
  };
  return a;
}

/** A room advisor that names the two smallest stacks of junk each time (the model's answers in z10a-s5's forest). */
function junkNamer(): RoomAdvisor & { calls: number; asked: string[] } {
  const a = {
    calls: 0,
    asked: [] as string[],
    advise: async (request: RoomRequest): Promise<{ answer: { items: Array<{ item: string; count: number }>; reason: string }; ms: number; inputTokens: number; outputTokens: number }> => {
      a.calls += 1;
      a.asked.push(request.asking);
      await sleep(400);
      const junk = request.slots.filter((s) => JUNK.includes(s.name) && s.name !== "stick").sort((x, y) => x.count - y.count).slice(0, 2);
      return { answer: { items: junk.map((s) => ({ item: s.name, count: s.count })), reason: "no use in the goal or the kit" }, ms: 400, inputTokens: 0, outputTokens: 0 };
    }
  };
  return a;
}

// ---- the cases ---------------------------------------------------------------------------------------------------

describe("10l: pearls always picked up, roam on foot, vanilla sight, the shield, narrow places", () => {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`pickup ${rep}: a full inventory, the model's room answer failing, a kill's pearl`, { skip: !want("pickup"), timeout: 300_000 }, async () => {
      await pickupCase(rep, false);
    });
  }
  for (let rep = 1; rep <= REPS; rep++) {
    test(`pickup-end ${rep}: as pickup, and a second pearl 11 off as the enderman dies (out of the kill's own pickup round it): both picked up`, { skip: !want("pickup-end"), timeout: 300_000 }, async () => {
      await pickupCase(rep, true);
    });
  }

  async function pickupCase(rep: number, second: boolean): Promise<void> {
    {
      await buildBox();
      await toBox();
      await kit({ meals: 8, looting: true });
      await fillInventory();
      const advisor = failing(rep % 2 === 1 ? "aborted" : "cap");
      setRoomAdvisor(arena.bot, advisor);
      const w = watchBot();
      const before = pearls();
      const killed = await summonEnderman(N(8, 0, 0), "Health:1f");
      // 10l2, pickup-end: the second pearl (as a pearl of another kill would lie) summoned the moment the enderman dies,
      // 11.5 from where it died, past the bot on the line from it (out of the kill's own pickup round its death, 8; in sight).
      const onGone = (e: Entity): void => {
        if (e.id !== killed.id || !second || !e.position) return;
        const b = arena.bot.entity.position;
        const dx = b.x - e.position.x;
        const dz = b.z - e.position.z;
        const d = Math.max(0.5, Math.hypot(dx, dz));
        const px = Math.max(BOX.x0 + 1.5, Math.min(BOX.x1 - 1.5, e.position.x + (dx / d) * 11.5));
        const pz = Math.max(BOX.z0 + 1.5, Math.min(BOX.z1 - 1.5, e.position.z + (dz / d) * 11.5));
        void nether(`summon minecraft:item ${px.toFixed(2)} ${S.y + 0.2} ${pz.toFixed(2)} {Item:{id:"minecraft:ender_pearl",count:1}}`).catch(() => undefined);
      };
      arena.bot.on("entityGone", onGone);
      let run: Awaited<ReturnType<typeof hunt>>;
      try {
        run = await hunt(`{ pearls: ${before + 1}, minutes: 1.5 }`, 120_000);
      } finally {
        arena.bot.removeListener("entityGone", onGone);
      }
      await sleep(1500);
      w.stop();
      const lying = Object.values(arena.bot.entities).filter((e) => e.name === "item" && w.pearlDrops.has(e.id) && inBox(e.position)).length;
      const gained = pearls() - before;
      const bodyThrows = w.rooms.filter((r) => r.body === true).map((r) => JSON.stringify(r.thrown));
      const me = arena.bot.entity.position;
      const lyingAt = Object.values(arena.bot.entities).filter((e) => e.name === "item" && w.pearlDrops.has(e.id) && inBox(e.position)).map((e) => ({ x: at1(e.position.x - S.x), y: at1(e.position.y), z: at1(e.position.z - S.z), off: at1(e.position.distanceTo(me)) }));
      const hunts = w.watch.filter((d) => d.hunt).map((d) => ({ target: d.target, killed: d.killed, pearls: d.pearls, stopped: d.stopped, pickup: d.pickup ?? null, lying: d.pearlsLying ?? 0 }));
      result(second ? "pickup-end" : "pickup", rep, { musts: w.musts.slice(0, 10), advisor: rep % 2 === 1 ? "aborted" : "cap", pearlDropped: w.pearlDrops.size, gained, lying, lyingAt, bot: { x: at1(me.x - S.x), y: at1(me.y), z: at1(me.z - S.z) }, advisorCalls: advisor.calls, bodyThrows, rooms: w.rooms.map((r) => ({ asking: r.asking, error: r.error ?? null, thrown: r.thrown ?? null, body: r.body ?? false })), hunts, died: w.died, freeAfter: freeSlots(arena.bot), lines: w.lines.slice(-40), reactions: w.reactions.slice(0, 20), outcomes: w.outcomes.slice(0, 20), results: run.results.map((r) => r.stoppedBecause), cuts: run.cuts });
      // The items of the case cleared before the arena's reset (a thrown stack picked up again in its wait: "did not settle").
      await nether(`kill @e[type=minecraft:item,${BOX_SEL}]`).catch(() => undefined);
      await nether(`kill @e[type=minecraft:enderman,tag=${TAG},${BOX_SEL}]`).catch(() => undefined);
      if (CHECK && w.pearlDrops.size > 0) {
        assert.ok(gained >= 1, `the pearl picked up: ${gained}, ${lying} lying`);
        assert.equal(lying, 0, "none left lying");
      }
    }
  }

  for (let rep = 1; rep <= REPS; rep++) {
    test(`junk ${rep}: three kills at one place, a model that throws junk each time: no thrown junk asked about again`, { skip: !want("junk"), timeout: 400_000 }, async () => {
      await buildBox();
      await toBox();
      await kit({ meals: 8, looting: true });
      await fillInventory();
      const advisor = junkNamer();
      setRoomAdvisor(arena.bot, advisor);
      const w = watchBot();
      const before = pearls();
      let summoned = 0;
      // One at a time at the spot (the Nether's own endermen that teleport into the box elsewhere do not hold it).
      const spot = new Vec3(S.x + 8.5, S.y, S.z + 0.5);
      const spawn = setInterval(() => {
        const alive = Object.values(arena.bot.entities).some((e) => e.name === "enderman" && e.position && e.position.distanceTo(spot) < 10);
        if (alive || summoned >= 3) return;
        summoned += 1;
        void nether(`summon minecraft:enderman ${S.x + 8.5} ${S.y} ${S.z + 0.5} {PersistenceRequired:1b,Health:1f,Tags:["${TAG}"]}`).catch(() => undefined);
      }, 2500);
      let run: Awaited<ReturnType<typeof hunt>>;
      try {
        run = await hunt(`{ pearls: ${before + 3}, minutes: 3 }`, 240_000);
      } finally {
        clearInterval(spawn);
      }
      w.stop();
      const thrown = new Set<string>();
      let again = 0;
      for (const r of w.rooms) {
        const m = /^a (\w+) lying with no slot for it/.exec(String(r.asking ?? ""));
        if (m && thrown.has(m[1]) && m[1] !== "ender_pearl") again += 1;
        for (const t of (r.thrown as Array<{ item: string }> | undefined) ?? []) thrown.add(t.item);
      }
      result("junk", rep, { summoned, killed: run.results.reduce((n, r) => n + r.killed, 0), pearlDropped: w.pearlDrops.size, gained: pearls() - before, advisorCalls: advisor.calls, askedAgainForThrown: again, asked: advisor.asked.slice(0, 12), died: w.died });
      if (CHECK) assert.equal(again, 0, "no room asked for junk a room threw");
    });
  }

  const FORESTS = [{ x: 4192, z: -4160 }, { x: 5872, z: 6160 }];
  for (let rep = 1; rep <= REPS; rep++) {
    test(`roam ${rep}: a warped forest of the seed, 8 minutes of mc.pearlHunt with 7 meals`, { skip: !want("roam"), timeout: 900_000 }, async () => {
      const f = FORESTS[(Number(process.env.ROAM10L_FOREST ?? rep) - 1) % FORESTS.length];
      const bot = arena.bot;
      await nether(`forceload add ${f.x - 16} ${f.z - 16} ${f.x + 16} ${f.z + 16}`);
      await nether(`spreadplayers ${f.x} ${f.z} 0 6 under 100 false ${bot.username}`);
      await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.onGround && Math.hypot(bot.entity.position.x - f.x, bot.entity.position.z - f.z) < 12, "in the forest", 30000);
      await nether(`forceload remove ${f.x - 16} ${f.z - 16} ${f.x + 16} ${f.z + 16}`);
      await kit({ meals: 7, boats: 2 });
      await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
      await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
      setPerception(bot, VANILLA);
      // 14e (review): the fix's huntAsideKnobs and huntBridgeKnobs (pearlHunt.ts, loaded if there): ROAM10L_ASIDE=everywhere
      // for 14e as reviewed (both off).
      const hunted = (await import("./pearlHunt")) as { huntAsideKnobs?: { inZoneOnly: boolean; notAtGoal?: boolean }; huntBridgeKnobs?: { none: boolean } };
      const reviewed = process.env.ROAM10L_ASIDE === "everywhere";
      if (hunted.huntAsideKnobs) hunted.huntAsideKnobs.inZoneOnly = !reviewed;
      if (hunted.huntAsideKnobs && "notAtGoal" in hunted.huntAsideKnobs) hunted.huntAsideKnobs.notAtGoal = !reviewed;
      if (hunted.huntBridgeKnobs) hunted.huntBridgeKnobs.none = !reviewed;
      console.log(`ROAM ${TREE} ${rep} knobs: ${JSON.stringify({ aside: hunted.huntAsideKnobs ?? null, bridge: hunted.huntBridgeKnobs ?? null })}`);
      const w = watchBot();
      const before = pearls();
      const blocks = (): number => ["cobblestone", "netherrack", "cobbled_deepslate", "blackstone", "basalt"].reduce((n, b) => n + count(b), 0);
      const blocksBefore = blocks();
      const y0 = bot.entity.position.y;
      let yMin = y0;
      let yMax = y0;
      let sprintTicks = 0;
      let moveTicks = 0;
      let walked = 0;
      let last = bot.entity.position.clone();
      // 11v: what there was to meet, read from the client's entities and not from the hunt (the same on either tree), once a
      // second: the endermen within the stare's 64, those of them calm with their eyes in the line of sight of the bot's
      // eyes (all round: what the line's hunt takes for seen), and those of these within the view's half-angles of the
      // body's look (51 across, 35 up and down: about what the fix takes for seen).
      const about = { samples: 0, within: 0, seeable: 0, front: 0, anySeeable: 0, anyFront: 0 };
      let sampled = 0;
      const sampleAbout = (): void => {
        const eyes = eyePosition(bot);
        let seeable = 0;
        let front = 0;
        let within = 0;
        for (const e of Object.values(bot.entities)) {
          if (e.name !== "enderman" || !e.position || e.position.distanceTo(bot.entity.position) > 64) continue;
          within += 1;
          if (creepy(bot, e)) continue;
          const to = e.position.offset(0, ENDERMAN_EYE_HEIGHT, 0);
          if (!lineOfSight(bot, eyes, to)) continue;
          seeable += 1;
          const d = to.minus(eyes);
          const yaw = Math.atan2(-d.x, -d.z);
          const pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
          const dYaw = Math.abs(Math.atan2(Math.sin(yaw - bot.entity.yaw), Math.cos(yaw - bot.entity.yaw)));
          if (dYaw <= (51.2 * Math.PI) / 180 && Math.abs(pitch - bot.entity.pitch) <= (35 * Math.PI) / 180) front += 1;
        }
        about.samples += 1;
        about.within += within;
        about.seeable += seeable;
        about.front += front;
        if (seeable > 0) about.anySeeable += 1;
        if (front > 0) about.anyFront += 1;
      };
      const sampler = setInterval(() => {
        if (!bot.entity) return;
        if (sampled++ % 4 === 0) {
          try {
            sampleAbout();
          } catch {
            // a chunk not loaded under a ray: this sample left out
          }
        }
        const p = bot.entity.position;
        yMin = Math.min(yMin, p.y);
        yMax = Math.max(yMax, p.y);
        const d = Math.hypot(p.x - last.x, p.z - last.z);
        if (d > 0.05 && d < 8) {
          moveTicks += 1;
          walked += d;
          if (bot.getControlState("sprint")) sprintTicks += 1;
        }
        last = p.clone();
      }, 250);
      const t0 = Date.now();
      let run: Awaited<ReturnType<typeof hunt>>;
      try {
        run = await hunt(`{ pearls: 14, minutes: 8 }`, 510_000, false);
      } finally {
        clearInterval(sampler);
        setPerception(bot, OPEN);
      }
      w.stop();
      const minutes = (Date.now() - t0) / 60000;
      const gained = pearls() - before;
      const pillars = w.search.filter((l) => /pillar of \d+/.test(l)).length;
      const bridges = w.bridges.filter((l) => /bridging \d+ over lava/.test(l)).length;
      const descents = w.boats.filter((l) => /^landed at/.test(l)).length;
      const hunts = w.watch.filter((d) => d.hunt);
      result("roam", rep, {
        forest: f,
        minutes: at1(minutes),
        pearls: gained,
        perMinute: Math.round((gained / minutes) * 100) / 100,
        fights: hunts.length,
        kills: hunts.filter((d) => d.killed).length,
        staredBeyond48: hunts.filter((d) => d.stared && Number(d.distance) > 48).length,
        stared: hunts.filter((d) => d.stared).length,
        pillarLooks: pillars,
        lavaBridges: bridges,
        boatDescents: descents,
        blocksPlacedAbout: Math.max(0, blocksBefore - blocks()),
        yFrom: at1(y0),
        yMin: at1(yMin),
        yMax: at1(yMax),
        walked: Math.round(walked),
        sprintShare: moveTicks ? Math.round((sprintTicks / moveTicks) * 100) / 100 : 0,
        meals: count("cooked_beef"),
        lowest: at1(w.lowest),
        died: w.died,
        pickups: w.lines.filter((l) => /lying .* off:/.test(l)).length,
        lastStop: run.results[run.results.length - 1]?.stoppedBecause ?? null,
        cuts: run.cuts.length,
        // 11v: the endermen about a sample (within 64; calm with their eyes in sight all round; of these in front), the share
        // of the time with one or more to see all round and in front, the fights' seconds in all, the stares that ended
        // with its eyes out of sight.
        about: about.samples ? { within: at1(about.within / about.samples), seeable: at1(about.seeable / about.samples), front: at1(about.front / about.samples), anySeeable: Math.round((about.anySeeable / about.samples) * 100) / 100, anyFront: Math.round((about.anyFront / about.samples) * 100) / 100 } : null,
        fightSeconds: Math.round(hunts.reduce((n, d) => n + Number(d.seconds ?? 0), 0)),
        staresLost: hunts.filter((d) => /went out of sight while looked at/.test(String(d.left ?? ""))).length
      });
      console.log(`ROAM ${TREE} ${rep} hunts: ${JSON.stringify(hunts.map((d) => ({ d: d.distance, stared: d.stared, killed: d.killed, pearls: d.pearls, s: d.seconds, end: String(d.stopped ?? d.left ?? "").slice(0, 70) })))}`);
      console.log(`ROAM ${TREE} ${rep} lines: ${w.lines.slice(-Number(process.env.ROAM10L_LINES ?? 40)).join(" | ")}`);
      console.log(`ROAM ${TREE} ${rep} reactions: ${JSON.stringify(w.reactions.slice(0, 40))}`);
      // 14e (review): the bridges' and the pillars' own lines (the time, where the bot was), the forests set aside, the bastion
      // zones, the search's ignored blocks; the whole timeline to ROAM10L_TIMELINE (a directory), if given.
      console.log(`ROAM ${TREE} ${rep} bridges: ${JSON.stringify(w.bridges.filter((l) => /bridging \d+ over lava/.test(l)).slice(0, 20))}`);
      console.log(`ROAM ${TREE} ${rep} bridge lines: ${JSON.stringify(w.bridges.slice(0, 40))}`);
      console.log(`ROAM ${TREE} ${rep} pillars: ${JSON.stringify(w.search.filter((l) => /pillar of \d+/.test(l)).slice(0, 20))}`);
      console.log(`ROAM ${TREE} ${rep} asides: ${JSON.stringify(w.asides)}`);
      console.log(`ROAM ${TREE} ${rep} zones: ${JSON.stringify(w.zones)}`);
      console.log(`ROAM ${TREE} ${rep} ignored: ${JSON.stringify(w.ignored)}`);
      const dir = process.env.ROAM10L_TIMELINE;
      if (dir) {
        fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, `roam-${TREE}-${rep}-${new Date().toISOString().replace(/[:.]/g, "-")}.txt`);
        fs.writeFileSync(file, w.timeline.join("\n") + "\n");
        console.log(`ROAM ${TREE} ${rep} timeline: ${file} (${w.timeline.length} lines)`);
      }
      if (CHECK) {
        assert.equal(pillars, 0, "no pillar's look in a forest found");
        assert.equal(bridges, 0, "no lava bridge in a forest found");
      }
    });
  }

  for (let rep = 1; rep <= REPS; rep++) {
    test(`wall ${rep}: an enderman the bot holds angry (provoked) behind the rock within 32: not known in the vanilla profile`, { skip: !want("wall"), timeout: 240_000 }, async () => {
      await buildBox();
      await toBox();
      await kit({ meals: 8 });
      const bot = arena.bot;
      // A shut chamber of netherrack (5 by 5 by 6 outside) 12 east, the enderman in it, still (NoAI: it neither walks nor
      // teleports). The bot holds it angry (threats.ts provoke, as after a look or a blow, every 5 s): the line's hunt
      // takes an angry one within 32 whether it is seen or not.
      const c = N(12, 0, 0);
      await fillN({ x: c.x - 2, y: S.y, z: c.z - 2 }, { x: c.x + 2, y: S.y + 5, z: c.z + 2 }, "netherrack");
      await fillN({ x: c.x - 1, y: S.y, z: c.z - 1 }, { x: c.x + 1, y: S.y + 3, z: c.z + 1 }, "air");
      const e = await summonEnderman(c, "NoAI:1b");
      const { provoke } = await import("./threats");
      const keep = (): void => {
        const m = bot.entities[e.id];
        if (m) provoke(bot, m);
      };
      keep();
      const provoking = setInterval(keep, 5000);
      setPerception(bot, VANILLA);
      const w = watchBot();
      let closest = bot.entity.position.distanceTo(e.position);
      const sampler = setInterval(() => {
        const m = bot.entities[e.id];
        if (m?.position) closest = Math.min(closest, bot.entity.position.distanceTo(m.position));
      }, 200);
      try {
        await hunt(`{ pearls: 1, minutes: 0.5 }`, 40_000);
      } finally {
        clearInterval(sampler);
        clearInterval(provoking);
        setPerception(bot, OPEN);
      }
      w.stop();
      let dug = 0;
      for (let x = c.x - 2; x <= c.x + 2; x++) for (let y = S.y; y <= S.y + 5; y++) for (let z = c.z - 2; z <= c.z + 2; z++) {
        const inside = Math.abs(x - c.x) <= 1 && Math.abs(z - c.z) <= 1 && y <= S.y + 3;
        if (!inside && bot.blockAt(new Vec3(x, y, z))?.name !== "netherrack") dug += 1;
      }
      const fought = w.watch.filter((d) => d.hunt && d.target === e.id).length;
      const angryLines = w.lines.filter((l) => /an angry one alone/.test(l)).length;
      result("wall", rep, { fought, angryLines, closest: at1(closest), shellCellsOpened: dug, alive: !!bot.entities[e.id], lines: w.lines.slice(0, 8) });
      await nether(`kill @e[type=minecraft:enderman,tag=${TAG}]`).catch(() => undefined);
      if (CHECK) {
        assert.equal(fought, 0, "no fight with one it cannot know of");
        assert.equal(dug, 0, "the rock not dug toward it");
      }
    });
  }

  for (const mode of ["hunt", "defend"] as const) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`shield ${mode} ${rep}: an angry enderman: the shield up until its blow, then the sword`, { skip: !want("shield") && !want(`shield-${mode}`), timeout: 240_000 }, async () => {
        await buildBox();
        await toBox();
        await kit({ meals: 16 });
        const bot = arena.bot;
        const w = watchBot();
        const t0 = Date.now();
        const e = await summonEnderman(N(10, 0, 3), "");
        const angry = await anger(lastTag, e);
        const health0 = bot.health;
        if (mode === "hunt") await hunt(`{ pearls: ${pearls() + 5}, minutes: 1.5 }`, 100_000);
        else {
          arena.body.reflexes.start();
          const deathsBefore = deaths;
          const sweeper = setInterval(() => void sweepBox(), 3000);
          try {
            const until = Date.now() + 90_000;
            while (Date.now() < until && bot.entities[e.id] && deaths === deathsBefore) await sleep(500);
          } finally {
            clearInterval(sweeper);
            arena.body.reflexes.stop();
            await arena.body.reflexes.settled();
          }
        }
        w.stop();
        const dead = !bot.entities[e.id];
        const taken = w.hurtBy.get(e.id) ?? 0;
        const its = w.blows.filter((b) => b.by === e.id);
        result(`shield-${mode}`, rep, { angry, killed: dead, seconds: Math.round((Date.now() - t0) / 1000), blowsBlocked: w.blocked, blowsTaken: taken, takenShieldUp: its.filter((b) => b.up).length, takenShieldDown: its.filter((b) => !b.up).length, otherBlows: w.blows.length - its.length, healthLost: at1(Math.max(0, health0 - w.lowest)), died: w.died, fights: w.watch.filter((d) => d.hunt).map((d) => ({ target: d.target, killed: d.killed, fight: d.fight ?? d.left ?? null, stopped: d.stopped })), outcomes: w.outcomes.filter((o) => /defend|endermen|fight|answer_hit|climb/.test(o)).slice(0, 6), lines: w.lines.slice(0, 10), reactions: w.reactions.slice(0, 6) });
        if (CHECK) {
          assert.ok(dead, "killed");
          assert.equal(its.filter((b) => !b.up).length, 0, "no blow of it with the shield down");
        }
      });
    }
  }

  for (let rep = 1; rep <= REPS; rep++) {
    test(`narrow ${rep}: on a bridge one wide over a drop of 30, a calm enderman 24 off: no stare`, { skip: !want("narrow"), timeout: 180_000 }, async () => {
      const bot = arena.bot;
      const B = { x: S.x, y: S.y + 30, z: S.z + 60 };
      const lo = { x: B.x - 6, y: B.y - 32, z: B.z - 6 };
      const hi = { x: B.x + 34, y: B.y + 6, z: B.z + 6 };
      await nether(`forceload add ${lo.x} ${lo.z} ${hi.x} ${hi.z}`);
      await fillN(lo, hi, "air");
      await fillN({ x: lo.x, y: lo.y, z: lo.z }, { x: hi.x, y: lo.y, z: hi.z }, "netherrack");
      await nether(`kill @e[type=!minecraft:player,x=${lo.x},y=${lo.y},z=${lo.z},dx=40,dy=40,dz=12]`);
      // The bridge along x from a platform at the west end, the enderman's platform at the east end.
      await fillN({ x: B.x - 3, y: B.y - 1, z: B.z - 2 }, { x: B.x, y: B.y - 1, z: B.z + 2 }, "netherrack");
      await fillN({ x: B.x, y: B.y - 1, z: B.z }, { x: B.x + 20, y: B.y - 1, z: B.z }, "netherrack");
      await fillN({ x: B.x + 24, y: B.y - 1, z: B.z - 2 }, { x: B.x + 28, y: B.y - 1, z: B.z + 2 }, "netherrack");
      await nether(`tp ${bot.username} ${B.x + 10.5} ${B.y} ${B.z + 0.5} -90 0`);
      await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - (B.x + 10.5)) < 0.5 && bot.blockAt(bot.entity.position.offset(0, -1, 0))?.name === "netherrack", "on the bridge", 30000);
      await kit({ meals: 8 });
      await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
      const w = watchBot();
      const e = await summonEnderman({ x: B.x + 26, y: B.y, z: B.z }, "");
      // 11l, the owner's word: the watcher's hunt is the End run's (z10a-s5 was one); without the mode it looks at none.
      setEndRun(bot, true);
      arena.body.reflexes.start();
      let angryAt = 0;
      const t0 = Date.now();
      try {
        while (Date.now() - t0 < 25_000) {
          const m = bot.entities[e.id];
          if (m && !angryAt && creepy(bot, m)) angryAt = Date.now() - t0;
          await sleep(250);
        }
      } finally {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        setEndRun(bot, false);
      }
      w.stop();
      const stares = w.watch.filter((d) => d.hunt && d.stared).length;
      const held = [...new Set(w.watch.filter((d) => d.held).map((d) => String(d.held)))];
      const takenOn = w.reactions.filter((r) => / endermen: /.test(r));
      result("narrow", rep, { stares, takenOn: takenOn.length, angryAfterMs: angryAt || null, held, fell: bot.entity.position.y < B.y - 2, died: w.died, reactions: w.reactions.slice(0, 6) });
      await nether(`kill @e[type=minecraft:enderman,tag=${TAG}]`).catch(() => undefined);
      // 10l2: its pearls too (they lay there for later runs' pickup case to count).
      await nether(`kill @e[type=minecraft:item,x=${lo.x},y=${lo.y},z=${lo.z},dx=${hi.x - lo.x},dy=${hi.y - lo.y},dz=${hi.z - lo.z}]`).catch(() => undefined);
      await nether(`forceload remove ${lo.x} ${lo.z} ${hi.x} ${hi.z}`).catch(() => undefined);
      if (CHECK) {
        assert.equal(stares, 0, "no stare on the bridge");
        assert.equal(angryAt, 0, "the enderman not made angry");
      }
    });
  }

  const site = (): SiteFixture => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, "testing", "fixtures", "sites", "10l-z10a-bridge.json.gz"))).toString()) as SiteFixture;
  for (const kind of ["walkback", "refuse", "midbridge"] as const) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`death ${kind} ${rep}: z10a-s5's bridge over the lava sea with an angry enderman`, { skip: !want("death") && !want(`death-${kind}`), timeout: 400_000 }, async () => {
        const bot = arena.bot;
        const fixture = site();
        await laySite((c) => nether(c), fixture);
        // The forest's own endermen kept out of it (they teleport about: a blow of one of them is no measure of this one).
        const AREA = "x=150,y=20,z=550,dx=120,dy=40,dz=90";
        const sweep = (): Promise<unknown> => nether(`kill @e[type=minecraft:enderman,tag=!${TAG},${AREA}]`).catch(() => undefined);
        await nether(`kill @e[type=!minecraft:player,x=172,y=26,z=580,dx=54,dy=30,dz=32]`);
        await sweep();
        if (kind === "refuse" || kind === "midbridge") {
          // As at 227.35, before the bot's bridge: no bridge yet (the lava sea's top at y 31, air over it); a clear view
          // east along the row to a pillar 27 off, where the angry enderman stands.
          await fillN({ x: 182, y: 32, z: 592 }, { x: 206, y: 32, z: 592 }, "air");
          await nether("fill 223 35 589 236 42 595 minecraft:air");
          await nether("fill 234 33 592 234 37 592 minecraft:netherrack");
        }
        const start = kind === "walkback" ? { x: 196.5, y: 33, z: 592.5 } : { x: 207.5, y: 33, z: 592.5 };
        // midbridge: z10a-s5's own moment: the model's goTo bridging over the lava sea, an enderman of the shore turned
        // angry at the bot when it is 12 out on its bridge (the run's was angry from before; here the blow of 1 makes it so).
        await nether(`tp ${bot.username} ${start.x} ${start.y} ${start.z} 90 0`);
        await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.onGround && Math.abs(bot.entity.position.x - start.x) < 0.5 && bot.blockAt(bot.entity.position.offset(0, -1, 0))?.boundingBox === "block", "at the place", 30000);
        await kit({ meals: 8, helmet: false });
        await h.give("netherrack", 64);
        await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
        await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
        await sleep(1000);
        const w = watchBot();
        let lava = 0;
        const onReaction = (d: { name: string }): void => {
          if (d.name === "escape_lava") lava += 1;
        };
        bot.on("reaction_start" as never, onReaction as never);
        let e: Entity;
        let keepAngry: ReturnType<typeof setInterval> | null = null;
        let angry: boolean;
        if (kind === "walkback") {
          e = await summonEnderman({ x: 213, y: 34, z: 590 }, "");
          angry = await anger(lastTag, e);
        } else if (kind === "midbridge") {
          e = await summonEnderman({ x: 217, y: 34, z: 594 }, "");
          angry = false;
        } else {
          // On the pillar 27 off, still (NoAI: it neither comes nor teleports), held angry by the bot (threats.ts provoke,
          // as after the reflexes' look at 226.2 that left z10a-s5's enderman angry 27 to 30 off).
          e = await summonEnderman({ x: 234, y: 38, z: 592 }, "NoAI:1b");
          const { provoke } = await import("./threats");
          const keep = (): void => {
            const m = bot.entities[e.id];
            if (m) provoke(bot, m);
          };
          keep();
          keepAngry = setInterval(keep, 5000);
          angry = true;
        }
        const areaSweep = setInterval(() => void sweep(), 3000);
        arena.body.reflexes.start();
        const t0 = Date.now();
        const deathsBefore = deaths;
        let r: Awaited<ReturnType<typeof arena.body.runProgram>>;
        try {
          const goal = kind === "walkback" ? "{ x: 214, y: 34, z: 594 }" : "{ x: 170, z: 600 }";
          const program = arena.body.runProgram(`return await mc.goTo(${goal}, { range: ${kind === "walkback" ? 2 : 6}, timeoutMs: 60000 });`, { timeoutMs: 70_000 });
          if (kind === "midbridge") {
            const out = Date.now() + 60_000;
            while (Date.now() < out && bot.entity.position.x > 195.5) await sleep(200);
            if (bot.entity.position.x <= 195.5 && bot.entities[e.id]) angry = await anger(lastTag, e);
          }
          r = await program;
          // The reflexes' fight after the walk, a while.
          const until = Date.now() + 20_000;
          while (Date.now() < until && bot.entities[e.id] && deaths === deathsBefore) await sleep(500);
        } finally {
          clearInterval(areaSweep);
          if (keepAngry) clearInterval(keepAngry);
          arena.body.reflexes.stop();
          await arena.body.reflexes.settled();
          bot.removeListener("reaction_start" as never, onReaction as never);
        }
        w.stop();
        const p = bot.entity.position;
        result(`death-${kind}`, rep, { angry, program: `${r.status}${r.error ? ` ${r.error.code}: ${r.error.message.slice(0, 160)}` : ""}`, bridging: w.bridges.filter((l) => /bridging \d+/.test(l)).length, bridgeLines: w.bridges.slice(0, 6), lavaEscapes: lava, died: w.died, healthLost: at1(20 - w.lowest), killed: !bot.entities[e.id], blowsBlocked: w.blocked, blowsTaken: w.blowsUp + w.blowsDown, at: { x: at1(p.x), y: at1(p.y), z: at1(p.z) }, seconds: Math.round((Date.now() - t0) / 1000), reactions: w.reactions.slice(0, 8) });
        await nether(`kill @e[type=minecraft:enderman,tag=${TAG}]`).catch(() => undefined);
        await nether(`kill @e[type=#minecraft:boat,x=172,y=26,z=580,dx=80,dy=30,dz=32]`).catch(() => undefined);
        if (CHECK) {
          assert.ok(!w.died, "alive");
          assert.equal(lava, 0, "never in the lava");
          if (kind === "refuse") assert.equal(w.bridges.filter((l) => /bridging \d+/.test(l)).length, 0, "no bridge begun with an angry enderman about");
        }
      });
    }
  }
});
