// Round 19b on the server (docs/phases/19b.md): z19c-s3's fall (the line e8efd24d, server 3, 38.4 to 38.6 min): the model's
// mc.collect("coal_ore", 3, { maxDistance: 24 }), out of full gear (an iron chestplate and a shield, 11 of 18 points), dug a
// coal ore from on top that was an open cave's roof one block thick, and fell 15.9 into the cave's water (13j's floor rule let
// water break the fall); zombies and skeletons, dead 27 s later. The owner's word (2026-12-03): when mining, never dig a block
// straight under itself that leads to a fall; and no cave out of full gear.
// The place: the fixture 19b-z19c-s3-cave (read offline from a copy of the death world's region file), put back cell by cell
// in the server's own overworld where it lies (server 3's live world is the run's world: only the changed cells are set), the
// call's coal ores as testing/coal19b.ts has them. The run's kit at 38.4 min (fresh tools), health and food 20, the wooden
// pickaxe held, night (time 22950), vanilla perception, the reflexes on, no mob (spawning off, the area swept).
// Cases (COLLECT19B names them, a comma list; COLLECT19B_REPS the reps of each, default 6):
//   stand  the run's last moment: the bot on the coal ore (STAND, where the walk to the side ore's drop left it), the side ore dug
//          already; the run's program.
//   walk   from where the bot stood before that walk (WALK_FROM), both ores put back; the run's program: the side ore, the walk
//          to its drop onto the floor ore, then the floor ore.
//   short  built in the sky (x 8520, y 100, z 8460): a floor one block thick over an open cave 2 high (9 by 9), the bot on it
//          with no armour (a stone pickaxe, food); mc.mine(the floor): a drop of 3, which the fall rule lets pass.
// Arms (COLLECT19B_ARMS, default "line,fix"), floorDig.ts floorDigKnobs: line (water and cave off), fix (both on), water (only
// water on), cave (only cave on). Measured (one MEASURE line a rep): the call's status and words, fell (the feet below the
// place's floor), the falls of 5 or more (fallLog.ts), the seconds in the open cave (bareCave.ts's test on the place), the
// floor ore after, the floor_dig_held and cave_explore lines. Asserted on fix: no fall, the floor ore not dug, short refused.
//   MC_SERVER=3 npx tsx tools/coordinator/lockrun.ts 3 "19b collect fall" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/collectFall19b.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { caveCellTest, inCaveAt } from "./bareCave";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { forgetCave, forgetCaveCues } from "./caves";
import { recordFalls, type FallRecord } from "./fallLog";
import { floorDigKnobs } from "./floorDig";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { FLOOR_COAL, SIDE_COAL, SITE19B, STAND, WALK_FROM, atTheStand, beforeTheWalk } from "./testing/coal19b";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, siteLookup } from "./testing/siteFixture";

const CASES = (process.env.COLLECT19B ?? "stand,walk,short").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.COLLECT19B_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.COLLECT19B_REPS ?? 6);
const TAG = "collect19b";

const DEATH = readSite(SITE19B);
const K = DEATH.kept;
const AREA = `x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 32}`;
const PLACES: Record<string, SiteFixture> = { stand: atTheStand(DEATH), walk: beforeTheWalk(DEATH) };
/** The open cave as the place had it before the call (its cells read once, as bareCave.ts's guard reads them). */
const look = siteLookup(PLACES.walk);
const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => look(new Vec3(x, y, z));
const isCave = caveCellTest(lookup);
const inCave = (p: Vec3Like): boolean => inCaveAt(isCave, lookup, p.x, p.y, p.z);
/** The run's program at 38.4 min. */
const PROGRAM = `const r = await mc.collect("coal_ore",3,{maxDistance:24});\nlog("coal result",r);\nreturn {inv:mc.inventory(),pos:mc.observe().position};`;

/** The short case's place in the sky: the floor block, the bot's feet on it. */
const SHORT = new Vec3(8520, 100, 8460);
const SHORT_FLOOR = SHORT.offset(0, 6, 0);
const SHORT_FEET = SHORT.offset(0, 7, 0);

const r1 = (n: number): number => Math.round(n * 10) / 10;

let arena: Arena;
const h = arenaHelpers(() => arena);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const falls: FallRecord[] = [];
let deaths = 0;
const knobsWere = { ...floorDigKnobs };

before(async () => {
  arena = await openArena("CoalBot19b");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  recordFalls(arena.bot, (fall) => falls.push(fall));
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  console.log(`COLLECT19B difficulty: ${await arena.cmd("difficulty")}`);
});

after(async () => {
  Object.assign(floorDigKnobs, knobsWere);
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("time set 1000").catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await ow(`forceload remove ${SHORT.x - 8} ${SHORT.z - 8} ${SHORT.x + 8} ${SHORT.z + 8}`).catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

function applyArm(arm: string): void {
  floorDigKnobs.hold = true;
  floorDigKnobs.water = arm === "fix" || arm === "water";
  floorDigKnobs.cave = arm === "fix" || arm === "cave";
}

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** The case's place as the fixture has it: the cells a rep (or the run) changed put back; no mob or item in it. */
async function placeBack(kind: string): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:resistance 60 255 true");
  await ow(`tp {bot} ${STAND.x} ${STAND.y + 0.2} ${STAND.z} 180 0`);
  await eventually(() => bot.game?.dimension?.includes("overworld") === true && [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place seen", 120000);
  await sleep(1000);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  const set = await patchSite(ow, PLACES[kind], (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  await eventually(() => bot.blockAt(new Vec3(FLOOR_COAL.x, FLOOR_COAL.y, FLOOR_COAL.z))?.name === "coal_ore", "the floor ore put back", 8000);
  if (kind === "walk") await eventually(() => bot.blockAt(new Vec3(SIDE_COAL.x, SIDE_COAL.y, SIDE_COAL.z))?.name === "coal_ore", "the side ore put back", 8000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
}

/** The short case's place built anew in the sky (see the head). */
async function buildShort(): Promise<void> {
  const bot = arena.bot;
  const fill = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, b: string): Promise<string> =>
    ow(`fill ${SHORT.x + x0} ${SHORT.y + y0} ${SHORT.z + z0} ${SHORT.x + x1} ${SHORT.y + y1} ${SHORT.z + z1} ${b}`);
  await arena.cmd("effect give {bot} minecraft:resistance 60 255 true");
  await ow(`forceload add ${SHORT.x - 8} ${SHORT.z - 8} ${SHORT.x + 8} ${SHORT.z + 8}`);
  await ow(`tp {bot} ${SHORT.x + 0.5} ${SHORT.y + 20} ${SHORT.z + 0.5}`);
  await eventually(() => bot.blockAt(SHORT) !== null, "the short place loaded", 30000);
  await fill(-8, -2, -8, 8, 14, 8, "minecraft:air");
  await fill(-6, 0, -6, 6, 12, 6, "minecraft:stone");
  await fill(-4, 4, -4, 4, 5, 4, "minecraft:air");
  await fill(0, 7, 0, 0, 8, 0, "minecraft:air");
  await ow(`kill @e[type=!minecraft:player,x=${SHORT.x - 10},y=${SHORT.y - 5},z=${SHORT.z - 10},dx=20,dy=40,dz=20]`);
  await ow(`tp {bot} ${SHORT_FEET.x + 0.5} ${SHORT_FEET.y} ${SHORT_FEET.z + 0.5} 180 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.y - SHORT_FEET.y) < 0.1 && bot.blockAt(SHORT_FLOOR)?.name === "stone", "on the short floor", 15000);
}

/** The run's kit at 38.4 min (z19c-s3's state then): the chestplate worn, the shield in the off hand, 7 slots free. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  const items: Array<[string, number]> = [
    ["wooden_pickaxe", 1], ["stone_sword", 1], ["iron_pickaxe", 1], ["cobblestone", 64], ["cobblestone", 64], ["cobblestone", 33], ["diorite", 50], ["andesite", 33],
    ["sand", 26], ["granite", 18], ["coal", 17], ["raw_copper", 13], ["spruce_log", 13], ["sandstone", 9], ["dirt", 8], ["rabbit_hide", 7], ["spruce_planks", 4],
    ["spruce_door", 3], ["stick", 3], ["cooked_rabbit", 3], ["spruce_sapling", 2], ["rabbit_foot", 2], ["crafting_table", 2], ["rotten_flesh", 2], ["gravel", 1],
    ["chicken", 1], ["feather", 1], ["furnace", 1], ["smoker", 1]
  ];
  for (const [item, n] of items) await h.give(item, n);
  await eventually(() => bot.inventory.items().some((i) => i.name === "smoker") && bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[6]?.name === "iron_chestplate", "the kit", 10000);
  const pick = bot.inventory.items().find((i) => i.name === "wooden_pickaxe");
  if (pick) await bot.equip(pick, "hand").catch(() => undefined);
}

/** The short case's kit: no armour, no shield (0 of 18), a stone pickaxe, food (no food would refuse the cave too). */
async function bareKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  await h.give("stone_pickaxe", 1);
  await h.give("cooked_beef", 8);
  await h.give("cobblestone", 64);
  await eventually(() => bot.inventory.items().some((i) => i.name === "cooked_beef"), "the kit", 8000);
}

async function vitals(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
}

interface Rep {
  status: string;
  words: string;
  fell: boolean;
  lowestY: number;
  caveS: number;
  floorAfter: string;
}

async function oneRep(kind: string, arm: string, rep: number): Promise<Rep> {
  const bot = arena.bot;
  await quiet();
  applyArm(arm);
  await arena.cmd("time set 22950");
  let start: Vec3Like;
  let floorY: number;
  let floorCell: Vec3;
  if (kind === "short") {
    await buildShort();
    await bareKit();
    start = { x: SHORT_FEET.x + 0.5, y: SHORT_FEET.y, z: SHORT_FEET.z + 0.5 };
    floorY = SHORT_FEET.y;
    floorCell = SHORT_FLOOR;
  } else {
    await placeBack(kind);
    await runKit();
    start = kind === "stand" ? STAND : WALK_FROM;
    // The lowest floor of the bot's pocket is y 49 (its feet at 50); the cave lies at 48 and under.
    floorY = 50;
    floorCell = new Vec3(FLOOR_COAL.x, FLOOR_COAL.y, FLOOR_COAL.z);
  }
  await vitals();
  forgetCaution(bot);
  forgetCave(bot);
  forgetCaveCues(bot);
  await ow(`tp {bot} ${start.x} ${start.y} ${start.z} 180 30`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - start.x) < 0.1 && Math.abs(bot.entity.position.z - start.z) < 0.1, "at the start", 10000);
  await arena.cmd("effect clear {bot}");
  await sleep(500);
  const t0 = Date.now();
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  const lines: string[] = [];
  const falls0 = falls.length;
  const deaths0 = deaths;
  let lowestY = bot.entity.position.y;
  let minHealth = bot.health;
  let caveS = 0;
  let inWater = false;
  const onTick = (): void => {
    const p = bot.entity?.position;
    if (!p || bot.health <= 0) return;
    lowestY = Math.min(lowestY, p.y);
    minHealth = Math.min(minHealth, bot.health);
    if ((bot.entity as typeof bot.entity & { isInWater?: boolean }).isInWater) inWater = true;
    if (kind !== "short" && inCave(p)) caveS += 0.05;
  };
  const onHeld = (w: unknown): void => void lines.push(`${at()} held: ${String(w).slice(0, 200)}`);
  const onCave = (w: unknown): void => void lines.push(`${at()} cave: ${String(w).slice(0, 200)}`);
  const onStart = (d: { name: string; why: string }): void => void lines.push(`${at()} start ${d.name} ${where()}: ${String(d.why).slice(0, 120)}`);
  const onDug = (b: { name: string; position: Vec3 }): void => void lines.push(`${at()} dug ${b.position.x},${b.position.y},${b.position.z} from ${where()}`);
  bot.on("physicsTick", onTick);
  bot.on("floor_dig_held" as never, onHeld as never);
  bot.on("cave_explore" as never, onCave as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("diggingCompleted", onDug);
  let out: Awaited<ReturnType<Arena["body"]["runProgram"]>> | null = null;
  try {
    arena.body.reflexes.start();
    const code = kind === "short" ? `return await mc.mine({x:${SHORT_FLOOR.x},y:${SHORT_FLOOR.y},z:${SHORT_FLOOR.z}});` : PROGRAM;
    out = await arena.body.runProgram(code, { timeoutMs: kind === "short" ? 30_000 : 90_000 });
    await sleep(1500);
  } finally {
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("floor_dig_held" as never, onHeld as never);
    bot.removeListener("cave_explore" as never, onCave as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("diggingCompleted", onDug);
    arena.body.interrupt("the case's end");
    await quiet();
  }
  const error = out?.error as { code?: string; message?: string } | undefined;
  const words = out?.status === "ok" ? JSON.stringify((out.value as { pos?: unknown } | undefined)?.pos ?? out.value ?? null) : `${error?.code ?? ""}: ${error?.message ?? ""}`;
  const fell = lowestY < floorY - 1.01;
  const floorAfter = bot.blockAt(floorCell)?.name ?? "?";
  const data = {
    status: out?.status,
    words: words.slice(0, 420),
    logs: (out as { logs?: string[] } | null)?.logs?.map((l) => String(l).slice(0, 300)),
    fell,
    lowestY: r1(lowestY),
    inWater,
    caveS: r1(caveS),
    minHealth: r1(minHealth),
    died: deaths > deaths0,
    floorAfter,
    end: where(),
    falls: falls.slice(falls0).map((f) => `${f.blocks} from (${r1(f.from.x)},${r1(f.from.y)},${r1(f.from.z)}) into ${f.landedIn} at y ${r1(f.to.y)}`),
    lines
  };
  console.log(`MEASURE ${TAG} ${arm} ${kind} ${rep} ${JSON.stringify(data)}`);
  if (kind !== "short") await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  if (deaths > deaths0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  return { status: out?.status ?? "", words, fell, lowestY, caveS, floorAfter };
}

for (const kind of CASES) {
  for (let rep = 1; rep <= REPS; rep++) {
    for (const arm of ARMS) {
      test(`19b ${kind} ${arm} ${rep}: z19c-s3's ${kind === "short" ? "short drop into an open cave" : "coal ore over the open cave"}, no dig of the floor that leads to a fall`, { timeout: 240_000 }, async () => {
        const o = await oneRep(kind, arm, rep);
        if (arm !== "fix") return;
        assert.equal(o.fell, false, `fell (lowest y ${r1(o.lowestY)})`);
        if (kind === "short") {
          assert.equal(o.status, "error");
          assert.match(o.words, /^missing_kit: dig stone at .* refused, its way goes into an open cave/);
          assert.equal(o.floorAfter, "stone");
        } else {
          assert.equal(o.floorAfter, "coal_ore", "the floor ore not dug");
          assert.equal(o.caveS, 0, "never in the open cave");
        }
      });
    }
  }
}
