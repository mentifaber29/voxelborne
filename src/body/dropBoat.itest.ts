// Round down1 (docs/phases/down1.md): goTo down a drop from a ledge that no walk leaves, by the boat it carries (5t) or one
// it crafts of the wood carried (dropBoat.ts). Each case with the knob off (DOWN1's line: no boat crafted) and on.
//
// Probes (DOWN1PROBE, comma-separated):
//  - "sky": a stone ledge 5 by 5 in the sky, a floor 20 under it and nothing between; the bot on the ledge with 8 oak logs
//    and a crafting table, no boat, the vanilla profile; one mc.goTo to the floor beside the ledge's foot.
//  - "city": a perch of 3 by 3 set in the open air of city E's cave near where mode6's third run stood (its ledge at -15,
//    27 of air under it), the bot in survival on it, the deep dark's task mode, the vanilla profile, the sand kit as mode6
//    had it (no boat, no water bucket) and as down1 has it (both); one mc.goTo to the city's floor under it, as the model's
//    goTo to (-15648, -50, -4032) asked; a warden the descent calls taken away by command. The kit without its blocks
//    (with them goTo's walk got down from the perch by itself); "blocks" with them.
//
//   DOWN1PROBE=sky,city npm run test:file -- src/body/dropBoat.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { forgetDropBoatTries, dropBoatKnobs } from "./dropBoat";
import { boatDownEvents } from "./boatDrop";
import { ActionError } from "./errors";
import { reachableCells } from "./reflexes";
import { inventoryCount } from "./items";
import { goTo } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setTaskModes } from "./taskMode";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const ASKED = (process.env.DOWN1PROBE ?? "sky").split(",").map((p) => p.trim());
const skip = (probe: string): { skip: boolean } => ({ skip: !ASKED.includes(probe) });
let arena: Arena;

before(async () => {
  arena = await openArena("Down1Bot");
});
after(async () => {
  setPerception(arena.bot, OPEN);
  setTaskModes(arena.bot, []);
  dropBoatKnobs.craft = true;
  await arena?.cmd("effect clear {bot}").catch(() => undefined);
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const world = (command: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${command}`);
const xyz = (p: Vec3Like): string => `${p.x} ${p.y} ${p.z}`;
const round = (p: Vec3Like): Vec3Like => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, z: Math.round(p.z * 10) / 10 });

async function kit(items: ReadonlyArray<readonly [string, number]>): Promise<void> {
  await arena.cmd("clear {bot}");
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([item, n]) => inventoryCount(arena.bot, item) >= n), "the kit", 8000);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await sleep(600);
}

/** One goTo, its outcome and what the boat did, for the MEASURE line. */
async function walk(to: Vec3Like): Promise<Record<string, unknown>> {
  const bot = arena.bot;
  const cursor = boatDownEvents(bot).length;
  const health = bot.health;
  const t0 = Date.now();
  let status = "ok";
  let words = "";
  try {
    const r = await goTo(arena.body.context(), to, { range: 2, timeoutMs: 120_000 });
    words = JSON.stringify({ way: r.way ?? null, boat: r.boat ?? null }).slice(0, 400);
  } catch (error) {
    status = error instanceof ActionError ? error.code : "error";
    words = (error instanceof Error ? error.message : String(error)).slice(-700);
  }
  await sleep(1500);
  const p = bot.entity.position;
  return {
    status,
    seconds: Math.round((Date.now() - t0) / 100) / 10,
    at: round(p),
    there: Math.hypot(p.x - (to.x + 0.5), p.z - (to.z + 0.5)) <= 3 && Math.abs(p.y - to.y) <= 3,
    hurt: Math.round((health - bot.health) * 10) / 10,
    boats: inventoryCount(bot, "oak_boat"),
    logs: inventoryCount(bot, "oak_log"),
    table: inventoryCount(bot, "crafting_table"),
    events: boatDownEvents(bot).slice(cursor).map((e) => e.slice(9, 220)),
    words
  };
}

/** The sky's ledge: 5 by 5 of stone at TOP, a floor of 31 by 31 DROP under it, off the arena's box. */
const SKY = { x: 8270, y: 150, z: 8200 };
const DROP = 20;

test("down1 sky: a ledge 20 over a floor, logs and a table, no boat: the line, then the boat crafted and ridden down", skip("sky"), async () => {
  const bot = arena.bot;
  const top = SKY.y + DROP;
  // Over the place first, so that its chunks are loaded for the fills.
  await arena.cmd("gamemode spectator {bot}");
  await world(`tp {bot} ${SKY.x + 0.5} ${top + 2} ${SKY.z + 0.5}`);
  await sleep(4000);
  const built = [
    await world(`fill ${SKY.x - 15} ${SKY.y - 1} ${SKY.z - 15} ${SKY.x + 15} ${SKY.y - 1} ${SKY.z + 15} minecraft:stone`),
    await world(`fill ${SKY.x - 15} ${SKY.y} ${SKY.z - 15} ${SKY.x + 15} ${top + 4} ${SKY.z + 15} minecraft:air`),
    await world(`fill ${SKY.x - 2} ${top - 1} ${SKY.z - 2} ${SKY.x + 2} ${top - 1} ${SKY.z + 2} minecraft:stone`)
  ];
  console.log(`MEASURE down1 sky built ${JSON.stringify(built)}`);
  await arena.cmd("gamemode survival {bot}");
  const goal = { x: SKY.x + 5, y: SKY.y, z: SKY.z };
  setPerception(bot, VANILLA);
  const out: Record<string, unknown> = {};
  for (const craft of [false, true]) {
    dropBoatKnobs.craft = craft;
    forgetDropBoatTries(bot);
    await arena.cmd("kill @e[type=minecraft:oak_boat]");
    await arena.cmd("kill @e[type=minecraft:item]");
    await kit([["oak_log", 8], ["crafting_table", 1], ["iron_sword", 1]]);
    const tp = await world(`tp {bot} ${SKY.x + 0.5} ${top} ${SKY.z + 0.5}`);
    await eventually(() => Math.abs(bot.entity.position.y - top) < 0.1 && bot.entity.onGround, "on the ledge", 8000).catch((error: unknown) => {
      console.log(`MEASURE down1 sky tp ${JSON.stringify({ tp, at: round(bot.entity.position), onGround: bot.entity.onGround, under: bot.blockAt(new Vec3(SKY.x, top - 1, SKY.z), false)?.name ?? null })}`);
      throw error;
    });
    await sleep(1500);
    out[craft ? "on" : "off"] = await walk(goal);
  }
  setPerception(bot, OPEN);
  console.log(`MEASURE down1 sky ${JSON.stringify(out)}`);
  await world(`fill ${SKY.x - 15} ${SKY.y - 1} ${SKY.z - 15} ${SKY.x + 15} ${top + 4} ${SKY.z + 15} minecraft:air`);
  const on = out.on as { status: string; there: boolean; hurt: number; boats: number };
  const off = out.off as { status: string; there: boolean; boats: number; words: string };
  assert.notEqual(off.status, "ok", "the line: no way down");
  assert.equal(off.boats, 0);
  assert.equal(on.status, "ok");
  assert.equal(on.there, true);
  assert.equal(on.hurt, 0);
  assert.equal(on.boats, 1, "the boat crafted, ridden and picked up again");
});

/** City E of the tests' seed (mode4's), its middle, and where mode6's third run stood over its cave with no way down. */
const CITY_E = { x: -15648, z: -4032 };
const MODE6_LEDGE = { x: -15648, y: -15, z: -4032 };
/** The perch's block, a block under mode6's ledge (the bot's feet one over it, at -16). */
const PERCH_Y = -17;
/**
 * Air round the perch this far every way (and a block under its level): a perch 2 from the cave's wall was left by goTo's
 * walk with the knob off, which digs into the wall and down it (32 s to the floor); mode6's ledge had none of that within
 * reach of the pathfinder's search.
 */
const AROUND = 5;

type Read = (x: number, y: number, z: number) => string;
const open = (n: string): boolean => n === "air" || n === "cave_air" || n === "sculk_vein" || n === "light";
const standable = (read: Read, x: number, y: number, z: number): boolean => open(read(x, y, z)) && open(read(x, y + 1, z)) && !open(read(x, y - 1, z)) && !/water|lava/.test(read(x, y - 1, z));
/** Air under a cell, down from it, before the first block. */
function airUnder(read: Read, x: number, y: number, z: number): number {
  let n = 0;
  while (n < 60 && open(read(x, y - 1 - n, z))) n++;
  return n;
}

test("down1 city: a perch over city E's cave, the sand kit as mode6's and as down1's, the line and the craft", skip("city"), async () => {
  const bot = arena.bot;
  await arena.cmd("gamemode spectator {bot}");
  await world(`tp {bot} ${CITY_E.x} -30 ${CITY_E.z}`);
  await sleep(6000);
  const read: Read = (x, y, z) => bot.blockAt(new Vec3(x, y, z), false)?.name ?? "unloaded";
  // The perch: 3 by 3 of deepslate in the cave's open air within 40 of the middle's column, at -30 to -12, air round it
  // AROUND wide and 3 over it, 15 or more of air under each of its cells and 10 or more under every cell round it, the floor under it at the city's depth; the one nearest
  // mode6's ledge. mode6's natural ledges were the ends of the model's own tunnels, which a new world has not; a natural
  // ledge the probe found (-21 over the middle) had a walk down (goTo there in 32 s with the knob off).
  let perch: Vec3Like | null = null;
  let best = Infinity;
  for (let py = -30; py <= -12; py++) {
    for (let x = CITY_E.x - 40; x <= CITY_E.x + 40; x++) {
      for (let z = CITY_E.z - 40; z <= CITY_E.z + 40; z++) {
        const d = Math.hypot(x - MODE6_LEDGE.x, py - PERCH_Y, z - MODE6_LEDGE.z);
        if (d >= best) continue;
        let fits = true;
        for (let dx = -AROUND; dx <= AROUND && fits; dx++) for (let dz = -AROUND; dz <= AROUND && fits; dz++) for (let y = py - 1; y <= py + 3 && fits; y++) if (!open(read(x + dx, y, z + dz))) fits = false;
        for (let dx = -AROUND; dx <= AROUND && fits; dx++) for (let dz = -AROUND; dz <= AROUND && fits; dz++) if (airUnder(read, x + dx, py, z + dz) < (Math.abs(dx) <= 1 && Math.abs(dz) <= 1 ? 15 : 10)) fits = false;
        if (!fits) continue;
        const floor = py - airUnder(read, x, py, z);
        if (floor > -36) continue;
        [best, perch] = [d, { x, y: py, z }];
      }
    }
  }
  if (!perch) {
    // What the cave holds there: per column of a line through the middle, the air's runs from -54 to -10.
    const runs: string[] = [];
    for (let x = CITY_E.x - 40; x <= CITY_E.x + 40; x += 8) {
      let run = "";
      for (let y = -54; y <= -10; y++) run += open(read(x, y, CITY_E.z)) ? "." : read(x, y, CITY_E.z) === "unloaded" ? "?" : "#";
      runs.push(`${x}: ${run}`);
    }
    console.log(`MEASURE down1 city columns ${JSON.stringify(runs)}`);
  }
  assert.ok(perch, "open air over the cave for a perch");
  await world(`fill ${perch.x - 1} ${perch.y} ${perch.z - 1} ${perch.x + 1} ${perch.y} ${perch.z + 1} minecraft:deepslate`);
  await sleep(1500);
  const feet = { x: perch.x, y: perch.y + 1, z: perch.z };
  const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => bot.blockAt(new Vec3(x, y, z), false);
  const walkable = reachableCells(lookup, feet, 20_000, 80, { dry: true });
  // The goal: the floor under it, the nearest cell to stand on at the city's depth (-54 to -36) 3 or more across from the
  // perch's middle (the ride goes off an edge).
  let goal: Vec3Like | null = null;
  best = Infinity;
  for (let y = -54; y <= -36; y++) {
    for (let x = perch.x - 16; x <= perch.x + 16; x++) {
      for (let z = perch.z - 16; z <= perch.z + 16; z++) {
        if (!standable(read, x, y, z)) continue;
        const across = Math.hypot(x - perch.x, z - perch.z);
        if (across < 3) continue;
        const d = across + Math.abs(y + 48) / 4;
        if (d < best) [best, goal] = [d, { x, y, z }];
      }
    }
  }
  assert.ok(goal, "the city's floor under it");
  console.log(`MEASURE down1 city place ${JSON.stringify({ perch, feet, goal, walkable: walkable.length, lowest: Math.min(...walkable.map((c) => c.y)) })}`);
  await arena.cmd("gamemode survival {bot}");
  // A warden the descent calls is taken away before it is out, so the bot needs no resistance (which would also make every
  // fall harmless to it).
  const wardens = setInterval(() => void arena.cmd("kill @e[type=minecraft:warden]").catch(() => undefined), 2000);
  setTaskModes(bot, ["deep_dark"]);
  setPerception(bot, VANILLA);
  const sand: Array<[string, number]> = [["diamond_sword", 1], ["diamond_pickaxe", 1], ["cobblestone", 64], ["white_wool", 64], ["sand", 16], ["cooked_beef", 32], ["oak_log", 8], ["crafting_table", 1], ["stone_pickaxe", 1]];
  const out: Record<string, unknown> = {};
  // With blocks carried the walk had a way of its own from the perch (51 s with the knob off, 28 s on, 23 s with a boat
  // carried: no boat ridden; the walk sets blocks and digs); mode6's walk from its ledge found none in its search's time.
  // The perch's case is the one with no way but the boat: the kit without its blocks.
  const BLOCKS = new Set(["cobblestone", "white_wool", "sand"]);
  const bare = sand.filter(([item]) => !BLOCKS.has(item));
  const cases: Array<[string, boolean, ReadonlyArray<readonly [string, number]>]> = ASKED.includes("blocks")
    ? [["mode6 kit, off", false, sand], ["mode6 kit, on", true, sand], ["down1 kit", true, [...sand, ["water_bucket", 1], ["oak_boat", 1]]]]
    : [["no blocks, off", false, bare], ["no blocks, on", true, bare], ["no blocks, a boat", true, [...bare, ["water_bucket", 1], ["oak_boat", 1]]]];
  for (const [name, craft, items] of cases) {
    dropBoatKnobs.craft = craft;
    forgetDropBoatTries(bot);
    await arena.cmd("kill @e[type=minecraft:warden]");
    await arena.cmd("kill @e[type=minecraft:oak_boat]");
    await kit(items);
    await world(`tp {bot} ${feet.x + 0.5} ${feet.y} ${feet.z + 0.5}`);
    await eventually(() => Math.abs(bot.entity.position.y - feet.y) < 0.1 && bot.entity.onGround, "on the perch", 10000);
    await sleep(2000);
    out[name] = await walk(goal);
  }
  clearInterval(wardens);
  await arena.cmd("kill @e[type=minecraft:warden]");
  setTaskModes(bot, []);
  setPerception(bot, OPEN);
  console.log(`MEASURE down1 city ${JSON.stringify(out)}`);
  await world(`fill ${perch.x - 1} ${perch.y} ${perch.z - 1} ${perch.x + 1} ${perch.y} ${perch.z + 1} minecraft:air`);
  await world(`tp {bot} ${xyz(arena.at(0, 0, 0))}`);
  if (ASKED.includes("blocks")) return;
  const off = out["no blocks, off"] as { status: string; boats: number };
  const on = out["no blocks, on"] as { status: string; there: boolean; hurt: number; boats: number };
  const kitted = out["no blocks, a boat"] as { status: string; there: boolean; hurt: number; boats: number };
  assert.notEqual(off.status, "ok", "the line: no way down");
  assert.deepEqual([on.status, on.there, on.hurt, on.boats], ["ok", true, 0, 1], "the boat crafted, ridden down, picked up again");
  assert.deepEqual([kitted.status, kitted.there, kitted.hurt, kitted.boats], ["ok", true, 0, 1], "the kit's boat ridden down");
});
