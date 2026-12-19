// Round 10t on the server (docs/phases/10t.md): the water bucket kept full (the owner's word, 2026-11-26: "his basic kit
// is a water bucket, not an empty bucket"). Written to run on the line too (nothing of bucketFill.ts imported), for the
// A/B the record gives:
//  1. an empty bucket, water in sight 8 off: a program's wait (filled while it waits: the wait cut) and a program's walk
//     past it (filled on the way: the walk cut, run again until it arrives); BUCKET_FILL_REPS times each (default 3);
//  2. the same during mc.castPortal (a full cast at a lake, the reflexes on, a pool in sight on the shore): the buckets
//     not touched by the body while the cast runs (the cast pours its water at step 2: from then its buckets are empty
//     ones and lava ones), lit;
//  3. after the water clutch (fallBreak.ts) left the bucket empty (its take-up's clicks swallowed, its water gone): filled
//     again at the next water, 4 off on the pad;
//  4. a cast that starts with one empty bucket by a lake with a pool in sight on the shore: the call fills it there
//     (before: "needs a water_bucket" and the bucket left empty, the model went up for water); with a second bucket given
//     (3 iron ingots made into one at the lake) the next call is lit. old5 (docs/phases/old5.md): since 12a (docs/phases/
//     12a.md, the owner's word of 2026-11-27: "so pouring my portal should be enough with one bucket") the one bucket
//     filled there does the whole cast, so the first call is lit too; 10t asserted the line's "needs an empty bucket (for
//     the lava)" of before 12a.
// Needs a running server (MC_SERVER, under lockrun).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { castPortal } from "./castPortal";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { PAD, SKY, ensureIn, inDim, kit as fallKit, prepareSite, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { armouredNow, choreCut, gatherDanger } from "./gearDanger";
import { safetyOf } from "./tidy";
import { eyesInWater } from "./breathing";

const REPS = Number(process.env.BUCKET_FILL_REPS ?? 3);
let arena: Arena;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const reflexEvents = (cursor: number): Array<{ name: string; detail: string }> =>
  arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [{ name: e.name, detail: e.detail }] : []));
const buckets = (): { empty: number; water: number; lava: number } => {
  const out = { empty: 0, water: 0, lava: 0 };
  for (let i = 9; i <= 45; i++) {
    const it = arena.bot.inventory.slots[i];
    if (it?.name === "bucket") out.empty += it.count;
    else if (it?.name === "water_bucket") out.water += it.count;
    else if (it?.name === "lava_bucket") out.lava += it.count;
  }
  return out;
};

/** What the body's rule reads now, for a rep that filled nothing (the fix's water search when its module is there). */
async function whyNot(): Promise<Record<string, unknown>> {
  const bot = arena.bot;
  const s = safetyOf(bot);
  const fill = (await import("./bucketFill").catch(() => null)) as { waterInSight?: (b: typeof bot) => unknown } | null;
  return {
    danger: gatherDanger(s, armouredNow(bot)) ?? choreCut(s),
    health: bot.health,
    msSinceHurt: Math.round(s.msSinceHurt),
    hostiles: s.hostiles.map((h) => `${h.name} ${Math.round(h.distance)}`).slice(0, 5),
    onGround: bot.entity.onGround,
    eyesInWater: eyesInWater(bot),
    held: bot.heldItem?.name ?? null,
    reacting: arena.body.reflexes.reacting,
    water: fill?.waterInSight ? fill.waterInSight(bot) : "no bucketFill module"
  };
}

/** When the body last cut a program for a fill (its reaction's start): a cut is not made again within 30 s (10t). */
let lastCut = 0;
/** Each rep as the first: past the body's pause after its last cut (on the line no cut comes, no wait). */
async function pastCutPause(): Promise<void> {
  const wait = lastCut + 31_000 - Date.now();
  if (wait > 0) await sleep(wait);
}

before(async () => {
  arena = await openArena("BucketFillBot");
  useArena(arena);
  await arena.cmd("gamerule spawn_mobs false");
  arena.bot.on("reaction_start" as never, ((d: { name?: string; why?: string }) => {
    if (d?.name === "fill_bucket" && /cutting into/.test(d.why ?? "")) lastCut = Date.now();
  }) as never);
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await clearLake().catch(() => undefined);
  await arena?.cmd(`execute in minecraft:overworld run forceload remove ${S.x - 12} ${S.z - 16} ${S.x + 16} ${S.z + 20}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
});

/** The arena reset, an empty bucket, a sword and food given; a water source in the floor at `water` (none with null). */
async function emptyBucketBy(water: { x: number; y: number; z: number } | null): Promise<void> {
  await arena.reset();
  await arena.cmd("give {bot} minecraft:bucket 1");
  await arena.cmd("give {bot} minecraft:stone_sword 1");
  await arena.cmd("give {bot} minecraft:cooked_beef 8");
  if (water) await ow(`setblock ${water.x} ${water.y} ${water.z} minecraft:water`);
  await eventually(() => inventoryCount(arena.bot, "bucket") === 1 && (!water || arena.bot.blockAt(new Vec3(water.x, water.y, water.z))?.name === "water"), "the bucket and the water", 8000);
  await sleep(500);
}

describe("an empty bucket, water in sight 8 off", () => {
  test("a program's wait: the bucket filled before the wait is over (the wait cut)", async (t: TestContext) => {
    const rows: Array<Record<string, unknown>> = [];
    for (let rep = 0; rep < REPS; rep++) {
      const water = arena.at(0, -1, 8);
      await pastCutPause();
      await emptyBucketBy(water);
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      const t0 = Date.now();
      let filledAt: number | null = null;
      const watch = setInterval(() => {
        if (filledAt === null && buckets().water > 0) filledAt = Date.now() - t0;
      }, 50);
      // What the rule read 3 s into the wait, when nothing was filled by then.
      let midWhy: Record<string, unknown> | null = null;
      const mid = setTimeout(() => {
        if (buckets().water === 0) void whyNot().then((w) => (midWhy = w));
      }, 3000);
      try {
        const r = await arena.body.runProgram("await mc.wait(15000); return mc.inventory();", { timeoutMs: 30000 });
        clearTimeout(mid);
        const programMs = Date.now() - t0;
        // Between programs after it, as long again as the line's quiet moment needs (7p: every 5 s).
        await sleep(8000);
        await arena.body.reflexes.settled();
        // Filled before the wait would have ended: the program cut for it (the line fills between programs only, after it).
        const beforeWaitEnd = filledAt !== null && filledAt < 15000;
        rows.push({ rep: rep + 1, status: r.status, error: r.error?.message.slice(0, 120), programMs, filledMs: filledAt, beforeWaitEnd, waterBucketAfter: buckets().water, fills: reflexEvents(cursor).filter((e) => /bucket/.test(e.detail)).map((e) => `${e.name}: ${e.detail.slice(0, 200)}`), ...(buckets().water === 0 ? { midWhy, whyNot: await whyNot(), events: reflexEvents(cursor).map((e) => `${e.name}: ${e.detail.slice(0, 120)}`) } : {}) });
      } finally {
        clearInterval(watch);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        await ow(`setblock ${water.x} ${water.y} ${water.z} minecraft:stone`).catch(() => undefined);
      }
    }
    t.diagnostic(JSON.stringify(rows));
    for (const r of rows) {
      assert.equal(r.beforeWaitEnd, true, JSON.stringify(r));
      assert.equal(r.status, "interrupted", JSON.stringify(r));
      assert.match(String(r.error), /reflex fill_bucket/, JSON.stringify(r));
    }
  });

  test("a program's walk past it: the bucket filled on the way (the walk cut, run again until it arrives)", async (t: TestContext) => {
    const rows: Array<Record<string, unknown>> = [];
    for (let rep = 0; rep < REPS; rep++) {
      const water = arena.at(0, -1, 8);
      await pastCutPause();
      await emptyBucketBy(water);
      const from = arena.at(-10, 0, 0);
      const to = arena.at(10, 0, 0);
      await ow(`tp {bot} ${from.x + 0.5} ${from.y} ${from.z + 0.5} -90 0`);
      await eventually(() => Math.abs(arena.bot.entity.position.x - (from.x + 0.5)) < 0.3 && arena.bot.entity.onGround, "at the walk's start", 8000);
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      const t0 = Date.now();
      const runs: Array<{ status: string; error?: string }> = [];
      let arrived = false;
      try {
        for (let i = 0; i < 6 && !arrived; i++) {
          const r = await arena.body.runProgram(`return await mc.goTo({ x: ${to.x}, y: ${to.y}, z: ${to.z} }, { range: 1, timeoutMs: 30000 });`, { timeoutMs: 40000 });
          runs.push({ status: r.status, ...(r.error ? { error: r.error.message.slice(0, 120) } : {}) });
          arrived = r.status === "ok";
        }
        // At the walk's end the water is 13 off: past the line's quiet moment's 8.
        await sleep(6000);
        await arena.body.reflexes.settled();
        const at = arena.bot.entity.position;
        rows.push({ rep: rep + 1, arrived, seconds: Math.round((Date.now() - t0) / 1000), runs, waterBucket: buckets().water, emptyBucket: buckets().empty, end: `${at.x.toFixed(1)},${at.z.toFixed(1)}`, fills: reflexEvents(cursor).filter((e) => /bucket/.test(e.detail)).map((e) => `${e.name}: ${e.detail.slice(0, 200)}`), ...(buckets().water === 0 ? { whyNot: await whyNot(), events: reflexEvents(cursor).map((e) => `${e.name}: ${e.detail.slice(0, 120)}`) } : {}) });
      } finally {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        await ow(`setblock ${water.x} ${water.y} ${water.z} minecraft:stone`).catch(() => undefined);
      }
    }
    t.diagnostic(JSON.stringify(rows));
    for (const r of rows) {
      assert.equal(r.arrived, true, JSON.stringify(r));
      assert.equal(r.waterBucket, 1, JSON.stringify(r));
    }
  });

  // z10l-s6 carried its empty bucket through 12 minutes of mc.gatherFood at the surface, a lake beside one leg: the call
  // is the body's own skill, not cut; it fills the bucket between its steps.
  test("mc.gatherFood with water in sight: the bucket filled inside the call, the call not cut", async (t: TestContext) => {
    const water = arena.at(5, -1, 5);
    await emptyBucketBy(water);
    for (const [dx, dz] of [[-8, -8], [-9, 6]]) {
      const p = arena.at(dx, 0, dz);
      await ow(`summon minecraft:pig ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b}`);
    }
    const cursor = arena.body.events.cursor();
    const notes: string[] = [];
    const onNote = (d: unknown): void => {
      const s = JSON.stringify(d);
      if (/bucket/.test(s)) notes.push(s.slice(0, 240));
    };
    arena.bot.on("gather_food" as never, onNote as never);
    arena.body.reflexes.start();
    const t0 = Date.now();
    let filledMs: number | null = null;
    const watch = setInterval(() => {
      if (filledMs === null && buckets().water > 0) filledMs = Date.now() - t0;
    }, 50);
    let said: Record<string, unknown> = {};
    try {
      const r = await arena.body.runProgram("return await mc.gatherFood({ meals: 64, maxSeconds: 25 });", { timeoutMs: 60000 });
      const callMs = Date.now() - t0;
      said = { status: r.status, error: r.error?.message.slice(0, 160), stopped: (r.value as { stoppedBecause?: string } | undefined)?.stoppedBecause, callMs, filledMs, inCall: filledMs !== null && filledMs <= callMs, buckets: buckets(), notes, fills: reflexEvents(cursor).filter((e) => /bucket/.test(e.detail)).map((e) => `${e.name}: ${e.detail.slice(0, 160)}`) };
    } finally {
      clearInterval(watch);
      arena.bot.removeListener("gather_food" as never, onNote as never);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      await ow(`setblock ${water.x} ${water.y} ${water.z} minecraft:stone`).catch(() => undefined);
    }
    t.diagnostic(JSON.stringify(said));
    assert.equal(said.status, "ok", JSON.stringify(said));
    assert.equal(said.inCall, true, JSON.stringify(said));
  });
});

describe("after the water clutch left the bucket empty", () => {
  test("its water gone, the bucket filled again at the next water (4 off on the pad)", async (t: TestContext) => {
    const site = SKY;
    await prepareSite(site);
    await ensureIn(site);
    await inDim(site.dim, `tp {bot} ${site.x + 0.5} ${site.top} ${site.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.y - site.top) < 0.1, "on the pad", 15000);
    await arena.cmd("time set day");
    await fallKit("hand");
    await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
    await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
    // The next water: a source in the pad 3 east and 3 south of the landing (on the barrier under the pad).
    const pool = { x: site.x + 3, y: site.top - 1, z: site.z + 3 };
    await inDim(site.dim, `setblock ${pool.x} ${pool.y} ${pool.z} minecraft:water`);
    await eventually(() => arena.bot.blockAt(new Vec3(pool.x, pool.y, pool.z))?.name === "water" && arena.bot.health >= 20, "the pool, full health", 8000);
    // The clutch's take-up made to fail: its pour goes through; at the first click of the take-up its water is taken
    // away by command and the clicks are swallowed until its report: the next water is the pool.
    const bot = arena.bot;
    const real = bot.activateItem.bind(bot);
    let clicks = 0;
    bot.activateItem = ((offHand?: boolean) => {
      clicks++;
      if (clicks === 1) return real(offHand);
      if (clicks === 2) void inDim(site.dim, `fill ${site.x - 1} ${site.top} ${site.z - 1} ${site.x + 1} ${site.top} ${site.z + 1} minecraft:air replace minecraft:water`);
    }) as typeof bot.activateItem;
    const cursor = arena.body.events.cursor();
    const reports = arena.body.reflexes.fall.reportsTotal;
    arena.body.reflexes.start();
    let said: Record<string, unknown> = {};
    try {
      await inDim(site.dim, `tp {bot} ${site.x + 0.5} ${site.top + 23} ${site.z + 0.5}`);
      await eventually(() => !bot.entity.onGround, "the fall started", 10000);
      await eventually(() => arena.body.reflexes.fall.reportsTotal > reports, "the clutch's report", 20000);
      // Read at once: the body's next look is a tick (250 ms) on.
      const afterClutch = { ...buckets() };
      bot.activateItem = real;
      const report = arena.body.reflexes.fall.reports[arena.body.reflexes.fall.reports.length - 1];
      const t0 = Date.now();
      await eventually(() => buckets().water > 0, "the bucket filled again", 40000).catch(() => undefined);
      const filledMs = buckets().water > 0 ? Date.now() - t0 : null;
      await arena.body.reflexes.settled();
      said = { report: report?.detail, afterClutch, filledMs, buckets: buckets(), pool: bot.blockAt(new Vec3(pool.x, pool.y, pool.z))?.name, events: reflexEvents(cursor).map((e) => `${e.name}: ${e.detail.slice(0, 220)}`) };
      t.diagnostic(JSON.stringify(said));
    } finally {
      bot.activateItem = real;
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      await inDim(site.dim, `fill ${site.x - PAD} ${site.top - 1} ${site.z - PAD} ${site.x + PAD} ${site.top - 1} ${site.z + PAD} minecraft:stone`).catch(() => undefined);
      await inDim(site.dim, `fill ${site.x - PAD} ${site.top} ${site.z - PAD} ${site.x + PAD} ${site.top + 3} ${site.z + PAD} minecraft:air`).catch(() => undefined);
    }
    assert.match(String(said.report), /bucket is empty/, JSON.stringify(said));
    assert.deepEqual(said.afterClutch, { empty: 1, water: 0, lava: 0 }, JSON.stringify(said));
    assert.equal((said.buckets as { water: number }).water, 1, JSON.stringify(said));
  });
});

// ---- The cast at a lake (castPortal.itest's lake, a site of its own) -----------------------------------------------

/** The shore's last column at x = S.x, the lava's surface at y = S.y (the scheme's y 1). */
const S = { x: 9700, y: 150, z: 9400 };
/** A pool in the shore's floor 6 back from the edge and 4 along: in sight from the shore, off the cast's construct. */
const POOL = { x: S.x - 6, y: S.y, z: S.z + 4 };

async function clearLake(): Promise<void> {
  await ow(`fill ${S.x - 10} ${S.y - 4} ${S.z - 14} ${S.x + 14} ${S.y + 9} ${S.z + 18} minecraft:air`);
}

/** castPortal.itest's lake with a straight edge (x > S.x from z -12 to 16, 12 deep), its shore of stone, the pool in it. */
async function buildLake(): Promise<void> {
  await ow(`forceload add ${S.x - 12} ${S.z - 16} ${S.x + 16} ${S.z + 20}`);
  await clearLake();
  await ow(`fill ${S.x - 11} ${S.y - 4} ${S.z - 15} ${S.x + 15} ${S.y + 10} ${S.z + 19} minecraft:barrier outline`);
  await ow(`fill ${S.x - 10} ${S.y - 3} ${S.z - 14} ${S.x + 14} ${S.y - 1} ${S.z + 18} minecraft:stone`);
  await ow(`fill ${S.x - 10} ${S.y} ${S.z - 14} ${S.x + 14} ${S.y} ${S.z + 18} minecraft:stone`);
  await ow(`fill ${S.x + 1} ${S.y} ${S.z - 12} ${S.x + 12} ${S.y} ${S.z + 16} minecraft:lava`);
  await ow(`setblock ${POOL.x} ${POOL.y} ${POOL.z} minecraft:water`);
  await ow(`tp {bot} ${S.x - 3.5} ${S.y + 1} ${S.z + 1.5}`);
  await eventually(() => arena.bot.blockAt(new Vec3(S.x + 1, S.y, S.z))?.name === "lava" && arena.bot.blockAt(new Vec3(POOL.x, POOL.y, POOL.z))?.name === "water", "the lake and the pool at the client", 20000);
}

async function castKit(items: Array<[string, number]>): Promise<void> {
  await arena.cmd("clear {bot}");
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("give {bot} minecraft:cobblestone 16");
  await arena.cmd("give {bot} minecraft:iron_pickaxe 1");
  await arena.cmd("give {bot} minecraft:flint_and_steel 1");
  await arena.cmd("give {bot} minecraft:cooked_beef 8");
  await sleep(800);
  await ow(`tp {bot} ${S.x - 3.5} ${S.y + 1} ${S.z + 1.5}`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - (S.x - 3.5)) < 0.5 && arena.bot.entity.onGround, "on the shore", 10000);
  await arena.cmd("effect give {bot} minecraft:fire_resistance 600 0 true");
  await arena.cmd("time set day");
  await sleep(1000);
}

const portalBlocks = (): number => arena.bot.findBlocks({ matching: arena.bot.registry.blocksByName.nether_portal.id, maxDistance: 16, count: 20 }).length;

describe("the cast and the bucket", () => {
  test("during mc.castPortal (the reflexes on, a pool in sight): the body leaves the buckets to the cast, lit", async (t: TestContext) => {
    await arena.reset();
    await buildLake();
    await castKit([["water_bucket", 1], ["bucket", 1]]);
    const cursor = arena.body.events.cursor();
    // How long the cast carried empty buckets only (no water, no lava bucket): what the fill would take but for the cast.
    let emptyOnlyMs = 0;
    let last = Date.now();
    const watch = setInterval(() => {
      const now = Date.now();
      const b = buckets();
      if (b.empty > 0 && b.water === 0 && b.lava === 0) emptyOnlyMs += now - last;
      last = now;
    }, 50);
    arena.body.reflexes.start();
    const t0 = Date.now();
    let r: Awaited<ReturnType<typeof arena.body.runProgram>>;
    try {
      r = await arena.body.runProgram("return await mc.castPortal({ maxSeconds: 480 });", { timeoutMs: 560000 });
    } finally {
      clearInterval(watch);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const events = reflexEvents(cursor).map((e) => `${e.name}: ${e.detail.slice(0, 160)}`);
    const said = { status: r.status, error: r.error?.message.slice(0, 300), lit: (r.value as { lit?: boolean } | undefined)?.lit, seconds: Math.round((Date.now() - t0) / 1000), emptyOnlySeconds: Math.round(emptyOnlyMs / 100) / 10, buckets: buckets(), portal: portalBlocks(), events };
    t.diagnostic(JSON.stringify(said));
    assert.equal(said.lit, true, JSON.stringify(said));
    assert.ok(said.portal >= 6, JSON.stringify(said));
    assert.ok(!events.some((e) => /^fill_bucket/.test(e)), JSON.stringify(said));
    assert.equal(said.buckets.empty + said.buckets.water + said.buckets.lava, 2, "no bucket lost");
  });

  test("one empty bucket by the lake, a pool in sight on the shore: the cast fills it there and is lit with it (12a: one bucket does the cast); with a second, lit", async (t: TestContext) => {
    await arena.reset();
    await buildLake();
    await castKit([["bucket", 1]]);
    const first = await castPortal(arena.body.context()).then(
      (v) => `lit ${JSON.stringify(v)}`,
      (e: unknown) => `error: ${e instanceof Error ? e.message : String(e)}`
    );
    const afterFirst = buckets();
    // The model's next step at the lake: a second bucket (3 iron ingots at a crafting table), given here.
    await arena.cmd("give {bot} minecraft:bucket 1");
    await eventually(() => buckets().empty + buckets().water === 2, "the second bucket", 8000);
    await ow(`tp {bot} ${S.x - 3.5} ${S.y + 1} ${S.z + 1.5}`);
    await sleep(1000);
    const second = await castPortal(arena.body.context()).then(
      (v) => `lit ${JSON.stringify(v).slice(0, 300)}`,
      (e: unknown) => `error: ${e instanceof Error ? e.message : String(e)}`
    );
    const said = { first, afterFirst, second, buckets: buckets(), portal: portalBlocks(), pool: arena.bot.blockAt(new Vec3(POOL.x, POOL.y, POOL.z))?.name };
    t.diagnostic(JSON.stringify(said));
    assert.deepEqual(afterFirst, { empty: 0, water: 1, lava: 0 }, `filled at the pool: ${JSON.stringify(said)}`);
    // old5: 12a's one bucket (castPortal.ts castBucketsMissing: one water bucket, or an empty one by still water in sight):
    // filled at the pool, then lit with it.
    assert.match(first, /the water bucket filled at/, JSON.stringify(said));
    assert.match(first, /^lit /, JSON.stringify(said));
    assert.match(second, /^lit /, JSON.stringify(said));
  });
});
