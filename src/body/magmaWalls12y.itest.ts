// Round 12y on the server (docs/phases/12y.md): z11w-s6 (the line c2b03b4, server 6, 90.7 min, "discovered the floor was
// lava") at its own place in a basalt delta, (1583, 64, 490) in the Nether. The box (fixtures/sites/12y-z11w-s6-delta.json.gz,
// read from server 6's world.z11w-s6-death) is laid again before each rep, the 6 cobblestone the run's walls put in taken out
// (the place before the walls). The run: three magma cubes about (a dangerous group, "weight 2 of 2"), flee_group found no
// way out (lava on every side), walled the bot in on the magma block it stood on and held it there 21 s, a hurt of 0.4 every
// half second, dead.
// One case, MAGMA12Y_REPS reps (default 3): the run's kit, health 13 (the run's at the walls), two big cubes and a medium
// one 2 west of the bot (where the run's struck from), the reflexes on, the run's program (its goTo out of the delta), 45 s.
// One MEASURE line a rep: alive, the hot_floor hurts, the lowest health, the walls' lines, the reactions and their ends,
// the seconds standing on magma unsneaked, the cobblestone in the walls' cells at the end. MAGMA12Y_ASSERT=0 only measures.
// 25b (docs/phases/25b.md, the review's A/B): MAGMA12Y_25B=line sets 25b's three knobs off (magmaFightKnobs.fightOn and .sneak,
// magmaWayKnobs.clearOfCubes), fix on, ab off in the odd reps and on in the even ones (one job, the arms alternated); the rep's
// arm is its MEASURE line's tree. Unset: the knobs as they stand, the tree MAGMA12Y_TREE's.
// Needs a running server (MC_SERVER=n, under lockrun).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { watchHits, stopHits } from "../eval/hits";
import { setEndRun } from "./bowLock";
import { inventoryCount } from "./items";
import { magmaFightKnobs } from "./magmaFight";
import { magmaWayKnobs } from "./magmaWayOff";
import { stopNavigation } from "./nav";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const REPS = Number(process.env.MAGMA12Y_REPS ?? 2);
const CHECK = process.env.MAGMA12Y_ASSERT !== "0";
const TREE = process.env.MAGMA12Y_TREE ?? "fix";
const ARM25B = (process.env.MAGMA12Y_25B ?? "").trim();
const KNOBS25B = { fightOn: magmaFightKnobs.fightOn, sneak: magmaFightKnobs.sneak, clearOfCubes: magmaWayKnobs.clearOfCubes };
/** 25b: the rep's arm (its knobs set) and its tree for the MEASURE line. */
function arm25b(rep: number): string {
  const arm = ARM25B === "ab" ? (rep % 2 === 1 ? "line" : "fix") : ARM25B;
  if (arm !== "line" && arm !== "fix") return TREE;
  magmaFightKnobs.fightOn = magmaFightKnobs.sneak = magmaWayKnobs.clearOfCubes = arm === "fix";
  return arm;
}
const SITE = "12y-z11w-s6-delta";
const WATCH_MS = 45000;
/** Where the run stood when it walled in (its feet), and the 6 cells its walls filled. */
const STAND = { x: 1583.3, y: 64, z: 490.4 };
const WALL_CELLS: Array<[number, number, number]> = [[1582, 65, 490], [1583, 64, 489], [1583, 65, 489], [1584, 63, 490], [1584, 64, 490], [1584, 65, 490]];
/** The cubes 2 west of the bot (Size: the game's, 3 big, 1 medium), on the magma and blackstone there. */
const CUBES: Array<[number, number, number, number]> = [[1581.5, 63, 488.5, 3], [1581.5, 63, 491.5, 3], [1580.5, 63, 490.5, 1]];

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;

/** z11w-s6's inventory 26 s before the death (its last state before the walls); worn a golden helmet, iron chest, legs and boots, a shield in the off hand. */
const RUN_KIT: Array<[string, number]> = [
  ["cooked_porkchop", 24], ["cooked_chicken", 21], ["cooked_mutton", 11], ["cooked_beef", 3], ["cobblestone", 24], ["netherrack", 12], ["gravel", 11], ["coal", 19],
  ["oak_log", 8], ["ender_pearl", 7], ["feather", 27], ["string", 7], ["stone_sword", 2], ["shield", 1], ["iron_pickaxe", 2], ["stone_pickaxe", 1], ["oak_door", 3],
  ["oak_boat", 2], ["water_bucket", 1], ["flint_and_steel", 1], ["crafting_table", 1], ["warped_nylium", 5], ["bone", 3], ["stick", 2]
];

before(async () => {
  arena = await openArena("Magma12y");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setEndRun(arena.bot, true);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  Object.assign(magmaFightKnobs, { fightOn: KNOBS25B.fightOn, sneak: KNOBS25B.sneak });
  magmaWayKnobs.clearOfCubes = KNOBS25B.clearOfCubes;
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
  await arena?.close();
});

async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of RUN_KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => inventoryCount(bot, "cobblestone") >= 24 && inventoryCount(bot, "stick") >= 2, "the kit", 10000);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet", "the kit on", 8000);
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
}

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.interrupt("the drill's next rep");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || deaths > 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** The run's place laid again, the walls' 6 cells air (the place before them), the bot on the Nether's roof over it meanwhile. */
async function layPlace(): Promise<void> {
  const bot = arena.bot;
  const site = readSite(SITE);
  const K = site.kept;
  await quiet();
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${STAND.x} 128 ${STAND.z}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && bot.entity.position.y > 120, "the bot over the place, its chunks in", 30000);
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 32},y=${K.y0 - 8},z=${K.z0 - 32},dx=${K.x1 - K.x0 + 64},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 64}]`);
  await laySite(nether, site);
  for (const [x, y, z] of WALL_CELLS) await nether(`setblock ${x} ${y} ${z} minecraft:air`);
  await eventually(() => WALL_CELLS.every(([x, y, z]) => bot.blockAt(new Vec3(x, y, z))?.name === "air") && bot.blockAt(new Vec3(1583, 63, 490))?.name === "magma_block", "the place before the walls at the client", 20000);
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`12y rep ${rep}: three magma cubes at z11w-s6's place, health 13, the run's goTo: walled in on the magma or not, alive or not`, { timeout: 180000 }, async () => {
    const bot = arena.bot;
    const tree = arm25b(rep);
    deaths = 0;
    await layPlace();
    await kit();
    await nether(`tp {bot} ${STAND.x} ${STAND.y} ${STAND.z} 90 0`);
    await eventually(() => bot.entity.onGround && Math.hypot(bot.entity.position.x - STAND.x, bot.entity.position.z - STAND.z) < 0.5, "at the run's spot", 10000);
    await arena.cmd("effect clear {bot}");
    await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
    await eventually(() => bot.health >= 20, "health full", 8000);
    // 7 through the armour (magic), no saturation to heal it back at once.
    await arena.cmd("effect clear {bot}");
    // Sneaking from here until the flight starts (the run's state: the magma under the feet came with flee_group's start, its
    // first burn 0.1 s after it; a burn before it is off_magma's, which steps off first and the run's walls never come).
    bot.setControlState("sneak", true);
    // After the change of dimension the player is not hurt for 3 s (the server's spawn invulnerability): tried again.
    for (let i = 0; i < 16 && bot.health > 13.5; i++) {
      await arena.cmd(`damage {bot} ${Math.max(1, Math.round(bot.health - 13))} minecraft:magic`);
      await sleep(500);
    }
    await eventually(() => bot.health <= 13.5, "health 13", 5000);
    for (const [x, y, z, size] of CUBES) await nether(`summon minecraft:magma_cube ${x} ${y} ${z} {Size:${size},PersistenceRequired:1b}`);
    await eventually(() => Object.values(bot.entities).filter((e) => e.name === "magma_cube").length >= 3, "the cubes", 8000);
    const t0 = Date.now();
    const hot: number[] = [];
    const cubeHits: number[] = [];
    watchHits(bot, (type, data) => {
      if (type !== "hurt" || !data) return;
      if (data.damage === "hot_floor") hot.push(Date.now() - t0);
      if ((data.cause as { name?: string } | null)?.name === "magma_cube") cubeHits.push(Date.now() - t0);
    });
    const walls: string[] = [];
    const onWalls = (what: unknown): void => {
      walls.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${String(what)}`);
    };
    bot.on("walls" as never, onWalls as never);
    const started: string[] = [];
    const onStart = (d: { name: string; why: string }): void => {
      started.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${d.name}: ${d.why.slice(0, 80)}`);
    };
    const ended: string[] = [];
    const onEnd = (d: { name: string; outcome: string }): void => {
      ended.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${d.name}: ${d.outcome.slice(0, 200)}`);
    };
    bot.on("reaction_start" as never, onStart as never);
    bot.on("reaction_end" as never, onEnd as never);
    let lowest = bot.health;
    let unsneakedMagmaMs = 0;
    let sneakedMagmaMs = 0;
    let last = Date.now();
    const sample = setInterval(() => {
      const now = Date.now();
      lowest = Math.min(lowest, bot.health);
      const below = bot.blockAt(bot.entity.position.offset(0, -0.2, 0).floored())?.name;
      if (bot.entity.onGround && below === "magma_block") {
        if (bot.getControlState("sneak")) sneakedMagmaMs += now - last;
        else unsneakedMagmaMs += now - last;
      }
      last = now;
    }, 100);
    let program = "";
    let fleeAt = -1;
    const onFlee = (d: { name: string }): void => {
      if (d.name === "flee_group" && fleeAt < 0) {
        fleeAt = Date.now() - t0;
        bot.setControlState("sneak", false);
      }
    };
    bot.on("reaction_start" as never, onFlee as never);
    // No flight within 8 s: the sneak let go all the same (the rep says so).
    const letGo = setTimeout(() => bot.setControlState("sneak", false), 8000);
    try {
      arena.body.reflexes.start();
      // The run's program, its goTo out of the delta, once the flight began (or the 8 s are up): a program's start lets go
      // of the keys, the drill's sneak with them (in the run the goTo was cut by flee_group at once).
      const began = Date.now();
      while (fleeAt < 0 && Date.now() - began < 8000 && bot.health > 0) await sleep(100);
      const run = arena.body.runProgram("const r = await mc.goTo({x:1535,y:68,z:480},{range:4,timeoutMs:90000}); return r;", { timeoutMs: 100000, standstill: false }).then((r) => {
        program = `${r.status}${r.error ? `: ${String(r.error.message).slice(0, 120)}` : ""}`;
      });
      const until = Date.now() + WATCH_MS;
      while (Date.now() < until && bot.health > 0 && deaths === 0) await sleep(200);
      arena.body.interrupt("the drill's end");
      await Promise.race([run, sleep(5000)]);
    } finally {
      clearTimeout(letGo);
      bot.removeListener("reaction_start" as never, onFlee as never);
      clearInterval(sample);
      stopHits(bot);
      bot.removeListener("walls" as never, onWalls as never);
      bot.removeListener("reaction_start" as never, onStart as never);
      bot.removeListener("reaction_end" as never, onEnd as never);
    }
    const died = deaths > 0;
    const filled = WALL_CELLS.filter(([x, y, z]) => (bot.blockAt(new Vec3(x, y, z))?.name ?? "") !== "air").length;
    const p = bot.entity.position;
    console.log(`MEASURE 12y tree=${tree} rep=${rep} fleeAt=${r1(fleeAt / 1000)}s died=${died} lowest=${r1(lowest)} healthEnd=${r1(bot.health)} hotFloor=${hot.length} cubeHits=${cubeHits.length} onMagmaUnsneaked=${r1(unsneakedMagmaMs / 1000)}s sneaked=${r1(sneakedMagmaMs / 1000)}s wallCellsFilled=${filled}/6 at=(${r1(p.x)}, ${r1(p.y)}, ${r1(p.z)}) program=${program} | walls: ${walls.join(" || ")} | started: ${started.join(" || ")} | ended: ${ended.join(" || ")}`);
    await quiet();
    if (CHECK && tree === "fix") {
      assert.equal(died, false, "alive");
    }
  });
}

// ---- direct: the run's own path, flee_group's no-way walls and their hold, on the magma cell ----------------------------
// The reflexes' own way there is a race (the cubes' blows, off_magma's step up first, a fight first: the "reflexes" reps
// above); here the flight runs at once as the run's did (fleeGroupForTests: the reaction's body), the bot on the magma cell
// at health 13, the three cubes 2 west of it held where they are (NoAI) so that the group stands round the walls as the
// run's did (the hold's own rule: one within 6). MAGMA12Y_DIRECT reps (default 3), 40 s each.
const DIRECT = Number(process.env.MAGMA12Y_DIRECT ?? 3);
/** The direct case's cubes: no box in a cell of the walls (a big one's 2.04 across), all within the hold's 6: 3.8, 2.8 and 2.8 off. */
const DIRECT_CUBES: Array<[number, number, number, number]> = [[1579.5, 63, 488.5, 3], [1581.5, 63, 492.5, 3], [1580.5, 63, 490.5, 1]];
for (let rep = 1; rep <= DIRECT; rep++) {
  test(`12y direct ${rep}: flee_group from three magma cubes on the magma cell at health 13: the walls, the hold, alive or not`, { timeout: 150000 }, async () => {
    const bot = arena.bot;
    const { fleeGroupForTests } = await import("./reflexes");
    const tree = arm25b(rep);
    deaths = 0;
    await layPlace();
    await kit();
    await nether(`tp {bot} ${STAND.x} ${STAND.y} ${STAND.z} 90 0`);
    await eventually(() => bot.entity.onGround && Math.hypot(bot.entity.position.x - STAND.x, bot.entity.position.z - STAND.z) < 0.5, "at the run's spot", 10000);
    bot.setControlState("sneak", true);
    await arena.cmd("effect clear {bot}");
    await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
    await eventually(() => bot.health >= 20, "health full", 8000);
    await arena.cmd("effect clear {bot}");
    for (let i = 0; i < 16 && bot.health > 13.5; i++) {
      await arena.cmd(`damage {bot} ${Math.max(1, Math.round(bot.health - 13))} minecraft:magic`);
      await sleep(500);
    }
    await eventually(() => bot.health <= 13.5, "health 13", 5000);
    for (const [x, y, z, size] of DIRECT_CUBES) await nether(`summon minecraft:magma_cube ${x} ${y} ${z} {Size:${size},NoAI:1b,PersistenceRequired:1b}`);
    await eventually(() => Object.values(bot.entities).filter((e) => e.name === "magma_cube").length >= 3, "the cubes", 8000);
    await sleep(600);
    bot.setControlState("sneak", false);
    const t0 = Date.now();
    const hot: number[] = [];
    watchHits(bot, (type, data) => {
      if (type === "hurt" && data?.damage === "hot_floor") hot.push(Date.now() - t0);
    });
    const walls: string[] = [];
    const onWalls = (what: unknown): void => {
      walls.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${String(what)}`);
    };
    bot.on("walls" as never, onWalls as never);
    let lowest = bot.health;
    let unsneakedMagmaMs = 0;
    let sneakedMagmaMs = 0;
    let last = Date.now();
    const sample = setInterval(() => {
      const now = Date.now();
      lowest = Math.min(lowest, bot.health);
      const below = bot.blockAt(bot.entity.position.offset(0, -0.2, 0).floored())?.name;
      if (bot.entity.onGround && below === "magma_block") {
        if (bot.getControlState("sneak")) sneakedMagmaMs += now - last;
        else unsneakedMagmaMs += now - last;
      }
      last = now;
    }, 100);
    const signal = AbortSignal.timeout(40000);
    let outcome = "";
    try {
      outcome = await fleeGroupForTests(arena.body.context(signal)).catch((e: unknown) => `ended: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      clearInterval(sample);
      stopHits(bot);
      bot.removeListener("walls" as never, onWalls as never);
    }
    const seconds = r1((Date.now() - t0) / 1000);
    const died = deaths > 0;
    const filled = WALL_CELLS.filter(([x, y, z]) => (bot.blockAt(new Vec3(x, y, z))?.name ?? "") !== "air").length;
    console.log(`MEASURE 12y direct tree=${tree} rep=${rep} died=${died} seconds=${seconds} lowest=${r1(lowest)} healthEnd=${r1(bot.health)} hotFloor=${hot.length} onMagmaUnsneaked=${r1(unsneakedMagmaMs / 1000)}s sneaked=${r1(sneakedMagmaMs / 1000)}s wallCellsFilled=${filled}/6 | walls: ${walls.join(" || ")} | outcome: ${outcome.slice(0, 400)}`);
    await quiet();
    if (CHECK && tree === "fix") assert.equal(died, false, "alive");
  });
}
