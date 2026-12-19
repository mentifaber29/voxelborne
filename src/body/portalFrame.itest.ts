// Server test of frame1 (portalFrame.ts): a Nether portal's frame is not dug. benny1's run 18 (2026-12-08) stood under
// its portal, mc.pillar(22) dug the frame's bottom row over its head (the cap, 12p) and the portal was gone for good.
// In the sky arena, a frame as the game builds one (the inside 2 by 3, obsidian all round), its bottom row 3 over the floor:
// - the run's case: the bot under the bottom row, mc.pillar(5) with a diamond pickaxe. With the rule the pillar stops
//   under the frame and says why, the frame whole and the portal lit; with the knob off (the line before) the block is
//   dug and the portal out.
// - a frame that is out but whole: mc.mine of a side block refused, bot.dig of the bottom row refused by the hook under
//   every dig, the pathfinder's rule forbids both; a corner is dug as any obsidian, and with a block of the top row gone
//   (no frame any more) the side block is dug as before.
// Needs a running server (npm run test:file -- src/body/portalFrame.itest.ts).
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { mine } from "./blocks";
import { ActionError } from "./errors";
import { portalFrameKnobs } from "./portalFrame";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("FrameBot");
});

beforeEach(async () => {
  portalFrameKnobs.keep = true;
  await arena.reset();
});

after(async () => {
  portalFrameKnobs.keep = true;
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The frame's cells: the plane 4 south of the origin, along x; the inside x 0 and 1, 4 to 6 over the floor's top. */
const cell = (a: number, up: number): Vec3Like => arena.at(a, 4 + up, 4);

/** The frame built, lit or out. */
async function buildFrame(lit: boolean): Promise<void> {
  await h.fill(cell(-1, -1), cell(2, 3), "obsidian");
  await h.fill(cell(0, 0), cell(1, 2), lit ? "nether_portal[axis=x]" : "air");
  await eventually(() => h.nameAt(cell(0, -1)) === "obsidian" && h.nameAt(cell(1, 3)) === "obsidian" && h.nameAt(cell(0, 0)) === (lit ? "nether_portal" : "air"), "the frame at the client");
}

async function standAt(x: number, z: number): Promise<void> {
  const o = arena.origin;
  await arena.cmd(`execute in minecraft:overworld run tp {bot} ${o.x + x + 0.5} ${o.y} ${o.z + z + 0.5}`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - (o.x + x + 0.5)) < 0.2 && Math.abs(arena.bot.entity.position.z - (o.z + z + 0.5)) < 0.2, `the bot at ${x}, ${z}`);
}

async function expectRefused(promise: Promise<unknown>, pattern: RegExp): Promise<void> {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof ActionError, `expected an ActionError, got ${String(error)}`);
    assert.equal(error.code, "cannot_dig", error.message);
    assert.match(error.message, pattern);
    return;
  }
  assert.fail("expected cannot_dig");
}

for (const keep of [true, false]) {
  test(`the run's case, the rule ${keep ? "on" : "off (the line before)"}: mc.pillar under a lit portal's bottom row`, async () => {
    portalFrameKnobs.keep = keep;
    await buildFrame(true);
    await standAt(0, 4);
    await h.give("diamond_pickaxe");
    await h.give("cobblestone", 8);
    const r = await arena.body.runProgram("return await mc.pillar(5);", { timeoutMs: 90000 });
    const said = `${r.status}: ${r.error?.message ?? JSON.stringify(r.value ?? null)}`;
    if (keep) {
      assert.equal(r.status, "error", said);
      assert.match(r.error?.message ?? "", /a block above the head stops the pillar after 1: obsidian at \(.+\): not dug \(obsidian at \(.+\) is a block of the Nether portal whose inside begins at/);
      assert.equal(h.nameAt(cell(0, -1)), "obsidian", "the bottom row whole");
      assert.equal(h.nameAt(cell(0, 0)), "nether_portal", "the portal lit");
      assert.equal(h.nameAt(cell(1, 2)), "nether_portal", "the portal lit");
    } else {
      assert.notEqual(h.nameAt(cell(0, -1)), "obsidian", `the line before digs the frame (${said})`);
      assert.notEqual(h.nameAt(cell(1, 2)), "nether_portal", "and the portal is out");
    }
    assert.ok(arena.bot.health > 0, "alive");
    assert.equal(arena.bot.game.dimension, "overworld", "still in the overworld");
  });
}

test("a frame that is out but whole: mine, the dig under every caller and the pathfinder's rule keep it; a corner and a ring with a gap are dug", async () => {
  await buildFrame(false);
  await h.give("diamond_pickaxe");
  const ctx = arena.body.context();
  const side = cell(-1, 0);
  const bottom = cell(0, -1);
  const corner = cell(-1, -1);
  await expectRefused(mine(ctx, side), /is a block of the Nether portal's frame \(out, whole: flint and steel light it\) whose inside begins at/);
  const vec = (c: Vec3Like): Vec3 => new Vec3(c.x, c.y, c.z);
  const bottomBlock = arena.bot.blockAt(vec(bottom));
  assert.ok(bottomBlock, "the bottom row loaded");
  await expectRefused(arena.bot.dig(bottomBlock), /a frame is never dug/);
  const rules = (arena.bot.pathfinder.movements as unknown as { exclusionAreasBreak: Array<(b: unknown) => number> }).exclusionAreasBreak;
  const forbidden = (c: Vec3Like): boolean => rules.some((rule) => rule(arena.bot.blockAt(vec(c))) >= 100);
  assert.ok(forbidden(side) && forbidden(bottom), "the pathfinder plans no dig of the frame");
  assert.ok(!forbidden(corner), "a corner is the pathfinder's to dig");
  // A corner is no part of a frame: dug as any obsidian, and the frame is whole without it.
  await mine(ctx, corner, { pickUp: false });
  assert.notEqual(h.nameAt(corner), "obsidian", "the corner dug");
  await expectRefused(mine(ctx, side), /a frame is never dug/);
  assert.equal(h.nameAt(side), "obsidian");
  // A ring with a gap is no frame: its obsidian is dug as before.
  await h.setBlock(cell(1, 3), "air");
  await mine(ctx, side, { pickUp: false });
  assert.notEqual(h.nameAt(side), "obsidian", "the side block of a ring with a gap dug");
});
