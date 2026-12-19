// Server tests of round 6z: the death of z1m-open-s7 (the line 52b6d4d, 54.5 min), rebuilt by command
// at a place of its own. LOOP_REPS (default 3) sets how often each case is tried.
//
// The run's place at (17508, -55, 8977): a lava lake's top turned to obsidian by water running over it
// from the east, the run's last cell (level 7) on the obsidian beside the lake's open lava, one lower
// than the run's floor, and lava at the diagonal beside that cell too. The run pushes west, towards
// the lava. Five escape_lava reactions in 36 s at the same lava cell, each "stepped out onto" the run's
// last cell and "clear of the pool's edge" upstream, each back in about a second later; dead.
//
// Here: the floor (obsidian) at y 0 from x 0 east, the lake (lava, 2 deep) from x -1 west and under
// x 0, lava at (0, 0, +-1) beside the run's last cell; one water source at (7, 1, 0), its run 7 long
// west to (0, 1, 0) (level 7), as the run had it. The bot in full gear with the run's blocks:
// - carried into the lava by the run from two cells upstream (as after the model's failed goTo);
// - in the lava at the run's end, its feet 0.2 under the lava's top (as at each of the five escapes);
// - the same with the lake 4 deep (the climb rule leaves no pillar: the step onto the run's end, the
//   way the run's bot took, and the lava there covered once out);
// - no water, a dry pool's edge: in the same lava cell twice within 30 s (the second escape covers it).
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { inventoryCount } from "./items";
import { forgetLavaEscapes, inLavaNow, lavaExitKnobs } from "./lavaEscape";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const REPS = Number(process.env.LOOP_REPS ?? 3);
/** The obsidian cell under the run's last water cell. */
const S = { x: 8760, y: 150, z: 8760 };
let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const W = (dx: number, dy: number, dz: number): Vec3 => new Vec3(S.x + dx, S.y + dy, S.z + dz);

async function fill(lo: [number, number, number], hi: [number, number, number], block: string): Promise<void> {
  const a = W(...lo);
  const b = W(...hi);
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await ow(`fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

/** The box, x -9..16, y -5..6, z -10..10 round S; barriers round it all. The lake `deep` deep; the run's source unless `water` is false. */
async function buildSite(deep = 2, water = true): Promise<void> {
  await ow(`forceload add ${S.x - 10} ${S.z - 11} ${S.x + 17} ${S.z + 11}`);
  await fill([-9, -5, -10], [16, 6, 10], "minecraft:barrier outline");
  // Water left from a rep before goes first (a source in the air would run on into the new lake).
  await fill([-8, -4, -9], [15, 5, 9], "minecraft:air");
  await fill([-8, -4, -9], [15, -1, 9], "minecraft:deepslate");
  await fill([0, 0, -9], [15, 0, 9], "minecraft:obsidian");
  // The lake: its top at y 0 west of the floor, 2 deep (the run's bot sank to 0.4 under the top's
  // cell and died with its feet in the cell under it), and under the floor's first column.
  await fill([-8, 1 - deep, -9], [-1, 0, 9], "minecraft:lava");
  await fill([0, 1 - deep, -9], [0, -1, 9], "minecraft:lava");
  await fill([0, 0, -1], [0, 0, -1], "minecraft:lava");
  await fill([0, 0, 1], [0, 0, 1], "minecraft:lava");
  if (water) await fill([7, 1, 0], [7, 1, 0], "minecraft:water");
}

async function clearSite(): Promise<void> {
  await fill([-9, -5, -10], [16, 6, 10], "minecraft:air").catch(() => undefined);
  await ow(`forceload remove ${S.x - 10} ${S.z - 11} ${S.x + 17} ${S.z + 11}`).catch(() => undefined);
}

before(async () => {
  arena = await openArena("LoopTestBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await clearSite().catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The run's kit: a golden helmet, iron for the rest, the shield; its blocks, buckets, doors, tools, food. */
async function kit(): Promise<void> {
  await cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "empty inventory");
  for (const [slot, item] of [["armor.head", "golden_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) {
    await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  }
  const items: Array<[string, number]> = [["cobblestone", 55], ["cobbled_deepslate", 49], ["water_bucket", 1], ["bucket", 1], ["stone_pickaxe", 1], ["stone_sword", 1], ["birch_door", 3], ["cooked_chicken", 10]];
  for (const [item, count] of items) await cmd(`give {bot} minecraft:${item} ${count}`);
  await eventually(() => items.every(([item, count]) => inventoryCount(arena.bot, item) >= count), "the kit", 8000);
}

/** The bot parked on the floor east of the run, full health and food, no fire. */
async function park(): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  // Each rep afresh: the rep before was at the same cell less than 30 s ago.
  forgetLavaEscapes(arena.bot);
  const p = W(13, 1, 6);
  await ow(`tp {bot} ${p.x + 0.5} ${p.y} ${p.z + 0.5}`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - p.x - 0.5, arena.bot.entity.position.z - p.z - 0.5) < 0.6 && !!arena.bot.blockAt(W(-6, 0, 0)), "the bot at the site", 30000);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => arena.bot.health >= 20 && arena.bot.food >= 20, "full health and food", 8000);
  await eventually(() => !((((arena.bot.entity.metadata as unknown[])?.[0] as number) ?? 0) & 1), "no fire", 16000).catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,x=${S.x - 9},y=${S.y - 5},z=${S.z - 10},dx=26,dy=12,dz=21]`);
}

/** The run as it should lie: water at the run's last cell, lava west of it and at its sides. */
function layout(water = true): string {
  const name = (dx: number, dy: number, dz: number): string => arena.bot.blockAt(W(dx, dy, dz))?.name ?? "unloaded";
  const want: Array<[number, number, number, string]> = [
    [0, 1, 0, water ? "water" : "air"],
    [1, 1, 0, water ? "water" : "air"],
    [-1, 0, 0, "lava"],
    [0, 0, 1, "lava"],
    [0, 0, -1, "lava"],
    [-1, 1, 0, "air"],
    [0, 1, 1, "air"]
  ];
  return want
    .filter(([x, y, z, n]) => name(x, y, z) !== n)
    .map(([x, y, z, n]) => `(${x},${y},${z}) is ${name(x, y, z)}, not ${n}`)
    .join("; ");
}

interface Outcome {
  alive: boolean;
  passes: number;
  lowest: number;
  inLavaTicks: number;
  lastInLavaAgo: number;
  lines: string[];
  said: string[];
  path: string[];
  at: string;
  covered: string;
}

/** Watches `ms` (or until a death): the escapes, the health, the ticks in lava. */
async function watch(start: () => Promise<unknown>, ms: number): Promise<Outcome> {
  const bot = arena.bot;
  let lowest = bot.health;
  let died = false;
  let passes = 0;
  let inLavaTicks = 0;
  let lastInLava = 0;
  const said: string[] = [];
  const path: string[] = [];
  const t0 = Date.now();
  const onHealth = (): void => {
    lowest = Math.min(lowest, bot.health);
  };
  const onDeath = (): void => {
    died = true;
  };
  const onReaction = (r: { name: string }): void => {
    if (r.name === "escape_lava") passes++;
  };
  const onSaid = (what: string): void => {
    said.push(`${((Date.now() - t0) / 1000).toFixed(1)} s ${what}`);
  };
  const onTick = (): void => {
    if (inLavaNow(bot)) {
      inLavaTicks++;
      lastInLava = Date.now();
    }
  };
  const sampler = setInterval(() => {
    const p = bot.entity.position;
    path.push(`${((Date.now() - t0) / 1000).toFixed(1)}:${(p.x - S.x).toFixed(2)},${(p.y - S.y).toFixed(2)},${(p.z - S.z).toFixed(2)}`);
  }, 250);
  bot.on("health", onHealth);
  bot.once("death", onDeath);
  bot.on("reaction_start" as never, onReaction as never);
  bot.on("lava_escape" as never, onSaid as never);
  bot.on("physicsTick", onTick);
  const cursor = arena.body.events.cursor();
  try {
    arena.body.reflexes.start();
    await start();
    while (Date.now() - t0 < ms && !died) await sleep(100);
  } finally {
    clearInterval(sampler);
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    bot.removeListener("reaction_start" as never, onReaction as never);
    bot.removeListener("lava_escape" as never, onSaid as never);
    bot.removeListener("physicsTick", onTick);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  const p = bot.entity.position;
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  const covered: string[] = [];
  for (let dx = -2; dx <= 1; dx++) for (let dz = -2; dz <= 2; dz++) for (const dy of [0]) {
    const n = bot.blockAt(W(dx, dy, dz))?.name ?? "?";
    if (n === "cobblestone" || n === "cobbled_deepslate") covered.push(`(${dx},${dy},${dz})`);
  }
  return {
    alive: !died && bot.health > 0,
    passes,
    lowest: died ? 0 : Math.round(lowest * 10) / 10,
    inLavaTicks,
    lastInLavaAgo: lastInLava ? Math.round((Date.now() - lastInLava) / 100) / 10 : -1,
    lines,
    said,
    path,
    at: `(${(p.x - S.x).toFixed(2)}, ${(p.y - S.y).toFixed(2)}, ${(p.z - S.z).toFixed(2)})`,
    covered: covered.join(" ")
  };
}

function report(t: TestContext, label: string, results: Outcome[]): void {
  for (const [i, r] of results.entries()) {
    t.diagnostic(`${label} #${i + 1}: ${r.alive ? "alive" : "DEAD"}, ${r.passes} escapes, lowest ${r.lowest}, ${r.inLavaTicks} ticks in lava (last ${r.lastInLavaAgo} s before the end), at ${r.at}, covered ${r.covered || "none"}`);
    t.diagnostic(`  reflexes: ${r.lines.join(" | ") || "none"}`);
    t.diagnostic(`  escape: ${r.said.join(" / ") || "none"}`);
    t.diagnostic(`  path: ${r.path.filter((_, k) => k % 2 === 0).join(" ")}`);
  }
  const ok = results.filter((r) => r.alive && r.passes <= 2).length;
  t.diagnostic(`${label}: ${ok} of ${results.length} alive with at most two escapes; lowest health ${Math.min(...results.map((r) => r.lowest))}`);
}

/** Alive, out of the lava for good: at most two escapes (the second from the same cell covers it), none in the last 10 s. */
function assertOut(r: Outcome): void {
  assert.ok(r.alive, `dead: ${JSON.stringify(r)}`);
  assert.ok(r.passes <= 2, `${r.passes} escapes: ${JSON.stringify(r.said)}`);
  assert.ok(r.lastInLavaAgo === -1 || r.lastInLavaAgo >= 10, `in the lava ${r.lastInLavaAgo} s before the end: ${JSON.stringify(r.said)}`);
}

async function lay(t: TestContext, deep = 2, water = true): Promise<void> {
  await buildSite(deep, water);
  await park();
  await kit();
  // The run spreads 7 cells (5 ticks a cell).
  await sleep(3000);
  const wrong = layout(water);
  if (wrong) t.diagnostic(`layout: ${wrong}`);
  assert.equal(wrong, "", "the site as the run had it");
}

describe("z1m-open-s7's run into the lava (6z)", () => {
  test("carried into the lava by the run from two cells upstream: out, the lava at the run's end covered, alive", async (t) => {
    const results: Outcome[] = [];
    for (let i = 0; i < REPS; i++) {
      await lay(t);
      const p = W(2, 1, 0);
      results.push(await watch(() => ow(`tp {bot} ${p.x + 0.5} ${p.y} ${p.z + 0.5}`), 30000));
    }
    report(t, "carried in", results);
    for (const r of results) assertOut(r);
  });

  test("in the lava at the run's end, the feet 0.2 under its top: out, the lava covered, alive", async (t) => {
    const results: Outcome[] = [];
    for (let i = 0; i < REPS; i++) {
      await lay(t);
      const p = W(-1, 0, 0);
      results.push(await watch(() => ow(`tp {bot} ${p.x + 0.5} ${p.y + 0.7} ${p.z + 0.5}`), 30000));
    }
    report(t, "at the end", results);
    for (const r of results) assertOut(r);
  });

  test("the lake 4 deep (no pillar under the climb rule), in the lava at the run's end: the step out onto the run's end, the lava it carries the bot into covered, alive", async (t) => {
    // 17g (docs/phases/17g.md, lavaExitKnobs.surface): the climb rule counts from the lava's top now, and a pillar of one gets the
    // bot out of this lake at once (on 17g's tree 2 of 2 out at 20/20 on its block, the cover not needed); the case's premise, the
    // climb rule counted from the lake's floor, with that switch off.
    const surface = lavaExitKnobs.surface;
    lavaExitKnobs.surface = false;
    t.after(() => {
      lavaExitKnobs.surface = surface;
    });
    const results: Outcome[] = [];
    for (let i = 0; i < REPS; i++) {
      await lay(t, 4);
      const p = W(-1, 0, 0);
      results.push(await watch(() => ow(`tp {bot} ${p.x + 0.5} ${p.y + 0.7} ${p.z + 0.5}`), 30000));
    }
    report(t, "4 deep", results);
    for (const r of results) {
      assertOut(r);
      assert.match(r.lines.join(" | "), /the water's run carries it into the lava at .*: the lava at the edge covered \(\d+ \w+ into \(8759, 150, 8760\)/, JSON.stringify(r.lines));
      assert.match(r.covered, /\(-1,0,0\)/);
    }
  });
});

describe("a dry pool's edge, the same lava twice (6z)", () => {
  test("in the lava at the edge, out, and in the same cell again within 30 s: the second escape covers the edge's lava, alive", async (t) => {
    const results: Array<Outcome & { first: Outcome }> = [];
    for (let i = 0; i < REPS; i++) {
      await lay(t, 2, false);
      const p = W(-1, 0, 0);
      const into = (): Promise<string> => ow(`tp {bot} ${p.x + 0.5} ${p.y + 0.7} ${p.z + 0.5}`);
      const first = await watch(into, 12000);
      const second = await watch(into, 15000);
      results.push({ ...second, first });
    }
    for (const [i, r] of results.entries()) t.diagnostic(`first #${i + 1}: ${r.first.alive ? "alive" : "DEAD"}, ${r.first.passes} escapes; ${r.first.lines.join(" | ")}`);
    report(t, "twice", results);
    for (const r of results) {
      assert.ok(r.first.alive && r.first.passes === 1, JSON.stringify(r.first.said));
      assert.doesNotMatch(r.first.lines.join(" | "), /covered/, "the first escape, in calm, covers nothing");
      assert.ok(r.alive && r.passes === 1, JSON.stringify(r.said));
      assert.match(r.lines.join(" | "), /out of the same lava again: the lava at the edge covered/, JSON.stringify(r.lines));
      assert.match(r.covered, /\(-1,0,0\)/);
    }
  });
});
