// Round 21e2 (docs/phases/21e2.md) on the server: a door for air is never set on a door (z21d, snap-4cf14b9f, 55.3 min).
// In the flooded cave the bot had left a jungle door standing at (-183, 29..30, -180) (open, facing south). The air reaction
// began at 8 of 20 at (-182.3, 31.6, -179.7) with 2 doors carried; its door spot (underwater.ts doorSpot) was the bot's own
// cell (-183, 31, -180) over that door's upper half, whose box is a block's (`supports` took any block's box for a door's
// floor). The bot sank into the open door's cell beside its panel and the server refused the door ("the block is still
// water": a door needs a full top under it): 13 s of the reaction, the air 8 to 0, the health 20 to 8. The next reaction began
// at -1 of 20 and breathed in a door at (-186, 32, -180) only at health 2.
// The cases (DOOR21E2, default "rule,place,pool"):
//   rule   the game's rule measured: in the sky arena the bot sets a jungle door on each of a row of floors (a door's upper
//          half, slabs, stairs, a fence, a wall, panes, bars, a carpet, trapdoors, soul sand, mud, leaves, a path, farmland,
//          snow, honey, ...), and the server's answer is set against `sturdyTop` (the fix's rule) and the box (the line's).
//   place  z21d's place of the refusal (fixtures/sites/21e2-z21d-doors: the saved world at 113 min, the four doors and the
//          crafting table set after 55.5 min taken out, the door at (-183, 29..30, -180) as it stood), laid where it lies,
//          the gravel over air as stone (forLaying, below).
//          The run's kit at 55.3 min (2 jungle doors, 6 jungle logs, a crafting table, 307 cobblestone, ...), health 20, food
//          3, mobs off, the vanilla profile. A rep: the bot held at (-182.3, 31.6, -179.7) with the reflexes off until the air
//          is down to 9 (the run's reaction began there at 8), then the reflexes on for DOOR21E2_SECONDS (60), no program (the
//          model's own programs were cut within 0.2 s by the reflex in the run). Arms (DOOR21E2_ARMS, default "line,fix"):
//          doorSupportKnobs.sturdy off (the line) and on.
//   pool   the brief's arena drill: a flooded room under a stone roof in the sky arena (5 by 5, water 5 deep, no air), a jungle
//          door standing in its middle, the bot in the water over it as z21d's over its door; 2 doors, food 3; as `place`.
// Measured (one DOOR21E2 line a rep): the first reaction (its words, its seconds, the health and the air it ended with), the
// doors set, refused and refused on a door, the seconds to the first breath, the least air and health, the seconds with the
// eyes in water, deaths, where it ended. Asserted on the fix: no door refused on a door, no death, the first breath sooner
// than the line's run (within 8 s of the reflex).
// 2026-12-06 (test server 3, 4 reps an arm, docs/phases/21e2.md): rule 24 of 24 floors as sturdyTop says (the line took 15 of
// them wrongly for a floor, a door's half among them). place: the line's spot the door's top 4 of 4 (the server refused it,
// or the reaction's 14 s ran out on the way), 3 deaths; the fix's spot the stone beside 4 of 4, the first breath at 4.7 to
// 4.8 s, the health 20, no death. pool: the line refused on the door 4 of 4 (6 refusals), 2 deaths, the others down to
// health 2 and 8; the fix breathed at 3.6 to 4.0 s, the health 20, no death.
// Needs a test server: npm run test:file -- --keep src/body/doorOnDoor21e2.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { eyesInWater } from "./breathing";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { forLaying } from "./testing/cave14t";
import { laySite, patchSite, readSite } from "./testing/siteFixture";
import { doorSupportKnobs, sturdyTop } from "./underwater";

const CASES = (process.env.DOOR21E2 ?? "rule,place,pool").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.DOOR21E2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.DOOR21E2_REPS ?? 4);
const SECONDS = Number(process.env.DOOR21E2_SECONDS ?? 60);
const KNOB = doorSupportKnobs.sturdy;

let arena: Arena;
let deaths = 0;
/**
 * As laid: the gravel over air as stone (14t's forLaying). A dry cave lies under the flooded one south of the door (air at y 27
 * to 30 under (-184, 31..33, -171), gravel); laid by commands the gravel fell and opened air at the water's top at (-184, 33,
 * -171), which the run's cave had not: the first drills' reactions at 8 of 20 swam for it first and set their door elsewhere.
 */
const SITE = forLaying(readSite("21e2-z21d-doors"));
const K = SITE.kept;
const AREA = `x=${K.x0 - 8},y=${K.y0 - 8},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 16}`;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const say = (data: Record<string, unknown>): void => console.log(`DOOR21E2 ${JSON.stringify(data)}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
let laid = false;

/** Where z21d's air reaction began at 55.34 min (8 of 20, 2 doors carried), and the door it stood its own on. */
const START = { x: -182.3, y: 31.6, z: -179.7 };
const OLD_DOOR = new Vec3(-183, 29, -180);

/** z21d's inventory at 55.3 min (307 cobblestone as 5 stacks). */
const KIT: Array<[string, number]> = [
  ["stone_pickaxe", 1], ["stone_pickaxe", 1], ["stone_sword", 1], ["cobblestone", 64], ["cobblestone", 64], ["cobblestone", 64], ["cobblestone", 64], ["cobblestone", 51],
  ["bamboo", 48], ["granite", 47], ["gravel", 21], ["diorite", 18], ["sand", 18], ["dirt", 16], ["andesite", 13], ["lapis_lazuli", 13], ["raw_iron", 13], ["raw_copper", 11],
  ["sandstone", 9], ["jungle_log", 6], ["clay_ball", 4], ["flint", 4], ["oak_log", 3], ["jungle_door", 2], ["oak_sapling", 2], ["crafting_table", 1], ["jungle_boat", 1],
  ["poppy", 1], ["wooden_pickaxe", 1], ["wooden_sword", 1]
];

before(async () => {
  arena = await openArena("Door21e2Bot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  doorSupportKnobs.sturdy = KNOB;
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

/** The floors of the rule's row: a block state set at the floor's cell (a door: its lower half under it as well). */
const FLOORS: string[] = [
  "stone", "glass", "magma_block", "oak_slab[type=bottom]", "oak_slab[type=top]", "oak_stairs[half=bottom,facing=north]", "oak_stairs[half=top,facing=north]",
  "oak_fence", "cobblestone_wall", "glass_pane", "iron_bars", "white_carpet", "oak_trapdoor[half=bottom]", "oak_trapdoor[half=top,open=false]",
  "oak_trapdoor[half=top,open=true]", "jungle_door[half=upper,facing=south,open=true,hinge=left]", "jungle_door[half=upper,facing=south,open=false]",
  "soul_sand", "mud", "oak_leaves[persistent=true]", "dirt_path", "farmland", "snow[layers=8]", "honey_block"
];

if (CASES.includes("rule")) {
  test("21e2 rule: a jungle door set by the bot on each floor: the server's answer against sturdyTop (the fix) and a block's box (the line)", { timeout: 300000 }, async (t) => {
    await quiet();
    await arena.reset();
    const bot = arena.bot;
    setPerception(bot, OPEN);
    const o = arena.origin;
    await arena.cmd(`give {bot} minecraft:jungle_door ${FLOORS.length + 2}`);
    await eventually(() => bot.inventory.items().some((i) => i.name === "jungle_door"), "the doors", 8000);
    const rows: Array<{ floor: string; placed: boolean; sturdy: boolean; line: boolean; why?: string }> = [];
    for (let i = 0; i < FLOORS.length; i++) {
      const x = o.x - 11 + i;
      const z = o.z + 2;
      const state = FLOORS[i];
      if (state.startsWith("jungle_door")) {
        // The door's lower half in the arena's floor, its upper half the floor of the door set on it.
        const lower = state.replace("half=upper", "half=lower");
        await arena.cmd(`setblock ${x} ${o.y - 1} ${z} minecraft:${lower}`);
        await arena.cmd(`setblock ${x} ${o.y} ${z} minecraft:${state}`);
      } else await arena.cmd(`setblock ${x} ${o.y} ${z} minecraft:${state}`);
      await arena.cmd(`tp {bot} ${x + 0.5} ${o.y} ${o.z + 0.5} 0 0`);
      await eventually(() => Math.abs(bot.entity.position.x - (x + 0.5)) < 0.3 && Math.abs(bot.entity.position.z - (o.z + 0.5)) < 0.3 && bot.entity.onGround, "at the floor", 8000);
      const floorAt = new Vec3(x, o.y, z);
      await eventually(() => bot.blockAt(floorAt)?.name === state.replace(/\[.*$/, ""), `the floor ${state} seen`, 5000);
      const floor = bot.blockAt(floorAt) as Block;
      const door = bot.inventory.items().find((it) => it.name === "jungle_door");
      assert.ok(door, "a door carried");
      await bot.equip(door, "hand");
      let why: string | undefined;
      // Sneaking, as a player sets a block onto one that opens on a click (a trapdoor, a door): the game's rule alone.
      bot.setControlState("sneak", true);
      await sleep(200);
      try {
        await bot.lookAt(floorAt.offset(0.5, 1, 0.5), true);
        await Promise.race([bot.placeBlock(floor, new Vec3(0, 1, 0)), sleep(4000).then(() => Promise.reject(new Error("no answer within 4 s")))]);
      } catch (error) {
        why = error instanceof Error ? error.message.slice(0, 100) : String(error);
      } finally {
        bot.setControlState("sneak", false);
      }
      await sleep(500);
      const placed = bot.blockAt(floorAt.offset(0, 1, 0))?.name === "jungle_door";
      rows.push({ floor: state, placed, sturdy: sturdyTop(floor as unknown as { name: string; boundingBox: string; shapes?: number[][] }), line: floor.boundingBox === "block", ...(placed ? {} : { why }) });
    }
    for (const row of rows) say({ case: "rule", ...row });
    t.diagnostic(rows.map((r) => `${r.floor}: ${r.placed ? "placed" : "refused"} (fix ${r.sturdy ? "floor" : "no floor"}, line ${r.line ? "floor" : "no floor"})`).join(" | "));
    // The fix's rule is the server's on every floor of the row.
    assert.deepEqual(rows.filter((r) => r.placed !== r.sturdy).map((r) => r.floor), []);
    // The line took a door's half for a floor.
    assert.ok(rows.some((r) => r.floor.startsWith("jungle_door") && r.line && !r.placed));
  });
}

/**
 * Over the place in the open sky (the same chunks), slow falling: the bot waits there while the place is put back and the kit
 * given, its air full. (Over the box at y 54 the tests' world held it in water: the first reps began at 4 and -1 of 20.)
 */
const SKY_Y = 300;

/** The place laid once whole, then put back cell by cell (patchSite), the run's door standing; no mob, no item. */
async function placeBack(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:slow_falling 120 0 true");
  await ow(`tp {bot} ${START.x} ${SKY_Y} ${START.z} 0 0`);
  await eventually(() => bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 120000);
  if (!laid) {
    await laySite(ow, SITE);
    laid = true;
    await sleep(2500);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  await patchSite(ow, SITE, (p) => bot.blockAt(p));
  await ow(`kill @e[type=minecraft:item,${AREA}]`);
  await eventually(() => bot.blockAt(OLD_DOOR)?.name === "jungle_door" && bot.blockAt(OLD_DOOR.offset(0, 1, 0))?.name === "jungle_door", "the run's door standing", 10000);
  placedBlocks(bot).length = 0;
}

async function kitUp(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [item, n] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.items().filter((i) => i.name === "stone_pickaxe").length === 2 && bot.inventory.items().some((i) => i.name === "wooden_sword"), "the kit", 8000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:slow_falling 120 0 true");
  await ow(`tp {bot} ${START.x} ${SKY_Y} ${START.z} 0 0`);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  // The run's hunger bar: 3 (no food carried).
  await arena.cmd("effect give {bot} minecraft:hunger 30 255 true");
  await eventually(() => bot.food <= 3, "food 3", 30000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 19.9 && (bot.oxygenLevel ?? 20) >= 20, "full health and air in the sky", 15000);
}

/**
 * Held at the run's spot in the water (the reflexes off) until the air is down to `air`: the air read every 50 ms, the bot put
 * back there every 400 ms, one command at a time and not waited for (an answer waited for let the air run 4 to 9 points past
 * the mark in the first reps). The readings every second (seconds, air, health), for the rep's line.
 */
async function holdUntilAir(air: number, at: { x: number; y: number; z: number }): Promise<Array<[number, number, number]>> {
  const bot = arena.bot;
  const t0 = Date.now();
  const deadline = t0 + 30000;
  const seen: Array<[number, number, number]> = [];
  let nextTp = 0;
  let nextSeen = 0;
  let pending = false;
  while ((bot.oxygenLevel ?? 20) > air) {
    if (Date.now() > deadline) throw new Error(`the air not down to ${air} within 30 s (at ${bot.oxygenLevel})`);
    if (Date.now() >= nextSeen) {
      nextSeen = Date.now() + 1000;
      seen.push([r1((Date.now() - t0) / 1000), bot.oxygenLevel ?? 20, Math.round(bot.health)]);
    }
    if (!pending && Date.now() >= nextTp) {
      nextTp = Date.now() + 400;
      pending = true;
      void ow(`tp {bot} ${at.x.toFixed(2)} ${at.y.toFixed(2)} ${at.z.toFixed(2)} 45 -70`)
        .catch(() => undefined)
        .finally(() => {
          pending = false;
        });
    }
    await sleep(50);
  }
  // A put-back still under way lands before the reflexes begin.
  while (pending) await sleep(20);
  seen.push([r1((Date.now() - t0) / 1000), bot.oxygenLevel ?? 20, Math.round(bot.health)]);
  return seen;
}

/**
 * One rep's measured window: the reflexes on for DOOR21E2_SECONDS with no program (the bot held until then), and its DOOR21E2
 * line. On the fix a door refused on a door, a death or a first breath later than 8 s is a failure of the rep.
 */
async function measure(label: string, arm: string, rep: number, held: Array<[number, number, number]>, failed: string[]): Promise<void> {
  const bot = arena.bot;
  const deathsBefore = deaths;
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  const s = (): number => r1((Date.now() - t0) / 1000);
  const startAt = { x: r1(bot.entity.position.x), y: r1(bot.entity.position.y), z: r1(bot.entity.position.z), air: bot.oxygenLevel };
  arena.body.reflexes.start();
  let minAir = bot.oxygenLevel ?? 20;
  let minHealth = bot.health;
  let wetMs = 0;
  let firstBreath = null as number | null;
  let firstEnd = null as { s: number; health: number; air: number } | null;
  let firstMinHealth = bot.health;
  let last = Date.now();
  const track: Array<[number, number, number, number, number, number]> = [];
  let nextTrack = 0;
  const sampler = setInterval(() => {
    const now = Date.now();
    const dt = now - last;
    last = now;
    if (!bot.entity) return;
    const air = bot.oxygenLevel ?? 20;
    if (now - t0 >= nextTrack) {
      nextTrack += 2000;
      const p = bot.entity.position;
      track.push([Math.round((now - t0) / 1000), r1(p.x), r1(p.y), r1(p.z), air, Math.round(bot.health)]);
    }
    if (firstBreath === null && air >= minAir + 3) firstBreath = s();
    minAir = Math.min(minAir, air);
    minHealth = Math.min(minHealth, bot.health);
    if (firstEnd === null) firstMinHealth = Math.min(firstMinHealth, bot.health);
    if (eyesInWater(bot)) wetMs += dt;
    if (firstEnd === null && arena.body.events.since(cursor).some((e) => e.type === "reflex" && (e as { name: string }).name === "surface")) {
      firstEnd = { s: s(), health: Math.round(bot.health), air };
    }
  }, 100);
  try {
    while (Date.now() - t0 < SECONDS * 1000 && deaths === deathsBefore) await sleep(250);
  } finally {
    clearInterval(sampler);
  }
  await quiet();
  const air = arena.body.events
    .since(cursor)
    .filter((e) => e.type === "reflex" && (e as { name: string }).name === "surface")
    .map((e) => ({ s: r1((e.t - t0) / 1000), detail: String((e as { detail: string }).detail) }));
  const all = air.map((a) => a.detail).join(" | ");
  const set = (all.match(/air from a door at|a door placed at/g) ?? []).length;
  const refused = (all.match(/no door placed at \(/g) ?? []).length;
  const onDoor = (all.match(/no door placed at \([^)]*\) on \w+_door/g) ?? []).length;
  const spots = [...all.matchAll(/(?:air from a door at|a door placed at|no door placed at) \((-?\d+, -?\d+, -?\d+)\)( on \w+)?/g)].map((m) => `${m[1]}${m[2] ?? ""}`);
  const died = deaths > deathsBefore;
  say({
    case: label,
    arm,
    rep,
    start: startAt,
    held,
    first: air[0] ? { s: air[0].s, detail: air[0].detail.slice(0, 260), ...(firstEnd ? { health: firstEnd.health, air: firstEnd.air } : {}), leastHealth: Math.round(firstMinHealth) } : null,
    firstBreath,
    reactions: air.length,
    doors: { set, refused, onDoor },
    spots: spots.slice(0, 10),
    minAir,
    minHealth: Math.round(minHealth),
    wetSeconds: r1(wetMs / 1000),
    dryAtEnd: !!bot.entity && !eyesInWater(bot),
    died,
    at: bot.entity ? { x: r1(bot.entity.position.x), y: r1(bot.entity.position.y), z: r1(bot.entity.position.z) } : null,
    track
  });
  if (arm !== "line") {
    if (onDoor > 0) failed.push(`rep ${rep}: ${onDoor} door(s) refused on a door`);
    if (died) failed.push(`rep ${rep}: a death`);
    if (firstBreath === null || firstBreath > 8) failed.push(`rep ${rep}: the first breath at ${firstBreath} s`);
  }
}

if (CASES.includes("place")) {
  for (const arm of ARMS) {
    test(`21e2 place: the air reaction at z21d's door left standing in the flooded cave, ${arm} (${REPS} reps)`, { timeout: REPS * (SECONDS + 240) * 1000 }, async () => {
      const bot = arena.bot;
      doorSupportKnobs.sturdy = arm !== "line";
      const failed: string[] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        await quiet();
        setPerception(bot, VANILLA);
        await placeBack();
        await kitUp();
        await arena.cmd("time set 18000");
        await ow(`tp {bot} ${START.x.toFixed(2)} ${START.y.toFixed(2)} ${START.z.toFixed(2)} 45 -70`);
        await arena.cmd("effect clear {bot} minecraft:slow_falling");
        await eventually(() => eyesInWater(bot) && Math.abs(bot.entity.position.x - START.x) < 0.5, "in the water at the start", 8000);
        // Down to 9: the reflex itself begins at 8, as the run's did (airRunningOut: doors carried under a ceiling).
        await measure("place", arm, rep, await holdUntilAir(9, START), failed);
      }
      assert.deepEqual(failed, []);
    });
  }
}

/**
 * The case `pool` (the brief's arena drill): in the sky arena a flooded room under a stone roof, 5 by 5 inside, water 5 deep
 * over the arena's stone floor, no air anywhere; a jungle door standing in it in the middle (open, facing south, as z21d's).
 * The bot in the water over the door as z21d's at 55.3 min over its door (0.7, 0.6, 0.3 into the cell over the door's upper
 * half), 2 jungle doors, food 3.
 */
const POOL = { dx: 0, dz: 7 };

async function buildPool(): Promise<{ door: Vec3; at: { x: number; y: number; z: number } }> {
  const o = arena.origin;
  const cx = o.x + POOL.dx;
  const cz = o.z + POOL.dz;
  await arena.cmd(`fill ${cx - 3} ${o.y} ${cz - 3} ${cx + 3} ${o.y + 5} ${cz + 3} minecraft:stone`);
  await arena.cmd(`fill ${cx - 2} ${o.y} ${cz - 2} ${cx + 2} ${o.y + 4} ${cz + 2} minecraft:water`);
  await arena.cmd(`setblock ${cx} ${o.y} ${cz} minecraft:jungle_door[half=lower,facing=south,open=true,hinge=left]`);
  await arena.cmd(`setblock ${cx} ${o.y + 1} ${cz} minecraft:jungle_door[half=upper,facing=south,open=true,hinge=left]`);
  await arena.cmd(`kill @e[type=minecraft:item,x=${cx - 4},y=${o.y - 1},z=${cz - 4},dx=8,dy=8,dz=8]`);
  return { door: new Vec3(cx, o.y, cz), at: { x: cx + 0.7, y: o.y + 2.6, z: cz + 0.3 } };
}

if (CASES.includes("pool")) {
  for (const arm of ARMS) {
    test(`21e2 pool: the air reaction over a door standing in a flooded room in the sky arena, ${arm} (${REPS} reps)`, { timeout: REPS * (SECONDS + 120) * 1000 }, async () => {
      const bot = arena.bot;
      doorSupportKnobs.sturdy = arm !== "line";
      const failed: string[] = [];
      const o = arena.origin;
      for (let rep = 1; rep <= REPS; rep++) {
        await quiet();
        setPerception(bot, VANILLA);
        await arena.cmd(`tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5} 0 0`);
        const { door, at } = await buildPool();
        await eventually(() => bot.blockAt(door)?.name === "jungle_door" && bot.blockAt(door.offset(0, 1, 0))?.name === "jungle_door", "the pool's door standing", 10000);
        placedBlocks(bot).length = 0;
        await arena.cmd("clear {bot}");
        for (const [item, n] of [["jungle_door", 2], ["cobblestone", 64], ["stone_pickaxe", 1], ["stone_sword", 1]] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
        await eventually(() => bot.inventory.items().some((i) => i.name === "jungle_door" && i.count === 2), "the doors", 8000);
        await arena.cmd("effect clear {bot}");
        await arena.cmd("effect give {bot} minecraft:hunger 30 255 true");
        await eventually(() => bot.food <= 3, "food 3", 30000).catch(() => undefined);
        await arena.cmd("effect clear {bot} minecraft:hunger");
        await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
        await eventually(() => bot.health >= 19.9 && (bot.oxygenLevel ?? 20) >= 20, "full health and air", 15000);
        await arena.cmd(`tp {bot} ${at.x.toFixed(2)} ${at.y.toFixed(2)} ${at.z.toFixed(2)} 45 -70`);
        await eventually(() => eyesInWater(bot) && Math.abs(bot.entity.position.x - at.x) < 0.5, "in the pool's water", 8000);
        await measure("pool", arm, rep, await holdUntilAir(9, at), failed);
      }
      assert.deepEqual(failed, []);
    });
  }
}
