// Round site1 on the server (docs/phases/site1.md): the owner's rules for a building site, after the beach village of
// 2026-12-08, whose three builders took their sand and sandstone from between their own plots (Sara's
// mc.collect("sandstone", 40, { maxDistance: 20 }) five times, twice out of air under the waterline) and set five chests
// over the site.
//
// The place: a strip of beach in the sky away from the arena, 61 long (west to east) and 13 wide, sand three deep on stone,
// its top the surface. In the middle a hut is planned (a plot 9 by 9, told to keepClear.ts as a planner's plot is); near
// the west end a pool of water three by five lies in the top layer. The bot has a shovel and chests, and its task is
// building work (placed.ts tidyBuildSite).
//   gather  from the plot's middle: mc.collect("sand", 12, { maxDistance: 40 }). Where the sand was taken from.
//   shore   off the site, on the pool's bank: mc.collect("sand", 30, { maxDistance: 2 }), more than lies dry within reach. How
//           much of what was taken the water touched.
//   short   from the plot's middle: mc.collect("sand", 4, { maxDistance: 12 }): all of it lies at the site.
//   shaft   on the plot: mc.digDown (the fix only: the line's shaft would go through the strip into the sky).
//   chests  off the site: a chest beside the bot, eight blocks on a second one; then one on the plot and one beside the pool.
// Each with the knobs off (the line of before: siteRulesKnobs) and on (the fix). One MEASURE line a case.
// Run with: npm run test:file -- src/body/siteRules.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { keepClear } from "./keepClear";
import { tidyBuildSite } from "./placed";
import { GATHER_MARGIN, siteRulesKnobs } from "./siteRules";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";

const SITE = { x: 8760, z: 8600, floor: 150, halfX: 30, halfZ: 6 };
/** The top layer of the sand; the bot stands on it at TOP + 1. */
const TOP = SITE.floor + 2;
/** The planned hut: 9 by 9 round the strip's middle. */
const PLOT = { name: "fisher-hut", min: { x: SITE.x - 4, z: SITE.z - 4 }, max: { x: SITE.x + 4, z: SITE.z + 4 } };
/** The pool: three by five in the top layer near the west end. */
const POOL = { x0: SITE.x - 28, x1: SITE.x - 26, z0: SITE.z - 2, z1: SITE.z + 2 };
const OWNER = "plan_site1";

let arena: Arena;
const ow = (c: string): Promise<string> => inDim("overworld", c);

function measure(arm: string, data: Record<string, unknown>): void {
  console.log(`MEASURE site1 ${arm} ${JSON.stringify(data)}`);
}

function knobs(on: boolean): void {
  Object.assign(siteRulesKnobs, { gather: on, water: on, chests: on, oneStore: on });
}

async function buildPlace(): Promise<void> {
  const { x, z, floor, halfX, halfZ } = SITE;
  await ow(`forceload add ${x - halfX - 2} ${z - halfZ - 2} ${x + halfX + 2} ${z + halfZ + 2}`);
  await fillIn("overworld", { x: x - halfX - 2, y: floor - 2, z: z - halfZ - 2 }, { x: x + halfX + 2, y: TOP + 8, z: z + halfZ + 2 }, "minecraft:air");
  await fillIn("overworld", { x: x - halfX, y: floor - 1, z: z - halfZ }, { x: x + halfX, y: floor - 1, z: z + halfZ }, "minecraft:stone");
  await fillIn("overworld", { x: x - halfX, y: floor, z: z - halfZ }, { x: x + halfX, y: TOP, z: z + halfZ }, "minecraft:sand");
  await fillIn("overworld", { x: POOL.x0, y: TOP, z: POOL.z0 }, { x: POOL.x1, y: TOP, z: POOL.z1 }, "minecraft:water");
  await ow(`kill @e[type=!minecraft:player,x=${x - halfX - 2},y=${floor - 2},z=${z - halfZ - 2},dx=${2 * halfX + 4},dy=14,dz=${2 * halfZ + 4}]`);
}

async function kit(): Promise<void> {
  await arena.cmd("clear {bot}");
  for (const [item, n] of [["iron_shovel", 1], ["iron_pickaxe", 1], ["chest", 4], ["cooked_mutton", 8]] as const) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => arena.bot.inventory.items().some((i) => i.name === "cooked_mutton"), "the kit", 8000);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
}

async function standAt(dx: number, dz = 0): Promise<void> {
  const bot = arena.bot;
  const [x, y, z] = [SITE.x + dx + 0.5, TOP + 1, SITE.z + dz + 0.5];
  await ow(`tp ${bot.username} ${x} ${y} ${z} 0 0`);
  await eventually(() => Math.abs(bot.entity.position.x - x) < 0.3 && Math.abs(bot.entity.position.y - y) < 0.3 && bot.entity.onGround, "at the place", 20000);
  await sleep(1200);
}

/** The strip's sand cells that are gone (air or water where sand lay), by where: at the site (the plot and its margin), touched by the pool, elsewhere. */
function taken(): { site: number; water: number; off: number; cells: string[] } {
  const bot = arena.bot;
  const out = { site: 0, water: 0, off: 0, cells: [] as string[] };
  for (let x = SITE.x - SITE.halfX; x <= SITE.x + SITE.halfX; x++) {
    for (let z = SITE.z - SITE.halfZ; z <= SITE.z + SITE.halfZ; z++) {
      for (let y = SITE.floor; y <= TOP; y++) {
        const inPool = y === TOP && x >= POOL.x0 && x <= POOL.x1 && z >= POOL.z0 && z <= POOL.z1;
        if (inPool || bot.blockAt(new Vec3(x, y, z))?.name === "sand") continue;
        const atSite = x >= PLOT.min.x - GATHER_MARGIN && x <= PLOT.max.x + GATHER_MARGIN && z >= PLOT.min.z - GATHER_MARGIN && z <= PLOT.max.z + GATHER_MARGIN;
        // Against a face of the pool's water: beside it in its layer, or under it.
        const inX = x >= POOL.x0 && x <= POOL.x1;
        const inZ = z >= POOL.z0 && z <= POOL.z1;
        const atPool = (y === TOP - 1 && inX && inZ) || (y === TOP && ((inZ && (x === POOL.x0 - 1 || x === POOL.x1 + 1)) || (inX && (z === POOL.z0 - 1 || z === POOL.z1 + 1))));
        if (atSite) out.site += 1;
        else if (atPool) out.water += 1;
        else out.off += 1;
        if (out.cells.length < 16) out.cells.push(`${x - SITE.x},${y - TOP},${z - SITE.z}`);
      }
    }
  }
  return out;
}

const chestsStanding = (): string[] =>
  arena.bot
    .findBlocks({ point: new Vec3(SITE.x, TOP, SITE.z), matching: arena.bot.registry.blocksByName.chest!.id, maxDistance: 48, count: 16 })
    .map((p) => `${p.x - SITE.x},${p.y - TOP},${p.z - SITE.z}`)
    .sort();

async function run(code: string, timeoutMs = 120_000): Promise<{ status: string; value: unknown; words: string }> {
  const out = await arena.body.runProgram(code, { timeoutMs });
  const error = out.error as { code?: string; message?: string } | undefined;
  return { status: out.status, value: out.value, words: out.status === "ok" ? "" : `${error?.code ?? ""}: ${error?.message ?? ""}` };
}

before(async () => {
  arena = await openArena("SiteRulesBot");
  useArena(arena);
  await arena.cmd("difficulty peaceful");
});

after(async () => {
  knobs(true);
  keepClear(OWNER, []);
  if (arena) tidyBuildSite(arena.bot, false);
  arena?.body.reflexes.stop();
  await arena?.cmd("difficulty easy").catch(() => undefined);
  await fillIn("overworld", { x: SITE.x - SITE.halfX - 2, y: SITE.floor - 2, z: SITE.z - SITE.halfZ - 2 }, { x: SITE.x + SITE.halfX + 2, y: TOP + 8, z: SITE.z + SITE.halfZ + 2 }, "minecraft:air").catch(() => undefined);
  await ow(`forceload remove ${SITE.x - SITE.halfX - 2} ${SITE.z - SITE.halfZ - 2} ${SITE.x + SITE.halfX + 2} ${SITE.z + SITE.halfZ + 2}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  knobs(true);
  keepClear(OWNER, []);
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  await arena.cmd("difficulty peaceful");
  await arena.cmd("time set 1000");
  await buildPlace();
  await kit();
  keepClear(OWNER, [PLOT]);
  tidyBuildSite(arena.bot, true);
});

for (const arm of ["line", "fix"] as const) {
  test(`site1 gather: sand for a hut, collected from its plot: ${arm}`, async () => {
    knobs(arm === "fix");
    await standAt(0);
    const t0 = Date.now();
    const out = await run(`return await mc.collect("sand", 12, { maxDistance: 40 });`);
    await sleep(1500);
    const gone = taken();
    const at = arena.bot.entity.position;
    measure(`gather ${arm}`, { status: out.status, words: out.words.slice(0, 300), mined: (out.value as { mined?: number } | null)?.mined ?? null, taken: { site: gone.site, water: gone.water, off: gone.off }, cells: gone.cells, endsAt: Math.round(at.x - SITE.x), seconds: Math.round((Date.now() - t0) / 1000) });
    assert.equal(out.status, "ok", out.words);
    if (arm === "line") {
      assert.ok(gone.site >= 12, `the line takes the nearest sand, the plot's own: ${JSON.stringify(gone)}`);
    } else {
      assert.equal(gone.site, 0, `nothing of the site's ground: ${JSON.stringify(gone)}`);
      assert.equal(gone.water, 0, `nothing the pool touches: ${JSON.stringify(gone)}`);
      assert.ok(gone.off >= 12, `the sand comes from off the site: ${JSON.stringify(gone)}`);
    }
  });

  test(`site1 shore: all the sand in reach collected on a pool's bank: ${arm}`, async () => {
    knobs(arm === "fix");
    await standAt(POOL.x1 - SITE.x + 2);
    const out = await run(`return await mc.collect("sand", 30, { maxDistance: 2 });`);
    await sleep(1500);
    const gone = taken();
    measure(`shore ${arm}`, { status: out.status, words: out.words.slice(0, 400), mined: (out.value as { mined?: number } | null)?.mined ?? null, taken: { site: gone.site, water: gone.water, off: gone.off }, cells: gone.cells });
    assert.equal(out.status, "error", "fewer than 30 lie within 2 blocks");
    assert.equal(gone.site, 0);
    if (arm === "line") {
      assert.ok(gone.water >= 1, `the line takes the bank too: ${JSON.stringify(gone)}`);
    } else {
      assert.equal(gone.water, 0, `nothing the pool touches: ${JSON.stringify(gone)}`);
      assert.match(out.words, /; \d+ left where they are: in building work nothing is dug in or right beside water/);
    }
  });

  test(`site1 short: all the sand within reach lies at the site: ${arm}`, async () => {
    knobs(arm === "fix");
    await standAt(0);
    const out = await run(`return await mc.collect("sand", 4, { maxDistance: 12 });`);
    await sleep(1000);
    const gone = taken();
    measure(`short ${arm}`, { status: out.status, words: out.words.slice(0, 500), taken: { site: gone.site, water: gone.water, off: gone.off } });
    if (arm === "line") {
      assert.equal(out.status, "ok", out.words);
      assert.ok(gone.site >= 4);
    } else {
      assert.equal(out.status, "error");
      assert.match(out.words, /^not_found: mined 0 of 4 sand; no more within 12 blocks of where collecting started; \d+ left where they are: nothing is gathered within 16 blocks of a building site \(fisher-hut\)/);
      assert.match(out.words, /the nearest ground off it is about \(-?\d+, -?\d+\)/);
      assert.equal(gone.site + gone.water + gone.off, 0);
    }
  });

  test(`site1 chests: one beside the bot, a second eight blocks on, one on the plot, one beside the pool: ${arm}`, async () => {
    knobs(arm === "fix");
    // Off the plot, east of it: the first chest of the site.
    await standAt(9);
    const first = await run(`return await mc.placeNearby("chest");`, 60_000);
    await standAt(17);
    const second = await run(`return await mc.placeNearby("chest");`, 60_000);
    // On the plot, two cells from the bot.
    await standAt(5);
    const onPlot = { x: SITE.x + 3, y: TOP + 1, z: SITE.z + 1 };
    const third = await run(`return await mc.place("chest", ${JSON.stringify(onPlot)});`, 60_000);
    // On the pool's east bank, at its edge: the water lies against the sand the chest would stand on.
    await standAt(POOL.x1 - SITE.x + 3);
    const atPool = { x: POOL.x1 + 1, y: TOP + 1, z: SITE.z };
    const fourth = await run(`return await mc.place("chest", ${JSON.stringify(atPool)});`, 60_000);
    await sleep(1000);
    const chests = chestsStanding();
    measure(`chests ${arm}`, { first: first.status, second: second.status, secondWords: second.words.slice(0, 300), third: third.status, thirdWords: third.words.slice(0, 200), fourth: fourth.status, fourthWords: fourth.words.slice(0, 200), chests });
    assert.equal(first.status, "ok", first.words);
    if (arm === "line") {
      assert.equal(second.status, "ok", second.words);
      assert.equal(third.status, "ok", third.words);
      assert.ok(chests.length >= 3, `the line scatters them: ${chests.join(" ")}`);
    } else {
      assert.match(second.words, /^cannot_place: no spot within 3 blocks for the chest: a store stands \d+ blocks from \(.*\) already, at \(.*\): a building site has one store/);
      assert.match(third.words, /^cannot_place: \(\d+, \d+, \d+\) is ground planned for fisher-hut: a building site's chests stand on top/);
      assert.match(fourth.words, /^cannot_place: \(\d+, \d+, \d+\) is in or right beside water: a building site's chests stand on top/);
      assert.equal(chests.length, 1, `one store: ${chests.join(" ")}`);
    }
  });
}

test("site1 shaft: no mc.digDown from the plot, and beside the store a second chest goes in", async () => {
  await standAt(2);
  const shaft = await run(`return await mc.digDown(${TOP - 1}, { maxSteps: 2 });`, 30_000);
  // The store grows where it stands: a second chest right beside the first.
  await standAt(9);
  const first = await run(`return await mc.placeNearby("chest");`, 60_000);
  const at = (first.value as { placed?: { position?: { x: number; y: number; z: number } } } | null)?.placed?.position;
  assert.ok(at, first.words);
  const beside = { x: at.x, y: at.y, z: at.z + 1 };
  const second = await run(`return await mc.place("chest", ${JSON.stringify(beside)});`, 60_000);
  measure("shaft fix", { shaft: shaft.words.slice(0, 300), first: first.status, second: second.status, secondWords: second.words.slice(0, 200), chests: chestsStanding() });
  assert.match(shaft.words, /^cannot_dig: the bot stands at \(\d+, \d+, \d+\), within 16 blocks of a building site \(fisher-hut\): no shaft is dug there/);
  assert.equal(second.status, "ok", second.words);
});
