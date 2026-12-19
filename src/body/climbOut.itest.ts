// Round 6t on the server: mc.gatherFood's climb to the surface (6n) as a player climbs (climbOut.ts). 6o's notes:
// under the sea the climb stopped in the water (c3's pair J), and in a desert's sand the pathfinder found no way
// up (c3's I before). Built in the sky, walled with barriers, by day:
// - a cell under 6 of stone at the floor of a pool 3 deep, a dry island 9 east: up to the island's top, dry;
// - the bot in the pool at its floor (J's end): out onto the island first;
// - a cell under 4 of stone and 4 of sand (a desert): up through the sand to its top.
// Run with: npx tsx tools/coordinator/lockrun.ts <1|2> 6t -- npx tsx --test --test-concurrency=1 src/body/climbOut.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { undergroundAt, type GatherFoodResult } from "./gatherFood";
import { OPEN, VANILLA, setPerception } from "./perception";
import { boxInWater } from "./swim";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
/** The site's corner: a box x BX-4..BX+15, z BZ-3..BZ+3, y BY-2..BY+14 (barrier walls and floor, open on top). */
const BX = 13000;
const BY = 220;
const BZ = 13000;
const LO = { x: BX - 4, y: BY - 2, z: BZ - 3 };
const HI = { x: BX + 15, y: BY + 14, z: BZ + 3 };

async function clearSite(): Promise<void> {
  await h.fill(LO, HI, "air");
  await h.run(`kill @e[type=!minecraft:player,x=${LO.x},y=${LO.y},z=${LO.z},dx=${HI.x - LO.x},dy=${HI.y - LO.y + 4},dz=${HI.z - LO.z}]`);
}

async function walls(): Promise<void> {
  await h.fill(LO, { x: HI.x, y: LO.y, z: HI.z }, "barrier");
  await h.fill(LO, { x: LO.x, y: HI.y, z: HI.z }, "barrier");
  await h.fill({ x: HI.x, y: LO.y, z: LO.z }, HI, "barrier");
  await h.fill(LO, { x: HI.x, y: HI.y, z: LO.z }, "barrier");
  await h.fill({ x: LO.x, y: LO.y, z: HI.z }, HI, "barrier");
}

/**
 * The pool's site: stone from BY-1 to BY+5, a pool 3 deep over x BX-3..BX+8 (its top water at BY+8), an island
 * x BX+9..BX+14 with its grass at BY+8, level with the water's top (a beach: one high out of the water).
 */
async function poolSite(): Promise<void> {
  await walls();
  await h.fill({ x: BX - 3, y: BY - 1, z: BZ - 2 }, { x: BX + 14, y: BY + 5, z: BZ + 2 }, "stone");
  await h.fill({ x: BX + 9, y: BY + 6, z: BZ - 2 }, { x: BX + 14, y: BY + 7, z: BZ + 2 }, "stone");
  await h.fill({ x: BX + 9, y: BY + 8, z: BZ - 2 }, { x: BX + 14, y: BY + 8, z: BZ + 2 }, "grass_block");
  await h.fill({ x: BX - 3, y: BY + 6, z: BZ - 2 }, { x: BX + 8, y: BY + 8, z: BZ + 2 }, "water");
}

/** The desert's site: a 7 by 5 block, stone from BY-1 to BY+4, sand from BY+5 to BY+8. */
async function sandSite(): Promise<void> {
  await walls();
  await h.fill({ x: BX - 3, y: BY - 1, z: BZ - 2 }, { x: BX + 3, y: BY + 4, z: BZ + 2 }, "stone");
  await h.fill({ x: BX - 3, y: BY + 5, z: BZ - 2 }, { x: BX + 3, y: BY + 8, z: BZ + 2 }, "sand");
}

async function botAt(x: number, y: number, z: number, cell = true): Promise<void> {
  if (cell) await h.fill({ x, y, z }, { x, y: y + 1, z }, "air");
  // The server's light settles before the chunks go to the client (built 4,800 blocks off, they come fresh on the
  // teleport): with blocks set after a chunk came, the client's sky light reads 15 under them (6n's note).
  await sleep(3000);
  await h.run(`tp ${arena.bot.username} ${x + 0.5} ${y} ${z + 0.5}`);
  await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(x + 0.5, y, z + 0.5)) < 1.2, "the bot at the site", 15000);
  await sleep(2000);
}

/** The call's own notes (its trace events: the climb's stages, the drain, the way out of the water). */
let said: string[] = [];
async function gather(options: Record<string, unknown>, timeoutMs: number): Promise<{ status: string; value: GatherFoodResult; error?: unknown; seconds: number }> {
  said = [];
  const onNote = (data: unknown): void => {
    said.push(JSON.stringify(data).slice(0, 300));
  };
  arena.bot.on("gather_food" as never, onNote as never);
  const t0 = Date.now();
  try {
    const r = await arena.body.runProgram(`return await mc.gatherFood(${JSON.stringify(options)});`, { timeoutMs });
    return { status: r.status, value: r.value as GatherFoodResult, error: r.error, seconds: (Date.now() - t0) / 1000 };
  } finally {
    arena.bot.removeListener("gather_food" as never, onNote as never);
  }
}

/** The column over the bot's head, as the client has it. */
function column(): string {
  const p = arena.bot.entity.position.floored();
  const out: string[] = [];
  for (let dy = -1; dy <= 10; dy++) out.push(`${p.y + dy}:${arena.bot.blockAt(p.offset(0, dy, 0))?.name ?? "?"}`);
  return out.join(" ");
}

before(async () => {
  arena = await openArena("ClimbTestBot");
  await h.run(`forceload add ${LO.x} ${LO.z} ${HI.x} ${HI.z}`);
});

after(async () => {
  setPerception(arena.bot, OPEN);
  await clearSite().catch(() => undefined);
  await h.run(`forceload remove ${LO.x} ${LO.z} ${HI.x} ${HI.z}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  await arena.cmd("time set 1000");
  setPerception(arena.bot, VANILLA);
  await clearSite();
});

describe("the climb to the surface (6t)", () => {
  test("under 6 of stone at a pool's floor, a dry island 9 east: up to the island's top, out of the water", async (t) => {
    await h.give("stone_pickaxe");
    await h.give("stone_sword");
    await poolSite();
    await botAt(BX, BY, BZ);
    const below = undergroundAt(arena.bot);
    const r = await gather({ meals: 1, maxSeconds: 150 }, 170_000);
    const p = arena.bot.entity.position;
    const wet = boxInWater((c) => arena.bot.blockAt(c), p);
    t.diagnostic(JSON.stringify({ below, at: [p.x.toFixed(1), p.y.toFixed(1), p.z.toFixed(1)], wet, underground: undergroundAt(arena.bot), status: r.status, seconds: r.seconds, stopped: r.value?.stoppedBecause, climbedFrom: r.value?.climbedFrom, error: r.error }));
    t.diagnostic(`column: ${column()}; said: ${said.join(" | ")}`);
    assert.ok(below, "the cell counts as below ground");
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.equal(r.value.climbedFrom, BY);
    assert.equal(undergroundAt(arena.bot), false, "not below ground at the end");
    assert.equal(wet, false, "not in the water");
    assert.ok(p.y >= BY + 8.9 && p.x >= BX + 8.5, `on the island (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
  });

  test("in the pool at its floor (where c3's J came up): out onto the island first", async (t) => {
    await h.give("stone_pickaxe");
    await h.give("stone_sword");
    await poolSite();
    await botAt(BX + 2, BY + 6, BZ, false);
    const r = await gather({ meals: 1, maxSeconds: 90 }, 110_000);
    const p = arena.bot.entity.position;
    const wet = boxInWater((c) => arena.bot.blockAt(c), p);
    t.diagnostic(JSON.stringify({ at: [p.x.toFixed(1), p.y.toFixed(1), p.z.toFixed(1)], wet, status: r.status, seconds: r.seconds, stopped: r.value?.stoppedBecause, error: r.error }));
    t.diagnostic(`column: ${column()}; said: ${said.join(" | ")}`);
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.equal(wet, false, "out of the water");
    assert.ok(p.y >= BY + 8.9 && p.x >= BX + 8.5, `on the island (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
  });

  test("under 4 of stone and 4 of sand (a desert's cave): up through the sand, a column beside drained from the side", async (t) => {
    await h.give("stone_pickaxe");
    await h.give("stone_sword");
    await sandSite();
    await botAt(BX, BY, BZ);
    const below = undergroundAt(arena.bot);
    let hurt = 0;
    const onHurt = (): void => {
      hurt += 1;
    };
    arena.bot.on("entityHurt" as never, ((e: unknown) => {
      if (e === arena.bot.entity) onHurt();
    }) as never);
    const r = await gather({ meals: 1, maxSeconds: 150 }, 170_000);
    const p = arena.bot.entity.position;
    t.diagnostic(JSON.stringify({ below, at: [p.x.toFixed(1), p.y.toFixed(1), p.z.toFixed(1)], underground: undergroundAt(arena.bot), hurt, health: arena.bot.health, status: r.status, seconds: r.seconds, stopped: r.value?.stoppedBecause, climbedFrom: r.value?.climbedFrom, error: r.error }));
    t.diagnostic(`column: ${column()}; said: ${said.join(" | ")}`);
    assert.ok(below, "the cell counts as below ground");
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.equal(r.value.climbedFrom, BY);
    assert.equal(undergroundAt(arena.bot), false, "not below ground at the end");
    assert.ok(p.y >= BY + 8.9, `at the top (y ${p.y.toFixed(1)})`);
    assert.ok(arena.bot.health >= 18, `no sand on the head (health ${arena.bot.health})`);
  });
});
