// Server tests of round 8v (docs/phases/8v.md): z5e-s5's death (131.37 min, "shot by Skeleton"), in full iron, three
// shields and a diamond sword, two skeletons and a creeper about at dusk, the bot under a rock roof 5 to 17 blocks over
// its head all along (the night's care off there, caution.ts underOpenSky). A field of grass on dirt (barriers round it,
// lit so that nothing spawns), the run's gear (full iron, a shield in the off hand and two more, a diamond sword, 64
// cobblestone, two stone pickaxes, 7 melon slices and a cooked beef, the bar at 16), two skeletons with bows set on the
// bot 9 and 10 off and a creeper 14 off, the time 13,500. The reflexes alone (no model), for up to 120 s.
//   "roof<h>": a stone roof 7 over the field (the run's: the night's care off); "open<h>": no roof (the night's care on).
//   <h> the health at the start: 19 (the run's at 129.0 min), 11 and 7.5 (its two flights' starts).
// The file imports nothing of round 8v, so the same file runs on the line (a frozen copy with this file copied in).
// SKELNIGHT8V names the cases (default roof7,open7), SKELNIGHT8V_REPS the reps (default 2), SKELNIGHT8V_EXPECT=after adds
// the round's assertions.
// Run with: npx tsx tools/coordinator/lockrun.ts 5 8v -- npx tsx --test --test-concurrency=1 src/body/skeletonNight8v.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ONLY = (process.env.SKELNIGHT8V ?? "roof7,open7").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.SKELNIGHT8V_REPS ?? 2);
const expectAfter = (process.env.SKELNIGHT8V_EXPECT ?? "").trim() === "after";
const r1 = (v: number): number => Math.round(v * 10) / 10;

interface Outcome {
  died: boolean;
  by: string;
  lowest: number;
  end: number;
  started: string[];
  ended: string[];
  hurts: string[];
  track: string[];
  where: string;
  left: string;
  seconds: number;
}

const living = (names: string[]): Entity[] => Object.values(arena.bot.entities).filter((e) => !!e.name && names.includes(e.name) && e.position && (e as { health?: number }).health !== 0 && e.isValid !== false);

/** The reflexes on for `ms` or until a death or both skeletons dead (and the reaction over), everything noted. */
async function watch(ms: number, origin: { x: number; y: number; z: number }): Promise<Outcome> {
  const bot = arena.bot;
  const t0 = Date.now();
  const sec = (): number => r1((Date.now() - t0) / 1000);
  const started: string[] = [];
  const ended: string[] = [];
  const hurts: string[] = [];
  const track: string[] = [];
  let died = false;
  let by = "";
  let lowest = bot.health;
  let last = bot.health;
  const o = new Vec3(origin.x, origin.y, origin.z);
  const rel = (p: Vec3): string => `(${r1(p.x - o.x)},${r1(p.y - o.y)},${r1(p.z - o.z)})`;
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${sec()} ${data.name}: ${data.why.slice(0, 220)}`);
  };
  const onEnd = (data: { name: string; outcome?: string }): void => {
    ended.push(`${sec()} ${data.name}: ${(data.outcome ?? "").slice(0, 200)}`);
  };
  const onDeath = (): void => {
    died = true;
  };
  const onChat = (msg: { toString(): string }): void => {
    const s = msg.toString();
    if (s.includes(bot.username) && /slain|blown|died|killed|shot|starved/.test(s)) by = s;
  };
  const onHealth = (): void => {
    if (bot.health < last - 0.01) {
      const shield = bot.inventory.slots[45]?.name === "shield" ? (bot.usingHeldItem ? "up" : "down") : "none";
      hurts.push(`${sec()} ${r1(last)}->${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"} shield ${shield}`);
    }
    last = bot.health;
    lowest = Math.min(lowest, bot.health);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("death", onDeath);
  bot.on("message", onChat as never);
  bot.on("health", onHealth);
  try {
    arena.body.reflexes.start();
    let lastTrack = 0;
    while (Date.now() - t0 < ms && !died) {
      if (living(["skeleton"]).length === 0 && arena.body.reflexes.reacting === null) break;
      if (Date.now() - lastTrack >= 1000 && track.length < 200) {
        lastTrack = Date.now();
        const near = Object.values(bot.entities)
          .filter((e) => e !== bot.entity && e.position && e.isValid !== false && ["zombie", "skeleton", "creeper"].includes(e.name ?? ""))
          .map((e) => `${e.name![0]}${e.id % 1000}@${r1(e.position.distanceTo(bot.entity.position))}`)
          .join(" ");
        track.push(`${sec()} ${rel(bot.entity.position)} h${r1(bot.health)} f${bot.food} ${arena.body.reflexes.reacting ?? "-"} [${near}]`);
      }
      await sleep(100);
    }
    await eventually(() => arena.body.reflexes.reacting === null || died, "the reaction over", 20000).catch(() => undefined);
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("death", onDeath);
    bot.removeListener("message", onChat as never);
    bot.removeListener("health", onHealth);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const seconds = sec();
  const left = ["skeleton", "creeper"].map((n) => `${n} ${living([n]).length}`).join(", ");
  const end = died ? 0 : r1(bot.health);
  const where = rel(bot.entity.position);
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { died, by, lowest: died ? 0 : r1(lowest), end, started, ended, hurts, track, where, left, seconds };
}

function report(t: { diagnostic(s: string): void }, label: string, rep: number, o: Outcome): void {
  t.diagnostic(`${label} rep ${rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, ${o.seconds} s; at ${o.where}; left ${o.left}`);
  t.diagnostic(`${label} rep ${rep} started: ${o.started.join(" | ")}`);
  t.diagnostic(`${label} rep ${rep} ended: ${o.ended.join(" | ")}`);
  t.diagnostic(`${label} rep ${rep} hurts: ${o.hurts.join(" | ")}`);
  t.diagnostic(`${label} rep ${rep} track: ${o.track.join("; ")}`);
}

// ---- the field ----------------------------------------------------------------------------------------------------

/** The field's origin (the grass's top at N.y - 1): x and z -FIELD..FIELD. */
const N = { x: 7600, y: 150, z: 7400 };
const FIELD = 24;
/** The roof's height over the grass's top (the run's rock was 5 to 17 over the head). */
const ROOF = 7;
const nat = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: N.x + x, y: N.y + y, z: N.z + z });

async function fillSite(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

/** Grass on dirt over stone, barriers round it, lit so that nothing spawns; with `roof` a stone roof ROOF over it; every mob in it gone. */
async function field(roof: boolean): Promise<void> {
  const F = FIELD + 1;
  const a = nat(-F, -6, -F);
  const b = nat(F, ROOF + 2, F);
  await h.run(`forceload add ${a.x} ${a.z} ${b.x} ${b.z}`);
  await h.run(`kill @e[type=!minecraft:player,x=${a.x},y=${a.y},z=${a.z},dx=${b.x - a.x},dy=${b.y - a.y},dz=${b.z - a.z}]`).catch(() => undefined);
  for (let z0 = -F; z0 <= F; z0 += 16) await fillSite(nat(-F, -6, z0), nat(F, ROOF + 2, Math.min(F, z0 + 15)), "minecraft:air");
  await fillSite(nat(-F, -6, -F), nat(F, -6, F), "minecraft:stone");
  await fillSite(nat(-FIELD, -5, -FIELD), nat(FIELD, -2, FIELD), "minecraft:dirt");
  await fillSite(nat(-FIELD, -1, -FIELD), nat(FIELD, -1, FIELD), "minecraft:grass_block");
  for (const [lo, hi] of [
    [nat(-F, -5, -F), nat(-F, ROOF, F)],
    [nat(F, -5, -F), nat(F, ROOF, F)],
    [nat(-F, -5, -F), nat(F, ROOF, -F)],
    [nat(-F, -5, F), nat(F, ROOF, F)]
  ]) await fillSite(lo, hi, "minecraft:barrier");
  if (roof) await fillSite(nat(-F, ROOF, -F), nat(F, ROOF, F), "minecraft:stone");
  for (let x = -FIELD + 4; x <= FIELD; x += 8) for (let z = -FIELD + 4; z <= FIELD; z += 8) {
    const p = nat(x, 3, z);
    await h.run(`setblock ${p.x} ${p.y} ${p.z} minecraft:light[level=15]`);
  }
}

async function clearField(): Promise<void> {
  const F = FIELD + 1;
  const a = nat(-F, -6, -F);
  const b = nat(F, ROOF + 2, F);
  await h.run(`kill @e[type=!minecraft:player,x=${a.x},y=${a.y},z=${a.z},dx=${b.x - a.x},dy=${b.y - a.y},dz=${b.z - a.z}]`).catch(() => undefined);
  for (let z0 = -F; z0 <= F; z0 += 16) await fillSite(nat(-F, -6, z0), nat(F, ROOF + 2, Math.min(F, z0 + 15)), "minecraft:air").catch(() => undefined);
  await h.run(`forceload remove ${a.x} ${a.z} ${b.x} ${b.z}`).catch(() => undefined);
}

/** The hunger bar to `food` or a little less (no regeneration under 18), then the health to `to` (magic, from full). */
async function lowAt(to: number, food: number): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
  await eventually(() => arena.bot.food <= food, `food ${food}`, 20000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await eventually(() => arena.bot.health >= 20, "full health", 8000).catch(() => undefined);
  if (to < 20) await arena.cmd(`damage {bot} ${Math.max(0.5, Math.round((arena.bot.health - to) * 2) / 2)} minecraft:magic`);
  await eventually(() => arena.bot.health <= to + 0.5, `health ${to}`, 5000);
}

const BOW = `{PersistenceRequired:1b,CanPickUpLoot:0b,equipment:{mainhand:{id:"minecraft:bow",count:1}}}`;

async function summonAt(type: string, p: { x: number; y: number; z: number }, nbt = "{PersistenceRequired:1b}"): Promise<void> {
  const out = await summonArmed(h.run, `summon minecraft:${type} ${p.x + 0.5} ${p.y} ${p.z + 0.5} ${nbt}`);
  assert.match(out, /Summoned/, out);
}

/** z5e-s5's two skeletons (set on the bot) and its creeper. */
const MOBS: Array<{ type: string; x: number; z: number; nbt?: string; set?: boolean }> = [
  { type: "skeleton", x: -5, z: 8, nbt: BOW, set: true },
  { type: "skeleton", x: 6, z: 8, nbt: BOW, set: true },
  { type: "creeper", x: 0, z: -14 }
];

/** The run's kit, worn and carried; the bar at 16. */
const KIT: Array<[string, number]> = [["diamond_sword", 1], ["shield", 2], ["cobblestone", 64], ["stone_pickaxe", 2], ["melon_slice", 7], ["cooked_beef", 1]];

async function scene(roof: boolean, health: number): Promise<void> {
  const bot = arena.bot;
  await field(roof);
  for (const [item, n] of KIT) await h.give(item, n);
  await arena.cmd("weather clear");
  const start = nat(0, 0, 0);
  await h.run(`tp ${bot.username} ${start.x + 0.5} ${start.y} ${start.z + 0.5} 0 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (start.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - start.y) < 0.1 && bot.entity.onGround, "the bot on the field", 10000);
  await eventually(() => h.nameAt(nat(0, -1, 0)) === "grass_block" && h.nameAt(nat(12, -1, -12)) === "grass_block" && (!roof || h.nameAt(nat(0, ROOF, 0)) === "stone"), "the field at the client", 10000);
  await lowAt(health, 16);
  // The set-up's loss out of the 5 s the fast-loss read looks back over (reflexes.ts FAST_LOSS_MS): no break-off for it.
  await sleep(5500);
  await h.wearIron();
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[6]?.name === "iron_chestplate" && bot.inventory.slots[5]?.name === "iron_helmet", "the iron worn");
  await arena.cmd("time set 13500");
  await eventually(() => Math.abs(bot.time.timeOfDay - 13500) < 200, "the time at the client", 5000);
  // Untouchable while they are set on it (an arrow before the reflexes run is no measurement).
  await arena.cmd("effect give {bot} minecraft:resistance 10 255 true");
  for (const m of MOBS) await summonAt(m.type, nat(m.x, 0, m.z), m.nbt);
  await eventually(() => living(["skeleton"]).length >= 2 && living(["creeper"]).length >= 1, "the mobs at the client", 8000);
  for (const m of MOBS.filter((n) => n.set)) {
    const p = nat(m.x, 0, m.z);
    await h.run(`damage @e[type=minecraft:${m.type},limit=1,sort=nearest,x=${p.x + 0.5},y=${p.y},z=${p.z + 0.5},distance=..2] 1 minecraft:player_attack by ${bot.username}`);
  }
  await sleep(1500);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await eventually(() => !Object.keys(bot.entity.effects ?? {}).length, "the resistance off at the client", 3000).catch(() => undefined);
  (arena.body.reflexes as unknown as { digInQuietUntil?: number }).digInQuietUntil = 0;
}

before(async () => {
  arena = await openArena("SkelNight8vBot");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  arena?.body.reflexes.stop();
  await clearField().catch(() => undefined);
  if (want("place7")) {
    await h.run(`forceload remove ${PLACE_LO.x} ${PLACE_LO.z} ${PLACE_HI.x} ${PLACE_HI.z}`).catch(() => undefined);
    await h.run(`forceload remove ${PLACE_LO.x + COPY_DX - 1} ${PLACE_LO.z - 1} ${PLACE_HI.x + COPY_DX} ${PLACE_HI.z}`).catch(() => undefined);
  }
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

async function nextRep(): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await arena.reset();
  for (const e of Object.values(arena.bot.entities)) if (e !== arena.bot.entity) delete arena.bot.entities[e.id];
}

// ---- the run's own place: z5e-s5's rock roof (the pool's seed, compose.yaml MC_SEED, makes it the same on every server) --

/** The box round the fight and the flight (the run's x 17947 to 17960, z 11153 to 11189), kept as it was in a copy. */
const PLACE_LO = { x: 17930, y: 60, z: 11140 };
const PLACE_HI = { x: 17980, y: 105, z: 11200 };
/** The copy, this far west: put back over the place before each rep. */
const COPY_DX = -10000;
/** A block by the copy that says it is there. */
const COPY_MARK = { x: PLACE_LO.x + COPY_DX - 1, y: PLACE_LO.y, z: PLACE_LO.z - 1 };
/** The flight's start at 130.42 min (health 7.5), the two skeletons' feet then. */
const PLACE_BOT = { x: 17956.5, y: 69, z: 11181.5 };
const PLACE_SKELETONS = [
  { x: 17953, y: 66, z: 11187 },
  { x: 17953, y: 68, z: 11177 }
];

async function cloneBox(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): Promise<void> {
  const dx = PLACE_HI.x - PLACE_LO.x;
  const dy = PLACE_HI.y - PLACE_LO.y;
  for (let z0 = 0; z0 <= PLACE_HI.z - PLACE_LO.z; z0 += 12) {
    const z1 = Math.min(PLACE_HI.z - PLACE_LO.z, z0 + 11);
    let reply = "";
    for (let attempt = 0; attempt < 100; attempt++) {
      reply = await h.run(`clone ${from.x} ${from.y} ${from.z + z0} ${from.x + dx} ${from.y + dy} ${from.z + z1} ${to.x} ${to.y} ${to.z + z0}`);
      if (/^Successfully cloned|^No blocks were cloned|cloned \d+ block/i.test(reply)) break;
      await sleep(200);
    }
    if (!/cloned/i.test(reply)) throw new Error(`clone answered "${reply}"`);
  }
}

/** The run's place as it was (from the copy, made once from the place itself), every mob in it gone. */
async function place(): Promise<void> {
  const copy = { x: PLACE_LO.x + COPY_DX, y: PLACE_LO.y, z: PLACE_LO.z };
  await h.run(`forceload add ${PLACE_LO.x} ${PLACE_LO.z} ${PLACE_HI.x} ${PLACE_HI.z}`);
  await h.run(`forceload add ${copy.x - 1} ${copy.z - 1} ${copy.x + PLACE_HI.x - PLACE_LO.x} ${copy.z + PLACE_HI.z - PLACE_LO.z}`);
  const marked = /passed/i.test(await h.run(`execute if block ${COPY_MARK.x} ${COPY_MARK.y} ${COPY_MARK.z} minecraft:emerald_block`));
  if (!marked) {
    await cloneBox(PLACE_LO, copy);
    await h.run(`setblock ${COPY_MARK.x} ${COPY_MARK.y} ${COPY_MARK.z} minecraft:emerald_block`);
  }
  await h.run(`kill @e[type=!minecraft:player,x=${PLACE_LO.x},y=${PLACE_LO.y},z=${PLACE_LO.z},dx=${PLACE_HI.x - PLACE_LO.x},dy=${PLACE_HI.y - PLACE_LO.y},dz=${PLACE_HI.z - PLACE_LO.z}]`).catch(() => undefined);
  await cloneBox(copy, PLACE_LO);
}

async function placeScene(health: number): Promise<void> {
  const bot = arena.bot;
  await place();
  for (const [item, n] of KIT) await h.give(item, n);
  await arena.cmd("weather clear");
  await h.run(`tp ${bot.username} ${PLACE_BOT.x} ${PLACE_BOT.y} ${PLACE_BOT.z} 160 0`);
  await eventually(() => Math.abs(bot.entity.position.x - PLACE_BOT.x) < 0.3 && Math.abs(bot.entity.position.z - PLACE_BOT.z) < 0.3 && bot.entity.onGround, "the bot at the place", 15000);
  await eventually(() => h.nameAt({ x: 17956, y: 68, z: 11181 }) === "grass_block" && h.nameAt({ x: 17956, y: 75, z: 11181 }) === "stone", "the place at the client", 15000);
  await lowAt(health, 15);
  await sleep(5500);
  await h.wearIron();
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[6]?.name === "iron_chestplate" && bot.inventory.slots[5]?.name === "iron_helmet", "the iron worn");
  await arena.cmd("time set 13400");
  await eventually(() => Math.abs(bot.time.timeOfDay - 13400) < 200, "the time at the client", 5000);
  await arena.cmd("effect give {bot} minecraft:resistance 10 255 true");
  for (const s of PLACE_SKELETONS) await summonAt("skeleton", s, BOW);
  await eventually(() => living(["skeleton"]).length >= 2, "the skeletons at the client", 8000);
  for (const s of PLACE_SKELETONS) await h.run(`damage @e[type=minecraft:skeleton,limit=1,sort=nearest,x=${s.x + 0.5},y=${s.y},z=${s.z + 0.5},distance=..2] 1 minecraft:player_attack by ${bot.username}`);
  await sleep(1500);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await eventually(() => !Object.keys(bot.entity.effects ?? {}).length, "the resistance off at the client", 3000).catch(() => undefined);
  (arena.body.reflexes as unknown as { digInQuietUntil?: number }).digInQuietUntil = 0;
}

describe("8v: z5e-s5's own place, under its rock roof, the flight's start", () => {
  test(`place7: the run's place and gear at 130.42 min, health 7.5, the bar at 15, two skeletons, time 13,400 (${REPS} reps)`, { skip: !want("place7"), timeout: REPS * 200000 + 60000 }, async (t) => {
    const outs: Outcome[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      if (rep > 1) await nextRep();
      await placeScene(7.5);
      const o = await watch(90000, PLACE_BOT);
      report(t, "PLACE7", rep, o);
      outs.push(o);
    }
    t.diagnostic(`SUMMARY place7: alive ${outs.filter((o) => !o.died).length}/${outs.length}; lowest ${outs.map((o) => o.lowest).join(", ")}; end ${outs.map((o) => o.end).join(", ")}; left ${outs.map((o) => o.left).join(" / ")}`);
  });
});

const CASES: Array<{ name: string; roof: boolean; health: number }> = [
  { name: "roof19", roof: true, health: 19 },
  { name: "roof11", roof: true, health: 11 },
  { name: "roof7", roof: true, health: 7.5 },
  { name: "open19", roof: false, health: 19 },
  { name: "open11", roof: false, health: 11 },
  { name: "open7", roof: false, health: 7.5 }
];

describe("8v: z5e-s5's two skeletons and a creeper in full iron, a shield and a diamond sword", () => {
  for (const c of CASES) {
    test(`${c.name}: ${c.roof ? "under a stone roof 7 up" : "under the open sky"}, health ${c.health}, time 13,500 (${REPS} reps)`, { skip: !want(c.name), timeout: REPS * 200000 + 30000 }, async (t) => {
      const outs: Outcome[] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        if (rep > 1) await nextRep();
        await scene(c.roof, c.health);
        const o = await watch(120000, N);
        report(t, c.name.toUpperCase(), rep, o);
        outs.push(o);
      }
      t.diagnostic(`SUMMARY ${c.name}: alive ${outs.filter((o) => !o.died).length}/${outs.length}; lowest ${outs.map((o) => o.lowest).join(", ")}; end ${outs.map((o) => o.end).join(", ")}; left ${outs.map((o) => o.left).join(" / ")}`);
      if (expectAfter) for (const o of outs) assert.ok(!o.died, `alive: ${o.by} ${o.hurts.join(" | ")}`);
    });
  }
});
