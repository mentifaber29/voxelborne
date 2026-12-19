// The archery pack's flintFromGravel (6f; 11k: the cell it uses), run against a fake `mc` whose place, like the game's
// (src/body/wayOut.ts placeRefusal), refuses a cell the bot's 0.6-wide box overlaps, and whose observe rounds the position
// to 0.1 as the body's does. Round 11l found the server test (src/body/chickens.itest.ts, "flint from gravel") red on the
// line 4 of 4: "(8201, 200, 8200) is where the bot's own body is", a side cell of the floored feet that the box reached.
import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import { shippedPacks } from "./library";

type P = { x: number; y: number; z: number };
const key = (p: P): string => `${p.x},${p.y},${p.z}`;
const Y = 200;

interface World {
  mc: Record<string, unknown>;
  placed: P[];
  refused: string[];
  me: P;
  set(p: P, name: string): void;
}

/** A stone floor under y Y, air above; `flintEvery`: each n-th gravel mined gives flint (the game's 1 in 10, sooner here). */
function fakeWorld(me: P, gravel: number, opts: { flintEvery?: number; pickupMoves?: boolean } = {}): World {
  const blocks = new Map<string, string>();
  const inventory: Record<string, number> = { gravel, flint: 0 };
  const world: World = { mc: {}, placed: [], refused: [], me: { ...me }, set: (p, name) => blocks.set(key(p), name) };
  const nameAt = (p: P): string => blocks.get(key(p)) ?? (p.y < Y ? "stone" : "air");
  const inBox = (p: P): boolean => {
    const m = world.me;
    return p.x < m.x + 0.3 && p.x + 1 > m.x - 0.3 && p.z < m.z + 0.3 && p.z + 1 > m.z - 0.3 && p.y < m.y + 1.8 && p.y + 1 > m.y;
  };
  let mined = 0;
  const r1 = (n: number): number => Math.round(n * 10) / 10;
  world.mc = {
    inventory: () => Object.fromEntries(Object.entries(inventory).filter(([, n]) => n > 0)),
    observe: () => ({ position: { x: r1(world.me.x), y: r1(world.me.y), z: r1(world.me.z) } }),
    blockAt: (p: P) => ({ name: nameAt(p), position: p, solid: nameAt(p) !== "air" }),
    place: async (item: string, p: P) => {
      if (inBox(p)) {
        world.refused.push(key(p));
        throw Object.assign(new Error(`(${p.x}, ${p.y}, ${p.z}) is where the bot's own body is: a player places no block into itself`), { code: "cannot_place" });
      }
      if (nameAt(p) !== "air") throw Object.assign(new Error(`occupied by ${nameAt(p)}`), { code: "cannot_place" });
      if (!inventory[item]) throw Object.assign(new Error(`no ${item}`), { code: "missing_item" });
      inventory[item] -= 1;
      blocks.set(key(p), item);
      world.placed.push(p);
      return { placed: { name: item, position: p } };
    },
    mine: async (p: P) => {
      const n = nameAt(p);
      blocks.set(key(p), "air");
      mined++;
      const drop = n === "gravel" && mined % (opts.flintEvery ?? 3) === 0 ? "flint" : n;
      inventory[drop] = (inventory[drop] ?? 0) + 1;
      // The pickup walks the bot onto the cell the drop lay in.
      if (opts.pickupMoves) world.me = { x: p.x + 0.5, y: p.y, z: p.z + 0.5 };
      return { mined: { name: n, position: p }, collected: { [drop]: 1 } };
    }
  };
  return world;
}

async function flint(world: World, want: number): Promise<{ flint: number; gravel: number; rounds: number; why?: string }> {
  const helper = shippedPacks().get("archery")!.helpers.find((h) => h.name === "flintFromGravel")!;
  const logs: string[] = [];
  const fn = vm.runInNewContext(`(${helper.code})`, { mc: world.mc, Math, Date, log: (s: string) => logs.push(s) }) as (n: number) => Promise<{ flint: number; gravel: number; rounds: number; why?: string }>;
  return fn(want);
}

const overlaps = (cell: P, me: P): boolean => cell.x < me.x + 0.3 && cell.x + 1 > me.x - 0.3 && cell.z < me.z + 0.3 && cell.z + 1 > me.z - 0.3;

test("flintFromGravel by a cell's edge, the position rounded up across it: never a cell the box reaches, the flint all there", async () => {
  for (const me of [
    // 11l's case: feet in cell 8200 by its east edge, the box reaching into 8201, the side cell the old helper tried first.
    { x: 8200.8, y: Y, z: 8200.5 },
    { x: 8200.5, y: Y, z: 8200.8 },
    // The true feet 8200.97 (cells 8200 and 8201 under the box), observed 8201.0.
    { x: 8200.97, y: Y, z: 8200.97 },
    { x: 8201.03, y: Y, z: 8200.5 },
    { x: 8200.5, y: Y, z: 8199.96 },
    { x: 8201.3, y: Y, z: 8200.7 }
  ]) {
    const world = fakeWorld(me, 20);
    const result = await flint(world, 5);
    assert.deepEqual(world.refused, [], `at ${key(me)}: refused ${world.refused.join("; ")}`);
    assert.equal(result.flint, 5, JSON.stringify(result));
    assert.equal(result.why, undefined);
    for (const cell of world.placed) assert.ok(!overlaps(cell, me), `placed into the box: ${key(cell)}`);
  }
});

test("flintFromGravel prefers the nearest free cell on solid ground and takes a diagonal when the sides are shut", async () => {
  // Near the east edge: the east side cell is the box's; the nearest free cells are north and south (1.04 off).
  const near = fakeWorld({ x: 0.8, y: Y, z: 0.5 }, 4, { flintEvery: 1 });
  await flint(near, 1);
  assert.deepEqual(near.placed.map(key), [`0,${Y},-1`]);
  // The four sides walled with stone, the cell under one diagonal open: the other diagonals.
  const shut = fakeWorld({ x: 0.5, y: Y, z: 0.5 }, 4, { flintEvery: 1 });
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) shut.set({ x: dx, y: Y, z: dz }, "stone");
  shut.set({ x: -1, y: Y - 1, z: -1 }, "air");
  const result = await flint(shut, 1);
  assert.equal(result.flint, 1, JSON.stringify(result));
  assert.deepEqual(shut.placed.map(key), [`-1,${Y},1`], "a diagonal on solid ground, not the one over the hole");
});

test("flintFromGravel chooses the cell again when the pickup moved the bot onto the last one", async () => {
  const world = fakeWorld({ x: 0.5, y: Y, z: 0.5 }, 12, { pickupMoves: true });
  const result = await flint(world, 3);
  assert.deepEqual(world.refused, [], `refused ${world.refused.join("; ")}`);
  assert.equal(result.flint, 3, JSON.stringify(result));
  assert.ok(new Set(world.placed.map(key)).size > 1, "more than one cell used as the bot moved");
});

test("flintFromGravel with every cell round the bot shut: it says so and places nothing", async () => {
  const world = fakeWorld({ x: 0.5, y: Y, z: 0.5 }, 8);
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (dx !== 0 || dz !== 0) world.set({ x: dx, y: Y, z: dz }, "stone");
  const result = await flint(world, 2);
  assert.match(result.why ?? "", /no free cell with solid ground beside the feet/);
  assert.equal(result.rounds, 0);
  assert.deepEqual(world.placed, []);
});
