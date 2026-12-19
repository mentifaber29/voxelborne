// Round 17j on the server (docs/phases/17j.md): z17a-s1's death (the line f6d87da5, server 1, 185.5 min, "burned to death" in
// a basalt delta of the Nether). A big magma cube's blow put the bot into the lava sea; escape_lava's pearl landed it at
// (-2080.5, 38.1, 109.4) 1.4 s on, health 9.4, burning, food 20 with no saturation (no meal fits a full bar; the body healed 1 in
// 4 s, the bar 19, 18, 17); the model's goTo (2.6 s after the escape's end; it did not move the bot); 12 s of fire at 1 a
// second, dead. No food was carried (not this round's: the cases carry 6 cooked porkchops and 4 bread, so that the meal's kind
// shows its rule: the most saturating one is the porkchop, the smallest for a gap of 1 the bread).
// The owner's word (2026-12-02): after the lava the bar kept full with the most saturating food; with dangerous mobs about walled
// in while it burns and is low.
// The place: the fixture 17j-z17a-s1-landing (read offline from a copy of server-data/world.z17a-s1-death's r.-5.0.mca, saved at
// the death), laid in the server's own Nether where the death world has it (patchSite).
//
// Arms (LAVA17J_ARM "line" or "fix", default fix): burnMeal.ts lavaBurnKnobs all off (the line) or on. Cases (LAVA17J, a comma
// list; LAVA17J_REPS the reps of each, default 1):
//   land    the run's state: z17a-s1's kit plus the food, lit by a touch of the lava sea, at the landing with health 9.4, food 20
//           and no saturation; between programs; 25 s.
//   land17  the same with food 17 (no saturation: no healing under 18).
//   high    the same out of the lava at health 19 with food 19 (no saturation): 16v's burn meal waits for the fire's hurt to
//           come within its margin of the health, the eat reflex for 14 (where the line has no meal and the knob one).
//   goto    land with the run's model: its goTo (to the portal route, (-2083, 33, 241), range 2) 2.6 s in, again 5 s after each
//           end (the run's turn took 5.2 s).
//   dig     land with a program that holds the hand: the run's program before the lava, mc.collect (of 10 basalt within 24 here:
//           the run's netherrack is out of sight at the landing) from 0.3 s, again 5 s after each end (16v's open question:
//           beside a program the line's burn meal waits for 8).
//   cube    land with a big magma cube 5 east on the slope (the run's own cube was big; they spawned about the place): a
//           dangerous mob about, walled in (fix) or not (line); 30 s.
//   pair    land with two zombies 4 and 6 east on the slope (a group that strikes: 5r's group flight on the line); 35 s.
//   skel    land with two skeletons 7 and 8 east, bows drawn at the bot (8v's skeleton answers on the line); 35 s.
//   regen   no fire, no reflexes (the 1.21.11 rule measured): at health 10 the healing at food 20 with no saturation, at 17, and
//           after a cooked porkchop eaten at 19 (the bar 20, saturation 12.8).
// Measured (one MEASURE line a rep): died, the lowest health, the seconds burning, the health when the fire went out, the meals
// (the food's rises, the porkchops and bread eaten), the reactions, the walls' notes, the hurts by kind.
// Needs a running server (MC_SERVER, under lockrun):
//   MC_SERVER=1 LAVA17J=land LAVA17J_ARM=line LAVA17J_REPS=5 npx tsx tools/coordinator/lockrun.ts 1 "17j land line" -- npx tsx
//     --test --test-concurrency=1 --test-force-exit src/body/lavaBurn17j.itest.ts
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { DAMAGE_TYPES } from "../eval/hits";
import { lavaBurnKnobs, watchFireTouches } from "./burnMeal";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.LAVA17J ?? "land").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.LAVA17J_REPS ?? 1);
const ARM = (process.env.LAVA17J_ARM ?? "fix").trim().toLowerCase();
const TAG = "lava17j";

function applyArm(): void {
  const on = ARM !== "line";
  for (const k of Object.keys(lavaBurnKnobs) as Array<keyof typeof lavaBurnKnobs>) lavaBurnKnobs[k] = on;
}

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
let deaths = 0;
const damages: Array<{ t: number; type: string }> = [];

/** escape_lava's pearl landed the run's bot here; the lava sea's cell south of it the case's touch. */
const LANDING = { x: -2080.5, y: 38.1, z: 109.4 };
const TOUCH = { x: -2080.5, y: 31.3, z: 114.5 };
/** The big cube on the slope 5 east (its feet's floor y 37). */
const CUBE_AT = { x: -2075.5, y: 38, z: 109.5 };
/** The zombie pair on the slope (4 and 6 east), the skeleton pair (7 and 8 east), all on the floor at y 37. */
const ZOMBIES_AT = [{ x: -2076.5, y: 38, z: 109.5 }, { x: -2074.5, y: 38, z: 109.5 }];
const SKELETONS_AT = [{ x: -2073.5, y: 38, z: 109.5 }, { x: -2072.5, y: 38, z: 109.5 }];
const SITE = readSite("17j-z17a-s1-landing");
const K = SITE.kept;
const BOX = `x=${K.x0 - 10},y=${K.y0},z=${K.z0 - 10},dx=${K.x1 - K.x0 + 20},dy=${K.y1 - K.y0 + 30},dz=${K.z1 - K.z0 + 20}`;

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${ARM} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("LavaBot17j");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
  // The lava's touch before the reflexes start (they start this watch too, once a bot).
  watchFireTouches(arena.bot);
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  const client = (arena.bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  client.on("damage_event", (p) => {
    if (p.entityId !== arena.bot.entity?.id) return;
    damages.push({ t: Date.now(), type: DAMAGE_TYPES[p.sourceTypeId as number] ?? String(p.sourceTypeId) });
  });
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
  applyArm();
});

/** z17a-s1's kit at the death (its state at -11.2 s; the worn pieces' wear from its equipment line), plus the food. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "golden_helmet[damage=56]"], ["chest", "iron_chestplate[damage=70]"], ["legs", "iron_leggings[damage=70]"], ["feet", "iron_boots[damage=70]"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  const items: Array<[string, number]> = [
    ["netherrack", 22], ["iron_pickaxe[damage=35]", 1], ["iron_sword[damage=20]", 1], ["ender_pearl", 11], ["basalt", 17], ["magma_block", 1],
    ["stone_sword", 1], ["oak_boat", 2], ["stick", 3], ["coal", 23], ["arrow", 4], ["feather", 1], ["crafting_table", 2], ["white_wool", 3], ["oak_door", 3],
    ["cobblestone", 3], ["magma_cream", 1], ["iron_helmet", 1], ["flint_and_steel", 1], ["flint", 5], ["blackstone", 8], ["birch_log", 9], ["water_bucket", 1],
    ["shield", 1], ["iron_ingot", 2], ["furnace", 1], ["raw_gold", 5], ["warped_stem", 1],
    ["cooked_porkchop", 6], ["bread", 4]
  ];
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield[damage=145]");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && inventoryCount(bot, "bread") >= 4 && inventoryCount(bot, "cooked_porkchop") >= 6, "the kit on", 10000);
}

async function toPlace(p: Vec3Like, within = 0.05): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(3)} 0 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < within && Math.abs(bot.entity.position.z - p.z) < within, "at the place", 30000);
}

/**
 * Every mob in the place gone. A killed magma cube splits a second after its death (a big one into mediums, a medium into
 * smalls), so the cubes are put under the world instead (the void takes them and their splits there); the client's view waited
 * for to show none (the first measure's kills left the splits for the next reps: up to 21 cubes at a rep's start).
 */
async function clearMobs(): Promise<void> {
  const bot = arena.bot;
  const near = `x=${LANDING.x},y=${LANDING.y},z=${LANDING.z},distance=..80`;
  for (let i = 0; i < 6; i++) {
    await nether(`execute as @e[type=minecraft:magma_cube,${near}] at @s run tp @s ~ -120 ~`).catch(() => undefined);
    await nether(`kill @e[type=!minecraft:player,type=!minecraft:magma_cube,${BOX}]`).catch(() => undefined);
    const left = await nether(`execute if entity @e[type=minecraft:magma_cube,${near}]`).catch(() => "");
    const seen = Object.values(bot.entities).filter((e) => e.name === "magma_cube" && e.position && bot.entity && e.position.distanceTo(bot.entity.position) < 48 && e.position.y > 0).length;
    if (!/passed/i.test(left) && seen === 0) return;
    await sleep(700);
  }
  console.log(`${TAG}: cubes still about after the clearing`);
}

/** The place as the death world has it: what a rep (its walls, a death's drops) changed put back. */
async function patchThePlace(): Promise<void> {
  const bot = arena.bot;
  await toPlace(LANDING, 0.6);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 30000);
  await sleep(800);
  const set = await patchSite((c) => nether(c), SITE, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await clearMobs();
  await nether("kill @e[type=minecraft:ghast]").catch(() => undefined);
  await nether("kill @e[type=minecraft:fireball]").catch(() => undefined);
  await eventually(() => bot.blockAt(new Vec3(-2081, 37, 109))?.name === "basalt" && bot.blockAt(new Vec3(-2081, 38, 109))?.name === "air" && bot.blockAt(new Vec3(-2081, 31, 114))?.name === "lava", "the place laid", 8000);
}

const saturationOf = (): number => (arena.bot as unknown as { foodSaturation?: number }).foodSaturation ?? 0;

/**
 * Health and food full, the saturation used up (hunger at full strength takes it first; the bar after it), the bar down to
 * `food` slowly (hunger at a tenth: a point in 4 s), then the health to `health`. Again when the bar overshot.
 */
async function vitals(health: number, food: number): Promise<void> {
  const bot = arena.bot;
  for (let attempt = 1; ; attempt++) {
    await arena.cmd("effect clear {bot}");
    await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
    await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
    await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
    await arena.cmd("effect clear {bot}");
    await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
    await eventually(() => saturationOf() <= 0.05 || bot.food < 20, "the saturation used up", 10000);
    await arena.cmd("effect clear {bot}");
    if (bot.food > food) {
      await arena.cmd("effect give {bot} minecraft:hunger 60 9 true");
      await eventually(() => bot.food <= food, `food ${food}`, 60000);
      await arena.cmd("effect clear {bot}");
    }
    await sleep(300);
    if (bot.food === food || attempt >= 4) break;
    console.log(`${TAG}: vitals again (food ${bot.food}, wanted ${food})`);
  }
  if (bot.health > health + 0.1) {
    await arena.cmd(`damage {bot} ${r1(bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.1, `health ${health}`, 5000);
  }
}

interface Watch {
  t0: number;
  lines: string[];
  meals: string[];
  walls: string[];
  minHealth: number;
  died: boolean;
  burningS: number;
  /** The health when the fire went out (the first tick not burning after the start). */
  outHealth: number | null;
  outAt: number | null;
  hurts: Record<string, number>;
  stop(): void;
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const damages0 = damages.length;
  const at = (t = Date.now()): string => `${((t - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  let current: string | null = null;
  const w: Watch = { t0, lines: [], meals: [], walls: [], minHealth: bot.health, died: false, burningS: 0, outHealth: null, outAt: null, hurts: {}, stop: () => undefined };
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  let lastHealth = bot.health;
  let lastFood = bot.food;
  const offs = [
    on<{ name: string; why: string }>("reaction_start", (d) => {
      current = d.name;
      w.lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)} f${bot.food}: ${String(d.why).slice(0, 220)}`);
    }),
    on<{ name: string; outcome: string }>("reaction_end", (d) => {
      current = null;
      w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)} f${bot.food}: ${String(d.outcome).slice(0, 300)}`);
    }),
    on<string>("walls", (line) => void w.walls.push(`${at()} ${String(line).slice(0, 220)}`)),
    on<{ status: string; ms: number }>("program_end", (d) => void w.lines.push(`${at()} program ${d.status} after ${d.ms} ms ${where()}`)),
    on<{ food: number }>("meal_start", (d) => void w.meals.push(`${at()} meal (eat reflex) at food ${d.food} h${r1(bot.health)}`)),
    on<{ ate: string | null }>("meal_end", (d) => void w.meals.push(`${at()} ${d.ate ? `ate ${d.ate}` : "not eaten"} (eat reflex) food ${bot.food}`)),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
      if (bot.food > lastFood) w.meals.push(`${at()} food ${lastFood} to ${bot.food} at h${r1(bot.health)} in ${current ?? (arena.body.busy ? "a program" : "nothing")}`);
      if (bot.health < lastHealth - 0.01) {
        const d = damages.length > damages0 ? damages[damages.length - 1] : null;
        w.lines.push(`${at()} hurt ${r1(lastHealth)} to ${r1(bot.health)}${d && Date.now() - d.t < 300 ? ` (${d.type})` : ""} f${bot.food} held by ${current ?? (arena.body.busy ? "a program" : "nothing")}`);
      }
      lastHealth = bot.health;
      lastFood = bot.food;
    })
  ];
  const onTick = (): void => {
    const e = bot.entity;
    if (!e || bot.health <= 0) return;
    if (onFire(e)) w.burningS += 0.05;
    else if (w.outAt === null) {
      w.outAt = Date.now();
      w.outHealth = bot.health;
    }
  };
  bot.on("physicsTick", onTick);
  w.stop = () => {
    for (const off of offs) off();
    bot.removeListener("physicsTick", onTick);
    w.died = deaths > deaths0;
    for (const d of damages.slice(damages0)) w.hurts[d.type] = (w.hurts[d.type] ?? 0) + 1;
    w.burningS = r1(w.burningS);
  };
  return w;
}

async function endCase(w: Watch): Promise<void> {
  arena.body.interrupt("the case's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  await sleep(800);
  w.stop();
  await clearMobs();
  if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
}

/**
 * One case: the kit, the place, the vitals (`food`, no saturation; full health for the touch), the touch of the lava sea (the
 * feet in it till the fire is lit), at the landing with health 9.4 (the run's there), then the reflexes for `ms` (or the death).
 */
async function landCase(name: string, rep: number, food: number, ms: number, opts: { cube?: boolean; zombies?: boolean; skeletons?: boolean; program?: { code: string; firstMs: number }; health?: number } = {}): Promise<void> {
  const bot = arena.bot;
  await kit();
  await patchThePlace();
  await vitals(20, food);
  const food0 = { porkchop: inventoryCount(bot, "cooked_porkchop"), bread: inventoryCount(bot, "bread") };
  const blocksOf = (): number => ["netherrack", "basalt", "blackstone", "cobblestone"].reduce((n, b) => n + inventoryCount(bot, b), 0);
  const blocks0 = blocksOf();
  await toPlace(TOUCH, 0.6);
  await eventually(() => onFire(bot.entity) && (bot.entity as unknown as { isInLava?: boolean }).isInLava === true, "lit in the lava", 5000);
  await toPlace(LANDING);
  await eventually(() => bot.entity.onGround, "on the ground", 3000).catch(() => undefined);
  // The lava's last hurt's half second of no hurt over first (a hurt in it takes only what exceeds the last one).
  await sleep(600);
  const health = opts.health ?? 9.4;
  // Over what the lava's touch left (high): healed by the effect first (no food or saturation with it).
  if (bot.health < health - 0.1) {
    await arena.cmd("effect give {bot} minecraft:instant_health 1 1 true");
    await eventually(() => bot.health >= health - 0.1, "healed over the target", 2000).catch(() => undefined);
    await sleep(600);
  }
  for (let i = 0; i < 3 && bot.health > health + 0.1; i++) {
    await arena.cmd(`damage {bot} ${r1(bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.1, `health ${health}`, 1500).catch(() => undefined);
  }
  if (opts.cube) await nether(`summon minecraft:magma_cube ${CUBE_AT.x} ${CUBE_AT.y} ${CUBE_AT.z} {Size:3,PersistenceRequired:1b,Tags:["${TAG}"]}`);
  // Zombies with no gear (an NBT summon takes none at random); skeletons by a plain summon (the game's own bow), tagged after.
  if (opts.zombies) for (const z of ZOMBIES_AT) await nether(`summon minecraft:zombie ${z.x} ${z.y} ${z.z} {IsBaby:0b,PersistenceRequired:1b,Tags:["${TAG}"]}`);
  if (opts.skeletons) {
    for (const k of SKELETONS_AT) {
      await summonArmed(nether, `summon minecraft:skeleton ${k.x} ${k.y} ${k.z}`);
      await nether(`tag @e[type=minecraft:skeleton,x=${k.x},y=${k.y},z=${k.z},distance=..1.5,limit=1,sort=nearest] add ${TAG}`);
    }
  }
  await sleep(opts.cube || opts.zombies || opts.skeletons ? 300 : 0);
  const start = { health: r1(bot.health), food: bot.food, saturation: r1(saturationOf()), burning: onFire(bot.entity) };
  const w = watch();
  arena.body.reflexes.start();
  let over = false;
  // Strays swept from the place while it runs (not the case's cube nor its splits: no other cube spawns with the mobs off).
  const sweeping = setInterval(() => void nether(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:magma_cube,type=!minecraft:arrow,tag=!${TAG},${BOX}]`).catch(() => undefined), 3000);
  const cubesAtStart = Object.values(bot.entities).filter((e) => e.name === "magma_cube" && e.position && e.position.distanceTo(bot.entity.position) < 24).length;
  const mobsAtStart = Object.values(bot.entities).filter((e) => (e.name === "zombie" || e.name === "skeleton") && e.position && e.position.distanceTo(bot.entity.position) < 24).length;
  // The model's program at `firstMs`, again 5 s after each end (the run's turn 5.2 s) once no reaction holds the bot.
  const program = opts.program;
  const model = program
    ? (async () => {
        await sleep(program.firstMs);
        while (!over && bot.health > 0) {
          const r = await arena.body.runProgram(program.code, { timeoutMs: 120000 }).catch(() => null);
          if (r) w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s program said: ${JSON.stringify((r as { error?: unknown; value?: unknown }).error ?? (r as { value?: unknown }).value ?? "").slice(0, 200)}`);
          while (!over && arena.body.reflexes.reacting !== null) await sleep(50);
          const t = Date.now() + 5000;
          while (!over && Date.now() < t) await sleep(50);
        }
      })()
    : Promise.resolve();
  try {
    while (Date.now() - w.t0 < ms && bot.health > 0) await sleep(100);
  } finally {
    over = true;
    clearInterval(sweeping);
  }
  const eaten = { porkchop: food0.porkchop - inventoryCount(bot, "cooked_porkchop"), bread: food0.bread - inventoryCount(bot, "bread") };
  const blocksUsed = blocks0 - blocksOf();
  await endCase(w);
  await model;
  result(name, rep, {
    died: w.died,
    start: { ...start, cubes: cubesAtStart, mobs: mobsAtStart },
    minHealth: r1(w.minHealth),
    burningS: w.burningS,
    fireOut: w.outAt === null ? null : { at: r1((w.outAt - w.t0) / 1000), health: r1(w.outHealth ?? 0) },
    endHealth: w.died ? 0 : r1(bot.health),
    eaten: w.died ? "died" : eaten,
    blocksUsed: w.died ? "died" : blocksUsed,
    meals: w.meals,
    hurts: w.hurts,
    walls: w.walls,
    lines: w.lines
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`land ${ARM} ${rep}: z17a-s1's landing out of the lava at 9.4, food 20 with no saturation, food carried`, { skip: !ONLY.includes("land"), timeout: 300_000 }, async () => {
    await landCase("land", rep, 20, 25000);
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`land17 ${ARM} ${rep}: the landing at 9.4 with food 17`, { skip: !ONLY.includes("land17"), timeout: 300_000 }, async () => {
    await landCase("land17", rep, 17, 25000);
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`high ${ARM} ${rep}: the landing out of the lava at 19 with food 19`, { skip: !ONLY.includes("high"), timeout: 300_000 }, async () => {
    await landCase("high", rep, 19, 25000, { health: 19 });
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`goto ${ARM} ${rep}: the landing at 9.4, food 20, the run's goTo running beside`, { skip: !ONLY.includes("goto"), timeout: 300_000 }, async () => {
    await landCase("goto", rep, 20, 25000, { program: { code: "const r = await mc.goTo({ x: -2083, y: 33, z: 241 }, { range: 2, timeoutMs: 100000 }); return r;", firstMs: 2600 } });
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`dig ${ARM} ${rep}: the landing at 9.4, food 20, a collect of basalt holding the hand`, { skip: !ONLY.includes("dig"), timeout: 300_000 }, async () => {
    await landCase("dig", rep, 20, 25000, { program: { code: "const r = await mc.collect('basalt', 10, { maxDistance: 24 }); return r;", firstMs: 300 } });
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`cube ${ARM} ${rep}: the landing at 9.4, food 20, a big magma cube 5 off`, { skip: !ONLY.includes("cube"), timeout: 300_000 }, async () => {
    await landCase("cube", rep, 20, 30000, { cube: true });
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`pair ${ARM} ${rep}: the landing at 9.4, food 20, two zombies 4 and 6 off`, { skip: !ONLY.includes("pair"), timeout: 300_000 }, async () => {
    await landCase("pair", rep, 20, 35000, { zombies: true });
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`skel ${ARM} ${rep}: the landing at 9.4, food 20, two skeletons 7 and 8 off`, { skip: !ONLY.includes("skel"), timeout: 300_000 }, async () => {
    await landCase("skel", rep, 20, 35000, { skeletons: true });
  });
}

/** The health's course for `ms` (every change: seconds, health, food, saturation). */
async function course(ms: number): Promise<string[]> {
  const bot = arena.bot;
  const t0 = Date.now();
  const out: string[] = [`0.00 h${r1(bot.health)} f${bot.food} s${r1(saturationOf())}`];
  const f = (): void => void out.push(`${((Date.now() - t0) / 1000).toFixed(2)} h${r1(bot.health)} f${bot.food} s${r1(saturationOf())}`);
  bot.on("health", f);
  await sleep(ms);
  bot.removeListener("health", f);
  return out;
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`regen ${rep}: the 1.21.11 healing at health 10: food 20 with no saturation, food 17, a porkchop eaten at 19`, { skip: !ONLY.includes("regen"), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    await kit();
    await patchThePlace();
    await toPlace(LANDING);
    await vitals(10, 20);
    const full = await course(9000);
    await vitals(10, 17);
    const low = await course(6000);
    await vitals(10, 19);
    const t = Date.now();
    await arena.body.runProgram("await mc.eat('cooked_porkchop'); return mc.observe().food;", { timeoutMs: 15000 }).catch(() => null);
    const eatMs = Date.now() - t;
    const ate = await course(9000);
    result("regen", rep, { full, low, ate: [`eaten in ${(eatMs / 1000).toFixed(2)} s`, ...ate], food: bot.food });
  });
}
