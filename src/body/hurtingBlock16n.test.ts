// 16n (docs/phases/16n.md, hurtingBlock.ts): the reflex that gets the body out of a block that hurts it where it is (powder
// snow, a cactus, a sweet berry bush, a wither rose, a pointed dripstone's tip), its pure rules; z16e-s6's snowy slope as the
// death world has it (the fixture 16n-z16e-s6-slope, read offline from world.z16e-s6-death): powder snow one deep over dirt,
// the bot where it froze to death, (-4073.5, 107, -19303.5); and the cause of the walk into it (the pathfinder reads the
// block as air: not changed, the owner's word).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import {
  DAMAGE_TYPE_IDS,
  FREEZE_AT_MS,
  FREEZE_AT_TICKS,
  FREEZE_WALKING_TICKS,
  HURT_RECENT_MS,
  TICKS_TO_FREEZE,
  clearStandNear,
  freezeImmune,
  hurtingBlockCut,
  hurtingBlockKnobs,
  hurtingBlockNow,
  hurtingCellsOfBox,
  tipUnderFeet,
  type CellRead,
  type HurtRead,
  type Reader
} from "./hurtingBlock";
import { setupNavigation } from "./nav";
import { readSite } from "./testing/siteFixture";
import { siteBot, siteWorld, type SiteWorld } from "./testing/siteWorld";

/** Where it froze to death (the hurt events' place, the middle of its cell). */
const DIED = new Vec3(-4073.5, 107, -19303.5);
/** The snow block the gather's step off at 304 s went to, (-4032, -19309), and its next leg west to (-4072, -19308), "moved 43". */
const LEG_START = new Vec3(-4031.5, 131, -19308.5);
const LEG1 = { x: -4072, z: -19308 };

let slope: SiteWorld | null = null;
function world(): SiteWorld {
  slope ??= siteWorld(readSite("16n-z16e-s6-slope"), (_x, y) => (y < 98 ? "minecraft:stone" : "minecraft:air"));
  return slope;
}
const readerOfWorld = (w: SiteWorld): Reader => (x, y, z) => {
  const b = w.getBlock(new Vec3(x, y, z)) as { name: string; boundingBox: string; getProperties?: () => Record<string, unknown> } | null;
  return b ? { name: b.name, boundingBox: b.boundingBox, props: b.getProperties?.() ?? {} } : null;
};

/** A small world of cells by name (air elsewhere, stone under y 0). */
function cells(map: Record<string, CellRead>): Reader {
  return (x, y, z) => map[`${x},${y},${z}`] ?? (y < 0 ? { name: "stone", boundingBox: "block" } : { name: "air", boundingBox: "empty" });
}

afterEach(() => {
  hurtingBlockKnobs.on = true;
});

test("16n the damage types read: as the 1.21.11 registry has them (src/eval/hits.ts)", () => {
  for (const [name, id] of Object.entries(DAMAGE_TYPE_IDS)) assert.equal(DAMAGE_TYPES[id], name, name);
});

test("16n the death's stand: the box in the one powder snow cell it stood in (dirt under, air over); a corner stand's box in four", () => {
  const w = world();
  const read = readerOfWorld(w);
  assert.equal(w.getBlock(new Vec3(-4074, 106, -19304))?.name, "dirt", "the floor under it");
  assert.equal(w.getBlock(new Vec3(-4074, 108, -19304))?.name, "air", "the head's cell");
  assert.deepEqual(hurtingCellsOfBox(read, DIED), [{ x: -4074, y: 107, z: -19304, name: "powder_snow" }]);
  const corner = hurtingCellsOfBox(read, { x: -4074.0, y: 107, z: -19304.0 });
  assert.equal(corner.length, 4, JSON.stringify(corner));
  // The slope round it: powder snow at the feet's level beside it (2.5 off is powder snow too: the step off's way).
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, -1], [3, 0], [-3, 0]]) assert.equal(w.getBlock(new Vec3(-4074 + dx, 107, -19304 + dz))?.name, "powder_snow", `beside ${dx},${dz}`);
  assert.deepEqual(hurtingCellsOfBox(read, LEG_START), [], "on the snow block at the leg's start");
});

test("16n hurtingCellsOfBox: the four that hurt inside (a bush only grown past age 0, a cactus by its cell), highest first", () => {
  const read = cells({
    "0,0,0": { name: "sweet_berry_bush", props: { age: 0 } },
    "1,0,0": { name: "sweet_berry_bush", props: { age: 2 } },
    "0,1,0": { name: "powder_snow" },
    "0,0,1": { name: "wither_rose" },
    "-1,0,0": { name: "cactus", boundingBox: "block" }
  });
  // Pressed against the cactus west: the box 1/16 in its cell (its collision 1/16 in from the cell's side).
  const pressed = hurtingCellsOfBox(read, { x: -0.0625 + 0.3, y: 0, z: 0.5 });
  assert.deepEqual(pressed.map((c) => c.name), ["powder_snow", "cactus"]);
  // In the middle of the bush at age 0 with the grown one east: none of the bush at age 0, the grown one when the box reaches it.
  assert.deepEqual(hurtingCellsOfBox(read, { x: 0.5, y: 0, z: 0.5 }).map((c) => c.name), ["powder_snow"]);
  assert.deepEqual(hurtingCellsOfBox(read, { x: 0.8, y: 0, z: 0.5 }).map((c) => c.name), ["powder_snow", "sweet_berry_bush"]);
  assert.deepEqual(hurtingCellsOfBox(read, { x: 0.5, y: 0, z: 0.8 }).map((c) => c.name), ["powder_snow", "wither_rose"]);
  // The box's side exactly on the cell's edge: not in it.
  assert.deepEqual(hurtingCellsOfBox(read, { x: 1.3, y: 0, z: 0.5 }).map((c) => c.name), ["sweet_berry_bush"]);
});

test("16n tipUnderFeet: an upward pointed dripstone tip under the feet; not a downward one, not a frustum", () => {
  const tip = (dir: string, thickness: string): CellRead => ({ name: "pointed_dripstone", boundingBox: "block", props: { vertical_direction: dir, thickness } });
  assert.deepEqual(tipUnderFeet(cells({ "0,0,0": tip("up", "tip") }), { x: 0.5, y: 11 / 16, z: 0.5 }), { x: 0, y: 0, z: 0 });
  assert.equal(tipUnderFeet(cells({ "0,0,0": tip("down", "tip") }), { x: 0.5, y: 11 / 16, z: 0.5 }), null);
  assert.equal(tipUnderFeet(cells({ "0,0,0": tip("up", "frustum") }), { x: 0.5, y: 1, z: 0.5 }), null);
  // Its edge over the tip's cell from the cell beside.
  assert.deepEqual(tipUnderFeet(cells({ "1,0,0": tip("up", "tip") }), { x: 0.8, y: 11 / 16, z: 0.5 }), { x: 1, y: 0, z: 0 });
});

test("16n freezeImmune: a worn leather piece (the game's freeze_immune_wearables), not iron or nothing", () => {
  assert.equal(freezeImmune([null, null, null, "leather_boots"]), true);
  assert.equal(freezeImmune(["leather_helmet", "iron_chestplate", null, null]), true);
  assert.equal(freezeImmune(["iron_helmet", "iron_chestplate", "iron_leggings", "iron_boots"]), false);
});

const base = (o: Partial<HurtRead>): HurtRead => ({ now: 10_000, cells: [], tipUnder: false, immune: false, ticksFrozen: null, insideMs: 0, walking: false, moved: 0, hurts: [], ...o });

test("16n hurtingBlockCut, powder snow: by the frost, 20 ticks standing, 100 walking (a walk across a patch goes on); not in leather", () => {
  const powder = [{ name: "powder_snow" as const }];
  assert.equal(hurtingBlockCut(base({ cells: [], ticksFrozen: 140 })), null, "out of it (the ticks going down)");
  assert.equal(hurtingBlockCut(base({ cells: powder, immune: true, ticksFrozen: 0, insideMs: 60_000 })), null, "leather worn");
  assert.equal(hurtingBlockCut(base({ cells: powder, ticksFrozen: FREEZE_AT_TICKS - 1 })), null);
  assert.match(hurtingBlockCut(base({ cells: powder, ticksFrozen: FREEZE_AT_TICKS }))?.why ?? "", /^freezing in powder snow \(frozen 20 of 140 ticks\)$/);
  assert.equal(hurtingBlockCut(base({ cells: powder, ticksFrozen: FREEZE_WALKING_TICKS - 1, walking: true })), null, "a walk across it");
  assert.match(hurtingBlockCut(base({ cells: powder, ticksFrozen: TICKS_TO_FREEZE, walking: true }))?.why ?? "", /freeze damage every 2 s, walking/);
  assert.match(hurtingBlockCut(base({ cells: powder, insideMs: FREEZE_AT_MS }))?.why ?? "", /^in powder snow 1\.0 s: freezing$/, "no ticks read: the watch");
  assert.equal(hurtingBlockCut(base({ cells: powder, insideMs: FREEZE_AT_MS, walking: true })), null);
});

test("16n hurtingBlockCut, cactus, bush, rose: by their own hurt, once standing, twice in 2 s walking stuck; the tip by a fall onto it", () => {
  const hurt = (type: string, ago: number) => ({ t: 10_000 - ago, type });
  assert.equal(hurtingBlockCut(base({ cells: [{ name: "cactus" }] })), null, "against a cactus, no hurt yet");
  assert.equal(hurtingBlockCut(base({ cells: [{ name: "cactus" }], hurts: [hurt("cactus", 200)] }))?.block, "cactus");
  assert.equal(hurtingBlockCut(base({ cells: [{ name: "cactus" }], hurts: [hurt("cactus", HURT_RECENT_MS + 100)] })), null, "an old hurt");
  // 16n's walk rule for the cactus (17d's first prick off: hurtingBlockKnobs.cactusFirst; heal17d.test.ts has it on).
  const first = hurtingBlockKnobs.cactusFirst;
  hurtingBlockKnobs.cactusFirst = false;
  try {
    assert.equal(hurtingBlockCut(base({ cells: [{ name: "cactus" }], hurts: [hurt("cactus", 200)], walking: true })), null, "a walk brushing past");
  } finally {
    hurtingBlockKnobs.cactusFirst = first;
  }
  assert.equal(hurtingBlockCut(base({ cells: [{ name: "sweet_berry_bush" }], hurts: [hurt("sweet_berry_bush", 100), hurt("sweet_berry_bush", 600)], walking: true, moved: 0.6 }))?.block, "sweet_berry_bush", "a walk stuck in a bush");
  assert.equal(hurtingBlockCut(base({ cells: [{ name: "sweet_berry_bush" }], hurts: [hurt("sweet_berry_bush", 100), hurt("sweet_berry_bush", 600)], walking: true, moved: 3 })), null, "a walk through a patch");
  assert.equal(hurtingBlockCut(base({ cells: [{ name: "sweet_berry_bush" }], hurts: [hurt("cactus", 100)] })), null, "another block's hurt");
  assert.equal(hurtingBlockCut(base({ cells: [{ name: "wither_rose" }], hurts: [hurt("wither", 300)] }))?.block, "wither_rose");
  assert.equal(hurtingBlockCut(base({ tipUnder: true })), null, "standing on a tip does not hurt");
  assert.equal(hurtingBlockCut(base({ tipUnder: true, hurts: [hurt("stalagmite", 300)] }))?.block, "pointed_dripstone");
  assert.equal(hurtingBlockCut(base({ tipUnder: false, hurts: [hurt("stalagmite", 300)] })), null, "off the tip already");
  assert.equal(hurtingBlockCut(base({ hurts: [hurt("falling_stalactite", 100)] })), null, "a falling stalactite: nothing to get out of");
});

test("16n clearStandNear: the nearest stand clear of every hurting block (a little wider than the box), on a full floor, with room", () => {
  // A cactus east of the bot at (1, 0, 0) on sand; the bot pressed against it: the stand west (-1), not beside the cactus.
  const read = cells({ "1,0,0": { name: "cactus", boundingBox: "block" }, "1,-1,0": { name: "sand", boundingBox: "block" } });
  const stand = clearStandNear(read, { x: 0.7375, y: 0, z: 0.5 });
  assert.ok(stand, "a stand");
  const box = { x: stand!.x + 0.5, z: stand!.z + 0.5 };
  assert.ok(Math.abs(box.x - 1.5) >= 0.3 + 0.5 + 0.1 || Math.abs(box.z - 0.5) >= 0.3 + 0.5 + 0.1, `clear of the cactus: ${stand}`);
  assert.equal(stand!.y, 0);
  // On a field of dripstone tips with one flat cell: that cell.
  const tips: Record<string, CellRead> = {};
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) if (!(x === 2 && z === 2)) tips[`${x},0,${z}`] = { name: "pointed_dripstone", boundingBox: "block", props: { vertical_direction: "up", thickness: "tip" } };
  for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) if (Math.max(Math.abs(x), Math.abs(z)) > 2) tips[`${x},0,${z}`] = { name: "stone", boundingBox: "block" };
  const off = clearStandNear(cells(tips), { x: 0.5, y: 11 / 16, z: 0.5 });
  assert.ok(off === null || Math.max(Math.abs(off.x), Math.abs(off.z)) >= 2, `off the tips: ${off}`);
  // In a pit of powder snow with none clear within 2: none.
  const pit: Record<string, CellRead> = {};
  for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) for (let y = 0; y <= 1; y++) pit[`${x},${y},${z}`] = { name: "powder_snow" };
  assert.equal(clearStandNear(cells(pit), { x: 0.5, y: 0, z: 0.5 }), null);
});

/** A bot of the reflexes' read: the slope's blocks, armour, the server's frozen ticks (entity data 7), not walking. */
function readBot(at: Vec3, ticksFrozen: number | null, armour: Array<string | null> = [null, null, null, null]): Bot {
  const w = world();
  const slots: Array<{ name: string } | null> = new Array(46).fill(null);
  armour.forEach((name, i) => (slots[5 + i] = name ? { name } : null));
  const metadata: unknown[] = [];
  if (ticksFrozen !== null) metadata[7] = ticksFrozen;
  return {
    registry: siteBot(w, at).registry,
    entity: { id: 1, position: at, width: 0.6, height: 1.8, metadata, onGround: true },
    blockAt: (p: Vec3) => w.getBlock(p),
    inventory: { slots },
    controlState: {},
    // (no damage_event source: the hurts read none)
    pathfinder: { isMoving: () => false }
  } as unknown as Bot;
}

test("16n hurtingBlockNow: the reflexes' read on the death's stand (the server's frozen ticks, else the watch); none with the knob off", async () => {
  assert.match(hurtingBlockNow(readBot(DIED, 140))?.why ?? "", /freeze damage every 2 s/, "the run's state at 320 s");
  assert.equal(hurtingBlockNow(readBot(DIED, 140, [null, null, null, "leather_boots"])), null, "in leather boots");
  assert.equal(hurtingBlockNow(readBot(LEG_START, 140)), null, "out of it on the snow block");
  const bot = readBot(DIED, null);
  assert.equal(hurtingBlockNow(bot), null, "just in");
  await new Promise((r) => setTimeout(r, FREEZE_AT_MS + 50));
  assert.match(hurtingBlockNow(bot)?.why ?? "", /^in powder snow 1\.\d s: freezing$/);
  hurtingBlockKnobs.on = false;
  assert.equal(hurtingBlockNow(readBot(DIED, 140)), null, "the line: no read");
});

/** A bot on the slope with the body's walk (setupNavigation: the pathfinder, its moves and the body's rules), the run's kit. */
function plannerBot(at: Vec3): Bot {
  const bot = siteBot(world(), at) as unknown as Record<string, unknown> & { registry: Bot["registry"]; entity: Record<string, unknown> };
  Object.assign(bot.entity, { onGround: true, velocity: new Vec3(0, 0, 0), height: 1.8, width: 0.6, effects: {} });
  const items = [["wooden_pickaxe", 1], ["wooden_sword", 1], ["crafting_table", 1], ["spruce_planks", 5]].map(([n, c]) => ({ name: n, count: c, type: bot.registry.itemsByName[n as string].id }));
  const quiet = (): undefined => undefined;
  Object.assign(bot, {
    entities: {}, health: 20, food: 18, heldItem: null, controlState: {}, setControlState: quiet, clearControlStates: quiet, getMaxListeners: () => 20, setMaxListeners: quiet,
    removeListener: quiet, once: quiet, prependListener: quiet, addListener: quiet, emit: quiet, inventory: { slots: [], items: () => items }, _client: { on: quiet, write: quiet }
  });
  (bot.world as unknown as { raycast: () => null }).raycast = () => null;
  bot.loadPlugin = (plugin: (b: unknown) => void) => plugin(bot);
  setupNavigation(bot as unknown as Bot);
  return bot as unknown as Bot;
}

test("16n the cause of the walk into it: the gather's leg down the slope plans through the powder snow (air to the plugin; not changed)", (t) => {
  const bot = plannerBot(LEG_START);
  const pf = bot.pathfinder as unknown as { movements: unknown; getPathFromTo: (m: unknown, p: Vec3, g: unknown, o: { timeout: number }) => Generator<{ result: { status: string; path: Array<{ x: number; y: number; z: number; toBreak: unknown[] }> } }> };
  const gen = pf.getPathFromTo(pf.movements, bot.entity.position, new goals.GoalNearXZ(LEG1.x, LEG1.z, 2), { timeout: 10000 });
  type Way = { status: string; path: Array<{ x: number; y: number; z: number; toBreak: unknown[] }> };
  let r: Way = gen.next().value.result;
  while (r.status === "partial") r = gen.next().value.result;
  assert.equal(r.status, "success");
  const w = world();
  const into = r.path.filter((n) => [0, 1].some((dy) => w.getBlock(new Vec3(Math.floor(n.x), Math.floor(n.y) + dy, Math.floor(n.z)))?.name === "powder_snow")).length;
  t.diagnostic(`leg 1: ${r.path.length} nodes, ${into} with the body's cells in powder snow, ${r.path.reduce((n, p) => n + p.toBreak.length, 0)} cells dug`);
  assert.ok(into >= 10, `${into} nodes in powder snow`);
});
