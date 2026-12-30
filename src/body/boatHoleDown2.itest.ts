// Round down2 (docs/phases/down2.md): goTo down from the ceiling of a hall, where the model's mc.digDown came out in mode8's
// runs at an ancient city (docs/phases/mode8.md, section 5): a stair one block wide, the floor whole round the bot, the hall's
// air under it. 18b's boat edge made in the floor (boatHole.ts), in the Overworld from a floor over a drop. Each case with the
// knob off (DOWN2's line: boatHoleKnobs.overworld off) and on.
//
// Probes (DOWN2PROBE, comma-separated):
//  - "sky": mode8's C place in small, in the sky: a hall of stone 29 high under a ceiling of deepslate one thick, rock over it,
//    and a stair cut into the rock down to the ceiling's last layer; the bot on that last step, the vanilla profile, the
//    deep dark's kit as mode8's C run had it; mc.goTo to the hall's floor straight below, and to a place on it 13 across.
//    And with no boat, the kit's logs: down1's boat crafted for the edge goTo makes.
//  - "c": city C of the tests' seed at the place of mode8's C run (its stair at x -12227 from y -19 down to the bot's cell
//    (-12227, -24, -4222), cut as the run's mc.digDown left it); mc.goTo to (-12226, -50, -4226), the model's goal. Wardens
//    the work calls are taken away by command.
//  - "e": city E of the tests' seed at the place of mode8's first E run that stood on sculk over the hall (-15722, -31, -4032);
//    the cells of the bot's body cut where they are not air; mc.goTo to (-15722, -50, -4032), the model's goal.
//
//  - "mend": the two mends after the round's runs with the model, at the sky's hall: a stone pickaxe with 2 uses left
//    (the run at C dug with one that broke in the made edge's dig, which then ended "did not finish within 6 s"), the
//    knob digAgain off and on; and goTo for a goal 14 over the hall's floor (every ride lands under its lowest), then within
//    the minute goTo to the floor (the run's two calls, -40 then -47), refusalKnobs.byLowest off and on.
//
//   DOWN2PROBE=sky,c,e,mend npm run test:file -- src/body/boatHoleDown2.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { boatDownEvents, refusalKnobs } from "./boatDrop";
import { boatHoleKnobs, dropUnderFloor } from "./boatHole";
import { forgetDropBoatTries } from "./dropBoat";
import { ActionError } from "./errors";
import { inventoryCount } from "./items";
import { goTo } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setTaskModes } from "./taskMode";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const ASKED = (process.env.DOWN2PROBE ?? "sky").split(",").map((p) => p.trim());
const skip = (probe: string): { skip: boolean } => ({ skip: !ASKED.includes(probe) });
let arena: Arena;
const holes: string[] = [];

before(async () => {
  arena = await openArena("Down2Bot");
  (arena.bot as unknown as { on(event: string, f: (what: string) => void): void }).on("boat_hole", (what) => holes.push(what));
  await arena.cmd("gamerule spawn_mobs false");
});
after(async () => {
  setPerception(arena.bot, OPEN);
  setTaskModes(arena.bot, []);
  boatHoleKnobs.overworld = true;
  boatHoleKnobs.digAgain = true;
  refusalKnobs.byLowest = true;
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("effect clear {bot}").catch(() => undefined);
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const world = (command: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${command}`);
const round = (p: Vec3Like): Vec3Like => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, z: Math.round(p.z * 10) / 10 });
const name = (x: number, y: number, z: number): string => arena.bot.blockAt(new Vec3(x, y, z), false)?.name ?? "unloaded";
const floorCells = (x: number, y: number, z: number): { name: string; full: boolean } | null => {
  const b = arena.bot.blockAt(new Vec3(x, y, z), false);
  return b ? { name: b.name, full: b.boundingBox === "block" } : null;
};

/** mode8's C kit (the deep dark's, down1's), with or without its boat. */
function kitOf(boat: boolean): Array<[string, number]> {
  const items: Array<[string, number]> = [["diamond_sword", 1], ["diamond_pickaxe", 1], ["stone_pickaxe", 1], ["cobblestone", 64], ["white_wool", 64], ["sand", 16], ["cooked_beef", 32], ["oak_log", 8], ["crafting_table", 1], ["water_bucket", 1]];
  return boat ? [...items, ["oak_boat", 1]] : items;
}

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
  const madeFrom = holes.length;
  const health = bot.health;
  const t0 = Date.now();
  let status = "ok";
  let words = "";
  try {
    const r = await goTo(arena.body.context(), to, { range: 3, timeoutMs: 120_000 });
    words = JSON.stringify({ way: r.way ?? null, boat: r.boat ?? null }).slice(0, 400);
  } catch (error) {
    status = error instanceof ActionError ? error.code : "error";
    words = (error instanceof Error ? error.message : String(error)).slice(-600);
  }
  await sleep(1500);
  const p = bot.entity.position;
  return {
    status,
    seconds: Math.round((Date.now() - t0) / 100) / 10,
    at: round(p),
    there: Math.hypot(p.x - (to.x + 0.5), p.z - (to.z + 0.5)) <= 4 && Math.abs(p.y - to.y) <= 4,
    hurt: Math.round((health - bot.health) * 10) / 10,
    boats: inventoryCount(bot, "oak_boat"),
    logs: inventoryCount(bot, "oak_log"),
    made: holes.slice(madeFrom).map((h) => h.slice(0, 240)),
    events: boatDownEvents(bot).slice(cursor).map((e) => e.slice(9, 200)),
    words
  };
}

async function standAt(feet: Vec3Like): Promise<void> {
  const bot = arena.bot;
  await world(`tp {bot} ${feet.x + 0.5} ${feet.y} ${feet.z + 0.5}`);
  await eventually(() => Math.abs(bot.entity.position.y - feet.y) < 0.1 && bot.entity.onGround, "on the step", 10000);
  await sleep(1500);
}

/** The sky's hall: its floor at Y0, its air 29 high, the ceiling's last layer at Y0 + 30, rock to Y0 + 38. */
const SKY = { x: 8370, y: 120, z: 8300 };
const HALF = 12;

test("down2 sky: a stair that comes out in a hall's ceiling, the line and the made edge", skip("sky"), async () => {
  const bot = arena.bot;
  const { x: X, y: Y0, z: Z } = SKY;
  await arena.cmd("gamemode spectator {bot}");
  await world(`tp {bot} ${X + 0.5} ${Y0 + 45} ${Z + 0.5}`);
  await sleep(4000);
  const built = [
    await world(`fill ${X - HALF} ${Y0 - 1} ${Z - HALF} ${X + HALF} ${Y0 + 40} ${Z + HALF} minecraft:air`),
    await world(`fill ${X - HALF} ${Y0} ${Z - HALF} ${X + HALF} ${Y0} ${Z + HALF} minecraft:stone`),
    await world(`fill ${X - HALF} ${Y0 + 30} ${Z - HALF} ${X + HALF} ${Y0 + 38} ${Z + HALF} minecraft:deepslate`)
  ];
  // The stair: five steps down toward +z, each cell three high, the last on the ceiling's last layer.
  for (let step = 0; step <= 4; step++) built.push(await world(`fill ${X} ${Y0 + 35 - step} ${Z - 4 + step} ${X} ${Y0 + 37 - step} ${Z - 4 + step} minecraft:air`));
  console.log(`MEASURE down2 sky built ${JSON.stringify(built.map((b) => b.slice(0, 60)))}`);
  const feet = { x: X, y: Y0 + 31, z: Z };
  await arena.cmd("gamemode survival {bot}");
  setPerception(bot, VANILLA);
  setTaskModes(bot, ["deep_dark"]);
  const below = { x: X, y: Y0 + 1, z: Z };
  const across = { x: X + 9, y: Y0 + 1, z: Z + 9 };
  const cases: Array<[string, boolean, boolean, Vec3Like]> = [
    ["off", false, true, below],
    ["on", true, true, below],
    ["on, 13 across", true, true, across],
    ["on, no boat", true, false, below]
  ];
  const out: Record<string, unknown> = {};
  for (const [label, on, boat, goal] of cases) {
    boatHoleKnobs.overworld = on;
    forgetDropBoatTries(bot);
    await arena.cmd("kill @e[type=minecraft:oak_boat]");
    await arena.cmd("kill @e[type=minecraft:item]");
    // The stair as cut (a case before dug its hole and room).
    await world(`fill ${X - HALF} ${Y0 + 30} ${Z - HALF} ${X + HALF} ${Y0 + 38} ${Z + HALF} minecraft:deepslate`);
    for (let step = 0; step <= 4; step++) await world(`fill ${X} ${Y0 + 35 - step} ${Z - 4 + step} ${X} ${Y0 + 37 - step} ${Z - 4 + step} minecraft:air`);
    await kit(kitOf(boat));
    await standAt(feet);
    const drop = dropUnderFloor(floorCells, bot.entity.position, -64);
    out[label] = { drop, ...(await walk(goal)) };
    console.log(`MEASURE down2 sky ${label} ${JSON.stringify(out[label])}`);
  }
  boatHoleKnobs.overworld = true;
  setTaskModes(bot, []);
  setPerception(bot, OPEN);
  await world(`fill ${X - HALF} ${Y0 - 1} ${Z - HALF} ${X + HALF} ${Y0 + 40} ${Z + HALF} minecraft:air`);
  const off = out.off as { status: string; words: string };
  assert.notEqual(off.status, "ok", "the line: no way down");
  for (const label of ["on", "on, 13 across", "on, no boat"]) {
    const r = out[label] as { status: string; there: boolean; hurt: number; boats: number };
    assert.deepEqual([r.status, r.there, r.hurt, r.boats], ["ok", true, 0, 1], `${label}: down by boat, unhurt, the boat picked up again`);
  }
});

/** A place of the tests' seed: its chunks loaded from over it, the bot in spectator meanwhile. */
async function loadOver(x: number, y: number, z: number): Promise<void> {
  await arena.cmd("gamemode spectator {bot}");
  await world(`tp {bot} ${x + 0.5} ${y} ${z + 0.5}`);
  await sleep(6000);
}

/** The cells round a cell, a row a level, for the MEASURE line (# full, . open, ? unloaded, ~ a fluid). */
function around(c: Vec3Like, r = 3, ys: number[] = [1, 0, -1, -2]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const dy of ys) {
    const rows: string[] = [];
    for (let dz = -r; dz <= r; dz++) {
      let row = "";
      for (let dx = -r; dx <= r; dx++) {
        const b = floorCells(c.x + dx, c.y + dy, c.z + dz);
        row += !b ? "?" : /water|lava/.test(b.name) ? "~" : b.full ? "#" : ".";
      }
      rows.push(row);
    }
    out[String(c.y + dy)] = rows;
  }
  return out;
}

async function cityCase(tag: string, feet: Vec3Like, goal: Vec3Like, cut: Vec3Like[]): Promise<void> {
  const bot = arena.bot;
  await loadOver(feet.x, feet.y + 2, feet.z);
  const before = { floor: name(feet.x, feet.y - 1, feet.z), feet: name(feet.x, feet.y, feet.z), head: name(feet.x, feet.y + 1, feet.z), around: around(feet) };
  const wardens = setInterval(() => void arena.cmd("kill @e[type=minecraft:warden]").catch(() => undefined), 2000);
  setTaskModes(bot, ["deep_dark"]);
  setPerception(bot, VANILLA);
  const out: Record<string, unknown> = { before };
  try {
    for (const on of [false, true]) {
      boatHoleKnobs.overworld = on;
      forgetDropBoatTries(bot);
      await arena.cmd("gamemode spectator {bot}");
      await arena.cmd("kill @e[type=minecraft:oak_boat]");
      await arena.cmd("kill @e[type=minecraft:warden]");
      for (const c of cut) await world(`setblock ${c.x} ${c.y} ${c.z} minecraft:air`);
      await arena.cmd("gamemode survival {bot}");
      await kit(kitOf(true));
      await standAt(feet);
      const drop = dropUnderFloor(floorCells, bot.entity.position, -64);
      out[on ? "on" : "off"] = { drop, around: around(feet, 2, [0, -1]), ...(await walk(goal)) };
      console.log(`MEASURE down2 ${tag} ${on ? "on" : "off"} ${JSON.stringify(out[on ? "on" : "off"])}`);
    }
  } finally {
    clearInterval(wardens);
    await arena.cmd("kill @e[type=minecraft:warden]");
    boatHoleKnobs.overworld = true;
    setTaskModes(bot, []);
    setPerception(bot, OPEN);
  }
  console.log(`MEASURE down2 ${tag} before ${JSON.stringify(before)}`);
  const off = out.off as { status: string };
  const on = out.on as { status: string; hurt: number; boats: number; made: string[]; at: Vec3Like };
  assert.notEqual(off.status, "ok", "the line: no way down");
  assert.ok(on.made.some((m) => m.startsWith("made")), "a boat edge made");
  assert.ok(on.at.y < feet.y - 8, `down: ${JSON.stringify(on.at)}`);
  assert.deepEqual([on.hurt, on.boats], [0, 1], "unhurt, the boat picked up again");
}

test("down2 c: the stair of mode8's C run in city C's hall ceiling", skip("c"), async () => {
  // The run's second mc.digDown: from (-12227, -19, -4226) down to the bot's cell (-12227, -24, -4222), a step straight down
  // and four toward +z, each cell three high (the run's states, floored).
  const steps: Vec3Like[] = [{ x: -12227, y: -19, z: -4226 }, { x: -12227, y: -20, z: -4226 }, { x: -12227, y: -21, z: -4225 }, { x: -12227, y: -22, z: -4224 }, { x: -12227, y: -23, z: -4223 }, { x: -12227, y: -24, z: -4222 }];
  const cut = steps.flatMap((s) => [0, 1, 2].map((dy) => ({ x: s.x, y: s.y + dy, z: s.z })));
  await cityCase("c", { x: -12227, y: -24, z: -4222 }, { x: -12226, y: -50, z: -4226 }, cut);
});

test("down2 e: the sculk over city E's hall where mode8's first E run stood", skip("e"), async () => {
  const feet = { x: -15722, y: -31, z: -4032 };
  await cityCase("e", feet, { x: -15722, y: -50, z: -4032 }, [feet, { ...feet, y: feet.y + 1 }]);
});

test("down2 mend: a pickaxe that breaks in the made edge's dig, and a lower goal after a refusal", skip("mend"), async () => {
  const bot = arena.bot;
  const { x: X, y: Y0, z: Z } = SKY;
  await arena.cmd("gamemode spectator {bot}");
  await world(`tp {bot} ${X + 0.5} ${Y0 + 45} ${Z + 0.5}`);
  await sleep(4000);
  await world(`fill ${X - HALF} ${Y0 - 1} ${Z - HALF} ${X + HALF} ${Y0 + 40} ${Z + HALF} minecraft:air`);
  await world(`fill ${X - HALF} ${Y0} ${Z - HALF} ${X + HALF} ${Y0} ${Z + HALF} minecraft:stone`);
  const feet = { x: X, y: Y0 + 31, z: Z };
  const below = { x: X, y: Y0 + 1, z: Z };
  const high = { x: X, y: Y0 + 15, z: Z };
  await arena.cmd("gamemode survival {bot}");
  setPerception(bot, VANILLA);
  setTaskModes(bot, ["deep_dark"]);
  const ready = async (worn: boolean): Promise<void> => {
    forgetDropBoatTries(bot);
    await arena.cmd("gamemode spectator {bot}");
    await arena.cmd("kill @e[type=minecraft:oak_boat]");
    await arena.cmd("kill @e[type=minecraft:item]");
    await world(`fill ${X - HALF} ${Y0 + 30} ${Z - HALF} ${X + HALF} ${Y0 + 38} ${Z + HALF} minecraft:deepslate`);
    for (let step = 0; step <= 4; step++) await world(`fill ${X} ${Y0 + 35 - step} ${Z - 4 + step} ${X} ${Y0 + 37 - step} ${Z - 4 + step} minecraft:air`);
    await arena.cmd("gamemode survival {bot}");
    const items = kitOf(true).filter(([item]) => !worn || item !== "stone_pickaxe");
    await kit(items);
    if (worn) {
      await arena.cmd("give {bot} minecraft:stone_pickaxe[damage=129] 1");
      await eventually(() => inventoryCount(bot, "stone_pickaxe") >= 1, "the worn pickaxe", 8000);
    }
    await standAt(feet);
  };
  const out: Record<string, unknown> = {};
  try {
    for (const on of [false, true]) {
      boatHoleKnobs.digAgain = on;
      await ready(true);
      out[`pickaxe ${on ? "on" : "off"}`] = { ...(await walk(below)), stone: inventoryCount(bot, "stone_pickaxe") };
      console.log(`MEASURE down2 mend pickaxe ${on ? "on" : "off"} ${JSON.stringify(out[`pickaxe ${on ? "on" : "off"}`])}`);
    }
    boatHoleKnobs.digAgain = true;
    for (const on of [false, true]) {
      refusalKnobs.byLowest = on;
      // A refusal of a case before is forgotten after its minute.
      await sleep(62_000);
      await ready(false);
      const first = await walk(high);
      await standAt(feet);
      const second = await walk(below);
      out[`lower ${on ? "on" : "off"}`] = { first, second };
      console.log(`MEASURE down2 mend lower ${on ? "on" : "off"} ${JSON.stringify(out[`lower ${on ? "on" : "off"}`])}`);
    }
  } finally {
    boatHoleKnobs.digAgain = true;
    refusalKnobs.byLowest = true;
    setTaskModes(bot, []);
    setPerception(bot, OPEN);
    await world(`fill ${X - HALF} ${Y0 - 1} ${Z - HALF} ${X + HALF} ${Y0 + 40} ${Z + HALF} minecraft:air`);
  }
  const pickOn = out["pickaxe on"] as { status: string; there: boolean; hurt: number };
  assert.deepEqual([pickOn.status, pickOn.there, pickOn.hurt], ["ok", true, 0], "the pickaxe broken: the cell dug again, down by boat");
  const lowerOn = out["lower on"] as { first: { status: string }; second: { status: string; there: boolean; hurt: number } };
  assert.notEqual(lowerOn.first.status, "ok", "a goal over the hall's floor: every ride lands under its lowest");
  assert.deepEqual([lowerOn.second.status, lowerOn.second.there, lowerOn.second.hurt], ["ok", true, 0], "the floor asked within the minute: judged anew, down by boat");
});
