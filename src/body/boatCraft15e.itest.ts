// Server drills of round 15e (z15d-s4, line 20e3637f, 180.1 min): the bot rowed 97.6 blocks over an open sea toward the
// stronghold, landed, broke the boat, and its drop was "not reached" (boatWater.ts boatBackKnobs: the bank walk's goal threw);
// the left drop was never fetched (findStronghold walked on for 9.7 min); from then on the sea was swum, no boat carried,
// though 2 logs and 4 planks and a crafting table were (boatCraft.ts: nothing crafted one).
// An arena sea in the sky (server 6's world, its biome set to plains: the place's own is cold and froze the sea): land 16
// rows deep on the south side, 60 rows of sea (3 deep, the last 4 rows 1 deep over sand, as the run's landing), land on the
// north side; barrier walls round it. The bot on the near land 3 from the water; goTo by column to the far land (the
// stronghold search's legs: goTo({x, z})).
// The drills (BOATCRAFT15E, a comma list; all by default), each in the arms of BOATCRAFT15E_ARMS (line: the knobs off;
// fix: on; both by default):
//   craft: no boat, the run's wood (3 oak planks, an oak log, a birch log, a birch plank) and a crafting table;
//   tree: no boat, 3 oak planks and a table (too little), an oak 16 east of the bot on the near land;
//   near8, near16, near24, near32: the fix only, the bot 20 west of the middle, the oak 8 to 32 east of it (the sight raised
//   to 40): the cost of the walk for the wood;
//   landing: an oak boat carried and the run's wood, the bot at the water's edge (the line sets its boat there too): across,
//   the landing in the shallows, the boat back;
//   bank: the take-back's walk to a boat's drop afloat 1.6 off the nearest dry cell and 4.5 off the bot (as the drill on the
//   run's place left it), boatWater.ts dropFromTheBank alone: the line's TypeError, the fix's drop taken;
//   site: the run's own place, its world after the run read offline from server 4's region files and patched into server
//   6's (the same seed; fixtures/sites/15e-z15d-s4-landing): the bot at the run's start in the sea, an oak boat, goTo toward
//   the run's column; the landing on its 1-deep beach and the take-back;
//   siteAfloat: the same crossing from the bot afloat at the run's start (no pillar): the boat set from deep water;
//   bankReal: dropFromTheBank alone on that landing, the drop where the drill on the run's place saw it drift to;
//   sea: the sea it swam after, laid the same way in 16 bands along the stronghold line (15e-z15d-s4-sea0 to 15): from the
//   leg's start on land 5 over the sea, no boat, the run's wood, the search's goTo legs of 160 to (13059, -11160).
// Each rep: one MEASURE line: across (s to the far land), the boat's lines (crafted, rowed), boats carried at the program's
// end and after 10 s more with the reflexes on (the model's turn).
// BOATCRAFT15E_REPS (default 2) the reps, BOATCRAFT15E_LOG a directory for the samples.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test, type TestContext } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { boatCraftKnobs, BOAT_WOOD_SIGHT, forgetBoatTries, seaRun } from "./boatCraft";
import { boatBackKnobs, dropFromTheBank, rowKnobs } from "./boatWater";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { patchSite, readSite } from "./testing/siteFixture";
import { eventually, sleep } from "./testing/helpers";

const REPS = Number(process.env.BOATCRAFT15E_REPS ?? 2);
const ONLY = (process.env.BOATCRAFT15E ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const ARMS = (process.env.BOATCRAFT15E_ARMS ?? "line,fix").split(",").filter(Boolean) as Array<"line" | "fix" | "fetch">;
const LOG_DIR = process.env.BOATCRAFT15E_LOG ?? "";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("BoatCraft15e");
  await cmd("difficulty easy");
});

after(async () => {
  arm("fix");
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await cmd("time set day").catch(() => undefined);
  await ow(`forceload remove ${SEA.x0 - 8} ${SEA.z0 - 8} ${SEA.x1 + 8} ${SEA.z1 + 8}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The line (every 15e knob off), the fix (on), or the fix but the bank walk's (the fetch at once alone brings the drop back). */
function arm(which: "line" | "fix" | "fetch"): void {
  const on = which !== "line";
  boatBackKnobs.bankWalk = which === "fix";
  boatBackKnobs.fetchAtOnce = on;
  rowKnobs.toTheEdge = on;
  rowKnobs.afloat = on;
  boatCraftKnobs.craft = on;
  boatCraftKnobs.wood = on;
  boatCraftKnobs.woodSight = BOAT_WOOD_SIGHT;
}

// ---- The arena sea ----------------------------------------------------------------------------------------------

/** x 9600 to 9660; near land z 9600 to 9615, the sea z 9616 to 9675 (the last 4 rows 1 deep), far land z 9676 to 9700; the ground's top at y 200. */
const SEA = { x0: 9600, x1: 9660, z0: 9600, z1: 9700, y: 200, water0: 9616, shallow0: 9672, far0: 9676 };
const START = { x: 9630.5, y: SEA.y + 1, z: 9613.5 };
/** At the water's edge (the last dry row): the boat set from where it stands on the line too (13f's boat drills' start). */
const EDGE = { x: 9630.5, y: SEA.y + 1, z: SEA.water0 - 0.5 };
const GOAL = { x: 9630.5, z: 9690.5 };
const TREE_Z = 9613;

async function fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const out = await ow(`fill ${x0} ${y0} ${z0} ${x1} ${y1} ${z1} ${block}`);
    if (!/not loaded/i.test(out)) return;
    await sleep(200);
  }
}

async function fillZ(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  const per = Math.max(1, Math.floor(32000 / ((x1 - x0 + 1) * (y1 - y0 + 1))));
  for (let z = z0; z <= z1; z += per) await fill(x0, y0, z, x1, y1, Math.min(z1, z + per - 1), block);
}

let seaLaid = false;
/** The sea laid (once), then each rep: the near land's top and the air over it again, entities gone, the tree at `tree` east of the bot's column (or none). */
async function laySea(tree: number | null, fromX = START.x): Promise<void> {
  const bot = arena.bot;
  const Y = SEA.y;
  await cmd("effect give {bot} minecraft:slow_falling 30 0 true");
  if (!seaLaid) {
    await ow(`forceload add ${SEA.x0 - 8} ${SEA.z0 - 8} ${SEA.x1 + 8} ${SEA.z1 + 8}`);
    await ow(`tp {bot} ${START.x} ${Y + 20} ${START.z}`);
    await eventually(() => !!bot.blockAt(new Vec3(SEA.x0, Y, SEA.z1)) && !!bot.blockAt(new Vec3(SEA.x1, Y, SEA.z0)), "the sea's chunks in", 30000);
    // Plains (as 7m's sea): the place's own biome is cold, and its sea froze between reps.
    for (let z = SEA.z0 - 1; z <= SEA.z1 + 1; z += 20) await ow(`fillbiome ${SEA.x0 - 1} ${Y - 8} ${z} ${SEA.x1 + 1} ${Y + 12} ${Math.min(SEA.z1 + 1, z + 19)} minecraft:plains`);
    for (const [x0, z0, x1, z1] of [[SEA.x0 - 1, SEA.z0 - 1, SEA.x1 + 1, SEA.z0 - 1], [SEA.x0 - 1, SEA.z1 + 1, SEA.x1 + 1, SEA.z1 + 1], [SEA.x0 - 1, SEA.z0, SEA.x0 - 1, SEA.z1], [SEA.x1 + 1, SEA.z0, SEA.x1 + 1, SEA.z1]]) await fill(x0, Y - 5, z0, x1, Y + 12, z1, "barrier");
    await fillZ(SEA.x0, Y - 5, SEA.z0, SEA.x1, Y - 1, SEA.z1, "stone");
    await fillZ(SEA.x0, Y, SEA.z0, SEA.x1, Y, SEA.z1, "grass_block");
    await fillZ(SEA.x0, Y + 1, SEA.z0, SEA.x1, Y + 12, SEA.z1, "air");
    await fillZ(SEA.x0, Y - 2, SEA.water0, SEA.x1, Y, SEA.shallow0 - 1, "water");
    await fillZ(SEA.x0, Y - 2, SEA.shallow0, SEA.x1, Y - 1, SEA.far0 - 1, "sand");
    await fillZ(SEA.x0, Y, SEA.shallow0, SEA.x1, Y, SEA.far0 - 1, "water");
    seaLaid = true;
  } else await ow(`tp {bot} ${START.x} ${Y + 6} ${START.z}`);
  // Each rep: the near land as laid (a table left standing, the tree's stump), the air over the whole.
  await fillZ(SEA.x0, Y - 1, SEA.z0, SEA.x1, Y - 1, SEA.water0 - 1, "stone");
  await fillZ(SEA.x0, Y, SEA.z0, SEA.x1, Y, SEA.water0 - 1, "grass_block");
  await fillZ(SEA.x0, Y + 1, SEA.z0, SEA.x1, Y + 12, SEA.z1, "air");
  await fillZ(SEA.x0, Y, SEA.far0, SEA.x1, Y, SEA.z1, "grass_block");
  // The place's biome is cold: the sea's top freezes between reps (seen: ice on its last row, the stretch read 50 of 60).
  await fillZ(SEA.x0, Y, SEA.water0, SEA.x1, Y, SEA.far0 - 1, "water replace ice");
  if (tree !== null) {
    const x = Math.floor(fromX) + tree;
    await fill(x - 2, Y + 4, TREE_Z - 2, x + 2, Y + 6, TREE_Z + 2, "minecraft:oak_leaves[persistent=true]");
    await fill(x, Y + 1, TREE_Z, x, Y + 5, TREE_Z, "minecraft:oak_log[axis=y]");
  }
  await sleep(500);
  for (const type of ["item", "oak_boat", "birch_boat", "drowned", "squid", "salmon", "cod", "glow_squid", "zombie", "skeleton", "creeper", "spider"]) await ow(`kill @e[type=${type},x=${SEA.x0},y=${Y - 6},z=${SEA.z0},dx=${SEA.x1 - SEA.x0},dy=20,dz=${SEA.z1 - SEA.z0}]`).catch(() => undefined);
}

type Kit = Array<[string, number]>;
/** The run's kit at 180 min, in short (its wood given by each drill). */
const RUN_KIT: Kit = [["stone_sword", 1], ["wooden_pickaxe", 1], ["cooked_porkchop", 16], ["oak_door", 3], ["netherrack", 64], ["ender_eye", 14]];
/** z15d-s4's wood after the landing: 3 oak planks, an oak log, a birch log, a birch plank, a crafting table. */
const RUN_WOOD: Kit = [["oak_planks", 3], ["oak_log", 1], ["birch_log", 1], ["birch_planks", 1], ["crafting_table", 1]];

async function kit(extra: Kit = []): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of [...RUN_KIT, ...extra]) await cmd(`give {bot} minecraft:${item} ${n}`);
  for (const [slot, item] of [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await eventually(() => inventoryCount(bot, "stone_sword") >= 1 && inventoryCount(bot, "ender_eye") >= 14 && extra.every(([n, c]) => inventoryCount(bot, n) >= c), "the kit", 8000);
}

async function fresh(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await sleep(300);
  await cmd("time set day");
  await cmd("weather clear");
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
  forgetBoatTries(bot);
}

async function placeBot(at: { x: number; y: number; z: number }): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} 0 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 1.5 && !!bot.entity.onGround, "the bot at its start", 10000);
  await cmd("effect clear {bot} minecraft:slow_falling");
  await sleep(800);
}

const f1 = (p: { x: number; y: number; z: number }): string => `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;

interface Measured {
  /** Boats carried at the program's end, and after the tail. */
  boatsEnd: number;
  boatsAfter: number;
  /** Seconds from the program's start to the far land (null: not there). */
  across: number | null;
  rowed: string[];
  made: string[];
  notMade: string[];
  program: string;
  lines: string[];
  samples: string[];
  seconds: number;
  at: Vec3;
}

/**
 * The reflexes on, the program run once, then `tailMs` more with the reflexes on (the model's turn between programs). `arrived`:
 * the far land's test; `watch`: where the entities and pickups near are logged.
 */
async function measure(label: string, program: string, o: { watch: Vec3; tailMs: number; arrived: (p: Vec3) => boolean; timeoutMs?: number }): Promise<Measured> {
  const bot = arena.bot;
  const timeoutMs = o.timeoutMs ?? 150000;
  const samples: string[] = [];
  const t0 = Date.now();
  const stamp = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const rowed: string[] = [];
  const made: string[] = [];
  const notMade: string[] = [];
  const onLine = (kind: string) => (what: string): void => {
    samples.push(`${stamp()} ${kind} ${what}`);
    if (kind === "boat_water" && /^rowed /.test(what)) rowed.push(what);
    if (kind === "boat_water" && /^no boat carried/.test(what)) (/crafted \d/.test(what) ? made : notMade).push(what);
  };
  const onWater = onLine("boat_water");
  const onDown = onLine("boat_down");
  const near = (e: Entity): boolean => !!e?.position && e !== bot.entity && e.position.distanceTo(o.watch) <= 16;
  const desc = (e: Entity): string => {
    const item = e.name === "item" ? (e as unknown as { getDroppedItem?: () => { name?: string } | null }).getDroppedItem?.()?.name : null;
    return `${e.name}${item ? `(${item})` : ""} #${e.id} at ${f1(e.position)}`;
  };
  const onSpawn = (e: Entity): void => {
    if (near(e)) samples.push(`${stamp()} spawn ${desc(e)}`);
  };
  const onGone = (e: Entity): void => {
    if (near(e)) samples.push(`${stamp()} gone ${desc(e)}`);
  };
  const onCollect = (collector: Entity, collected: Entity): void => {
    samples.push(`${stamp()} collect: ${collector === bot.entity ? "the bot" : desc(collector)} took ${desc(collected)}`);
  };
  bot.on("boat_water" as never, onWater as never);
  bot.on("boat_down" as never, onDown as never);
  bot.on("entitySpawn", onSpawn);
  bot.on("entityGone", onGone);
  bot.on("playerCollect", onCollect);
  const cursor = arena.body.events.cursor();
  let outcome = "running";
  let ended = false;
  let endedAt = 0;
  let lastLog = 0;
  let across: number | null = null;
  let boatsEnd = 0;
  try {
    arena.body.reflexes.start();
    const run = arena.body.runProgram(program, { timeoutMs }).then(
      (r) => {
        outcome = `${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 300)}` : ""}${(r as { value?: unknown }).value !== undefined ? ` ${JSON.stringify((r as { value?: unknown }).value).slice(0, 400)}` : ""}`;
        boatsEnd = inventoryCount(bot, "oak_boat") + inventoryCount(bot, "birch_boat");
        ended = true;
        endedAt = Date.now();
      },
      (e: unknown) => {
        outcome = `threw: ${String(e)}`;
        boatsEnd = inventoryCount(bot, "oak_boat") + inventoryCount(bot, "birch_boat");
        ended = true;
        endedAt = Date.now();
      }
    );
    while (!(ended && Date.now() - endedAt >= o.tailMs) && Date.now() - t0 < timeoutMs + o.tailMs + 10000) {
      const p = bot.entity.position;
      if (across === null && bot.entity.onGround && o.arrived(p)) across = Number(stamp());
      if (Date.now() - lastLog >= 500) {
        lastLog = Date.now();
        const items = Object.values(bot.entities).filter((e) => e.name === "item" && e.position.distanceTo(o.watch) <= 16).map(desc);
        samples.push(`${stamp()} bot ${f1(p)} ${bot.entity.onGround ? "g" : "a"} boats ${inventoryCount(bot, "oak_boat") + inventoryCount(bot, "birch_boat")} reacting ${arena.body.reflexes.reacting ?? "-"}${items.length ? ` items: ${items.join("; ")}` : ""}`);
      }
      await sleep(100);
    }
    if (!ended) arena.body.interrupt("the drill's time is up");
    await Promise.race([run, sleep(8000)]);
  } finally {
    bot.removeListener("boat_water" as never, onWater as never);
    bot.removeListener("boat_down" as never, onDown as never);
    bot.removeListener("entitySpawn", onSpawn);
    bot.removeListener("entityGone", onGone);
    bot.removeListener("playerCollect", onCollect);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 220)}`] : []));
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${label}.txt`), [`program ${outcome}`, ...lines, "", ...samples].join("\n"));
  }
  const boatsAfter = inventoryCount(bot, "oak_boat") + inventoryCount(bot, "birch_boat");
  return { boatsEnd, boatsAfter, across, rowed, made, notMade, program: outcome, lines, samples, seconds: Number(stamp()), at: bot.entity.position.clone() };
}

const acrossProgram = (goal: { x: number; z: number }): string => `const r = await mc.goTo({x: ${goal.x}, z: ${goal.z}}, {range: 3, timeoutMs: 120000}).catch(e => String(e.message || e).slice(0, 300)); return {r, pos: mc.observe().position, inv: mc.inventory()};`;

function say(t: TestContext, name: string, which: string, rep: number, m: Measured): void {
  t.diagnostic(
    `MEASURE ${name} ${which} rep ${rep}: ${m.across !== null ? `across after ${m.across} s` : "NOT across"}, boats ${m.boatsEnd} at the end, ${m.boatsAfter} after 10 s; ${m.made.join(" | ") || `no boat made${m.notMade.length ? ` (${m.notMade.join(" | ")})` : ""}`}; ${m.rowed.join(" | ") || "not rowed"}; at ${f1(m.at)}; program ${m.program.slice(0, 160)}; ${m.lines.join(" | ").slice(0, 600) || "no reflex"}`
  );
}

/** A drill on the arena sea: per arm, `reps` times the sea laid, the kit, the bot on the near land, goTo across. */
async function seaDrill(t: TestContext, name: string, o: { wood: Kit; tree: number | null; arms: Array<"line" | "fix" | "fetch">; sight?: number; start?: typeof START }): Promise<Record<string, Measured[]>> {
  const start = o.start ?? START;
  const out: Record<string, Measured[]> = {};
  for (const which of o.arms) {
    out[which] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      arm(which);
      if (o.sight) boatCraftKnobs.woodSight = o.sight;
      await fresh();
      setPerception(arena.bot, OPEN);
      await laySea(o.tree, start.x);
      await kit(o.wood);
      await placeBot(start);
      // The stretch as the craft reads it, and the line's cells that are not water from the bank on (none but the far land).
      const at = (p: Vec3): { name: string; boundingBox: string } | null => arena.bot.blockAt(p, false);
      const from = arena.bot.entity.position;
      const dry: string[] = [];
      for (let z = SEA.water0; z < SEA.far0; z++) if (at(new Vec3(Math.floor(from.x), SEA.y, z))?.name !== "water") dry.push(`${z}: ${at(new Vec3(Math.floor(from.x), SEA.y, z))?.name ?? "?"}`);
      const goal = { x: start.x, z: GOAL.z };
      t.diagnostic(`${name} ${which} rep ${rep}: seaRun ${JSON.stringify(seaRun(at, from, goal))}${dry.length ? `; not water at y ${SEA.y}: ${dry.join(", ")}` : ""}`);
      const m = await measure(`${name}-${which}-${rep}`, acrossProgram(goal), { watch: new Vec3(goal.x, SEA.y, SEA.far0), tailMs: 10000, arrived: (p) => p.z >= SEA.far0 + 0.3 });
      say(t, name, which, rep, m);
      out[which].push(m);
    }
  }
  arm("fix");
  return out;
}

describe("15e: a boat crafted for a long stretch, the boat back after a landing (z15d-s4, 180 min)", () => {
  test("craft: no boat, the run's wood and a table, goTo across the sea (60): the line swims; the fix crafts a boat, rows, and has it back", { skip: !want("craft") }, async (t) => {
    const out = await seaDrill(t, "craft", { wood: RUN_WOOD, tree: null, arms: ARMS });
    for (const m of out.fix ?? []) {
      assert.ok(m.across !== null, `across: ${m.program}`);
      assert.equal(m.made.length, 1, `a boat made: ${m.samples.filter((s) => /boat_/.test(s)).join(" | ")}`);
      assert.equal(m.rowed.length, 1, "rowed");
      assert.equal(m.boatsEnd, 1, `the boat back: ${m.rowed.join(" | ")}`);
    }
  });

  test("tree: no boat, 3 oak planks and a table (too little), an oak 16 east: the fix takes a log, crafts the boat, rows", { skip: !want("tree") }, async (t) => {
    const out = await seaDrill(t, "tree", { wood: [["oak_planks", 3], ["crafting_table", 1]], tree: 16, arms: ARMS });
    for (const m of out.fix ?? []) {
      assert.ok(m.across !== null, `across: ${m.program}`);
      assert.equal(m.made.length, 1, `a boat made: ${m.samples.filter((s) => /boat_/.test(s)).join(" | ")}`);
      assert.match(m.made[0], /took \d oak_log/);
      assert.equal(m.rowed.length, 1, "rowed");
    }
  });

  for (const d of [8, 16, 24, 32]) {
    test(`near${d}: the fix only, the bot 20 west of the middle, an oak ${d} east of it (the sight raised to 40): the walk for the wood measured`, { skip: !want(`near${d}`) }, async (t) => {
      const out = await seaDrill(t, `near${d}`, { wood: [["oak_planks", 3], ["crafting_table", 1]], tree: d, arms: ["fix"], sight: 40, start: { ...START, x: START.x - 20 } });
      for (const m of out.fix) assert.ok(m.across !== null, `across: ${m.program}`);
    });
  }

  test("landing: an oak boat carried and the run's wood, goTo across: rowed, landed in the shallows, the boat back at the program's end", { skip: !want("landing") }, async (t) => {
    const out = await seaDrill(t, "landing", { wood: [["oak_boat", 1], ...RUN_WOOD], tree: null, arms: ARMS, start: EDGE });
    for (const m of out.fix ?? []) {
      assert.ok(m.across !== null, `across: ${m.program}`);
      assert.equal(m.rowed.length, 1, "rowed");
      assert.equal(m.boatsEnd, 1, `the boat back: ${m.rowed.join(" | ")}`);
    }
  });

  test("bank: the take-back's walk to a boat's drop afloat 1.6 off the nearest dry cell and 4.5 off the bot (z15d-s4's landing as the drill on its place left it): the line throws the TypeError, the fix takes it", { skip: !want("bank") }, async (t) => {
    const results: Record<string, string[]> = {};
    for (const which of ARMS.filter((a) => a !== "fetch")) {
      results[which] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        arm(which);
        await fresh();
        setPerception(arena.bot, OPEN);
        await laySea(null);
        await kit();
        const bot = arena.bot;
        await placeBot({ x: 9630.5, y: SEA.y + 1, z: 9614.5 });
        const drop = { x: 9634.6, y: SEA.y + 0.4, z: 9617.1 };
        const s = await ow(`summon minecraft:item ${drop.x} ${drop.y} ${drop.z} {Item:{id:"minecraft:oak_boat",count:1},PickupDelay:10s,Motion:[0.0,0.0,0.0]}`);
        assert.match(s, /Summoned/, s);
        await eventually(() => Object.values(bot.entities).some((e) => e.name === "item"), "the drop seen", 5000);
        await sleep(1500);
        const t0 = Date.now();
        const said = await dropFromTheBank(arena.body.context(), new Vec3(drop.x, drop.y, drop.z), new Set()).then(
          (r) => `returned ${r}`,
          (e: unknown) => `threw ${e instanceof Error ? e.message : String(e)}`
        );
        await sleep(1000);
        const line = `${said} in ${((Date.now() - t0) / 1000).toFixed(1)} s; boats ${inventoryCount(bot, "oak_boat")}; at ${f1(bot.entity.position)}`;
        t.diagnostic(`MEASURE bank ${which} rep ${rep}: ${line}`);
        results[which].push(line);
      }
    }
    arm("fix");
    for (const r of results.line ?? []) assert.match(r, /threw Cannot read properties of undefined \(reading 'GoalBlock'\)/);
    for (const r of results.fix ?? []) assert.match(r, /boats 1/);
  });

  test("site: z15d-s4's crossing on its own world (the fixture of server 4's world laid on server 6's, the same seed): goTo toward the run's column with an oak boat; the landing on its beach, the take-back", { skip: !want("site") }, async (t) => {
    const out: Record<string, Measured[]> = {};
    for (const which of ARMS) {
      out[which] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        arm(which);
        await fresh();
        setPerception(arena.bot, VANILLA);
        t.diagnostic(`site ${which} rep ${rep}: ${await layReal([LANDING_SITE], { x: RUN.start.x, z: RUN.start.z })}`);
        await toRunStart();
        await kit([["oak_boat", 1], ...RUN_WOOD]);
        const program = `const r = await mc.goTo({x: ${RUN.target.x}, z: ${RUN.target.z}}, {range: 3, timeoutMs: 90000}).catch(e => String(e.message || e).slice(0, 300)); return {r, pos: mc.observe().position};`;
        const m = await measure(`site-${which}-${rep}`, program, { watch: new Vec3(RUN.landing.x, RUN.landing.y, RUN.landing.z), tailMs: 10000, arrived: (p) => p.z >= RUN.landing.z - 0.5 && p.y >= 62.9 });
        say(t, "site", which, rep, m);
        out[which].push(m);
      }
    }
    arm("fix");
    setPerception(arena.bot, OPEN);
    for (const m of (out.fix ?? []).filter((x) => x.rowed.length > 0)) assert.equal(m.boatsEnd, 1, `the boat back: ${m.rowed.join(" | ")}`);
  });

  test("siteAfloat: z15d-s4's crossing on its own world, the bot afloat in the sea at the run's start (no pillar: as the run's bot, which had swum up), an oak boat: the boat set from deep water or not", { skip: !want("siteAfloat") }, async (t) => {
    const results: Record<string, string[]> = {};
    for (const which of ARMS.filter((a) => a !== "fetch")) {
      results[which] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        arm(which);
        await fresh();
        setPerception(arena.bot, VANILLA);
        t.diagnostic(`siteAfloat ${which} rep ${rep}: ${await layReal([LANDING_SITE], { x: RUN.start.x, z: RUN.start.z })}`);
        await toRunStart(false);
        await kit([["oak_boat", 1], ...RUN_WOOD]);
        const program = `const r = await mc.goTo({x: ${RUN.target.x}, z: ${RUN.target.z}}, {range: 3, timeoutMs: 90000}).catch(e => String(e.message || e).slice(0, 300)); return {r, pos: mc.observe().position};`;
        const m = await measure(`siteAfloat-${which}-${rep}`, program, { watch: new Vec3(RUN.landing.x, RUN.landing.y, RUN.landing.z), tailMs: 5000, arrived: (p) => p.z >= RUN.landing.z - 0.5 && p.y >= 62.9, timeoutMs: 120000 });
        const uses = m.samples.filter((x) => / boat_water (use \d|set oak_boat)/.test(x)).map((x) => x.replace(/^[\d.]+ boat_water /, "").slice(0, 90));
        const line = `${m.rowed.length ? "rowed" : "NOT rowed"}, across after ${m.across ?? "-"} s, boats ${m.boatsEnd}; ${uses.join(" | ") || "no use"}`;
        t.diagnostic(`MEASURE siteAfloat ${which} rep ${rep}: ${line}`);
        results[which].push(line);
      }
    }
    arm("fix");
    setPerception(arena.bot, OPEN);
    for (const r of results.fix ?? []) assert.match(r, /^rowed/);
  });

  test("bankReal: the take-back's walk on z15d-s4's own landing (its fixture laid): the boat broken where the run's broke, its drop where the drill on the run's place saw it drift to (1.6 off the nearest dry cell, 4.5 off the bot): the line throws the TypeError, the fix takes it", { skip: !want("bankReal") }, async (t) => {
    const results: Record<string, string[]> = {};
    for (const which of ARMS.filter((a) => a !== "fetch")) {
      results[which] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        arm(which);
        await fresh();
        setPerception(arena.bot, VANILLA);
        t.diagnostic(`bankReal ${which} rep ${rep}: ${await layReal([LANDING_SITE], { x: BANK_REAL.bot.x, z: BANK_REAL.bot.z })}`);
        const bot = arena.bot;
        await ow(`tp {bot} ${BANK_REAL.bot.x} ${BANK_REAL.bot.y} ${BANK_REAL.bot.z} 0 0`);
        await eventually(() => bot.entity.position.distanceTo(new Vec3(BANK_REAL.bot.x, BANK_REAL.bot.y, BANK_REAL.bot.z)) < 1 && !!bot.entity.onGround, "the bot on the run's bank", 30000);
        await cmd("effect clear {bot} minecraft:slow_falling");
        await kit();
        const d = BANK_REAL.drop;
        const said0 = await ow(`summon minecraft:item ${d.x} ${d.y} ${d.z} {Item:{id:"minecraft:oak_boat",count:1},PickupDelay:10s,Motion:[0.0,0.0,0.0]}`);
        assert.match(said0, /Summoned/, said0);
        await eventually(() => Object.values(bot.entities).some((e) => e.name === "item"), "the drop seen", 5000);
        await sleep(1500);
        const t0 = Date.now();
        const said = await dropFromTheBank(arena.body.context(), new Vec3(BANK_REAL.broke.x, BANK_REAL.broke.y, BANK_REAL.broke.z), new Set()).then(
          (r) => `returned ${r}`,
          (e: unknown) => `threw ${e instanceof Error ? e.message : String(e)}`
        );
        await sleep(1000);
        const line = `${said} in ${((Date.now() - t0) / 1000).toFixed(1)} s; boats ${inventoryCount(bot, "oak_boat")}; at ${f1(bot.entity.position)}`;
        t.diagnostic(`MEASURE bankReal ${which} rep ${rep}: ${line}`);
        results[which].push(line);
      }
    }
    arm("fix");
    setPerception(arena.bot, OPEN);
    for (const r of results.line ?? []) assert.match(r, /threw Cannot read properties of undefined \(reading 'GoalBlock'\)/);
    for (const r of results.fix ?? []) assert.match(r, /boats 1/);
  });

  test("sea: the sea z15d-s4 swam after the lost boat, on its own world (16 bands of fixture along the stronghold line): from the leg's start on land 5 over the sea, no boat, the run's wood, the search's goTo legs of 160 to (13059, -11160)", { skip: !want("sea") }, async (t) => {
    const out: Record<string, Measured[]> = {};
    for (const which of ARMS) {
      out[which] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        arm(which);
        await fresh();
        setPerception(arena.bot, VANILLA);
        t.diagnostic(`sea ${which} rep ${rep}: ${await layReal(SEA_SITES, SEA_RUN.start)}`);
        const bot = arena.bot;
        await ow(`tp {bot} ${SEA_RUN.start.x} ${SEA_RUN.start.y} ${SEA_RUN.start.z} 0 0`);
        await eventually(() => bot.entity.position.distanceTo(new Vec3(SEA_RUN.start.x, SEA_RUN.start.y, SEA_RUN.start.z)) < 1.5 && !!bot.entity.onGround, "the bot at the leg's start", 30000);
        await cmd("effect clear {bot} minecraft:slow_falling");
        await kit(RUN_WOOD);
        await sleep(1000);
        const legs = JSON.stringify(SEA_RUN.legs.map((l) => [l.x, l.z]));
        // The run's legs as the stronghold search walks them (walkTo: goTo({x, z}, {range: 6})), each leg's seconds and boat.
        const program = `const out = []; for (const [x, z] of ${legs}) { const t0 = Date.now(); const r = await mc.goTo({x, z}, {range: 6, timeoutMs: 240000}).catch(e => String(e.message || e).slice(0, 160)); out.push({to: [x, z], s: Math.round((Date.now() - t0) / 100) / 10, r: typeof r === "string" ? r : {d: r.distance, rowed: r.rowed ? r.rowed.blocks : 0, way: r.way || null}}); } return {out, boats: mc.inventory().oak_boat || 0};`;
        const goal = SEA_RUN.legs[SEA_RUN.legs.length - 1];
        const m = await measure(`sea-${which}-${rep}`, program, { watch: new Vec3(SEA_RUN.start.x, 63, SEA_RUN.start.z), tailMs: 10000, arrived: (p) => Math.hypot(p.x - goal.x, p.z - goal.z) <= 8, timeoutMs: 900000 });
        say(t, "sea", which, rep, m);
        t.diagnostic(`sea ${which} rep ${rep}: ${m.program.slice(0, 900)}`);
        out[which].push(m);
      }
    }
    arm("fix");
    setPerception(arena.bot, OPEN);
    for (const m of out.fix ?? []) assert.equal(m.made.length, 1, `a boat made: ${m.notMade.join(" | ")}`);
    // A rep a reflex cut (the sea's drowned: the flight takes the bot, as in the run) is not the crossing's to judge.
    for (const m of (out.fix ?? []).filter((x) => !/interrupted/.test(x.program))) assert.ok(m.rowed.length >= 1, "rowed");
  });
});

/** The fixtures of z15d-s4's world after the run (server 4's region files, read offline): the crossing and the landing; the sea it swam after, in bands along the stronghold line. */
const LANDING_SITE = "15e-z15d-s4-landing";
const SEA_SITES = Array.from({ length: 16 }, (_, k) => `15e-z15d-s4-sea${k}`);
const sites = new Map<string, SiteFixture>();
function siteOf(name: string): SiteFixture {
  let s = sites.get(name);
  if (!s) sites.set(name, (s = readSite(name)));
  return s;
}

/**
 * The run's own world laid where it was: each fixture patched into server 6's world (the same seed: only the cells it holds
 * otherwise, siteFixture.ts patchSite), the bot over the box's middle first so that its chunks are in, the mobs in the box
 * gone; then the bot over `end` (x, z). The cells set, a box each.
 */
async function layReal(names: string[], end: { x: number; z: number }): Promise<string> {
  const bot = arena.bot;
  const set: number[] = [];
  await cmd("effect give {bot} minecraft:slow_falling 600 0 true");
  for (const name of names) {
    const site = siteOf(name);
    const K = site.kept;
    const mx = Math.round((K.x0 + K.x1) / 2);
    const mz = Math.round((K.z0 + K.z1) / 2);
    await ow(`tp {bot} ${mx + 0.5} 90 ${mz + 0.5}`);
    const corners = [new Vec3(K.x0, K.y0, K.z0), new Vec3(K.x1, K.y0, K.z0), new Vec3(K.x0, K.y0, K.z1), new Vec3(K.x1, K.y0, K.z1)];
    await eventually(() => Math.abs(bot.entity.position.x - (mx + 0.5)) < 2 && corners.every((c) => !!bot.blockAt(c)), `the chunks of ${name} in`, 60000);
    await sleep(500);
    const rounds = await patchSite(ow, site, (p) => bot.blockAt(p), 2, 1500);
    set.push(rounds.reduce((a, b) => a + b, 0));
    await ow(`kill @e[type=!minecraft:player,x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 20},dz=${K.z1 - K.z0}]`).catch(() => undefined);
  }
  await ow(`tp {bot} ${end.x} 90 ${end.z}`);
  return `the run's world laid: ${names.length} box${names.length === 1 ? "" : "es"}, ${set.reduce((a, b) => a + b, 0)} cells set (${set.join(", ")})`;
}

/**
 * The sea it swam after (180.5 to 192.6 min): the search's leg began on land at (13346, 67, -11871), 5 over the sea, its
 * legs 160 along the stronghold line (strongholdPlan.ts LEG) toward the start's column (12916, -10812): the drill's goTo
 * legs to 160, 320, 480 and 640 along it and to (13059, -11160), 763 along it, open sea the run swam all of.
 */
const SEA_RUN = {
  start: { x: 13346.5, y: 67, z: -11870.5 },
  legs: [
    { x: 13285.8, z: -11722.8 },
    { x: 13225.6, z: -11574.6 },
    { x: 13165.5, z: -11426.5 },
    { x: 13105.3, z: -11278.4 },
    { x: 13059, z: -11160 }
  ]
};

/** The bank: the bot where the drill on the run's place stood after the dismount, the boat broken at the run's spot, its drop where it drifted to there. */
const BANK_REAL = { bot: { x: 13337.4, y: 63, z: -11945.4 }, broke: { x: 13338.3, y: 62.5, z: -11946.7 }, drop: { x: 13340.9, y: 62.4, z: -11948.3 } };

/** z15d-s4's crossing: where it set the boat, the column its goTo went for, the land it got out on. */
const RUN = { start: { x: 13406.5, y: 62.5, z: -12013.6 }, target: { x: 13346.1, z: -11865.4 }, landing: { x: 13337, y: 63, z: -11946 } };

async function toRunStart(pillar = true): Promise<void> {
  const bot = arena.bot;
  await cmd("effect give {bot} minecraft:slow_falling 20 0 true");
  if (pillar) await toRunStartPillar();
  await ow(`tp {bot} ${RUN.start.x} ${RUN.start.y + 1} ${RUN.start.z} 200 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(RUN.start.x, RUN.start.y, RUN.start.z)) < 3, "the bot at the run's start", 30000);
  await eventually(() => !!bot.blockAt(new Vec3(RUN.landing.x, RUN.landing.y - 1, RUN.landing.z)) && !!bot.blockAt(new Vec3(RUN.target.x, 60, RUN.target.z)), "the landing's chunks in", 60000);
  await ow(`kill @e[type=!minecraft:player,x=${RUN.landing.x},y=${RUN.landing.y},z=${RUN.landing.z},distance=..48]`).catch(() => undefined);
  await ow(`kill @e[type=minecraft:item,x=${RUN.start.x},y=${RUN.start.y},z=${RUN.start.z},distance=..24]`).catch(() => undefined);
  await cmd("effect clear {bot} minecraft:slow_falling");
  await sleep(1500);
}

/**
 * A stone pillar under the run's start to its top cell's floor (y 61): the bot stands in the sea with its eyes out, as the
 * run's bot was when it set the boat (it had come up first); from deep water the line often sets no boat (the bot sinks under
 * the surface between the uses: the server's ray then meets the water at the eyes; rowKnobs.afloat, the siteAfloat drill).
 */
async function toRunStartPillar(): Promise<void> {
  await ow(`fill ${Math.floor(RUN.start.x)} 40 ${Math.floor(RUN.start.z)} ${Math.floor(RUN.start.x)} 61 ${Math.floor(RUN.start.z)} minecraft:stone`);
}
