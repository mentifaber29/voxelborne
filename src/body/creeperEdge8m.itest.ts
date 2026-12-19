// Round 8m on the server: z4a-s1's death (2026-11-23, 19.49 min, the line 05dbfd9, server 1): "doomed to fall by
// Zombie", 27 blocks into a cave. A zombie and a creeper had kept the bot in flights for a minute and a half; the defend
// reaction's walk stepped it down from the ledge at y 4 onto a perch at y 2, (-10024.5, 2, 5540.4): a wall on the east
// and the south, a drop of 26 on the north and the west (one cell north-east has a floor one lower, at y 0). The
// creeper, on the ledge 2 over it to the south-west, fused 2.7 off; no shield, so "the sprint by it" (7l): bestRun's
// run past it, 4.5 blocks east-north-east (down one, up again). sprintOut pressed forward, sprint and the jump (its
// `leap`) between two ticks: the next tick took off, the body slid north along the east wall (the run's line clipped the
// wall's corner), and the jump's arc came down over the drop. The step guard (nav.ts keepStepsOnTheirLanding) weighs
// keys on a tick with the bot on the ground, after the tick: it never saw the keys before the take-off.
// The ground is the run's own (testing/fixtures/sites/8m-z4a-perch.json.gz, read from server 1's region file after the
// run), laid in place (siteFixture.ts laySite) before every rep (a blast changes it).
// Drills (CREEPER8M, a comma list; default "run,perch"):
//   "run":    the run's own: the bot on the perch with the run's kit (an iron chestplate and boots, a stone sword in
//             hand), facing west as it came, at (-10024.48, 2, 5540.42) (the trace's (-10024.5, 2, 5540.4)); a creeper
//             lit and still (NoAI: it stands where it is summoned, and goes off whatever the bot does) on the ledge
//             2.74 off, where bestRun gives the trace's runs from there (offline over the fixture: the straight run
//             1.5 blocks not out, the run past it 4.5 blocks out, east-north-east); the reflexes on once it swells at
//             the client (the run's "its blast in about 1.5 s");
//   "perch":  the bot at the trace's (-10024.5, 2, 5540.4), a creeper with its own mind summoned at the same spot on
//             the ledge (it walks in and swells by itself, as a creeper does);
//   "zombie": "perch" with the run's zombie on the ledge to the south-east, (-10023.2, 4, 5541.8) (its hit at 19.38).
//   "edge":   the owner's rule (2026-11-23: at the blast at least 2 blocks from a deep edge along its push): a platform of
//             obsidian in the air east of the arena (no blast breaks it), 9 by 9, the open air beyond its east rim and
//             under it; the bot a block in from the rim (its middle 1.5 from the drop), the run's armour, a stone sword in
//             hand and a shield in the off hand; a creeper lit and still 2 off on the far side (west). No straight run
//             gets out on the platform: the shield's stance. The line keeps it there, and the blast's push (the shield
//             takes its hurt, not its push) throws the bot over the rim.
// CREEPER8M_REPS (default 3) the reps; CREEPER8M_OUT a JSON lines file for the record.
// Asserted: the bot alive, and its feet never more than 3 under the perch ("edge": never under the platform's top).
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

let arena: Arena;
const h = arenaHelpers(() => arena);
const SITE = readSite("8m-z4a-perch");
const K = SITE.kept;
const DRILLS = (process.env.CREEPER8M ?? "run,perch").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.CREEPER8M_REPS ?? 3));
const OUT = process.env.CREEPER8M_OUT ?? "";
const ow = (c: string): Promise<string> => h.run(c);
const fmt = (p: { x: number; y: number; z: number }): string => `${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)}`;

/** Where the creeper reaction began (the fall's "from"): the perch, its floor (-10025, 1, 5540). */
const PERCH = new Vec3(-10024.5, 2, 5540.4);
/** Within the trace's rounding of it, where bestRun gives the trace's runs ("run"). */
const PERCH_RUN = new Vec3(-10024.48, 2, 5540.42);
/** The creeper on the ledge (its top at y 4) 2.74 off: the trace's runs from PERCH_RUN, offline over the fixture. */
const CREEPER = new Vec3(-10026.0, 4, 5541.4);
/** The run's zombie at its hit of 19.38 min. */
const ZOMBIE = new Vec3(-10023.2, 4, 5541.8);
/** A drop that hurts: the feet this far under the perch. */
const HURTS = 3;
/** A rep ends this long after the reaction's start, or at a death. */
const WATCH_MS = 7000;
/** "edge": the platform's east rim column, its middle row, the feet's height; the bot and the creeper on it. */
const EDGE_RIM = 8236;
const EDGE_Z = 8200;
const EDGE_Y = 200;
const EDGE_BOT = new Vec3(EDGE_RIM - 0.5, EDGE_Y, EDGE_Z + 0.5);
const EDGE_CREEPER = new Vec3(EDGE_RIM - 2.5, EDGE_Y, EDGE_Z + 0.5);
const MOBS = ["creeper", "zombie", "skeleton", "spider", "cave_spider", "item", "bat", "experience_orb", "witch", "enderman"];

before(async () => {
  arena = await openArena("CreeperEdge8m");
  arena.bot.on("error", () => undefined);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
}, { timeout: 120000 });

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await unloadSite(ow, SITE).catch(() => undefined);
  if (DRILLS.includes("edge")) {
    await fillOk(`${EDGE_RIM - 10} ${EDGE_Y - 2} ${EDGE_Z - 6} ${EDGE_RIM + 4} ${EDGE_Y + 4} ${EDGE_Z + 6}`, "air").catch(() => undefined);
    await ow(`forceload remove ${EDGE_RIM - 10} ${EDGE_Z - 6} ${EDGE_RIM + 4} ${EDGE_Z + 6}`).catch(() => undefined);
  }
  await arena?.reset().catch(() => undefined);
  await Promise.race([arena?.close(), sleep(10000)]);
  setTimeout(() => process.exit(process.exitCode ?? 0), 15000).unref();
}, { timeout: 60000 });

/** The run's inventory at 19.46 min (the armour worn, the sword in hand). */
const RUN_KIT: Array<[string, number]> = [
  ["cobblestone", 64], ["cobblestone", 64], ["cobblestone", 52], ["coal", 37], ["dirt", 25], ["acacia_planks", 23], ["granite", 19], ["gravel", 9], ["raw_iron", 5],
  ["acacia_door", 3], ["arrow", 3], ["bone", 3], ["feather", 3], ["glow_ink_sac", 3], ["torch", 3], ["andesite", 2], ["diorite", 2], ["dripstone_block", 2], ["stone_pickaxe", 2],
  ["cooked_chicken", 1], ["furnace", 1], ["rotten_flesh", 1], ["wooden_pickaxe", 1], ["stone_sword", 1]
];

async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of RUN_KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => inventoryCount(bot, "stone_sword") >= 1 && inventoryCount(bot, "cobblestone") >= 180, "the kit", 8000);
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await bot.equip(sword, "hand");
}

/** A fill that waits for its chunks (right after a forceload they may need a moment). */
async function fillOk(box: string, block: string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt++) {
    const out = await ow(`fill ${box} minecraft:${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(out)) return;
    await sleep(100);
  }
  throw new Error(`fill ${block} did not take`);
}

/** "edge": the platform laid again (obsidian under the feet's level, x EDGE_RIM - 8 to EDGE_RIM, z EDGE_Z - 4 to + 4), the air round it cleared. */
async function edgePlace(): Promise<void> {
  await ow(`forceload add ${EDGE_RIM - 10} ${EDGE_Z - 6} ${EDGE_RIM + 4} ${EDGE_Z + 6}`);
  await fillOk(`${EDGE_RIM - 10} ${EDGE_Y - 2} ${EDGE_Z - 6} ${EDGE_RIM + 4} ${EDGE_Y + 4} ${EDGE_Z + 6}`, "air");
  await fillOk(`${EDGE_RIM - 8} ${EDGE_Y - 1} ${EDGE_Z - 4} ${EDGE_RIM} ${EDGE_Y - 1} ${EDGE_Z + 4}`, "obsidian");
  for (const type of MOBS) await ow(`kill @e[type=minecraft:${type},x=${EDGE_RIM - 12},y=${EDGE_Y - 4},z=${EDGE_Z - 8},dx=18,dy=12,dz=16]`).catch(() => undefined);
}

async function clearMobs(): Promise<void> {
  for (const type of MOBS) await ow(`kill @e[type=minecraft:${type},x=${K.x0},y=${K.y0 - 10},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 20},dz=${K.z1 - K.z0}]`).catch(() => undefined);
}

interface Outcome {
  died: boolean;
  by: string;
  lowest: number;
  health0: number;
  healthEnd: number;
  started: string[];
  ended: string[];
  watch: string[];
  held: string[];
  hurts: string[];
  ticks: string[];
  tookOff: string | null;
  swelledMs: number;
  lines: string[];
}

/** One rep of a drill: the place laid, the bot on the perch with the kit, the creeper (and the zombie), the reflexes on. */
async function rep(drill: string): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await arena.reset();
  const edge = drill === "edge";
  if (edge) await edgePlace();
  else {
    await laySite(ow, SITE);
    await clearMobs();
  }
  await kit();
  if (edge) {
    await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
    await eventually(() => bot.inventory.slots[45]?.name === "shield", "the shield in the off hand", 8000);
  }
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  // Facing west, as the walk onto the perch left it ("edge": toward the creeper).
  const at = edge ? EDGE_BOT : drill === "run" ? PERCH_RUN : PERCH;
  await ow(`tp {bot} ${fmt(at)} 90 0`);
  await eventually(() => bot.entity.position.distanceTo(at) < 0.05 && bot.entity.onGround, "the bot in its place", 20000);
  if (edge) await eventually(() => bot.blockAt(new Vec3(EDGE_RIM, EDGE_Y - 1, EDGE_Z))?.name === "obsidian" && bot.blockAt(new Vec3(EDGE_RIM + 1, EDGE_Y - 1, EDGE_Z))?.name === "air", "the platform at the client", 15000);
  else {
    await eventually(() => bot.blockAt(new Vec3(-10025, 1, 5540))?.name !== "air" && bot.blockAt(new Vec3(-10024, -10, 5538))?.name === "air" && bot.blockAt(new Vec3(-10026, 3, 5541))?.name !== "air", "the place at the client", 15000);
    await clearMobs();
  }
  await sleep(1500);
  const health0 = bot.health;
  const out: Outcome = { died: false, by: "", lowest: bot.entity.position.y, health0, healthEnd: health0, started: [], ended: [], watch: [], held: [], hurts: [], ticks: [], tookOff: null, swelledMs: -1, lines: [] };
  let t0 = Date.now();
  const sec = (): string => ((Date.now() - t0) / 1000).toFixed(2);
  const keys = (): string => (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((k) => bot.controlState[k]).map((k) => (k === "sneak" ? "c" : k[0])).join("") || "-";
  let wasOnGround = true;
  let groundKeys = "-";
  const onTick = (): void => {
    const p = bot.entity.position;
    out.lowest = Math.min(out.lowest, p.y);
    out.ticks.push(`${sec()} ${fmt(p)} ${bot.entity.onGround ? "g" : "a"} ${keys()} ${arena.body.reflexes.reacting ?? "-"}`);
    if (out.ticks.length > 200) out.ticks.shift();
    if (wasOnGround && !bot.entity.onGround && out.tookOff === null && p.y >= at.y - 0.5) out.tookOff = `${sec()} at ${fmt(p)}, the keys on the ground before ${groundKeys}, now ${keys()}`;
    if (bot.entity.onGround) groundKeys = keys();
    wasOnGround = bot.entity.onGround;
  };
  const onStart = (d: { name: string; why: string }): void => void out.started.push(`${sec()} ${d.name}: ${d.why}`);
  const onEnd = (d: { name: string; outcome: string }): void => void out.ended.push(`${sec()} ${d.name}: ${String(d.outcome).slice(0, 500)}`);
  const onWatch = (d: Record<string, unknown>): void => void out.watch.push(`${sec()} ${JSON.stringify(d)}`);
  const onHeld = (what: string): void => void out.held.push(`${sec()} ${what}`);
  let last = bot.health;
  const onHealth = (): void => {
    if (bot.health < last - 0.01) out.hurts.push(`${sec()} ${last.toFixed(1)}->${bot.health.toFixed(1)} ${arena.body.reflexes.reacting ?? "-"} at ${fmt(bot.entity.position)}`);
    last = bot.health;
  };
  const onDeath = (): void => {
    out.died = true;
  };
  const onChat = (msg: { toString(): string }): void => {
    const s = msg.toString();
    if (s.includes(bot.username) && /fall|slain|blown|died|killed|doomed/.test(s)) out.by = s;
  };
  let creeper: Entity | null = null;
  const onSpawn = (e: Entity): void => {
    if (e.name === "creeper" && !creeper) creeper = e;
  };
  bot.on("physicsTick", onTick);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("creeper_watch" as never, onWatch as never);
  bot.on("step_held" as never, onHeld as never);
  bot.on("health", onHealth);
  bot.on("death", onDeath);
  bot.on("message", onChat as never);
  bot.on("entitySpawn", onSpawn);
  try {
    // The coordinates with their decimals: a whole x or z the command takes as the block's middle (+0.5).
    if (drill === "zombie") await ow(`summon minecraft:zombie ${fmt(ZOMBIE)} {PersistenceRequired:1b}`);
    const summoned = Date.now();
    await ow(`summon minecraft:creeper ${fmt(edge ? EDGE_CREEPER : CREEPER)} {PersistenceRequired:1b${drill === "run" || edge ? ",NoAI:1b,ignited:1b" : ""}}`);
    await eventually(() => creeper !== null, "the creeper at the client", 5000);
    // The reflexes on once it swells (metadata 16, the swell's direction, 1; 18 lit), as the run's reaction met a fuse
    // with 1.5 s left.
    const swelling = (): boolean => {
      const m = (creeper as unknown as Entity).metadata as unknown[] | undefined;
      return m?.[16] === 1 || m?.[18] === true;
    };
    await eventually(swelling, "the creeper swelling", 8000);
    out.swelledMs = Date.now() - summoned;
    t0 = Date.now();
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    while (Date.now() - t0 < WATCH_MS && !out.died) await sleep(50);
    out.healthEnd = out.died ? 0 : bot.health;
    out.lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`.slice(0, 600)] : []));
  } finally {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled().catch(() => undefined);
    bot.clearControlStates();
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("creeper_watch" as never, onWatch as never);
    bot.removeListener("step_held" as never, onHeld as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    bot.removeListener("message", onChat as never);
    bot.removeListener("entitySpawn", onSpawn);
  }
  if (out.died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  if (!edge) await clearMobs();
  return out;
}

const WHAT: Record<string, string> = {
  run: "a lit creeper standing 2.74 off on the ledge over the perch where the trace's runs put it, no shield",
  perch: "a creeper of its own mind swelling on the ledge over the perch, no shield",
  zombie: "the creeper and the run's zombie on the ledge",
  edge: "the owner's rule: shielded a block from a deep edge, a lit creeper 2 off on the far side"
};

for (const drill of DRILLS) {
  for (let r = 1; r <= REPS; r++) {
    test(`${drill} #${r}: ${drill === "edge" ? "" : "z4a-s1's perch, "}${WHAT[drill] ?? drill}: alive, ${drill === "edge" ? "not thrown off" : "no drop that hurts"}`, { timeout: 180000 }, async (t) => {
      assert.ok(WHAT[drill], `no drill ${drill}`);
      const o = await rep(drill);
      const lowest = o.lowest - (drill === "edge" ? EDGE_Y : PERCH.y);
      t.diagnostic(`${drill} #${r}: ${o.died ? `DIED (${o.by || "?"})` : `alive at ${o.healthEnd.toFixed(1)}`} from ${o.health0.toFixed(1)}; the feet's lowest ${lowest.toFixed(1)} from the perch; swelling ${o.swelledMs} ms after the summon; took off: ${o.tookOff ?? "never"}`);
      t.diagnostic(`started: ${o.started.join(" | ") || "none"}`);
      t.diagnostic(`ended: ${o.ended.join(" | ") || "none"}`);
      t.diagnostic(`lines: ${o.lines.join(" | ") || "none"}`);
      t.diagnostic(`creeper_watch: ${o.watch.join(" | ") || "none"}`);
      t.diagnostic(`step_held: ${o.held.slice(0, 12).join(" | ") || "none"}${o.held.length > 12 ? ` (${o.held.length} in all)` : ""}`);
      t.diagnostic(`hurts: ${o.hurts.join(" | ") || "none"}`);
      const firstMove = o.ticks.findIndex((l) => !/ g - /.test(l) || / a /.test(l));
      for (const line of o.ticks.slice(Math.max(0, firstMove - 2), Math.max(0, firstMove - 2) + 70)) t.diagnostic(`  ${line}`);
      if (OUT) fs.appendFileSync(OUT, `${JSON.stringify({ drill, rep: r, died: o.died, by: o.by, lowest, health0: o.health0, healthEnd: o.healthEnd, tookOff: o.tookOff, started: o.started, ended: o.ended, lines: o.lines, watch: o.watch, held: o.held, hurts: o.hurts, ticks: o.ticks })}\n`);
      assert.ok(!o.died, `died: ${o.by || "?"} (the feet's lowest ${lowest.toFixed(1)} from the perch)`);
      if (drill === "edge") assert.ok(lowest >= -0.5, `thrown off the platform: the feet ${(-lowest).toFixed(1)} under its top`);
      else assert.ok(lowest >= -HURTS - 0.01, `a drop that hurts: the feet ${(-lowest).toFixed(1)} under the perch`);
    });
  }
}
