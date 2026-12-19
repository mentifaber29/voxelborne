// Server tests of round 6d at the places of the coordinator's p1 on 5m2 (rev5m2 R275, server 4),
// read from server 4's region files after the run (testing/fixtures/regionSite.ts; no RCON to it) and
// laid in place on the test's server (siteFixture.laySite). HAZARD_REPS (default 3) sets how often.
//
// - the lake (12.3 min): escape_lava in the deep lava at the lake's top (y -55), the shore one up south
//   and the wall east with the pour's flowing water over them, as the run had them: the game's ticks
//   frozen while it runs (/tick freeze: the water would run dry in a second; players tick on, so the
//   lava burns and the bot moves as ever);
// - the lake, the start of mc.obsidian(10) (9.0 min): the place as the run found it (the run's own
//   obsidian back to lava, its water and the two blocks the walk put down gone), the bot where the
//   model called it with the run's kit; fire resistance worn so the walk is watched to its end;
// - the lava fall (27.7 min and 29.9 min): the two goTos past the lava running down the cave's stair,
//   bare, from where the run's bot started them, at its health then.
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { inventoryCount } from "./items";
import { forgetLavaEscapes, inLavaNow } from "./lavaEscape";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import type { SiteFixture } from "./testing/fixtures/dumpSite";

const REPS = Number(process.env.HAZARD_REPS ?? 3);
const ONLY = (process.env.HAZARDS ?? "").split(",").filter(Boolean);
let arena: Arena;
let difficulty = "normal";
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("HazardTestBot");
  // A file that ended before its after() left the server frozen or peaceful: neither stays.
  await arena.cmd("tick unfreeze");
  const said = await arena.cmd("difficulty");
  difficulty = /is (\w+)/.exec(said)?.[1]?.toLowerCase() ?? "normal";
  // The caves' mobs out of it (castSite.itest's way); the lava and the fire burn as ever.
  await arena.cmd("difficulty peaceful");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.cmd("tick unfreeze").catch(() => undefined);
  await arena?.cmd(`difficulty ${difficulty}`).catch(() => undefined);
  for (const name of ["p1lake-run", "p1fall-run"]) await unloadSite(ow, readSite(name)).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The fixture with some states replaced (the run's own changes undone). */
function edited(site: SiteFixture, change: (state: string, p: Vec3) => string): SiteFixture {
  const palette = [...site.palette];
  const index = new Map(palette.map((s, i) => [s, i]));
  const idx = (s: string): number => {
    let i = index.get(s);
    if (i === undefined) {
      i = palette.length;
      palette.push(s);
      index.set(s, i);
    }
    return i;
  };
  const rows: SiteFixture["rows"] = site.rows.map(([y, z, runs]) => {
    const out: Array<[number, number, number]> = [];
    for (const [dx, length, i] of runs) {
      for (let k = 0; k < length; k++) {
        const j = idx(change(site.palette[i], new Vec3(site.kept.x0 + dx + k, y, z)));
        const last = out[out.length - 1];
        if (last && last[2] === j && last[0] + last[1] === dx + k) last[1]++;
        else out.push([dx + k, 1, j]);
      }
    }
    return [y, z, out];
  });
  return { ...site, palette, rows };
}

/** The lake as mc.obsidian found it: the run's obsidian at -55 lava again, its water and its two blocks gone. */
function lakeBefore(site: SiteFixture): SiteFixture {
  const placed = new Set(["-2506,-54,6351", "-2508,-54,6352"]);
  return edited(site, (s, p) => {
    if (s === "minecraft:obsidian" && p.y === -55) return "minecraft:lava[level=0]";
    if (/^minecraft:water/.test(s)) return "minecraft:air";
    if (placed.has(`${p.x},${p.y},${p.z}`)) return "minecraft:air";
    return s;
  });
}

async function kit(items: Array<[string, number]>, armour: boolean): Promise<void> {
  await cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "empty inventory");
  if (armour) for (const [slot, item] of [["armor.head", "golden_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([item, n]) => inventoryCount(arena.bot, item) >= Math.min(n, 64)), "the kit", 8000);
}

async function placeBot(p: Vec3Like, health: number, food = 20): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  // 6z: each rep afresh (a second escape from the same cell within 30 s covers the edge's lava).
  forgetLavaEscapes(arena.bot);
  // No fire left from a test before (a death in the lava, a touch).
  // (After a death the client may keep the old flag a while: not waited on for ever.)
  await eventually(() => !onFire(arena.bot.entity), "the fire out", 16000).catch(() => undefined);
  await ow(`tp {bot} ${p.x} ${p.y} ${p.z}`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - p.x, arena.bot.entity.position.z - p.z) < 0.6 && !!arena.bot.blockAt(new Vec3(p.x + 12, p.y, p.z + 12)), "the bot at the place", 30000);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => arena.bot.health >= 20 && arena.bot.food >= 20, "full health and food", 8000);
  if (food < 20) {
    // As the run had it: the hunger bar under 18, so no health comes back.
    await cmd("effect give {bot} minecraft:hunger 30 100 true");
    await eventually(() => arena.bot.food <= food, `food ${food}`, 20000);
    await cmd("effect clear {bot} minecraft:hunger");
  }
  if (health < 20) {
    await cmd(`damage {bot} ${(20 - health).toFixed(1)} minecraft:magic`);
    await eventually(() => arena.bot.health <= health + 1, `health ${health}`, 4000);
  }
}

/** The fall's place as the run's walk found it: the scaffold the run's bot put down (cobblestone outside the dungeon at y 10..12) gone. */
function fallBefore(site: SiteFixture): SiteFixture {
  return edited(site, (s, p) => (s === "minecraft:cobblestone" && !(p.y >= 10 && p.y <= 12 && p.x >= -2583 && p.x <= -2573) ? "minecraft:air" : s));
}

const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));

interface Watched {
  alive: boolean;
  lowest: number;
  inLavaTicks: number;
  burningSamples: number;
  hurts: string[];
  lines: string[];
  said: string[];
  path: string[];
  at: string;
}

/** Physics ticks in lava, burning samples, hurts and the reflexes' lines while `work` runs (or until a death). */
async function watched(work: () => Promise<unknown>, ms: number, minMs = 0): Promise<Watched & { result: unknown }> {
  const bot = arena.bot;
  let lowest = bot.health;
  let died = false;
  let inLavaTicks = 0;
  let burningSamples = 0;
  const hurts: string[] = [];
  const said: string[] = [];
  const path: string[] = [];
  const t0 = Date.now();
  let last = bot.health;
  const onHealth = (): void => {
    if (bot.health < last) hurts.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${last.toFixed(1)}->${bot.health.toFixed(1)}${inLavaNow(bot) ? " in lava" : onFire(bot.entity) ? " burning" : ""}`);
    last = bot.health;
    lowest = Math.min(lowest, bot.health);
  };
  const onDeath = (): void => {
    died = true;
  };
  const onTick = (): void => {
    if (inLavaNow(bot)) inLavaTicks++;
  };
  const onSaid = (what: string): void => {
    said.push(`${((Date.now() - t0) / 1000).toFixed(1)} s ${what}`);
  };
  const sampler = setInterval(() => {
    if (onFire(bot.entity)) burningSamples++;
    const p = bot.entity.position;
    path.push(`${((Date.now() - t0) / 1000).toFixed(1)}:${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`);
  }, 250);
  bot.on("health", onHealth);
  bot.once("death", onDeath);
  bot.on("physicsTick", onTick);
  bot.on("lava_escape" as never, onSaid as never);
  const cursor = arena.body.events.cursor();
  let result: unknown = null;
  try {
    arena.body.reflexes.start();
    const done = work().then(
      (r) => (result = r),
      (e: unknown) => (result = `error: ${e instanceof Error ? e.message : String(e)}`)
    );
    const deadline = Date.now() + ms;
    let finished = false;
    void done.then(() => (finished = true));
    while (Date.now() < deadline && !died) {
      await sleep(200);
      if (finished && arena.body.reflexes.reacting === null && Date.now() - t0 >= minMs) break;
    }
  } finally {
    clearInterval(sampler);
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("lava_escape" as never, onSaid as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  const p = bot.entity.position;
  return { alive: !died, lowest: died ? 0 : Math.round(lowest * 10) / 10, inLavaTicks, burningSamples, hurts, lines: reflexLines(cursor), said, path, at: `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`, result };
}

function report(t: TestContext, label: string, w: Watched & { result?: unknown }): void {
  t.diagnostic(`${label}: ${w.alive ? "alive" : "DEAD"}, lowest ${w.lowest}, ${w.inLavaTicks} ticks in lava, burning ${w.burningSamples / 4} s, at ${w.at}; result ${JSON.stringify(w.result)?.slice(0, 400)}`);
  t.diagnostic(`  hurts: ${w.hurts.join(", ") || "none"}`);
  t.diagnostic(`  reflexes: ${w.lines.join(" | ") || "none"}`);
  if (w.said.length) t.diagnostic(`  escape: ${w.said.join(" / ")}`);
  t.diagnostic(`  path: ${w.path.filter((_, i) => i % 2 === 0).join(" ")}`);
}

const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);

describe("p1 R275's lake (item 1)", () => {
  test("in the deep lava at the lake's top with the pour's water standing over the shore and the wall (ticks frozen): out, alive", { skip: !want("escape") }, async (t) => {
    const site = readSite("p1lake-run");
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await cmd("tick unfreeze");
      await laySite(ow, site);
      await cmd("tick freeze");
      await sleep(500);
      try {
        await placeBot({ x: -2509.5, y: -54, z: 6344.5 }, 20);
        await kit([["cobblestone", 64], ["diamond_pickaxe", 1], ["water_bucket", 1], ["bucket", 2], ["cooked_beef", 32]], true);
        assert.equal(arena.bot.blockAt(new Vec3(-2509, -55, 6351))?.name, "lava");
        assert.equal(arena.bot.blockAt(new Vec3(-2509, -54, 6352))?.name, "water", "the pour's water over the shore");
        // Watched 10 s at least: the escape, the fire after it.
        const w = await watched(async () => {
          await ow("tp {bot} -2508.7 -54.5 6351.5");
        }, 20000, 10000);
        report(t, `#${rep + 1}`, w);
        outcomes.push(w);
      } finally {
        await cmd("tick unfreeze");
      }
    }
    const out = outcomes.filter((o) => o.alive && !/still in the lava/.test(o.lines.join(" "))).length;
    t.diagnostic(`${out} of ${outcomes.length} alive and out; lowest ${Math.min(...outcomes.map((o) => o.lowest))}`);
    for (const o of outcomes) assert.ok(o.alive, JSON.stringify(o.lines));
  });

  test("mc.obsidian(10) from where the model called it, the lake as the run found it: never into the lava", { skip: !want("obsidian") }, async (t) => {
    const site = lakeBefore(readSite("p1lake-run"));
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await laySite(ow, site);
      await placeBot({ x: -2509.5, y: -54, z: 6344.5 }, 20);
      await kit([["cobblestone", 126], ["diamond_pickaxe", 1], ["water_bucket", 1], ["bucket", 2], ["cooked_beef", 32], ["oak_planks", 22], ["iron_axe", 1], ["iron_sword", 1]], true);
      await cmd("effect give {bot} minecraft:fire_resistance 600 0 true");
      await eventually(() => arena.bot.entity.onGround, "on the ground", 8000);
      const w = await watched(() => arena.body.runProgram("return await mc.obsidian(10);", { timeoutMs: 300000 }), 300000);
      w.lines.push(`obsidian carried ${inventoryCount(arena.bot, "obsidian")}, water bucket ${inventoryCount(arena.bot, "water_bucket")}`);
      report(t, `#${rep + 1}`, w);
      outcomes.push(w);
    }
    for (const o of outcomes) assert.equal(o.inLavaTicks, 0, `into the lava: ${o.lines.join(" | ")}`);
  });
});

describe("p1 R275's lava fall (item 2)", () => {
  test("bare, the goTo past the lava running down the cave's stair: no touch of the lava", { skip: !want("fall") }, async (t) => {
    const site = fallBefore(readSite("p1fall-run"));
    const outcomes: Watched[] = [];
    // The hunger bar as the run had it needs a difficulty above peaceful (peaceful fills it and heals).
    await cmd("difficulty normal");
    for (let rep = 0; rep < REPS; rep++) {
      for (const leg of [
        { from: { x: -2594.5, y: 16, z: 6361.5 }, to: { x: -2584, y: 16, z: 6361 }, range: 1, health: 20, food: 20 },
        { from: { x: -2587.4, y: 17, z: 6365.5 }, to: { x: -2606, y: 17, z: 6359 }, range: 2, health: 6.2, food: 17 }
      ]) {
        await laySite(ow, site);
        await ow(`kill @e[type=!minecraft:player,x=-2626,y=4,z=6332,dx=64,dy=36,dz=64]`);
        await placeBot(leg.from, leg.health, leg.food);
        await kit([["cobblestone", 113], ["stone_pickaxe", 1], ["stone_sword", 1]], false);
        await eventually(() => arena.bot.entity.onGround, "on the ground", 8000);
        const w = await watched(() => arena.body.runProgram(`await mc.goTo({x: ${leg.to.x}, y: ${leg.to.y}, z: ${leg.to.z}}, {range: ${leg.range}, timeoutMs: 45000}); return mc.observe().position;`, { timeoutMs: 60000 }), 60000);
        report(t, `#${rep + 1} from (${leg.from.x}, ${leg.from.y}, ${leg.from.z}) at health ${leg.health}`, w);
        outcomes.push(w);
      }
    }
    await cmd("difficulty peaceful");
    for (const o of outcomes) assert.equal(o.inLavaTicks, 0, `touched the lava: ${o.hurts.join(", ")}`);
  });
});

describe("on fire after a touch of lava (item 2)", () => {
  test("a water bucket carried: the fire put out at the feet within seconds, the water taken back", { skip: !want("quench") }, async (t) => {
    const results: Array<{ burnedSeconds: number; lost: number; lines: string[]; bucket: number }> = [];
    for (let rep = 0; rep < REPS; rep++) {
      await arena.reset();
      await kit([["water_bucket", 1], ["cobblestone", 16]], false);
      const bot = arena.bot;
      await eventually(() => bot.entity.onGround && bot.health >= 20, "standing, full health", 8000);
      const feet = bot.entity.position.floored();
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      // A touch: lava at the feet for a moment (as a walk's corner past a lava fall).
      await cmd(`setblock ${feet.x} ${feet.y} ${feet.z} minecraft:lava`);
      await sleep(150);
      await cmd(`setblock ${feet.x} ${feet.y} ${feet.z} minecraft:air`);
      const t0 = Date.now();
      const start = bot.health;
      await eventually(() => onFire(bot.entity), "alight", 3000).catch(() => undefined);
      let burned = 0;
      const deadline = Date.now() + 16000;
      while (Date.now() < deadline) {
        if (onFire(bot.entity)) burned = Date.now() - t0;
        else if (Date.now() - t0 > 2000 && arena.body.reflexes.reacting === null) break;
        await sleep(100);
      }
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const lines = reflexLines(cursor);
      results.push({ burnedSeconds: Math.round(burned / 100) / 10, lost: Math.round((start - bot.health) * 10) / 10, lines, bucket: inventoryCount(bot, "water_bucket") });
      t.diagnostic(`#${rep + 1}: burned ${results[rep].burnedSeconds} s, lost ${results[rep].lost}, water bucket ${results[rep].bucket}; ${lines.join(" | ")}`);
    }
    for (const r of results) {
      assert.ok(r.burnedSeconds <= 5, `burned ${r.burnedSeconds} s`);
      assert.ok(r.lines.some((l) => /put out with the water bucket/.test(l)), r.lines.join(" | "));
      assert.equal(r.bucket, 1, "the water taken back");
    }
  });
});
