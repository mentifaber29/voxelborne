// Round mode6 (docs/phases/mode6.md): the ground round a sculk shrieker readied for the sand trap. Each probe is one
// MEASURE line; they assert only that their warden was there. Read the lines, not the green.
// The game's facts, the blocks set by command, the bot in survival mode on the shrieker (it shrieks every 10 s):
//  - "only": a carpet on every cell of the floor within 5 of the shrieker but one, T (3 east, 2 north). Where each
//    warden comes out, and after how many shrieks (each warden taken out by command as soon as it is seen; the warnings
//    stay at 4, so each shriek after the fourth calls one).
//  - "onTop": the same, the carpet on T too, and a pillar of stone 4 high at P (2 west, 1 south) with nothing on it: the
//    one place with a full block under a free cell is P's top, 5 over the floor.
//  - "over": the same, and a block of stone floating 3 over the floor at O (2 west, 1 south), the floor under it open:
//    the column has two cells with room over a full top, the floor's and the stone's top. Which one the wardens take.
//  - "ringCarpet": a warden summoned coming out of the ground (mode5's probe "emerge"); as it appears a carpet in the cell
//    east of it with one wool on the carpet, wool 2 high on its three other sides; the bot in creative mode and far.
//    Whether it stays in that ring for 32 s, and for 20 s more with three sand let fall in.
// The body's own hands, the bot in survival mode, a sculk sensor 3 blocks from it (no shrieker):
//  - "quiet": what the sensor hears: a cobblestone set (the control), a carpet set, the carpet dug, a walk of 3 blocks
//    standing over carpets, the same walk over stone (the control), each 4 s apart.
// The skill (sandTrap.ts mc.buryWarden), the body's own hands, the reflexes on, the bot in survival mode with 64 wool and
// 6 sand beside a shrieker on the ground "hall": a wall 8 high 3 north of the shrieker along the whole arena (a hall's
// side), five bottom slabs and two blocks 1 high on the floor within 5 of it, a sculk sensor 5 east and 4 south.
//  - "skill": one call of mc.buryWarden(): the room before (as the line counts it, as mode6 counts it, and as mode6
//    counts it once readied), the call's result or error, the carpets laid and where, the warden's place and whether the
//    trap fit there, the warnings during the readying, the lowest health. SKILLS times, the ground new each time.
//  - "skillLine": the same call with bury.ready, trapPlanKnobs.byColumn and trapPlanKnobs.carpets off.
// The real cities of the tests' seed (mode4's five), nothing set, the bot a spectator:
//  - "cities": at each city every sculk shrieker that calls a warden within 80 blocks of its middle: the room as the line
//    counts it, as mode6 counts it, and as mode6 counts it once the readying has laid its carpets (pure, from what the
//    bot reads), with the reasons of the places left.
// Env: MODE6TRAP (a comma list of the probes; default only,onTop,over,ringCarpet,quiet), WARDENS (the wardens of "only" and
// "onTop", default 3), SKILLS (the calls of "skill", default 1).
// Run: MODE6TRAP=only,onTop,ringCarpet,quiet npm run test:file -- src/body/sandTrapMode6.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { POSE, SHRIEK_EVENT, readWarden, warningState } from "./deepDark";
import { bury, forgetTrap, kindOfBlock, trapLog, spawnOfBlock } from "./sandTrap";
import { readyPlan, spawnPlaces, trapPlanKnobs, trapRoom, type Cell, type KindAt, type SpawnAt } from "./sandTrapPlan";
import { openArena, type Arena } from "./testing/arena";
import { sleep } from "./testing/helpers";

const ASKED = (process.env.MODE6TRAP ?? "only,onTop,over,ringCarpet,quiet").split(",").map((p) => p.trim());
const skip = (probe: string): { skip: boolean } => ({ skip: !ASKED.includes(probe) });
const WARDENS = Number(process.env.WARDENS ?? 3);
let arena: Arena;

before(async () => {
  arena = await openArena("Mode6TrapBot");
});
after(async () => {
  await arena?.cmd("execute in minecraft:overworld run kill @e[type=minecraft:warden]").catch(() => undefined);
  await arena?.cmd("effect clear {bot}").catch(() => undefined);
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.close();
});

const world = (command: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${command}`);
const xyz = (p: Vec3Like): string => `${p.x} ${p.y} ${p.z}`;
const r1 = (n: number): number => Math.round(n * 10) / 10;
const poseName = (pose: number | undefined): string => (pose === POSE.EMERGING ? "emerging" : pose === POSE.SNIFFING ? "sniffing" : pose === POSE.ROARING ? "roaring" : pose === POSE.DIGGING ? "digging" : String(pose ?? "?"));
const wardenOf = (): Entity | undefined => Object.values(arena.bot.entities).find((e) => e.name === "warden" && e.isValid);
const SHRIEKER = (): Vec3Like => arena.at(0, 0, 0);
const EMERGING = `{PersistenceRequired:1b,Brain:{memories:{"minecraft:is_emerging":{value:{},ttl:134L},"minecraft:dig_cooldown":{value:{},ttl:1200L}}}}`;

async function placeOf(near: Vec3Like): Promise<Vec3 | null> {
  const m = /entity data: \[(-?[\d.]+)d?, (-?[\d.]+)d?, (-?[\d.]+)d?\]/.exec(await world(`execute positioned ${xyz(near)} run data get entity @e[type=minecraft:warden,limit=1,sort=nearest] Pos`).catch(() => ""));
  return m ? new Vec3(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}

/** A carpet on every floor cell within 5 of the shrieker but `open` (cells relative to the shrieker). */
async function carpetsBut(open: Array<[number, number]>): Promise<void> {
  const s = SHRIEKER();
  await world(`fill ${s.x - 5} ${s.y} ${s.z - 5} ${s.x + 5} ${s.y} ${s.z + 5} minecraft:white_carpet`);
  await world(`setblock ${xyz(s)} minecraft:sculk_shrieker[can_summon=true]`);
  for (const [dx, dz] of open) await world(`setblock ${s.x + dx} ${s.y} ${s.z + dz} minecraft:air`);
}

/**
 * The bot stands on the shrieker until `wardens` wardens came out, or `ms` is over. Each warden's cell (relative to the
 * shrieker) and the shrieks heard before it; each warden taken out by command once its place is read.
 */
async function wardensCalled(wardens: number, ms: number): Promise<{ cells: string[]; shrieks: number; seconds: number }> {
  const { bot } = arena;
  const s = SHRIEKER();
  await arena.cmd("gamemode survival {bot}");
  await arena.cmd("effect give {bot} minecraft:resistance 900 4 true");
  await arena.cmd(`tp {bot} ${s.x + 0.5} ${s.y + 0.5} ${s.z + 0.5}`);
  let shrieks = 0;
  const onEvent = (packet: { effectId?: number }): void => {
    if (packet.effectId === SHRIEK_EVENT) shrieks++;
  };
  bot._client.on("world_event", onEvent);
  const from = Date.now();
  const cells: string[] = [];
  try {
    while (cells.length < wardens && Date.now() - from < ms) {
      const entity = wardenOf();
      if (entity) {
        await sleep(600);
        const p = (await placeOf(s)) ?? entity.position;
        cells.push(`${r1((Date.now() - from) / 1000)}s after ${shrieks} shrieks: (${r1(p.x - s.x)}, ${r1(p.y - s.y)}, ${r1(p.z - s.z)})`);
        await world("kill @e[type=minecraft:warden]");
        await sleep(1500);
        continue;
      }
      const at = bot.entity.position;
      if (Math.floor(at.x) !== s.x || Math.floor(at.z) !== s.z) await arena.cmd(`tp {bot} ${s.x + 0.5} ${s.y + 0.5} ${s.z + 0.5}`);
      await sleep(100);
    }
  } finally {
    bot._client.removeListener("world_event", onEvent);
  }
  return { cells, shrieks, seconds: r1((Date.now() - from) / 1000) };
}

test("mode6 only: carpets on the floor within 5 of the shrieker but one cell", skip("only"), async () => {
  await world("kill @e[type=minecraft:warden]");
  await arena.reset();
  await carpetsBut([[3, -2]]);
  await sleep(1000);
  const got = await wardensCalled(WARDENS, 420_000);
  console.log(`MEASURE mode6trap only ${JSON.stringify({ open: [3, 0, -2], ...got })}`);
  await world("kill @e[type=minecraft:warden]");
  await world(`fill ${SHRIEKER().x - 5} ${SHRIEKER().y} ${SHRIEKER().z - 5} ${SHRIEKER().x + 5} ${SHRIEKER().y} ${SHRIEKER().z + 5} minecraft:air`);
  assert.ok(got.cells.length > 0, "a warden came");
});

test("mode6 onTop: carpets on the whole floor, a pillar 4 high with nothing on it", skip("onTop"), async () => {
  await world("kill @e[type=minecraft:warden]");
  await arena.reset();
  await carpetsBut([]);
  const s = SHRIEKER();
  await world(`fill ${s.x - 2} ${s.y} ${s.z + 1} ${s.x - 2} ${s.y + 3} ${s.z + 1} minecraft:stone`);
  await sleep(1000);
  const got = await wardensCalled(WARDENS, 420_000);
  console.log(`MEASURE mode6trap onTop ${JSON.stringify({ pillarTop: [-2, 4, 1], ...got })}`);
  await world("kill @e[type=minecraft:warden]");
  await world(`fill ${s.x - 5} ${s.y} ${s.z - 5} ${s.x + 5} ${s.y + 4} ${s.z + 5} minecraft:air`);
  assert.ok(got.cells.length > 0, "a warden came");
});

test("mode6 over: carpets on the whole floor, a block floating 3 over an open cell of it", skip("over"), async () => {
  await world("kill @e[type=minecraft:warden]");
  await arena.reset();
  await carpetsBut([[-2, 1]]);
  const s = SHRIEKER();
  await world(`setblock ${s.x - 2} ${s.y + 3} ${s.z + 1} minecraft:stone`);
  await sleep(1000);
  const got = await wardensCalled(WARDENS, 600_000);
  console.log(`MEASURE mode6trap over ${JSON.stringify({ floor: [-2, 0, 1], top: [-2, 4, 1], ...got })}`);
  await world("kill @e[type=minecraft:warden]");
  await world(`fill ${s.x - 5} ${s.y} ${s.z - 5} ${s.x + 5} ${s.y + 4} ${s.z + 5} minecraft:air`);
  assert.ok(got.cells.length > 0, "a warden came");
});

test("mode6 ringCarpet: a warden in a ring whose east side is a carpet with one wool on it", skip("ringCarpet"), async () => {
  await world("kill @e[type=minecraft:warden]");
  await arena.reset();
  const { bot } = arena;
  await arena.cmd("gamemode creative {bot}");
  await arena.cmd(`tp {bot} ${arena.at(-11, 0, -11).x + 0.5} ${arena.at(-11, 0, -11).y} ${arena.at(-11, 0, -11).z + 0.5}`);
  await sleep(1500);
  const cell = arena.at(3, 0, 0);
  await world(`summon minecraft:warden ${cell.x + 0.5} ${cell.y} ${cell.z + 0.5} ${EMERGING}`);
  const from = Date.now();
  const set = [
    await world(`setblock ${cell.x + 1} ${cell.y} ${cell.z} minecraft:white_carpet`),
    await world(`setblock ${cell.x + 1} ${cell.y + 1} ${cell.z} minecraft:white_wool`),
    await world(`fill ${cell.x - 1} ${cell.y} ${cell.z} ${cell.x - 1} ${cell.y + 1} ${cell.z} minecraft:white_wool`),
    await world(`fill ${cell.x} ${cell.y} ${cell.z + 1} ${cell.x} ${cell.y + 1} ${cell.z + 1} minecraft:white_wool`),
    await world(`fill ${cell.x} ${cell.y} ${cell.z - 1} ${cell.x} ${cell.y + 1} ${cell.z - 1} minecraft:white_wool`)
  ];
  const sec = (): number => r1((Date.now() - from) / 1000);
  const track: string[] = [];
  const note = async (what: string): Promise<boolean> => {
    const p = await placeOf(cell);
    const entity = wardenOf();
    const read = entity ? readWarden(bot, entity) : null;
    track.push(`${sec()} ${what}: ${p ? `(${r1(p.x - cell.x)}, ${r1(p.y - cell.y)}, ${r1(p.z - cell.z)})` : "none"} ${read ? `${poseName(read.pose)} ${read.anger ?? 0}` : ""}`);
    return !!p && Math.floor(p.x) === cell.x && Math.floor(p.z) === cell.z;
  };
  let stayed = true;
  while (Date.now() - from < 32_000) {
    await sleep(4000);
    stayed = (await note("ringed")) && stayed;
  }
  for (let i = 0; i < 3; i++) {
    await world(`setblock ${cell.x} ${cell.y + 6} ${cell.z} minecraft:sand`);
    await sleep(2000);
  }
  let stayedBuried = true;
  for (let i = 0; i < 5; i++) {
    await sleep(4000);
    stayedBuried = (await note("buried")) && stayedBuried;
  }
  console.log(`MEASURE mode6trap ringCarpet ${JSON.stringify({ gameMode: bot.game.gameMode, set: set.map((s) => s.slice(0, 28)), stayedInRing32s: stayed, stayedBuried20s: stayedBuried, track })}`);
  await world("kill @e[type=minecraft:warden]");
  await arena.cmd("gamemode survival {bot}");
  assert.ok(track.length > 0);
});

test("mode6 quiet: a carpet set and dug, a walk over carpets, beside a sculk sensor", skip("quiet"), async () => {
  await world("kill @e[type=minecraft:warden]");
  await arena.reset();
  const { bot, body } = arena;
  const sensor = arena.at(0, 0, 3);
  await world(`setblock ${xyz(sensor)} minecraft:sculk_sensor`);
  await world(`fill ${arena.at(-3, 0, 0).x} ${arena.at(-3, 0, 0).y} ${arena.at(-3, 0, 0).z} ${arena.at(-1, 0, 0).x} ${arena.at(-1, 0, 0).y} ${arena.at(-1, 0, 0).z} minecraft:white_carpet`);
  await arena.cmd("gamemode survival {bot}");
  await arena.cmd("clear {bot}");
  await arena.cmd("give {bot} minecraft:white_carpet 8");
  await arena.cmd("give {bot} minecraft:cobblestone 8");
  await arena.cmd(`tp {bot} ${arena.at(0, 0, 0).x + 0.5} ${arena.at(0, 0, 0).y} ${arena.at(0, 0, 0).z + 0.5}`);
  await sleep(2500);
  const from = Date.now();
  const sec = (): number => r1((Date.now() - from) / 1000);
  const heard: string[] = [];
  const onChange = (oldBlock: { position: Vec3 } | null, newBlock: { position: Vec3; getProperties(): Record<string, unknown> } | null): void => {
    if (!newBlock || !newBlock.position.equals(new Vec3(sensor.x, sensor.y, sensor.z))) return;
    const phase = String(newBlock.getProperties().sculk_sensor_phase);
    if (phase === "active") heard.push(String(sec()));
  };
  bot.on("blockUpdate", onChange as never);
  const track: string[] = [];
  const step = async (what: string, act: () => Promise<void>): Promise<void> => {
    const before = heard.length;
    const t = sec();
    let error = "";
    await act().catch((e: unknown) => {
      error = e instanceof Error ? e.message.slice(0, 80) : String(e);
    });
    await sleep(4000);
    track.push(`${t} ${what}: ${heard.length > before ? `heard at ${heard.slice(before).join(", ")}` : "not heard"}${error ? ` (${error})` : ""}`);
  };
  const run = async (code: string): Promise<void> => {
    const r = await body.runProgram(code, { timeoutMs: 15_000 });
    if (r.status !== "ok") throw new Error(`${r.status}: ${String(r.error ?? "").slice(0, 80)}`);
  };
  const placeAt = (item: string, p: Vec3Like): Promise<void> => run(`await mc.place("${item}", { x: ${p.x}, y: ${p.y}, z: ${p.z} });`);
  await step("cobblestone set 1 east", () => placeAt("cobblestone", arena.at(1, 0, 1)));
  await step("carpet set 1 west", () => placeAt("white_carpet", arena.at(1, 0, -1)));
  await step("the carpet dug", () => run(`await mc.mine({ x: ${arena.at(1, 0, -1).x}, y: ${arena.at(1, 0, -1).y}, z: ${arena.at(1, 0, -1).z} });`));
  const walkX = async (x: number): Promise<void> => {
    await bot.look(x > bot.entity.position.x ? -Math.PI / 2 : Math.PI / 2, 0, true);
    bot.setControlState("forward", true);
    const until = Date.now() + 4000;
    while (Date.now() < until && Math.abs(bot.entity.position.x - (x + 0.5)) > 0.3) await sleep(25);
    bot.setControlState("forward", false);
  };
  await step("walked 3 west over carpets, standing", () => walkX(arena.at(-3, 0, 0).x));
  await arena.cmd(`tp {bot} ${arena.at(0, 0, -1).x + 0.5} ${arena.at(0, 0, -1).y} ${arena.at(0, 0, -1).z + 0.5}`);
  await sleep(3000);
  await step("walked 3 west over stone, standing", () => walkX(arena.at(-3, 0, -1).x));
  bot.removeListener("blockUpdate", onChange as never);
  console.log(`MEASURE mode6trap quiet ${JSON.stringify({ gameMode: bot.game.gameMode, sensorFromStart: [0, 0, 3], track })}`);
  assert.ok(track.length === 5);
});

/** The ground "hall" round the shrieker (see the header), on a new arena. */
async function hall(): Promise<void> {
  await world("kill @e[type=minecraft:warden]");
  await arena.reset();
  forgetTrap(arena.bot);
  const a = (dx: number, dy: number, dz: number): string => xyz(arena.at(dx, dy, dz));
  await world(`fill ${a(-12, 0, -3)} ${a(12, 7, -4)} minecraft:deepslate_tiles`);
  for (const [dx, dz] of [[2, 1], [-3, 2], [4, -1], [-1, 4], [-4, -1]]) await world(`setblock ${a(dx, 0, dz)} minecraft:deepslate_tile_slab[type=bottom]`);
  for (const [dx, dz] of [[-5, 1], [3, 3]]) await world(`setblock ${a(dx, 0, dz)} minecraft:deepslate_tiles`);
  await world(`setblock ${a(5, 0, 4)} minecraft:sculk_sensor`);
  await world(`setblock ${a(0, 0, 0)} minecraft:sculk_shrieker[can_summon=true]`);
  await sleep(1000);
}

function reads(): { kindAt: KindAt; spawnAt: SpawnAt } {
  const { bot } = arena;
  const b = (c: Cell) => bot.blockAt(new Vec3(c.x, c.y, c.z));
  return { kindAt: (c) => kindOfBlock(b(c) as never), spawnAt: (c) => spawnOfBlock(b(c) as never) };
}

async function skillRun(on: boolean, rep: number): Promise<void> {
  const { bot } = arena;
  await hall();
  await arena.cmd("gamemode survival {bot}");
  await arena.cmd("clear {bot}");
  await arena.cmd("give {bot} minecraft:white_wool 64");
  await arena.cmd("give {bot} minecraft:sand 6");
  await world(`tp {bot} ${xyz(arena.at(2, 0, -1))}`);
  await sleep(2500);
  const s0 = SHRIEKER();
  const s: Cell = { x: s0.x, y: s0.y, z: s0.z };
  const was = { ready: bury.ready, byColumn: trapPlanKnobs.byColumn, carpets: trapPlanKnobs.carpets };
  bury.ready = on;
  trapPlanKnobs.byColumn = on;
  trapPlanKnobs.carpets = on;
  const { kindAt, spawnAt } = reads();
  trapPlanKnobs.byColumn = false;
  const lineRoom = trapRoom(s, kindAt, spawnAt);
  trapPlanKnobs.byColumn = true;
  trapPlanKnobs.carpets = true;
  const columnRoom = trapRoom(s, kindAt, spawnAt);
  const ready = readyPlan(s, kindAt, spawnAt);
  trapPlanKnobs.byColumn = on;
  trapPlanKnobs.carpets = on;
  const began = Date.now();
  const sec = (): number => r1((Date.now() - began) / 1000);
  const reactions: string[] = [];
  const onStart = (d: { name: string; why: string }): void => void reactions.push(`${sec()} START ${d.name}: ${d.why.slice(0, 100)}`);
  bot.on("reaction_start" as never, onStart as never);
  let appeared: string | null = null;
  let lowest = bot.health;
  const warnings: string[] = [];
  let level = warningState(bot).level;
  const timer = setInterval(() => {
    lowest = Math.min(lowest, bot.health);
    const now = warningState(bot).level;
    if (now !== level) warnings.push(`${sec()}: warning ${now}`);
    level = now;
    const w = wardenOf();
    if (w && appeared === null) {
      const c = w.position.floored();
      const place = spawnPlaces(s, reads().kindAt, reads().spawnAt).find((p) => p.cell.x === c.x && p.cell.z === c.z);
      appeared = `${sec()} s at (${c.x - s.x}, ${c.y - s.y}, ${c.z - s.z}) ${place ? (place.fits ? "fits" : `no fit: ${place.why}`) : "no place counted there"}`;
    }
  }, 100);
  const readying: string[] = [];
  trapLog.on = (line) => void readying.push(`${sec()} ${line.slice(0, 160)}`);
  arena.body.reflexes.start();
  let result: unknown;
  let carpets: string[] = [];
  try {
    const r = await arena.body.runProgram("return await mc.buryWarden();", { timeoutMs: 600_000 });
    result = r.status === "ok" ? r.value : { status: r.status, error: r.error };
    for (let dx = -6; dx <= 6; dx++) {
      for (let dz = -6; dz <= 6; dz++) {
        for (let dy = -2; dy <= 2; dy++) {
          const b = bot.blockAt(new Vec3(s.x + dx, s.y + dy, s.z + dz));
          if (b?.name.endsWith("_carpet")) carpets.push(`(${dx}, ${dy}, ${dz})`);
        }
      }
    }
  } finally {
    clearInterval(timer);
    trapLog.on = null;
    bot.removeListener("reaction_start" as never, onStart as never);
    arena.body.reflexes.stop();
    Object.assign(bury, { ready: was.ready });
    Object.assign(trapPlanKnobs, { byColumn: was.byColumn, carpets: was.carpets });
  }
  console.log(
    `MEASURE mode6trap ${on ? "skill" : "skillLine"} ${JSON.stringify({
      rep,
      gameMode: bot.game.gameMode,
      roomLine: lineRoom,
      roomByColumn: { fits: columnRoom.fits, of: columnRoom.of },
      roomReadied: { fits: ready.room.fits, of: ready.room.of, carpets: ready.carpets.length },
      seconds: sec(),
      result,
      carpetsLaid: carpets.length,
      carpets: carpets.slice(0, 60),
      appeared,
      readying: readying.length > 60 ? [...readying.slice(0, 40), "...", ...readying.slice(-20)] : readying,
      warnings,
      reactions: reactions.slice(0, 20),
      lowest: r1(lowest),
      catalyst: bot.inventory.items().filter((i) => i.name === "sculk_catalyst").reduce((n, i) => n + i.count, 0)
    })}`
  );
  await world("kill @e[type=minecraft:warden]");
}

test("mode6 skill: mc.buryWarden on the ground \"hall\", the ground readied", skip("skill"), async () => {
  const reps = Number(process.env.SKILLS ?? 1);
  for (let rep = 1; rep <= reps; rep++) await skillRun(true, rep);
});
test("mode6 skillLine: the same with the readying and mode6's counts off", skip("skillLine"), () => skillRun(false, 1));

/** mode4's five cities of the tests' seed, A to E (their middles; docs/phases/mode4.md, section 2). */
const CITIES: Array<{ x: number; z: number }> = [
  { x: -13616, z: -2560 },
  { x: -13248, z: -320 },
  { x: -12160, z: -4208 },
  { x: -16480, z: -3456 },
  { x: -15648, z: -4032 }
];

test("mode6 cities: the room at every shrieker of five real cities, the line's count, mode6's and mode6's once readied", skip("cities"), async () => {
  const { bot } = arena;
  await arena.cmd("gamemode spectator {bot}");
  const id = bot.registry.blocksByName.sculk_shrieker.id;
  for (const city of CITIES) {
    await world(`tp {bot} ${city.x} -45 ${city.z}`);
    // The chunks round it.
    let found: Vec3[] = [];
    for (let i = 0; i < 40; i++) {
      await sleep(1000);
      found = bot.findBlocks({ matching: id, maxDistance: 80, count: 400 });
      if (i >= 8 && found.length > 0) break;
    }
    const lines: string[] = [];
    let passLine = 0;
    let passReady = 0;
    let summon = 0;
    const left: Record<string, number> = {};
    for (const at of found) {
      const block = bot.blockAt(at);
      if (String((block?.getProperties() as { can_summon?: unknown } | undefined)?.can_summon) !== "true") continue;
      summon++;
      const s: Cell = { x: at.x, y: at.y, z: at.z };
      const { kindAt, spawnAt } = reads();
      const was = { byColumn: trapPlanKnobs.byColumn, carpets: trapPlanKnobs.carpets };
      trapPlanKnobs.byColumn = false;
      trapPlanKnobs.carpets = false;
      const line = trapRoom(s, kindAt, spawnAt);
      trapPlanKnobs.byColumn = true;
      trapPlanKnobs.carpets = true;
      const byColumn = trapRoom(s, kindAt, spawnAt);
      const ready = readyPlan(s, kindAt, spawnAt);
      Object.assign(trapPlanKnobs, was);
      if (line.of > 0 && line.fits / line.of >= 0.5) passLine++;
      if (ready.room.of > 0 && ready.room.fits / ready.room.of >= 0.5) passReady++;
      for (const [why, n] of Object.entries(ready.room.whys)) left[why] = (left[why] ?? 0) + n;
      lines.push(`(${at.x}, ${at.y}, ${at.z}): line ${line.fits}/${line.of}, column ${byColumn.fits}/${byColumn.of}, readied ${ready.room.fits}/${ready.room.of} with ${ready.carpets.length} carpets`);
    }
    console.log(`MEASURE mode6trap cities ${JSON.stringify({ city, shriekers: found.length, summon, passLine, passReady, left, each: lines.slice(0, 60) })}`);
  }
  await arena.cmd("gamemode survival {bot}");
  await world(`tp {bot} ${xyz(arena.at(0, 0, 0))}`);
  assert.ok(true);
});
