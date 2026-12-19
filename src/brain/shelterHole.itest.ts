// Round hole1 on the server (docs/phases/hole1.md): Dieter on the owner's server, 2026-12-08, after a building task that ended
// at its turn limit: no task, no pickaxe (a wooden axe, sand, dirt, a furnace, two crafting tables), the building site's rule
// still on (placed.ts tidyBuildSite). Three things of the body and the idle routine undid each other:
//   night: the idle routine dug in for the night (idle.ts), the climb out from below ground with no pickaxe (digOut.ts) had it
//          out 1.5 s later, the clean-up took the climb's blocks down, the routine dug in again: 14 holes in ten minutes;
//   day:   in the pit all that left, the climb up (y 52 to 60) and the clean-up of its step (down again) took turns every 20 s.
//
// The place: a block of dirt 17 across and 12 deep in the sky away from the arena, its top the surface, open to the sky.
//   night: the bot on the top at dusk with Dieter's pockets, the reflexes on, the idle routine running, NIGHT_MS long;
//   day:   the bot at the foot of a shaft one wide and SHAFT deep under one block of dirt, by day, no routine, DAY_MS long.
// Each with the knobs off (the line: digOutKnobs.shelter, placedKnobs.wayOutKept) and on (the fix). One MEASURE line a case.
// Run with: npm run test:file -- src/brain/shelterHole.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { digOutKnobs, inShelter } from "../body/digOut";
import { undergroundAt } from "../body/gatherFood";
import { placedBlocks, placedKnobs, tidyBuildSite } from "../body/placed";
import { openArena, type Arena } from "../body/testing/arena";
import { fillIn, inDim, useArena } from "../body/testing/falls";
import { eventually, sleep } from "../body/testing/helpers";
import { brainBody } from "./brainBody";
import { idleRoutine } from "./idle";

const NIGHT_MS = Number(process.env.HOLE1_NIGHT_MS ?? 75_000);
const DAY_MS = Number(process.env.HOLE1_DAY_MS ?? 90_000);
const SHAFT = Number(process.env.HOLE1_SHAFT ?? 7);
const SITE = { x: 8700, z: 8600, floor: 150, half: 8 };
/** The block's top layer; the bot stands on it at TOP + 1. */
const TOP = SITE.floor + 12;

let arena: Arena;
let deaths = 0;
const ow = (c: string): Promise<string> => inDim("overworld", c);

function measure(arm: string, data: Record<string, unknown>): void {
  console.log(`MEASURE hole1 ${arm} ${JSON.stringify(data)}`);
}

async function buildPlace(): Promise<void> {
  const { x, z, floor, half } = SITE;
  await ow(`forceload add ${x - half - 2} ${z - half - 2} ${x + half + 2} ${z + half + 2}`);
  await fillIn("overworld", { x: x - half - 2, y: floor - 1, z: z - half - 2 }, { x: x + half + 2, y: TOP + 8, z: z + half + 2 }, "minecraft:air");
  await fillIn("overworld", { x: x - half, y: floor, z: z - half }, { x: x + half, y: TOP, z: z + half }, "minecraft:dirt");
  await ow(`kill @e[type=!minecraft:player,x=${x - half - 2},y=${floor - 1},z=${z - half - 2},dx=${2 * half + 4},dy=${TOP - floor + 10},dz=${2 * half + 4}]`);
}

/** Dieter's pockets when his task had ended. */
async function kit(): Promise<void> {
  await arena.cmd("clear {bot}");
  for (const [item, n] of [["wooden_axe", 1], ["sand", 64], ["dirt", 46], ["furnace", 1], ["crafting_table", 2], ["cooked_mutton", 5]] as const) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => arena.bot.inventory.items().some((i) => i.name === "cooked_mutton"), "the kit", 8000);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
}

async function standAt(y: number): Promise<void> {
  const bot = arena.bot;
  await ow(`tp ${bot.username} ${SITE.x + 0.5} ${y} ${SITE.z + 0.5} 0 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (SITE.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - y) < 0.3 && bot.entity.onGround, "at the place", 20000);
  await sleep(1500);
}

/**
 * The sky's light as a generated world has it. In the block this test lays in the sky the client keeps 15 in every cell (measured:
 * 15 at the head in the closed hole and in its roof), so "below ground" (gatherFood.ts undergroundAt: covered and little sky
 * light, or six and more of cover) never held in a hole three deep; in Dieter's world it did, 1.5 s after each dig-in. For the
 * night's case the light under a full block reads 0, as the server has it in a closed hole one wide.
 */
function skyAsInAWorld(bot: Arena["bot"]): () => void {
  const world = bot.world as unknown as { getSkyLight: (p: Vec3) => number };
  const real = world.getSkyLight;
  world.getSkyLight = (p: Vec3): number => {
    for (let y = p.y + 1; y <= TOP + 8; y++) if (bot.blockAt(new Vec3(p.x, y, p.z))?.boundingBox === "block") return 0;
    return real.call(world, p);
  };
  return () => {
    world.getSkyLight = real;
  };
}

function knobs(on: boolean): void {
  digOutKnobs.shelter = on;
  placedKnobs.wayOutKept = on;
}

before(async () => {
  arena = await openArena("ShelterHole");
  useArena(arena);
  // No monster on the block at night: the case is the body against itself.
  await arena.cmd("difficulty peaceful");
  arena.bot.on("death", () => {
    deaths += 1;
  });
});

after(async () => {
  knobs(true);
  if (arena) tidyBuildSite(arena.bot, false);
  arena?.body.reflexes.stop();
  await arena?.cmd("time set day").catch(() => undefined);
  await arena?.cmd("difficulty easy").catch(() => undefined);
  await ow(`forceload remove ${SITE.x - SITE.half - 2} ${SITE.z - SITE.half - 2} ${SITE.x + SITE.half + 2} ${SITE.z + SITE.half + 2}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  knobs(true);
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  await arena.cmd("difficulty peaceful");
});

const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${String(e.detail).slice(0, 300)}`] : []));

for (const arm of ["line", "fix"] as const) {
  test(`hole1 night: no task, no pickaxe, a building site's rule on, dusk: ${arm}`, async () => {
    await buildPlace();
    await kit();
    await standAt(TOP + 1);
    const bot = arena.bot;
    knobs(arm === "fix");
    tidyBuildSite(bot, true);
    const realSky = skyAsInAWorld(bot);
    await arena.cmd("time set 13000");
    const deathsBefore = deaths;
    const traces: Array<Record<string, unknown>> = [];
    const stop = new AbortController();
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const routine = idleRoutine(brainBody(arena.body), (type, data) => (type === "idle_shelter" ? void traces.push(data) : undefined), 2000, 10_000)(stop.signal);
    let sheltered = false;
    let underground = false;
    try {
      await sleep(NIGHT_MS);
      sheltered = inShelter(bot);
      underground = undergroundAt(bot);
    } finally {
      stop.abort();
      arena.body.interrupt("the test's end");
      await routine;
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      realSky();
    }
    const lines = reflexLines(cursor);
    const count = (name: string): number => lines.filter((l) => l.startsWith(`${name}:`)).length;
    const data = {
      digIns: traces.filter((t) => t.action === "dig_in" && t.status === "ok" && !(t.value as { refused?: string } | null)?.refused).length,
      leftHole: traces.filter((t) => t.action === "left_hole").length,
      digOut: count("dig_out"),
      cleanUp: count("clean_up"),
      y: Math.floor(bot.entity.position.y),
      top: TOP + 1,
      sheltered,
      underground,
      died: deaths - deathsBefore,
      last: lines.slice(-2).map((l) => l.slice(l.indexOf("slow as it is") + 15, l.indexOf("slow as it is") + 260)),
      other: [...new Set(lines.map((l) => l.split(":")[0]).filter((n) => n !== "dig_out" && n !== "clean_up"))]
    };
    measure(`night ${arm}`, data);
    assert.equal(data.died, 0);
    if (arm === "line") {
      // In this block in the sky the climb itself finds no way ("no way up: no dry ground ..."), so the line shows the reaction
      // taking the bot in its shelter, every minute, not the holes dug anew that followed each climb in Dieter's world.
      assert.ok(data.digOut >= 1, `the line: the climb out begun in its own shelter: ${JSON.stringify(data)}`);
    } else {
      assert.equal(data.digIns, 1, `dug in once: ${JSON.stringify(data)}`);
      assert.equal(data.digOut, 0, `no climb out of its own shelter: ${JSON.stringify(data)}`);
      assert.ok(sheltered && underground, `in its hole at the end: ${JSON.stringify(data)}`);
    }
  });
}

for (const arm of ["line", "fix"] as const) {
  test(`hole1 day: at the foot of a shaft ${SHAFT} deep under a lid, no pickaxe, a building site's rule on: ${arm}`, async () => {
    await buildPlace();
    // The shaft: one wide from the foot's feet cell up to under the top layer, which stays as its lid.
    const footY = TOP - SHAFT;
    await fillIn("overworld", { x: SITE.x, y: footY, z: SITE.z }, { x: SITE.x, y: TOP - 1, z: SITE.z }, "minecraft:air");
    await kit();
    await arena.cmd("time set 6000");
    await standAt(footY);
    const bot = arena.bot;
    assert.ok(undergroundAt(bot), "below ground at the shaft's foot");
    knobs(arm === "fix");
    tidyBuildSite(bot, true);
    const deathsBefore = deaths;
    const cursor = arena.body.events.cursor();
    const t0 = Date.now();
    let firstOut: number | null = null;
    let backBelow = 0;
    let wasOut = false;
    arena.body.reflexes.start();
    try {
      while (Date.now() - t0 < DAY_MS) {
        await sleep(500);
        const out = !undergroundAt(bot);
        if (out && firstOut === null) firstOut = Date.now() - t0;
        if (wasOut && !out) backBelow += 1;
        wasOut = out;
      }
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const lines = reflexLines(cursor);
    const count = (name: string): number => lines.filter((l) => l.startsWith(`${name}:`)).length;
    const kept = placedBlocks(bot).filter((e) => e.by === "dig_out" && bot.blockAt(bot.entity.position.clone().set(e.x, e.y, e.z))?.name === e.name).length;
    const data = {
      firstOutS: firstOut === null ? null : Math.round(firstOut / 100) / 10,
      digOut: count("dig_out"),
      cleanUp: count("clean_up"),
      backBelow,
      y: Math.floor(bot.entity.position.y),
      top: TOP + 1,
      underground: undergroundAt(bot),
      climbBlocksStanding: kept,
      last: lines.slice(-2).map((l) => l.slice(0, 200)),
      died: deaths - deathsBefore
    };
    measure(`day ${arm}`, data);
    assert.equal(data.died, 0);
    assert.ok(firstOut !== null, `out once: ${JSON.stringify(data)}`);
    if (arm === "fix") {
      assert.equal(data.digOut, 1, `one climb: ${JSON.stringify(data)}`);
      assert.equal(data.backBelow, 0, `never below ground again: ${JSON.stringify(data)}`);
      assert.equal(data.underground, false);
    }
  });
}
