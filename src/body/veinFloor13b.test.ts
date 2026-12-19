// Round 13b (docs/phases/13b.md): z12b-s8's fall through its strip mine's shaft floor into a cave. The rule (stripPlan.ts
// floorHolds, holeLookStand) on built cells and on the death's place (fixture 13b-z12b-s8-vein), and the plugin's plans
// from where the bot stood at the vein's end to the old stand (the shaft's foot) and to the new one (the shaft's cell).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { setupNavigation } from "./nav";
import { floorHolds, holeLookStand, type CellRead } from "./stripPlan";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite } from "./testing/siteFixture";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { AFTER_THE_VEIN, FLOOR, ORES, PUT_BACK, STAND, afterTheVein, beforeTheShafts } from "./testing/vein13b";

const FULL = new Set(["stone", "deepslate", "gravel", "sand", "iron_ore", "cobblestone", "dirt"]);
/** Built cells: a map of "x,y,z" to a name, air elsewhere. */
const built = (cells: Record<string, string>): CellRead => (p) => {
  const name = cells[`${p.x},${p.y},${p.z}`] ?? "air";
  return { name, full: FULL.has(name) };
};

test("floorHolds (13b): a full block holds; air, lava and water do not; gravel and sand only on a full block", () => {
  const at = { x: 0, y: 10, z: 0 };
  assert.equal(floorHolds(at, built({ "0,10,0": "stone" })), true);
  assert.equal(floorHolds(at, built({})), false, "air");
  assert.equal(floorHolds(at, built({ "0,10,0": "lava" })), false);
  assert.equal(floorHolds(at, built({ "0,10,0": "water" })), false);
  assert.equal(floorHolds(at, built({ "0,10,0": "gravel" })), false, "gravel over a hole");
  assert.equal(floorHolds(at, built({ "0,10,0": "gravel", "0,9,0": "stone" })), true, "gravel on stone");
  assert.equal(floorHolds(at, built({ "0,10,0": "sand", "0,9,0": "water" })), false, "sand over water");
  assert.equal(floorHolds(at, () => null), false, "not loaded");
});

test("holeLookStand (13b): the shaft's foot on rock as before; over a cave the shaft's own cell; neither: none", () => {
  const shaft = { x: 5, y: 17, z: 0 };
  // 9k's case: rock all round, the foot (5, 16, 0) on (5, 15, 0).
  assert.deepEqual(holeLookStand(shaft, built({ "5,16,0": "stone", "5,15,0": "stone" })), { at: { x: 5, y: 16, z: 0 }, foot: true });
  // z12b-s8's: the shaft's floor one block over a cave.
  assert.deepEqual(holeLookStand(shaft, built({ "5,16,0": "stone" })), { at: { x: 5, y: 17, z: 0 }, foot: false });
  // A gravel floor over the cave holds neither.
  assert.equal(holeLookStand(shaft, built({ "5,16,0": "gravel" })), null);
  // The floor gone.
  assert.equal(holeLookStand(shaft, built({})), null);
  // Lava under the foot: the shaft's cell.
  assert.deepEqual(holeLookStand(shaft, built({ "5,16,0": "stone", "5,15,0": "lava" })), { at: shaft, foot: false });
});

const site = readSite("13b-z12b-s8-vein");
const before = beforeTheShafts(site);
const vein = afterTheVein(site);
const readOf = (f: SiteFixture): CellRead => {
  const w = siteWorld(f, (_x, y) => (y < 0 ? "minecraft:deepslate" : "minecraft:stone"));
  return (p) => {
    const b = w.getBlock(new Vec3(p.x, p.y, p.z));
    return b ? { name: b.name, full: b.boundingBox === "block" } : null;
  };
};

test("the place (13b): the vein and the shafts as before them, the cave under the east shaft's floor, the run's last cells", () => {
  const read = readOf(before);
  for (const p of ORES) assert.equal(read(p)?.name, "iron_ore", `${p}`);
  assert.equal(read(STAND)?.name, "air", "the stand");
  assert.equal(read({ x: STAND.x, y: STAND.y + 1, z: STAND.z })?.name, "air", "over the stand");
  for (const x of [4851, 4852, 4853, 4854, 4856, 4857, 4858, 4859]) assert.equal(read({ x, y: 17, z: 17946 })?.name, "stone", `shaft cell ${x}`);
  assert.equal(read(FLOOR)?.name, "stone");
  // Under the east shaft's floor the cave, open from y 15 down to y 0 under the cell the bot stood on.
  for (let y = 0; y <= 15; y++) assert.equal(read({ x: FLOOR.x, y, z: FLOOR.z })?.name, "air", `y ${y}`);
  assert.equal(read({ x: FLOOR.x, y: -1, z: FLOOR.z })?.name, "deepslate");
  // The death's box has them dug.
  const death = readOf(site);
  assert.equal(death(FLOOR)?.name, "air");
  for (const p of ORES) assert.equal(death(p)?.name, "air");
  assert.equal(PUT_BACK.length, 48);
  // At the vein's line: the ores gone, the four cells dug after it there again.
  const v = readOf(vein);
  for (const p of ORES) assert.equal(v(p)?.name, "air");
  for (const p of AFTER_THE_VEIN) assert.equal(v(p)?.name, "stone", `${p}`);
});

test("holeLookStand on z12b-s8's place (13b): the east shaft over the cave looks from its own cells, the west shaft from its foot", () => {
  const read = readOf(vein);
  for (const x of [4856, 4857, 4858]) {
    assert.deepEqual(holeLookStand({ x, y: 17, z: 17946 }, read), { at: { x, y: 17, z: 17946 }, foot: false }, `east ${x}`);
  }
  // The vein's own cells at the shaft's height (lookFromUnder takes them as the shaft's: dug by the call), over the cave too.
  for (const p of ORES.filter((o) => o.y === 17)) assert.deepEqual(holeLookStand(p, read), { at: { x: p.x, y: p.y, z: p.z }, foot: false }, `${p}`);
  for (const x of [4851, 4852, 4853, 4854]) assert.equal(holeLookStand({ x, y: 17, z: 17946 }, read)?.foot, true, `west ${x}`);
});

/** A bot in the place with the body's walk (setupNavigation), the run's blocks carried. */
function plannerBot(f: SiteFixture, at: { x: number; y: number; z: number }): Bot {
  const w = siteWorld(f, (_x, y) => (y < 0 ? "minecraft:deepslate" : "minecraft:stone"), 1);
  const bot = siteBot(w, new Vec3(at.x, at.y, at.z)) as unknown as Record<string, unknown> & { registry: Bot["registry"]; entity: Record<string, unknown> };
  Object.assign(bot.entity, { onGround: true, velocity: new Vec3(0, 0, 0), height: 1.8, width: 0.6 });
  const items = ([["cobblestone", 64], ["dirt", 27], ["stone_pickaxe", 1]] as Array<[string, number]>).map(([n, c]) => ({ name: n, count: c, type: bot.registry.itemsByName[n].id }));
  const quiet = (): undefined => undefined;
  Object.assign(bot, {
    entities: {}, health: 20, food: 20, heldItem: null, controlState: {}, setControlState: quiet, clearControlStates: quiet, getMaxListeners: () => 20, setMaxListeners: quiet,
    removeListener: quiet, once: quiet, prependListener: quiet, addListener: quiet, emit: quiet, inventory: { slots: [], items: () => items }, _client: { on: quiet, write: quiet }, time: { timeOfDay: 6000 }
  });
  (bot.world as unknown as { raycast: () => null }).raycast = () => null;
  bot.loadPlugin = (plugin: (b: unknown) => void) => plugin(bot);
  setupNavigation(bot as unknown as Bot);
  return bot as unknown as Bot;
}

type Move = { x: number; y: number; z: number; toBreak: Vec3Like[]; toPlace: Array<Vec3Like & { dx?: number; dy?: number; dz?: number }> };
function plan(bot: Bot, goal: goals.Goal): { status: string; path: Move[] } {
  const pf = bot.pathfinder as unknown as { movements: unknown; getPathFromTo: (m: unknown, p: Vec3, g: unknown, o: { timeout: number }) => Generator<{ result: { status: string; path: Move[] } }> };
  const gen = pf.getPathFromTo(pf.movements, bot.entity.position, goal, { timeout: 10000 });
  let r = gen.next().value.result;
  while (r.status === "partial") r = gen.next().value.result;
  return r;
}

test("the plugin's ways from where the bot stood at the vein's end (13b): to the old stand a row of the shaft's floor dug over the cave, to the new one nothing under the feet", () => {
  const read = readOf(vein);
  const overOpen = (b: Vec3Like): boolean => b.y === 16 && /air/.test(read({ x: b.x, y: 15, z: b.z })?.name ?? "");
  // The line's stand for the hole over the shaft's third cell (the fall record's path ended there): its foot.
  const bot = plannerBot(vein, { x: 4857.5, y: 17, z: 17946.5 });
  const old = plan(bot, new goals.GoalBlock(4858, 16, 17946));
  assert.equal(old.status, "success");
  const dug = old.path.flatMap((m) => m.toBreak);
  assert.ok(dug.some(overOpen), `a floor cell over the cave dug: ${JSON.stringify(dug)}`);
  assert.ok(dug.some((b) => b.x === FLOOR.x && b.y === FLOOR.y && b.z === FLOOR.z), `the cell the bot stood on dug: ${JSON.stringify(dug)}`);
  assert.ok(old.path.some((m) => m.toPlace.some((q) => q.y + (q.dy ?? 0) === 15)), "blocks set into the cave's top under them");
  // The new stand: the shaft's cell.
  const bot2 = plannerBot(vein, { x: 4857.5, y: 17, z: 17946.5 });
  const now = plan(bot2, new goals.GoalBlock(4858, 17, 17946));
  assert.equal(now.status, "success");
  assert.ok(now.path.every((m) => m.toBreak.every((b) => b.y >= 17) && m.toPlace.length === 0), JSON.stringify(now.path));
});
