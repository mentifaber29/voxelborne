// The bucket-cast portal at the r1 runs' own lakes (5m2): each place laid in the server's world where
// it lies, from its dump (testing/fixtures/sites, read by dumpSite.ts), the bot where the run's bot
// stood, with r1's kit; mc.castPortal from there: the lake found in sight, along its shore or towards
// lava heard, the site dug out, cast and lit. Fire resistance is worn, so a touch of lava shows in the
// count here rather than as a death; the world is peaceful while the file runs (the caves' mobs).
// CAST_SITES=revline,z1 runs only those. 12a: the kit's buckets are one water bucket (the owner's word: it does the whole
// cast); CAST_KIT=line gives r1's water bucket and two empty buckets (testing/castBuckets.ts).
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { castPortal } from "./castPortal";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { bucketsLeft, castBucketGives } from "./testing/castBuckets";
import { laySite, readSite, siteLookup, unloadSite } from "./testing/siteFixture";

let arena: Arena;
let difficulty = "normal";
const only = (process.env.CAST_SITES ?? "").split(",").filter(Boolean);

before(async () => {
  arena = await openArena("CastSiteBot");
  const said = await arena.cmd("difficulty");
  difficulty = /is (\w+)/.exec(said)?.[1]?.toLowerCase() ?? "normal";
  await arena.cmd("difficulty peaceful");
});

after(async () => {
  await arena?.cmd(`difficulty ${difficulty}`).catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await arena.reset();
});

const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

async function castAt(t: { diagnostic: (s: string) => void; skip: (s: string) => void }, name: string, start: { x: number; y: number; z: number }, options: { roomOnly?: boolean } = {}): Promise<{ outcome: string; inLava: number; portal: number; result?: { at: { x: number; y: number; z: number }; lake: { x: number; z: number }; along: { x: number; z: number }; found: string[]; dug: number; room?: unknown } }> {
  const site = readSite(name);
  const K = site.kept;
  const laid = Date.now();
  const commands = await laySite(run, site);
  // The fixture's own start cell must be one to stand in.
  const look = siteLookup(site);
  const p = new Vec3(Math.floor(start.x), Math.floor(start.y), Math.floor(start.z));
  assert.equal(look(p.offset(0, -1, 0))?.boundingBox, "block", "the start's floor");
  assert.equal(look(p)?.boundingBox, "empty", "the start's feet");
  assert.equal(look(p.offset(0, 1, 0))?.boundingBox, "empty", "the start's head");
  await run(`kill @e[type=!minecraft:player,x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0},dz=${K.z1 - K.z0}]`);
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [item, n] of [...castBucketGives([["water_bucket", 1], ["bucket", 2]]), ["cobblestone", 64], ["iron_pickaxe", 1], ["diamond_pickaxe", 1], ["flint_and_steel", 1], ["cooked_beef", 16]] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await run(`tp {bot} ${start.x} ${start.y} ${start.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x, start.y, start.z)) < 1 && !!bot.blockAt(p.offset(8, -2, 8)) && !!bot.blockAt(p.offset(-8, -2, -8)), "at the start, the place loaded", 30000);
  await eventually(() => bot.entity.onGround, "on the ground", 10000);
  await arena.cmd("effect give {bot} minecraft:fire_resistance 900 0 true");
  await sleep(1500);
  t.diagnostic(`${name}: laid in ${Math.round((Date.now() - laid) / 1000)} s (${commands} commands); the bot at (${start.x}, ${start.y}, ${start.z})`);
  let inLava = 0;
  const where: string[] = [];
  const started = Date.now();
  const watch = setInterval(() => {
    if ((bot.entity as unknown as { isInLava?: boolean }).isInLava) {
      inLava++;
      const q = bot.entity.position;
      if (where.length < 12) where.push(`${((Date.now() - started) / 1000).toFixed(1)}s (${q.x.toFixed(1)}, ${q.y.toFixed(1)}, ${q.z.toFixed(1)})`);
    }
  }, 50);
  let result: Awaited<ReturnType<typeof castPortal>> | undefined;
  const outcome = await castPortal(arena.body.context(), { maxSeconds: 540, roomOnly: options.roomOnly })
    .then(
      (r) => {
        result = r;
        return `lit ${JSON.stringify(r)}`;
      },
      (e: unknown) => {
        const data = ((e as { data?: Record<string, unknown> }).data ?? {}) as Record<string, unknown>;
        if (data.trail) t.diagnostic(`trail: ${(data.trail as string[]).join(" | ")}`);
        const { layout, trail, ...rest } = data;
        void trail;
        if (layout) t.diagnostic(`layout: ${JSON.stringify(layout)}`);
        return `error: ${e instanceof Error ? e.message : String(e)} ${JSON.stringify(rest).slice(0, 800)}`;
      }
    )
    .finally(() => clearInterval(watch));
  const portal = bot.findBlocks({ matching: bot.registry.blocksByName.nether_portal.id, maxDistance: 16, count: 20 }).length;
  t.diagnostic(`${outcome}; ${Math.round((Date.now() - started) / 1000)} s; in lava ${inLava} samples${where.length ? ` (${where.join(", ")})` : ""}; ${portal} portal blocks; ${bucketsLeft(bot)}`);
  await unloadSite(run, site);
  return { outcome, inLava, portal, result };
}

/** No cobblestone of the bot's in the construct's box and 2 round it but the scheme's six helpers (cobblestone the dump had is not the bot's). */
function strayBlocks(name: string, r: { at: { x: number; y: number; z: number }; lake: { x: number; z: number }; along: { x: number; z: number } }): string[] {
  const before = siteLookup(readSite(name));
  const W = (x: number, z: number, y: number): Vec3 => new Vec3(r.at.x + r.lake.x * x + r.along.x * z, r.at.y + y, r.at.z + r.lake.z * x + r.along.z * z);
  const helpers = new Set(["0,0,2", "0,0,3", "0,0,4", "1,0,4", "0,2,2", "0,3,2"]);
  const stray: string[] = [];
  for (let x = -3; x <= 4; x++) for (let z = -3; z <= 6; z++) for (let y = -2; y <= 7; y++) {
    // Cobblestone where the dump had lava is the water's (flowing lava it met), not a block of the bot's.
    const was = before(W(x, z, y))?.name;
    if (arena.bot.blockAt(W(x, z, y))?.name === "cobblestone" && was !== "cobblestone" && was !== "lava" && !helpers.has(`${x},${z},${y}`)) stray.push(`(${x},${z},${y})`);
  }
  return stray;
}

const SITES: Array<{ name: string; key?: string; title: string; start: { x: number; y: number; z: number }; todo?: string; room?: boolean }> = [
  {
    name: "revlineB",
    title: "the coordinator's r1 lake (07-00-26, t 2778: 'no firm ground behind the shore'), a lava channel in a cave: the site dug out, cast and lit",
    start: { x: 8510.5, y: -54, z: -9111.5 }
  },
  {
    name: "z1",
    title: "5z's r1 lake (07-14-49, t 474: 'over the edge is deepslate'), the bot on the cave's upper floor at -50: down to the shore, the site dug out, cast and lit",
    start: { x: -1042.5, y: -50, z: 3551.5 }
  },
  {
    name: "revcast-dug",
    title: "revcast's lake (03-02-42, the run's own tunnel and shaft, 5z's death place), the bot in its tunnel at -50 with lava heard below: down to -54, towards it, the site dug out, cast and lit",
    start: { x: 9470.5, y: -50, z: 10724.5 }
  },
  {
    name: "p1a",
    title: "this round's p1 lake (12-02-23, two casts there failed at step 10 for want of lava once the water had run), the bot where its digDown ended at -54: the site dug out, cast and lit",
    start: { x: -1654.5, y: -54, z: -8979.5 }
  },
  {
    name: "v1a",
    title: "5v's r1 cave (03-05-41, t 2074: 'no room to stand at', 'over the edge is deepslate'), the bot over a narrow channel of lava with no site at its edges: a room beside it, or not_found saying what it did",
    start: { x: -10.5, y: -51, z: 1668.5 },
    // Measured, not counted. 5m2: the channel under the bot has no site (too little lava past the water's
    // run, lava in the frame's room), the lake with sites lies 25 off beyond hearing (not_found in 28 s).
    // 5m3: laid, the dump's lava streams flow on (316 flowing lava in sight), one onto the entry of the
    // room the dump has beside the channel; with that refused, no room near the bot (the stream's lava
    // in the room's cells), not_found in 30 s, never in lava.
    todo: "laid, its lava streams flow over the room the dump has beside the channel"
  },
  {
    name: "revlineB",
    key: "revlineB-room",
    title: "the coordinator's r1 lake (07-00-26), the lake's sites left aside: a room dug in the cave's rock beside the channel (5m3), cast and lit, the channel's lava not turned",
    start: { x: 8510.5, y: -54, z: -9111.5 },
    room: true
  },
  {
    name: "p1a",
    key: "p1a-room",
    title: "5m2's p1 lake (12-02-23), the lake's sites left aside: a room dug in the rock beside it (5m3), cast and lit, the lake's lava not turned",
    start: { x: -1654.5, y: -54, z: -8979.5 },
    room: true
  },
  {
    name: "v2",
    title: "5v's mountain pool (03-05-41-2, t 3053: 'the shore is lava'), a pool sunk in a hillside at y 126: the site dug out, cast and lit",
    start: { x: 5487.5, y: 128, z: 8381.5 }
  }
];

/** Where a room's water reached the lake (5m3): obsidian or cobblestone outside the construct's box where the lake had lava. */
function lakeTurned(before: (p: Vec3) => { name: string } | null | undefined, r: { at: { x: number; y: number; z: number }; lake: { x: number; z: number }; along: { x: number; z: number } }, box: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }): string[] {
  const out: string[] = [];
  const inBox = (p: Vec3): boolean => {
    const dx = p.x - r.at.x;
    const dz = p.z - r.at.z;
    const x = dx * r.lake.x + dz * r.lake.z;
    const z = dx * r.along.x + dz * r.along.z;
    const y = p.y - r.at.y;
    return x >= -3 && x <= 4 && z >= -3 && z <= 6 && y >= -2 && y <= 8;
  };
  for (let x = box.x0; x <= box.x1; x++) for (let y = box.y0; y <= box.y1; y++) for (let z = box.z0; z <= box.z1; z++) {
    const p = new Vec3(x, y, z);
    if (before(p)?.name !== "lava" || inBox(p)) continue;
    const now = arena.bot.blockAt(p)?.name;
    if (now === "obsidian" || now === "cobblestone" || now === "stone") out.push(`(${x}, ${y}, ${z}) ${now}`);
  }
  return out;
}

for (const s of SITES) {
  test(s.title, { skip: only.length > 0 && !only.includes(s.key ?? s.name), todo: s.todo }, async (t) => {
    const r = await castAt(t, s.name, s.start, { roomOnly: s.room });
    assert.match(r.outcome, /^lit /, r.outcome);
    assert.ok(r.portal >= 6, `portal blocks: ${r.portal}`);
    assert.equal(r.inLava, 0, "never in the lava");
    assert.deepEqual(strayBlocks(s.name, r.result!), [], "no block of the bot's but the scheme's own");
    if (s.room) {
      assert.ok(r.result!.room, `a room: ${JSON.stringify(r.result!.found)}`);
      const site = readSite(s.name);
      const K = site.kept;
      const c = new Vec3(Math.floor(s.start.x), Math.floor(s.start.y), Math.floor(s.start.z));
      assert.deepEqual(lakeTurned(siteLookup(site), r.result!, { x0: Math.max(K.x0, c.x - 20), x1: Math.min(K.x1, c.x + 20), y0: Math.max(K.y0, -58), y1: Math.min(K.y1, -52), z0: Math.max(K.z0, c.z - 20), z1: Math.min(K.z1, c.z + 20) }), [], "the lake's lava not turned by the room's water");
    }
  });
}

// 5m3, the owner's dug room: a pocket of lava in solid rock, laid by command high in the air (peaceful,
// as the file runs): stone x -12..12, y -6..10, z -12..12 round P; a cave of air x -2..8, z -3..5,
// y 2..4 over a floor at y 1; a pool of lava x 2..6, z -2..3, y 0..1, 30 still lava at its top. Too
// small for a site at its edges (the water of step 9 would turn the lava the buckets need, "too little
// lava past the water's run"); castPortal digs a room into the cave's west wall, pours its row of 4 from
// the pool, casts and lights the frame there; the pool is not reached by the water. 13m: from the front stand (castFront.ts) an
// edge of the pool has the lava the cast needs, its layers down (lavaFront): the site finder takes it, the frame cast at the pool's
// edge (the room's checks below for a room only).
const P = { x: 9700, y: 150, z: 9400 };
test("a pocket of lava in the rock (laid by command): a room dug beside it, its row poured, or (13m) an edge with the front stand's lava; cast and lit, the pool's lava not turned by a room's water", { skip: only.length > 0 && !only.includes("pocket") }, async (t) => {
  const box = { x0: P.x - 12, x1: P.x + 12, y0: P.y - 6, y1: P.y + 10, z0: P.z - 12, z1: P.z + 12 };
  await run(`forceload add ${box.x0} ${box.z0} ${box.x1} ${box.z1}`);
  const deadline = Date.now() + 120_000;
  for (let cx = Math.floor(box.x0 / 16); cx <= Math.floor(box.x1 / 16); cx++) {
    for (let cz = Math.floor(box.z0 / 16); cz <= Math.floor(box.z1 / 16); cz++) {
      while (!/passed/i.test(await run(`execute if loaded ${cx * 16} ${P.y} ${cz * 16}`).catch(() => ""))) {
        if (Date.now() > deadline) throw new Error("the pocket's chunks did not load");
        await sleep(500);
      }
    }
  }
  try {
    await run(`fill ${box.x0} ${box.y0} ${box.z0} ${box.x1} ${box.y1} ${box.z1} minecraft:stone`);
    await run(`fill ${P.x - 2} ${P.y + 2} ${P.z - 3} ${P.x + 8} ${P.y + 4} ${P.z + 5} minecraft:air`);
    await run(`fill ${P.x + 2} ${P.y} ${P.z - 2} ${P.x + 6} ${P.y + 1} ${P.z + 3} minecraft:lava`);
    const bot = arena.bot;
    await arena.cmd("clear {bot}");
    for (const [item, n] of [...castBucketGives([["water_bucket", 1], ["bucket", 2]]), ["cobblestone", 64], ["iron_pickaxe", 1], ["diamond_pickaxe", 1], ["flint_and_steel", 1], ["cooked_beef", 16]] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
    await run(`tp {bot} ${P.x - 1.5} ${P.y + 2} ${P.z + 1.5}`);
    await eventually(() => bot.entity.position.distanceTo(new Vec3(P.x - 1.5, P.y + 2, P.z + 1.5)) < 1 && bot.blockAt(new Vec3(P.x + 4, P.y + 1, P.z))?.name === "lava", "in the cave, the pool loaded", 30000);
    await eventually(() => bot.entity.onGround, "on the ground", 10000);
    await arena.cmd("effect give {bot} minecraft:fire_resistance 900 0 true");
    await sleep(1500);
    let inLava = 0;
    const started = Date.now();
    const watch = setInterval(() => {
      if ((bot.entity as unknown as { isInLava?: boolean }).isInLava) inLava++;
    }, 50);
    let result: Awaited<ReturnType<typeof castPortal>> | undefined;
    const outcome = await castPortal(arena.body.context(), { maxSeconds: 540 })
      .then(
        (r) => {
          result = r;
          return `lit ${JSON.stringify(r)}`;
        },
        (e: unknown) => {
          const data = ((e as { data?: Record<string, unknown> }).data ?? {}) as Record<string, unknown>;
          if (data.trail) t.diagnostic(`trail: ${(data.trail as string[]).join(" | ")}`);
          const { layout, trail, ...rest } = data;
          void trail;
          if (layout) t.diagnostic(`layout: ${JSON.stringify(layout)}`);
          return `error: ${e instanceof Error ? e.message : String(e)} ${JSON.stringify(rest).slice(0, 800)}`;
        }
      )
      .finally(() => clearInterval(watch));
    const portal = bot.findBlocks({ matching: bot.registry.blocksByName.nether_portal.id, maxDistance: 16, count: 20 }).length;
    t.diagnostic(`${outcome}; ${Math.round((Date.now() - started) / 1000)} s; in lava ${inLava} samples; ${portal} portal blocks`);
    assert.match(outcome, /^lit /, outcome);
    assert.ok(portal >= 6, `portal blocks: ${portal}`);
    assert.equal(inLava, 0, "never in the lava");
    t.diagnostic(`13m: ${result!.room ? "a room" : "an edge of the pool (the front stand's lava)"}`);
    if (!result!.room) return;
    // The pool: no lava of it turned (the room's water kept from it).
    const turned: string[] = [];
    for (let x = P.x + 2; x <= P.x + 6; x++) for (let z = P.z - 2; z <= P.z + 3; z++) for (const y of [P.y, P.y + 1]) {
      const n = bot.blockAt(new Vec3(x, y, z))?.name;
      if (n !== "lava" && n !== "air" && n !== "cave_air") turned.push(`(${x}, ${y}, ${z}) ${n}`);
    }
    assert.deepEqual(turned, [], "the pool's lava not turned");
    // No block of the bot's but the scheme's six helpers in the construct's box and 2 round it.
    const r = result!;
    const W = (x: number, z: number, y: number): Vec3 => new Vec3(r.at.x + r.lake.x * x + r.along.x * z, r.at.y + y, r.at.z + r.lake.z * x + r.along.z * z);
    const helpers = new Set(["0,0,2", "0,0,3", "0,0,4", "1,0,4", "0,2,2", "0,3,2"]);
    const stray: string[] = [];
    for (let x = -3; x <= 4; x++) for (let z = -3; z <= 6; z++) for (let y = -2; y <= 8; y++) if (bot.blockAt(W(x, z, y))?.name === "cobblestone" && !helpers.has(`${x},${z},${y}`)) stray.push(`(${x},${z},${y})`);
    assert.deepEqual(stray, [], "no block of the bot's but the scheme's own");
  } finally {
    await run(`fill ${box.x0} ${box.y0} ${box.z0} ${box.x1} ${box.y1} ${box.z1} minecraft:air`).catch(() => undefined);
    await run(`forceload remove ${box.x0} ${box.z0} ${box.x1} ${box.z1}`).catch(() => undefined);
  }
});
