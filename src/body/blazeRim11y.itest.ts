// Round 11y on the server (docs/phases/11y.md): z11c-s2r2's death (the line 2f602f6, server 2, 2026-11-27, "tried to swim
// in lava to escape Blaze"). In the Nether in full iron with a shield in the off hand, 7 ender pearls and 75 netherrack, the
// pearl hunt's walks had towered the bot 7 up from a soul sand islet in the lava sea and put out two blocks at y 42; it stood on
// the second (-2108, 42, 2326), its west edge 0.5 off, the lava sea 13 under the open column beside it, through the model's
// turn. A blaze on the fortress's wall (-2086.7, 54, 2328.3), 21 east and 11 up, fired: the guard saw the small fireball only
// 8.4 off (incomingProjectile looks within 12), raised the shield 0.25 s before the hit (a raised shield blocks after a
// quarter second), and the open hit pushed the bot 0.9 west, over the edge; escape_lava's pearl came 2.75 s after (its settle
// and aim), the bot at 8 and the lava's hurts in its flight: dead as it landed (the landing's 5). The place is server 2's own
// world (the death's, kept), the fixture 11y-z11c-rim read there after the death; patched back before each rep.
//
// Cases (BLAZE11Y names them, a comma list, all by default; BLAZE11Y_REPS the reps of each, default 1):
//   stand    the run's stand (-2107.5, 43, 2326.5), a blaze with its AI where the run's fired from (it charges and fires its
//            volleys of three at the bot, with vanilla's spread); the model's rhythm: mc.wait 6 s, a turn of 8 s, again; 45 s.
//   shots    the same stand, a blaze without AI there (seen, it does not fire), the drill's own volleys from its muzzle at the
//            bot's middle (three, 0.3 s apart, every 6 s from 2 s on: a blaze's start, 0.1 a tick along, acceleration 0.1);
//            every one comes at the bot; 30 s.
//   pillar   a pillar of netherrack one wide out of the lava sea (-2090, 26..42, 2308), its top's feet at 43, open on every side
//            down to the lava, the blaze with its AI at the run's place 20 off and 11 up; the model's rhythm; 45 s.
//   pshots   the same pillar under the drill's volleys from the blaze's muzzle (a blaze without AI there); 30 s.
//   lava     the run's fall: the bot let go in the air over the open column west of the stand (-2108.7, 43, 2326.5), 13 down
//            into the lava sea, 7 pearls carried; escape_lava's pearl: when, the health at the throw and on landing; 12 s.
// One MEASURE line a rep. Asserted (BLAZE11Y_ASSERT, default on): alive; for the stand cases no fall into the lava.
// Run with: npx tsx tools/coordinator/lockrun.ts 2 "11y drill" --limit 40 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/blazeRim11y.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { Entity } from "prismarine-entity";
import type { Vec3Like } from "../core/worldState";
import { recordFalls, type FallRecord } from "./fallLog";
import { soundName } from "./hearing";
import { inLavaNow } from "./lavaEscape";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, siteCells, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.BLAZE11Y ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.BLAZE11Y_REPS ?? 1);
const CHECK = process.env.BLAZE11Y_ASSERT !== "0";
const TREE = process.env.BLAZE11Y_TREE ?? "fix";
const TAG = "blazerim11y";

let arena: Arena;
const h = arenaHelpers(() => arena);
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const falls: FallRecord[] = [];
let deaths = 0;
/** The bot's own velocity packets, read raw (blocks a tick). */
const pushes: Array<{ t: number; x: number; y: number; z: number }> = [];

const SITE = readSite("11y-z11c-rim");
const BOX = `x=${SITE.kept.x0},y=${SITE.kept.y0},z=${SITE.kept.z0},dx=${SITE.kept.x1 - SITE.kept.x0},dy=${SITE.kept.y1 - SITE.kept.y0 + 20},dz=${SITE.kept.z1 - SITE.kept.z0}`;
/** Ghasts and their fireballs within 100 of the place (the lava sea is open). */
const GHASTS = "x=-2210,y=0,z=2225,dx=200,dy=128,dz=200";

/** The run's stand (on (-2108, 42, 2326), its west edge 0.5 off), the blaze where it fired from (on the fortress's wall). */
const STAND = { x: -2107.5, y: 43, z: 2326.5 };
const BLAZE_AT = { x: -2086.7, y: 54, z: 2328.3 };
/** A pillar one wide out of the lava sea in the blaze's sight (the fixture: lava at 31 and open air over it in its 3x3). */
const PILLAR = { x: -2090, z: 2308, y0: 26, top: 42 };
const PILLAR_STAND = { x: PILLAR.x + 0.5, y: PILLAR.top + 1, z: PILLAR.z + 0.5 };
/** The run's fall: in the air over the open column west of the stand. */
const FALL_AT = { x: -2108.7, y: 43, z: 2326.5 };

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${TREE} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("BlazeRimBot");
  useArena(arena);
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  const client = (arena.bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  client.on("entity_velocity", (p) => {
    const v = p.velocity as { x: number; y: number; z: number } | undefined;
    if (!arena.bot.entity || p.entityId !== arena.bot.entity.id || !v) return;
    if (Math.hypot(v.x, v.z) >= 0.05) pushes.push({ t: Date.now(), x: v.x, y: v.y, z: v.z });
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await clearPillar().catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await unloadSite((c) => nether(c), SITE).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
});

/** z11c-s2r2's kit: iron, a diamond sword and pickaxe, a shield in the off hand and one more, 75 netherrack, 7 pearls, food. */
async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("diamond_sword");
  await h.give("diamond_pickaxe");
  await h.give("netherrack", 64);
  await h.give("netherrack", 11);
  await h.give("ender_pearl", 7);
  await h.give("cooked_porkchop", 22);
  await h.give("water_bucket");
  await h.give("cobblestone", 2);
  await h.give("shield", 1);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
  await h.give("shield", 1);
  await eventually(() => arena.bot.inventory.slots[6]?.name === "iron_chestplate", "the armour on");
}

async function heal(): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => arena.bot.health >= 19.9 && arena.bot.food >= 20, "full health and food", 5000).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
}

async function toPlace(p: Vec3Like, yaw = 90): Promise<void> {
  const bot = arena.bot;
  const there = (): boolean => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05;
  for (let attempt = 0; attempt < 2 && !there(); attempt++) {
    await arena.cmd(`execute in minecraft:the_nether run tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
    await eventually(there, "at the place", 15000).catch(() => undefined);
  }
  await eventually(there, "at the place", 15000);
}

const stateName = (state: string): string => state.replace(/^minecraft:/, "").replace(/\[.*$/, "");

/** The place as the fixture has it (the run's own world, so only what reps changed); the pillar's column too. */
async function patchThePlace(): Promise<void> {
  const differ = siteCells(SITE).filter(({ p, state }) => {
    const b = arena.bot.blockAt(p);
    return b && b.name !== stateName(state);
  });
  const set = await patchSite((c) => nether(c), SITE, (p) => arena.bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells; before: ${differ.slice(0, 8).map(({ p, state }) => `${p.x},${p.y},${p.z} ${arena.bot.blockAt(p)?.name}->${stateName(state)}`).join(" ")}`);
}

async function layPillar(): Promise<void> {
  await nether(`fill ${PILLAR.x} ${PILLAR.y0} ${PILLAR.z} ${PILLAR.x} ${PILLAR.top} ${PILLAR.z} minecraft:netherrack`);
}

async function clearPillar(): Promise<void> {
  await nether(`fill ${PILLAR.x} 32 ${PILLAR.z} ${PILLAR.x} ${PILLAR.top + 3} ${PILLAR.z} minecraft:air`);
  await nether(`fill ${PILLAR.x} ${PILLAR.y0} ${PILLAR.z} ${PILLAR.x} 31 ${PILLAR.z} minecraft:lava`);
}

/** The cells round a stand that differ from the fixture now (a reaction's blocks, a fire, a dug block). */
function changedNear(at: Vec3Like): string[] {
  const out: string[] = [];
  for (const { p, state } of siteCells(SITE)) {
    if (Math.abs(p.x - at.x) > 4 || Math.abs(p.z - at.z) > 4 || p.y < at.y - 3 || p.y > at.y + 3) continue;
    const b = arena.bot.blockAt(p);
    if (b && b.name !== stateName(state)) out.push(`${p.x},${p.y},${p.z} ${stateName(state)}->${b.name}`);
  }
  return out;
}

interface Watch {
  t0: number;
  started: string[];
  ended: string[];
  programs: string[];
  falls: string[];
  fallTicks: string;
  lavaTicks: number;
  firstLava: number;
  lowest: number;
  minHealth: number;
  died: boolean;
  pushes: string[];
  /** Each small fireball that came within 3 of the bot's middle: hit (the hurt) or blocked (the shield's sound) or by. */
  shots: string[];
  hits: number;
  blocked: number;
  /** escape_lava's lines with their time; the teleport and the health then. */
  escape: string[];
  teleport: string;
  landed: number | null;
  stop(): void;
}

function watch(origin: Vec3Like): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const falls0 = falls.length;
  const pushes0 = pushes.length;
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => `(${r1(bot.entity.position.x - origin.x)},${r1(bot.entity.position.y - origin.y)},${r1(bot.entity.position.z - origin.z)})`;
  let current: string | null = null;
  let upSince = 0;
  let lastBlock = 0;
  let prev = bot.entity.position.clone();
  const w: Watch = { t0, started: [], ended: [], programs: [], falls: [], fallTicks: "", lavaTicks: 0, firstLava: -1, lowest: bot.entity.position.y, minHealth: bot.health, died: false, pushes: [], shots: [], hits: 0, blocked: 0, escape: [], teleport: "", landed: null, stop: () => undefined };
  // Each small fireball's first sight and last update; at its end, how near its course passed the bot's middle.
  const near = new Map<number, { first: number; firstAt: number; last: Vec3Like; v: Vec3Like | null }>();
  // The fireballs that hurt the bot (the damage packet's direct source) and the shield's blocks (its sound, event 29).
  const hitBy = new Set<number>();
  const onStart = (d: { name: string; why: string }): void => {
    current = d.name;
    w.started.push(`${at()} ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 200)}`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    current = null;
    w.ended.push(`${at()} ${d.name} ${where()}: ${String(d.outcome).slice(0, 400)}`);
  };
  const middle = (): Vec3Like => ({ x: bot.entity.position.x, y: bot.entity.position.y + 0.9, z: bot.entity.position.z });
  const dist = (a: Vec3Like, b: Vec3Like): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const onMoved = (e: Entity): void => {
    if (e.name !== "small_fireball" || !e.position) return;
    const n = near.get(e.id);
    const v = e.velocity && Math.hypot(e.velocity.x, e.velocity.y, e.velocity.z) >= 0.05 ? e.velocity.clone() : n ? { x: e.position.x - n.last.x, y: e.position.y - n.last.y, z: e.position.z - n.last.z } : null;
    if (!n) near.set(e.id, { first: Date.now(), firstAt: r1(dist(e.position, middle())), last: e.position.clone(), v });
    else {
      n.last = e.position.clone();
      if (v) n.v = v;
    }
  };
  /** How far the course from `p` along `v` passes the bot's middle (Infinity when it flies away). */
  const missOf = (p: Vec3Like, v: Vec3Like | null): number => {
    const m = middle();
    const to = { x: m.x - p.x, y: m.y - p.y, z: m.z - p.z };
    if (!v) return dist(p, m);
    const s = Math.hypot(v.x, v.y, v.z);
    if (s < 1e-6) return dist(p, m);
    const along = (to.x * v.x + to.y * v.y + to.z * v.z) / s;
    if (along < -1) return Infinity;
    return Math.sqrt(Math.max(0, dist(p, m) ** 2 - along * along));
  };
  const onGone = (e: Entity): void => {
    if (e.name !== "small_fireball") return;
    const n = near.get(e.id);
    near.delete(e.id);
    const id = e.id;
    const miss = n ? missOf(n.last, n.v) : Infinity;
    if (!n || (miss > 2 && !hitBy.has(id))) return;
    const goneAt = Date.now();
    const shield = bot.usingHeldItem ? `up ${upSince ? Date.now() - upSince : "?"} ms` : "down";
    // The look's way across against the way to where the fireball was last seen and to the blaze (degrees; the shield blocks
    // what comes from within 90 of the look).
    const look = { x: -Math.sin(bot.entity.yaw), z: -Math.cos(bot.entity.yaw) };
    const off = (p: Vec3Like): number => {
      const d = { x: p.x - bot.entity.position.x, z: p.z - bot.entity.position.z };
      const n2 = Math.hypot(d.x, d.z) || 1;
      return Math.round((Math.acos(Math.max(-1, Math.min(1, (d.x * look.x + d.z * look.z) / n2))) * 180) / Math.PI);
    };
    const state = `${at()} #${id % 1000} first seen ${n.firstAt} off ${((goneAt - n.first) / 1000).toFixed(2)} s before, its course ${r1(miss)} off the middle, at ${where()} ${bot.entity.onGround ? "ground" : "air"}, shield ${shield}, the look ${off(n.last)} off it, ${off(BLAZE_AT)} off the blaze, ${current ?? "none"}`;
    setTimeout(() => {
      const hurt = hitBy.has(id);
      const block = !hurt && lastBlock >= goneAt - 200;
      if (hurt) w.hits += 1;
      if (block) w.blocked += 1;
      w.shots.push(`${state}: ${hurt ? "HIT" : block ? "blocked" : "by"}`);
    }, 300);
  };
  const onDamage = (p: Record<string, unknown>): void => {
    if (p.entityId !== bot.entity?.id) return;
    const direct = Number(p.sourceDirectId ?? 0) - 1;
    if (bot.entities[direct]?.name === "small_fireball") hitBy.add(direct);
  };
  const client = (bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void; removeListener(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  const onSound = (p: Record<string, unknown>): void => {
    // The shield's block: its sound at the bot (1.21.5's blocks_attacks plays it; no entity event).
    const s = soundName(bot, p.sound as never, p.soundId as number | undefined) ?? "";
    if (!/shield\.block/.test(s) || !bot.entity) return;
    if (Math.hypot(Number(p.x) / 8 - bot.entity.position.x, Number(p.z) / 8 - bot.entity.position.z) <= 2) lastBlock = Date.now();
  };
  const onHealth = (): void => undefined;
  const onProgram = (): void => void w.programs.push(`${at()} start ${where()}${inLavaNow(bot) ? " IN LAVA" : ""}`);
  const onProgramEnd = (d: { status: string; ms: number }): void => void w.programs.push(`${at()} end ${d.status} after ${d.ms} ms ${where()}`);
  const onEscape = (what: string): void => void w.escape.push(`${at()} h${r1(bot.health)} ${String(what).slice(0, 360)}`);
  let teleportAt = 0;
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    const p = bot.entity.position;
    if (bot.usingHeldItem && !upSince) upSince = Date.now();
    if (!bot.usingHeldItem) upSince = 0;
    if (p.distanceTo(prev) > 3 && !w.teleport) {
      w.teleport = `${at()} ${r1(prev.distanceTo(p))} to ${where()} h${r1(bot.health)}`;
      teleportAt = Date.now();
    }
    if (teleportAt && w.landed === null && Date.now() - teleportAt >= 600) w.landed = r1(bot.health);
    prev = p.clone();
    w.lowest = Math.min(w.lowest, p.y);
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    if ((bot.entity as typeof bot.entity & { isInLava?: boolean }).isInLava) {
      if (w.lavaTicks === 0) w.firstLava = Date.now() - t0;
      w.lavaTicks += 1;
    }
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("program_start" as never, onProgram as never);
  bot.on("program_end" as never, onProgramEnd as never);
  bot.on("lava_escape" as never, onEscape as never);
  bot.on("entityMoved", onMoved);
  bot.on("entitySpawn", onMoved);
  bot.on("entityGone", onGone);
  bot.on("physicsTick", onTick);
  bot.on("health", onHealth);
  client.on("sound_effect", onSound);
  client.on("damage_event", onDamage);
  w.stop = () => {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("program_start" as never, onProgram as never);
    bot.removeListener("program_end" as never, onProgramEnd as never);
    bot.removeListener("lava_escape" as never, onEscape as never);
    bot.removeListener("entityMoved", onMoved);
    bot.removeListener("entitySpawn", onMoved);
    bot.removeListener("entityGone", onGone);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("health", onHealth);
    client.removeListener("sound_effect", onSound);
    client.removeListener("damage_event", onDamage);
    w.died = deaths > deaths0;
    w.falls = falls.slice(falls0).filter((f) => f.blocks >= 4).map((f) => `${f.blocks} from (${r1(f.from.x - origin.x)},${r1(f.from.y - origin.y)},${r1(f.from.z - origin.z)}) into ${f.landedIn}`);
    const first = falls.slice(falls0).find((f) => f.blocks >= 4);
    const lastGround = first ? first.ticks.map((t) => t.split(" ")[4]).lastIndexOf("g") : -1;
    w.fallTicks = first ? first.ticks.slice(Math.max(0, lastGround - 4), lastGround + 10).join(" | ") : "";
    w.pushes = pushes.slice(pushes0).map((p) => `${((p.t - t0) / 1000).toFixed(2)}s (${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)})`);
  };
  return w;
}

/** The model's rhythm: a program standing (mc.wait), the model's turn (no program), again, until `until`. */
async function rhythm(until: number, programMs: number, turnMs: number): Promise<void> {
  while (Date.now() < until - 500) {
    const left = until - Date.now();
    await arena.body.runProgram(`await mc.wait(${Math.max(500, Math.min(programMs, left - 300))}); return "waited";`, { timeoutMs: left + 2000 }).catch(() => null);
    if (arena.bot.health <= 0) return;
    await sleep(Math.min(turnMs, Math.max(0, until - Date.now())));
    if (arena.bot.health <= 0) return;
  }
}

/** A blaze's small fireball from the blaze's muzzle at the bot's middle: its start (0.1 a tick along its way), acceleration 0.1. */
async function fireAtBot(): Promise<void> {
  const bot = arena.bot;
  if (!bot.entity) return;
  const from = { x: BLAZE_AT.x, y: BLAZE_AT.y + 1.4, z: BLAZE_AT.z };
  const to = { x: bot.entity.position.x, y: bot.entity.position.y + 0.9, z: bot.entity.position.z };
  const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
  const n = Math.hypot(d.x, d.y, d.z);
  const m = (v: number): string => `${((v / n) * 0.1).toFixed(5)}d`;
  // 20c3 (docs/phases/20c3.md, farBlaze.ts perceivedShotKnobs): the shot's sound first, as a blaze's shot carries one (vanilla's
  // level event 1018 at the blaze's cell, played at volume 2; a command can only play it as a sound effect): in the vanilla
  // profile a fireball counts once seen or its shot heard, and these volleys come from behind the bot's look.
  await nether(`playsound minecraft:entity.blaze.shoot hostile @a ${BLAZE_AT.x.toFixed(2)} ${BLAZE_AT.y.toFixed(2)} ${BLAZE_AT.z.toFixed(2)} 2 1`);
  await nether(`summon minecraft:small_fireball ${from.x.toFixed(2)} ${from.y.toFixed(2)} ${from.z.toFixed(2)} {Motion:[${m(d.x)},${m(d.y)},${m(d.z)}],acceleration_power:0.1d}`);
}

const CASES = {
  stand: { at: STAND, pillar: false, ai: true, ms: 45000 },
  shots: { at: STAND, pillar: false, ai: false, ms: 30000 },
  pillar: { at: PILLAR_STAND, pillar: true, ai: true, ms: 45000 },
  pshots: { at: PILLAR_STAND, pillar: true, ai: false, ms: 30000 }
} as const;

async function setUp(at: Vec3Like): Promise<void> {
  const bot = arena.bot;
  await kit();
  await toPlace(at);
  await eventually(() => bot.entity.onGround, "on the ground", 10000).catch(() => undefined);
  await patchThePlace();
  await nether(`kill @e[type=!minecraft:player,${BOX}]`);
  await nether(`kill @e[type=minecraft:ghast,${GHASTS}]`).catch(() => undefined);
}

for (const kind of Object.keys(CASES) as Array<keyof typeof CASES>) {
  for (let rep = 1; rep <= REPS; rep++) {
    const c = CASES[kind];
    test(`${kind} ${rep}: ${c.pillar ? "a pillar one wide out of the lava sea" : "z11c's stand over the lava sea"}, ${c.ai ? "a blaze firing" : "the drill's volleys from the blaze's place"}: no fall into the lava`, { skip: !want(kind), timeout: 300_000 }, async () => {
      const bot = arena.bot;
      await setUp(STAND);
      if (c.pillar) await layPillar();
      else await clearPillar();
      await toPlace(c.at);
      await eventually(() => bot.entity.onGround, "on the ground", 10000);
      await heal();
      await arena.cmd("effect give {bot} minecraft:saturation 1 0 true");
      await nether(`summon minecraft:blaze ${BLAZE_AT.x} ${BLAZE_AT.y} ${BLAZE_AT.z} {NoAI:${c.ai ? 0 : 1}b,PersistenceRequired:1b,Tags:["${TAG}"],Rotation:[90f,0f]}`);
      await eventually(() => Object.values(bot.entities).some((e) => e.name === "blaze"), "the blaze seen", 8000);
      const sweep = setInterval(() => {
        void nether(`kill @e[type=!minecraft:player,type=!minecraft:blaze,type=!minecraft:small_fireball,type=!minecraft:item,${BOX}]`).catch(() => undefined);
        void nether(`kill @e[type=minecraft:blaze,tag=!${TAG},${BOX}]`).catch(() => undefined);
        void nether(`kill @e[type=minecraft:ghast,${GHASTS}]`).catch(() => undefined);
        // The blaze back where the run's stood (a blaze with its AI hovers and drifts a little).
        if (c.ai) void nether(`execute as @e[type=minecraft:blaze,tag=${TAG}] at @s if entity @s[distance=1.5..] run tp @s ${BLAZE_AT.x} ${BLAZE_AT.y} ${BLAZE_AT.z}`).catch(() => undefined);
      }, 1500);
      const timers: NodeJS.Timeout[] = [];
      if (!c.ai) {
        for (let at = 2000; at < c.ms - 2000; at += 6000) for (let k = 0; k < 3; k++) timers.push(setTimeout(() => void fireAtBot().catch(() => undefined), at + k * 300));
      }
      const w = watch(c.at);
      arena.body.reflexes.start();
      const until = Date.now() + c.ms;
      try {
        if (bot.health > 0) await rhythm(until, 6000, 8000);
      } finally {
        clearInterval(sweep);
        for (const t of timers) clearTimeout(t);
      }
      // A fall under way when the time is up: its end.
      await eventually(() => bot.health <= 0 || (bot.entity.onGround && !inLavaNow(bot)), "on the ground", 12000).catch(() => undefined);
      await sleep(800);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      w.stop();
      const p = bot.entity.position;
      result(kind, rep, {
        died: w.died,
        falls: w.falls,
        fallTicks: w.fallTicks,
        lavaTicks: w.lavaTicks,
        lowest: r1(w.lowest - c.at.y),
        minHealth: r1(w.minHealth),
        at: `(${r2(p.x)},${r2(p.y)},${r2(p.z)})`,
        hits: w.hits,
        blocked: w.blocked,
        shots: w.shots,
        pushes: w.pushes.slice(0, 12),
        changed: changedNear(c.at).slice(0, 10),
        started: w.started.slice(0, 40),
        ended: w.ended.slice(0, 40),
        escape: w.escape
      });
      await nether(`kill @e[type=!minecraft:player,${BOX}]`);
      if (c.pillar) await clearPillar();
      if (w.died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
      if (CHECK) {
        assert.ok(!w.died, "alive");
        assert.ok(!w.falls.some((f) => / into lava$/.test(f)), `no fall into the lava: ${w.falls.join("; ")}`);
      }
    });
  }
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`lava ${rep}: z11c's fall into the lava sea, 7 pearls: out by the pearl at once, alive`, { skip: !want("lava"), timeout: 120_000 }, async () => {
    const bot = arena.bot;
    await setUp(STAND);
    await clearPillar();
    await toPlace(STAND);
    await eventually(() => bot.entity.onGround, "on the ground", 10000);
    await heal();
    const sweep = setInterval(() => {
      void nether(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:ender_pearl,${BOX}]`).catch(() => undefined);
      void nether(`kill @e[type=minecraft:ghast,${GHASTS}]`).catch(() => undefined);
    }, 1500);
    arena.body.reflexes.start();
    await sleep(600);
    const w = watch(FALL_AT);
    try {
      await arena.cmd(`execute in minecraft:the_nether run tp ${bot.username} ${FALL_AT.x} ${FALL_AT.y} ${FALL_AT.z} 90 0`);
      await sleep(12000);
    } finally {
      clearInterval(sweep);
    }
    await eventually(() => bot.health <= 0 || (bot.entity.onGround && !inLavaNow(bot)), "out of the lava", 8000).catch(() => undefined);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    w.stop();
    const p = bot.entity.position;
    const thrown = w.escape.find((l) => / pearl to /.test(l));
    result("lava", rep, {
      died: w.died,
      firstLava: w.firstLava >= 0 ? r2(w.firstLava / 1000) : null,
      thrownAt: thrown ? Number(thrown.split("s ")[0]) : null,
      sinceLava: thrown && w.firstLava >= 0 ? r2(Number(thrown.split("s ")[0]) - w.firstLava / 1000) : null,
      teleport: w.teleport,
      landed: w.landed,
      lavaTicks: w.lavaTicks,
      minHealth: r1(w.minHealth),
      endHealth: r1(bot.health),
      at: `(${r2(p.x)},${r2(p.y)},${r2(p.z)})`,
      escape: w.escape,
      started: w.started,
      ended: w.ended
    });
    await nether(`kill @e[type=!minecraft:player,${BOX}]`);
    if (w.died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
    if (CHECK) assert.ok(!w.died, "alive");
  });
}
