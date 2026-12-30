// Round corner1 (docs/phases/corner1.md) on the server: no air door's spot diagonally behind a shut corner (underwater.ts
// doorSpot, cornerShut). A whole run's bot had dug a shaft one wide down through an iceberg and swam in the sea under it; its air
// reaction began at 6 of 20 at (2071.3, 47.1, 246.7), it rose up the shaft and, a block under the air, turned to a pocket of
// water at (2070, 60, 247), the diagonal neighbour of the shaft's column: ice in both columns beside that step leaves no body room. It pressed
// into the corner until it had drowned, at full health when it began.
// The place: fixtures/sites/corner1-shaft (from the run's recording, at the reaction's start), laid where it lies, a shell of
// barriers round its sides and under it (the sea ends at the box), open sky over it. The run's kit; mobs off; the vanilla
// profile. A rep: the bot held at the run's place with the reflexes off until the air is down to CORNER1_AIR (6, the run's), and
// there on until the air reaction has begun, then let go for CORNER1_SECONDS (25), no program (the run's was cut by the reaction).
// The hunger bar full and its saturation spent, as the run's (+1 health in 4 s): full, it heals as fast as the drowning takes.
// Heights (CORNER1_STARTS, "height:reps"): 47.3, the run's cell (its swim up is planned at under 4 s and is the reaction's quick
// way: the line turns to the pocket three times one after another, 3 s each, until its 14 s are over), and 46.6, a cell lower
// (over 4 s: another way, on which the line turns to it once).
// Arms (CORNER1_ARMS, default "line,fix"): doorCornerKnobs.corner off (the line) and on.
// Measured (one CORNER1 line a rep): the seconds to the first breath, the least air and health, deaths, the seconds with the eyes
// in water, where it hung longest, the way second by second, the reactions' words. Asserted on the fix: no death, a first breath
// within the first reaction (14 s), never under 6 health.
// 2026-12-30: from 47.3 the line 3 of 3 dead at 15.5 s, 9.4 s at the run's place; the fix 0 of 3, the first breath at 9.1 s, health 12
// to 14. From 46.6 none dead: the line 3 s at the corner, the first breath at 9.7 and 9.8 s, health 11; the fix 9.6 s, 12 to 14.
// Needs a test server: npm run test:file -- src/body/doorCorner1.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { eyesInWater } from "./breathing";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { reactingOf, setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { forLaying } from "./testing/cave14t";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite } from "./testing/siteFixture";
import { doorCornerKnobs } from "./underwater";

const ARMS = (process.env.CORNER1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const STARTS = (process.env.CORNER1_STARTS ?? "47.3:3,46.6:2").split(",").map((s) => s.split(":").map(Number)).map(([y, reps]) => ({ y, reps }));
const SECONDS = Number(process.env.CORNER1_SECONDS ?? 25);
const AIR = Number(process.env.CORNER1_AIR ?? 6);
const KNOB = doorCornerKnobs.corner;

/** As laid: what falls and has nothing under it as stone (14t's), the two bubble columns far off on the sea's floor as water (their magma lies under the box). */
const SITE = (() => {
  const site = forLaying(readSite("corner1-shaft"));
  return { ...site, palette: site.palette.map((s) => (/bubble_column/.test(s) ? "minecraft:water[level=0]" : s)) };
})();
const K = SITE.kept;
const AREA = `x=${K.x0 - 4},y=${K.y0 - 4},z=${K.z0 - 4},dx=${K.x1 - K.x0 + 8},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 8}`;
/** Where the run's reaction began, and over it in the open sky (the same chunks): the bot waits there while the place is put back. */
const START = { x: 2071.3, y: 47.1, z: 246.7 };
const SKY_Y = 300;
/** The run's inventory at the reaction, but its armour and shield (worn). */
const KIT: Array<[string, number]> = [
  ["iron_sword", 1], ["diamond_sword", 1], ["oak_door", 2], ["iron_door", 4], ["water_bucket", 1], ["cobbled_deepslate", 64], ["cobbled_deepslate", 64], ["cobbled_deepslate", 38],
  ["stone_bricks", 26], ["dirt", 23], ["gravel", 17], ["mossy_stone_bricks", 13], ["cracked_stone_bricks", 10], ["cooked_beef", 18], ["cooked_porkchop", 6], ["crafting_table", 1],
  ["furnace", 1], ["oak_boat", 1], ["coal", 16], ["gold_nugget", 16], ["arrow", 7], ["feather", 11], ["flint", 14], ["iron_ingot", 4], ["ender_pearl", 2], ["ender_eye", 2], ["magma_block", 4],
  ["flint_and_steel", 1]
];

let arena: Arena;
let deaths = 0;
let laid = false;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;

before(async () => {
  arena = await openArena("Corner1Bot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  doorCornerKnobs.corner = KNOB;
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  if (laid) {
    await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    await ow(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  }
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** The place laid once whole with its shell, then put back cell by cell; no item left, none of its blocks known as the bot's. */
async function placeBack(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:slow_falling 120 0 true");
  await ow(`tp {bot} ${START.x} ${SKY_Y} ${START.z} 0 0`);
  await eventually(() => bot.blockAt(new Vec3(K.x0 - 1, K.y0, K.z0 - 1)) !== null && bot.blockAt(new Vec3(K.x1 + 1, K.y1, K.z1 + 1)) !== null, "the box seen", 120000);
  if (!laid) {
    await ow(`forceload add ${K.x0 - 1} ${K.z0 - 1} ${K.x1 + 1} ${K.z1 + 1}`);
    await sleep(2000);
    const y = `${K.y0 - 1}`;
    await ow(`fill ${K.x0 - 1} ${y} ${K.z0 - 1} ${K.x0 - 1} ${K.y1} ${K.z1 + 1} minecraft:barrier`);
    await ow(`fill ${K.x1 + 1} ${y} ${K.z0 - 1} ${K.x1 + 1} ${K.y1} ${K.z1 + 1} minecraft:barrier`);
    await ow(`fill ${K.x0 - 1} ${y} ${K.z0 - 1} ${K.x1 + 1} ${K.y1} ${K.z0 - 1} minecraft:barrier`);
    await ow(`fill ${K.x0 - 1} ${y} ${K.z1 + 1} ${K.x1 + 1} ${K.y1} ${K.z1 + 1} minecraft:barrier`);
    await ow(`fill ${K.x0 - 1} ${y} ${K.z0 - 1} ${K.x1 + 1} ${y} ${K.z1 + 1} minecraft:barrier`);
    // Whatever the tests' world has over the box: open sky, as over the run's iceberg.
    for (let at = K.y1 + 1; at <= 160; at += 30) await ow(`fill ${K.x0 - 1} ${at} ${K.z0 - 1} ${K.x1 + 1} ${Math.min(160, at + 29)} ${K.z1 + 1} minecraft:air`);
    await laySite(ow, SITE);
    laid = true;
    await sleep(2500);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  await patchSite(ow, SITE, (p) => bot.blockAt(p));
  await ow(`kill @e[type=minecraft:item,${AREA}]`);
  // The place as the run had it: the shaft water to 62, the pocket behind the corner, ice in both of the corner's columns (in one at the head's height alone).
  const name = (x: number, yy: number, z: number): string | undefined => bot.blockAt(new Vec3(x, yy, z))?.name;
  await eventually(
    () => name(2071, 60, 246) === "water" && name(2071, 63, 246) === "air" && name(2070, 60, 247) === "water" && name(2070, 60, 246) === "water" && [name(2070, 61, 246), name(2071, 60, 247), name(2071, 61, 247)].every((n) => n === "packed_ice"),
    "the shaft, the pocket and the corner standing",
    10000
  );
  placedBlocks(bot).length = 0;
}

async function kitUp(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("gamemode survival {bot}");
  await arena.cmd("clear {bot}");
  for (const [item, n] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  for (const [slot, item] of [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await eventually(() => bot.inventory.items().some((i) => i.name === "flint_and_steel"), "the kit", 8000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:slow_falling 120 0 true");
  await ow(`tp {bot} ${START.x} ${SKY_Y} ${START.z} 0 0`);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 2 10 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 19 && (bot.oxygenLevel ?? 20) >= 20, "full health, food and air in the sky", 15000);
  // The client is told of the saturation when it reaches none, not on its way there.
  await arena.cmd("effect give {bot} minecraft:hunger 15 127 true");
  await eventually(() => bot.foodSaturation === 0 || bot.food < 20, "the saturation spent", 15000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
}

/** Held at the run's place at `y` until `done`: put back there every `every` ms, one command at a time and not waited for (21e2's). */
async function hold(y: number, every: number, done: () => boolean, what: string): Promise<void> {
  const bot = arena.bot;
  const deadline = Date.now() + 30000;
  let nextTp = 0;
  let pending = false;
  while (!done()) {
    if (Date.now() > deadline) throw new Error(`${what}: not within 30 s (the air at ${bot.oxygenLevel})`);
    if (!pending && Date.now() >= nextTp) {
      nextTp = Date.now() + every;
      pending = true;
      void ow(`tp {bot} ${START.x} ${y} ${START.z} 45 -70`)
        .catch(() => undefined)
        .finally(() => {
          pending = false;
        });
    }
    await sleep(20);
  }
  while (pending) await sleep(20);
}

interface Rep {
  arm: string;
  y: number;
  rep: number;
  mode: string;
  air: number;
  food: string;
  firstBreath: number | null;
  minAir: number;
  minHealth: number;
  died: boolean;
  wetSeconds: number;
  hung: { s: number; at: string };
  reactions: string[];
  /** Each second: where, the air, the health. */
  way: string[];
}

async function measure(arm: string, y: number, rep: number): Promise<Rep> {
  const bot = arena.bot;
  const deathsBefore = deaths;
  const cursor = arena.body.events.cursor();
  arena.body.reflexes.start();
  await hold(y, 100, () => reactingOf(bot) !== null, "the air reaction begun");
  const air0 = bot.oxygenLevel ?? 20;
  const food = `${bot.food}, saturation ${r1(bot.foodSaturation)}`;
  const way: string[] = [];
  const t0 = Date.now();
  let minAir = air0;
  let minHealth = bot.health;
  let firstBreath: number | null = null;
  let wetMs = 0;
  let last = t0;
  // The longest it hung in the water within 0.3 of one place (the run: 9 s at (2071.3, 60.2, 246.7)).
  let from = { t: t0, p: bot.entity.position.clone() };
  let hung = { s: 0, at: "" };
  const sampler = setInterval(() => {
    const now = Date.now();
    const dt = now - last;
    last = now;
    if (!bot.entity || deaths > deathsBefore) return;
    const air = bot.oxygenLevel ?? 20;
    const wet = eyesInWater(bot);
    const p = bot.entity.position;
    if (firstBreath === null && !wet && air >= minAir + 1) firstBreath = r1((now - t0) / 1000);
    minAir = Math.min(minAir, air);
    minHealth = Math.min(minHealth, bot.health);
    if (now - t0 >= way.length * 1000) way.push(`${r1((now - t0) / 1000)}: ${r1(p.x)} ${r1(p.y)} ${r1(p.z)} air ${air} hp ${r1(bot.health)}`);
    if (wet) wetMs += dt;
    if (!wet || p.distanceTo(from.p) > 0.3) from = { t: now, p: p.clone() };
    else if ((now - from.t) / 1000 > hung.s) hung = { s: r1((now - from.t) / 1000), at: `${r1(from.p.x)} ${r1(from.p.y)} ${r1(from.p.z)}` };
  }, 50);
  try {
    while (Date.now() - t0 < SECONDS * 1000 && deaths === deathsBefore) await sleep(200);
  } finally {
    clearInterval(sampler);
  }
  await quiet();
  const died = deaths > deathsBefore;
  const reactions = arena.body.events
    .since(cursor)
    .filter((e) => e.type === "reflex")
    .map((e) => `${r1((e.t - t0) / 1000)} s ${(e as { name: string }).name}: ${String((e as { detail: string }).detail).slice(0, 220)}`)
    .slice(0, 8);
  return { arm, y, rep, mode: String(bot.game.gameMode), air: air0, food, firstBreath, minAir, minHealth: died ? 0 : r1(minHealth), died, wetSeconds: r1(wetMs / 1000), hung, reactions, way };
}

for (const arm of ARMS) {
  const all = STARTS.reduce((n, s) => n + s.reps, 0);
  test(`corner1: the air reaction in the iceberg's shaft, the pocket behind its shut corner, ${arm} (${all} reps)`, { timeout: all * (SECONDS + 240) * 1000 }, async (t) => {
    doorCornerKnobs.corner = arm !== "line";
    const reps: Rep[] = [];
    for (const { y, reps: n } of STARTS) {
      for (let rep = 1; rep <= n; rep++) {
        await quiet();
        setPerception(arena.bot, VANILLA);
        await placeBack();
        await kitUp();
        await arena.cmd("time set 6000");
        await ow(`tp {bot} ${START.x} ${y} ${START.z} 45 -70`);
        await arena.cmd("effect clear {bot} minecraft:slow_falling");
        await eventually(() => eyesInWater(arena.bot) && Math.abs(arena.bot.entity.position.y - y) < 1.5, "in the sea under the ice", 8000);
        await hold(y, 400, () => (arena.bot.oxygenLevel ?? 20) <= AIR, `the air down to ${AIR}`);
        const r = await measure(arm, y, rep);
        reps.push(r);
        console.log(`CORNER1 ${JSON.stringify(r)}`);
      }
    }
    for (const { y } of STARTS) {
      const of = reps.filter((r) => r.y === y);
      t.diagnostic(`${arm} from ${y}: ${of.filter((r) => r.died).length} of ${of.length} dead, first breath ${of.map((r) => r.firstBreath ?? "none").join(", ")} s, least health ${of.map((r) => r.minHealth).join(", ")}, hung ${of.map((r) => r.hung.s).join(", ")} s`);
    }
    assert.ok(reps.every((r) => r.mode === "survival"), "in survival");
    if (arm === "line") return;
    assert.deepEqual(reps.filter((r) => r.died || r.firstBreath === null || r.firstBreath > 14 || r.minHealth < 6), [], "in the air within the first reaction, none dead, never under 6 health");
  });
}
