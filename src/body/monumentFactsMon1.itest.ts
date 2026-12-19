// mon1 (docs/phases/mon1.md): the game's facts this round builds on, read on the server, not assumed.
// 1. Where the tests' world (TEST_SEED) has an ocean monument and a stronghold near 4o2's e3 place (3680, 11376), by the
//    server's locate (the harness's, never the bot's).
// 2. The monument as the bot's chunks and entities tell it (monument.ts): its blocks' box, its guardians and elder guardians.
// 3. Whether an elder guardian's Mining Fatigue reaches a player riding a boat on the water within 50, one standing out of the
//    water within 50, and none beyond 50 (the game's rule: every 1200 ticks, Mining Fatigue III for 6000 ticks, to each
//    survival player within 50).
// Run: MON1_FACTS=locate,monument,effect npm run test:file -- --keep src/body/monumentFactsMon1.itest.ts
// Read on test server 3, 2026-12-08 (docs/phases/mon1.md, section 1): the stronghold (3680, 11376) is e3's, in the tests'
// world; the nearest monument (3936, 11456), 268 off; its blocks' chunks x 3904..3968, z 11424..11488, blocks y 38..60, the
// sea's top cell 62, the floor about y 39; elders at (3919.6, 44, 11469.6), (3935.8, 52, 11458.9), (3949, 42, 11464). A rider in
// a boat 40 off an elder got Mining Fatigue III for 6000 ticks (5.5 s after the start of the wait), one standing on a block out
// of the water 40 off the same (58.1 s), a rider 56 off none in 65 s. Stone with an iron pickaxe: 0.4 s dry, 1.9 s under water;
// under Fatigue III 138.9 s dry, 694 s under water.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { parseLocate } from "../eval/setup";
import { monumentBox } from "./monument";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
const parts = new Set((process.env.MON1_FACTS ?? "locate,monument,effect").split(",").map((s) => s.trim()));
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("MonFactBot");
});

after(async () => {
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const E3 = { x: 3680, z: 11376 };

async function locate(what: string, at: { x: number; z: number }): Promise<{ x: number; z: number } | null> {
  const out = await arena.cmd(`execute in minecraft:overworld positioned ${at.x} 64 ${at.z} run locate structure minecraft:${what}`);
  return parseLocate(out);
}

test("mon1 facts: the stronghold and the ocean monument near e3's place (3680, 11376) in the tests' world", { skip: !parts.has("locate") }, async (t) => {
  const sh = await locate("stronghold", E3);
  const mon = await locate("monument", E3);
  t.diagnostic(`stronghold nearest (3680, 11376): ${JSON.stringify(sh)}; monument nearest: ${JSON.stringify(mon)}${mon ? `, ${Math.round(Math.hypot(mon.x - E3.x, mon.z - E3.z))} off` : ""}`);
  for (const o of [{ x: 0, z: 0 }, { x: 2000, z: 2000 }, { x: 8200, z: 8200 }]) {
    const m = await locate("monument", o);
    t.diagnostic(`monument nearest (${o.x}, ${o.z}): ${JSON.stringify(m)}`);
  }
  assert.ok(mon);
});

/** Loads the column area round a point and stands the bot on a barrier block high over it. */
async function standOver(x: number, z: number, y: number): Promise<void> {
  await ow(`forceload add ${x - 64} ${z - 64} ${x + 64} ${z + 64}`);
  await sleep(4000);
  await ow(`setblock ${x} ${y - 1} ${z} minecraft:barrier`);
  await ow(`tp ${arena.bot.username} ${x + 0.5} ${y} ${z + 0.5}`);
  await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(x + 0.5, y, z + 0.5)) < 1 && arena.bot.entity.onGround, "on the barrier", 20000);
  await sleep(8000);
}

test("mon1 facts: the monument as the bot's chunks and entities tell it (its box, its guardians, its elders with their heights)", { skip: !parts.has("monument") }, async (t) => {
  const mon = await locate("monument", E3);
  assert.ok(mon);
  await standOver(mon.x, mon.z, 130);
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  const box = monumentBox(bot, 128, 0);
  const near = Object.values(bot.entities).filter((e) => /guardian/.test(e.name ?? ""));
  t.diagnostic(`monument at ${JSON.stringify(mon)}: the blocks' box (no margin) ${JSON.stringify(box)}`);
  for (const e of near) t.diagnostic(`${e.name} at (${e.position.x.toFixed(1)}, ${e.position.y.toFixed(1)}, ${e.position.z.toFixed(1)}), ${e.position.distanceTo(bot.entity.position).toFixed(1)} from the bot`);
  // The monument's blocks by height: the sections' palettes (a section is 16 high from y -64).
  const world = bot.world as unknown as { getColumn(x: number, z: number): { sections: Array<{ palette?: number[]; data?: { palette?: number[] } } | null> } | null };
  const states = new Set<number>();
  for (const n of ["prismarine", "prismarine_bricks", "dark_prismarine", "sea_lantern"]) {
    const b = bot.registry.blocksByName[n];
    for (let s = b.minStateId!; s <= b.maxStateId!; s++) states.add(s);
  }
  const ys = new Set<number>();
  for (let cx = Math.floor(mon.x / 16) - 4; cx <= Math.floor(mon.x / 16) + 4; cx++) {
    for (let cz = Math.floor(mon.z / 16) - 4; cz <= Math.floor(mon.z / 16) + 4; cz++) {
      const col = world.getColumn(cx, cz);
      col?.sections.forEach((s, i) => {
        const pal = s?.palette ?? s?.data?.palette;
        if (Array.isArray(pal) && pal.some((p) => states.has(p))) ys.add(-64 + i * 16);
      });
    }
  }
  t.diagnostic(`sections holding the monument's blocks start at y ${[...ys].sort((a, b) => a - b).join(", ")}`);
  // Block by block on its middle column and a cross through it: the lowest and highest monument block.
  let lo = 999;
  let hi = -999;
  for (let x = mon.x - 40; x <= mon.x + 40; x += 2) {
    for (let z = mon.z - 40; z <= mon.z + 40; z += 2) {
      for (let y = 20; y <= 70; y++) {
        const b = bot.blockAt(new Vec3(x, y, z));
        if (b && /prismarine|sea_lantern/.test(b.name)) {
          lo = Math.min(lo, y);
          hi = Math.max(hi, y);
        }
      }
    }
  }
  t.diagnostic(`monument blocks from y ${lo} to ${hi}; the sea's top at the middle: ${(() => {
    for (let y = 80; y > 30; y--) if (bot.blockAt(new Vec3(mon.x + 45, y, mon.z + 45))?.name === "water") return y;
    return "?";
  })()}; the floor 45 off the middle: ${(() => {
    for (let y = 70; y > -10; y--) {
      const b = bot.blockAt(new Vec3(mon.x + 45, y, mon.z + 45));
      if (b && b.boundingBox === "block") return `${b.name} at y ${y}`;
    }
    return "?";
  })()}`);
  const elders = near.filter((e) => e.name === "elder_guardian");
  t.diagnostic(`${elders.length} elders, ${near.length - elders.length} guardians in the bot's entities`);
});

/** Holds the test until the bot has Mining Fatigue or `ms` pass: seconds waited, or null. */
async function fatigueWithin(ms: number): Promise<{ s: number; level: number; ticks: number } | null> {
  const bot = arena.bot;
  const id = bot.registry.effectsByName.MiningFatigue.id;
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const e = (bot.entity.effects as unknown as Record<number, { amplifier: number; duration: number } | undefined>)[id];
    if (e) return { s: Math.round((Date.now() - t0) / 100) / 10, level: e.amplifier + 1, ticks: e.duration };
    await sleep(200);
  }
  return null;
}

/**
 * The sky site for the effect: a water tank for the elder (closed in barrier, 5 by 5 by 4), and a pool for the boat 60 long
 * along x at the same height (open to the sky), the bot set into a boat on it at a distance from the elder.
 */
const SKY = { x: 8600, y: 150, z: 8600 };

async function buildEffectSite(): Promise<void> {
  const s = SKY;
  await ow(`forceload add ${s.x - 16} ${s.z - 16} ${s.x + 80} ${s.z + 16}`);
  await sleep(3000);
  await ow(`fill ${s.x - 4} ${s.y - 5} ${s.z - 4} ${s.x + 4} ${s.y + 1} ${s.z + 4} minecraft:barrier`);
  await ow(`fill ${s.x - 3} ${s.y - 4} ${s.z - 3} ${s.x + 3} ${s.y} ${s.z + 3} minecraft:water`);
  await ow(`fill ${s.x + 8} ${s.y - 3} ${s.z - 5} ${s.x + 72} ${s.y} ${s.z + 5} minecraft:barrier`);
  await ow(`fill ${s.x + 9} ${s.y - 2} ${s.z - 4} ${s.x + 71} ${s.y} ${s.z + 4} minecraft:water`);
  await ow(`kill @e[type=!minecraft:player,x=${s.x - 16},y=${s.y - 10},z=${s.z - 16},dx=100,dy=30,dz=32]`);
}

async function intoBoatAt(dx: number): Promise<void> {
  const bot = arena.bot;
  const s = SKY;
  await ow(`kill @e[type=minecraft:oak_boat,x=${s.x - 16},y=${s.y - 10},z=${s.z - 16},dx=100,dy=30,dz=32]`);
  await ow(`tp ${bot.username} ${s.x + dx + 0.5} ${s.y + 1} ${s.z + 0.5}`);
  await sleep(1000);
  await ow(`summon minecraft:oak_boat ${s.x + dx + 0.5} ${s.y + 0.6} ${s.z + 0.5}`);
  await sleep(500);
  await arena.cmd(`ride {bot} mount @e[type=minecraft:oak_boat,limit=1,sort=nearest,x=${s.x + dx},y=${s.y},z=${s.z},distance=..4]`);
  await eventually(() => !!(bot as unknown as { vehicle?: unknown }).vehicle, "in the boat", 5000);
}

test("mon1 facts: an elder guardian's Mining Fatigue to a rider in a boat within 50, to one out of the water within 50, none beyond 50", { skip: !parts.has("effect") }, async (t) => {
  await buildEffectSite();
  const bot = arena.bot;
  const s = SKY;
  await ow(`summon minecraft:elder_guardian ${s.x + 0.5} ${s.y - 2} ${s.z + 0.5} {NoAI:0b,PersistenceRequired:1b}`);
  await sleep(1000);
  const elder = Object.values(bot.entities).filter((e) => e.name === "elder_guardian").sort((a, b) => a.position.distanceTo(new Vec3(s.x, s.y, s.z)) - b.position.distanceTo(new Vec3(s.x, s.y, s.z)))[0];
  t.diagnostic(`elder at ${elder ? `(${elder.position.x.toFixed(1)}, ${elder.position.y.toFixed(1)}, ${elder.position.z.toFixed(1)})` : "not seen"}`);
  const results: string[] = [];
  // Beyond 50 first (the control), then the rider within 50, then standing out of the water within 50.
  for (const [what, dx] of [["a rider in a boat 56 off", 56], ["a rider in a boat 40 off", 40]] as const) {
    await arena.cmd("effect clear {bot}");
    await intoBoatAt(dx);
    const d = elder ? bot.entity.position.distanceTo(elder.position).toFixed(1) : "?";
    const got = await fatigueWithin(65_000);
    const riding = !!(bot as unknown as { vehicle?: unknown }).vehicle;
    results.push(`${what} (${d} from the elder, riding ${riding}): ${got ? `Mining Fatigue ${got.level} for ${got.ticks} ticks after ${got.s} s` : "none in 65 s"}`);
    t.diagnostic(results[results.length - 1]);
    await arena.cmd("ride {bot} dismount").catch(() => "");
    await sleep(500);
  }
  await arena.cmd("effect clear {bot}");
  await ow(`kill @e[type=minecraft:oak_boat,x=${s.x - 16},y=${s.y - 10},z=${s.z - 16},dx=100,dy=30,dz=32]`);
  await ow(`setblock ${s.x + 40} ${s.y + 1} ${s.z + 7} minecraft:barrier`);
  await ow(`tp ${bot.username} ${s.x + 40.5} ${s.y + 2} ${s.z + 7.5}`);
  await sleep(1500);
  const d = elder ? bot.entity.position.distanceTo(elder.position).toFixed(1) : "?";
  const got = await fatigueWithin(65_000);
  results.push(`standing on a block out of the water 40 off (${d} from the elder): ${got ? `Mining Fatigue ${got.level} for ${got.ticks} ticks after ${got.s} s` : "none in 65 s"}`);
  t.diagnostic(results[results.length - 1]);
  // The dig time of stone with an iron pickaxe, dry, with the effect on (the body's own estimate, prismarine-block).
  await arena.cmd("give {bot} minecraft:iron_pickaxe 1");
  await sleep(500);
  const stone = bot.registry.blocksByName.stone;
  const pick = bot.registry.itemsByName.iron_pickaxe;
  const Block = (await import("prismarine-block")).default(bot.registry);
  const b = new Block(stone.id, 0, 0);
  t.diagnostic(`stone with an iron pickaxe: dry ${b.digTime(pick.id, false, false, false, [], [])} ms, under water standing ${b.digTime(pick.id, false, true, false, [], [])} ms; with the effect now on the bot: dry ${b.digTime(pick.id, false, false, false, [], bot.entity.effects)} ms, under water ${b.digTime(pick.id, false, true, false, [], bot.entity.effects)} ms`);
  await ow(`kill @e[type=minecraft:elder_guardian,x=${s.x - 16},y=${s.y - 10},z=${s.z - 16},dx=100,dy=30,dz=32]`);
  await arena.cmd("effect clear {bot}");
  assert.ok(results.length === 3);
});
