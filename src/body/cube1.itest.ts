// Round cube1 on the server (docs/phases/cube1.md): tobyclara2 run 20's death (the Nether, 2026-12-12, at 1683.6 s of the last
// recording's piece; full iron, a shield in the off hand, an iron sword at 0.64, the fortress search). A small magma cube #20156 on a
// basalt ledge one up at (-100.8, 63, -92.6) struck the bot at its stand (-99.5, 62, -91.7) in a nook walled north, east and south;
// each blow pushed it onto the magma block east of the stand (-99, 61, -92), out of the cube's touch and in the sword's reach, and
// off_magma's walk back to the stand (the only cell off the magma there) came before the swat: ten blows in 11 s, 20 to 0, the
// cube never struck.
// The place: the fixture cube1-tc20-nook (replaySite.ts: the run's recording read at 1672 s, the box x -110..-90, y 54..72,
// z -104..-82), laid where it lies in the test server's Nether once, under a lid of netherrack one over its box, and patched back
// before every rep.
//
// The case: the bot at the run's stand with the run's kit (CUBE1_HOLD in the hand, blackstone by default: the walk's block, so
// that the swat takes the sword first as it would have), a program standing (mc.wait, again when cut, as the model's), the cube
// summoned at the run's place on the ledge, the reflexes on, CUBE1_MS (20 s). Arms (CUBE1_ARM): line, smallCubes.ts
// swatFirstKnobs.on off; fix, on.
// Measured (one MEASURE line a rep): died, the lowest health, the cube's blows, the magma's hurts, off_magma's starts, the swats
// (struck, and off_magma's waits for one), the cube killed and when, the reactions and hurts in order.
// Run (one server-test job, a test server of its own):
//   CUBE1_ARM=line CUBE1_REPS=6 npm run test:file -- src/body/cube1.itest.ts
import { after, before, beforeEach, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { DAMAGE_TYPES } from "../eval/hits";
import { setEndRun } from "./bowLock";
import { onMagmaNow } from "./magmaSneak";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { swatFirstKnobs } from "./smallCubes";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";

const REPS = Number(process.env.CUBE1_REPS ?? 6);
const ARM = (process.env.CUBE1_ARM ?? "fix").trim().toLowerCase();
const CASE_MS = Number(process.env.CUBE1_MS ?? 20000);
const HOLD = (process.env.CUBE1_HOLD ?? "blackstone").trim();
const TAG = "cube1";

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
let deaths = 0;
const damages: Array<{ t: number; type: string; cause: number }> = [];

const SITE = readSite("cube1-tc20-nook");
const K = SITE.kept;
const BOX = `x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 12},dz=${K.z1 - K.z0}`;
/** The lid: one layer of netherrack over the box. */
const LID_Y = K.y1 + 1;
/** Where the bot waits while the place is patched: on the lid over the place, in a room of glass (the test world's ground over the lid). */
const PARK = { x: -99.5, y: LID_Y + 1, z: -91.5 };
const ROOM = `-102 ${LID_Y} -94 -97 ${LID_Y + 4} -89`;
/** Cells that tell the place is laid: the magma, the stand's floor, the cube's ledge, the stand's air, the nook's floor under it. */
const LAID: Array<[number, number, number, string]> = [[-99, 61, -92, "magma_block"], [-100, 61, -92, "basalt"], [-101, 62, -93, "basalt"], [-100, 62, -93, "basalt"], [-100, 62, -92, "air"], [-99, 62, -92, "air"]];
/** The run's stand at the first blow, and the cube's place on the ledge. */
const START = { x: -99.5, y: 62, z: -91.7 };
const CUBE = { x: -100.8, y: 63, z: -92.6 };

/** run 20's kit at 1672 s (its last state; the worn pieces as worn as there). */
const KIT: Array<[string, number]> = [
  ["blackstone", 8], ["iron_pickaxe[damage=32]", 1], ["stone_pickaxe[damage=39]", 1], ["cooked_mutton", 5], ["iron_sword[damage=90]", 1], ["cobblestone", 110],
  ["furnace", 1], ["cooked_chicken", 7], ["oak_log", 9], ["cobbled_deepslate", 13], ["oak_door", 3], ["flint", 3], ["feather", 13], ["coal", 8], ["shield", 2],
  ["iron_ingot", 10], ["water_bucket", 1], ["cooked_porkchop", 35], ["arrow", 2], ["gold_ingot", 3], ["cooked_beef", 10], ["stick", 1], ["flint_and_steel", 1],
  ["oak_boat", 2], ["gravel", 16], ["magma_cream", 1], ["basalt", 46], ["crafting_table", 1], ["netherrack", 4]
];

function result(rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${ARM} nook ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("Cube1Bot");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  setEndRun(arena.bot, true);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  const client = (arena.bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  client.on("damage_event", (p) => {
    if (p.entityId !== arena.bot.entity?.id) return;
    damages.push({ t: Date.now(), type: DAMAGE_TYPES[p.sourceTypeId as number] ?? String(p.sourceTypeId), cause: Number(p.sourceCauseId ?? 0) - 1 });
  });
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  for (let tries = 0; ; tries++) {
    const out = await nether(`fill ${K.x0} ${LID_Y} ${K.z0} ${K.x1} ${LID_Y} ${K.z1} minecraft:netherrack`).catch((e: unknown) => String(e));
    if (!/not loaded|unloaded/i.test(out) || tries >= 60) break;
    await sleep(1000);
  }
  await nether(`fill ${ROOM} minecraft:glass hollow`);
  const t0 = Date.now();
  await laySite(nether, SITE);
  console.log(`${TAG}: laid run 20's nook in ${Math.round((Date.now() - t0) / 1000)} s`);
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  swatFirstKnobs.on = true;
  if (arena) {
    setPerception(arena.bot, OPEN);
    setEndRun(arena.bot, false);
  }
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await unloadSite(nether, SITE).catch(() => undefined);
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
  swatFirstKnobs.on = ARM !== "line";
});

async function toPlace(p: Vec3Like, yaw: number): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

async function patchThePlace(): Promise<void> {
  const bot = arena.bot;
  await toPlace(PARK, 0);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 30000);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await sleep(1000);
  const set = await patchSite(nether, SITE, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await eventually(() => LAID.every(([x, y, z, name]) => bot.blockAt(new Vec3(x, y, z))?.name === name), "the place laid", 8000);
}

async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "iron_helmet[damage=16]"], ["chest", "iron_chestplate[damage=19]"], ["legs", "iron_leggings[damage=18]"], ["feet", "iron_boots[damage=19]"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  for (const [item, n] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield[damage=37]");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.items().some((i) => i.name === "iron_sword") && bot.inventory.items().some((i) => i.name === "cooked_porkchop" && i.count === 35), "the kit on", 10000);
  const held = bot.inventory.items().find((i) => i.name === HOLD);
  if (held) await bot.equip(held, "hand");
  await eventually(() => bot.heldItem?.name === HOLD, `${HOLD} in the hand`, 4000);
}

async function vitals(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:fire_resistance 2 0 true");
  await eventually(() => !onFire(bot.entity), "the fire out", 15000).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
  await arena.cmd("effect clear {bot}");
}

/** The program the bot stands in (the model's), again whenever it is cut and the body is free, until `until`. */
async function standing(until: number): Promise<void> {
  while (Date.now() < until - 500 && arena.bot.health > 0) {
    const left = until - Date.now();
    await arena.body.runProgram(`await mc.wait(${Math.max(500, left - 300)}); return "waited";`, { timeoutMs: left + 2000 }).catch(() => undefined);
    await sleep(300);
  }
}

async function summonCube(p: Vec3Like): Promise<Entity> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "magma_cube").map((e) => e.id));
  await nether(`summon minecraft:magma_cube ${p.x} ${p.y} ${p.z} {Size:0,PersistenceRequired:1b,Tags:["${TAG}"]}`);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === "magma_cube" && !before.has(e.id) && e.position && e.position.distanceTo(new Vec3(p.x, p.y, p.z)) < 3)), "the cube at the client", 10000);
  return found!;
}

async function nookCase(rep: number): Promise<void> {
  const bot = arena.bot;
  await patchThePlace();
  await kit();
  bot.setControlState("sneak", true);
  for (let tries = 1; ; tries++) {
    await toPlace(START, -90);
    const grounded = await eventually(() => bot.entity.onGround, "on the ground", 5000).then(() => true, () => false);
    if (grounded) break;
    if (tries >= 2) throw new Error("not on the ground at the place after two teleports");
    await sleep(2000);
  }
  await vitals();
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  const cube = await summonCube(CUBE);
  const t0 = Date.now();
  const at = (t = Date.now()): string => `${((t - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r2(bot.entity.position.x)},${r1(bot.entity.position.y)},${r2(bot.entity.position.z)})` : "?");
  const deaths0 = deaths;
  const damages0 = damages.length;
  const lines: string[] = [];
  let current: string | null = null;
  let minHealth = bot.health;
  let lastHealth = bot.health;
  let offMagma = 0;
  let killedAt: string | null = null;
  let magmaS = 0;
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  const offs = [
    on<{ name: string; why: string }>("reaction_start", (d) => {
      current = d.name;
      if (d.name === "off_magma") offMagma += 1;
      lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 160)}`);
    }),
    on<{ name: string; outcome: string }>("reaction_end", (d) => {
      current = null;
      lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 200)}`);
    }),
    on<string>("cube_swat", (line) => void lines.push(`${at()} cube_swat: ${String(line).slice(0, 220)}`)),
    on<Entity>("entityDead", (e) => {
      if (e.id === cube.id && killedAt === null) {
        killedAt = at();
        lines.push(`${at()} the cube dead`);
      }
    }),
    on<unknown>("health", () => {
      if (bot.health > 0) minHealth = Math.min(minHealth, bot.health);
      if (bot.health < lastHealth - 0.01) {
        const d = damages.length > damages0 ? damages[damages.length - 1] : null;
        lines.push(`${at()} hurt ${r1(lastHealth)} to ${r1(bot.health)}${d && Date.now() - d.t < 300 ? ` (${d.type})` : ""} at ${where()} held by ${current ?? (arena.body.busy ? "a program" : "nothing")}`);
      }
      lastHealth = bot.health;
    })
  ];
  const onTick = (): void => {
    if (bot.health > 0 && bot.entity && onMagmaNow(bot)) magmaS += 0.05;
  };
  bot.on("physicsTick", onTick);
  arena.body.reflexes.start();
  bot.setControlState("sneak", false);
  const program = standing(t0 + CASE_MS);
  while (Date.now() - t0 < CASE_MS && bot.health > 0) await sleep(100);
  arena.body.interrupt("the case's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  stopNavigation(bot);
  bot.clearControlStates();
  await Promise.race([program, sleep(5000)]);
  await sleep(500);
  for (const off of offs) off();
  bot.removeListener("physicsTick", onTick);
  const died = deaths > deaths0;
  const hurts: Record<string, number> = {};
  let cubeBlows = 0;
  for (const d of damages.slice(damages0)) {
    hurts[d.type] = (hurts[d.type] ?? 0) + 1;
    if (d.cause === cube.id) cubeBlows += 1;
  }
  const alive = died ? null : !!bot.entities[cube.id]?.position && killedAt === null;
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  if (died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  result(rep, {
    died,
    minHealth: r1(minHealth),
    cubeBlows,
    hurts,
    offMagma,
    swats: lines.filter((l) => / cube_swat: .*(struck once|struck it)/.test(l)).length,
    waits: lines.filter((l) => / cube_swat: off_magma waits/.test(l)).length,
    cubeKilled: alive === null ? null : !alive,
    firstBlow: lines.find((l) => l.includes("(mob_attack)"))?.split(" ")[0] ?? null,
    killedAt,
    magmaS: r1(magmaS),
    lines,
    end: died ? "dead" : where()
  });
}

test(`nook: run 20's small cube on the ledge over the magma (${ARM})`, async () => {
  for (let rep = 1; rep <= REPS; rep++) await nookCase(rep);
});
