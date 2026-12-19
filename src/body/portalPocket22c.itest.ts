// Round 22c on the server (docs/phases/22c.md, portalPocket.ts): z22c's arrival portal ringed by lava falls, and the frame block
// dug that let the lava in. The place: the fixture 22c-z22c-portal (z22c's Nether round its arrival portal, read offline from
// run-01.world as the run left it, the bot's blocks taken out and what it dug put back, the running lava round the portal taken
// out to run in again from the falls over it), laid where it lies in the test server's Nether; the portal lit after the lay.
// The bot comes in as the run's did: through a lit portal in the overworld's sky at (392, 151, -728), whose way leads to the
// place's portal (392 / 8 = 49, -728 / 8 = -91), with mc.enterPortal() (the arrival's cooldown renewing in the portal, the
// arrival's covers and steps out of api.ts), in the End run (setEndRun: the way back held, 13h), the run's kit at 165.85 min
// (iron armour, the shield, 131 cobblestone, two iron pickaxes, 46 meals; a golden helmet worn in place of the iron one, so the
// nether_gold reflex's strip mine stays out of the measure), vanilla perception, the reflexes and the standstill watch on.
// POCKET22C_ARM: line (every pocketKnobs off), fix (all on, the default) or env (as the env switches set them, POCKET22C_COVER,
// _FRAME, _WALL, _WAY). A MAP line after each trip draws the cells round the portal as the client has them. POCKET22C_REPS: reps of each case (default 3). POCKET22C_CELL: east (the run's cell, default) or west. POCKET22C_CASE, a comma list (default arrival):
//   arrival  mc.enterPortal() into the place, then the model's mc.goTo({ x: 54, y: 38, z: -90 }) to the open netherrack east of
//            the portal (90 s). Measured: whether the bot stood out of the portal after the trip, the trip's seconds, the walk's
//            outcome and seconds, deaths, the lowest health, the samples in lava (every 100 ms), the cobblestone placed.
//   frame    the arrival as the line's (cover and way off whatever the arm: the run's lava in front of the portal's cells at
//            the head's height, the bot in the portal), then the model's program of 216.1 min: mc.mine({ x: 50, y: 37, z: -91 }, { allowNoDrop: true })
//            beside a mc.wait(120000), and 20 s after it. Measured: how the program ended, whether the frame broke, deaths, the
//            lowest health, the samples in lava, escape_lava's lines.
// Run (one job at a time, behind the gate): POCKET22C_ARM=line npm run test:file -- --keep src/body/portalPocket22c.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { setEndRun } from "./bowLock";
import { ironReserveKnobs } from "./ironReserve";
import { forgetLavaEscapes, inLavaNow } from "./lavaEscape";
import { firstNetherFoodKnobs } from "./netherFirstFood";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { pocketKnobs } from "./portalPocket";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

ironReserveKnobs.gate = false;
firstNetherFoodKnobs.gate = false;

const CASES = (process.env.POCKET22C_CASE ?? "arrival").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.POCKET22C_REPS ?? 3);
const ARM = (process.env.POCKET22C_ARM ?? "fix").trim().toLowerCase();
const TAG = "pocket22c";
const ENV_KNOBS = { ...pocketKnobs };

function setArm(): void {
  for (const k of Object.keys(pocketKnobs) as Array<keyof typeof pocketKnobs>) pocketKnobs[k] = ARM === "env" ? ENV_KNOBS[k] : ARM !== "line";
}

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const overworld = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

const SITE = readSite("22c-z22c-portal");
/** The box put back before each rep (the bot's work and the lava round the portal). */
const NEAR = { x0: 42, x1: 58, y0: 33, y1: 45, z0: -98, z1: -84 };
/** The portal's cells (axis x), lit after a lay. */
const CELLS = { x0: 48, x1: 49, y0: 37, y1: 39, z: -91 };
/** The overworld's portal leading to it: the frame's bottom row at y 150, its cells x 392 to 393, y 151 to 153, z -728. */
const OW = { x0: 391, x1: 394, y: 150, z: -728 };
/** POCKET22C_CELL: the portal cell the bot comes in at, east (x 49, the run's: it stood at (49.2, 37, -90.5)) or west (x 48). */
const CELL = (process.env.POCKET22C_CELL ?? "east").trim().toLowerCase();
const OW_STAND = { x: CELL === "west" ? 392.5 : 393.5, y: 151, z: -725.5 };
const WALK_TO = { x: 54, y: 38, z: -90 };
const FRAME = { x: 50, y: 37, z: -91 };

/** z22c's inventory at 165.85 min (worn: iron chest, legs and boots, a golden helmet in place of the iron one, a shield). */
const KIT: Array<[string, number]> = [
  ["cobblestone", 64], ["cobblestone", 64], ["cobblestone", 3], ["iron_pickaxe", 1], ["iron_pickaxe", 1], ["iron_sword", 1], ["shield", 2], ["cooked_porkchop", 17], ["cooked_beef", 16],
  ["cooked_mutton", 13], ["water_bucket", 1], ["flint_and_steel", 1], ["jungle_boat", 2], ["gold_ingot", 3], ["raw_gold", 1], ["coal", 24], ["oak_log", 21], ["iron_ingot", 10],
  ["gravel", 16], ["arrow", 17], ["jungle_door", 3], ["crafting_table", 1], ["iron_helmet", 1]
];

/** The fixture cut to a box (its rows and runs inside it). */
function cut(site: SiteFixture, b: typeof NEAR): SiteFixture {
  const K = site.kept;
  const rows: SiteFixture["rows"] = [];
  for (const [y, z, runs] of site.rows) {
    if (y < b.y0 || y > b.y1 || z < b.z0 || z > b.z1) continue;
    const out: Array<[number, number, number]> = [];
    for (const [dx, length, i] of runs) {
      const x0 = Math.max(K.x0 + dx, b.x0);
      const x1 = Math.min(K.x0 + dx + length - 1, b.x1);
      if (x1 >= x0) out.push([x0 - b.x0, x1 - x0 + 1, i]);
    }
    rows.push([y, z, out]);
  }
  return { ...site, kept: { x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, z0: b.z0, z1: b.z1 }, rows };
}
const NEAR_SITE = cut(SITE, NEAR);

before(async () => {
  arena = await openArena("Pocket22c");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd("time set day");
  // The place, whole, once; the overworld's portal.
  const commands = await laySite(nether, SITE);
  console.log(`${TAG}: laid the place (${commands} commands)`);
  await overworld(`forceload add ${OW.x0 - 8} ${OW.z - 8} ${OW.x1 + 8} ${OW.z + 8}`);
  await overworld(`fill ${OW.x0 - 4} ${OW.y + 1} ${OW.z - 5} ${OW.x1 + 4} ${OW.y + 8} ${OW.z + 5} minecraft:air`);
  await overworld(`fill ${OW.x0 - 4} ${OW.y} ${OW.z - 5} ${OW.x1 + 4} ${OW.y} ${OW.z + 5} minecraft:stone`);
  await overworld(`fill ${OW.x0} ${OW.y} ${OW.z} ${OW.x1} ${OW.y + 4} ${OW.z} minecraft:obsidian`);
  await overworld(`fill ${OW.x0 + 1} ${OW.y + 1} ${OW.z} ${OW.x1 - 1} ${OW.y + 3} ${OW.z} minecraft:air`);
  await overworld(`fill ${OW.x0 + 1} ${OW.y + 1} ${OW.z} ${OW.x1 - 1} ${OW.y + 3} ${OW.z} minecraft:nether_portal[axis=x]`);
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) {
    setPerception(arena.bot, OPEN);
    setEndRun(arena.bot, false);
  }
  for (const k of Object.keys(pocketKnobs) as Array<keyof typeof pocketKnobs>) pocketKnobs[k] = ENV_KNOBS[k];
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await home().catch(() => undefined);
  await unloadSite(nether, SITE).catch(() => undefined);
  await overworld(`forceload remove ${OW.x0 - 8} ${OW.z - 8} ${OW.x1 + 8} ${OW.z + 8}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** In the overworld on the platform before the sky's portal. */
async function home(): Promise<void> {
  const bot = arena.bot;
  await overworld(`tp ${bot.username} ${OW_STAND.x} ${OW_STAND.y} ${OW_STAND.z} 0 0`);
  await eventually(() => /overworld/.test(String(bot.game.dimension)) && Math.hypot(bot.entity.position.x - OW_STAND.x, bot.entity.position.z - OW_STAND.z) < 0.5, "on the overworld's platform", 30000);
  await sleep(1500);
}

/** The place round the portal put back and the portal lit; the lava left to run in from the falls over it. */
async function putBack(): Promise<void> {
  await laySite(nether, NEAR_SITE);
  await nether(`fill ${CELLS.x0} ${CELLS.y0} ${CELLS.z} ${CELLS.x1} ${CELLS.y1} ${CELLS.z} minecraft:nether_portal[axis=x]`);
  const lit = await nether(`execute if block ${CELLS.x0} ${CELLS.y0 + 1} ${CELLS.z} minecraft:nether_portal`);
  assert.match(lit, /passed/i, `the place's portal lit: ${lit}`);
  const K = SITE.kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0},dz=${K.z1 - K.z0}]`).catch(() => undefined);
  // The falls run down the portal's faces again (the lava's tick in the Nether is half a second a cell). The lay fills the box
  // with netherrack first, and the fall from over the box landed on its top meanwhile and ran out sideways: lava beside a fall
  // (in the air beside it, or on the frame's top beside its landing) stays for good then, fed by the fall (the game keeps lava
  // where a neighbour feeds it, wherever it would not have spread to), and falls down all three columns of both faces and the
  // frame's west side (seen). So the running lava round the portal and round the fall over it is taken out again after the lay,
  // the fall itself (x 48, z -91, y 42 to 90) kept, to run in from the fall alone, as onto the new portal in the run: down the
  // faces of the west column only (the run's world as it was left has it so). Checked: lava over the floor at x 48 alone.
  const settled = (c: string): boolean => c.split(" ").filter(Boolean).every((k) => {
    const [x, y] = k.split(",").map(Number);
    return y < 38 || x === 48;
  });
  let cells = "";
  let tries = 0;
  do {
    for (const box of ["44 37 -95 53 41 -87", "44 42 -95 53 90 -92", "44 42 -90 53 90 -87", "44 42 -91 47 90 -91", "49 42 -91 53 90 -91"]) {
      await nether(`fill ${box} minecraft:air replace minecraft:lava`);
    }
    await sleep(8000);
    cells = await lavaInFront();
    tries++;
  } while (!settled(cells) && tries < 3);
  console.log(`LAVA ${TAG} arm=${ARM} put back (${settled(cells) ? "settled" : "NOT settled"}, ${tries} clearing(s); the server's lava in front of the portal, x 46 to 50, y 37 to 41, z -92 to -90): ${cells}`);
}

async function giveKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  const total = KIT.reduce((s, [, n]) => s + n, 0);
  await eventually(() => bot.inventory.items().reduce((s, i) => s + i.count, 0) >= total, "the kit", 10000);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield", "the shield on", 8000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
}

const cobble = (): number => arena.bot.inventory.items().filter((i) => i.name === "cobblestone").reduce((n, i) => n + i.count, 0);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const at = (p: Vec3Like): string => `(${r1(p.x)}, ${r1(p.y)}, ${r1(p.z)})`;
const inPortal = (): boolean => {
  const feet = arena.bot.entity.position.floored();
  return arena.bot.blockAt(feet)?.name === "nether_portal" || arena.bot.blockAt(feet.offset(0, 1, 0))?.name === "nether_portal";
};

/** The cells round the portal as the client has them (y 36 to 40, x 45 to 53, z -94 to -88): one line a level, rows north to south. */
function mapAround(y0 = 36, y1 = 41): string {
  const bot = arena.bot;
  const sym = (x: number, y: number, z: number): string => {
    const b = bot.blockAt(new Vec3(x, y, z));
    if (!b) return "?";
    if (b.name === "lava") {
      const level = Number((b.getProperties() as { level?: number }).level ?? 0);
      return level === 0 ? "L" : level >= 8 ? "v" : String(level);
    }
    const p = bot.entity?.position;
    if (p && Math.floor(p.x) === x && Math.floor(p.z) === z && (Math.floor(p.y + 0.2) === y || Math.floor(p.y + 0.2) + 1 === y)) return "@";
    return ({ air: ".", cave_air: ".", netherrack: "#", obsidian: "O", nether_portal: "P", cobblestone: "c", fire: "f", magma_block: "m" } as Record<string, string>)[b.name] ?? "?";
  };
  const lines: string[] = [];
  for (let y = y0; y <= y1; y++) {
    const rows: string[] = [];
    for (let z = -94; z <= -88; z++) {
      let row = "";
      for (let x = 45; x <= 53; x++) row += sym(x, y, z);
      rows.push(row);
    }
    lines.push(`y${y}:${rows.join("|")}`);
  }
  return lines.join(" ");
}

/** The lava cells in front of the portal's faces as the server has them (the bot is in the overworld then). */
async function lavaInFront(): Promise<string> {
  const cells: string[] = [];
  for (const z of [-92, -91, -90]) {
    for (let y = 37; y <= 41; y++) {
      for (let x = 46; x <= 50; x++) {
        if (z === -91 && x >= 47 && x <= 50 && y <= 40) continue;
        if (/passed/i.test(await nether(`execute if block ${x} ${y} ${z} minecraft:lava`))) cells.push(`${x},${y},${z}`);
      }
    }
  }
  return cells.join(" ");
}

/** A watch over the rep: the lowest health, the samples in lava, the lava_escape lines. */
function watch(): { stop: () => { lowest: number; lava: number; said: string[] } } {
  const bot = arena.bot;
  let lowest = bot.health;
  let lava = 0;
  const said: string[] = [];
  const onSaid = (what: string): void => {
    // The cells round the portal as escape_lava's first plan read them (y 36 to 41).
    if (said.length === 0 && bot.entity) said.push(`map at the start: ${mapAround()}`);
    said.push(what);
  };
  bot.on("lava_escape" as never, onSaid as never);
  const timer = setInterval(() => {
    if (!bot.entity) return;
    lowest = Math.min(lowest, bot.health);
    if (inLavaNow(bot)) lava++;
  }, 100);
  return {
    stop: () => {
      clearInterval(timer);
      bot.removeListener("lava_escape" as never, onSaid as never);
      return { lowest: r1(lowest), lava, said };
    }
  };
}

/** Into the place: the rep's start, the trip, and what the trip came to. */
async function arrive(coverLine: boolean): Promise<{ status: string; message: string; arrival: string; seconds: number; inPortal: boolean; dimension: string; at: string }> {
  const bot = arena.bot;
  await quiet();
  await home();
  await putBack();
  await giveKit();
  forgetLavaEscapes(bot);
  setEndRun(bot, true);
  setArm();
  // The frame case's arrival as the line's (the covers on the landings, no walk out): the run's lava in front of the cells.
  if (coverLine) {
    pocketKnobs.cover = false;
    pocketKnobs.way = false;
  }
  arena.body.reflexes.start();
  const t0 = Date.now();
  const trip = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 120000, standstill: true });
  const value = trip.value as { arrival?: string } | undefined;
  return {
    status: trip.status,
    message: trip.error?.message ?? "",
    arrival: value?.arrival ?? "",
    seconds: r1((Date.now() - t0) / 1000),
    inPortal: bot.entity ? inPortal() : false,
    dimension: String(bot.game.dimension).replace(/^minecraft:/, ""),
    at: bot.entity ? at(bot.entity.position) : "dead"
  };
}

test("22c arrival: out of the portal ringed by the falls, and on to the open netherrack", { skip: !CASES.includes("arrival") }, async () => {
  for (let rep = 1; rep <= REPS; rep++) {
    const before = deaths;
    const seen = watch();
    const blocks0 = 131;
    const ways: string[] = [];
    const onWay = (d: unknown): void => {
      ways.push(JSON.stringify(d));
    };
    arena.bot.on("pocket_way" as never, onWay as never);
    const trip = await arrive(false);
    arena.bot.removeListener("pocket_way" as never, onWay as never);
    const map = /nether/.test(trip.dimension) && arena.bot.entity ? mapAround() : "";
    let walk = { status: "none", seconds: 0, message: "" };
    if (/nether/.test(trip.dimension) && arena.bot.health > 0) {
      const t1 = Date.now();
      const r = await arena.body.runProgram(`return await mc.goTo(${JSON.stringify(WALK_TO)});`, { timeoutMs: 90000, standstill: true });
      walk = { status: r.status, seconds: r1((Date.now() - t1) / 1000), message: (r.error?.message ?? "").slice(0, 300) };
    }
    const out = seen.stop();
    const p = arena.bot.entity?.position;
    const there = p ? Math.hypot(p.x - (WALK_TO.x + 0.5), p.z - (WALK_TO.z + 0.5)) : NaN;
    console.log(
      `MEASURE ${TAG} arrival arm=${ARM} knobs=${JSON.stringify(pocketKnobs)} rep=${rep} trip=${trip.status} tripS=${trip.seconds} outOfPortal=${!trip.inPortal} tripAt=${trip.at} dimension=${trip.dimension} ` +
        `walk=${walk.status} walkS=${walk.seconds} end=${p ? at(p) : "dead"} offTarget=${r1(there)} died=${deaths - before} lowest=${out.lowest} lavaSamples=${out.lava} placed=${blocks0 - cobble()} ` +
        `arrival=${JSON.stringify(trip.arrival)} tripError=${JSON.stringify(trip.message.slice(0, 200))} walkError=${JSON.stringify(walk.message)} escape=${JSON.stringify(out.said.slice(0, 6))} pocketWay=${JSON.stringify(ways)}`
    );
    console.log(`MAP ${TAG} arm=${ARM} rep=${rep} after the trip (x 45 to 53 across, z -94 to -88 down, y 36 to 41; @ the bot): ${map}`);
    await quiet();
  }
});

test("22c frame: the frame block beside the bot dug with the lava in front of the portal's cells", { skip: !CASES.includes("frame") }, async () => {
  for (let rep = 1; rep <= REPS; rep++) {
    const before = deaths;
    const trip = await arrive(true);
    if (!/nether/.test(trip.dimension) || arena.bot.health <= 0) {
      console.log(`MEASURE ${TAG} frame arm=${ARM} rep=${rep} no arrival: ${JSON.stringify(trip)}`);
      continue;
    }
    setArm();
    console.log(`MAP ${TAG} frame arm=${ARM} rep=${rep} after the trip: ${mapAround()}`);
    const lavaNear = [-92, -90].flatMap((z) => [37, 38, 39].flatMap((y) => [48, 49].map((x) => arena.bot.blockAt(new Vec3(x, y, z))?.name === "lava" ? `${x},${y},${z}` : []))).flat();
    const seen = watch();
    const t1 = Date.now();
    const code = `const mining=mc.mine(${JSON.stringify(FRAME)},{allowNoDrop:true}); const waiting=mc.wait(120000); const [m,w]=await Promise.all([mining,waiting]); log('mine',m,'wait',w); return mc.blockAt(${JSON.stringify(FRAME)});`;
    const r = await arena.body.runProgram(code, { timeoutMs: 150000, standstill: true });
    const programS = r1((Date.now() - t1) / 1000);
    const broke = (await nether(`execute if block ${FRAME.x} ${FRAME.y} ${FRAME.z} minecraft:obsidian`)).match(/passed/i) === null;
    // What came after it: the reflexes on, 20 s.
    const tAfter = Date.now();
    while (Date.now() - tAfter < 20000 && deaths === before) await sleep(200);
    const out = seen.stop();
    const p = arena.bot.entity?.position;
    console.log(
      `MEASURE ${TAG} frame arm=${ARM} knobs=${JSON.stringify(pocketKnobs)} rep=${rep} tripAt=${trip.at} lavaInFront=${lavaNear.length} program=${r.status} programS=${programS} code=${r.error?.code ?? ""} broke=${broke} ` +
        `died=${deaths - before} lowest=${out.lowest} lavaSamples=${out.lava} end=${p ? at(p) : "dead"} error=${JSON.stringify((r.error?.message ?? "").slice(0, 400))} escape=${JSON.stringify(out.said.slice(0, 9))}`
    );
    await quiet();
  }
});
