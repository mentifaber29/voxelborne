// The bucket-cast portal's fails in z1v-s5 (7u, line d6432ed: 29 calls of mc.castPortal from 82 to 245
// minutes, no portal), each rebuilt here as the trace had it, the bot with the run's kit (one water
// bucket and one empty bucket, the owner's word: one bucket for the lava, fill, pour, fill again).
// On the line (db4715c) each case fails as it did in the run; with 7u it casts and lights the portal,
// or says a next step that is new. Fire resistance is worn, so a touch of lava shows in the count here
// rather than as a death; the world is peaceful while the file runs (the caves' mobs).
//  1. A thin lake under a deepslate roof (132.6 and 135.0 min: steps 1 to 8 done, then "no still lava
//     of the lake in reach from a dry stand to fill the bucket from (no way to the stand by ...)").
//  1b. The same with a walled-off stand on the shore beyond the water's run ("no way to the stand by ...").
//  2. A full inventory with nothing junk.ts counts as spoil (226.2 min: "inventory_full").
//  3. No water bucket after a failed cast, two empty buckets, still water in sight (138.3 min).
//  4. A lake behind gravel (144.9 min: "gravel over the way").
//  5. Lava heard round the bot from a pocket over the tunnel (112.6 to 115.1 min: six calls "tunnelled
//     60 blocks", the bot back where it began each time).
//  6. The last pickaxe worn out in the tunnel (z1w-s3, the second sample: "deepslate drops nothing without a tool").
// CAST7U=1,4 runs only those (1b with 1, or alone as 1b). 12a: the kit's buckets are one water bucket (the owner's word:
// it does the whole cast; case 3 one empty bucket); CAST_KIT=line gives the line's (testing/castBuckets.ts).
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { castPortal } from "./castPortal";
import { findCastSite } from "./castFind";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { bucketsLeft, castBucketGives } from "./testing/castBuckets";

let arena: Arena;
let difficulty = "easy";
const only = (process.env.CAST7U ?? "").split(",").filter(Boolean);
const which = (n: number): boolean => only.length === 0 || only.includes(String(n));

/** The place: the lake's top at y S.y (the scheme's y 1), the bot's feet one over it. */
const S = { x: 9800, y: 120, z: 9700 };
const BOX = { x0: S.x - 12, x1: S.x + 28, y0: S.y - 4, y1: S.y + 7, z0: S.z - 24, z1: S.z + 26 };
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("Cast7uBot");
  const said = await arena.cmd("difficulty");
  difficulty = /is (\w+)/.exec(said)?.[1]?.toLowerCase() ?? "easy";
  await arena.cmd("difficulty peaceful");
  await run(`forceload add ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`);
});

after(async () => {
  await clear().catch(() => undefined);
  await run(`forceload remove ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`).catch(() => undefined);
  await arena?.cmd(`difficulty ${difficulty}`).catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await arena.reset();
  // 7u's memory of earlier calls is the run's, not the file's: each case begins with none (absent on the line).
  const forget = await import("./castMemory").then((m) => (m as { forgetCasts?: (bot: typeof arena.bot) => void }).forgetCasts, () => undefined);
  forget?.(arena.bot);
});

/** Fills in slabs of y (a fill takes 32768 blocks at most). */
async function fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y += 2) {
    const top = Math.min(Math.max(y0, y1), y + 1);
    let reply = "";
    for (let attempt = 0; attempt < 40; attempt++) {
      reply = await run(`fill ${x0} ${y} ${z0} ${x1} ${top} ${z1} ${block}`);
      if (!/not loaded|position is not loaded/i.test(reply)) break;
      await sleep(250);
    }
  }
}

async function clear(): Promise<void> {
  await fill(BOX.x0, BOX.y0, BOX.z0, BOX.x1, BOX.y1, BOX.z1, "minecraft:air");
}

/** The box all deepslate: rock round everything, no light, nothing flows out. */
async function rock(): Promise<void> {
  await run(`kill @e[type=!minecraft:player,x=${BOX.x0},y=${BOX.y0},z=${BOX.z0},dx=${BOX.x1 - BOX.x0},dy=${BOX.y1 - BOX.y0},dz=${BOX.z1 - BOX.z0}]`);
  await fill(BOX.x0, BOX.y0, BOX.z0, BOX.x1, BOX.y1, BOX.z1, "minecraft:deepslate");
}

/** The bot to its feet cell, the place loaded at the client. */
async function place(feet: { x: number; y: number; z: number }, probe: Vec3, name: string): Promise<void> {
  await run(`tp {bot} ${feet.x + 0.5} ${feet.y} ${feet.z + 0.5}`);
  await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(feet.x + 0.5, feet.y, feet.z + 0.5)) < 1 && arena.bot.blockAt(probe)?.name === name, "at the start, the place loaded", 30000);
  await eventually(() => arena.bot.entity.onGround, "on the ground", 10000);
  await arena.cmd("effect give {bot} minecraft:fire_resistance 900 0 true");
  await arena.cmd("effect give {bot} minecraft:night_vision 900 0 true");
  await sleep(1200);
}

/** The run's kit: one water bucket, one empty bucket (z1v-s5 had no more), blocks, pickaxes, flint and steel, food. */
async function kit(extra: Array<[string, number]> = [], options: { water?: boolean; buckets?: number; cobblestone?: number } = {}): Promise<void> {
  await arena.cmd("clear {bot}");
  const line: Array<[string, number]> = [...(options.water === false ? [] : ([["water_bucket", 1]] as Array<[string, number]>)), ["bucket", options.buckets ?? 1]];
  const items: Array<[string, number]> = [
    // 12a: one bucket, the water's (or, with no water bucket, one empty bucket).
    ...castBucketGives(line, options.water === false ? [["bucket", 1]] : [["water_bucket", 1]]),
    ["cobblestone", options.cobblestone ?? 64],
    ["iron_pickaxe", 1],
    ["stone_pickaxe", 1],
    ["flint_and_steel", 1],
    ["cooked_beef", 16],
    ...extra
  ];
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await sleep(800);
}

const freeSlots = (): number => {
  const inv = arena.bot.inventory;
  return inv.slots.slice(inv.inventoryStart, inv.inventoryEnd).filter((x) => !x).length;
};

async function cast(t: { diagnostic: (s: string) => void }, maxSeconds = 540): Promise<{ outcome: string; inLava: number; portal: number; error?: string }> {
  const bot = arena.bot;
  let inLava = 0;
  const where: string[] = [];
  const started = Date.now();
  const watch = setInterval(() => {
    if ((bot.entity as unknown as { isInLava?: boolean }).isInLava) {
      inLava++;
      const q = bot.entity.position;
      if (where.length < 8) where.push(`${((Date.now() - started) / 1000).toFixed(1)}s (${q.x.toFixed(1)}, ${q.y.toFixed(1)}, ${q.z.toFixed(1)})`);
    }
  }, 50);
  let error: string | undefined;
  const outcome = await castPortal(arena.body.context(), { maxSeconds })
    .then(
      (r) => `lit ${JSON.stringify(r)}`,
      (e: unknown) => {
        const data = ((e as { data?: Record<string, unknown> }).data ?? {}) as Record<string, unknown>;
        if (data.trail) t.diagnostic(`trail: ${(data.trail as string[]).join(" | ")}`);
        const { layout, trail, ...rest } = data;
        void trail;
        if (layout) t.diagnostic(`layout: ${JSON.stringify(layout)}`);
        error = e instanceof Error ? e.message : String(e);
        return `error: ${error} ${JSON.stringify(rest).slice(0, 1500)}`;
      }
    )
    .finally(() => clearInterval(watch));
  const portal = bot.findBlocks({ matching: bot.registry.blocksByName.nether_portal.id, maxDistance: 24, count: 20 }).length;
  t.diagnostic(`${outcome}; ${Math.round((Date.now() - started) / 1000)} s; in lava ${inLava} samples${where.length ? ` (${where.join(", ")})` : ""}; ${portal} portal blocks; free slots ${freeSlots()}; ${bucketsLeft(bot)}`);
  return { outcome, inLava, portal, error };
}

// 1. The lakes of z1v-s5 at 132.6 and 135.0 min lay at y -55 under deepslate, one cell of air over their
// top. Here a lake 12 by 25, one deep, one cell of air over it, rock up to the roof all round; the bot
// in the doorway of its own tunnel at the shore, one over the lake's top, as a tunnel of the search
// leaves it.
async function thinLake(): Promise<void> {
  await rock();
  await fill(S.x + 1, S.y, S.z - 10, S.x + 12, S.y, S.z + 14, "minecraft:lava");
  await fill(S.x + 1, S.y + 1, S.z - 10, S.x + 12, S.y + 1, S.z + 14, "minecraft:air");
  await fill(S.x - 6, S.y + 1, S.z + 1, S.x, S.y + 2, S.z + 1, "minecraft:air");
}

test("1. a thin lake under a deepslate roof, one cell of air over its top (z1v-s5 132.6 and 135.0 min): the lava fetched with one bucket from stands in reach, cast and lit", { skip: !which(1) }, async (t) => {
  await thinLake();
  await kit();
  await place({ x: S.x, y: S.y + 1, z: S.z + 1 }, new Vec3(S.x + 1, S.y, S.z + 1), "lava");
  const r = await cast(t);
  assert.match(r.outcome, /^lit /, r.outcome);
  assert.ok(r.portal >= 6, `portal blocks: ${r.portal}`);
  assert.equal(r.inLava, 0, "never in the lava");
});

// 1b. The same lake with an open cell on its shore 6 along from the doorway (feet and head, rock round it),
// one block of rock from the site's far end stand: a stand out of the water of step 9 with the lava beside
// it in reach, but walled off. In the run the fetches at 132.6 and 135.0 went to such stands and found "no
// way to the stand by ...": the line's reachableOnFoot passes the rock between, and the pathfinder digs
// none of it once the water of step 9 is beside it. (11 along, a first try, it was not among the 64 lava
// cells nearest the bot that the line's fetch looks at: "none in sight off the frame", as test 1.)
test("1b. the thin lake with a walled-off stand on its shore beyond the water's run (z1v-s5 132.6 and 135.0 min, 'no way to the stand by'): cast and lit", { skip: !which(1) && !only.includes("1b") }, async (t) => {
  await thinLake();
  await fill(S.x, S.y + 1, S.z + 6, S.x, S.y + 2, S.z + 6, "minecraft:air");
  await kit();
  await place({ x: S.x, y: S.y + 1, z: S.z + 1 }, new Vec3(S.x + 1, S.y, S.z + 1), "lava");
  const r = await cast(t);
  assert.match(r.outcome, /^lit /, r.outcome);
  assert.ok(r.portal >= 6, `portal blocks: ${r.portal}`);
  assert.equal(r.inLava, 0, "never in the lava");
});

/** An open-air lake 12 by 29 with a straight edge (castPortal.itest's), stone round it. */
async function openLake(): Promise<void> {
  await rock();
  await fill(S.x - 10, S.y + 1, S.z - 14, S.x + 14, S.y + 7, S.z + 18, "minecraft:air");
  await fill(S.x - 10, S.y, S.z - 14, S.x + 14, S.y, S.z + 18, "minecraft:stone");
  await fill(S.x + 1, S.y, S.z - 12, S.x + 12, S.y, S.z + 16, "minecraft:lava");
}

// 2. 226.2 min: 0 free slots, one water bucket and one empty bucket, each alone in its slot; what filled
// the inventory was not spoil to junk.ts (terracotta of five colours, a sapling), and 112 plain blocks
// (47 cobblestone, 64 cobbled deepslate, an andesite), under the 128 junk.ts keeps.
test("2. a full inventory with nothing junk.ts counts as spoil, one bucket and one water bucket (z1v-s5 226.2 min): no inventory_full, cast and lit", { skip: !which(2) }, async (t) => {
  await openLake();
  await kit([
    ["cobbled_deepslate", 64],
    ["acacia_planks", 46],
    ["terracotta", 18],
    ["arrow", 15],
    ["string", 12],
    ["orange_terracotta", 11],
    ["cooked_porkchop", 9],
    ["feather", 6],
    ["raw_iron", 4],
    ["acacia_door", 3],
    ["bone", 3],
    ["raw_gold", 3],
    ["shield", 1],
    ["shield", 1],
    ["shield", 1],
    ["torch", 3],
    ["brown_wool", 2],
    ["cooked_mutton", 2],
    ["light_gray_terracotta", 2],
    ["stick", 2],
    ["acacia_boat", 1],
    ["acacia_sapling", 1],
    ["andesite", 1],
    ["bow", 1],
    ["crafting_table", 1],
    ["ender_pearl", 1],
    ["furnace", 1],
    ["white_terracotta", 1],
    ["yellow_terracotta", 1]
  ], { cobblestone: 47 });
  // The rest of the slots as the run had them: one or two of a kind.
  const colours = ["red", "blue", "green", "black", "brown", "cyan", "lime", "pink", "purple", "magenta", "gray", "light_blue"];
  for (let i = 0; freeSlots() > 0 && i < colours.length; i++) {
    await arena.cmd(`give {bot} minecraft:${colours[i]}_terracotta 1`);
    await sleep(150);
  }
  assert.equal(freeSlots(), 0, "no free slot at the start");
  await place({ x: S.x - 3, y: S.y + 1, z: S.z + 1 }, new Vec3(S.x + 1, S.y, S.z + 1), "lava");
  const r = await cast(t);
  assert.doesNotMatch(r.outcome, /inventory_full|needs a free inventory slot/, r.outcome);
  assert.match(r.outcome, /^lit /, r.outcome);
  assert.equal(r.inLava, 0, "never in the lava");
});

// 3. 138.3 min: "needs a water_bucket". Here the kit after a cast that lost its water: two empty buckets
// (one in a stack of two, as a refill leaves them), still water in sight in a pool on the shore.
test("3. no water bucket, two empty buckets, still water in sight (z1v-s5 138.3 min): the bucket filled at the water, cast and lit", { skip: !which(3) }, async (t) => {
  await openLake();
  await fill(S.x - 7, S.y, S.z - 6, S.x - 6, S.y, S.z - 5, "minecraft:water");
  await kit([], { water: false, buckets: 2 });
  await place({ x: S.x - 3, y: S.y + 1, z: S.z + 1 }, new Vec3(S.x - 7, S.y, S.z - 6), "water");
  const r = await cast(t);
  assert.doesNotMatch(r.outcome, /missing_item|needs a water_bucket/, r.outcome);
  assert.match(r.outcome, /^lit /, r.outcome);
  assert.equal(r.inLava, 0, "never in the lava");
});

// 4. 144.9 min at y -21: "towards the lava heard east: gravel over the way". Here the bot in its tunnel
// in the rock, a lake 8 blocks east beyond the rock, out of sight and heard; gravel two high over the
// way at 2 to 4 blocks on. The search: findCastSite alone.
test("4. a lake behind gravel (z1v-s5 144.9 min): the gravel dug down out of the way, the lake reached, a site found", { skip: !which(4) }, async (t) => {
  await rock();
  await fill(S.x + 8, S.y, S.z - 6, S.x + 20, S.y, S.z + 8, "minecraft:lava");
  await fill(S.x + 8, S.y + 1, S.z - 6, S.x + 20, S.y + 4, S.z + 8, "minecraft:air");
  await fill(S.x - 4, S.y + 1, S.z + 1, S.x, S.y + 2, S.z + 1, "minecraft:air");
  await fill(S.x + 2, S.y + 3, S.z + 1, S.x + 4, S.y + 4, S.z + 1, "minecraft:gravel");
  await kit();
  await place({ x: S.x, y: S.y + 1, z: S.z + 1 }, new Vec3(S.x + 8, S.y, S.z + 1), "lava");
  const started = Date.now();
  const found = await findCastSite(arena.body.context(), { maxSeconds: 200 }).then(
    (f) => `found ${JSON.stringify(f.log)} seen ${f.seen}`,
    (e: unknown) => `error: ${e instanceof Error ? e.message : String(e)}`
  );
  t.diagnostic(`${found}; ${Math.round((Date.now() - started) / 1000)} s; the bot at ${arena.bot.entity.position}`);
  assert.match(found, /^found /, found);
});

// 5. 112.6 to 115.1 min at y -54: lava heard "east ~5", "north ~5", "here ~5", "south-west ~5" by turns:
// a pocket of lava three over the tunnel's floor (19222, -51, 10975), the nearest lava with air over
// it, so each step past it turned the sound round, and six calls walked back and forth under it ("tunnelled
// 60 blocks (6 dug)" ... "(1 dug)"). Here such a pocket two blocks ahead of the bot over its tunnel, and
// lakes 12 to 16 blocks off to the north, east and south, beyond hearing behind the pocket.
test("5. lava heard round the bot from a pocket over its tunnel (z1v-s5 112.6 to 115.1 min): the pocket left, a leg of tunnel to new rock finds a lake", { skip: !which(5) }, async (t) => {
  await rock();
  await fill(S.x - 8, S.y + 1, S.z + 1, S.x, S.y + 2, S.z + 1, "minecraft:air");
  await run(`setblock ${S.x + 2} ${S.y + 4} ${S.z + 1} minecraft:lava`);
  await run(`setblock ${S.x + 2} ${S.y + 5} ${S.z + 1} minecraft:air`);
  // North, east and south: lakes with air over them (the sites' room), 12 to 16 off.
  for (const [x0, z0, x1, z1] of [
    [S.x - 6, S.z - 22, S.x + 10, S.z - 13],
    [S.x + 16, S.z - 8, S.x + 26, S.z + 10],
    [S.x - 6, S.z + 15, S.x + 10, S.z + 24]
  ]) {
    await fill(x0, S.y, z0, x1, S.y, z1, "minecraft:lava");
    await fill(x0, S.y + 1, z0, x1, S.y + 4, z1, "minecraft:air");
  }
  await kit();
  await place({ x: S.x, y: S.y + 1, z: S.z + 1 }, new Vec3(S.x + 2, S.y + 4, S.z + 1), "lava");
  const start = arena.bot.entity.position.clone();
  const cells = new Set<string>();
  const watch = setInterval(() => cells.add(arena.bot.entity.position.floored().toString()), 100);
  const started = Date.now();
  const found = await findCastSite(arena.body.context(), { maxSeconds: 200 })
    .then(
      (f) => `found ${JSON.stringify(f.log)} seen ${f.seen}`,
      (e: unknown) => `error: ${e instanceof Error ? e.message : String(e)}`
    )
    .finally(() => clearInterval(watch));
  t.diagnostic(`${found}; ${Math.round((Date.now() - started) / 1000)} s; the bot ${arena.bot.entity.position.distanceTo(start).toFixed(1)} from its start, ${cells.size} cells stood in`);
  assert.doesNotMatch(found, /tunnelled 6\d blocks/, "no walk back and forth under the pocket");
  assert.match(found, /^found /, found);
});

// 6. The second sample, z1w-s3 (line ed2473c): four calls ended "could not dig (...): deepslate drops nothing
// without a tool" after 25 to 45 blocks of tunnel (159.8, 166.1, 171.7 min; at 112.3 a redstone ore): the
// tunnels, two digs a block, wore out the last pickaxe, and each time the model made one and called again.
// Here the bot in its tunnel with a stone pickaxe of 4 uses left, the makings of another (cobblestone,
// sticks, a crafting table), a lake 10 east beyond the rock, heard. The search: findCastSite alone.
test("6. the last pickaxe worn out in the tunnel (z1w-s3 159.8, 166.1, 171.7 min): a stone pickaxe made on the spot, the lake reached, a site found", { skip: !which(6) }, async (t) => {
  await rock();
  await fill(S.x + 10, S.y, S.z - 6, S.x + 20, S.y, S.z + 8, "minecraft:lava");
  await fill(S.x + 10, S.y + 1, S.z - 6, S.x + 20, S.y + 4, S.z + 8, "minecraft:air");
  await fill(S.x - 4, S.y + 1, S.z + 1, S.x, S.y + 2, S.z + 1, "minecraft:air");
  await arena.cmd("clear {bot}");
  for (const [item, n] of [["water_bucket", 1], ["bucket", 1], ["cobblestone", 64], ["stick", 4], ["crafting_table", 1], ["flint_and_steel", 1], ["cooked_beef", 16]] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("give {bot} minecraft:stone_pickaxe[minecraft:damage=127] 1");
  await sleep(800);
  await place({ x: S.x, y: S.y + 1, z: S.z + 1 }, new Vec3(S.x + 10, S.y, S.z + 1), "lava");
  const started = Date.now();
  const found = await findCastSite(arena.body.context(), { maxSeconds: 200 }).then(
    (f) => `found ${JSON.stringify(f.log)} seen ${f.seen}`,
    (e: unknown) => `error: ${e instanceof Error ? e.message : String(e)}`
  );
  const picks = arena.bot.inventory.items().filter((i) => i.name.endsWith("_pickaxe")).map((i) => i.name);
  t.diagnostic(`${found}; ${Math.round((Date.now() - started) / 1000)} s; the bot at ${arena.bot.entity.position}; pickaxes ${picks.join(", ") || "none"}`);
  assert.doesNotMatch(found, /drops nothing without a tool/, found);
  assert.match(found, /^found /, found);
});
