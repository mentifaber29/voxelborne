// Round 10s (docs/phases/10s.md): z10l-s6's drowning (line d646d63, server 6, 85.8 min) under the ice sheet of a frozen
// sea at (117.7, 58.9, -20907.5), laid again from the fixture read on server 6 after the run (10s-z10l-ice: x 95 to 140,
// y 45 to 70, z -20930 to -20885). Full iron, 3 spruce doors, two iron pickaxes, no axe. The bot stood in the hole it had
// opened in the ice (117, 62, -20898) for its bucket's water; flee_drowned (a drowned 14.9 off) took it 11 north under the
// ice (water y 59 to 61, ice at 62, no air), and stopped at 6 of 20; the air reflex (surface) then stood 14 s beside a
// door spot, placed a door after 10.5 s, never got its eyes into it, a second reaction got in for about a second and out
// again, and the bot drowned in the one-wide channel between an iceberg and the sand bank.
// Drills (ICE10S=surface,entry,door,flee,plain,plain-nodoor; ICE10S_REPS=n; ICE10S_ASSERT=0 logs only; ICE10S_TREE names the
// tree in the lines; ICE10S_LOG=dir writes the per-tick samples):
//   surface      the run's moment: where the flee ended (116.3, 58.9, -20908.7), air 6, health 20, the run's kit, the
//                run's door taken out (water again), the trail's last air in the hole;
//   entry        where the run's hurts came 3 s in one place (117.7, 58.9, -20907.5): the box against the sand bank, its feet 0.1
//                under the bank's top, the door spot over the bank beside; air 4;
//   door         the owner's case (2026-11-26): the run's door standing (noted as left by the bot, as the first reaction left
//                it), the bot in the water beside it at air 2 and health 8, food 17 (the second reaction had -1 and 7.3): into the
//                door, and kept there until the air is full and the health back;
//   flee         the flight from a drowned held under the ice 7 off, from the hole (117.6, 61.3, -20897.5): where it takes the
//                bot, under the ice or not;
//   plain        a sheet of ice over deep water in the sky (8 deep, ice over all of it, no hole): the bot 4 under the ice in
//                the middle at air 6, full iron, 3 doors and an iron pickaxe;
//   plain-nodoor as plain without doors.
// Needs a running server (npm run server:up); servers in the pool by MC_SERVER. Its world must be z10l-s6's (server 6) for
// the site's drills (the fixture is laid over it; the place's own chunks round it are the run's).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { airTrailOf, noteAir } from "./airPocket";
import { noteLeftDoor } from "./underwater";
import { DROWN_TYPE_ID } from "./airHurts";
import { eyesInWater } from "./breathing";
import { inventoryCount } from "./items";
import { reactingOf } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import type { SiteFixture } from "./testing/fixtures/dumpSite";

const REPS = Number(process.env.ICE10S_REPS ?? 1);
const ONLY = (process.env.ICE10S ?? "surface,entry,door,flee,plain,plain-nodoor").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const CHECK = process.env.ICE10S_ASSERT !== "0";
const TREE = process.env.ICE10S_TREE ?? "fix";
const LOG_DIR = process.env.ICE10S_LOG ?? "";

const SITE = readSite("10s-z10l-ice");
/** The part of the site laid again before each rep: the sheet round the death, the hole and the bank (the rest stays as the world has it). */
const CROP = { x0: 100, x1: 130, y0: 48, y1: 70, z0: -20920, z1: -20888 };
/** The run's door (the second reaction breathed in it): taken out for the run's moment, kept for the door drill. */
const RUN_DOOR = new Vec3(118, 59, -20908);
/** Where flee_drowned left the bot (its end: "now at (116.3, 58.9, -20908.7)"). */
const FLEE_END: Vec3Like = { x: 116.3, y: 58.9, z: -20908.7 };
/** The hole the bot opened in the ice for its bucket (117, 62, -20898): the trail's last air. */
const HOLE: Vec3Like = { x: 117.6, y: 61.3, z: -20897.5 };
/** Where the run's first hurts came, 3 s in one place: the box against the sand bank (118, 58, z), its feet 0.1 under the bank's top. */
const AT_THE_BANK: Vec3Like = { x: 117.7, y: 58.9, z: -20907.5 };
/** Beside the door, as the second reaction had the bot (its first hurt at (117.7, 58.3, -20907.5)). */
const BESIDE_DOOR: Vec3Like = { x: 117.7, y: 58.4, z: -20907.5 };
/** A drowned held under the ice 7 off south of the hole (the run's was 14.9 off, in sight, in the water; the flight went north). */
const DROWNED_AT: Vec3Like = { x: 119.5, y: 60, z: -20890.5 };

/** The plain case in the sky: stone basin, water 8 deep, a sheet of ice over all of it. */
const P = { x: 8260, y: 150, z: 8200 };
const PLAIN_HALF = 5;
const PLAIN_DEPTH = 8;

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

function crop(f: SiteFixture, box: typeof CROP): SiteFixture {
  const K = f.kept;
  const rows: SiteFixture["rows"] = [];
  for (const [y, z, runs] of f.rows) {
    if (y < box.y0 || y > box.y1 || z < box.z0 || z > box.z1) continue;
    const out: Array<[number, number, number]> = [];
    for (const [dx, length, i] of runs) {
      const a = Math.max(K.x0 + dx, box.x0);
      const b = Math.min(K.x0 + dx + length - 1, box.x1);
      if (a <= b) out.push([a - box.x0, b - a + 1, i]);
    }
    rows.push([y, z, out]);
  }
  return { ...f, kept: { ...box }, rows };
}
const PART = crop(SITE, CROP);

before(async () => {
  arena = await openArena("IceSheet10s");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await cmd("time set day").catch(() => undefined);
  await unloadSite(ow, PART).catch(() => undefined);
  await ow(`forceload remove ${P.x - 10} ${P.z - 10} ${P.x + 10} ${P.z + 10}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

type Kit = Array<[string, number]>;
/** z10l-s6's inventory at 85.37 min (no axe; the armour worn, a shield in the off hand). */
const RUN_KIT: Kit = [
  ["water_bucket", 1], ["iron_sword", 1], ["cobbled_deepslate", 64], ["furnace", 1], ["stone_sword", 1], ["iron_pickaxe", 2], ["tuff", 9], ["cobblestone", 128], ["diorite", 43],
  ["gravel", 39], ["spruce_door", 3], ["spruce_planks", 15], ["black_wool", 1], ["flint", 7], ["gray_wool", 1], ["spruce_boat", 2], ["flint_and_steel", 1], ["raw_copper", 5], ["cooked_rabbit", 5],
  ["coal", 27], ["lapis_lazuli", 4], ["iron_ingot", 5], ["spruce_log", 4], ["golden_helmet", 1], ["sweet_berries", 12], ["cooked_mutton", 14], ["cooked_porkchop", 2], ["rabbit_hide", 2], ["spruce_sapling", 1], ["shield", 2]
];

async function kit(items: Kit, hold = "iron_sword"): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory");
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"], ["weapon.offhand", "shield"]] as const) {
    await cmd(`item replace entity {bot} ${slot.startsWith("weapon") ? slot : `armor.${slot}`} with minecraft:${item}`);
  }
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  const wanted = new Map<string, number>();
  for (const [item, n] of items) wanted.set(item, (wanted.get(item) ?? 0) + n);
  await eventually(() => [...wanted].every(([item, n]) => inventoryCount(bot, item) >= n), "the kit", 8000);
  const held = bot.inventory.items().find((i) => i.name === hold);
  if (held) await bot.equip(held, "hand");
}

async function killAround(): Promise<void> {
  for (const type of ["item", "drowned", "zombie", "skeleton", "creeper", "spider", "squid", "glow_squid", "cod", "salmon", "tropical_fish", "dolphin", "polar_bear", "stray"]) {
    await cmd(`execute at {bot} run kill @e[type=${type},distance=..48]`).catch(() => undefined);
  }
}

/** Health to `to` (the hunger bar as given). */
async function healthTo(to: number): Promise<void> {
  const bot = arena.bot;
  await cmd("effect clear {bot} minecraft:instant_health");
  await sleep(300);
  for (let attempt = 0; attempt < 3; attempt++) {
    if (Math.abs(bot.health - to) < 0.6) return;
    await cmd(`damage {bot} ${(bot.health - to).toFixed(1)} minecraft:generic`);
    await sleep(800);
  }
}

async function settle(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await cmd("time set day");
  await cmd("weather clear");
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 10 true");
}

/** Held at `at` (a tp every 400 ms, the reflexes off) until the air is `air` or less. */
async function holdUntilAir(at: Vec3Like, air: number): Promise<void> {
  const bot = arena.bot;
  const t0 = Date.now();
  while ((bot.oxygenLevel ?? 20) > air) {
    if (Date.now() - t0 > 30000) throw new Error(`the air stayed at ${bot.oxygenLevel}`);
    await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
    await sleep(400);
  }
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
  await sleep(100);
}

/** Over the site, its chunks in, the part laid again as the run left it, its mobs gone. */
async function atSite(over: Vec3Like): Promise<void> {
  const bot = arena.bot;
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${over.x} ${CROP.y1 + 30} ${over.z}`);
  await eventually(() => Math.hypot(bot.entity.position.x - over.x, bot.entity.position.z - over.z) < 1 && !!bot.blockAt(new Vec3(over.x + 10, over.y, over.z + 10)), "the bot over the site, its chunks in", 30000);
  await sleep(1000);
  await laySite(ow, PART);
  await killAround();
}

/** The trail of air as the run had it: its last air in the hole (the flight went from there under the ice). */
function trailFromTheHole(): void {
  const trail = airTrailOf(arena.bot);
  trail.length = 0;
  noteAir(trail, HOLE, Date.now() - 12000);
}

interface Watched {
  alive: boolean;
  lowest: number;
  drownHurts: number;
  /** Seconds to the eyes first out of the water (a door's air, a hole, the surface); null if never. */
  toAir: number | null;
  /** Seconds to the air full again (20) after it was low; null if never. */
  toFull: number | null;
  /** The eyes went back under with the air under 20 after they had been out (a breath cut short). */
  leftEarly: boolean;
  /** Seconds in a door's air (the eyes in a door's upper cell), all told. */
  inDoor: number;
  /** The health when the eyes last left a door's air (null if they never were in one, or never left it). */
  leftDoorAt: { air: number; health: number } | null;
  endHealth: number;
  endAir: number;
  endWet: boolean;
  lines: string[];
  at: string;
  path: string;
}

const doorAt = (p: Vec3): boolean => /_door$/.test(arena.bot.blockAt(p)?.name ?? "");

async function watch(t: TestContext, label: string, ms: number): Promise<Watched> {
  const bot = arena.bot;
  let lowest = bot.health;
  let died = false;
  let drownHurts = 0;
  let toAir: number | null = null;
  let toFull: number | null = null;
  let wasLow = (bot.oxygenLevel ?? 20) < 20;
  let out = false;
  let leftEarly = false;
  let inDoorMs = 0;
  let wasInDoor = false;
  let leftDoorAt: Watched["leftDoorAt"] = null;
  const onDeath = (): void => {
    died = true;
  };
  const onDamage = (packet: { entityId: number; sourceTypeId: number }): void => {
    if (!bot.entity || packet.entityId !== bot.entity.id) return;
    if (packet.sourceTypeId === DROWN_TYPE_ID) drownHurts++;
  };
  bot.once("death", onDeath);
  bot._client.on("damage_event", onDamage);
  const samples: string[] = [];
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  let last = t0;
  try {
    arena.body.reflexes.start();
    while (Date.now() - t0 < ms && !died) {
      const now = Date.now();
      const p = bot.entity.position;
      const wet = eyesInWater(bot);
      const air = bot.oxygenLevel ?? 20;
      const eyeCell = p.offset(0, 1.62, 0).floored();
      const inDoor = doorAt(eyeCell);
      lowest = Math.min(lowest, bot.health);
      if (air < 20) wasLow = true;
      if (!wet && toAir === null) toAir = Math.round((now - t0) / 100) / 10;
      if (!wet) out = true;
      if (wet && out && air < 20) leftEarly = true;
      if (wet) out = false;
      if (wasLow && air >= 20 && toFull === null) toFull = Math.round((now - t0) / 100) / 10;
      if (inDoor) inDoorMs += now - last;
      if (wasInDoor && !inDoor) leftDoorAt = { air, health: Math.round(bot.health * 10) / 10 };
      wasInDoor = inDoor;
      last = now;
      const c = bot.controlState;
      const keys = ([["forward", "f"], ["back", "b"], ["jump", "j"], ["sneak", "n"], ["sprint", "r"]] as const).filter(([k]) => c[k]).map(([, l]) => l).join("") || "-";
      samples.push(`${((now - t0) / 1000).toFixed(1)} ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} ${bot.entity.onGround ? "g" : "a"} eyes:${wet ? "W" : inDoor ? "door" : "air"} air:${air} hp:${bot.health.toFixed(1)} food:${bot.food} keys:${keys} ${reactingOf(bot) ?? ""}`);
      await sleep(100);
    }
  } finally {
    bot.removeListener("death", onDeath);
    bot._client.removeListener("damage_event", onDamage);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 600)}`] : []));
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${TREE}-${label}.txt`), `${samples.join("\n")}\n\n${lines.join("\n")}\n`);
  }
  const p = bot.entity.position;
  return {
    alive: !died,
    lowest: died ? 0 : Math.round(lowest * 10) / 10,
    drownHurts,
    toAir,
    toFull,
    leftEarly,
    inDoor: Math.round(inDoorMs / 100) / 10,
    leftDoorAt,
    endHealth: Math.round(bot.health * 10) / 10,
    endAir: bot.oxygenLevel ?? 20,
    endWet: eyesInWater(bot),
    lines,
    at: `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`,
    path: samples.filter((_, i) => i % 10 === 0).join(" | ")
  };
}

function report(t: TestContext, name: string, rep: number, o: Watched): void {
  const row = { alive: o.alive, lowest: o.lowest, drownHurts: o.drownHurts, toAir: o.toAir, toFull: o.toFull, leftEarly: o.leftEarly, inDoor: o.inDoor, leftDoorAt: o.leftDoorAt, end: { health: o.endHealth, air: o.endAir, wet: o.endWet }, at: o.at };
  console.log(`ICE10S ${TREE} ${name} ${rep + 1} ${JSON.stringify(row)}`);
  t.diagnostic(`rep ${rep + 1}: ${JSON.stringify(row)}; ${o.lines.join(" | ") || "no reflex"}`);
  if (!o.alive) t.diagnostic(`rep ${rep + 1} path: ${o.path}`);
}

describe("10s: under the ice sheet (z10l-s6's drowning)", () => {
  test("surface: where the flight left the bot under the ice, air 6, health 20, 3 doors, no axe", { skip: !want("surface") }, async (t) => {
    const bot = arena.bot;
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await settle();
      await atSite(FLEE_END);
      // The run's door out: the water it stood in (the lake's sources) back.
      await ow(`setblock ${RUN_DOOR.x} ${RUN_DOOR.y + 1} ${RUN_DOOR.z} minecraft:water`);
      await ow(`setblock ${RUN_DOOR.x} ${RUN_DOOR.y} ${RUN_DOOR.z} minecraft:water`);
      await kit(RUN_KIT);
      await ow(`tp {bot} ${FLEE_END.x} ${FLEE_END.y} ${FLEE_END.z}`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(FLEE_END.x, FLEE_END.y, FLEE_END.z)) < 1.5, "the bot under the ice", 10000);
      await cmd("effect clear {bot}");
      await holdUntilAir(FLEE_END, 6);
      trailFromTheHole();
      const o = await watch(t, `surface-${rep + 1}`, 40000);
      report(t, "surface", rep, o);
      outcomes.push(o);
      await killAround();
    }
    if (CHECK) for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.equal(o.drownHurts, 0, `no drowning hurt: ${o.lines.join(" | ")}`);
    }
  });

  test("entry: where the run's hurts came (117.7, 58.9, -20907.5), against the sand bank under its door spot, air 4, health 20", { skip: !want("entry") }, async (t) => {
    const bot = arena.bot;
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await settle();
      await atSite(AT_THE_BANK);
      await ow(`setblock ${RUN_DOOR.x} ${RUN_DOOR.y + 1} ${RUN_DOOR.z} minecraft:water`);
      await ow(`setblock ${RUN_DOOR.x} ${RUN_DOOR.y} ${RUN_DOOR.z} minecraft:water`);
      await kit(RUN_KIT);
      await ow(`tp {bot} ${AT_THE_BANK.x} ${AT_THE_BANK.y} ${AT_THE_BANK.z}`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(AT_THE_BANK.x, AT_THE_BANK.y, AT_THE_BANK.z)) < 1.5, "the bot at the bank", 10000);
      await cmd("effect clear {bot}");
      await holdUntilAir(AT_THE_BANK, 4);
      trailFromTheHole();
      const o = await watch(t, `entry-${rep + 1}`, 40000);
      report(t, "entry", rep, o);
      outcomes.push(o);
      await killAround();
    }
    if (CHECK) for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.equal(o.drownHurts, 0, `no drowning hurt: ${o.lines.join(" | ")}`);
    }
  });

  test("door: beside the run's door (left there by the first air reaction) at air 2 and health 8: in, and kept there until the air is full and the health back", { skip: !want("door") }, async (t) => {
    const bot = arena.bot;
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await settle();
      await atSite(BESIDE_DOOR);
      assert.ok(doorAt(RUN_DOOR) && doorAt(RUN_DOOR.offset(0, 1, 0)), "the run's door standing");
      // Two doors left (the run had placed one); the hunger bar as it was then (17).
      await kit(RUN_KIT.map(([n, c]) => [n, n === "spruce_door" ? 2 : c] as [string, number]));
      await cmd("effect clear {bot} minecraft:instant_health");
      await cmd("effect clear {bot} minecraft:saturation");
      await cmd("effect give {bot} minecraft:hunger 6 255 true");
      await eventually(() => bot.food <= 17, "food 17", 25000);
      await cmd("effect clear {bot} minecraft:hunger");
      await ow(`tp {bot} ${BESIDE_DOOR.x} ${BESIDE_DOOR.y} ${BESIDE_DOOR.z}`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(BESIDE_DOOR.x, BESIDE_DOOR.y, BESIDE_DOOR.z)) < 1.5, "the bot beside the door", 10000);
      await holdUntilAir(BESIDE_DOOR, 2);
      await healthTo(8);
      trailFromTheHole();
      // The run's first reaction placed it and was cut by its time limit: a door left for air, as the body remembers it.
      noteLeftDoor(bot, RUN_DOOR);
      const o = await watch(t, `door-${rep + 1}`, 80000);
      report(t, "door", rep, o);
      outcomes.push(o);
      await killAround();
    }
    if (CHECK) for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.ok(o.inDoor > 0, `in the door's air: ${o.lines.join(" | ")}`);
      assert.ok(!o.leftDoorAt || (o.leftDoorAt.air >= 20 && o.leftDoorAt.health >= 19), `out of the door only with full air and the health back: ${JSON.stringify(o.leftDoorAt)}; ${o.lines.join(" | ")}`);
    }
  });

  test("flee: from the hole in the ice with a drowned held under the ice 7 off", { skip: !want("flee") }, async (t) => {
    const bot = arena.bot;
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await settle();
      await atSite(HOLE);
      await kit(RUN_KIT);
      await ow(`tp {bot} ${HOLE.x} ${HOLE.y} ${HOLE.z}`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(HOLE.x, HOLE.y, HOLE.z)) < 1.5, "the bot in the hole", 10000);
      await eventually(() => (bot.oxygenLevel ?? 20) >= 20, "full air", 10000);
      await ow(`summon minecraft:drowned ${DROWNED_AT.x} ${DROWNED_AT.y} ${DROWNED_AT.z} {NoAI:1b,PersistenceRequired:1b}`);
      await eventually(() => Object.values(bot.entities).some((e) => e.name === "drowned"), "the drowned in sight", 8000);
      trailFromTheHole();
      const o = await watch(t, `flee-${rep + 1}`, 30000);
      report(t, "flee", rep, o);
      outcomes.push(o);
      await killAround();
    }
    if (CHECK) for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.equal(o.drownHurts, 0, `no drowning hurt: ${o.lines.join(" | ")}`);
    }
  });

  /** The plain case: a basin in the sky, water 8 deep, ice over all of it; the bot 4 under the ice in the middle. */
  async function plain(t: TestContext, name: string, doors: boolean): Promise<void> {
    const bot = arena.bot;
    const outcomes: Watched[] = [];
    const lo = { x: P.x - PLAIN_HALF, z: P.z - PLAIN_HALF };
    const hi = { x: P.x + PLAIN_HALF, z: P.z + PLAIN_HALF };
    const top = P.y + PLAIN_DEPTH;
    const start: Vec3Like = { x: P.x + 0.5, y: top - 4, z: P.z + 0.5 };
    for (let rep = 0; rep < REPS; rep++) {
      await settle();
      await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
      await ow(`forceload add ${P.x - 10} ${P.z - 10} ${P.x + 10} ${P.z + 10}`);
      await ow(`tp {bot} ${P.x + 0.5} ${top + 12} ${P.z + 0.5}`);
      await eventually(() => Math.abs(bot.entity.position.x - (P.x + 0.5)) < 1 && !!bot.blockAt(new Vec3(P.x, P.y, P.z)), "over the basin", 20000);
      await ow(`fill ${lo.x - 1} ${P.y - 1} ${lo.z - 1} ${hi.x + 1} ${top + 2} ${hi.z + 1} minecraft:stone`);
      await ow(`fill ${lo.x} ${P.y} ${lo.z} ${hi.x} ${top - 1} ${hi.z} minecraft:water`);
      await ow(`fill ${lo.x} ${top} ${lo.z} ${hi.x} ${top} ${hi.z} minecraft:ice`);
      await ow(`fill ${lo.x - 1} ${top + 1} ${lo.z - 1} ${hi.x + 1} ${top + 2} ${hi.z + 1} minecraft:air`);
      await kit(doors ? [["iron_sword", 1], ["iron_pickaxe", 1], ["spruce_door", 3], ["cobblestone", 64], ["cooked_mutton", 16]] : [["iron_sword", 1], ["iron_pickaxe", 1], ["cobblestone", 64], ["cooked_mutton", 16]]);
      await ow(`tp {bot} ${start.x} ${start.y} ${start.z}`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x, start.y, start.z)) < 1.5, "the bot under the ice", 10000);
      await cmd("effect clear {bot}");
      await holdUntilAir(start, 6);
      airTrailOf(bot).length = 0;
      const o = await watch(t, `${name}-${rep + 1}`, 40000);
      report(t, name, rep, o);
      outcomes.push(o);
      await killAround();
    }
    if (CHECK) for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.equal(o.drownHurts, 0, `no drowning hurt: ${o.lines.join(" | ")}`);
    }
  }

  test("plain: 4 under a sheet of ice over deep water at air 6, 3 doors and an iron pickaxe", { skip: !want("plain") }, async (t) => {
    await plain(t, "plain", true);
  });

  test("plain-nodoor: 4 under a sheet of ice over deep water at air 6, an iron pickaxe, no doors", { skip: !want("plain-nodoor") }, async (t) => {
    await plain(t, "plain-nodoor", false);
  });
});
