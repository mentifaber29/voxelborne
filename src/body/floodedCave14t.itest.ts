// Rounds 14t and 14y on the server (docs/phases/14t.md, 14y.md): z14h-s5's drowning (line a1f6ae18, server 5, 102.2 min, "EvalBot drowned"
// at (-16819, 44, 7453)). At 74.8 min gatherFood's climb stopped dry at y 38 in the foot of an aquifer (a flooded cave under
// a ceiling of rock, no air over any of its water); at 75.0 the model's mc.goTo({x:-16821, y:38, z:7452}, {range:1}) went
// 2.5 west into that water, goTo's opening (4o2) dug the two cells between, the cave's water came into the pocket and down
// the way the bot had come, and the bot was in that water for the 27 minutes to its death: door breaths, swims to the
// pocket's last cell of air, the model's tries to dig or swim out. The place: testing/cave14t.ts (the fixtures
// 14t-z14h-s5-cave, the place at the death, and 14t-z14h-s5-pristine, the same box as the seed made it), laid at its own
// coordinates in the overworld; the gravel over the cave's water as stone (forLaying: laid by commands it falls through the
// water and leaves air at the cave's top that the run's cave had not).
//
// Cases (CAVE14T names them, a comma list, all but probe by default; CAVE14T_REPS the reps of each, default 6, line and fix
// alternating: odd reps the line, even reps the fix, by 14t's knob floodedCaveKnobs.beside for `open` and by 14y's
// doorFloorKnobs (far, still) for the others; CAVE14T_ARM=line or fix: every rep that arm; CAVE14T_LOG a directory for each
// rep's samples every 100 ms and the packets sent about the bot's place, look and clicks):
//   open    the place before the opening: the bot dry in the climb's pocket (-16818.5, 38, 7452.5), the kit at the end with
//           3 doors, the model's program of 75.0 min (the goTo, then mc.pillar(10)); then CAVE14T_AFTER_MS (60 s) of the
//           reflexes alone. The round's case.
//   column  the place at the death: the bot in the top cell of the bubble column over magma nearest the run's way
//           (-16825.5, 47, 7445.5), the kit at the end (1 door), the air full; the reflexes alone, 30 s. The owner's
//           question of 2026-11-30 (out sideways, then known air or a door on the floor); the run's bot was never in it.
//   last    the place at the death: the bot where the last air reaction began (-16822.9, 47.2, 7452.5, -18.1 s) under the
//           ceiling, held until the air is 8 of 20, 1 door, the trail's last air in the pocket (-16818.5, 38.2, 7451.5);
//           the reflexes alone, 30 s. 14y: the door's floor 7 down and 2 aside.
//   door    the place at the death: the bot on the door's floor (-16817.9, 50.2, 7452.5) in the cave's pocket over the
//           ceiling where the reaction of -244.5 s had its door refused, 2 doors, held until the air is 3; the reflexes
//           alone, 25 s. 14y: the facing chosen while the box still moved (refused, 14t: 5 of 12).
//   above   (14y) the place at the death: the bot where the run's last reaction looked for its door (-16819.8, 47.2, 7452.5,
//           -8.9 s), over the rock 6.2 under the feet, held until the air is out and a drowning hurt came (health 18),
//           1 door; the reflexes alone, 30 s.
//   probe   (asked by name only) both places as laid against their fixtures, after 5 s.
// One MEASURE line a rep. Asserted (CAVE14T_ASSERT, default on): open's fix reps refused at once with 14t's words, the eyes
// never in water, alive; column's reps (both arms) alive, out of the column within 1.5 s, not on
// the magma, no drowning. Needs a running server (MC_SERVER, under lockrun).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, test, type TestContext } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { DROWN_TYPE_ID } from "./airHurts";
import { airTrailOf, noteAir } from "./airPocket";
import { eyesInWater, holdsWater, pullOnBody } from "./breathing";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { closedOverHead, floodedCaveKnobs, openWaterOf } from "./swim";
import { doorFloorKnobs } from "./underwater";
import { openArena, type Arena } from "./testing/arena";
import { ABOVE_SPOT, beforeTheOpening, COLUMN_SPOT, DOOR_SPOT, DRY_SPOT, forLaying, LAST_AIR, LAST_SPOT, POCKET_SPOT } from "./testing/cave14t";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, siteCells, siteLookup, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.CAVE14T ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => (ONLY.length === 0 && name !== "probe") || ONLY.includes(name);
const REPS = Number(process.env.CAVE14T_REPS ?? 6);
const CHECK = process.env.CAVE14T_ASSERT !== "0";
const ARM = process.env.CAVE14T_ARM ?? "";
const AFTER_MS = Number(process.env.CAVE14T_AFTER_MS ?? 60000);
const TAG = "cave14t";
/** CAVE14T_LOG: a directory for each rep's samples every 100 ms (none by default). */
const LOG_DIR = process.env.CAVE14T_LOG ?? "";

const DEATH_READ = readSite("14t-z14h-s5-cave");
const BEFORE_READ = beforeTheOpening(DEATH_READ, readSite("14t-z14h-s5-pristine"));
/** As laid: the gravel over the cave's water as stone (cave14t.ts forLaying). */
const DEATH = forLaying(DEATH_READ);
const BEFORE = forLaying(BEFORE_READ);
const BEFORE_LOOKUP = siteLookup(BEFORE_READ);
const BEFORE_AT = (p: Vec3): Block | null => BEFORE_LOOKUP(p) as unknown as Block | null;

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;

type Arm = "line" | "fix";
const armOf = (rep: number): Arm => (ARM === "line" || ARM === "fix" ? ARM : rep % 2 === 0 ? "line" : "fix");
/**
 * The arms: 14t's case (`open`) by floodedCaveKnobs.beside, the door's on the line since 14t; 14y's cases (`column`, `last`,
 * `door`, `above`) by doorFloorKnobs (both fields), floodedCaveKnobs on as on the line.
 */
function setArm(arm: Arm, round: "14t" | "14y" = "14y"): void {
  floodedCaveKnobs.beside = round === "14y" || arm === "fix";
  doorFloorKnobs.far = round === "14t" || arm === "fix";
  doorFloorKnobs.still = round === "14t" || arm === "fix";
}

before(async () => {
  arena = await openArena("Cave14t");
  setPerception(arena.bot, VANILLA);
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
});

after(async () => {
  setArm("fix");
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await cmd("time set day").catch(() => undefined);
  await unloadSite(ow, DEATH).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

type Kit = Array<[string, number]>;
/** The inventory at the end (the death's state record), the armour worn and the shield in the off hand apart (below); doors as given. */
function endKit(doors: number): Kit {
  const items: Kit = [
    ["cobblestone", 64], ["cobblestone", 64], ["cobblestone", 19], ["cobbled_deepslate", 64], ["granite", 47], ["tuff", 20], ["andesite", 19], ["gravel", 17], ["diorite", 15], ["coal", 13],
    ["cooked_mutton", 8], ["cooked_chicken", 2], ["oak_log", 4], ["oak_planks", 2], ["stick", 2], ["crafting_table", 2], ["furnace", 1], ["water_bucket", 1], ["flint_and_steel", 1], ["bow", 1],
    ["feather", 3], ["iron_ingot", 3], ["gold_ingot", 4], ["raw_gold", 5], ["white_wool", 1], ["light_gray_wool", 1], ["iron_sword", 1], ["stone_sword", 1], ["stone_pickaxe", 1], ["iron_pickaxe", 1]
  ];
  if (doors > 0) items.push(["oak_door", doors]);
  return items;
}

async function kit(items: Kit): Promise<void> {
  const bot = arena.bot;
  await cmd("execute at {bot} run kill @e[type=item,distance=..32]").catch(() => undefined);
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  const doors = items.filter(([i]) => i === "oak_door").reduce((s, [, n]) => s + n, 0);
  await eventually(() => inventoryCount(bot, "oak_door") >= doors && inventoryCount(bot, "cobblestone") >= 147, "the kit", 8000);
  const worn: Array<[string, string]> = [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]];
  for (const [slot, item] of worn) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  const held = bot.inventory.items().find((i) => i.name === "iron_pickaxe");
  if (held) await bot.equip(held, "hand").catch(() => undefined);
}

const MOBS = ["item", "drowned", "zombie", "skeleton", "creeper", "spider", "cave_spider", "squid", "glow_squid", "axolotl", "bat", "enderman", "witch", "slime"];
async function clearMobs(): Promise<void> {
  for (const type of MOBS) await ow(`kill @e[type=${type},x=${POCKET_SPOT.x},y=${POCKET_SPOT.y},z=${POCKET_SPOT.z},distance=..48]`).catch(() => undefined);
}

/** The bot at the surface over the place, its chunks in; `site` laid; then the bot at `at`, healed, `items` given. */
async function layAt(site: typeof DEATH, at: { x: number; y: number; z: number }, items: Kit): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await cmd("effect give {bot} minecraft:resistance 30 4 true");
  await ow(`tp {bot} ${DRY_SPOT.x} ${DRY_SPOT.y + 2} ${DRY_SPOT.z}`);
  await eventually(
    () => Math.hypot(bot.entity.position.x - DRY_SPOT.x, bot.entity.position.z - DRY_SPOT.z) < 1.5 && !!bot.blockAt(new Vec3(COLUMN_SPOT.x, COLUMN_SPOT.y, COLUMN_SPOT.z)) && !!bot.blockAt(new Vec3(-16805, 40, 7462)),
    "the bot over the place, its chunks in",
    30000
  );
  await sleep(1000);
  await laySite(ow, site);
  await clearMobs();
  await sleep(2500);
  await cmd("time set 18000");
  await cmd("weather clear");
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 0.8, "the bot at its spot", 15000);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
  await kit(items);
  await clearMobs();
  airTrailOf(bot).length = 0;
}

/** Held at `at` (a tp every 400 ms, the reflexes off) until the air is `air` of 20 or less. */
async function holdUnder(at: { x: number; y: number; z: number }, air: number): Promise<void> {
  const bot = arena.bot;
  const t0 = Date.now();
  while ((bot.oxygenLevel ?? 20) > air) {
    if (Date.now() - t0 > 30000) throw new Error(`the air stayed at ${bot.oxygenLevel}`);
    await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
    await sleep(400);
  }
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
}

interface Watched {
  died: boolean;
  lowest: number;
  leastAir: number;
  /** The air's highest once it had been at 10 or less (-1: it never was). */
  bestAir: number;
  drownHurts: number;
  hurts: Record<string, number>;
  firstWet: number | null;
  wetSeconds: number;
  /** Seconds with the box in a bubble column that pulls down, and the feet's lowest height. */
  pulledS: number;
  lowestY: number;
  program: string;
  lines: string[];
  at: Vec3;
  /** At the end: the eyes and the feet out of the water. */
  dryAtEnd: boolean;
  /** 14y: seconds with the air at 0 or under (the drowning's). */
  zeroAirSeconds: number;
}

/** The reflexes on and `program` run (if any), until `ms` and `afterMs` past the program's end, or a death. */
async function watch(ms: number, program?: string, afterMs = 0, label = ""): Promise<Watched> {
  const bot = arena.bot;
  const samples: string[] = [];
  const blockAt = (p: Vec3): ReturnType<typeof bot.blockAt> => bot.blockAt(p);
  const startAir = bot.oxygenLevel ?? 20;
  const seen: Watched = {
    died: false,
    lowest: bot.health,
    leastAir: startAir,
    bestAir: startAir <= 10 ? startAir : -1,
    drownHurts: 0,
    hurts: {},
    firstWet: null,
    wetSeconds: 0,
    pulledS: 0,
    lowestY: bot.entity.position.y,
    program: "none",
    lines: [],
    at: bot.entity.position.clone(),
    dryAtEnd: false,
    zeroAirSeconds: 0
  };
  let low = startAir <= 10;
  const onDeath = (): void => {
    seen.died = true;
  };
  const onDamage = (packet: { entityId: number; sourceTypeId: number }): void => {
    if (!bot.entity || packet.entityId !== bot.entity.id) return;
    if (packet.sourceTypeId === DROWN_TYPE_ID) seen.drownHurts++;
    const name = DAMAGE_TYPES[packet.sourceTypeId] ?? String(packet.sourceTypeId);
    seen.hurts[name] = (seen.hurts[name] ?? 0) + 1;
  };
  bot.once("death", onDeath);
  bot._client.on("damage_event", onDamage);
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  let endedAt: number | null = program ? null : t0;
  let last = t0;
  let mobsAt = 0;
  // With CAVE14T_LOG: the packets the server gets about the bot's place, look, hand and clicks (a door refused: as it saw them).
  const client = bot._client as unknown as { write: (name: string, data: Record<string, unknown>) => void };
  const write = client.write;
  if (LOG_DIR) {
    client.write = function (name: string, data: Record<string, unknown>): void {
      if (/position|look|held_item|use_item|block_place|set_carried|player_action/.test(name)) {
        const keep = Object.fromEntries(Object.entries(data ?? {}).filter(([, v]) => typeof v !== "object" || v === null || (v as { x?: number }).x !== undefined));
        samples.push(`${((Date.now() - t0) / 1000).toFixed(2)} SEND ${name} ${JSON.stringify(keep)}`);
      }
      write.call(this, name, data);
    };
  }
  try {
    arena.body.reflexes.start();
    const run = program
      ? arena.body
          .runProgram(program, { timeoutMs: 120_000 })
          .then(
            (r) => {
              seen.program = `${r.status}${r.error ? `: ${r.error.code}: ${r.error.message.slice(0, 500)}` : ""}${r.logs.length ? `; logs: ${r.logs.join(" / ").slice(0, 600)}` : ""}`;
            },
            (e: unknown) => {
              seen.program = `threw: ${String(e)}`;
            }
          )
          .finally(() => (endedAt = Date.now()))
      : Promise.resolve();
    while ((Date.now() - t0 < ms || endedAt === null || Date.now() - endedAt < afterMs) && !seen.died) {
      const now = Date.now();
      seen.lowest = Math.min(seen.lowest, bot.health);
      const air = bot.oxygenLevel ?? 20;
      seen.leastAir = Math.min(seen.leastAir, air);
      if (air <= 0) seen.zeroAirSeconds += (now - last) / 1000;
      if (air <= 10) low = true;
      if (low) seen.bestAir = Math.max(seen.bestAir, air);
      const p = bot.entity.position;
      seen.lowestY = Math.min(seen.lowestY, p.y);
      if (pullOnBody(blockAt, p) === "down") seen.pulledS += (now - last) / 1000;
      if (eyesInWater(bot)) {
        seen.wetSeconds += (now - last) / 1000;
        if (seen.firstWet === null) seen.firstWet = r1((now - t0) / 1000);
      }
      last = now;
      if (LOG_DIR) {
        const c = bot.controlState;
        const keys = (["forward", "back", "jump", "sneak", "sprint"] as const).filter((k) => c[k]).map((k) => ({ forward: "f", back: "b", jump: "j", sneak: "n", sprint: "S" })[k]).join("") || "-";
        const r = (arena.body.reflexes as unknown as { reacting: string | null }).reacting ?? "";
        samples.push(`${((now - t0) / 1000).toFixed(1)} yaw ${bot.entity.yaw.toFixed(2)} ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} ${bot.entity.onGround ? "g" : "a"} eyes:${eyesInWater(bot) ? "W" : "air"} air:${bot.oxygenLevel} hp:${bot.health.toFixed(1)} keys:${keys} held:${bot.heldItem?.name ?? "-"} ${r}`);
      }
      if (now - mobsAt > 3000) {
        mobsAt = now;
        void clearMobs();
      }
      await sleep(100);
    }
    arena.body.interrupt("the drill's time is up");
    await Promise.race([run, sleep(8000)]);
  } finally {
    client.write = write;
    bot.removeListener("death", onDeath);
    bot._client.removeListener("damage_event", onDamage);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  seen.lowest = seen.died ? 0 : r1(seen.lowest);
  seen.wetSeconds = r1(seen.wetSeconds);
  seen.pulledS = r1(seen.pulledS);
  seen.lowestY = r1(seen.lowestY);
  seen.zeroAirSeconds = r1(seen.zeroAirSeconds);
  seen.at = bot.entity.position.clone();
  seen.dryAtEnd = !seen.died && !eyesInWater(bot) && !holdsWater(bot.blockAt(bot.entity.position.offset(0, 0.1, 0).floored()));
  seen.lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 400)}`] : []));
  if (LOG_DIR && label) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${label}.txt`), [`program: ${seen.program}`, ...seen.lines, "", ...samples].join("\n"));
  }
  return seen;
}

const count = (lines: string[], re: RegExp): number => lines.filter((l) => re.test(l)).length;

/**
 * The water in the climb's pocket and the way the bot came by (the passage north of it, the dry cave's top under it): the
 * cells of x -16821..-16815, y 30..39, z 7446..7454 that held no water before the opening, and the dry cave's (y 30..35).
 */
function wayWater(): { pocket: number; cave: number } {
  let pocket = 0;
  let cave = 0;
  for (let x = -16821; x <= -16815; x++) {
    for (let y = 30; y <= 39; y++) {
      for (let z = 7446; z <= 7454; z++) {
        const p = new Vec3(x, y, z);
        if (holdsWater(BEFORE_AT(p)) || !holdsWater(arena.bot.blockAt(p))) continue;
        if (y <= 35) cave++;
        else pocket++;
      }
    }
  }
  return { pocket, cave };
}

function measure(t: TestContext, name: string, rep: number, arm: Arm, o: Watched, extra: Record<string, unknown> = {}): void {
  const p = o.at;
  const data = {
    ...extra,
    died: o.died,
    lowest: o.lowest,
    leastAir: o.leastAir,
    bestAir: o.bestAir,
    drownHurts: o.drownHurts,
    hurts: o.hurts,
    firstWet: o.firstWet,
    wetSeconds: o.wetSeconds,
    pulledS: o.pulledS,
    lowestY: o.lowestY,
    dryAtEnd: o.dryAtEnd,
    surface: count(o.lines, /^surface:/),
    doors: count(o.lines, /air from (a|the) door|a door placed at/),
    doorRefused: count(o.lines, /Server refused to place/),
    doorNoSpot: count(o.lines, /no door placed: nothing solid/),
    zeroAirSeconds: o.zeroAirSeconds,
    at: `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`,
    program: o.program,
    lines: o.lines
  };
  console.log(`MEASURE ${TAG} ${name} ${rep + 1} ${arm} ${JSON.stringify(data)}`);
  const words = o.lines.map((l) => l.slice(0, 220)).join(" | ") || "no reflex";
  t.diagnostic(`rep ${rep + 1} ${arm}: ${o.died ? "DEAD" : "alive"}, lowest ${o.lowest}, least air ${o.leastAir}, drown ${o.drownHurts}, wet ${o.wetSeconds} s, pulled ${o.pulledS} s, lowest y ${o.lowestY}, at (${r1(p.x)}, ${r1(p.y)}, ${r1(p.z)}); program ${o.program.slice(0, 200)}; ${words}`);
}

/** The model's program of 75.0 min (turn 115). */
const OPEN_PROGRAM = "const g=await mc.goTo({x:-16821,y:38,z:7452},{range:1,timeoutMs:20000}); log(g); const r=await mc.pillar(10); log(r); return mc.observe().position;";

test("open (75.0 min): dry in the climb's pocket at the aquifer's foot, the model's goTo 2.5 west into the flooded cave, then the reflexes alone", { skip: !want("open"), timeout: REPS * 300_000 }, async (t) => {
  const outcomes: Array<{ arm: Arm; o: Watched }> = [];
  for (let rep = 0; rep < REPS; rep++) {
    const arm = armOf(rep);
    setArm(arm, "14t");
    await layAt(BEFORE, POCKET_SPOT, endKit(3));
    await eventually(() => arena.bot.entity.onGround && !eyesInWater(arena.bot), "dry on the pocket's floor", 10000);
    // The water's look as goTo makes it from here (its surface, its cells, its lowest and highest), and 14t's answer.
    const look = openWaterOf((q) => arena.bot.blockAt(q), new Vec3(-16821, 38, 7452));
    const ys = [...look.cells].map((k) => Number(k.split(",")[1]));
    const answer = closedOverHead(look, { x: -16821, y: 38, z: 7452 }, arena.bot.entity.position);
    console.log(`${TAG} look ${arm}: surface ${look.surface ? `(${look.surface.x}, ${look.surface.y}, ${look.surface.z})` : "none"}, ${look.cells.size} cells, y ${Math.min(...ys)} to ${Math.max(...ys)}, at ${JSON.stringify(arena.bot.entity.position)}; ${answer ? answer.slice(0, 120) : "not refused"}`);
    const o = await watch(0, OPEN_PROGRAM, AFTER_MS, `open-${rep + 1}-${arm}`);
    const water = wayWater();
    measure(t, "open", rep, arm, o, { pocketWater: water.pocket, caveWater: water.cave });
    outcomes.push({ arm, o });
  }
  setArm("fix");
  if (CHECK) {
    for (const { arm, o } of outcomes) {
      if (arm !== "fix") continue;
      assert.match(o.program, /^error: unreachable: \(-16821, 38, 7452\) is in a flooded cave beside the bot/, "the goTo refused with 14t's words");
      assert.equal(o.firstWet, null, "the eyes never in water");
      assert.ok(!o.died, "alive");
    }
  }
});

test("column: in the top cell of the run's bubble column over magma, the air full, 1 door, the reflexes alone", { skip: !want("column"), timeout: REPS * 240_000 }, async (t) => {
  const outcomes: Watched[] = [];
  for (let rep = 0; rep < REPS; rep++) {
    const arm = armOf(rep);
    setArm(arm);
    await layAt(DEATH, LAST_AIR, endKit(1));
    await ow(`tp {bot} ${COLUMN_SPOT.x} ${COLUMN_SPOT.y} ${COLUMN_SPOT.z}`);
    await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(COLUMN_SPOT.x, COLUMN_SPOT.y, COLUMN_SPOT.z)) < 0.8, "the bot in the column", 10000);
    const o = await watch(30000, undefined, 0, `column-${rep + 1}-${arm}`);
    measure(t, "column", rep, arm, o);
    outcomes.push(o);
  }
  setArm("fix");
  if (CHECK) {
    for (const o of outcomes) {
      assert.ok(!o.died, `alive: ${o.lines.join(" | ")}`);
      assert.ok(o.pulledS <= 1.5, `out of the column sideways (${o.pulledS} s in it): ${o.lines.join(" | ")}`);
      assert.ok(!o.hurts.hot_floor, `not down on the magma: ${o.lines.join(" | ")}`);
      assert.equal(o.drownHurts, 0, `no drowning: ${o.lines.join(" | ")}`);
    }
  }
});

test("last (-18.1 s): under the ceiling at the flooded cave's top, the air 8, 1 door, the trail's last air in the pocket 8 below", { skip: !want("last"), timeout: REPS * 240_000 }, async (t) => {
  for (let rep = 0; rep < REPS; rep++) {
    const arm = armOf(rep);
    setArm(arm);
    await layAt(DEATH, LAST_SPOT, endKit(1));
    await holdUnder(LAST_SPOT, 8);
    noteAir(airTrailOf(arena.bot), LAST_AIR, Date.now());
    const o = await watch(30000, undefined, 0, `last-${rep + 1}-${arm}`);
    measure(t, "last", rep, arm, o);
  }
  setArm("fix");
});

test("door (-244.5 s): on the door's floor in the cave's upper pocket, the air 3, 2 doors", { skip: !want("door"), timeout: REPS * 240_000 }, async (t) => {
  for (let rep = 0; rep < REPS; rep++) {
    const arm = armOf(rep);
    setArm(arm);
    await layAt(DEATH, DOOR_SPOT, endKit(2));
    await holdUnder(DOOR_SPOT, 3);
    noteAir(airTrailOf(arena.bot), LAST_AIR, Date.now());
    const o = await watch(25000, undefined, 0, `door-${rep + 1}-${arm}`);
    measure(t, "door", rep, arm, o);
  }
  setArm("fix");
});

/** Held at `at` (a tp every 400 ms, the reflexes off) until the air is out and a drowning hurt has come (health under `health`). */
async function holdUntilHurt(at: { x: number; y: number; z: number }, health: number): Promise<void> {
  const bot = arena.bot;
  await holdUnder(at, 0);
  const t0 = Date.now();
  while (bot.health > health) {
    if (Date.now() - t0 > 15000) throw new Error(`the health stayed at ${bot.health}`);
    await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
    await sleep(200);
  }
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z}`);
}

test("above (-8.9 s): drifted over the rock 6.2 under the feet, the air at 0, the health 18, 1 door", { skip: !want("above"), timeout: REPS * 240_000 }, async (t) => {
  for (let rep = 0; rep < REPS; rep++) {
    const arm = armOf(rep);
    setArm(arm);
    await layAt(DEATH, ABOVE_SPOT, endKit(1));
    await holdUntilHurt(ABOVE_SPOT, 18.5);
    noteAir(airTrailOf(arena.bot), LAST_AIR, Date.now());
    const o = await watch(30000, undefined, 0, `above-${rep + 1}-${arm}`);
    measure(t, "above", rep, arm, o);
  }
  setArm("fix");
});

test("probe: the place as laid against the fixture (the cells the world holds otherwise, after 5 s)", { skip: !want("probe") }, async (t) => {
  for (const [name, site] of [["death", DEATH], ["before", BEFORE]] as Array<[string, typeof DEATH]>) {
    await layAt(site, LAST_AIR, endKit(1));
    await sleep(5000);
    const off: string[] = [];
    let cells = 0;
    for (const { p, state } of siteCells(site)) {
      const b = arena.bot.blockAt(p);
      cells++;
      const want = state.replace(/^minecraft:/, "").replace(/\[.*$/, "");
      if (!b) {
        off.push(`(${p.x}, ${p.y}, ${p.z}) unloaded, want ${want}`);
        continue;
      }
      const same = b.name === want || (want === "water" && b.name === "water") || (/air$/.test(want) && /air$/.test(b.name));
      if (!same) off.push(`(${p.x}, ${p.y}, ${p.z}) ${b.name}, want ${want}`);
    }
    t.diagnostic(`${name}: ${off.length} of ${cells} cells otherwise; ${off.slice(0, 40).join("; ")}`);
    console.log(`${TAG} probe ${name}: ${off.length} of ${cells} otherwise; ${off.slice(0, 80).join("; ")}`);
  }
});
