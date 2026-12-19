// Round 17i on the server (docs/phases/17i.md): z17g-s8's death (the line f6d87da5, server 8, 187.0 min, the Nether, "slain by
// Magma Cube"). Full iron (an iron helmet), a shield in the off hand, an iron sword (57 uses left), before the fortress, food 16.
// In a basalt delta at (2202.7, 69, 1433.3), a basalt wall west, magma and a lava pool 2 to 5 east and south-east: fight_cubes
// killed a big cube and its five medium splits in 21 s, no hit taken, "none left within 8 (12 small let be)" (12o). The model's
// goTo east (2311, 67, 1497) 4.7 s later; about a dozen small cubes struck the bot 17 times in 27 s, 1.1 each, while the goTo and
// later a goTo north stood on the spot; the swats struck with what was in hand (a melon slice, the stone pickaxe), meals begun
// and cut at each tick ("magma_cube 1.5 blocks away, in reach"), answer_hit once; dead at 0.9. The owner (2026-12-02): "kill
// small magma cubes from 3 on with the sword." (smallCubes.ts smallSwarmKnobs).
// The fixture 17i-z17g-s8-delta (read offline from a copy of the death world's r.4.2.mca), patched into this server's Nether of the
// same seed where the death world had it, the mobs in its box killed, mobs not spawning, difficulty easy, the vanilla profile.
// Cases (SWARM17I, a comma list; all by default), each in the arms of SWARM17I_ARMS ("line": smallSwarmKnobs.on off, 12o's rule;
// "fix": on; both by default), SWARM17I_REPS reps (default 4):
//   swarm  the run's state at fight_cubes' end: the bot at (2202.7, 69, 1433.3) facing east, the run's kit and hotbar (the sword
//          in hand), health 20, food 16; twelve small cubes summoned round it 1.8 to 4.4 off (the splits of five medium ones);
//          the model's program as the run's (its goTo east to (2311, 67, 1497)) from 4.7 s on and again 4.7 s after each end; 30 s,
//          or until the health is at 2 or under ("down": the run's death to come). SWARM17I_MODEL=off: between programs.
//   pair   the same with two small cubes (12o's case): let be in both arms, a blow swatted.
//   walk   the model's goTo from the same place with no cube (both arms the same): whether the walk moves at all here.
//   hand   a small cube (NoAI) 1.8 off struck once with the melon slice, the stone pickaxe and the iron sword, each at full charge
//          (1.2 s after the swap) and none (a tick after it): whether one hit of it kills a small cube (12o's "one hit of anything").
// SWARM17I_FOOD the food at the start (16 by default, the run's: no healing, the meals of a hurt bot; 20: no meal at all).
// One MEASURE line a rep.
// Run with: MC_SERVER=3 npx tsx tools/coordinator/lockrun.ts 3 "17i swarm" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/smallSwarm17i.itest.ts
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
import { smallSwarmKnobs } from "./smallCubes";
import { isDead } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.SWARM17I ?? "swarm,pair,walk,hand").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const ARMS = (process.env.SWARM17I_ARMS ?? "line,fix").split(",").filter(Boolean) as Array<"line" | "fix">;
const REPS = Number(process.env.SWARM17I_REPS ?? 4);
const MODEL = (process.env.SWARM17I_MODEL ?? "goto").trim().toLowerCase();
const FOOD = Number(process.env.SWARM17I_FOOD ?? 16);
const TAG = "swarm17i";

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const f1 = (p: Vec3Like): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

const SITE = readSite("17i-z17g-s8-delta");
const K = SITE.kept;
const BOX = `x=${K.x0 - 8},y=${K.y0},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 10},dz=${K.z1 - K.z0 + 16}`;
/** Where fight_cubes ended (the run's observation then): facing east (its yaw -112.4). */
const START = { x: 2202.7, y: 69, z: 1433.3 };
const START_YAW = -112.4;
/** A place to wait for the chunks and the patch, over the site's west end (basalt at 68 there). */
const PARK = { x: 2190.5, y: 69, z: 1433.5 };
/** Twelve small cubes on the floor round the bot (basalt and magma at 68, two of air over it), 1.8 to 4.4 off. */
const DOZEN: Vec3Like[] = [
  [2204.5, 1433.5], [2203.5, 1431.5], [2201.5, 1431.5], [2203.5, 1435.5], [2205.5, 1432.5], [2202.5, 1430.5],
  [2204.5, 1430.5], [2205.5, 1434.5], [2204.5, 1434.5], [2201.5, 1430.5], [2206.5, 1435.5], [2204.5, 1431.5]
].map(([x, z]) => ({ x, y: 69, z }));
const PAIR: Vec3Like[] = [DOZEN[0], DOZEN[5]];
/** The model's program as the run's (turns 251 and 254). */
const MODEL_CODE = "await mc.goTo({x:2311,y:67,z:1497},{range:3,timeoutMs:90000});\nreturn {position:mc.observe().position,ores:mc.findBlocks('*_gold_ore',{maxDistance:32,count:12})};";
/** The model's turn after a program's end (the run's: 4.6 to 4.8 s). */
const TURN_MS = 4700;

function result(t: TestContext, name: string, which: string, rep: number, data: Record<string, unknown>): void {
  const line = `MEASURE ${TAG} ${name} ${which}${MODEL === "goto" ? "" : `-${MODEL}`}${FOOD === 16 ? "" : `-food${FOOD}`} ${rep} ${JSON.stringify(data)}`;
  t.diagnostic(line);
  console.log(line);
}

/** The round's knob: "line" off (12o's rule), "fix" on (smallCubes.ts smallSwarmKnobs). */
function arm(which: "line" | "fix"): void {
  smallSwarmKnobs.on = which === "fix";
}

before(async () => {
  arena = await openArena("Swarm17i");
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

/** z17g-s8's kit at the death (its last observations): the hotbar as its trace's, 5 free slots, the sword in hand. */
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

/** Health and food full, then the food down to `food` (its saturation gone with it). */
async function vitals(food: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
  await arena.cmd("effect clear {bot}");
  if (food < 20) {
    await arena.cmd("effect give {bot} minecraft:hunger 20 255 true");
    await eventually(() => bot.food <= food, `food ${food}`, 30000);
    await arena.cmd("effect clear {bot} minecraft:hunger");
  }
}

async function smallLeft(): Promise<number> {
  return parseCount(await nether(`execute if entity @e[type=minecraft:magma_cube,tag=${TAG},nbt={Size:0}]`));
}

/** The small cubes at `cells` (Size 0), tagged, persistent; their ids at the client. */
async function summonSmall(cells: Vec3Like[], noAI = false): Promise<number[]> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "magma_cube").map((e) => e.id));
  for (const c of cells) await nether(`summon minecraft:magma_cube ${c.x} ${c.y} ${c.z} {Size:0,PersistenceRequired:1b,${noAI ? "NoAI:1b," : ""}Tags:["${TAG}"]}`);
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
  /** Each program of the model's: how far the bot got from where the program began (most, horizontal) in its time. */
  programs: string[];
  held: Record<string, number>;
  plans: Record<string, number>;
  resets: Record<string, number>;
  staged: string[];
  /** Each hurt by its kind (the damage_event's type). */
  hurts: Record<string, number>;
  stop(): void;
}

function watch(cubeIds: Set<number>): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
  const w: Watch = { t0, lines: [], swats: [], meals: { begun: 0, eaten: 0, cut: 0 }, reactions: {}, cubeBlows: 0, minHealth: bot.health, programs: [], held: {}, plans: {}, resets: {}, staged: [], hurts: {}, stop: () => undefined };
  const offs: Array<() => void> = [];
  const on = <T>(event: string, f: (d: T) => void): void => {
    bot.on(event as never, f as never);
    offs.push(() => bot.removeListener(event as never, f as never));
  };
  on<{ name: string; why: string }>("reaction_start", (d) => {
    w.reactions[d.name] = (w.reactions[d.name] ?? 0) + 1;
    w.lines.push(`${at()} start ${d.name} ${f1(bot.entity.position)} h${r1(bot.health)}: ${String(d.why).slice(0, 160)}`);
  });
  on<{ name: string; outcome: string }>("reaction_end", (d) => void w.lines.push(`${at()} end ${d.name} ${f1(bot.entity.position)} h${r1(bot.health)}: ${String(d.outcome).slice(0, 260)}`));
  on<string>("cube_swat", (line) => void w.swats.push(`${at()} ${String(line).replace(/^a small magma_cube /, "").slice(0, 120)}`));
  on<{ food: number }>("meal_start", () => void (w.meals.begun += 1));
  on<{ ate: string | null }>("meal_end", (d) => void (d.ate ? (w.meals.eaten += 1) : (w.meals.cut += 1)));
  on<{ status: string; path?: unknown[] }>("path_update", (r) => void (w.plans[r.status] = (w.plans[r.status] ?? 0) + 1));
  on<string>("path_reset", (reason) => void (w.resets[reason] = (w.resets[reason] ?? 0) + 1));
  // nav.ts stagedGoto: the whole way planned first (the bot standing, up to the plugin's 10 s), then walked in stages.
  on<string>("staged_walk", (line) => void (w.staged.length < 40 && w.staged.push(`${at()} ${f1(bot.entity.position)} ${String(line).slice(0, 80)}`)));
  const onHurt = (entity: Entity, source?: Entity): void => {
    if (entity !== bot.entity) return;
    if (source && cubeIds.has(source.id)) w.cubeBlows += 1;
  };
  bot.on("entityHurt", onHurt as never);
  offs.push(() => bot.removeListener("entityHurt", onHurt as never));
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

/**
 * One case: the kit, the place, the bot where fight_cubes ended, food 16, the small cubes at `cells`; the reflexes on; the
 * model's program (MODEL "goto") from TURN_MS on and again a turn after each end; `ms` or until the health is at 2 or under.
 */
async function swarmCase(t: TestContext, name: string, which: "line" | "fix", rep: number, cells: Vec3Like[], ms: number): Promise<void> {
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
  await vitals(FOOD);
  bot.setQuickBarSlot(3);
  const ids = cells.length ? await summonSmall(cells) : [];
  const cubeIds = new Set(ids);
  const sword0 = bot.inventory.slots[39]?.durabilityUsed ?? 0;
  const w = watch(cubeIds);
  arena.body.reflexes.start();
  let over = false;
  let down = false;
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
    while (Date.now() - w.t0 < ms && bot.health > 0) {
      if (bot.health <= 2) {
        down = true;
        break;
      }
      await sleep(100);
    }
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
  const end = bot.entity?.position ? f1(bot.entity.position) : "?";
  await clearPlace();
  const fights = w.lines.filter((l) => / end fight_cubes /.test(l)).map((l) => l.replace(/^.* end fight_cubes [^:]*: /, ""));
  result(t, name, which, rep, {
    smalls: cells.length,
    killed: cells.length - left,
    left,
    down,
    died: bot.health <= 0,
    lowest: r1(w.minHealth),
    cubeBlows: w.cubeBlows,
    seconds: r1((Date.now() - w.t0) / 1000),
    swordUses,
    reactions: w.reactions,
    fights,
    swats: w.swats,
    meals: w.meals,
    held: w.held,
    programs: w.programs,
    plans: w.plans,
    resets: w.resets,
    staged: w.staged,
    hurts: w.hurts,
    end,
    lines: w.lines
  });
}

for (const which of ARMS) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`swarm ${which} ${rep}: z17g-s8's dozen small cubes round the bot after fight_cubes, the model's goTo: killed with the sword (fix), not the run's 20 to 0`, { skip: !want("swarm"), timeout: 300_000 }, async (t) => {
      await swarmCase(t, "swarm", which, rep, DOZEN, 30000);
    });
  }
}

for (const which of ARMS) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`pair ${which} ${rep}: two small cubes round the bot (12o's case): let be and swatted in both arms`, { skip: !want("pair"), timeout: 300_000 }, async (t) => {
      await swarmCase(t, "pair", which, rep, PAIR, 25000);
    });
  }
}

for (let rep = 1; rep <= Math.min(REPS, 2); rep++) {
  test(`walk ${rep}: the model's goTo from the death's place with no cube: whether the walk moves here`, { skip: !want("walk"), timeout: 300_000 }, async (t) => {
    await swarmCase(t, "walk", "fix", rep, [], 20000);
  });
}

test("hand: one hit of the melon slice, the stone pickaxe and the iron sword on a small cube, at full charge and at none", { skip: !want("hand"), timeout: 300_000 }, async (t) => {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await kit();
  await patchThePlace();
  await clearPlace();
  await toPlace(START, START_YAW);
  await vitals(20);
  const rows: string[] = [];
  for (const [item, slot] of [["melon_slice", 0], ["stone_pickaxe", 2], ["iron_sword", 3]] as const) {
    for (const charge of ["full", "none"] as const) {
      for (let rep = 1; rep <= 2; rep++) {
        await clearPlace();
        await sleep(300);
        bot.setQuickBarSlot(item === "iron_sword" ? 4 : 3);
        await sleep(600);
        const [id] = await summonSmall([{ x: 2204.5, y: 69, z: 1433.5 }], true);
        const cube = bot.entities[id];
        await bot.lookAt(cube.position.offset(0, 0.26, 0), true);
        bot.setQuickBarSlot(slot);
        await sleep(charge === "full" ? 1200 : 60);
        bot.attack(cube);
        await sleep(1200);
        const gone = !bot.entities[id] || isDead(bot, bot.entities[id]) || (await smallLeft()) === 0;
        rows.push(`${item} ${charge} ${rep}: ${gone ? "killed" : "alive"}`);
      }
    }
  }
  await clearPlace();
  result(t, "hand", "both", 1, { rows });
});
