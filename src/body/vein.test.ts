// The whole ore vein (6c): which block comes next (in sight, never through rock; in reach or one step
// away), what is left alone, and the driver's caps, in a world built in memory with the game's block states.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { ActionError } from "./errors";
import { eyesAt } from "./vanilla";
import { COAL_LOW, COAL_ORES, GOLD_ORES, coalCarried, coalInReach, mineVein, nextVeinBlock, oreInReach, veinKind, veinLookSpot, veinRefusal, type VeinBot } from "./vein";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const registry = require("minecraft-data")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */

type SyncWorld = { setColumn: (x: number, z: number, c: unknown) => void; setBlockStateId: (p: Vec3, id: number) => void; getBlock: (p: Vec3) => { name: string } };

function put(w: SyncWorld, p: Vec3, name: string): void {
  w.setBlockStateId(p, BlockFor.fromProperties(name, {}, 0).stateId);
}

/**
 * The bot at (0.5, 64, 0.5) on a stone floor (eyes 65.62), facing a wall of stone from x 2 to 7
 * (y 64 to 68, z -3 to 3). The vein runs into the wall at head height: A (2, 65, 0) on its face, then
 * B, G, H, I behind it at x 3 to 6, C over B; D (4, 66, 1) touches C and G only at their edges, all its
 * faces covered; K (4, 66, -1) likewise, but with a pocket of air on its far side; E (6, 67, 0) is iron
 * two blocks off the vein.
 */
function wallWorld(): { w: SyncWorld; bot: VeinBot & { entity: { position: Vec3 } } } {
  const w = new WorldFor(null).sync as SyncWorld;
  for (let cx = -2; cx < 2; cx++) for (let cz = -2; cz < 2; cz++) w.setColumn(cx, cz, new ChunkFor({ minY: -64, worldHeight: 384 }));
  for (let x = -10; x < 10; x++) for (let z = -10; z < 10; z++) put(w, new Vec3(x, 63, z), "stone");
  for (let x = 2; x <= 7; x++) for (let y = 64; y <= 68; y++) for (let z = -3; z <= 3; z++) put(w, new Vec3(x, y, z), "stone");
  for (const [x, y, z] of [[2, 65, 0], [3, 65, 0], [3, 66, 0], [4, 65, 0], [5, 65, 0], [6, 65, 0], [4, 66, 1], [4, 66, -1], [6, 67, 0]]) put(w, new Vec3(x, y, z), "iron_ore");
  put(w, new Vec3(4, 66, -2), "cave_air");
  const bot = { world: w, registry, entity: { position: new Vec3(0.5, 64, 0.5) }, blockAt: (p: Vec3) => w.getBlock(p) } as unknown as VeinBot & { entity: { position: Vec3 } };
  return { w, bot };
}

const A = new Vec3(2, 65, 0);
const eye = (bot: { entity: { position: Vec3 } }): Vec3 => bot.entity.position.offset(0, 1.62, 0);
const k = (p: Vec3): string => `${p.x},${p.y},${p.z}`;

test("veinKind: the ores and their deepslate forms are one kind; the Nether's two; stone and logs are none", () => {
  assert.equal(veinKind("iron_ore"), "iron");
  assert.equal(veinKind("deepslate_iron_ore"), "iron");
  assert.equal(veinKind("deepslate_diamond_ore"), "diamond");
  assert.equal(veinKind("nether_gold_ore"), "nether_gold");
  assert.equal(veinKind("nether_quartz_ore"), "quartz");
  assert.notEqual(veinKind("gold_ore"), veinKind("nether_gold_ore"));
  assert.equal(veinKind("stone"), null);
  assert.equal(veinKind("oak_log"), null);
  assert.equal(veinKind("ancient_debris"), null);
});

test("nextVeinBlock: what the dig exposes comes next, nearest first; an ore next to the vein with every face covered never, nor one whose open face the eyes cannot see", () => {
  const { w, bot } = wallWorld();
  put(w, A, "air");
  const dug = [A];
  const order: string[] = [];
  for (let i = 0; i < 10; i++) {
    const pick = nextVeinBlock(bot, "iron", dug, new Set(), eye(bot));
    if (!pick) break;
    order.push(`${k(pick.cell)}${pick.fromHere ? "" : " step"}`);
    put(w, pick.cell, "air");
    dug.push(pick.cell);
  }
  // B behind A first, then C over B (3.1 from the eyes) before G behind B (4.0), then H; I at x 6 is
  // 5.5 from the eyes: beyond reach, within one step.
  assert.deepEqual(order, ["3,65,0", "3,66,0", "4,65,0", "5,65,0", "6,65,0 step"]);
  assert.equal(w.getBlock(new Vec3(4, 66, 1)).name, "iron_ore", "D, its faces all covered, stays");
  assert.equal(w.getBlock(new Vec3(4, 66, -1)).name, "iron_ore", "K, open only on its far side, stays");
  assert.equal(w.getBlock(new Vec3(6, 67, 0)).name, "iron_ore", "E, off the vein, stays");
});

test("nextVeinBlock: nothing through rock; out of reach beyond one step is not taken but counted as further off", () => {
  const { w, bot } = wallWorld();
  // Only A dug: B behind it is in sight through its hole; C over B and G behind B are not (rock and B
  // cover their faces), so with B left nothing more is.
  put(w, A, "air");
  assert.deepEqual(nextVeinBlock(bot, "iron", [A], new Set(), eye(bot))?.cell, new Vec3(3, 65, 0));
  assert.equal(nextVeinBlock(bot, "iron", [A], new Set(["3,65,0"]), eye(bot)), null);
  // From 5 blocks further back B is in sight through A's hole, but 7.5 from the eyes: not taken, counted.
  bot.entity.position = new Vec3(-4.5, 64, 0.5);
  const far = { n: 0 };
  assert.equal(nextVeinBlock(bot, "iron", [A], new Set(), eye(bot), undefined, far), null);
  assert.equal(far.n, 1);
});

test("veinRefusal: lava or water at a block, gravel over it, a stalactite under it", () => {
  const { w, bot } = wallWorld();
  const B = new Vec3(3, 65, 0);
  assert.equal(veinRefusal(bot, B), null);
  put(w, new Vec3(3, 65, 1), "lava");
  assert.match(veinRefusal(bot, B) ?? "", /lava/);
  put(w, new Vec3(3, 65, 1), "water");
  assert.match(veinRefusal(bot, B) ?? "", /water/);
  put(w, new Vec3(3, 65, 1), "stone");
  put(w, new Vec3(3, 66, 0), "gravel");
  assert.match(veinRefusal(bot, B) ?? "", /gravel over it/);
  put(w, new Vec3(3, 66, 0), "stone");
  put(w, new Vec3(3, 64, 0), "pointed_dripstone");
  assert.match(veinRefusal(bot, B) ?? "", /dripstone/);
});

/** A driver whose digs set air (and stand the bot at a step when a block is out of reach). */
function deps(w: SyncWorld, bot: VeinBot & { entity: { position: Vec3 } }, extra: { now?: () => number; free?: () => number; failAt?: (cell: Vec3) => ActionError | null } = {}) {
  const digs: string[] = [];
  return {
    digs,
    d: {
      bot,
      dig: async (cell: Vec3) => {
        const fail = extra.failAt?.(cell);
        if (fail) throw fail;
        const name = w.getBlock(cell).name as string;
        put(w, cell, "air");
        digs.push(k(cell));
        return { name };
      },
      stepTo: async (cell: Vec3) => {
        bot.entity.position = cell.offset(0.5, 0, 0.5);
        return true;
      },
      checkAborted: () => undefined,
      freeSlots: extra.free ?? (() => 20),
      eyes: () => eye(bot),
      ...(extra.now ? { now: extra.now } : {})
    }
  };
}

test("mineVein: the whole vein in sight, D and K and E left in the rock; it ends when no more is in sight", async () => {
  const { w, bot } = wallWorld();
  put(w, A, "air");
  const { d, digs } = deps(w, bot);
  const r = await mineVein(A, "iron", d);
  assert.deepEqual(digs, ["3,65,0", "3,66,0", "4,65,0", "5,65,0", "6,65,0"]);
  assert.equal(r.mined, 5);
  assert.deepEqual(r.blocks, { iron_ore: 5 });
  assert.match(r.stoppedBecause, /no more of it/);
  for (const p of [new Vec3(4, 66, 1), new Vec3(4, 66, -1), new Vec3(6, 67, 0)]) assert.equal(w.getBlock(p).name, "iron_ore");
});

test("mineVein: a deepslate block in the vein is the same kind; blocks that lava touches are left and named", async () => {
  const { w, bot } = wallWorld();
  put(w, A, "air");
  put(w, new Vec3(4, 65, 0), "deepslate_iron_ore");
  put(w, new Vec3(3, 67, 0), "lava");
  const { d, digs } = deps(w, bot);
  const r = await mineVein(A, "iron", d);
  assert.deepEqual(r.blocks, { iron_ore: 3, deepslate_iron_ore: 1 });
  assert.ok(!digs.includes("3,66,0"), "C, lava over it, not dug");
  assert.deepEqual(r.left, { "lava touches it": 1 });
});

test("mineVein: the caps in blocks and time, a full inventory, a missing tool; an abort goes through", async () => {
  // A row of 20 iron at head height, each exposed by the one before.
  const row = () => {
    const { w, bot } = wallWorld();
    for (let x = 2; x <= 7; x++) for (let y = 64; y <= 68; y++) for (let z = -3; z <= 3; z++) put(w, new Vec3(x, y, z), "air");
    for (let x = 2; x < 22; x++) {
      for (let y = 64; y <= 67; y++) for (let z = -1; z <= 1; z++) put(w, new Vec3(x, y, z), "stone");
      put(w, new Vec3(x, 65, 0), "iron_ore");
    }
    put(w, A, "air");
    return { w, bot };
  };
  {
    const { w, bot } = row();
    const { d } = deps(w, bot);
    const r = await mineVein(A, "iron", d, { blocks: 4 });
    assert.equal(r.mined, 4);
    assert.match(r.stoppedBecause, /cap of 4/);
  }
  {
    const { w, bot } = row();
    let t = 0;
    const { d } = deps(w, bot, { now: () => (t += 10_000) });
    const r = await mineVein(A, "iron", d, { ms: 35_000 });
    assert.ok(r.mined >= 1 && r.mined <= 3, `mined ${r.mined}`);
    assert.match(r.stoppedBecause, /time/);
  }
  {
    const { w, bot } = row();
    let free = 2;
    const { d } = deps(w, bot, { free: () => free-- });
    const r = await mineVein(A, "iron", d);
    assert.equal(r.mined, 2);
    assert.match(r.stoppedBecause, /inventory is full/);
  }
  {
    const { w, bot } = row();
    const { d } = deps(w, bot, { failAt: (c) => (c.x === 4 ? new ActionError("missing_tool", "iron_ore drops nothing without a tool") : null) });
    const r = await mineVein(A, "iron", d);
    assert.equal(r.mined, 1);
    assert.match(r.stoppedBecause, /no tool/);
  }
  {
    const { w, bot } = row();
    const { d } = deps(w, bot, { failAt: (c) => (c.x === 4 ? new ActionError("aborted", "stopped: reflex flee") : null) });
    await assert.rejects(mineVein(A, "iron", d), (e: unknown) => e instanceof ActionError && e.code === "aborted");
  }
  {
    // Three failed digs in a row end it; a failed one is left, the next tried.
    const { w, bot } = row();
    put(w, new Vec3(2, 66, 0), "iron_ore");
    put(w, new Vec3(2, 64, 0), "iron_ore");
    const { d } = deps(w, bot, { failAt: (c) => (c.x <= 3 ? new ActionError("cannot_dig", "in the way") : null) });
    const r = await mineVein(A, "iron", d);
    assert.equal(r.mined, 0);
    assert.match(r.stoppedBecause, /3 digs in a row failed/);
    assert.deepEqual(r.left, { cannot_dig: 3 });
  }
});

test("veinLookSpot: a step into the space the vein opened at the feet, with ground under it; none into a hole over a drop or beside lava", () => {
  const { w, bot } = wallWorld();
  // The vein at the feet: (2, 64, 0) and (2, 65, 0) dug, a doorway into the wall.
  const feetCell = new Vec3(2, 64, 0);
  put(w, feetCell, "air");
  put(w, A, "air");
  bot.entity.position = new Vec3(1.5, 64, 0.5);
  assert.deepEqual(veinLookSpot(bot, [feetCell, A], new Set()), feetCell);
  assert.equal(veinLookSpot(bot, [feetCell, A], new Set([k(feetCell)])), null, "looked from already");
  put(w, new Vec3(2, 63, 0), "air");
  assert.equal(veinLookSpot(bot, [feetCell, A], new Set()), null, "no ground under it");
  put(w, new Vec3(2, 63, 0), "stone");
  put(w, new Vec3(2, 64, 1), "lava");
  assert.equal(veinLookSpot(bot, [feetCell, A], new Set()), null, "lava beside it");
  put(w, new Vec3(2, 64, 1), "stone");
  // Two or more steps off: none (the step is one).
  bot.entity.position = new Vec3(-1.5, 64, 0.5);
  assert.equal(veinLookSpot(bot, [feetCell, A], new Set()), null, "three off");
  assert.deepEqual(eyesAt(feetCell), new Vec3(2.5, 65.62, 0.5));
});

test("6o, coal along the way: the nearest coal ore in reach and in sight from the eyes, never through rock, beyond reach, by lava or skipped", () => {
  const { w, bot } = wallWorld();
  const eye = eyesAt({ x: 0, y: 64, z: 0 });
  assert.equal(coalInReach(bot, eye), null, "iron only");
  // A coal ore on the wall's face at head height (2, 65, 1): 2 blocks off, its west face seen.
  put(w, new Vec3(2, 65, 1), "coal_ore");
  assert.deepEqual(coalInReach(bot, eye)?.toArray(), [2, 65, 1]);
  // One behind it in the rock (3, 65, 1) is not seen; nor one beyond reach on the open floor (6, 64, -6).
  put(w, new Vec3(2, 65, 1), "stone");
  put(w, new Vec3(3, 65, 1), "deepslate_coal_ore");
  put(w, new Vec3(-6, 64, -6), "coal_ore");
  assert.equal(coalInReach(bot, eye), null, "behind stone, or 7 off");
  // In reach and seen, but lava beside it: left (the vein rule's refusal).
  put(w, new Vec3(-2, 64, 2), "coal_ore");
  put(w, new Vec3(-2, 64, 3), "lava");
  assert.equal(coalInReach(bot, eye), null, "lava touches it");
  put(w, new Vec3(-2, 64, 3), "stone");
  assert.deepEqual(coalInReach(bot, eye)?.toArray(), [-2, 64, 2]);
  assert.equal(coalInReach(bot, eye, new Set(["-2,64,2"])), null, "a cell a take failed at is skipped");
});

test("6o: coal and charcoal carried, the bound under which coal is taken along the way", () => {
  assert.equal(COAL_LOW, 16);
  assert.equal(coalCarried({ coal: 5, charcoal: 3, coal_block: 1 }), 8);
  assert.equal(coalCarried({}), 0);
});

test("8j: the vein at the reserve asks for room; full, it goes on while its drop still goes into the stack carried, and stops when not", async () => {
  {
    const { w, bot } = wallWorld();
    put(w, A, "air");
    let asked = 0;
    const { d, digs } = deps(w, bot, { free: () => 0 });
    const r = await mineVein(A, "iron", { ...d, makeRoom: async () => void (asked += 1), fits: () => true });
    assert.equal(digs.length, 5, "the whole vein into the raw iron's stack");
    assert.ok(asked >= 5, `room asked for at each block (${asked})`);
    assert.match(r.stoppedBecause, /no more of it/);
  }
  {
    const { w, bot } = wallWorld();
    put(w, A, "air");
    let free = 0;
    const { d, digs } = deps(w, bot, { free: () => free });
    // The room made: 3 free after it, one taken by the first block's drop.
    const r = await mineVein(A, "iron", { ...d, makeRoom: async () => void (free = 3), fits: () => false });
    assert.equal(digs.length, 5);
    assert.match(r.stoppedBecause, /no more of it/);
  }
  {
    const { w, bot } = wallWorld();
    put(w, A, "air");
    const { d, digs } = deps(w, bot, { free: () => 0 });
    const r = await mineVein(A, "iron", { ...d, makeRoom: async () => undefined, fits: () => false });
    assert.equal(digs.length, 0);
    assert.match(r.stoppedBecause, /inventory is full/);
  }
});

test("11s, gold along the way: oreInReach of the gold ores by coal's rule (in reach and sight, not by lava, not skipped); coal's own reach unchanged", () => {
  const { w, bot } = wallWorld();
  const eye = eyesAt({ x: 0, y: 64, z: 0 });
  assert.equal(oreInReach(bot, eye, GOLD_ORES), null, "iron only");
  put(w, new Vec3(2, 65, 1), "gold_ore");
  assert.deepEqual(oreInReach(bot, eye, GOLD_ORES)?.toArray(), [2, 65, 1]);
  assert.equal(coalInReach(bot, eye), null, "gold is no coal");
  assert.equal(oreInReach(bot, eye, []), null, "no ores asked: none");
  // Both asked: the nearest of either.
  put(w, new Vec3(-1, 64, 1), "coal_ore");
  assert.deepEqual(oreInReach(bot, eye, [...COAL_ORES, ...GOLD_ORES])?.toArray(), [-1, 64, 1]);
  assert.deepEqual(oreInReach(bot, eye, GOLD_ORES)?.toArray(), [2, 65, 1]);
  // Behind the rock not seen; lava touching it left; a skipped cell passed over.
  put(w, new Vec3(2, 65, 1), "stone");
  put(w, new Vec3(3, 65, 1), "deepslate_gold_ore");
  assert.equal(oreInReach(bot, eye, GOLD_ORES), null, "behind stone");
  put(w, new Vec3(-2, 64, 2), "deepslate_gold_ore");
  put(w, new Vec3(-2, 64, 3), "lava");
  assert.equal(oreInReach(bot, eye, GOLD_ORES), null, "lava touches it");
  put(w, new Vec3(-2, 64, 3), "stone");
  assert.deepEqual(oreInReach(bot, eye, GOLD_ORES)?.toArray(), [-2, 64, 2]);
  assert.equal(oreInReach(bot, eye, GOLD_ORES, new Set(["-2,64,2"])), null, "skipped");
  // Nether gold ore is the Nether's (the model's first job there): not among them.
  assert.ok(!GOLD_ORES.includes("nether_gold_ore"));
});
