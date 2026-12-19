// Round 17i2 on the server (docs/phases/17i2.md), a follow-up of 17i: z17g-s8's place (the line f6d87da5, server 8, 187.0 min, the
// Nether, "slain by Magma Cube"), a basalt delta at (2202.7, 69, 1433.3) before the fortress, full iron, a shield, an iron sword.
// After 17i's swarm rule (three or more small cubes about the bot are fought) the owner's answers to its open points (2026-12-02):
// "small cubes should not interrupt eating." and "only to the sword when the cube does not die with the current one."
// (smallCubes.ts letBeKnobs). In z17g-s8 11 meals were begun in 9 s and none eaten ("the meal stopped: magma_cube 1.5 blocks away,
// in reach"), the melon slice left in the hand each time, and the swats struck with it (it never kills a small cube).
// The fixture 17i-z17g-s8-delta (17i's: read offline from a copy of the death world's r.4.2.mca), patched into this server's Nether
// of the same seed where the death world had it, the mobs in its box killed, mobs not spawning, difficulty easy, the vanilla
// profile; the run's kit and hotbar (melon slice 0, iron pickaxe 1, stone pickaxe 2, iron sword 3 in hand).
// Cases (MEAL17I2, a comma list; all by default), each in the arms of MEAL17I2_ARMS ("line": both knobs off, 17i's line; "fix":
// meal and sword on, start off (the round's fix); "start": the three on (a small cube's blow holds no meal back either); "meal":
// letBeKnobs.meal only; "sword": letBeKnobs.sword only; line and fix by default), MEAL17I2_REPS reps (default 4):
//   one   one small cube 1.8 off east of the bot, health 12, food 14 (a meal due: the bar at 14, no healing under 18), 37 melon
//         slices and 2 cooked porkchops carried; the model's program as the run's (its goTo east) from 4.7 s on and again 4.7 s
//         after each end (MEAL17I2_MODEL=off: between programs); MEAL17I2_MS (20 s by default).
//   two   the same with two small cubes (1.8 east and 2.8 north-west): fewer than three, 12o's let be in both arms (17i's swarm
//         needs three).
// One MEASURE line a rep: the meals begun, eaten and cut (and why), the swats and what struck, the cube blows, the small cubes
// killed, the health (lowest, at the end), the food at the end.
// Run with: MC_SERVER=3 npx tsx tools/coordinator/lockrun.ts 3 "17i2 meal" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/smallCubeMeal17i2.itest.ts
import { after, before, test, type TestContext } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { parseCount } from "../eval/gameFacts";
import { DAMAGE_TYPES } from "../eval/hits";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { letBeKnobs } from "./smallCubes";
import { openArena, type Arena } from "./testing/arena";
import { useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";

type Arm = "line" | "fix" | "meal" | "sword" | "start";
const ONLY = (process.env.MEAL17I2 ?? "one,two").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const ARMS = (process.env.MEAL17I2_ARMS ?? "line,fix").split(",").filter(Boolean) as Arm[];
const REPS = Number(process.env.MEAL17I2_REPS ?? 4);
const MODEL = (process.env.MEAL17I2_MODEL ?? "goto").trim().toLowerCase();
const MS = Number(process.env.MEAL17I2_MS ?? 20000);
const HEALTH = 12;
const FOOD = 14;
const TAG = "meal17i2";

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const f1 = (p: Vec3Like): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

const SITE = readSite("17i-z17g-s8-delta");
const K = SITE.kept;
const BOX = `x=${K.x0 - 8},y=${K.y0},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 10},dz=${K.z1 - K.z0 + 16}`;
/** Where 17i's fight_cubes ended (the run's observation then): facing east (its yaw -112.4). */
const START = { x: 2202.7, y: 69, z: 1433.3 };
const START_YAW = -112.4;
/** A place to wait for the chunks and the patch, over the site's west end (basalt at 68 there). */
const PARK = { x: 2190.5, y: 69, z: 1433.5 };
/** 17i's DOZEN[0] and DOZEN[5]: on the floor (basalt and magma at 68, two of air over it), 1.8 and 2.8 off. */
const ONE: Vec3Like[] = [{ x: 2204.5, y: 69, z: 1433.5 }];
const TWO: Vec3Like[] = [{ x: 2204.5, y: 69, z: 1433.5 }, { x: 2202.5, y: 69, z: 1430.5 }];
/** The model's program as the run's (turns 251 and 254). */
const MODEL_CODE = "await mc.goTo({x:2311,y:67,z:1497},{range:3,timeoutMs:90000});\nreturn {position:mc.observe().position,ores:mc.findBlocks('*_gold_ore',{maxDistance:32,count:12})};";
/** The model's turn after a program's end (the run's: 4.6 to 4.8 s). */
const TURN_MS = 4700;

function result(t: TestContext, name: string, which: Arm, rep: number, data: Record<string, unknown>): void {
  const line = `MEASURE ${TAG} ${name} ${which}${MODEL === "goto" ? "" : `-${MODEL}`} ${rep} ${JSON.stringify(data)}`;
  t.diagnostic(line);
  console.log(line);
}

/** The round's knobs (smallCubes.ts letBeKnobs): "line" all off (17i's), "fix" meal and sword, "start" all three, "meal" or "sword" one. */
function arm(which: Arm): void {
  letBeKnobs.meal = which === "fix" || which === "start" || which === "meal";
  letBeKnobs.sword = which === "fix" || which === "start" || which === "sword";
  letBeKnobs.start = which === "start";
}

before(async () => {
  arena = await openArena("Meal17i2");
  useArena(arena);
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arm("fix");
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

/** z17g-s8's kit at the death (17i's): the hotbar as its trace's, the sword in hand, 37 melon slices and 2 cooked porkchops. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "iron_helmet[damage=10]"], ["chest", "iron_chestplate[damage=91]"], ["legs", "iron_leggings[damage=90]"], ["feet", "iron_boots[damage=92]"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield[damage=235]");
  const hotbar: Array<[string, number]> = [
    ["melon_slice", 37], ["iron_pickaxe[damage=6]", 1], ["stone_pickaxe[damage=9]", 1], ["iron_sword[damage=193]", 1], ["bow[damage=368]", 1],
    ["basalt", 64], ["iron_pickaxe[damage=244]", 1], ["netherrack", 60], ["netherrack", 11]
  ];
  for (let i = 0; i < hotbar.length; i++) await arena.cmd(`item replace entity {bot} hotbar.${i} with minecraft:${hotbar[i][0]} ${hotbar[i][1]}`);
  const rest: Array<[string, number]> = [
    ["basalt", 56], ["iron_pickaxe[damage=213]", 1], ["jungle_planks", 13], ["red_mushroom", 1], ["water_bucket", 1], ["ender_pearl", 5], ["iron_ingot", 6], ["coal", 13],
    ["blackstone", 8], ["jungle_boat", 1], ["feather", 9], ["jungle_door", 3], ["jungle_log", 5], ["shield", 1], ["shield", 1], ["furnace", 1], ["stick", 1],
    ["gold_nugget", 18], ["cooked_porkchop", 2], ["gravel", 15], ["arrow", 4], ["brown_wool", 6]
  ];
  for (const [item, n] of rest) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[39]?.name === "iron_sword" && bot.inventory.items().some((i) => i.name === "brown_wool"), "the kit on", 10000);
  bot.setQuickBarSlot(3);
  await eventually(() => bot.heldItem?.name === "iron_sword", "the sword in hand", 4000);
}

async function toPlace(p: Vec3Like, yaw: number, within = 0.05): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < within && Math.abs(bot.entity.position.z - p.z) < within, "at the place", 30000);
}

/** The place as at the death: what a rep changed put back from the fixture. */
async function patchThePlace(): Promise<void> {
  const bot = arena.bot;
  await toPlace(PARK, 0);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 30000);
  await sleep(800);
  const set = await patchSite((c) => nether(c), SITE, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await eventually(() => bot.blockAt(new Vec3(2202, 68, 1433))?.name === "basalt" && bot.blockAt(new Vec3(2201, 69, 1433))?.name === "basalt" && bot.blockAt(new Vec3(2207, 68, 1433))?.name === "lava", "the place laid", 8000);
}

/** Health and food full, the food down to FOOD (its saturation gone with it), then the health down to HEALTH (magic: no armour). */
async function vitals(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:hunger 20 255 true");
  await eventually(() => bot.food <= FOOD, `food ${FOOD}`, 30000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - HEALTH)} minecraft:magic`);
  await eventually(() => Math.abs(bot.health - HEALTH) < 0.6, `health ${HEALTH}`, 8000);
}

async function smallLeft(): Promise<number> {
  return parseCount(await nether(`execute if entity @e[type=minecraft:magma_cube,tag=${TAG},nbt={Size:0}]`));
}

/** The small cubes at `cells` (Size 0), tagged, persistent; their ids at the client. */
async function summonSmall(cells: Vec3Like[]): Promise<number[]> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "magma_cube").map((e) => e.id));
  for (const c of cells) await nether(`summon minecraft:magma_cube ${c.x} ${c.y} ${c.z} {Size:0,PersistenceRequired:1b,Tags:["${TAG}"]}`);
  let ids: number[] = [];
  await eventually(() => (ids = Object.values(bot.entities).filter((e) => e.name === "magma_cube" && !before.has(e.id)).map((e) => e.id)).length >= cells.length, "the cubes at the client", 10000);
  return ids;
}

async function clearPlace(): Promise<void> {
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
}

interface Watch {
  t0: number;
  lines: string[];
  swats: string[];
  meals: { begun: number; eaten: number; cut: number };
  reactions: Record<string, number>;
  cubeBlows: number;
  minHealth: number;
  programs: string[];
  held: Record<string, number>;
  hurts: Record<string, number>;
  /** When each small cube died (its entity's death). */
  deaths: string[];
  /** Each cube blow: when, by which, the health after, what the hand held, on the ground or not, the reaction under way. */
  blowsAt: string[];
  stop(): void;
}

function watch(cubeIds: Set<number>): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
  const w: Watch = { t0, lines: [], swats: [], meals: { begun: 0, eaten: 0, cut: 0 }, reactions: {}, cubeBlows: 0, minHealth: bot.health, programs: [], held: {}, hurts: {}, deaths: [], blowsAt: [], stop: () => undefined };
  const offs: Array<() => void> = [];
  const on = <T>(event: string, f: (d: T) => void): void => {
    bot.on(event as never, f as never);
    offs.push(() => bot.removeListener(event as never, f as never));
  };
  on<{ name: string; why: string }>("reaction_start", (d) => {
    w.reactions[d.name] = (w.reactions[d.name] ?? 0) + 1;
    w.lines.push(`${at()} start ${d.name} ${f1(bot.entity.position)} h${r1(bot.health)}: ${String(d.why).slice(0, 160)}`);
  });
  on<{ name: string; outcome: string }>("reaction_end", (d) => void w.lines.push(`${at()} end ${d.name} ${f1(bot.entity.position)} h${r1(bot.health)}: ${String(d.outcome).slice(0, 200)}`));
  on<string>("cube_swat", (line) => void w.swats.push(`${at()} ${String(line).replace(/^a small magma_cube /, "").slice(0, 150)}`));
  on<{ food: number }>("meal_start", () => void (w.meals.begun += 1));
  on<{ ate: string | null }>("meal_end", (d) => void (d.ate ? (w.meals.eaten += 1) : (w.meals.cut += 1)));
  const onHurt = (entity: Entity, source?: Entity): void => {
    if (entity !== bot.entity) return;
    if (source && cubeIds.has(source.id)) {
      w.cubeBlows += 1;
      w.blowsAt.push(`${at()} #${source.id} h${r1(bot.health)} ${bot.heldItem?.name ?? "hand"}${bot.entity.onGround ? "" : " air"}${arena.body.reflexes.reacting ? ` ${arena.body.reflexes.reacting}` : ""}${arena.body.busy ? " prog" : ""}`);
    }
  };
  bot.on("entityHurt", onHurt as never);
  offs.push(() => bot.removeListener("entityHurt", onHurt as never));
  on<Entity>("entityDead", (e) => void (cubeIds.has(e.id) && w.deaths.push(`${at()} #${e.id} h${r1(bot.health)}`)));
  const client = (bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void; removeListener(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  const onDamage = (p: Record<string, unknown>): void => {
    if (p.entityId !== bot.entity?.id) return;
    const kind = DAMAGE_TYPES[p.sourceTypeId as number] ?? String(p.sourceTypeId);
    w.hurts[kind] = (w.hurts[kind] ?? 0) + 1;
  };
  client.on("damage_event", onDamage);
  offs.push(() => client.removeListener("damage_event", onDamage));
  const sampler = setInterval(() => {
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    const held = bot.heldItem?.name ?? "hand";
    w.held[held] = (w.held[held] ?? 0) + 1;
  }, 250);
  offs.push(() => clearInterval(sampler));
  w.stop = () => {
    for (const off of offs) off();
  };
  return w;
}

/** One case: the kit, the place, the bot where 17i's fight ended, health 12 and food 14, the small cubes at `cells`; the reflexes on; the model's program (MODEL "goto") from TURN_MS on and again a turn after each end; MS. */
async function mealCase(t: TestContext, name: string, which: Arm, rep: number, cells: Vec3Like[]): Promise<void> {
  const bot = arena.bot;
  arm(which);
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  await kit();
  await patchThePlace();
  await clearPlace();
  await toPlace(START, START_YAW);
  await vitals();
  bot.setQuickBarSlot(3);
  const food0 = bot.food;
  const ids = await summonSmall(cells);
  const cubeIds = new Set(ids);
  const sword0 = bot.inventory.slots[39]?.durabilityUsed ?? 0;
  const melons0 = bot.inventory.items().filter((i) => i.name === "melon_slice").reduce((n, i) => n + i.count, 0);
  const cursor = arena.body.events.cursor();
  const w = watch(cubeIds);
  arena.body.reflexes.start();
  let over = false;
  const model =
    MODEL === "goto"
      ? (async () => {
          let next = Date.now() + TURN_MS;
          while (!over && bot.health > 0) {
            while (!over && (Date.now() < next || arena.body.reflexes.reacting !== null)) await sleep(50);
            if (over || bot.health <= 0) break;
            const from = bot.entity.position.clone();
            const began = Date.now();
            let most = 0;
            const far = setInterval(() => {
              if (bot.entity) most = Math.max(most, Math.hypot(bot.entity.position.x - from.x, bot.entity.position.z - from.z));
            }, 100);
            const r = await arena.body.runProgram(MODEL_CODE, { timeoutMs: 120000 }).catch((e: unknown) => ({ status: "threw", error: { message: String(e) } }) as never);
            clearInterval(far);
            const res = r as { status: string; error?: { message?: string } };
            w.programs.push(`${((began - w.t0) / 1000).toFixed(1)}s ${res.status} after ${((Date.now() - began) / 1000).toFixed(1)} s, at most ${r1(most)} from ${f1(from)}${res.error?.message ? `: ${String(res.error.message).replace(/^the program was interrupted: /, "").slice(0, 140)}` : ""}`);
            next = Date.now() + TURN_MS;
          }
        })()
      : Promise.resolve();
  try {
    while (Date.now() - w.t0 < MS && bot.health > 0) await sleep(100);
  } finally {
    over = true;
    arena.body.interrupt("the case's end");
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    stopNavigation(bot);
    bot.clearControlStates();
  }
  await model;
  await sleep(500);
  w.stop();
  const left = await smallLeft();
  const swordUses = (bot.inventory.slots[39]?.durabilityUsed ?? sword0) - sword0;
  const melons = bot.inventory.items().filter((i) => i.name === "melon_slice").reduce((n, i) => n + i.count, 0);
  const eats = arena.body.events.since(cursor).filter((e) => e.type === "reflex" && (e as { name?: string }).name === "eat").map((e) => `${((e.t - w.t0) / 1000).toFixed(1)}s ${String((e as { detail?: string }).detail).slice(0, 90)}`);
  const cutWhy: Record<string, number> = {};
  for (const e of eats) {
    const m = /the meal stopped: (.*)$/.exec(e);
    if (m) {
      const why = m[1].replace(/[\d.]+ blocks away/, "N blocks away").replace(/#\d+/, "");
      cutWhy[why] = (cutWhy[why] ?? 0) + 1;
    }
  }
  const struckWith: Record<string, number> = {};
  for (const s of w.swats) {
    const m = /struck once with (\S+)/.exec(s);
    if (m) struckWith[m[1]] = (struckWith[m[1]] ?? 0) + 1;
  }
  const end = bot.entity?.position ? f1(bot.entity.position) : "?";
  const healthEnd = r1(bot.health);
  const foodEnd = bot.food;
  await clearPlace();
  result(t, name, which, rep, {
    smalls: cells.length,
    killed: cells.length - left,
    left,
    died: bot.health <= 0,
    lowest: r1(w.minHealth),
    healthEnd,
    food: `${food0} to ${foodEnd}`,
    melonsEaten: melons0 - melons,
    meals: w.meals,
    cutWhy,
    struckWith,
    cubeBlows: w.cubeBlows,
    deaths: w.deaths,
    blowsAt: w.blowsAt,
    swordUses,
    reactions: w.reactions,
    held: w.held,
    swats: w.swats,
    eats,
    programs: w.programs,
    hurts: w.hurts,
    end,
    lines: w.lines
  });
}

for (const [name, cells] of [["one", ONE], ["two", TWO]] as const) {
  for (const which of ARMS) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`${name} ${which} ${rep}: ${cells.length === 1 ? "one small cube" : "two small cubes"} about the bot at health 12, food 14: the meal eaten and the swat with the sword (fix), not the meals cut and the melon slice's swats (line)`, { skip: !want(name), timeout: 300_000 }, async (t) => {
        await mealCase(t, name, which, rep, [...cells]);
      });
    }
  }
}
