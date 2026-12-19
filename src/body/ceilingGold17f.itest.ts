// Round 17f on the server (docs/phases/17f.md): z17f-s7's death (the line f6d87da5, server 7, 89.3 min, "tried to swim in lava"
// in the Nether). Full iron, a shield, an iron sword, no golden helmet. The arrival's gold mining built a pillar of 10 from the
// portal's floor to six ores in the roof over it; the model's mc.goTo({x: -2076, y: 88, z: 2336}, {range: 3}) and mc.mine of it
// climbed and built from the cavern's floor at y 75 to y 90 to a vein in the roof of a chimney; a ghast's ball (step_aside);
// then its mc.mine of the floor's ore (-2065, 77, 2385) walked from the high shelf along its edge, one layer of netherrack over a
// drop of 49, a ghast 6 off charging: the ball's burst took the layer, a fall of 56.5 into the lava sea.
// The place: the fixture 17f-z17f-s7-gold read offline from the death world with the run's changes put back (testing/gold17f.ts),
// laid in server's own Nether where it was (patchSite: the seed is the same, only what differs is set).
//
// Cases (CEIL17F names them, a comma list; CEIL17F_REPS the reps of each, default 1; CEIL17F_ARM "line" or "fix", default fix:
// ceilingGold.ts ceilingGoldKnobs off or on):
//   arrival  the arrival: the bot just out of the portal at (-2039.5, 68, 2353.5), no gold, the reflexes on and no program: the gold
//            watch's mining (netherGold.ts mineGoldOre, as the run's arrival mined) for 45 s.
//   ceiling  the model's climb: the bot on the cavern's floor at (-2064.5, 75, 2353.5) with the run's 25 nuggets, its program
//            mc.goTo({x: -2076, y: 88, z: 2336}, {range: 3, timeoutMs: 90000}) then mc.mine of it (the run's two programs in one).
//   ledge    the model's next program, mc.mine({x: -2065, y: 77, z: 2385}) (the floor's gold), from where the climb leaves the bot
//            (line: the shelf the run's step_aside left it on, (-2072.5, 83, 2338.5); fix: the cavern's floor, where the refusal
//            leaves it), a ghast held still where the run's charged from (-2059.1, 81.2, 2347.6), its balls at the bot every 3.5 s
//            from 0.5 s on (the run's came 3 s into the program); 40 s. CEIL17F_GHAST=live: the ghast with its own mind there
//            (it charges and shoots by itself; firm_ground reads its charge as in the run), no balls by command ("ledgelive").
//   over     gold in a low roof right over the bot (a floor of netherrack 9 across over the Nether's roof, a roof 8 over it, the
//            ore over the middle): mc.mine of it, a build up of 2; the same both ways.
//   overedge the same over a floor of 3 across (the Nether's roof 31 under it: a deep edge within 1), a ghast seen 5 s before
//            (the memory set): the line builds up, the fix refuses.
// Measured (one MEASURE line a rep): the program's outcome and error, the highest feet, the blocks built, the gold got, the falls
// of 4 or more, the lowest health, died, the reactions.
// Needs a running server (MC_SERVER, under lockrun).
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
import { FLOOR_17F, FLOOR_ORE_17F, GHAST_17F, placeBefore17f, PORTAL_17F, ROOF_ORE_17F, SHELF_17F, VEIN_17F } from "./testing/gold17f";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.CEIL17F ?? "ceiling").split(",").filter(Boolean);
const REPS = Number(process.env.CEIL17F_REPS ?? 1);
const ARM = (process.env.CEIL17F_ARM ?? "fix").trim().toLowerCase();
const TAG = "ceil17f";
/** ledge: "held" (default: a ghast held still, its balls by command every 3.5 s) or "live" (a ghast with its own mind where the
 * run's was: it charges and shoots by itself, so firm_ground reads its charge as in the run). */
const GHAST = (process.env.CEIL17F_GHAST ?? "held").trim().toLowerCase();

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const falls: FallRecord[] = [];
let deaths = 0;

const SITE = placeBefore17f();
const K = SITE.kept;
const BOX = `x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 20},dz=${K.z1 - K.z0}`;
/** The built places over the Nether's roof, north of the real place (outside its box). */
const SKY = { x: -2050, y: 160, z: 2300 };

function applyArm(): void {
  const on = ARM !== "line" ? "on" : "off";
  ceilingGoldKnobs.floor = on;
  ceilingGoldKnobs.ghast = on;
}

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${ARM} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("CeilBot17f");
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

/** z17f-s7's kit at its climb (the observe at 5278.8 s): iron worn, a shield in the off hand and two carried, `nuggets` gold. */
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

/** The place as before the run, what a rep changed put back from the fixture. */
async function patchThePlace(): Promise<void> {
  const bot = arena.bot;
  await toPlace(FLOOR_17F, 0);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 30000);
  await sleep(1000);
  const set = await patchSite((c) => nether(c), SITE, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await eventually(() => bot.blockAt(new Vec3(ROOF_ORE_17F.x, ROOF_ORE_17F.y, ROOF_ORE_17F.z))?.name === "nether_gold_ore" && bot.blockAt(new Vec3(-2068, 80, 2342))?.name === "netherrack" && bot.blockAt(new Vec3(-2035, 75, 2352))?.name === "air", "the place laid", 8000);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
}

/** Every stray swept from the place (not the case's own, nor fireballs and items). */
async function sweep(): Promise<void> {
  await nether(`kill @e[type=!minecraft:player,type=!minecraft:fireball,type=!minecraft:item,tag=!${TAG},${BOX}]`).catch(() => undefined);
}

let ghastOwner = "";
async function noteGhastOwner(): Promise<void> {
  const out = await nether(`data get entity @e[type=minecraft:ghast,tag=${TAG},limit=1] UUID`);
  const m = /\[I;\s*(-?\d+),\s*(-?\d+),\s*(-?\d+),\s*(-?\d+)\]/.exec(out);
  ghastOwner = m ? `Owner:[I;${m[1]},${m[2]},${m[3]},${m[4]}],` : "";
}

/** A ghast's fireball from the ghast's muzzle at the bot's middle (16v's): power 1. */
async function fire(ghast: Vec3Like = GHAST_17F): Promise<void> {
  const bot = arena.bot;
  if (bot.health <= 0 || !bot.entity) return;
  const p = bot.entity.position;
  const eye = { x: ghast.x, y: ghast.y + 2.6, z: ghast.z };
  const d = { x: p.x - eye.x, y: p.y + 0.9 - eye.y, z: p.z - eye.z };
  const n = Math.hypot(d.x, d.y, d.z);
  const from = { x: eye.x + (d.x / n) * 4, y: eye.y + (d.y / n) * 4, z: eye.z + (d.z / n) * 4 };
  const m = (v: number): string => `${((v / n) * 0.1).toFixed(4)}d`;
  await nether(`summon minecraft:fireball ${from.x.toFixed(2)} ${from.y.toFixed(2)} ${from.z.toFixed(2)} {${ghastOwner}Motion:[${m(d.x)},${m(d.y)},${m(d.z)}],acceleration_power:0.1d,ExplosionPower:1b}`);
}

interface Watch {
  t0: number;
  lines: string[];
  maxY: number;
  minHealth: number;
  built: number;
  dug: number;
  /** Seconds on the ground on a floor a ghast's burst takes (one weak layer over a deep drop, blastFloor.ts floorGivesWay), and its deepest fall. */
  weakS: number;
  weakFall: number;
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
  const w: Watch = { t0, lines: [], maxY: bot.entity.position.y, minHealth: bot.health, built: 0, dug: 0, weakS: 0, weakFall: 0, died: false, falls: [], stop: () => undefined };
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  const offs = [
    on<{ name: string; why: string }>("reaction_start", (d) => void w.lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 220)}`)),
    on<{ name: string; outcome: string }>("reaction_end", (d) => void w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 300)}`)),
    on<Record<string, unknown>>("nether_gold", (d) => void w.lines.push(`${at()} nether_gold ${JSON.stringify(d).slice(0, 240)}`)),
    on<string>("strip_mine", (d) => void w.lines.push(`${at()} strip_mine ${String(typeof d === "string" ? d : JSON.stringify(d)).slice(0, 160)}`)),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    })
  ];
  // Blocks the bot set (air to a plain block) and dug (a full block to air) within 5 of it.
  const onUpdate = (old: { name?: string; boundingBox?: string } | null, now: { name?: string; position?: Vec3 } | null): void => {
    if (!now?.position || !bot.entity?.position || now.position.offset(0.5, 0.5, 0.5).distanceTo(bot.entity.position) > 5) return;
    const wasAir = old?.name === "air" || old?.name === "cave_air";
    if (wasAir && BUILT.has(now.name ?? "")) w.built += 1;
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
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
}

const nuggetsOf = (): number => arena.bot.inventory.items().filter((i) => i.name === "gold_nugget").reduce((n, i) => n + i.count, 0);

function summary(w: Watch, nuggets0: number, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const p = arena.bot.entity?.position;
  return { died: w.died, falls: w.falls, minHealth: r1(w.minHealth), maxY: r1(w.maxY), built: w.built, dug: w.dug, weakS: w.weakS, weakFall: w.weakFall, nuggets: nuggetsOf() - nuggets0, end: p ? `(${r1(p.x)},${r1(p.y)},${r1(p.z)})` : "?", ...extra, lines: w.lines };
}

/** A program's outcome in short. */
function outcome(r: { status: string; error?: { code?: string; message?: string }; durationMs: number } | null): Record<string, unknown> {
  if (!r) return { status: "none" };
  return { status: r.status, ms: r.durationMs, ...(r.error ? { code: r.error.code, error: String(r.error.message ?? "").slice(0, 400) } : {}) };
}

/** The model's program (the run's code: it names the gold, so the gold watch keeps out of it). */
const CLIMB = `const r = await mc.goTo({x:${ROOF_ORE_17F.x},y:${ROOF_ORE_17F.y},z:${ROOF_ORE_17F.z}},{range:3,timeoutMs:90000});
const m = await mc.mine({x:${ROOF_ORE_17F.x},y:${ROOF_ORE_17F.y},z:${ROOF_ORE_17F.z}});
return {route:r,mined:m,position:mc.observe().position,ore:mc.findBlocks("nether_gold_ore",{maxDistance:32,count:20}).length};`;
const FLOOR_MINE = `const r = await mc.mine({x:${FLOOR_ORE_17F.x},y:${FLOOR_ORE_17F.y},z:${FLOOR_ORE_17F.z}});
return {result:r,position:mc.observe().position,ore:mc.findBlocks("nether_gold_ore",{maxDistance:32,count:20}).length};`;

for (let rep = 1; rep <= REPS; rep++) {
  test(`arrival ${ARM} ${rep}: z17f-s7's arrival with no gold: the gold watch builds no pillar to the roof's ores`, { skip: !ONLY.includes("arrival"), timeout: 300_000 }, async () => {
    await kit(0);
    await patchThePlace();
    // Just out of the portal's east side (the run's arrival stood in its plane at x -2040.5 until it stepped out).
    await toPlace({ x: PORTAL_17F.x + 1, y: PORTAL_17F.y, z: PORTAL_17F.z }, 270);
    await sleep(1500);
    const w = watch();
    arena.body.reflexes.start();
    const sweeping = setInterval(() => void sweep(), 3000);
    try {
      while (Date.now() - w.t0 < 45_000 && arena.bot.health > 0) await sleep(200);
    } finally {
      clearInterval(sweeping);
    }
    const roof = [[-2033, 79, 2352], [-2032, 79, 2352], [-2033, 79, 2353], [-2033, 80, 2352], [-2032, 80, 2352], [-2033, 80, 2353]].filter(([x, y, z]) => arena.bot.blockAt(new Vec3(x, y, z))?.name !== "nether_gold_ore").length;
    await endCase(w);
    result("arrival", rep, summary(w, 0, { roofOresMined: roof }));
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`ceiling ${ARM} ${rep}: z17f-s7's climb from the cavern's floor to the roof's vein: refused (fix) or built up (line)`, { skip: !ONLY.includes("ceiling"), timeout: 300_000 }, async () => {
    await kit(25);
    await patchThePlace();
    await toPlace(FLOOR_17F, 135);
    await sleep(1500);
    const n0 = nuggetsOf();
    const w = watch();
    arena.body.reflexes.start();
    const sweeping = setInterval(() => void sweep(), 3000);
    let r = null;
    try {
      r = await arena.body.runProgram(CLIMB, { timeoutMs: 150_000 }).catch(() => null);
    } finally {
      clearInterval(sweeping);
    }
    await endCase(w);
    result("ceiling", rep, summary(w, n0, { program: outcome(r) }));
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`ledge ${ARM} ${rep}: z17f-s7's walk to the floor's gold with a ghast's balls, from where the climb leaves the bot`, { skip: !ONLY.includes("ledge"), timeout: 300_000 }, async () => {
    await kit(44);
    await patchThePlace();
    // Where the climb leaves the bot: the line on the shelf (its step_aside's stand), the fix on the cavern's floor (refused).
    const start = ARM === "line" ? SHELF_17F : FLOOR_17F;
    // The line's climb took the vein (the run's: 3 of it mined, the rest gone by the end).
    if (ARM === "line") for (const [x, y, z] of VEIN_17F) await nether(`setblock ${x} ${y} ${z} minecraft:air`);
    await toPlace(start, ARM === "line" ? 0 : 135);
    await nether(`summon minecraft:ghast ${GHAST_17F.x} ${GHAST_17F.y} ${GHAST_17F.z} {${GHAST === "live" ? "" : "NoAI:1b,"}PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
    await noteGhastOwner();
    await sleep(1500);
    const n0 = nuggetsOf();
    const w = watch();
    arena.body.reflexes.start();
    const sweeping = setInterval(() => void sweep(), 3000);
    const ms = 40_000;
    let r = null;
    const program = arena.body.runProgram(FLOOR_MINE, { timeoutMs: 90_000 }).then((x) => (r = x), () => null);
    try {
      for (let next = Date.now() + 500; GHAST !== "live" && Date.now() - w.t0 < ms - 2500 && arena.bot.health > 0; next += 3500) {
        while (Date.now() < next && arena.bot.health > 0) await sleep(20);
        if (arena.bot.health <= 0 || Date.now() - w.t0 >= ms - 2500) break;
        w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s shot at the bot at (${r1(arena.bot.entity.position.x)},${r1(arena.bot.entity.position.y)},${r1(arena.bot.entity.position.z)})`);
        await fire().catch(() => undefined);
      }
      while (Date.now() - w.t0 < ms && arena.bot.health > 0) await sleep(100);
    } finally {
      clearInterval(sweeping);
    }
    await endCase(w);
    await program;
    result(GHAST === "live" ? "ledgelive" : "ledge", rep, summary(w, n0, { start: `(${start.x},${start.y},${start.z})`, program: outcome(r) }));
  });
}

/** A floor of netherrack `half`*2+1 across at SKY.y over the Nether's roof, a roof 8 over it 9 across, the ore over the middle. */
async function skyPlace(half: number): Promise<Vec3Like> {
  const { x, y, z } = SKY;
  // On the cavern's floor first (the sky place's chunks load with the place's), then the fills, then onto the floor built.
  await toPlace(FLOOR_17F, 0);
  await sleep(1500);
  await nether(`fill ${x - 6} ${y - 1} ${z - 6} ${x + 6} ${y + 10} ${z + 6} minecraft:air`);
  await nether(`fill ${x - half} ${y} ${z - half} ${x + half} ${y} ${z + half} minecraft:netherrack`);
  await nether(`fill ${x - 4} ${y + 8} ${z - 4} ${x + 4} ${y + 8} ${z + 4} minecraft:netherrack`);
  await nether(`setblock ${x} ${y + 8} ${z} minecraft:nether_gold_ore`);
  await toPlace({ x: x + 0.5, y: y + 1, z: z + 0.5 }, 0);
  await eventually(() => arena.bot.blockAt(new Vec3(x, y + 8, z))?.name === "nether_gold_ore" && arena.bot.entity.onGround, "the sky place", 10000);
  return { x, y: y + 8, z };
}

for (const [name, half, ghast] of [["over", 4, false], ["overedge", 1, true]] as const) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`${name} ${ARM} ${rep}: gold in a low roof right over the bot${ghast ? ", a floor of 3 over the Nether's roof, a ghast seen 5 s ago" : ""}`, { skip: !ONLY.includes(name), timeout: 300_000 }, async () => {
      await kit(0);
      const ore = await skyPlace(half);
      await sleep(1000);
      if (ghast) markGhastSeen(arena.bot, Date.now() - 5000);
      const w = watch();
      arena.body.reflexes.start();
      let r = null;
      try {
        r = await arena.body.runProgram(`const m = await mc.mine({x:${ore.x},y:${ore.y},z:${ore.z}}); return {mined:m, position:mc.observe().position};`, { timeoutMs: 60_000 }).catch(() => null);
      } finally {
        markGhastSeen(arena.bot, null);
      }
      const got = arena.bot.blockAt(new Vec3(ore.x, ore.y, ore.z))?.name !== "nether_gold_ore";
      await endCase(w);
      result(name, rep, summary(w, 0, { oreMined: got, program: outcome(r) }));
      await nether(`fill ${SKY.x - 6} ${SKY.y - 1} ${SKY.z - 6} ${SKY.x + 6} ${SKY.y + 10} ${SKY.z + 6} minecraft:air`).catch(() => undefined);
    });
  }
}
