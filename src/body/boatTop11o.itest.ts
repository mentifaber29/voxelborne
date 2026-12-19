// Server tests of round 11o: the death of z11b-s4 (2026-11-26, the line 6decd04, server 4, 125.4 min, "EvalBot drowned" at
// (15862.3, 63.1, -1211.3)). In a flooded dripstone cave the model's mc.goTo({x: 15887, z: -1209}) from the dry cell at
// (15849.6, 63, -1208.5) took the carried oak boat across the cave's water (7m, boatWater.ts rowTo); at the water's end the
// server set the bot on the boat's top (no land beside it), its eyes 1.62 over it in the stone of the cave's low roof at
// (15862, 64, -1212); free_head cut the program for the head in a wall, and rowTo's cut take-back (breakBoat's first wait)
// left the bot held on the boat's top with its physics off. Nothing let go of it: every walk after "no progress for 12 s",
// every swim "stuck", 455 state samples of 0 physics ticks a second, 38 min, until the model's water bucket ran into its
// eyes' cell and it drowned where it hung. The place is the fixture 11o-z11b-s4-drip (dumpSite.ts on server 4 after the
// run, its death world), laid in place again as it was before the walk (beforeTheWalk: the cells the run dug, set and
// poured into after 5226 s put back as the trace has them).
// The drills (BOATTOP11O, a comma list, all by default; BOATTOP11O_REPS, default 4):
//   - cave: the run's place, kit and walk (the bot where it stood at 5221.6 s, the run's program, again 3 s after each time
//     it ends, as the model did), the reflexes on, 90 s: the boat taken, the hold on its top; the body free again (the
//     physics on, the bot moving), alive;
//   - lake (not this place): a lake laid in the sky, 40 long, the bot on its west bank with a boat, goTo its east bank
//     (the boat across), the program cut 2.5 s into the ride (as free_head cut it): the bot on the boat's top in open water;
//     the same program again 3 s after each time it ends, 40 s: the body free again (off the boat's top), alive.
// Each rep's line "MEASURE <drill> rep <n>: alive|DEAD held <s physics off> stuck <s, the longest hold> still <s, the
// longest within 1 block> moved <from the hold's spot> free <how>" is the A/B's row.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { airTrailOf } from "./airPocket";
import { stateOf } from "./boatDrop";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { beforeTheWalk } from "./testing/drip11o";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const REPS = Number(process.env.BOATTOP11O_REPS ?? 4);
const ONLY = (process.env.BOATTOP11O ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const LOG_DIR = process.env.BOATTOP11O_LOG ?? "";
const SITE = "11o-z11b-s4-drip";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let laid = false;

before(async () => {
  arena = await openArena("Boat11o");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena?.bot && !arena.bot.physicsEnabled) arena.bot.physicsEnabled = true;
  await cmd("time set day").catch(() => undefined);
  if (laid) await unloadSite(ow, readSite(SITE)).catch(() => undefined);
  await ow(`forceload remove ${LAKE.x - 4} ${LAKE.z - 8} ${LAKE.x + LAKE_LONG + 4} ${LAKE.z + 8}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

// ---- the kit, the bot --------------------------------------------------------------------------------------------------

type Kit = Array<[string, number]>;
/** The run's inventory at 5222 s (its state line), the worn armour and the shield in the off hand apart. */
const RUN_KIT: Kit = [
  ["cobblestone", 127], ["cooked_porkchop", 43], ["coal", 17], ["gravel", 16], ["oak_log", 8], ["flint", 6], ["gold_ingot", 5], ["cooked_mutton", 4],
  ["stone_pickaxe", 4], ["acacia_door", 3], ["shield", 2], ["bone", 2], ["cooked_chicken", 2], ["iron_leggings", 1], ["acacia_planks", 1], ["black_wool", 1],
  ["brown_wool", 1], ["crafting_table", 1], ["ender_pearl", 1], ["furnace", 1], ["golden_helmet", 1], ["grass_block", 1], ["iron_pickaxe", 1], ["iron_sword", 1],
  ["jungle_log", 1], ["oak_boat", 1], ["oak_planks", 1], ["water_bucket", 1]
];

async function kit(items: Kit, hold = "cobblestone"): Promise<void> {
  const bot = arena.bot;
  await cmd("execute at {bot} run kill @e[type=item,distance=..24]").catch(() => undefined);
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) {
    await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  }
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([item, n]) => inventoryCount(bot, item) >= n), "the kit", 8000);
  const held = bot.inventory.items().find((i) => i.name === hold);
  if (held) await bot.equip(held, "hand").catch(() => undefined);
}

async function fresh(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  // A hold the last rep left (the line's) is not this rep's.
  const st = stateOf(bot);
  st.onBoat = false;
  bot.physicsEnabled = true;
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
}

async function botAt(p: { x: number; y: number; z: number }, yaw = 0): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(p.x, p.y, p.z)) < 1, "the bot in place", 10000);
  await cmd("effect clear {bot} minecraft:slow_falling");
  airTrailOf(bot).length = 0;
}

// ---- the watch ---------------------------------------------------------------------------------------------------------

interface Watched {
  alive: boolean;
  lowest: number;
  /** Seconds with the physics off, in all and the longest stretch. */
  held: number;
  stuck: number;
  /** The longest stretch within 1 block of one spot after the first hold began, s. */
  still: number;
  /** Where the first hold began, and how far the bot got from it by the end. */
  heldAt: Vec3 | null;
  moved: number;
  physicsAtEnd: boolean;
  boats: number;
  lines: string[];
  boatLines: string[];
  program: string;
  seconds: number;
  at: Vec3;
}

/**
 * The reflexes on and `program` run (or none), `ms` long or until a death; with `again` the program is run once more 3 s
 * after each time it ends while the time lasts (the model's next turn). `cutAfter`: the program interrupted this long after
 * the bot first sits in a boat (the lake drill's cut, as free_head's).
 */
async function watch(label: string, ms: number, program: string | null, again: boolean, cutAfter?: number): Promise<Watched> {
  const bot = arena.bot;
  let lowest = bot.health;
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  const boatLines: string[] = [];
  const t0 = Date.now();
  const onBoat = (what: string): void => {
    boatLines.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${what}`);
  };
  bot.once("death", onDeath);
  bot.on("boat_water" as never, onBoat as never);
  const samples: string[] = [];
  const cursor = arena.body.events.cursor();
  let outcome = "none";
  let ended = program === null;
  let held = 0;
  let stuck = 0;
  let stretch = 0;
  let heldAt: Vec3 | null = null;
  let still = 0;
  let stillFrom: { t: number; p: Vec3 } | null = null;
  let seated: number | null = null;
  let cut = false;
  try {
    arena.body.reflexes.start();
    let runs = 0;
    const start = (): Promise<void> => {
      runs++;
      ended = false;
      return arena.body.runProgram(program!, { timeoutMs: Math.max(5000, ms - (Date.now() - t0)) }).then(
        (r) => {
          outcome = `${runs > 1 ? `run ${runs}: ` : ""}${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 300)}` : ""}`;
          ended = true;
        },
        (e: unknown) => {
          outcome = `threw: ${String(e)}`;
          ended = true;
        }
      );
    };
    let run: Promise<void> = program !== null ? start() : Promise.resolve();
    let nextAt = 0;
    let last = Date.now();
    while (Date.now() - t0 < ms && !died) {
      const now = Date.now();
      const dt = (now - last) / 1000;
      last = now;
      const p = bot.entity.position.clone();
      // 13f: the hold no boat call owns (no holder: boatDrop.ts strandedOnBoat's rule): with the boat back after the cut
      // (13f's boat_back), the next crossing by boat holds the bot on its top at the far bank while its own take-back runs,
      // which frees it (11o's "held 1.6 counts the second crossing's own short hold"); that one is the ride's, not the drill's.
      if (!bot.physicsEnabled && stateOf(bot).holders === 0) {
        held += dt;
        stretch += dt;
        stuck = Math.max(stuck, stretch);
        heldAt ??= p.clone();
      } else stretch = 0;
      if (heldAt) {
        if (!stillFrom || stillFrom.p.distanceTo(p) > 1) stillFrom = { t: now, p };
        still = Math.max(still, (now - stillFrom.t) / 1000);
      }
      const vehicle = (bot as unknown as { vehicle?: unknown }).vehicle;
      if (vehicle && seated === null) seated = now;
      if (cutAfter !== undefined && !cut && seated !== null && now - seated >= cutAfter) {
        cut = true;
        arena.body.interrupt("the drill's cut in the ride (as free_head's)");
      }
      if (again && ended && program !== null && ms - (now - t0) > 10000) {
        if (nextAt === 0) nextAt = now + 3000;
        else if (now >= nextAt) {
          nextAt = 0;
          run = start();
        }
      }
      lowest = Math.min(lowest, bot.health);
      if (LOG_DIR) {
        const r = arena.body.reflexes.reacting ?? "";
        samples.push(`${((now - t0) / 1000).toFixed(1)} ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} ${bot.entity.onGround ? "g" : "a"} phys:${bot.physicsEnabled ? 1 : 0} onBoat:${stateOf(bot).onBoat ? 1 : 0} veh:${vehicle ? 1 : 0} air:${bot.oxygenLevel} hp:${bot.health.toFixed(1)} ${r}`);
      }
      await sleep(100);
    }
    if (!ended) arena.body.interrupt("the drill's time is up");
    await Promise.race([run, sleep(8000)]);
  } finally {
    bot.removeListener("death", onDeath);
    bot.removeListener("boat_water" as never, onBoat as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 400)}`] : []));
  const at = bot.entity.position.clone();
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${label}.txt`), [`program ${outcome}`, ...lines, "", ...boatLines, "", ...samples].join("\n"));
  }
  const r1 = (n: number): number => Math.round(n * 10) / 10;
  return {
    alive: !died,
    lowest: died ? 0 : r1(lowest),
    held: r1(held),
    stuck: r1(stuck),
    still: r1(still),
    heldAt,
    moved: heldAt ? r1(heldAt.distanceTo(at)) : 0,
    physicsAtEnd: bot.physicsEnabled,
    boats: inventoryCount(bot, "oak_boat"),
    lines,
    boatLines,
    program: outcome,
    seconds: r1((Date.now() - t0) / 1000),
    at
  };
}

function freeHow(o: Watched): string {
  const top = o.lines.find((l) => l.startsWith("boat_top:"));
  if (top) return top.replace(/^boat_top: /, "").replace(/\s+/g, " ").slice(0, 200);
  if (!o.heldAt) return "never held";
  return o.physicsAtEnd ? "physics on (no boat_top line)" : "NOT free";
}

function report(t: TestContext, drill: string, rep: number, o: Watched, extra = ""): void {
  const p = o.at;
  const h = o.heldAt;
  t.diagnostic(
    `MEASURE ${drill} rep ${rep + 1}: ${o.alive ? "alive" : "DEAD"} held ${o.held} stuck ${o.stuck} still ${o.still} moved ${o.moved} free ${freeHow(o)} | lowest ${o.lowest} boats ${o.boats} heldAt ${h ? `(${h.x.toFixed(1)}, ${h.y.toFixed(2)}, ${h.z.toFixed(1)})` : "-"} at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}) after ${o.seconds} s${extra}`
  );
  t.diagnostic(`rep ${rep + 1}: program ${o.program}; ${o.lines.join(" | ") || "no reflex"} || boat: ${o.boatLines.join(" | ") || "none"}`);
}

// ---- the cave (z11b-s4) ------------------------------------------------------------------------------------------------

/** Where the run stood at 5221.6 s, out of the water on the cell it set (15849, 62, -1209), facing west (F3: yaw 88.8). */
const START = { x: 15849.6, y: 63, z: -1208.5 };
/** Over the place for the lay. */
const OVER = { x: 15862.5, z: -1211.5 };
/** The run's program at 5223.8 s (its turn 149), and again at its turn 151. */
const WALK = `const r=await mc.goTo({x:15887,z:-1209},{range:2,timeoutMs:60000});return {r,pos:mc.observe().position};`;

async function layCave(): Promise<void> {
  const bot = arena.bot;
  const site = beforeTheWalk(readSite(SITE));
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${OVER.x} ${site.kept.y1 + 30} ${OVER.z}`);
  await eventually(() => Math.hypot(bot.entity.position.x - OVER.x, bot.entity.position.z - OVER.z) < 1 && !!bot.blockAt(new Vec3(START.x, 62, START.z)), "the bot over the place, its chunks in", 30000);
  await sleep(1500);
  await laySite(ow, site);
  laid = true;
  for (const type of ["item", "oak_boat", "zombie", "skeleton", "creeper", "spider", "cave_spider", "drowned", "squid", "glow_squid", "axolotl", "bat", "enderman", "witch", "slime"]) {
    await ow(`kill @e[type=${type},x=${OVER.x},y=63,z=${OVER.z},distance=..48]`).catch(() => undefined);
  }
  await cmd("time set 6000");
}

// ---- the lake (not this place) -----------------------------------------------------------------------------------------

/** The lake's west end at its water's top cell: in the sky, away from the arena (8200, 200, 8200). */
const LAKE = { x: 8400, y: 150, z: 8400 };
const LAKE_LONG = 40;
/** Tries a rep at most until the cut leaves the bot held on the boat's top. */
const LAKE_TRIES = 3;

async function layLake(): Promise<void> {
  const bot = arena.bot;
  const { x, y, z } = LAKE;
  await ow(`forceload add ${x - 4} ${z - 8} ${x + LAKE_LONG + 4} ${z + 8}`);
  await ow(`kill @e[type=oak_boat,x=${x + 20},y=${y},z=${z},distance=..40]`).catch(() => undefined);
  // Stone round it, the water's top at y (6 deep, 9 wide), the banks level with the water's top (the feet at y + 1), open over.
  await ow(`fill ${x - 4} ${y - 7} ${z - 6} ${x + LAKE_LONG + 4} ${y} ${z + 6} minecraft:stone`);
  await ow(`fill ${x - 4} ${y + 1} ${z - 6} ${x + LAKE_LONG + 4} ${y + 6} ${z + 6} minecraft:air`);
  await ow(`fill ${x} ${y - 6} ${z - 4} ${x + LAKE_LONG} ${y} ${z + 4} minecraft:water`);
  await ow(`fill ${x - 5} ${y + 1} ${z - 7} ${x + LAKE_LONG + 5} ${y + 6} ${z - 7} minecraft:barrier`);
  await ow(`fill ${x - 5} ${y + 1} ${z + 7} ${x + LAKE_LONG + 5} ${y + 6} ${z + 7} minecraft:barrier`);
  await ow(`fill ${x - 5} ${y + 1} ${z - 7} ${x - 5} ${y + 6} ${z + 7} minecraft:barrier`);
  await ow(`fill ${x + LAKE_LONG + 5} ${y + 1} ${z - 7} ${x + LAKE_LONG + 5} ${y + 6} ${z + 7} minecraft:barrier`);
  await ow(`kill @e[type=item,x=${x + 20},y=${y},z=${z},distance=..40]`).catch(() => undefined);
  await cmd("time set 6000");
  await ow(`tp {bot} ${x - 1.5} ${y + 1} ${z + 0.5} -90 0`);
  await eventually(() => bot.blockAt(new Vec3(x + LAKE_LONG, y, z))?.name === "water" && bot.blockAt(new Vec3(x - 2, y, z))?.name === "stone", "the lake laid, its chunks in", 20000);
}

const ACROSS = `return await mc.goTo({x:${LAKE.x + LAKE_LONG + 2},y:${LAKE.y + 1},z:${LAKE.z}},{range:1,timeoutMs:60000});`;

describe("11o: held on a boat's top (z11b-s4)", () => {
  test("cave (z11b-s4, 5223.8 s): the run's place, kit and walk: the body free again after the boat, alive", { skip: !want("cave") }, async (t) => {
    const outcomes: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await fresh();
      await layCave();
      await kit(RUN_KIT);
      await botAt(START, 88.8);
      await sleep(1500);
      const o = await watch(`cave-${rep + 1}`, 90000, WALK, true);
      report(t, "cave", rep, o, ` to the walk's goal ${Math.round(Math.hypot(o.at.x - 15887, o.at.z + 1209))}`);
      outcomes.push(o);
    }
    for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.ok(o.physicsAtEnd, `the physics on at the end: ${o.lines.join(" | ")}`);
      assert.ok(o.stuck < 15, `held at most 15 s: ${o.stuck} s; ${o.lines.join(" | ")}`);
    }
  });

  test("lake (not this place): goTo across by boat, cut 2.5 s into the ride, then again: off the boat's top, alive", { skip: !want("lake") }, async (t) => {
    const outcomes: Watched[] = [];
    // The cut leaves the bot held on the boat's top when the client reads the server's dismount as onto it (the teleport
    // within 0.4 s of the passengers' packet, getOutOnWater); else it reads "onto the land" and holds nothing (2 of 4 on the
    // line, 1 of 4 on the fix in the A/B, 2 of 2 in a later run): such a try holds nothing to free, and the rep is tried
    // again, up to LAKE_TRIES times.
    for (let rep = 0; rep < REPS; rep++) {
      let o: Watched | null = null;
      for (let attempt = 1; attempt <= LAKE_TRIES && (!o || o.heldAt === null); attempt++) {
        await fresh();
        await layLake();
        await kit([["oak_boat", 1], ["iron_sword", 1], ["cobblestone", 32], ["cooked_porkchop", 8]], "iron_sword");
        await sleep(1000);
        o = await watch(`lake-${rep + 1}-${attempt}`, 40000, ACROSS, true, 2500);
        report(t, "lake", rep, o, `${o.at.x >= LAKE.x + LAKE_LONG ? " across" : " NOT across"} (try ${attempt})`);
      }
      outcomes.push(o!);
    }
    assert.ok(outcomes.some((o) => o.heldAt !== null), "no rep left the bot held on the boat's top: the drill tested nothing");
    for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.ok(o.physicsAtEnd, `the physics on at the end: ${o.lines.join(" | ")}`);
      if (o.heldAt === null) continue;
      assert.ok(o.stuck < 10, `held at most 10 s: ${o.stuck} s`);
      assert.ok(o.at.y < o.heldAt.y - 0.2 || o.moved >= 1, `off the boat's top: at ${o.at}, held at ${o.heldAt}`);
    }
  });
});
