// Round 8u on the server: the death of z5a-s1 (2026-11-23, the line 6f4ef81, server 1, 24.75 min, "EvalBot was shot by
// Skeleton" at (8953, 39, 5092)), bare (no armour, a stone sword), by day. At 23.01, from its own pocket at (8908.5, 50,
// 5126.3) on the west wall of a noise cavern with a mineshaft through it, the model's program
//   const p={x:8913,y:29,z:5117}; log('ore block',mc.blockAt(p)); const r=await mc.mine(p); ...
// walked to the iron ore on the cavern's floor as the pathfinder planned it: a stair dug west and down through the wall
// (23.01 to 23.26), into the cavern and on down to the mineshaft's floor at y 41 (23.37), a skeleton 3 off: shot, a spider,
// a creeper, more skeletons, flights through the cavern, a creeper's blast, dead 76 s later. Its first visit (12.86) was the
// model's mc.goTo({x:8913,y:29,z:5117},{range:3}) from the floor block its digDown had laid over the cavern.
//
// The place is the fixture 8u-z5a-cavern (testing/cavern8u.ts), laid in place (every pool server runs the seed), the
// fatal walk's stair set back to stone (the pocket was closed then). The run's kit at 23.01 (its inventory and "Tool wear"),
// vanilla perception, health and food 20, easy, the run's time (day). Each case laid afresh. The owner's second word
// (2026-11-23): "he must not go into caves without food or without gear, also not by goTo or mine": the rule holds for a
// bot with no food as for a bare one. Cases (CAVE8U names them, a comma list; default all eight):
//  1. "mine": the bot in its pocket, the mobs of the run's view at 23.38 and 23.58 where they were (a skeleton with a bow
//     and a spider in the mineshaft's west end, a creeper below), the reflexes on, the run's own program; then 15 s more
//     with the reflexes on. Asserted: the bot never stood in a cell of the cavern (the place as it was), the call refused
//     (missing_kit, the cave named), unhurt. The line: the walk into the cavern.
//  2. "ledge": the first visit: the bot on the floor block over the cavern (8919.5, 52, 5124.5), the model's goTo with
//     range 3; no mobs (strays killed). Asserted: refused (missing_kit, "ends in the open cave you are in"), the bot still
//     on its ledge. The line: down into the cavern.
//  3. "armour": case 1's program with an iron chestplate and iron boots (8 points) and the run's food (3 raw chicken), no
//     mobs: since 9d (caves only in full gear) refused (missing_kit, "out of full gear: 8 of 18"), never in the cavern;
//     before it the walk into the cavern to the ore.
//  3a. "full" (9d): the same in full gear (an iron chestplate, leggings and boots and a shield): the walk into the cavern
//     to the ore, as 8u's "armour" was.
//  3b. "nofood": full gear (since 9d; 8 points before) with no food carried: refused (missing_kit, "without food"),
//     never in the cavern.
//  4. "own": bare, an iron ore set in the rock 7 west of the pocket, mc.mine of it: the pathfinder's own tunnel, as the line
//     (mined; never in the cavern).
//  5. "out": bare, on the mineshaft's floor where the skeleton shot it (8902.5, 41, 5124.5), mc.goTo back to the pocket:
//     a way out of a cave, as the line (no refusal, at the pocket).
//  6. "z5c": the second place (testing/cavern8u.ts: z5c-s3, no food all the run): the bot at the foot of its stair in the
//     cave at 22.50, an iron chestplate and iron boots (8 points) and a shield, no food, the model's loop over the iron in
//     sight (turn 45). Asserted: the ores in the cave not walked to (missing_kit "without food", the loop's "skip"), the
//     bot within 4 of where it stood. The line: 27 east through the cave to them.
//  7. "z5cfood": the same with 8 cooked beef, in full gear since 9d (the iron leggings added): the walk to them.
//  7b. "z5cpart" (9d): 8 cooked beef and 13 points (the run's chestplate, boots and shield): refused since 9d (the line
//     walked to them).
// CAVE8U_LOG a file for the track.
// Run with: npx tsx tools/coordinator/lockrun.ts 3 "8u cavern" --limit 40 -- npx tsx --test --test-concurrency=1 src/body/bareCave8u.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { caveCellTest } from "./bareCave";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { forgetCave, forgetCaveCues } from "./caves";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { openArena, type Arena } from "./testing/arena";
import { LEDGE, MOBS, ORE, POCKET, SITE, STAIR, Z5C_ORES, Z5C_PROGRAM, Z5C_SITE, Z5C_SPOT, cavernLookup } from "./testing/cavern8u";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { airTrailOf } from "./airPocket";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.CAVE8U ?? "mine,ledge,armour,full,nofood,own,out,z5c,z5cfood,z5cpart").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const LOG = process.env.CAVE8U_LOG ?? "";
const TAG = "u8";
/** The ore case 4 sets in the rock west of the pocket (stone round it; the pathfinder's tunnel from the pocket). */
const OWN_ORE = { x: 8901, y: 51, z: 5126 };
/** The mineshaft's floor where the skeleton shot it (23.38: "Position (8901.5, 41, 5124.5)"). */
const SHAFT = { x: 8902.5, y: 41, z: 5124.5 };

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (v: number): number => Math.round(v * 10) / 10;
/** The cavern's cells as the place was at 23.01 (the fixture with the stair set back): what "in the cave" means here. */
const inCavern = caveCellTest(cavernLookup());
const cellOf = (p: { x: number; y: number; z: number }): [number, number, number] => [Math.floor(p.x), Math.floor(p.y + 0.05), Math.floor(p.z)];

before(async () => {
  arena = await openArena("Cavern8u");
  setPerception(arena.bot, VANILLA);
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await killAbout().catch(() => undefined);
  await unloadSite(ow, readSite(SITE)).catch(() => undefined);
  await unloadSite(ow, readSite(Z5C_SITE)).catch(() => undefined);
  await cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await sleep(300);
});

/** Where the case is: the first place's pocket, or the second place's spot. */
let here: { x: number; y: number; z: number } = POCKET;

async function killAbout(): Promise<void> {
  await ow(`kill @e[type=!minecraft:player,x=${here.x},y=${here.y},z=${here.z},distance=..64]`).catch(() => undefined);
}

/** The hostiles of the world's own dark cave (not the test's, tagged) killed: the cases without mobs. */
async function killStrays(): Promise<void> {
  await ow(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:experience_orb,tag=!${TAG},x=${here.x},y=${here.y},z=${here.z},distance=..64]`).catch(() => undefined);
}

/** The place laid afresh (the bot over it meanwhile, falling slowly), the fatal walk's stair set back, nothing about. */
let chunksIn = false;
async function layPlace(): Promise<void> {
  const bot = arena.bot;
  here = POCKET;
  await cmd("effect give {bot} minecraft:slow_falling 120 0 true");
  await cmd("effect give {bot} minecraft:resistance 120 4 true");
  await ow(`tp {bot} ${POCKET.x} 140 ${POCKET.z}`);
  await eventually(() => Math.hypot(bot.entity.position.x - POCKET.x, bot.entity.position.z - POCKET.z) < 1 && bot.entity.position.y > 100 && !!bot.blockAt(new Vec3(POCKET.x, 40, POCKET.z + 12)), "the bot over the place, its chunks in", 30000);
  if (!chunksIn) await sleep(1500);
  chunksIn = true;
  await killAbout();
  await laySite(ow, readSite(SITE));
  for (const [x, y, z] of STAIR) await ow(`setblock ${x} ${y} ${z} minecraft:stone`);
  await killAbout();
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  forgetCave(bot);
  forgetCaveCues(bot);
}

/** The second place laid afresh (z5c-s3's cave), the ores of turn 45 set back, nothing about. */
async function layZ5c(): Promise<void> {
  const bot = arena.bot;
  here = Z5C_SPOT;
  await cmd("effect give {bot} minecraft:slow_falling 120 0 true");
  await cmd("effect give {bot} minecraft:resistance 120 4 true");
  await ow(`tp {bot} ${Z5C_SPOT.x} 140 ${Z5C_SPOT.z}`);
  await eventually(() => Math.hypot(bot.entity.position.x - Z5C_SPOT.x, bot.entity.position.z - Z5C_SPOT.z) < 1 && bot.entity.position.y > 100 && !!bot.blockAt(new Vec3(Z5C_SPOT.x + 20, 20, Z5C_SPOT.z)), "the bot over the second place, its chunks in", 30000);
  await sleep(1500);
  await killAbout();
  await laySite(ow, readSite(Z5C_SITE));
  for (const [x, y, z] of Z5C_ORES) await ow(`setblock ${x} ${y} ${z} minecraft:iron_ore`);
  await killAbout();
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  forgetCave(bot);
  forgetCaveCues(bot);
}

function worn(item: string, left: number, max: number): string {
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - left)}]`;
}

/**
 * The run's kit at 23.01 (its inventory and "Tool wear" at 22.94), the held stone pickaxe first; `armour`: an iron
 * chestplate and iron boots ("part", 8 points), with the iron leggings and a shield in the off hand ("full", 18: 9d's
 * full gear); `food` false: without its 3 raw chicken (no edible item).
 */
async function kit(armour: false | "part" | "full" = false, food = true): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "an empty inventory", 8000);
  if (armour) {
    await cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
    await cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  }
  if (armour === "full") {
    await cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
    await cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  }
  for (const [item, left, max] of [["stone_pickaxe", 69, 131], ["stone_pickaxe", 129, 131], ["stone_pickaxe", 19, 131], ["stone_sword", 100, 131], ["wooden_pickaxe", 30, 59]] as Array<[string, number, number]>) {
    await cmd(`give {bot} ${worn(item, left, max)}`);
  }
  for (const [item, n] of [["cobblestone", 60], ["andesite", 26], ["oak_planks", 18], ["raw_copper", 10], ["iron_chain", 7], ["feather", 6], ...(food ? [["chicken", 3]] : []), ["stick", 3], ["raw_iron", 3], ["arrow", 1], ["bone", 1], ["crafting_table", 1], ["furnace", 1], ["rail", 1], ["string", 1], ["white_bed", 1]] as Array<[string, number]>) {
    await cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => inventoryCount(bot, "cobblestone") === 60 && inventoryCount(bot, "stone_pickaxe") === 3 && (!armour || bot.inventory.slots[6]?.name === "iron_chestplate") && (armour !== "full" || (bot.inventory.slots[7]?.name === "iron_leggings" && bot.inventory.slots[45]?.name === "shield")), "the kit on", 10000);
  forgetCaution(bot);
}

/**
 * z5c-s3's kit at 22.50 (its inventory then) with iron boots besides its chestplate (8 points: not bare, the food alone
 * missing before 9d) and the shield in the off hand; `food`: 8 cooked beef; `legs` (9d): the iron leggings too (full gear).
 */
async function kitZ5c(food: boolean, legs = false): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "an empty inventory", 8000);
  await cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  if (legs) await cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  for (const [item, n] of [["iron_pickaxe", 1], ["stone_sword", 1], ["stone_pickaxe", 2], ["wooden_pickaxe", 1], ["cobblestone", 119], ["diorite", 35], ["andesite", 26], ["granite", 14], ["iron_ingot", 2], ["oak_log", 3], ["oak_door", 3], ["crafting_table", 1], ["furnace", 1], ["stick", 1], ...(food ? [["cooked_beef", 8]] : [])] as Array<[string, number]>) {
    await cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => inventoryCount(bot, "cobblestone") === 119 && bot.inventory.slots[6]?.name === "iron_chestplate" && bot.inventory.slots[45]?.name === "shield" && (!food || inventoryCount(bot, "cooked_beef") === 8), "the kit on", 10000);
  forgetCaution(bot);
}

async function placeBot(at: { x: number; y: number; z: number }, ready: () => boolean = () => arena.bot.blockAt(new Vec3(STAIR[0][0], STAIR[0][1], STAIR[0][2]))?.name === "stone" && arena.bot.blockAt(new Vec3(ORE.x, ORE.y, ORE.z))?.name === "iron_ore"): Promise<void> {
  const bot = arena.bot;
  await cmd("effect clear {bot}");
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} 135 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 0.5 && bot.entity.onGround, "the bot at its place", 10000);
  await eventually(ready, "the place at the client", 10000);
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 5000);
  await cmd("effect clear {bot}");
  const equip = bot.inventory.items().find((i) => i.name === "stone_pickaxe" && (i as unknown as { durabilityUsed?: number }).durabilityUsed === 62);
  if (equip) await bot.equip(equip, "hand").catch(() => undefined);
  airTrailOf(bot).length = 0;
  await sleep(800);
}

async function summonMobs(): Promise<void> {
  for (const m of MOBS) {
    const extra = m.type === "skeleton" ? `,equipment:{mainhand:{id:"minecraft:bow",count:1}}` : "";
    const out = await summonArmed(ow, `summon minecraft:${m.type} ${m.x} ${m.y} ${m.z} {PersistenceRequired:1b,Tags:["${TAG}"]${extra}}`);
    assert.match(out, /Summoned/, out);
  }
}

interface Outcome {
  status: string;
  code: string;
  message: string;
  logs: string[];
  /** The first time and place the bot stood in a cell of the cavern (the first place), or null. */
  entered: { s: number; at: string } | null;
  /** The farthest the bot got from where it began, across. */
  far: number;
  lowest: number;
  alive: boolean;
  end: { x: number; y: number; z: number };
  hurts: string[];
  reactions: string[];
  lines: string[];
  track: string[];
  seconds: number;
}

/**
 * The program as the model's, the reflexes on (`reflexes`), then `afterMs` more with them on; every 100 ms the bot's cell
 * read against the cavern as it was; `strays`: the world's own mobs killed every 2 s.
 */
async function play(code: string, opts: { reflexes: boolean; afterMs: number; strays: boolean; label: string }): Promise<Outcome> {
  const bot = arena.bot;
  const t0 = Date.now();
  const secs = (): number => (Date.now() - t0) / 1000;
  let entered: Outcome["entered"] = null;
  const from = bot.entity.position.clone();
  let far = 0;
  let lowest = bot.health;
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  const hurts: string[] = [];
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const d = data as { damage: string; cause: { name?: string } | null; health: number[] };
    hurts.push(`${secs().toFixed(1)}s ${d.cause?.name ?? d.damage} ${r1(d.health[0])}->${r1(d.health[1])}`);
  });
  const reactions: string[] = [];
  const onStart = (data: { name: string; why: string }): void => {
    reactions.push(`${secs().toFixed(1)}s ${data.name}: ${data.why.slice(0, 160)}`);
  };
  const lines: string[] = [];
  const onLine = (l: unknown): void => {
    lines.push(`${secs().toFixed(1)}s ${String(l).slice(0, 300)}`);
  };
  const track: string[] = [];
  let lastTrack = 0;
  let lastStrays = 0;
  let running = true;
  const sampler = (async () => {
    while (running) {
      const p = bot.entity.position;
      lowest = Math.min(lowest, bot.health);
      far = Math.max(far, Math.hypot(p.x - from.x, p.z - from.z));
      if (!entered && inCavern(...cellOf(p))) entered = { s: r1(secs()), at: `(${r1(p.x)}, ${r1(p.y)}, ${r1(p.z)})` };
      if (Date.now() - lastTrack >= 1000 && track.length < 200) {
        lastTrack = Date.now();
        track.push(`${secs().toFixed(1)}s (${r1(p.x)},${r1(p.y)},${r1(p.z)}) h${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"}${inCavern(...cellOf(p)) ? " CAVE" : ""}`);
      }
      if (opts.strays && Date.now() - lastStrays >= 2000) {
        lastStrays = Date.now();
        await killStrays();
      }
      await sleep(100);
    }
  })();
  bot.once("death", onDeath);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("cave_explore" as never, onLine as never);
  let out: Awaited<ReturnType<Arena["body"]["runProgram"]>> | null = null;
  try {
    if (opts.reflexes) arena.body.reflexes.start();
    out = await arena.body.runProgram(code, { timeoutMs: 150000 });
    const until = Date.now() + opts.afterMs;
    while (Date.now() < until && !died) await sleep(100);
  } finally {
    running = false;
    await sampler;
    bot.removeListener("death", onDeath);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("cave_explore" as never, onLine as never);
    stopHits(bot);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const p = bot.entity.position;
  const o: Outcome = {
    status: out?.status ?? "none",
    code: out?.error?.code ?? "",
    message: out?.error?.message ?? "",
    logs: out?.logs ?? [],
    entered,
    far: r1(far),
    lowest: died ? 0 : r1(lowest),
    alive: !died,
    end: { x: r1(p.x), y: r1(p.y), z: r1(p.z) },
    hurts,
    reactions,
    lines,
    track,
    seconds: r1(secs())
  };
  if (LOG) fs.appendFileSync(LOG, `\n==== ${opts.label} ====\n${JSON.stringify({ ...o, track: undefined }, null, 1)}\n-- track\n${track.join("\n")}\n`);
  return o;
}

function report(t: { diagnostic(s: string): void }, label: string, o: Outcome): void {
  t.diagnostic(`${label}: ${o.status}${o.code ? ` ${o.code}` : ""} after ${o.seconds} s; ${o.alive ? `alive, lowest ${o.lowest}` : "DEAD"}; entered the cavern: ${o.entered ? `${o.entered.s} s at ${o.entered.at}` : "never"}; at most ${o.far} across from its start; ends at (${o.end.x}, ${o.end.y}, ${o.end.z})`);
  if (o.message) t.diagnostic(`${label} error: ${o.message.slice(0, 700)}`);
  t.diagnostic(`${label} logs: ${o.logs.map((l) => l.slice(0, 300)).join(" | ") || "none"}`);
  t.diagnostic(`${label} reactions: ${o.reactions.join(" | ") || "none"}`);
  t.diagnostic(`${label} lines: ${o.lines.join(" | ") || "none"}`);
  t.diagnostic(`${label} hurts: ${o.hurts.join("; ") || "none"}`);
  t.diagnostic(`${label} track: ${o.track.join("; ")}`);
}

/** The run's program of 23.01 (turn 81), as the model wrote it. */
const RUN_MINE = "const p={x:8913,y:29,z:5117}; log('ore block',mc.blockAt(p)); const r=await mc.mine(p); log('mine',r); return {inv:mc.inventory(),pos:mc.observe().position,near:mc.nearbyEntities({maxDistance:16}).map(e=>[e.name,e.distance])};";
/** The run's program of 12.86 (turn 36). */
const RUN_GOTO = 'await mc.goTo({x:8913,y:29,z:5117},{range:3,timeoutMs:90000});\nreturn {position:mc.observe().position,iron:mc.findBlocks("*iron_ore",{maxDistance:24,count:20}),mobs:mc.nearbyEntities({maxDistance:32,kind:"hostile"})};';

describe("8u: z5a-s1's walk into the cavern, bare", { timeout: 1_800_000 }, () => {
  test("mine: the run's mc.mine of the ore on the cavern's floor from its pocket, the run's mobs, the reflexes on: refused, never in the cavern", { skip: !want("mine") }, async (t) => {
    await layPlace();
    await ow("time set 4570");
    await kit();
    await placeBot(POCKET);
    await summonMobs();
    const o = await play(RUN_MINE, { reflexes: true, afterMs: 15000, strays: false, label: "mine" });
    report(t, "mine", o);
    assert.equal(o.entered, null, `the bot walked into the cavern at ${o.entered?.at} after ${o.entered?.s} s (ends at ${JSON.stringify(o.end)}, ${o.alive ? `lowest ${o.lowest}` : "dead"})`);
    assert.equal(o.code, "missing_kit", `${o.status} ${o.code} ${o.message}`);
    assert.match(o.message, /open cave at \(/);
    assert.match(o.message, /out of full gear: 0 of 18 points/);
    assert.ok(o.alive && o.lowest >= 20, `unhurt: ${o.hurts.join("; ")}`);
    assert.ok(Math.hypot(o.end.x - POCKET.x, o.end.z - POCKET.z) < 2.5 && Math.abs(o.end.y - POCKET.y) <= 1, `still at its pocket: ${JSON.stringify(o.end)}`);
  });

  test("ledge: the run's first visit, mc.goTo to the ore from the floor block over the cavern: refused, still on its ledge", { skip: !want("ledge") }, async (t) => {
    await layPlace();
    await ow("time set 4570");
    await kit();
    await placeBot(LEDGE);
    const o = await play(RUN_GOTO, { reflexes: true, afterMs: 3000, strays: true, label: "ledge" });
    report(t, "ledge", o);
    assert.equal(o.code, "missing_kit", `${o.status} ${o.code} ${o.message} (ends at ${JSON.stringify(o.end)})`);
    assert.match(o.message, /ends in the open cave you are in/);
    assert.ok(o.end.y >= LEDGE.y - 0.5 && Math.hypot(o.end.x - LEDGE.x, o.end.z - LEDGE.z) < 2.5, `still on its ledge: ${JSON.stringify(o.end)}`);
  });

  test("armour: an iron chestplate and boots (8 points) and the run's food, the run's mc.mine: refused since 9d (out of full gear), never in the cavern", { skip: !want("armour") }, async (t) => {
    await layPlace();
    await ow("time set 4570");
    await kit("part");
    await placeBot(POCKET);
    const o = await play(RUN_MINE, { reflexes: true, afterMs: 3000, strays: true, label: "armour" });
    report(t, "armour", o);
    assert.equal(o.entered, null, `the bot walked into the cavern at ${o.entered?.at} after ${o.entered?.s} s`);
    assert.equal(o.code, "missing_kit", `${o.status} ${o.code} ${o.message}`);
    assert.match(o.message, /out of full gear: 8 of 18 points/);
    assert.doesNotMatch(o.message, /without food/);
  });

  test("full (9d): full gear (an iron chestplate, leggings and boots and a shield) and the run's food, the run's mc.mine: the walk into the cavern to the ore", { skip: !want("full") }, async (t) => {
    await layPlace();
    await ow("time set 4570");
    await kit("full");
    await placeBot(POCKET);
    const o = await play(RUN_MINE, { reflexes: true, afterMs: 0, strays: true, label: "full" });
    report(t, "full", o);
    assert.notEqual(o.code, "missing_kit", o.message);
    assert.ok(o.entered, "the walk went into the cavern, as 8u's armour case's");
  });

  test("nofood: full gear (8 points before 9d) and no food, the run's mc.mine: refused, never in the cavern", { skip: !want("nofood") }, async (t) => {
    await layPlace();
    await ow("time set 4570");
    await kit("full", false);
    await placeBot(POCKET);
    const o = await play(RUN_MINE, { reflexes: true, afterMs: 3000, strays: true, label: "nofood" });
    report(t, "nofood", o);
    assert.equal(o.entered, null, `the bot walked into the cavern at ${o.entered?.at} after ${o.entered?.s} s`);
    assert.equal(o.code, "missing_kit", `${o.status} ${o.code} ${o.message}`);
    assert.match(o.message, /not into a cave without food/);
    assert.doesNotMatch(o.message, /out of full gear/);
  });

  test("own: bare, an ore in the rock 7 west of the pocket: mined through the pathfinder's own tunnel, never in the cavern", { skip: !want("own") }, async (t) => {
    await layPlace();
    await ow(`setblock ${OWN_ORE.x} ${OWN_ORE.y} ${OWN_ORE.z} minecraft:iron_ore`);
    await ow("time set 4570");
    await kit();
    await placeBot(POCKET);
    await eventually(() => arena.bot.blockAt(new Vec3(OWN_ORE.x, OWN_ORE.y, OWN_ORE.z))?.name === "iron_ore", "the ore at the client", 5000);
    const before = inventoryCount(arena.bot, "raw_iron");
    const o = await play(`const r=await mc.mine({x:${OWN_ORE.x},y:${OWN_ORE.y},z:${OWN_ORE.z}}); return r;`, { reflexes: true, afterMs: 0, strays: true, label: "own" });
    report(t, "own", o);
    assert.equal(o.status, "ok", `${o.code} ${o.message}`);
    assert.ok(inventoryCount(arena.bot, "raw_iron") > before, "the ore mined");
    assert.equal(o.entered, null, `never in the cavern: ${o.entered?.at}`);
  });

  test("out: bare, on the mineshaft's floor, mc.goTo back to the pocket: a way out of a cave, not refused", { skip: !want("out") }, async (t) => {
    await layPlace();
    await ow("time set 4570");
    await kit();
    await placeBot(SHAFT);
    const o = await play(`const r=await mc.goTo({x:${Math.floor(POCKET.x)},y:${POCKET.y},z:${Math.floor(POCKET.z)}},{timeoutMs:90000}); return r;`, { reflexes: true, afterMs: 0, strays: true, label: "out" });
    report(t, "out", o);
    assert.equal(o.status, "ok", `${o.code} ${o.message}`);
    assert.ok(Math.hypot(o.end.x - POCKET.x, o.end.y - POCKET.y, o.end.z - POCKET.z) < 2, `at the pocket: ${JSON.stringify(o.end)}`);
  });

  test("z5c: z5c-s3's place, 8 armour points and no food, its loop over the iron in sight: the ores in the cave not walked to", { skip: !want("z5c") }, async (t) => {
    await layZ5c();
    await ow("time set 4570");
    await kitZ5c(false);
    await placeBot(Z5C_SPOT, () => arena.bot.blockAt(new Vec3(Z5C_ORES[1][0], Z5C_ORES[1][1], Z5C_ORES[1][2]))?.name === "iron_ore");
    const o = await play(Z5C_PROGRAM, { reflexes: true, afterMs: 0, strays: true, label: "z5c" });
    report(t, "z5c", o);
    assert.ok(o.far <= 4, `the bot walked ${o.far} across, to ${JSON.stringify(o.end)}`);
    assert.ok(o.logs.some((l) => /skip .*missing_kit/.test(l)), `a refusal in the loop's log: ${o.logs.join(" | ")}`);
    assert.equal(arena.bot.blockAt(new Vec3(Z5C_ORES[1][0], Z5C_ORES[1][1], Z5C_ORES[1][2]))?.name, "iron_ore", "the ore in the cave left");
  });

  test("z5cfood: the same with 8 cooked beef, in full gear since 9d: the walk through the cave to the ores", { skip: !want("z5cfood") }, async (t) => {
    await layZ5c();
    await ow("time set 4570");
    await kitZ5c(true, true);
    await placeBot(Z5C_SPOT, () => arena.bot.blockAt(new Vec3(Z5C_ORES[1][0], Z5C_ORES[1][1], Z5C_ORES[1][2]))?.name === "iron_ore");
    const o = await play(Z5C_PROGRAM, { reflexes: true, afterMs: 0, strays: true, label: "z5cfood" });
    report(t, "z5cfood", o);
    assert.ok(!o.logs.some((l) => /missing_kit/.test(l)), o.logs.join(" | "));
    assert.ok(o.far >= 20, `the walk to the ores east (${o.far} across, to ${JSON.stringify(o.end)})`);
  });

  test("z5cpart (9d): 8 cooked beef and 13 points (a chestplate, boots and a shield): the ores in the cave not walked to", { skip: !want("z5cpart") }, async (t) => {
    await layZ5c();
    await ow("time set 4570");
    await kitZ5c(true);
    await placeBot(Z5C_SPOT, () => arena.bot.blockAt(new Vec3(Z5C_ORES[1][0], Z5C_ORES[1][1], Z5C_ORES[1][2]))?.name === "iron_ore");
    const o = await play(Z5C_PROGRAM, { reflexes: true, afterMs: 0, strays: true, label: "z5cpart" });
    report(t, "z5cpart", o);
    assert.ok(o.far <= 4, `the bot walked ${o.far} across, to ${JSON.stringify(o.end)}`);
    assert.ok(o.logs.some((l) => /skip .*missing_kit/.test(l)), `a refusal in the loop's log: ${o.logs.join(" | ")}`);
  });
});
