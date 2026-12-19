// Round 18g on the server (docs/phases/18g.md): the owner's answers to 17f2's questions (ceilingGold.ts ceilingGoldKnobs.overhead
// and .open): gold right over the bot up to 14 over the feet counts too when no lava is about; gold within 12 with nothing under
// it is mined too, 7w's catch under it where possible. On z17f-s7's real place (the fixture 17f-z17f-s7-gold with the run's
// changes put back, testing/gold17f.ts), laid in the server's own Nether where it was, with the places of testing/gold18g.ts.
//
// Cases (CEIL18G names them, a comma list; CEIL18G_REPS the reps of each, default 1; CEIL18G_ARM "line" or "fix", default fix:
// "line" 17f2's (ceilingGoldKnobs.near and .fall on, .overhead and .open off), "fix" 18g's (all on); the floor and the ghast
// rules on in both):
//   overhead    the model's mc.mine of a vein set into the cavern's roof 13 over the floor, from right under it (13.5 off, a
//               build up of 8); then 15 s with no program (the gather reflex between programs fetches the drops it can).
//   overlava    the model's mc.mine of an ore set into the roof 14 over the floor north of the cavern from right under it, the
//               place's own lava fall 8 across (14.5 off, a build up of 9).
//   arrival     the gold watch (netherGold.ts) for 45 s at the edge of the portal's ledge right under the arrival's six ores of
//               the place's own (13 and 14 over the feet), no gold carried.
//   arrivalmine the model's mc.mine of the arrival's (-2033, 79, 2352) from the same stand; then 15 s with no program.
//   open        the model's mc.mine of a vein set into the roof over the drop east of the portal's ledge (nothing under it) from
//               the top of the mound beside the portal (7.1 off); then 15 s with no program.
// Measured (one MEASURE line a rep): the program's outcome, the blocks built and where (across from the ore), the highest feet,
// the vein's ores mined, the gold got, the catch blocks set under the ores, seconds on a weak floor, falls, the lowest health,
// died. Needs a running server (MC_SERVER, under lockrun).
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { floorGivesWay, resistanceOf } from "./blastFloor";
import { ceilingGoldKnobs, forgetWalkRegion, markGhastSeen } from "./ceilingGold";
import { recordFalls, type FallRecord } from "./fallLog";
import { forgetNetherGold } from "./netherGold";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { ARRIVAL_ORES_17F, FLOOR_17F, placeBefore17f, ROOF_ORE_17F } from "./testing/gold17f";
import { ARRIVAL_EDGE_18G, LAVA_ORE_18G, LAVA_START_18G, OPEN_ORE_18G, OPEN_START_18G, OPEN_VEIN_18G, OVERHEAD_ORE_18G, OVERHEAD_START_18G, OVERHEAD_VEIN_18G } from "./testing/gold18g";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.CEIL18G ?? "overhead").split(",").filter(Boolean);
const REPS = Number(process.env.CEIL18G_REPS ?? 1);
const ARM = (process.env.CEIL18G_ARM ?? "fix").trim().toLowerCase();
const TAG = "ceil18g";

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const falls: FallRecord[] = [];
let deaths = 0;

const SITE = placeBefore17f();
const K = SITE.kept;
const BOX = `x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 20},dz=${K.z1 - K.z0}`;

function applyArm(): void {
  ceilingGoldKnobs.floor = "on";
  ceilingGoldKnobs.ghast = "on";
  ceilingGoldKnobs.near = "on";
  ceilingGoldKnobs.fall = "on";
  ceilingGoldKnobs.overhead = ARM === "fix" ? "on" : "off";
  ceilingGoldKnobs.open = ARM === "fix" ? "on" : "off";
}

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${ARM} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("CeilBot18g");
  useArena(arena);
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await unloadSite((c) => nether(c), SITE).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
  forgetNetherGold(arena.bot);
  forgetWalkRegion(arena.bot);
  markGhastSeen(arena.bot, null);
  applyArm();
});

/** z17f-s7's kit at its climb (17f's): iron worn, a shield in the off hand and two carried, `nuggets` gold. */
async function kit(nuggets: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  const items: Array<[string, number]> = [
    ["iron_sword", 1], ["iron_pickaxe", 1], ["iron_pickaxe", 1], ["cobblestone", 64], ["cobblestone", 46], ["netherrack", 22], ["cooked_beef", 22], ["cooked_porkchop", 22],
    ["cooked_mutton", 10], ["cooked_chicken", 8], ["birch_log", 14], ["oak_log", 3], ["birch_planks", 5], ["coal", 17], ["iron_ingot", 10], ["shield", 1], ["shield", 1],
    ["oak_boat", 1], ["birch_boat", 1], ["water_bucket", 1], ["flint_and_steel", 1], ["crafting_table", 2], ["furnace", 1], ["gravel", 8], ["feather", 11], ["oak_door", 3]
  ];
  if (nuggets > 0) items.push(["gold_nugget", nuggets]);
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the kit on", 10000);
}

async function toPlace(p: Vec3Like, yaw: number, within = 0.05): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < within && Math.abs(bot.entity.position.z - p.z) < within, "at the place", 30000);
}

/** The place as before the run (what a rep changed put back from the fixture), the veins named set into its roof. */
async function patchThePlace(veins: ReadonlyArray<readonly [number, number, number]>): Promise<void> {
  const bot = arena.bot;
  await toPlace(FLOOR_17F, 0);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 30000);
  await sleep(1000);
  const set = await patchSite((c) => nether(c), SITE, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  for (const [x, y, z] of veins) await nether(`setblock ${x} ${y} ${z} minecraft:nether_gold_ore`);
  await eventually(
    () => bot.blockAt(new Vec3(ROOF_ORE_17F.x, ROOF_ORE_17F.y, ROOF_ORE_17F.z))?.name === "nether_gold_ore" && veins.every(([x, y, z]) => bot.blockAt(new Vec3(x, y, z))?.name === "nether_gold_ore"),
    "the place laid",
    8000
  );
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
}

async function sweep(): Promise<void> {
  await nether(`kill @e[type=!minecraft:player,type=!minecraft:fireball,type=!minecraft:item,tag=!${TAG},${BOX}]`).catch(() => undefined);
}

interface Watch {
  t0: number;
  lines: string[];
  maxY: number;
  minHealth: number;
  built: Vec3[];
  dug: number;
  weakS: number;
  weakFall: number;
  walkUnder: string[];
  died: boolean;
  falls: string[];
  stop(): void;
}

const BUILT = new Set(["cobblestone", "netherrack", "cobbled_deepslate", "dirt", "blackstone", "gravel", "birch_planks", "oak_planks"]);

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const falls0 = falls.length;
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  const w: Watch = { t0, lines: [], maxY: bot.entity.position.y, minHealth: bot.health, built: [], dug: 0, weakS: 0, weakFall: 0, walkUnder: [], died: false, falls: [], stop: () => undefined };
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  const offs = [
    on<{ name: string; why: string }>("reaction_start", (d) => void w.lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 200)}`)),
    on<{ name: string; outcome: string }>("reaction_end", (d) => void w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 260)}`)),
    on<Record<string, unknown>>("nether_gold", (d) => {
      w.lines.push(`${at()} nether_gold ${where()} ${JSON.stringify(d).slice(0, 240)}`);
      if (d.ceiling === "walk under") w.walkUnder.push(`${at()} to ${JSON.stringify(d.stand)}${d.error ? ` failed: ${String(d.error).slice(0, 120)}` : ""} (${d.ms} ms)`);
    }),
    on<string>("strip_mine", (d) => void w.lines.push(`${at()} strip_mine ${String(typeof d === "string" ? d : JSON.stringify(d)).slice(0, 160)}`)),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    })
  ];
  const onUpdate = (old: { name?: string; boundingBox?: string } | null, now: { name?: string; position?: Vec3 } | null): void => {
    if (!now?.position || !bot.entity?.position || now.position.offset(0.5, 0.5, 0.5).distanceTo(bot.entity.position) > 5) return;
    const wasAir = old?.name === "air" || old?.name === "cave_air";
    if (wasAir && BUILT.has(now.name ?? "")) w.built.push(now.position.clone());
    else if (!wasAir && old?.boundingBox === "block" && (now.name === "air" || now.name === "cave_air")) w.dug += 1;
  };
  bot.on("blockUpdate", onUpdate as never);
  let ticks = 0;
  const resistance = resistanceOf(bot);
  const onTick = (): void => {
    if (!bot.entity || bot.health <= 0) return;
    w.maxY = Math.max(w.maxY, bot.entity.position.y);
    if (++ticks % 5 !== 0 || !bot.entity.onGround) return;
    const weak = floorGivesWay((p) => bot.blockAt(p), resistance, bot.entity.position, bot.health);
    if (weak) {
      w.weakS += 0.25;
      w.weakFall = Math.max(w.weakFall, Number.isFinite(weak.fall) ? weak.fall : 99);
    }
  };
  bot.on("physicsTick", onTick);
  w.stop = () => {
    for (const off of offs) off();
    bot.removeListener("blockUpdate", onUpdate as never);
    bot.removeListener("physicsTick", onTick);
    w.died = deaths > deaths0;
    w.falls = falls.slice(falls0).filter((f) => f.blocks >= 4).map((f) => `${f.blocks} from (${r1(f.from.x)},${r1(f.from.y)},${r1(f.from.z)}) to (${r1(f.to.x)},${r1(f.to.y)},${r1(f.to.z)}) into ${f.landedIn}`);
  };
  return w;
}

async function endCase(w: Watch): Promise<void> {
  arena.body.interrupt("the case's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  await sleep(1000);
  w.stop();
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
}

const nuggetsOf = (): number => arena.bot.inventory.items().filter((i) => i.name === "gold_nugget").reduce((n, i) => n + i.count, 0);
const minedOf = (vein: ReadonlyArray<readonly [number, number, number]>): number => vein.filter(([x, y, z]) => arena.bot.blockAt(new Vec3(x, y, z))?.name !== "nether_gold_ore").length;

function summary(w: Watch, nuggets0: number, ore: Vec3Like | null, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const p = arena.bot.entity?.position;
  // Where the blocks were built: the columns, and how far across from the ore's middle the farthest one is.
  const cols = [...new Set(w.built.map((b) => `${b.x},${b.z}`))];
  const across = ore && w.built.length > 0 ? r1(Math.max(...w.built.map((b) => Math.hypot(b.x + 0.5 - (ore.x + 0.5), b.z + 0.5 - (ore.z + 0.5))))) : null;
  return {
    died: w.died,
    falls: w.falls,
    minHealth: r1(w.minHealth),
    maxY: r1(w.maxY),
    built: w.built.length,
    builtColumns: cols,
    builtAcross: across,
    dug: w.dug,
    weakS: w.weakS,
    weakFall: w.weakFall,
    nuggets: nuggetsOf() - nuggets0,
    walkUnder: w.walkUnder,
    end: p ? `(${r1(p.x)},${r1(p.y)},${r1(p.z)})` : "?",
    ...extra,
    lines: w.lines
  };
}

function outcome(r: { status: string; error?: { code?: string; message?: string }; durationMs: number } | null): Record<string, unknown> {
  if (!r) return { status: "none" };
  return { status: r.status, ms: r.durationMs, ...(r.error ? { code: r.error.code, error: String(r.error.message ?? "").slice(0, 420) } : {}) };
}

const mineOf = (p: Vec3Like): string => `const m = await mc.mine({x:${p.x},y:${p.y},z:${p.z}});
return {mined:m.mined, collected:m.collected, vein:m.vein && m.vein.mined, caught:m.caughtDrops, left:m.dropsLeft, position:mc.observe().position};`;

/** One program from `start` on the real place with `veins` set, `nuggets` carried; `afterMs` with no program after it (the chores). */
async function programCase(name: string, rep: number, start: Vec3Like, veins: ReadonlyArray<readonly [number, number, number]>, code: string, ore: Vec3Like, nuggets: number, afterMs = 0, mined: ReadonlyArray<readonly [number, number, number]> = veins): Promise<void> {
  await kit(nuggets);
  await patchThePlace(veins);
  await toPlace(start, 90);
  await sleep(1500);
  const open = openUnderOf(mined.length > 0 ? mined : [[ore.x, ore.y, ore.z]]);
  const n0 = nuggetsOf();
  const w = watch();
  arena.body.reflexes.start();
  const sweeping = setInterval(() => void sweep(), 3000);
  let r = null;
  try {
    r = await arena.body.runProgram(code, { timeoutMs: 150_000 }).catch(() => null);
    const atEnd = nuggetsOf() - n0;
    w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s the program's end: ${atEnd} gold_nugget got`);
    for (const t1 = Date.now(); Date.now() - t1 < afterMs && arena.bot.health > 0; ) await sleep(200);
  } finally {
    clearInterval(sweeping);
  }
  const done = minedOf(mined.length > 0 ? mined : [[ore.x, ore.y, ore.z]]);
  const caught = catchesUnder(open);
  await endCase(w);
  result(name, rep, summary(w, n0, ore, { veinMined: done, caughtUnder: caught, program: outcome(r) }));
}

/** The gold watch with no gold and no program for 45 s from `start` on the real place with `veins` set. */
async function watchCase(name: string, rep: number, start: Vec3Like, veins: ReadonlyArray<readonly [number, number, number]>, ore: Vec3Like, mined: ReadonlyArray<readonly [number, number, number]> = veins): Promise<void> {
  await kit(0);
  await patchThePlace(veins);
  await toPlace(start, 90);
  await sleep(1500);
  const open = openUnderOf(mined);
  const w = watch();
  arena.body.reflexes.start();
  const sweeping = setInterval(() => void sweep(), 3000);
  try {
    while (Date.now() - w.t0 < 45_000 && arena.bot.health > 0) await sleep(200);
  } finally {
    clearInterval(sweeping);
  }
  const done = minedOf(mined);
  const caught = catchesUnder(open);
  await endCase(w);
  result(name, rep, summary(w, 0, ore, { veinMined: done, caughtUnder: caught }));
}

/** The cells under the ores open as the place is laid (read before the case). */
function openUnderOf(cells: ReadonlyArray<readonly [number, number, number]>): Vec3[] {
  return cells.map(([x, y, z]) => new Vec3(x, y - 1, z)).filter((p) => arena.bot.blockAt(p)?.boundingBox === "empty" && !cells.some(([x, y, z]) => p.x === x && p.y === y && p.z === z));
}
/** Of those, the ones that hold a block now (7w's catch, or a pillar's top right under the ore). */
function catchesUnder(open: readonly Vec3[]): number {
  return open.filter((p) => arena.bot.blockAt(p)?.boundingBox === "block").length;
}

const LAVA_VEIN: ReadonlyArray<readonly [number, number, number]> = [[LAVA_ORE_18G.x, LAVA_ORE_18G.y, LAVA_ORE_18G.z]];
const ARRIVAL_ORE = { x: -2033, y: 79, z: 2352 };

for (let rep = 1; rep <= REPS; rep++) {
  test(`overhead ${ARM} ${rep}: the model's mine of a vein in the cavern's roof 13 over the floor right over the bot (13.5 off)`, { skip: !ONLY.includes("overhead"), timeout: 300_000 }, () =>
    programCase("overhead", rep, OVERHEAD_START_18G, OVERHEAD_VEIN_18G, mineOf(OVERHEAD_ORE_18G), OVERHEAD_ORE_18G, 25, 15_000));
  test(`overlava ${ARM} ${rep}: the model's mine of an ore 14 over the floor right over the bot, the place's lava fall 8 across`, { skip: !ONLY.includes("overlava"), timeout: 300_000 }, () =>
    programCase("overlava", rep, LAVA_START_18G, LAVA_VEIN, mineOf(LAVA_ORE_18G), LAVA_ORE_18G, 25));
  test(`arrival ${ARM} ${rep}: the gold watch at the ledge's edge right under the arrival's six (13 and 14 over the feet)`, { skip: !ONLY.includes("arrival"), timeout: 300_000 }, () =>
    watchCase("arrival", rep, ARRIVAL_EDGE_18G, [], ARRIVAL_ORE, ARRIVAL_ORES_17F));
  test(`arrivalmine ${ARM} ${rep}: the model's mine of the arrival's ore 13 over the ledge's edge`, { skip: !ONLY.includes("arrivalmine"), timeout: 300_000 }, () =>
    programCase("arrivalmine", rep, ARRIVAL_EDGE_18G, [], mineOf(ARRIVAL_ORE), ARRIVAL_ORE, 25, 15_000, ARRIVAL_ORES_17F));
  test(`open ${ARM} ${rep}: the model's mine of a vein in the roof over the drop beside the portal's ledge (7.1 off, nothing under it)`, { skip: !ONLY.includes("open"), timeout: 300_000 }, () =>
    programCase("open", rep, OPEN_START_18G, OPEN_VEIN_18G, mineOf(OPEN_ORE_18G), OPEN_ORE_18G, 25, 15_000));
}

