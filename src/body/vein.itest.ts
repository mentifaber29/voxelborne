// The whole ore vein (6c, the owner's rule): one mc.mine of a vein's first block mines the rest of it
// as a player does, each next block in sight after the dig before it, never one known only through
// rock. A stone body in the arena east of the bot with a vein of 8 iron in it, two on its face and six
// exposed only by the digs before them; beside it ore that touches the vein only at edges (its faces
// all covered), ore with an open face toward a closed pocket the eyes cannot see, and ore two blocks
// off the vein. Needs a running server (npm run server:up); servers in the pool by MC_SERVER.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("VeinBot");
});
after(async () => {
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});
beforeEach(async () => {
  await arena.reset();
});

type Cell = [number, number, number];
/** The vein, relative to the bot's cell: A and F on the stone's face (x 2), the rest behind. */
const VEIN: Record<string, Cell> = { A: [2, 1, 0], F: [2, 0, 0], B: [3, 1, 0], J: [3, 0, 0], C: [3, 2, 0], G: [4, 1, 0], L: [4, 2, 0], H: [5, 1, 0] };
/**
 * D1 and D2 touch the vein only at edges, their faces all on stone, at the feet's level beside the way
 * in (the walks into the vein's holes dig head room one up, never there); K's one open face looks into
 * a closed pocket; E is two blocks off. (A first layout had D1 at (5, 2, 1), beside the head room the
 * walk to H's drop dug at (5, 2, 0): that dig opened D1's face, D1 came into sight and the vein took
 * it, rightly.)
 */
const LEFT: Record<string, Cell> = { D1: [4, 0, -1], D2: [4, 0, 1], K: [3, 3, -1], E: [7, 1, 0] };

const at = ([x, y, z]: Cell): Vec3Like => arena.at(x, y, z);

async function build(vein: Record<string, Cell> = VEIN, left: Record<string, Cell> = LEFT): Promise<void> {
  await h.fill(arena.at(2, 0, -4), arena.at(8, 5, 4), "stone");
  await h.setBlock(arena.at(3, 3, -2), "cave_air");
  for (const cell of [...Object.values(vein), ...Object.values(left)]) await h.setBlock(at(cell), "iron_ore");
  await h.give("stone_pickaxe", 1);
  await arena.cmd(`tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5} -90 0`);
  await sleep(800);
}

/** What turns to air in the stone body while `run` runs (by name, and each with where the bot stood), relative to the bot's start. */
async function digsDuring<T>(run: () => Promise<T>): Promise<{ value: T; dug: Record<string, number>; log: string[] }> {
  const dug: Record<string, number> = {};
  const log: string[] = [];
  const o = arena.origin;
  const note = (old: { name: string; position: Vec3Like } | null, now: { name: string } | null): void => {
    if (!old || !now || old.name === now.name || !/^(air|cave_air)$/.test(now.name) || /air|lava|water/.test(old.name)) return;
    const p = old.position;
    if (p.x < o.x + 2 || p.x > o.x + 8 || p.y < o.y || p.y > o.y + 5) return;
    dug[old.name] = (dug[old.name] ?? 0) + 1;
    const b = arena.bot.entity.position;
    log.push(`${old.name}@${p.x - o.x},${p.y - o.y},${p.z - o.z} (bot ${(b.x - o.x).toFixed(1)},${(b.y - o.y).toFixed(1)},${(b.z - o.z).toFixed(1)})`);
  };
  const goal = (g: unknown): void => {
    if (!process.env.VEIN_GOALS || !g) return;
    const x = g as { constructor: { name: string }; item?: Vec3Like; x?: number; y?: number; z?: number; target?: Vec3Like };
    const p = x.item ?? x.target ?? (x.x !== undefined ? { x: x.x, y: x.y!, z: x.z! } : null);
    const b = arena.bot.entity.position;
    log.push(`goal ${x.constructor.name}${p ? ` ${(p.x - o.x).toFixed(2)},${(p.y - o.y).toFixed(2)},${(p.z - o.z).toFixed(2)}` : ""} (bot ${(b.x - o.x).toFixed(1)},${(b.y - o.y).toFixed(1)},${(b.z - o.z).toFixed(1)}) `);
  };
  arena.bot.on("blockUpdate", note as never);
  arena.bot.on("goal_updated" as never, goal as never);
  try {
    return { value: await run(), dug, log };
  } finally {
    arena.bot.removeListener("blockUpdate", note as never);
    arena.bot.removeListener("goal_updated" as never, goal as never);
  }
}

/** Each LEFT block either stays in the rock, or a dig (in `log`) opened one of its faces first: taken then in sight. */
function leftUnlessOpened(log: string[]): { stayed: string[]; opened: string[] } {
  const opened = (c: Cell): boolean => [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([dx, dy, dz]) => log.some((l) => l.includes(`@${c[0] + dx},${c[1] + dy},${c[2] + dz} `)));
  const stayed = Object.entries(LEFT).filter(([, c]) => h.nameAt(at(c)) === "iron_ore").map(([n]) => n);
  for (const [n, c] of Object.entries(LEFT)) assert.ok(stayed.includes(n) || opened(c), `${n} taken with no face of it opened: known only through rock`);
  for (const [n, c] of Object.entries(LEFT)) if (!opened(c)) assert.ok(stayed.includes(n), `${n}, no face of it opened, left in the rock`);
  return { stayed, opened: Object.entries(LEFT).filter(([, c]) => opened(c)).map(([n]) => n) };
}

describe("the whole ore vein (6c)", () => {
  test("one mc.mine of the first block: the 8 of the vein mined, those touching it only at edges, behind a closed pocket or off it left in the rock", async (t) => {
    await build();
    const mc = arena.body.api();
    const t0 = Date.now();
    const { value: r, dug, log } = await digsDuring(() => mc.mine(at(VEIN.A)));
    const seconds = (Date.now() - t0) / 1000;
    await sleep(1000);
    const gone = Object.entries(VEIN).filter(([, c]) => h.nameAt(at(c)) !== "iron_ore").map(([n]) => n);
    const { stayed, opened } = leftUnlessOpened(log);
    t.diagnostic(`VEIN ${seconds.toFixed(1)} s; mined ${gone.join(",")}; left ${stayed.join(",")} (opened by a dig: ${opened.join(",") || "none"}); dug ${JSON.stringify(dug)}; raw_iron ${inventoryCount(arena.bot, "raw_iron")}; result ${JSON.stringify(r.vein)} collected ${JSON.stringify(r.collected)}`);
    t.diagnostic(`VEIN digs in order: ${log.join("; ")}`);
    assert.deepEqual(gone.sort(), Object.keys(VEIN).sort(), "every block of the vein mined");
    assert.ok((dug.stone ?? 0) <= 2, `stone dug ${dug.stone}`);
    assert.ok(inventoryCount(arena.bot, "raw_iron") >= 7, `raw_iron ${inventoryCount(arena.bot, "raw_iron")}`);
    assert.equal(dug.iron_ore, 8 + Object.keys(LEFT).length - stayed.length, "no other iron dug");
    assert.ok(seconds < 60, `${seconds} s`);
  });

  test("vein: false digs the one block", async () => {
    await build();
    const r = await arena.body.api().mine(at(VEIN.A), { vein: false });
    assert.equal(r.vein, undefined);
    assert.equal(h.nameAt(at(VEIN.A)), "air");
    for (const n of ["F", "B", "J", "C", "G", "L", "H"]) assert.equal(h.nameAt(at(VEIN[n])), "iron_ore", n);
  });

  test("mc.collect(\"iron_ore\", 1) mines the whole vein: the count is a minimum", async (t) => {
    await build();
    const { value: r, log } = await digsDuring(() => arena.body.api().collect("iron_ore", 1, { maxDistance: 12 }));
    const { stayed } = leftUnlessOpened(log);
    t.diagnostic(`COLLECT mined ${r.mined} collected ${JSON.stringify(r.collected)}; left ${stayed.join(",")}; digs ${log.join("; ")}`);
    assert.ok(r.mined >= 8, `mined ${r.mined}`);
    for (const [n, c] of Object.entries(VEIN)) assert.notEqual(h.nameAt(at(c)), "iron_ore", n);
  });

  test("a block of the vein that lava touches is left, and the lava stays where it was", async (t) => {
    // A short vein: A, B, G in a row; lava behind G, closed in by stone.
    const vein: Record<string, Cell> = { A: [2, 1, 0], B: [3, 1, 0], G: [4, 1, 0] };
    await build(vein, {});
    await h.setBlock(arena.at(5, 1, 0), "lava");
    const r = await arena.body.api().mine(at(vein.A));
    t.diagnostic(`LAVA ${JSON.stringify(r.vein)}`);
    assert.equal(h.nameAt(at(vein.B)), "air");
    assert.equal(h.nameAt(at(vein.G)), "iron_ore", "G, lava behind it, left");
    assert.deepEqual(r.vein?.left, { "lava touches it": 1 });
    await eventually(() => h.nameAt(arena.at(5, 1, 0)) === "lava", "the lava where it was");
    assert.notEqual(h.nameAt(at(vein.B)), "lava", "no lava out in the dug cells");
  });
});

describe("6o: coal along the way (the owner: cook with coal and mine it on the way)", () => {
  /** A stone body east of the bot with a coal vein of 3 at head height: A on the face, B behind it, C under A. */
  const COAL: Record<string, Cell> = { A: [2, 1, 0], B: [3, 1, 0], C: [2, 0, 0] };
  async function coalBody(coal: number): Promise<void> {
    await h.fill(arena.at(2, 0, -4), arena.at(8, 5, 4), "stone");
    for (const cell of Object.values(COAL)) await h.setBlock(at(cell), "coal_ore");
    await h.give("stone_pickaxe", 1);
    if (coal > 0) await h.give("coal", coal);
    await arena.cmd(`tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5} -90 0`);
    await sleep(800);
  }
  const coalLeft = (): string[] => Object.entries(COAL).filter(([, c]) => /coal_ore$/.test(h.nameAt(at(c)) ?? "")).map(([n]) => n);

  test("before a program's walk, 2 coal carried: the coal ore in reach mined with its vein, then the walk goes on to its end", async (t) => {
    await coalBody(2);
    const cursor = arena.body.events.cursor();
    const t0 = Date.now();
    const r = await arena.body.runProgram(`await mc.goTo(${JSON.stringify(arena.at(-6, 0, 2))}, { range: 1 }); return mc.inventory().coal ?? 0;`, { timeoutMs: 60_000 });
    const events = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
    const end = arena.bot.entity.position;
    t.diagnostic(`COAL ALONG ${(Date.now() - t0) / 1000} s: ${r.status} ${JSON.stringify(r.value ?? r.error)}; left ${coalLeft().join(",") || "none"}; events ${events.join(" | ")}; at ${(end.x - arena.origin.x).toFixed(1)},${(end.z - arena.origin.z).toFixed(1)}`);
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.deepEqual(coalLeft(), [], "the whole coal vein mined");
    assert.equal(r.value, 5, "2 carried and 3 mined");
    assert.ok(events.some((e) => /^cook: before the program's goTo; mined 3 coal along the way/.test(e)), events.join(" | "));
    assert.ok(Math.hypot(end.x - (arena.origin.x - 5.5), end.z - (arena.origin.z + 2.5)) <= 1.6, "the walk went on to its end");
  });

  test("16 coal carried: none taken, the walk goes straight on", async () => {
    await coalBody(16);
    const r = await arena.body.runProgram(`await mc.goTo(${JSON.stringify(arena.at(-6, 0, 2))}, { range: 1 }); return mc.inventory().coal ?? 0;`, { timeoutMs: 60_000 });
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.equal(r.value, 16);
    assert.deepEqual(coalLeft().sort(), ["A", "B", "C"]);
  });

  test("between programs, the reflexes on: the cook watcher mines the coal ore in reach", async (t) => {
    await coalBody(0);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    try {
      await eventually(() => inventoryCount(arena.bot, "coal") >= 3, "3 coal mined between programs", 30_000);
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const events = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
    t.diagnostic(`COAL BETWEEN: ${events.join(" | ")}`);
    assert.deepEqual(coalLeft(), []);
    assert.ok(events.some((e) => /^cook: coal low \(0 carried, under 16\), coal_ore in reach/.test(e)), events.join(" | "));
  });

  test("coal ore behind a block of stone (not in sight): left in the rock", async () => {
    await coalBody(0);
    // The face of the body at x 2 is stone now; the coal at x 3 to 4 behind it is seen by no one.
    for (const cell of Object.values(COAL)) await h.setBlock(at(cell), "stone");
    await h.setBlock(arena.at(3, 1, 0), "coal_ore");
    const r = await arena.body.runProgram(`await mc.goTo(${JSON.stringify(arena.at(-6, 0, 2))}, { range: 1 }); return mc.inventory().coal ?? 0;`, { timeoutMs: 60_000 });
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.equal(r.value, 0);
    assert.equal(h.nameAt(arena.at(3, 1, 0)), "coal_ore", "never through rock");
  });
});
