// Server test of round head2 (docs/phases/head2.md): tobycm5's run 10 (vb-tobycm5-10-toby, 2026-12-14, the code a555372c, vanilla
// perception), stuck from 52.3 min to its end at 126.5 min. The model's mc.goTo to an oak at (-326, 33) took the carried spruce boat
// across 25 blocks of water (boatWater.ts rowTo) and landed against a bank whose top hangs one block over the water: a grass block
// at (-325, 64, 22), air under it at y 63, water at y 62. The server set the bot on the boat's top at (-324.3, 63.1, 22.3) (no land
// beside it at the boat's level), its eyes 1.62 over it in the grass: one in_wall hurt, then the server had the player crawling
// (its pose 3 in the recording, no hurt after it). free_head cut the walk (the ride's take-back with it: the bot held on the boat's
// top, the physics off) and dug the grass: the dig's start went out, and its end never did, since dig1's watch counted a dig from
// its first physics tick on and a held body has none. The reaction ended at its limit of 8 s and began again at the next tick,
// 555 times; boat_top, the hold's way out, comes after free_head; every program of the model's was cut at once.
// The place: the fixture head2-tobycm5-10-bank (the bank, the water the boat crossed and the hill behind it), read from the run's
// recording 5 s before the landing (replaySite.ts), laid at its own coordinates. The run's kit and its walk from the water's edge
// where the walk stopped for the boat, again 3 s after each time it ends (the model's next turn), the reflexes on.
//   - line (digWatchKnobs.stillStart and headTopKnobs.boatTopNext off: a555372c): held on the boat's top to the drill's end,
//     free_head again and again;
//   - top (stillStart off, boatTopNext on: the second rule alone): the first free_head ends at its limit, boat_top next;
//   - fix (both on): free_head digs the grass, boat_top breaks the boat, the walk goes on.
// HEAD2_REPS (default 2), HEAD2_CASES (a comma list of line, top, fix; all by default), HEAD2_LOG (a directory for each rep's
// samples).
// Each rep's line "MEASURE <line|fix> rep <n>: alive|DEAD held <s physics off> stuck <s, the longest hold> free_heads <begun>
// moved <from the hold's spot> free <how>" is the A/B's row.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { stateOf } from "./boatDrop";
import { digWatchKnobs, digWatchReport } from "./digWatch";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { headInWall, headTopKnobs } from "./suffocation";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const REPS = Number(process.env.HEAD2_REPS ?? 2);
const ONLY = (process.env.HEAD2_CASES ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const LOG_DIR = process.env.HEAD2_LOG ?? "";
const SITE = readSite("head2-tobycm5-10-bank");

/** The water's edge where the run's walk stopped for the boat (its boat_water line at 52.19 min). */
const START = { x: -298.9, y: 63, z: 16.9 };
/** The grass block the head was in, and the boat's place under it. */
const GRASS = new Vec3(-325, 64, 22);
/** The run's walk (its turn 39: to the nearest oak's leaves, range 3). */
const WALK = `return await mc.goTo({x:-326,y:77,z:33},{range:3,timeoutMs:90000});`;
/** The run's inventory at 52.3 min (its observation), the worn armour and the shield in the off hand apart; the boat still carried. */
const RUN_KIT: Array<[string, number]> = [
  ["cobblestone", 191], ["cooked_porkchop", 9], ["gravel", 7], ["cooked_beef", 6], ["cooked_rabbit", 6], ["stick", 5], ["iron_ingot", 4], ["raw_copper", 3],
  ["shield", 2], ["spruce_door", 3], ["spruce_log", 3], ["spruce_planks", 3], ["beef", 2], ["bone", 2], ["flint", 2], ["rabbit", 2], ["arrow", 1],
  ["cooked_mutton", 1], ["crafting_table", 1], ["feather", 1], ["furnace", 1], ["iron_pickaxe", 1], ["rabbit_hide", 1], ["stone_axe", 1], ["stone_sword", 1],
  ["white_wool", 1], ["spruce_boat", 1]
];

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let laid = false;
const stillWas = digWatchKnobs.stillStart;
const topWas = headTopKnobs.boatTopNext;

before(async () => {
  arena = await openArena("Head2Bot");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  digWatchKnobs.stillStart = stillWas;
  headTopKnobs.boatTopNext = topWas;
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena?.bot && !arena.bot.physicsEnabled) arena.bot.physicsEnabled = true;
  if (arena) setPerception(arena.bot, OPEN);
  await cmd("time set day").catch(() => undefined);
  if (laid) await unloadSite(ow, SITE).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function kit(): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) {
    await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  }
  for (const [item, n] of RUN_KIT) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => RUN_KIT.every(([item, n]) => inventoryCount(bot, item) >= n), "the kit", 8000);
  const held = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (held) await bot.equip(held, "hand").catch(() => undefined);
}

async function fresh(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  // A hold the last rep left (the line's) is not this rep's.
  stateOf(bot).onBoat = false;
  bot.physicsEnabled = true;
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
}

async function lay(): Promise<void> {
  const bot = arena.bot;
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${GRASS.x + 0.5} ${SITE.kept.y1 + 30} ${GRASS.z + 0.5}`);
  await eventually(() => Math.hypot(bot.entity.position.x - GRASS.x, bot.entity.position.z - GRASS.z) < 2 && !!bot.blockAt(new Vec3(START.x, 62, START.z)), "the bot over the place, its chunks in", 30000);
  await sleep(1500);
  await laySite(ow, SITE);
  laid = true;
  for (const type of ["item", "spruce_boat", "oak_boat", "zombie", "skeleton", "creeper", "spider", "drowned", "squid", "glow_squid", "salmon", "cod", "enderman", "witch", "slime"]) {
    await ow(`kill @e[type=${type},x=${GRASS.x},y=63,z=${GRASS.z},distance=..64]`).catch(() => undefined);
  }
  await cmd("time set 1000");
  await ow(`tp {bot} ${START.x} ${START.y} ${START.z} 100 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(START.x, START.y, START.z)) < 1 && bot.blockAt(GRASS)?.name === "grass_block", "the bot at the water's edge, the bank laid", 15000);
  await cmd("effect clear {bot} minecraft:slow_falling");
}

interface Watched {
  alive: boolean;
  lowest: number;
  /** Seconds with the physics off and no boat call under way, in all and the longest stretch. */
  held: number;
  stuck: number;
  heldAt: Vec3 | null;
  /** What the head was in when the hold began (the body's own reading). */
  headAt: string | null;
  moved: number;
  physicsAtEnd: boolean;
  freeHeads: number;
  /** The digs the clock began in the rep (digWatch.ts stillBegun). */
  still: number;
  grassLeft: boolean;
  lines: string[];
  boatLines: string[];
  program: string;
  seconds: number;
  at: Vec3;
}

/** The reflexes on and the walk run, again 3 s after each time it ends, `ms` long or until a death. */
async function watch(label: string, ms: number): Promise<Watched> {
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
  let freeHeads = 0;
  const onReaction = (r: { name: string }): void => {
    if (r.name === "free_head") freeHeads++;
  };
  bot.once("death", onDeath);
  bot.on("boat_water" as never, onBoat as never);
  bot.on("reaction_start" as never, onReaction as never);
  const stillBefore = digWatchReport(bot).still;
  const samples: string[] = [];
  const cursor = arena.body.events.cursor();
  let outcome = "none";
  let ended = false;
  let held = 0;
  let stuck = 0;
  let stretch = 0;
  let heldAt: Vec3 | null = null;
  let headAt: string | null = null;
  try {
    arena.body.reflexes.start();
    let runs = 0;
    const start = (): Promise<void> => {
      runs++;
      ended = false;
      return arena.body.runProgram(WALK, { timeoutMs: Math.max(5000, ms - (Date.now() - t0)) }).then(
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
    let run = start();
    let nextAt = 0;
    let last = Date.now();
    while (Date.now() - t0 < ms && !died) {
      const now = Date.now();
      const dt = (now - last) / 1000;
      last = now;
      const p = bot.entity.position.clone();
      if (!bot.physicsEnabled && stateOf(bot).holders === 0) {
        held += dt;
        stretch += dt;
        stuck = Math.max(stuck, stretch);
        heldAt ??= p.clone();
        headAt ??= headInWall(bot);
      } else stretch = 0;
      if (ended && ms - (now - t0) > 10000) {
        if (nextAt === 0) nextAt = now + 3000;
        else if (now >= nextAt) {
          nextAt = 0;
          run = start();
        }
      }
      lowest = Math.min(lowest, bot.health);
      if (LOG_DIR) {
        const r = arena.body.reflexes.reacting ?? "";
        samples.push(`${((now - t0) / 1000).toFixed(1)} ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} ${bot.entity.onGround ? "g" : "a"} phys:${bot.physicsEnabled ? 1 : 0} onBoat:${stateOf(bot).onBoat ? 1 : 0} hp:${bot.health.toFixed(1)} grass:${bot.blockAt(GRASS)?.name ?? "?"} ${r}`);
      }
      await sleep(100);
    }
    if (!ended) arena.body.interrupt("the drill's time is up");
    await Promise.race([run, sleep(8000)]);
  } finally {
    bot.removeListener("death", onDeath);
    bot.removeListener("boat_water" as never, onBoat as never);
    bot.removeListener("reaction_start" as never, onReaction as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 300)}`] : []));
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
    heldAt,
    headAt,
    moved: heldAt ? r1(heldAt.distanceTo(at)) : 0,
    physicsAtEnd: bot.physicsEnabled,
    freeHeads,
    still: digWatchReport(bot).still - stillBefore,
    grassLeft: bot.blockAt(GRASS)?.name === "grass_block",
    lines,
    boatLines,
    program: outcome,
    seconds: r1((Date.now() - t0) / 1000),
    at
  };
}

function freeHow(o: Watched): string {
  if (!o.heldAt) return "never held";
  const head = o.lines.find((l) => l.startsWith("free_head:") && /dug|stepped out/.test(l));
  const top = o.lines.find((l) => l.startsWith("boat_top:"));
  if (!o.physicsAtEnd) return "NOT free";
  return [head ? head.replace(/^free_head: /, "").replace(/; now at.*/, "") : null, top ? top.replace(/^boat_top: .*?; /, "").replace(/; now at.*/, "") : null].filter(Boolean).join(", then ") || "physics on (no line)";
}

function report(t: TestContext, drill: string, rep: number, o: Watched): void {
  const p = o.at;
  const h = o.heldAt;
  t.diagnostic(
    `MEASURE ${drill} rep ${rep + 1}: ${o.alive ? "alive" : "DEAD"} held ${o.held} stuck ${o.stuck} free_heads ${o.freeHeads} moved ${o.moved} free ${freeHow(o)} | lowest ${o.lowest} digs by the clock ${o.still} grass ${o.grassLeft ? "there" : "dug"} heldAt ${h ? `(${h.x.toFixed(1)}, ${h.y.toFixed(2)}, ${h.z.toFixed(1)})` : "-"} ${o.headAt ?? "the head free"} at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}) after ${o.seconds} s`
  );
  t.diagnostic(`rep ${rep + 1}: program ${o.program}; ${o.lines.join(" | ").slice(0, 1500) || "no reflex"} || boat: ${o.boatLines.join(" | ") || "none"}`);
}

async function rep(label: string, ms: number, knobs: { stillStart: boolean; boatTopNext: boolean }): Promise<Watched> {
  await fresh();
  await lay();
  await kit();
  await sleep(1000);
  digWatchKnobs.stillStart = knobs.stillStart;
  headTopKnobs.boatTopNext = knobs.boatTopNext;
  try {
    return await watch(label, ms);
  } finally {
    digWatchKnobs.stillStart = stillWas;
    headTopKnobs.boatTopNext = topWas;
  }
}

describe("head2: the head in a bank's overhang on a boat's top (tobycm5 run 10)", () => {
  test("line (a555372c): held on the boat's top to the end, free_head again and again", { skip: !want("line") }, async (t) => {
    const outcomes: Watched[] = [];
    for (let r = 0; r < REPS; r++) {
      const o = await rep(`line-${r + 1}`, 45000, { stillStart: false, boatTopNext: false });
      report(t, "line", r, o);
      outcomes.push(o);
    }
    for (const o of outcomes) {
      assert.ok(o.heldAt, `the run's landing: held on the boat's top; ${o.boatLines.join(" | ")}`);
      assert.match(o.headAt ?? "", /head in grass_block at \(-325, 64, 22\)/, "the head in the bank's grass");
      assert.equal(o.physicsAtEnd, false, `the line: the physics off at the end; ${o.lines.join(" | ").slice(0, 800)}`);
      assert.ok(o.grassLeft, "the line: the grass never dug");
      assert.ok(o.freeHeads >= 3, `the line: free_head again and again: ${o.freeHeads}`);
    }
  });

  test("top (the dig's fix off): the first free_head ends at its limit, boat_top next, the walk goes on", { skip: !want("top") }, async (t) => {
    const outcomes: Watched[] = [];
    for (let r = 0; r < REPS; r++) {
      const o = await rep(`top-${r + 1}`, 60000, { stillStart: false, boatTopNext: true });
      report(t, "top", r, o);
      outcomes.push(o);
    }
    for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ").slice(0, 800)}`);
      assert.ok(o.heldAt, `the run's landing: held on the boat's top; ${o.boatLines.join(" | ")}`);
      assert.match(o.headAt ?? "", /head in grass_block at \(-325, 64, 22\)/, "the head in the bank's grass");
      assert.ok(o.physicsAtEnd, `the physics on at the end: ${o.lines.join(" | ").slice(0, 800)}`);
      assert.ok(o.lines.some((l) => l.startsWith("boat_top:")), `boat_top freed it: ${o.lines.join(" | ").slice(0, 800)}`);
      assert.ok(o.stuck < 20, `held at most 20 s (one free_head's limit, then the boat's hits): ${o.stuck} s`);
      assert.ok(o.moved > 3, `moved on from the hold's spot: ${o.moved}`);
    }
  });

  test("fix: free_head digs the grass, boat_top breaks the boat, the walk goes on", { skip: !want("fix") }, async (t) => {
    const outcomes: Watched[] = [];
    for (let r = 0; r < REPS; r++) {
      const o = await rep(`fix-${r + 1}`, 60000, { stillStart: true, boatTopNext: true });
      report(t, "fix", r, o);
      outcomes.push(o);
    }
    for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ").slice(0, 800)}`);
      assert.ok(o.heldAt, `the run's landing: held on the boat's top; ${o.boatLines.join(" | ")}`);
      assert.match(o.headAt ?? "", /head in grass_block at \(-325, 64, 22\)/, "the head in the bank's grass");
      assert.ok(o.physicsAtEnd, `the physics on at the end: ${o.lines.join(" | ").slice(0, 800)}`);
      assert.ok(o.stuck < 15, `held at most 15 s: ${o.stuck} s; ${o.lines.join(" | ").slice(0, 800)}`);
      assert.ok(!o.grassLeft, "the grass at the head dug");
      assert.ok(o.still >= 1, "a dig begun by the clock");
      assert.ok(o.moved > 3, `moved on from the hold's spot: ${o.moved}`);
    }
  });
});
