// The nether pack's buildNetherPortal (phase 5i): run against a fake `mc` whose place, like the
// game's, needs a solid block next to the cell. The server tests are in src/body/portalBuild.itest.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import { shippedPacks } from "./library";

type P = { x: number; y: number; z: number };
const key = (p: P): string => `${p.x},${p.y},${p.z}`;

function fakeWorld(ground: (x: number, z: number) => number, inventory: Record<string, number>) {
  const blocks = new Map<string, string>();
  const log: string[] = [];
  const nameAt = (p: P): string => blocks.get(key(p)) ?? (p.y <= ground(p.x, p.z) ? "dirt" : "air");
  const solid = (n: string): boolean => !["air", "cave_air", "nether_portal", "short_grass"].includes(n);
  const neighbours = (p: P): P[] => [
    { x: p.x + 1, y: p.y, z: p.z },
    { x: p.x - 1, y: p.y, z: p.z },
    { x: p.x, y: p.y + 1, z: p.z },
    { x: p.x, y: p.y - 1, z: p.z },
    { x: p.x, y: p.y, z: p.z + 1 },
    { x: p.x, y: p.y, z: p.z - 1 }
  ];
  const take = (item: string): void => {
    if (!inventory[item]) throw Object.assign(new Error(`no ${item}`), { code: "missing_item" });
    inventory[item] -= 1;
  };
  const mc = {
    inventory: () => ({ ...Object.fromEntries(Object.entries(inventory).filter(([, n]) => n > 0)) }),
    observe: () => ({ position: { x: 0.5, y: ground(0, 0) + 1, z: 0.5 } }),
    blockAt: (p: P) => ({ name: nameAt(p), position: p, solid: solid(nameAt(p)) }),
    goTo: async () => ({}),
    // A pillar of n under the bot (and back down): the fake place needs no sight, so it changes nothing here.
    pillar: async (n: number) => {
      log.push(`pillar ${n}`);
      return { placed: Math.max(0, n), dug: Math.max(0, -n) };
    },
    mine: async (p: P) => {
      const n = nameAt(p);
      blocks.set(key(p), "air");
      inventory[n] = (inventory[n] ?? 0) + 1;
      log.push(`mine ${n} ${key(p)}`);
      return { mined: { name: n } };
    },
    place: async (item: string, p: P) => {
      if (solid(nameAt(p))) throw Object.assign(new Error(`occupied by ${nameAt(p)}`), { code: "cannot_place" });
      if (!neighbours(p).some((q) => solid(nameAt(q)))) throw Object.assign(new Error(`nothing to place against at ${key(p)}`), { code: "cannot_place" });
      take(item);
      blocks.set(key(p), item);
      log.push(`place ${item} ${key(p)}`);
      return { placed: { name: item, position: p } };
    },
    useOn: async (item: string, p: P) => {
      take(item);
      inventory[item] = 1;
      // A frame round p: obsidian below p and three up on both sides of the 2-wide opening (either axis).
      for (const along of ["x", "z"] as const) {
        const at = (du: number, dv: number): P => (along === "x" ? { x: p.x + du, y: p.y + dv, z: p.z } : { x: p.x, y: p.y + dv, z: p.z + du });
        const frame = [at(0, -1), at(1, -1), at(-1, 0), at(-1, 1), at(-1, 2), at(2, 0), at(2, 1), at(2, 2), at(0, 3), at(1, 3)];
        const opening = [at(0, 0), at(1, 0), at(0, 1), at(1, 1), at(0, 2), at(1, 2)];
        if (frame.every((q) => nameAt(q) === "obsidian") && opening.every((q) => nameAt(q) === "air")) {
          for (const q of opening) blocks.set(key(q), "nether_portal");
          log.push(`lit ${key(p)}`);
          return {};
        }
      }
      return {};
    }
  };
  return { mc, log, nameAt, inventory };
}

async function build(world: ReturnType<typeof fakeWorld>, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const helper = shippedPacks().get("nether")!.helpers.find((h) => h.name === "buildNetherPortal")!;
  const fn = vm.runInNewContext(`(${helper.code})`, { mc: world.mc, Math, Object, JSON }) as (a: unknown) => Promise<Record<string, unknown>>;
  return JSON.parse(JSON.stringify(await fn(args)));
}

test("buildNetherPortal on flat ground with 10 obsidian: temporary corners make every block placeable, stay, and the portal is lit", async () => {
  const world = fakeWorld(() => 63, { obsidian: 10, flint_and_steel: 1, cobblestone: 8 });
  const result = await build(world, { at: { x: 5, y: 64, z: 0 }, axis: "x" });
  assert.equal(result.lit, true, JSON.stringify(result));
  assert.equal(result.placed, 10);
  assert.equal(result.temporary, 4);
  assert.deepEqual(result.failed, []);
  // 5i on the server: mining a corner dug the frame block between the eyes and it first, so they stay.
  for (const corner of [{ x: 5, y: 64, z: 0 }, { x: 8, y: 64, z: 0 }, { x: 5, y: 68, z: 0 }, { x: 8, y: 68, z: 0 }]) assert.equal(world.nameAt(corner), "cobblestone", "the temporary corner stays");
  assert.equal(world.nameAt({ x: 6, y: 65, z: 0 }), "nether_portal");
  assert.ok(!world.log.some((l) => l.startsWith("mine cobblestone")), "no corner mined");
});

test("buildNetherPortal with 14 obsidian puts obsidian in the corners; with 9 it says what is missing", async () => {
  const world = fakeWorld(() => 63, { obsidian: 14, flint_and_steel: 1, cobblestone: 3 });
  const result = await build(world, { at: { x: 0, y: 64, z: 5 }, axis: "z" });
  assert.equal(result.lit, true, JSON.stringify(result));
  assert.equal(result.placed, 14);
  assert.equal(world.nameAt({ x: 0, y: 68, z: 8 }), "obsidian");
  const short = await build(fakeWorld(() => 63, { obsidian: 9, flint_and_steel: 1, dirt: 7 }), {});
  assert.equal(short.lit, false);
  assert.match(String(short.needs), /1 more obsidian/);
  const noCorners = await build(fakeWorld(() => 63, { obsidian: 10, flint_and_steel: 1 }), {});
  assert.match(String(noCorners.needs), /7 cobblestone, dirt or netherrack of one kind \(4 for temporary corners, 3 to stand on/);
});

test("buildNetherPortal finds its own spot on ground one step uneven: the frame stands on the low level, the higher ground dug free", async () => {
  // Ground in stripes: 63 at even x, 64 at odd x; a frame along x always spans both.
  const world = fakeWorld((x) => (Math.abs(x) % 2 === 0 ? 63 : 64), { obsidian: 10, flint_and_steel: 1, cobblestone: 7 });
  const result = await build(world, { axis: "x" });
  assert.equal(result.lit, true, JSON.stringify(result));
  assert.equal((result.at as P).y, 64, "on the low level");
  assert.ok(world.log.some((l) => l.startsWith("mine dirt")), `dug the higher ground: ${world.log.join("; ")}`);
  assert.equal(world.nameAt(result.portal as P), "nether_portal");
  // Given at and axis across a step, it digs too.
  const across = fakeWorld((x) => (x >= 4 ? 64 : 63), { obsidian: 10, flint_and_steel: 1, cobblestone: 7 });
  const given = await build(across, { at: { x: 2, y: 64, z: 5 }, axis: "x" });
  assert.equal(given.lit, true, JSON.stringify(given));
});

test("9c: buildNetherPortal never places into the bot's own body: standing in a frame cell, it steps out in front of the frame first", async () => {
  const world = fakeWorld(() => 63, { obsidian: 10, flint_and_steel: 1, cobblestone: 8 });
  // The bot as the game has it: where it stands (moved by goTo), and no block placed into its body (0.6 wide, 1.8 high).
  let me = { x: 5.5, y: 64, z: 0.5 };
  const inBody = (p: P): boolean => p.x < me.x + 0.3 && p.x + 1 > me.x - 0.3 && p.z < me.z + 0.3 && p.z + 1 > me.z - 0.3 && p.y < me.y + 1.8 && p.y + 1 > me.y;
  const place = world.mc.place;
  Object.assign(world.mc, {
    observe: () => ({ position: { ...me } }),
    goTo: async (p: P) => {
      world.log.push(`goTo ${key(p)}`);
      me = { x: p.x + 0.5, y: p.y, z: p.z + 0.5 };
      return {};
    },
    place: async (item: string, p: P) => {
      if (inBody(p)) throw Object.assign(new Error(`(${key(p)}) is where the bot's own body is: a player places no block into itself`), { code: "cannot_place" });
      return place(item, p);
    }
  });
  // The frame's bottom-left corner is the cell the bot stands in (castPortal.itest's measure: there after the digs).
  const result = await build(world, { at: { x: 5, y: 64, z: 0 }, axis: "x" });
  assert.equal(result.lit, true, JSON.stringify(result));
  assert.deepEqual(result.failed, []);
  const out = world.log.indexOf("goTo 6,64,-2");
  const corner = world.log.indexOf("place cobblestone 5,64,0");
  assert.ok(out >= 0 && corner > out, `out in front of the frame before the corner: ${world.log.join("; ")}`);
  assert.equal(world.nameAt({ x: 5, y: 64, z: 0 }), "cobblestone");
});
