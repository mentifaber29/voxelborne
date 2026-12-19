// Server drills of round swim1 (docs/phases/swim1.md; the owner's word of 2026-12-08: across water the bot swims as a player
// does, sprint-swimming in the swimming pose just under the surface, not floating at the surface at walking pace; above all
// fast in a flight). A channel of still water built in the sky (a platform walled with barrier, no way round), W wide and D
// deep, between a near bank level with the water's top and a far bank level with it or one high; the bot 3 before the water
// on the near bank; one program as a model writes it, the reflexes on. Each rep one MEASURE line:
//   arrived (the far bank's ground) and when, the seconds with the feet in water and the blocks a second across there,
//   the time in the swimming pose (the client's, and the server's pose as it sends it), the lowest air and the air
//   reflex's reactions, the server's corrections (a position packet: a rubber band), the blocks placed, the hurts.
// The drills (SWIM1, a comma list; all by default):
//   river-5, river-7, river-12, sea-12, sea-30: goTo a block on the far bank (the pathfinder's way), river 3 deep, sea 10;
//   sea-12-xz, sea-30-xz: goTo by column (the swim's own way across, swim.ts swimAcross, from 8 on the line);
//   drowned-12: river 12, a drowned (no trident) in the water 3 beside the way at its middle, by day;
//   bank1: river 7, the far bank one high over the water's top (out of the water onto it);
//   shallow: a pool 1 deep and 10 long across the way (feet wet, eyes out);
//   collect: river 7, oak logs on the far bank only, mc.collect("oak_log", 1) (a gathering's walk with a leg through water);
//   flee-1, flee-2: the bot afloat 8 out in a sea 10 deep, one or two drowned (no trident) 4 further out, no program, the
//   reflexes on for 25 s: the flight's MEASURE line (hurts, lowest health, the nearest drowned's distance, when on land);
//   flee-far-1, flee-far-2: the same 16 out, the drowned 2.5 further out.
// SWIM1_REPS (default 6) the reps; SWIM1_LOG a directory for the per-tick samples; SWIM1_ARM the arm: `line` (swimFastKnobs
// all off), `fix` (all on), `fixnd` (all on but `drowned`), anything else the knobs as they are.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test, type TestContext } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { eyesInWater, holdsWater } from "./breathing";
import { inventoryCount } from "./items";
import { swimFastKnobs } from "./swimFast";
import { isSwimming } from "./underwater";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const REPS = Number(process.env.SWIM1_REPS ?? 6);
const ONLY = (process.env.SWIM1 ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const LOG_DIR = process.env.SWIM1_LOG ?? "";
const ARM = process.env.SWIM1_ARM ?? "base";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

// The platform: x 9700 to 9724, z 9500 to 9560, its ground's top at y 210 (the feet at 211), barrier walls round it.
const B = { x0: 9700, x1: 9724, z0: 9500, z1: 9560, y: 210 };
const WATER_Z = 9510;
const WALK_X = 9712;
/** The far bank's first row (the channel's width laid last). */
let FAR_BANK = WATER_Z + 7;

before(async () => {
  if (ARM === "line") Object.assign(swimFastKnobs, { pose: false, walks: false, ownSwim: false, breath: false, drowned: false, hitEnds: false });
  if (ARM === "fix") Object.assign(swimFastKnobs, { pose: true, walks: true, ownSwim: true, breath: true, drowned: true, hitEnds: true });
  if (ARM === "fixnd") Object.assign(swimFastKnobs, { pose: true, walks: true, ownSwim: true, breath: true, drowned: false, hitEnds: true });
  arena = await openArena("Swim1Bot");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await cmd("time set day").catch(() => undefined);
  await ow(`kill @e[tag=drillswim1]`).catch(() => undefined);
  await ow(`forceload remove ${B.x0 - 8} ${B.z0 - 8} ${B.x1 + 8} ${B.z1 + 8}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const out = await ow(`fill ${x0} ${y0} ${z0} ${x1} ${y1} ${z1} ${block}`);
    if (!/not loaded/i.test(out)) return;
    await sleep(200);
  }
}

let platformLaid = false;
interface Layout {
  width: number;
  depth: number;
  /** The far bank's top over the water's top cell (0: level with it). */
  far: number;
  /** A pool this deep laid across the way on dry ground (shallow) instead of the channel. */
  shallow?: boolean;
}

/** The platform with the channel (or the shallow pool) across it. */
async function layWater(l: Layout): Promise<void> {
  FAR_BANK = WATER_Z + l.width;
  const bot = arena.bot;
  await cmd("effect give {bot} minecraft:slow_falling 30 0 true");
  if (!platformLaid) {
    await ow(`forceload add ${B.x0 - 8} ${B.z0 - 8} ${B.x1 + 8} ${B.z1 + 8}`);
    await ow(`tp {bot} ${WALK_X + 0.5} ${B.y + 20} ${WATER_Z - 4.5}`);
    await eventually(() => !!bot.blockAt(new Vec3(WALK_X, B.y, B.z1)) && !!bot.blockAt(new Vec3(WALK_X, B.y, B.z0)), "the platform's chunks in", 30000);
    platformLaid = true;
  } else await ow(`tp {bot} ${WALK_X + 0.5} ${B.y + 14} ${WATER_Z - 4.5}`);
  await ow(`kill @e[tag=drillswim1]`).catch(() => undefined);
  const bottom = B.y - 12;
  for (let z = B.z0; z <= B.z1; z += 20) await fill(B.x0, B.y + 1, z, B.x1, B.y + 10, Math.min(B.z1, z + 19), "air");
  for (const [x0, z0, x1, z1] of [[B.x0 - 1, B.z0 - 1, B.x1 + 1, B.z0 - 1], [B.x0 - 1, B.z1 + 1, B.x1 + 1, B.z1 + 1], [B.x0 - 1, B.z0, B.x0 - 1, B.z1], [B.x1 + 1, B.z0, B.x1 + 1, B.z1]]) await fill(x0, bottom, z0, x1, B.y + 8, z1, "barrier");
  for (let z = B.z0; z <= B.z1; z += 20) await fill(B.x0, bottom, z, B.x1, B.y - 1, Math.min(B.z1, z + 19), "stone");
  for (let z = B.z0; z <= B.z1; z += 20) await fill(B.x0, B.y, z, B.x1, B.y, Math.min(B.z1, z + 19), "grass_block");
  if (l.shallow) {
    // The pool: its water in the ground's top row (the feet in it, the eyes out), its floor the stone under.
    await fill(B.x0, B.y, WATER_Z, B.x1, B.y, FAR_BANK - 1, "water");
  } else {
    if (l.far > 0) for (let z = FAR_BANK; z <= B.z1; z += 20) await fill(B.x0, B.y + 1, z, B.x1, B.y + l.far, Math.min(B.z1, z + 19), "grass_block");
    const bed = B.y - l.depth;
    await fill(B.x0, bed + 1, WATER_Z, B.x1, B.y, FAR_BANK - 1, "water");
  }
  await sleep(1000);
  for (const type of ["item", "drowned", "squid", "salmon", "cod", "glow_squid", "zombie", "skeleton", "creeper", "spider"]) await ow(`kill @e[type=${type},x=${WALK_X},y=${B.y},z=${WATER_Z},distance=..80]`).catch(() => undefined);
}

type Kit = Array<[string, number]>;
/** A mid-run kit: blocks to bridge with (the 13f rule keeps them off open water), armour, a sword, food, a door. */
const RUN_KIT: Kit = [["cobblestone", 64], ["stone_sword", 1], ["iron_pickaxe", 1], ["cooked_porkchop", 6], ["oak_door", 1]];

async function kit(extra: Kit = []): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of [...RUN_KIT, ...extra]) await cmd(`give {bot} minecraft:${item} ${n}`);
  for (const [slot, item] of [["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await eventually(() => inventoryCount(bot, "cobblestone") >= 64 && inventoryCount(bot, "stone_sword") >= 1, "the kit", 8000);
}

async function fresh(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await sleep(300);
  await cmd("time set day");
  await cmd("weather clear");
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
}

async function placeBot(at: { x: number; y: number; z: number }): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} 0 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 1.5 && !!bot.entity.onGround, "the bot at its start", 10000);
  await cmd("effect clear {bot} minecraft:slow_falling");
  await sleep(800);
}

/** The server's pose of the bot as it sends it (its own entity's data): 3 is SWIMMING. */
function watchServerPose(): { pose: () => number; stop: () => void } {
  const bot = arena.bot;
  const keys = (bot.registry.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined>).player?.metadataKeys ?? [];
  const at = keys.indexOf("pose");
  let pose = 0;
  const on = (packet: { entityId: number; metadata: Array<{ key: number; value: unknown }> }): void => {
    if (!bot.entity || packet.entityId !== bot.entity.id) return;
    for (const m of packet.metadata) if (m.key === at) pose = typeof m.value === "number" ? m.value : Number(m.value) || 0;
  };
  bot._client.on("entity_metadata", on);
  return { pose: () => pose, stop: () => bot._client.removeListener("entity_metadata", on) };
}

interface Measured {
  alive: boolean;
  arrived: number | null;
  /** Ticks with the feet's cell in water, and the way across made in them (z). */
  wetS: number;
  wetSpeed: number;
  /** Ticks in the swimming pose: the client's, the server's. */
  poseS: number;
  serverPoseS: number;
  lowestAir: number;
  /** The air reflex's reactions (surface, breath) and all reactions. */
  airReactions: number;
  reactions: string[];
  corrections: number;
  placed: number;
  lowest: number;
  hurts: number;
  at: Vec3;
  program: string;
}

/** The reflexes on and the program run once, `ms` at most: when it reached the far bank's ground, and the rest. */
async function measure(label: string, ms: number, program: string, arrivedAt: (p: Vec3) => boolean): Promise<Measured> {
  const bot = arena.bot;
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  bot.once("death", onDeath);
  let lowest = bot.health;
  let hurts = 0;
  let lastHealth = bot.health;
  const onHealth = (): void => {
    if (bot.health < lastHealth - 0.01) hurts++;
    lastHealth = bot.health;
    lowest = Math.min(lowest, bot.health);
  };
  bot.on("health", onHealth);
  let corrections = 0;
  const onForced = (): void => {
    corrections++;
    samples.push(`${stamp()} FORCED MOVE to ${bot.entity.position.x.toFixed(2)},${bot.entity.position.y.toFixed(2)},${bot.entity.position.z.toFixed(2)}`);
  };
  bot.on("forcedMove", onForced);
  const server = watchServerPose();
  const before = inventoryCount(bot, "cobblestone");
  const samples: string[] = [];
  const t0 = Date.now();
  const stamp = (): string => ((Date.now() - t0) / 1000).toFixed(2);
  let wetTicks = 0;
  let wetFromZ: number | null = null;
  let wetToZ = 0;
  let poseTicks = 0;
  let serverPoseTicks = 0;
  let lowestAir = 20;
  let arrived: number | null = null;
  const onTick = (): void => {
    const p = bot.entity.position;
    const wet = holdsWater(bot.blockAt(p.floored()));
    if (wet) {
      wetTicks++;
      if (wetFromZ === null) wetFromZ = p.z;
      wetToZ = p.z;
    }
    if (isSwimming(bot)) poseTicks++;
    if (server.pose() === 3) serverPoseTicks++;
    lowestAir = Math.min(lowestAir, bot.oxygenLevel ?? 20);
    if (arrived === null && arrivedAt(p) && bot.entity.onGround) arrived = Number(stamp());
    if (LOG_DIR) {
      const c = bot.controlState;
      const keys = (["forward", "back", "jump", "sneak", "sprint"] as const).filter((k) => c[k]).map((k) => k[0]).join("") || "-";
      const e = bot.entity as unknown as { isInWater?: boolean };
      samples.push(`${stamp()} ${p.x.toFixed(2)} ${p.y.toFixed(3)} ${p.z.toFixed(2)} v ${Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z).toFixed(3)} ${bot.entity.velocity.y.toFixed(3)} ${bot.entity.onGround ? "g" : "a"}${e.isInWater ? "W" : ""} eyes:${eyesInWater(bot) ? "W" : "air"} pose:${isSwimming(bot) ? "S" : "-"}/${server.pose()} pitch:${bot.entity.pitch.toFixed(2)} keys:${keys} air:${bot.oxygenLevel} hp:${bot.health.toFixed(1)}`);
    }
  };
  bot.on("physicsTick", onTick);
  const unwatch = watchPath(bot, (line) => samples.push(`${stamp()} ${line}`));
  const cursor = arena.body.events.cursor();
  let outcome = "running";
  let ended = false;
  try {
    arena.body.reflexes.start();
    const run = arena.body.runProgram(program, { timeoutMs: ms }).then(
      (r) => {
        outcome = `${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 300)}` : ""}${(r as { value?: unknown }).value !== undefined ? ` ${JSON.stringify((r as { value?: unknown }).value).slice(0, 400)}` : ""}`;
        ended = true;
      },
      (e: unknown) => {
        outcome = `threw: ${String(e)}`;
        ended = true;
      }
    );
    while (Date.now() - t0 < ms + 5000 && !died && !ended) await sleep(100);
    if (!ended) arena.body.interrupt("the drill's time is up");
    await Promise.race([run, sleep(8000)]);
  } finally {
    bot.removeListener("death", onDeath);
    bot.removeListener("health", onHealth);
    bot.removeListener("forcedMove", onForced);
    bot.removeListener("physicsTick", onTick);
    unwatch();
    server.stop();
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const reflexes = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 160)}`] : []));
  const airReactions = reflexes.filter((r) => /^(surface|breath|air)/.test(r)).length;
  const placed = Math.max(0, before - inventoryCount(bot, "cobblestone"));
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${ARM}-${label}.txt`), [`program ${outcome}`, `placed ${placed}`, ...reflexes, "", ...samples].join("\n"));
  }
  const wetS = wetTicks / 20;
  const wetSpeed = wetS > 0 && wetFromZ !== null ? Math.abs(wetToZ - wetFromZ) / wetS : 0;
  return {
    alive: !died,
    arrived,
    wetS,
    wetSpeed,
    poseS: poseTicks / 20,
    serverPoseS: serverPoseTicks / 20,
    lowestAir,
    airReactions,
    reactions: reflexes,
    corrections,
    placed,
    lowest,
    hurts,
    at: bot.entity.position.clone(),
    program: outcome
  };
}

const r1 = (n: number): string => n.toFixed(1);

function said(name: string, rep: number, m: Measured): string {
  return `MEASURE ${ARM} ${name} rep ${rep}: ${m.alive ? "alive" : "DEAD"}, ${m.arrived !== null ? `arrived after ${m.arrived} s` : "NOT across"}, in water ${r1(m.wetS)} s at ${r1(m.wetSpeed)} b/s, pose ${r1(m.poseS)} s (server ${r1(m.serverPoseS)} s), lowest air ${m.lowestAir}, air reactions ${m.airReactions}, corrections ${m.corrections}, placed ${m.placed}, lowest health ${r1(m.lowest)}, hurts ${m.hurts}, at (${r1(m.at.x)}, ${r1(m.at.y)}, ${r1(m.at.z)}); program ${m.program.slice(0, 300)}; ${m.reactions.join(" | ") || "no reflex"}`;
}

/** goTo a block on the far bank 4 past the water (the pathfinder's way), or the column there. */
function crossing(far: number, byColumn: boolean): string {
  return byColumn
    ? `const r = await mc.goTo({x: ${WALK_X + 0.5}, z: ${FAR_BANK + 4.5}}, {range: 2, timeoutMs: 60000}).catch(e => String(e.message || e).slice(0, 300)); return {r, pos: mc.observe().position};`
    : `const r = await mc.goTo({x: ${WALK_X}, y: ${B.y + 1 + far}, z: ${FAR_BANK + 4}}, {range: 1, timeoutMs: 60000}).catch(e => String(e.message || e).slice(0, 300)); return {r, pos: mc.observe().position};`;
}

interface DrillSpec {
  layout: Layout;
  program: () => string;
  drowned?: boolean;
  setup?: () => Promise<void>;
  /** Arrived: the far bank's ground, or the drill's own test. */
  arrivedAt?: (p: Vec3) => boolean;
  ms?: number;
}

async function drill(t: TestContext, name: string, spec: DrillSpec): Promise<Measured[]> {
  const out: Measured[] = [];
  for (let rep = 0; rep < REPS; rep++) {
    await fresh();
    await layWater(spec.layout);
    await kit();
    await spec.setup?.();
    await placeBot({ x: WALK_X + 0.5, y: B.y + 1, z: WATER_Z - 3.5 });
    if (spec.drowned) {
      const mid = WATER_Z + Math.floor(spec.layout.width / 2);
      const s = await ow(`summon minecraft:drowned ${WALK_X + 3.5} ${B.y - 1} ${mid + 0.5} {IsBaby:0b,PersistenceRequired:1b,Tags:["drillswim1"]}`);
      assert.match(s, /Summoned/, s);
      await ow(`item replace entity @e[tag=drillswim1,limit=1] weapon.mainhand with minecraft:air`);
      await sleep(500);
    }
    const arrivedAt = spec.arrivedAt ?? ((p: Vec3) => p.z >= FAR_BANK + 0.4);
    const m = await measure(`${name}-${rep + 1}`, spec.ms ?? 60000, spec.program(), arrivedAt);
    t.diagnostic(said(name, rep + 1, m));
    out.push(m);
    await ow(`kill @e[tag=drillswim1]`).catch(() => undefined);
  }
  return out;
}

/** Every rep alive and across, nothing placed over the water. */
function holds(ms: Measured[]): void {
  for (const m of ms) {
    assert.ok(m.alive, `alive: ${m.reactions.join(" | ")}`);
    assert.ok(m.arrived !== null, `across: ${m.program}`);
    assert.equal(m.placed, 0, `no block placed (${m.placed}): ${m.program}`);
  }
}

/** The plugin's plans and resets into the samples (a way turned back in the water is read there); the stop. */
function watchPath(bot: Bot, push: (line: string) => void): () => void {
  const onReset = (reason: unknown): void => push(`PATH RESET ${String(reason)}`);
  const onUpdate = (r: { status?: string; path?: Array<{ x: number; y: number; z: number }> }): void => {
    const first = r.path?.[0];
    push(`PATH ${r.status} ${r.path?.length ?? 0}${first ? ` from ${first.x},${first.y},${first.z}` : ""}`);
  };
  bot.on("path_reset" as never, onReset as never);
  bot.on("path_update" as never, onUpdate as never);
  return () => {
    bot.removeListener("path_reset" as never, onReset as never);
    bot.removeListener("path_update" as never, onUpdate as never);
  };
}

interface Flight {
  alive: boolean;
  /** When the body first stood on land (the ground, the feet out of water), seconds from the start. */
  landed: number | null;
  hurts: number;
  lowest: number;
  /** The nearest drowned's distance: the least over the flight. */
  nearest: number;
  poseS: number;
  serverPoseS: number;
  /** Seconds with the feet in water, and the blocks a second made there. */
  wetS: number;
  wetSpeed: number;
  lowestAir: number;
  corrections: number;
  reactions: string[];
}

/** No program: the reflexes on for `ms`; the flight from the drowned as it goes. */
async function measureFlight(label: string, ms: number): Promise<Flight> {
  const bot = arena.bot;
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  bot.once("death", onDeath);
  let lowest = bot.health;
  let hurts = 0;
  let lastHealth = bot.health;
  const onHealth = (): void => {
    if (bot.health < lastHealth - 0.01) hurts++;
    lastHealth = bot.health;
    lowest = Math.min(lowest, bot.health);
  };
  bot.on("health", onHealth);
  let corrections = 0;
  const onForced = (): void => {
    corrections++;
  };
  bot.on("forcedMove", onForced);
  const server = watchServerPose();
  const samples: string[] = [];
  const t0 = Date.now();
  const stamp = (): string => ((Date.now() - t0) / 1000).toFixed(2);
  let nearest = Infinity;
  let landed: number | null = null;
  let poseTicks = 0;
  let serverPoseTicks = 0;
  let wetTicks = 0;
  let wetWay = 0;
  let last: Vec3 | null = null;
  let lowestAir = 20;
  const onTick = (): void => {
    const p = bot.entity.position;
    const drowned = Object.values(bot.entities).filter((e) => e.name === "drowned" && e.isValid !== false);
    const d = drowned.length ? Math.min(...drowned.map((e) => e.position.distanceTo(p))) : Infinity;
    nearest = Math.min(nearest, d);
    const wet = holdsWater(bot.blockAt(p.floored()));
    if (wet) {
      wetTicks++;
      if (last) wetWay += Math.hypot(p.x - last.x, p.z - last.z);
    }
    last = p.clone();
    if (landed === null && !wet && bot.entity.onGround) landed = Number(stamp());
    if (isSwimming(bot)) poseTicks++;
    if (server.pose() === 3) serverPoseTicks++;
    lowestAir = Math.min(lowestAir, bot.oxygenLevel ?? 20);
    if (LOG_DIR) {
      const c = bot.controlState;
      const keys = (["forward", "back", "jump", "sneak", "sprint"] as const).filter((k) => c[k]).map((k) => k[0]).join("") || "-";
      samples.push(`${stamp()} ${p.x.toFixed(2)} ${p.y.toFixed(3)} ${p.z.toFixed(2)} v ${Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z).toFixed(3)} ${bot.entity.velocity.y.toFixed(3)} ${bot.entity.onGround ? "g" : "a"} pose:${isSwimming(bot) ? "S" : "-"}/${server.pose()} pitch:${bot.entity.pitch.toFixed(2)} keys:${keys} drowned:${Number.isFinite(d) ? d.toFixed(1) : "-"} air:${bot.oxygenLevel} hp:${bot.health.toFixed(1)}`);
    }
  };
  bot.on("physicsTick", onTick);
  const unwatch = watchPath(bot, (line) => samples.push(`${stamp()} ${line}`));
  const cursor = arena.body.events.cursor();
  try {
    arena.body.reflexes.start();
    while (Date.now() - t0 < ms && !died) await sleep(100);
  } finally {
    bot.removeListener("death", onDeath);
    bot.removeListener("health", onHealth);
    bot.removeListener("forcedMove", onForced);
    bot.removeListener("physicsTick", onTick);
    unwatch();
    server.stop();
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const reactions = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 160)}`] : []));
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${ARM}-${label}.txt`), [...reactions, "", ...samples].join("\n"));
  }
  const wetS = wetTicks / 20;
  return { alive: !died, landed, hurts, lowest, nearest, poseS: poseTicks / 20, serverPoseS: serverPoseTicks / 20, wetS, wetSpeed: wetS > 0 ? wetWay / wetS : 0, lowestAir, corrections, reactions };
}

function saidFlight(name: string, rep: number, m: Flight): string {
  return `MEASURE ${ARM} ${name} rep ${rep}: ${m.alive ? "alive" : "DEAD"}, ${m.landed !== null ? `on land after ${m.landed} s` : "NOT on land"}, hurts ${m.hurts}, lowest health ${r1(m.lowest)}, nearest drowned ${r1(m.nearest)}, in water ${r1(m.wetS)} s at ${r1(m.wetSpeed)} b/s, pose ${r1(m.poseS)} s (server ${r1(m.serverPoseS)} s), lowest air ${m.lowestAir}, corrections ${m.corrections}; ${m.reactions.join(" | ") || "no reflex"}`;
}

/** The bot afloat `out` out in a sea 10 deep (the near bank behind it), `count` drowned `behind` further out; the flight for 25 s. */
async function flightDrill(t: TestContext, name: string, count: number, out0 = 8, behind = 4): Promise<Flight[]> {
  const out: Flight[] = [];
  const bot = arena.bot;
  for (let rep = 0; rep < REPS; rep++) {
    await fresh();
    await layWater({ width: 30, depth: 10, far: 0 });
    await kit();
    const at = new Vec3(WALK_X + 0.5, B.y + 0.1, WATER_Z + out0 + 0.5);
    await ow(`tp {bot} ${at.x} ${at.y} ${at.z} 0 0`);
    await eventually(() => bot.entity.position.distanceTo(at) < 1.5, "the bot afloat at its start", 10000);
    await cmd("effect clear {bot} minecraft:slow_falling");
    for (let i = 0; i < count; i++) {
      const s = await ow(`summon minecraft:drowned ${WALK_X + 0.5 + i * 2} ${B.y - 1} ${WATER_Z + out0 + behind + 0.5} {IsBaby:0b,PersistenceRequired:1b,Tags:["drillswim1"]}`);
      assert.match(s, /Summoned/, s);
    }
    await ow(`item replace entity @e[tag=drillswim1] weapon.mainhand with minecraft:air`);
    await sleep(300);
    const m = await measureFlight(`${name}-${rep + 1}`, 25000);
    t.diagnostic(saidFlight(name, rep + 1, m));
    out.push(m);
    await ow(`kill @e[tag=drillswim1]`).catch(() => undefined);
  }
  return out;
}

describe("swim1: across water as a player swims (the owner, 2026-12-08)", () => {
  for (const [name, width, depth, byColumn] of [
    ["river-5", 5, 3, false],
    ["river-7", 7, 3, false],
    ["river-12", 12, 3, false],
    ["sea-12", 12, 10, false],
    ["sea-30", 30, 10, false],
    ["sea-12-xz", 12, 10, true],
    ["sea-30-xz", 30, 10, true]
  ] as const) {
    test(`${name}: goTo ${byColumn ? "by column" : "a block"} across ${width} of water ${depth} deep: across, alive, nothing placed`, { skip: !want(name) }, async (t) => {
      holds(await drill(t, name, { layout: { width, depth, far: 0 }, program: () => crossing(0, byColumn) }));
    });
  }

  test("drowned-12: river 12, a drowned in the water beside the way, by day: across, alive", { skip: !want("drowned-12") }, async (t) => {
    const ms = await drill(t, "drowned-12", { layout: { width: 12, depth: 3, far: 0 }, program: () => crossing(0, false), drowned: true });
    for (const m of ms) assert.ok(m.alive, `alive: ${m.reactions.join(" | ")}`);
  });

  // A measure, not a rule: the way out onto a bank one over the water is the line's (a step set or dug in by the goTo's way
  // out of the water, or a timeout: the line 2 of 6 across), and this round does not change it (the record's open points).
  test("bank1: river 7, the far bank one high: out of the water onto it (measured)", { skip: !want("bank1") }, async (t) => {
    const ms = await drill(t, "bank1", { layout: { width: 7, depth: 3, far: 1 }, program: () => crossing(1, false) });
    for (const m of ms) assert.ok(m.alive, `alive: ${m.reactions.join(" | ")}`);
  });

  test("shallow: a pool 1 deep and 10 long across the way: through it", { skip: !want("shallow") }, async (t) => {
    holds(await drill(t, "shallow", { layout: { width: 10, depth: 1, far: 0, shallow: true }, program: () => crossing(0, false) }));
  });

  test("collect: river 7, oak logs on the far bank only: mc.collect walks across and gets one", { skip: !want("collect") }, async (t) => {
    const logs = async (): Promise<void> => {
      for (const dx of [-2, 0, 2]) await fill(WALK_X + dx, B.y + 1, FAR_BANK + 5, WALK_X + dx, B.y + 3, FAR_BANK + 5, "oak_log");
    };
    const ms = await drill(t, "collect", {
      layout: { width: 7, depth: 3, far: 0 },
      setup: logs,
      program: () => `const r = await mc.collect("oak_log", 1, {maxDistance: 32}).catch(e => String(e.message || e).slice(0, 300)); return {r, logs: mc.inventory()["oak_log"] ?? 0, pos: mc.observe().position};`
    });
    for (const m of ms) {
      assert.ok(m.alive, `alive: ${m.reactions.join(" | ")}`);
      assert.ok(m.arrived !== null, `across: ${m.program}`);
    }
  });

  for (const [name, count, out0, behind] of [["flee-1", 1, 8, 4], ["flee-2", 2, 8, 4], ["flee-far-1", 1, 16, 2.5], ["flee-far-2", 2, 16, 2.5]] as const) {
    test(`${name}: afloat ${out0} out in a sea, ${count} drowned ${behind} further out: the flight to land, alive`, { skip: !want(name) }, async (t) => {
      const ms = await flightDrill(t, name, count, out0, behind);
      for (const m of ms) assert.ok(m.alive, `alive: ${m.reactions.join(" | ")}`);
    });
  }
});
