// w17: a walk breaks no glass, and a settlement's building is a closed box (keepClear.ts guardedAt), on a server.
// A wall across the arena: of glass with two planks in it, the walk digs the planks and leaves every pane; named as
// a building, nothing of it is dug by a walk or by a program's mc.mine, and mc.place sets nothing in it.
//   npx tsx tools/coordinator/lockrun.ts <server> guard -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/builtGuard.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { keepClear } from "./keepClear";
import { tidyBuildSite } from "./placed";
import { GATHER_MARGIN, siteRulesKnobs } from "./siteRules";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const WALL_Z = 3;

before(async () => {
  // chk3: CHK3_SITE_ARM=line measures site1's line (the gathering margin for every task; siteRules.ts gatherBuildingOnly off).
  siteRulesKnobs.gatherBuildingOnly = process.env.CHK3_SITE_ARM !== "line";
  arena = await openArena("GuardBot");
});
after(async () => {
  keepClear("plan_itest", []);
  siteRulesKnobs.gatherBuildingOnly = true;
  if (arena) tidyBuildSite(arena.bot, false);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});
beforeEach(async () => {
  keepClear("plan_itest", []);
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

async function wall(block: string): Promise<void> {
  await h.fill(arena.at(-12, 0, WALL_Z), arena.at(12, 8, WALL_Z), block);
  await sleep(500);
}

function count(name: string): number {
  let n = 0;
  for (let dx = -12; dx <= 12; dx++) for (let dy = 0; dy <= 8; dy++) if (h.nameAt(arena.at(dx, dy, WALL_Z)) === name) n += 1;
  return n;
}

const walkOver = (): Promise<{ status: string; value?: unknown }> => {
  const goal = arena.at(0, 0, WALL_Z + 5);
  return arena.body.runProgram(`try { return await mc.goTo({ x: ${goal.x}, y: ${goal.y}, z: ${goal.z} }, { range: 1, timeoutMs: 30000 }); } catch (e) { return "error: " + e.message; }`, { timeoutMs: 40_000 });
};

test("a wall of glass with two planks in it: the walk digs the planks and breaks no glass", async (t) => {
  await wall("glass");
  await h.setBlock(arena.at(4, 0, WALL_Z), "oak_planks");
  await h.setBlock(arena.at(4, 1, WALL_Z), "oak_planks");
  await h.give("iron_axe", 1);
  const glass = count("glass");
  const out = await walkOver();
  const z = arena.bot.entity.position.z;
  t.diagnostic(`${JSON.stringify(out.value).slice(0, 160)}; glass ${glass} -> ${count("glass")}; planks left ${count("oak_planks")}; z ${z.toFixed(1)}`);
  assert.equal(count("glass"), glass, "every pane stands");
  assert.ok(z > arena.at(0, 0, WALL_Z).z + 1, "on the far side, through where the planks were");
});

test("a building's wall: no walk digs through it, mc.mine refuses a block of it, mc.place sets none in it", async (t) => {
  await wall("oak_planks");
  const lo = arena.at(-12, 0, WALL_Z);
  const hi = arena.at(12, 8, WALL_Z);
  keepClear("plan_itest", [{ name: "town-hall", min: { x: lo.x, z: lo.z }, max: { x: hi.x, z: hi.z }, guard: { minY: lo.y, maxY: hi.y } }]);
  await h.give("iron_axe", 1);
  await h.give("dirt", 4);
  const planks = count("oak_planks");
  const out = await walkOver();
  const cell = arena.at(0, 1, WALL_Z);
  const mined = await arena.body.runProgram(`try { await mc.mine({ x: ${cell.x}, y: ${cell.y}, z: ${cell.z} }); return "mined"; } catch (e) { return e.code + ": " + e.message; }`, { timeoutMs: 20_000 });
  const gap = arena.at(0, 0, WALL_Z);
  await h.setBlock(gap, "air");
  const placed = await arena.body.runProgram(`try { await mc.place("dirt", { x: ${gap.x}, y: ${gap.y}, z: ${gap.z} }); return "placed"; } catch (e) { return e.code + ": " + e.message; }`, { timeoutMs: 20_000 });
  t.diagnostic(`walk: ${JSON.stringify(out.value).slice(0, 140)}; mine: ${String(mined.value).slice(0, 160)}; place: ${String(placed.value).slice(0, 120)}; planks ${planks} -> ${count("oak_planks")}`);
  assert.equal(count("oak_planks"), planks - 1, "no plank dug (the one the test took out aside)");
  assert.ok(arena.bot.entity.position.z < lo.z, "the walk did not get through the wall");
  assert.match(String(mined.value), /^cannot_dig: .*is in the building town-hall of the settlement/);
  assert.match(String(placed.value), /^cannot_place: .*is in the building town-hall of the settlement/);
  assert.equal(h.nameAt(gap), "air");
});

// w23 (the owner, 2026-11-30: "the roads are all gone again"): a road's gravel is the road. The agents paved the
// village's next road with the last one: mc.collect("gravel") takes the nearest gravel in sight.
test("a road of gravel and a bank of gravel farther off: mc.collect takes the bank's, mc.mine refuses a cell of the road, and the road lies as it lay", async (t) => {
  // The road: three wide, nine long, right before the bot; the bank: a heap eight blocks farther.
  await h.fill(arena.at(-1, -1, 2), arena.at(1, -1, 10), "gravel");
  await h.fill(arena.at(8, 0, 4), arena.at(9, 0, 6), "gravel");
  await sleep(500);
  const road = (): number => {
    let n = 0;
    for (let dx = -1; dx <= 1; dx++) for (let dz = 2; dz <= 10; dz++) if (h.nameAt(arena.at(dx, -1, dz)) === "gravel") n += 1;
    return n;
  };
  const line = Array.from({ length: 9 }, (_, i) => arena.at(0, -1, 2 + i));
  keepClear("plan_itest", line.map((c) => ({ name: "road-1", min: { x: c.x - 1, z: c.z - 1 }, max: { x: c.x + 1, z: c.z + 1 }, guard: { minY: c.y - 1, maxY: c.y + 3 }, road: true })));
  await h.give("iron_shovel", 1);
  const before = road();
  const took = await arena.body.runProgram(`try { const r = await mc.collect("gravel", 4, { maxDistance: 24 }); return "mined " + r.mined; } catch (e) { return e.code + ": " + e.message; }`, { timeoutMs: 60_000 });
  const cell = arena.at(0, -1, 3);
  const mined = await arena.body.runProgram(`try { await mc.mine({ x: ${cell.x}, y: ${cell.y}, z: ${cell.z} }); return "mined"; } catch (e) { return e.code + ": " + e.message; }`, { timeoutMs: 20_000 });
  // With the bank gone too, there is none to take: said, and the road still lies.
  await h.fill(arena.at(8, 0, 4), arena.at(9, 0, 6), "air");
  await sleep(500);
  const none = await arena.body.runProgram(`try { const r = await mc.collect("gravel", 2, { maxDistance: 24 }); return "mined " + r.mined; } catch (e) { return e.code + ": " + e.message; }`, { timeoutMs: 60_000 });
  t.diagnostic(`collect: ${String(took.value).slice(0, 120)}; mine: ${String(mined.value).slice(0, 200)}; with no bank: ${String(none.value).slice(0, 140)}; road ${before} -> ${road()}`);
  assert.equal(before, 27);
  assert.equal(road(), 27, "every cell of the road lies");
  assert.match(String(took.value), /^mined 4/, "from the bank");
  assert.match(String(mined.value), /^cannot_dig: .*is of the road road-1 of the settlement/);
  assert.match(String(none.value), /^not_found: /);
});

// chk3 (docs/phases/chk3.md; siteRules.ts gatherBuildingOnly, the owner's word of 2026-12-10): the same road and bank in
// building work (placed.ts tidyBuildSite, as site1's own server test marks it). There site1's margin holds: the bank lies
// within 16 of the road, so mc.collect leaves it where it is and says so in site1's words; the road lies as it lay.
test("chk3: the same road and bank in building work: mc.collect leaves the bank within 16 of the road where it is, in site1's words", async (t) => {
  await h.fill(arena.at(-1, -1, 2), arena.at(1, -1, 10), "gravel");
  await h.fill(arena.at(8, 0, 4), arena.at(9, 0, 6), "gravel");
  await sleep(500);
  const count = (x0: number, x1: number, y: number, z0: number, z1: number): number => {
    let n = 0;
    for (let dx = x0; dx <= x1; dx++) for (let dz = z0; dz <= z1; dz++) if (h.nameAt(arena.at(dx, y, dz)) === "gravel") n += 1;
    return n;
  };
  const line = Array.from({ length: 9 }, (_, i) => arena.at(0, -1, 2 + i));
  keepClear("plan_itest", line.map((c) => ({ name: "road-1", min: { x: c.x - 1, z: c.z - 1 }, max: { x: c.x + 1, z: c.z + 1 }, guard: { minY: c.y - 1, maxY: c.y + 3 }, road: true })));
  await h.give("iron_shovel", 1);
  tidyBuildSite(arena.bot, true);
  try {
    const took = await arena.body.runProgram(`try { const r = await mc.collect("gravel", 4, { maxDistance: 24 }); return "mined " + r.mined; } catch (e) { return e.code + ": " + e.message; }`, { timeoutMs: 60_000 });
    t.diagnostic(`in building work: ${String(took.value).slice(0, 260)}; road ${count(-1, 1, -1, 2, 10)}, bank ${count(8, 9, 0, 4, 6)}`);
    assert.ok(String(took.value).startsWith("not_found: "), String(took.value));
    assert.ok(String(took.value).includes(`nothing is gathered within ${GATHER_MARGIN} blocks of a building site (road-1)`), String(took.value));
    assert.equal(count(8, 9, 0, 4, 6), 6, "the bank lies as it lay");
    assert.equal(count(-1, 1, -1, 2, 10), 27, "every cell of the road lies");
  } finally {
    tidyBuildSite(arena.bot, false);
  }
});
