// The bucket-cast portal on the server (5m): a lava lake built by command in the open air, its edge
// straight, a stone shore beside it; the bot with a water bucket, an empty bucket, cobblestone and
// flint and steel. A lake with an edge of 4: cast and lit. One whose edges are 3 long: made 4, cast,
// lit. Without flint and steel: refused first, saying so. The bot wears fire resistance, so a touch
// of the lava shows in the count here, not as a death. 12a: the kit's buckets are one water bucket (the owner's word:
// it does the whole cast); CAST_KIT=line gives the line's water bucket and empty bucket (testing/castBuckets.ts).
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { castPortal } from "./castPortal";
import { makeObsidian } from "./obsidian";
import { shippedPacks } from "../brain/packs/library";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { bucketsLeft, castBucketGives } from "./testing/castBuckets";

let arena: Arena;

before(async () => {
  arena = await openArena("CastPortalBot");
});

after(async () => {
  await clear().catch(() => undefined);
  await arena?.cmd(`execute in minecraft:overworld run forceload remove ${S.x - 12} ${S.z - 16} ${S.x + 16} ${S.z + 20}`).catch(() => undefined);
  await arena?.close();
});

/** The site: the shore's last column at x = S.x, the lava's surface at y = S.y (the scheme's y 1). */
const S = { x: 9600, y: 150, z: 9400 };
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

async function clear(): Promise<void> {
  await run(`fill ${S.x - 10} ${S.y - 4} ${S.z - 14} ${S.x + 14} ${S.y + 9} ${S.z + 18} minecraft:air`);
}

/** The shore (x <= S.x) and a lake of lava from S.x + 1 to S.x + 1 + depth - 1 across z from z0 to z1, stone under it, barrier walls round. */
async function build(z0: number, z1: number, depth: number, walls = false): Promise<void> {
  await run(`forceload add ${S.x - 12} ${S.z - 16} ${S.x + 16} ${S.z + 20}`);
  await clear();
  await run(`fill ${S.x - 11} ${S.y - 4} ${S.z - 15} ${S.x + 15} ${S.y + 10} ${S.z + 19} minecraft:barrier outline`);
  await run(`fill ${S.x - 10} ${S.y - 3} ${S.z - 14} ${S.x + 14} ${S.y - 1} ${S.z + 18} minecraft:stone`);
  await run(`fill ${S.x - 10} ${S.y} ${S.z - 14} ${S.x + 14} ${S.y} ${S.z + 18} minecraft:stone`);
  await run(`fill ${S.x + 1} ${S.y} ${S.z + z0} ${S.x + depth} ${S.y} ${S.z + z1} minecraft:lava`);
  // A channel: walls 4 high along its long sides from its second column on, so its only edge with a
  // shore and room above is its short end (3 long when it is 3 wide).
  // Gaps of one every fourth column: no 4 in a row to build at, room to reach in and fill a bucket.
  if (walls) {
    for (let x = S.x + 2; x <= S.x + depth; x++) {
      if ((x - S.x) % 4 === 1) continue;
      await run(`fill ${x} ${S.y + 1} ${S.z + z0 - 1} ${x} ${S.y + 4} ${S.z + z0 - 1} minecraft:stone`);
      await run(`fill ${x} ${S.y + 1} ${S.z + z1 + 1} ${x} ${S.y + 4} ${S.z + z1 + 1} minecraft:stone`);
    }
  }
  // The bot there first: the site is beyond the arena's view.
  await run(`tp {bot} ${S.x - 3.5} ${S.y + 1} ${S.z + 1.5}`);
  await eventually(() => arena.bot.blockAt(new Vec3(S.x + 1, S.y, S.z + z0))?.name === "lava", "the lake at the client", 20000);
}

async function kit(options: { flint?: boolean } = {}): Promise<void> {
  await arena.cmd("clear {bot}");
  for (const [item, n] of castBucketGives([["water_bucket", 1], ["bucket", 1]])) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("give {bot} minecraft:cobblestone 16");
  await arena.cmd("give {bot} minecraft:iron_pickaxe 1");
  if (options.flint !== false) await arena.cmd("give {bot} minecraft:flint_and_steel 1");
  await sleep(800);
}

beforeEach(async () => {
  await arena.reset();
});

async function cast(t: { diagnostic: (s: string) => void }): Promise<{ outcome: string; inLava: number; portal: number }> {
  const bot = arena.bot;
  await run(`tp {bot} ${S.x - 3.5} ${S.y + 1} ${S.z + 1.5}`);
  await eventually(() => Math.abs(bot.entity.position.x - (S.x - 3.5)) < 0.5 && bot.entity.onGround, "on the shore", 10000);
  await arena.cmd("effect give {bot} minecraft:fire_resistance 600 0 true");
  await sleep(1000);
  let inLava = 0;
  const watch = setInterval(() => {
    if ((bot.entity as unknown as { isInLava?: boolean }).isInLava) inLava++;
  }, 50);
  const started = Date.now();
  const outcome = await castPortal(arena.body.context()).then(
    (r) => `lit ${JSON.stringify(r)}`,
    (e: unknown) => `error: ${e instanceof Error ? e.message : String(e)} ${JSON.stringify((e as { data?: unknown }).data ?? {})}`
  ).finally(() => clearInterval(watch));
  const portal = bot.findBlocks({ matching: bot.registry.blocksByName.nether_portal.id, maxDistance: 16, count: 20 }).length;
  t.diagnostic(`${outcome}; ${Math.round((Date.now() - started) / 1000)} s; in lava ${inLava} samples; ${portal} portal blocks; ${bucketsLeft(bot)}`);
  return { outcome, inLava, portal };
}

test("a lake with a straight edge of 4: the frame cast by the scheme and lit, the bot never in the lava", async (t) => {
  await build(-12, 16, 12);
  await kit();
  const r = await cast(t);
  assert.match(r.outcome, /^lit /, r.outcome);
  assert.ok(r.portal >= 6, `portal blocks: ${r.portal}`);
  assert.equal(r.inLava, 0, "never in the lava");
  // Every block of the construct as the scheme has it, and no block of the bot's but the scheme's own
  // in the box and 2 round it (the user's rule: in a try before, a block placed to get out of the
  // water broke the lake).
  const res = JSON.parse(r.outcome.slice(4)) as { at: { x: number; y: number; z: number }; lake: { x: number; z: number }; along: { x: number; z: number } };
  const W = (x: number, z: number, y: number): Vec3 => new Vec3(res.at.x + res.lake.x * x + res.along.x * z, res.at.y + y, res.at.z + res.lake.z * x + res.along.z * z);
  const nameAt = (x: number, z: number, y: number): string => arena.bot.blockAt(W(x, z, y))?.name ?? "unloaded";
  const frame: Array<[number, number, number]> = [[1, 1, 0], [1, 2, 0], [1, 0, 1], [1, 0, 2], [1, 0, 3], [1, 3, 1], [1, 3, 2], [1, 3, 3], [1, 1, 4], [1, 2, 4]];
  assert.deepEqual(frame.filter((c) => nameAt(...c) !== "obsidian").map((c) => `(${c.join(",")}) ${nameAt(...c)}`), [], "the frame all obsidian");
  const helpers = new Set(["0,0,2", "0,0,3", "0,0,4", "1,0,4", "0,2,2", "0,3,2"]);
  const stray: string[] = [];
  for (let x = -3; x <= 4; x++) for (let z = -3; z <= 6; z++) for (let y = -2; y <= 7; y++) {
    const n = nameAt(x, z, y);
    if (n === "cobblestone" && !helpers.has(`${x},${z},${y}`)) stray.push(`(${x},${z},${y})`);
  }
  assert.deepEqual(stray, [], "no block of the bot's but the scheme's own");
  assert.deepEqual([...helpers].filter((k) => nameAt(...(k.split(",").map(Number) as [number, number, number])) !== "cobblestone"), [], "the scheme's helpers where it puts them");
});

test("a lake whose edges are 3 long: the edge made 4 (the stone at its end dug, lava poured there), then cast and lit", async (t) => {
  // 13 long: the scheme takes some 10 buckets, and only lava beside a gap or at the far end is in
  // sight from somewhere to stand (9 long ran out at step 10 once, 5m).
  await build(0, 2, 13, true);
  await kit();
  const r = await cast(t);
  assert.match(r.outcome, /^lit .*the edge made 4 long/, r.outcome);
  assert.ok(r.portal >= 6, `portal blocks: ${r.portal}`);
  assert.equal(r.inLava, 0, "never in the lava");
});

// 5m3, item 1: the coordinator's r1 (2026-11-19) had 2 free slots when the cast began; the
// site's digs filled them, a bucket filled from the stack of two dropped to the floor, and step 9 found
// no bucket for the water. Here r1's buckets (a water bucket, 2 empty in one stack), the inventory down
// to 2 free slots with spoil, and three stacks lying behind the shore where the bot walks to its stand
// (as the digs' drops lie): picked up there, no slot is left before the first fill.
test("a nearly full inventory (the coordinator's r1): the spoil thrown out before a bucket is filled, no bucket lost, lit", async (t) => {
  await build(-12, 16, 12);
  await arena.cmd("clear {bot}");
  const given = castBucketGives([["water_bucket", 1], ["bucket", 2]]);
  for (const [item, n] of given) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("give {bot} minecraft:cobblestone 16");
  await arena.cmd("give {bot} minecraft:iron_pickaxe 1");
  await arena.cmd("give {bot} minecraft:flint_and_steel 1");
  await arena.cmd(`give {bot} minecraft:cobbled_deepslate ${29 * 64}`);
  await sleep(1000);
  const bot = arena.bot;
  const free = (): number => bot.inventory.slots.slice(bot.inventory.inventoryStart, bot.inventory.inventoryEnd).filter((x) => !x).length;
  const buckets = (): number => bot.inventory.items().filter((i) => /^(bucket|water_bucket|lava_bucket)$/.test(i.name)).reduce((n, i) => n + i.count, 0);
  // 12a: one bucket takes a slot less than the line's two kinds: one more stack of spoil.
  for (let i = 0; i < 3 && free() > 2; i++) {
    await arena.cmd("give {bot} minecraft:cobbled_deepslate 64");
    await sleep(500);
  }
  assert.equal(free(), 2, "2 free slots at the start");
  for (let z = -2; z <= 4; z += 3) for (const [x, item] of [[-1.5, "tuff"], [-0.5, "andesite"]] as Array<[number, string]>) await run(`summon item ${S.x + x} ${S.y + 1} ${S.z + z + 0.5} {Item:{id:"minecraft:${item}",count:64},PickupDelay:0}`);
  const r = await cast(t);
  t.diagnostic(`free slots at the end ${free()}, buckets ${buckets()}`);
  assert.match(r.outcome, /^lit /, r.outcome);
  assert.ok(r.portal >= 6, `portal blocks: ${r.portal}`);
  assert.equal(r.inLava, 0, "never in the lava");
  assert.equal(buckets(), given.reduce((n, [, c]) => n + c, 0), "no bucket lost");
});

test("without flint and steel: refused before anything is done, naming what is missing", async () => {
  await build(-12, 16, 12);
  await kit({ flint: false });
  await assert.rejects(castPortal(arena.body.context()), /needs flint_and_steel/);
});

// The measure (5m): the same lake by mc.obsidian (10, with a diamond pickaxe) and the nether pack's
// buildNetherPortal, against the cast above (192 s, 8 buckets of lava, 2 of water, never in the lava).
test("the same lake by mc.obsidian and buildNetherPortal, for the measure: time, buckets, the lava", async (t) => {
  await build(-12, 16, 12);
  await kit();
  await arena.cmd("give {bot} minecraft:diamond_pickaxe 1");
  await sleep(500);
  const bot = arena.bot;
  await run(`tp {bot} ${S.x - 3.5} ${S.y + 1} ${S.z + 1.5}`);
  await eventually(() => Math.abs(bot.entity.position.x - (S.x - 3.5)) < 0.5 && bot.entity.onGround, "on the shore", 10000);
  await arena.cmd("effect give {bot} minecraft:fire_resistance 600 0 true");
  await sleep(1000);
  let inLava = 0;
  const watch = setInterval(() => {
    if ((bot.entity as unknown as { isInLava?: boolean }).isInLava) inLava++;
  }, 50);
  const started = Date.now();
  try {
    const made = await makeObsidian(arena.body.context(), 10);
    const obsidianAt = (Date.now() - started) / 1000;
    const helper = shippedPacks().get("nether")!.helpers.find((x) => x.name === "buildNetherPortal")!;
    const built = await arena.body.runProgram("return await helpers.buildNetherPortal({});", { timeoutMs: 180000, helpers: [helper] });
    const seconds = (Date.now() - started) / 1000;
    t.diagnostic(`obsidian ${JSON.stringify(made)} in ${obsidianAt.toFixed(0)} s; portal ${JSON.stringify(built.value ?? built.error)}; ${seconds.toFixed(0)} s in all; in lava ${inLava} samples`);
    assert.ok(made.obsidian >= 10, JSON.stringify(made));
    assert.equal((built.value as { lit?: boolean } | undefined)?.lit, true, JSON.stringify(built.value ?? built.error));
  } finally {
    clearInterval(watch);
  }
});
