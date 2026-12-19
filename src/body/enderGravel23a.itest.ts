// Round 23a on the server (docs/phases/23a.md): z23c's death (snap-bb0c2db4, test server 5, 164.1 min, in lava in the Nether at
// (2, 31, 177)) laid again at its own place from the fixture 23a-z23c-band (z23c's saved world, read offline: the box x -14..22,
// y 24..48, z 145..226 of the Nether). The world was saved after the death: the band of gravel the bot walked on lies fallen
// (each of its columns' gravel at the lava sea's floor, under the box), the bot's cobblestone at (2, 33, 177) floats.
//   band    the band put back as the run had it before it came down (BAND: gravel at y 33 for z 171..182, at 32 from z 183, with
//           air or the lava's top under it; at (2, 32, 177) one lower, under the cell the plugin set its cobblestone into, which
//           was open then), and every floating gravel of the fixture, each laid on a barrier that is taken out
//           with `setblock ... strict` (no neighbour update: the game's own floating gravel). The run's kit (z23c at 163.9 min),
//           vanilla perception, an End run, the reflexes on. The bot at (7.5, 33, 190.5) on the band, mc.goTo to (-5, 41, 151)
//           (findFortress's last pick: its walk north along the band), run again whenever cut (as the model did); a calm
//           enderman summoned at (-0.5, 42, 152.5) on the ridge (z23c's 27380: 47.8 off at 9828.9, 26 at the cut, dy 8). The
//           bot stands where z23c's hunt began, (4.4, 34, 177.4), facing it, when it comes: the watch between programs takes it
//           there or holds; then the walk, as the model went on. Up to BAND_MS. Measured: the watch's held lines, the cut (where, the floor under the feet), the hunt's
//           end, falls into the lava, lava hurts, deaths, the band's cells that fell (blockUpdate), every block place and held
//           slot the client sent with who sent it (the stack), the plugin's goals, the guard's and the escape's lines.
//   stand   the band as in `band`; z23c's catch laid at once: an oak boat at the run's trap place (2.79, 34, 175.06) with a calm
//           enderman summoned in it, the bot at (3.3, 34, 176.7) (ENDER23A_STAND_AT "x,z"; "4.2,176.9": one step east, the
//           walk then over (3, 33, 177) as z23c's) facing it, within the rider's blow (1.64 off across), so that
//           the trapped fight's walk to its stand (2, 34, 177), STAND_OFF off on z, begins at once (z23c's began 0.9 s after
//           the boat). The reflexes on, no program, up to STAND_MS. Measured as `band`, and whether the enderman died.
//   escape  the place as the fixture has it (the band fallen, the cobblestone at (2, 33, 177)); the bot set into the pit's lava
//           at (3.8, 29.7, 178.1), where z23c's escape began (its first hurt there), at 20 health (the lava's first hurt takes it
//           to 18, the run's), the run's kit, the reflexes on, no program. Up to ESCAPE_MS. Measured: out or dead, the lowest health, the escape's lines.
//   hand    23a2 (docs/phases/23a2.md; 23a's open point 14): the band as in `band`; the bot where z23c's hunt began, (4.4, 34,
//           177.4), in the run's kit at 20 health, facing south-east, two zombies summoned at hand on the band south-east of it
//           (HAND_MOBS, 2.4 off each), so that a reaction that stands (defend, break_off) begins on the floating floor over the
//           lava. The reflexes on, no program, up to HAND_MS, or the zombies gone and no reaction for 2 s. Measured as `band`,
//           and how long the bot stood on the band (the first stand off it, the time on it, the time on it with a zombie within
//           3), the reactions.
//   handlow the same with one baby zombie at hand at HAND_LOW health (7: low, under 8): the low-health branch's answer to a lone
//           fast striker, no melee at low health, the roofed walls (healFirst.ts lowNoMeleeWay: the foe beyond WALLS_BEYOND 2.5)
//           as `break_off`. Summoned at HAND_BABY (2.7 off: beyond 2.5, within 23a's FLOAT_AT_HAND 3) with no AI, its AI given
//           back once the first reaction began (or 2 s on), so that the reaction reads it where it stands. Smoke reps of
//           2026-12-08: two adult zombies at low health bring the group's flight there (a flight runs at once, not 23a2's); a
//           baby at 2.4 a stand with the shield (fight_close: walls only from beyond 2.5).
//           23a3 (docs/phases/23a3.md, the coordinator's review of 23a2: the defend's chase back onto the band, two blows over its
//           edge into the lava) adds to both: every blow of a zombie (the client's damage event with the zombie as its cause),
//           where the bot stood, how far from the nearest edge over lava (a column open down to the lava from the floor's level),
//           whether on a floating floor; the blows within 2 of such an edge; the fight's length (to the last zombie's death);
//           the chase's waits (fight_floor_wait).
// Arms (ENDER23A_ARMS, "line,fix" by default): line: fallingFloorKnobs (on, wide), trapStandKnobs.onFoot, edgeRoomKnobs.headRoom
// and floatingFloorKnobs (noPlace, noDig, stepOff: the owner's later words, floatingFloor.ts) false; foot: only
// trapStandKnobs.onFoot true (the stand walk's mend alone); final: 23a's final code (all of 23a's knobs true, 23a2's
// atHandStepKnobs.on false: 23a2's line); a2: 23a2's code (23a's and 23a2's knobs true, 23a3's fightFloorKnobs false: 23a3's
// line); fix: all true.
// ENDER23A_CASES ("band,escape"; "stand", "hand", "handlow" too), ENDER23A_REPS (6). One ROW23A line a rep. Asserted
// (ENDER23A_ASSERT, default on): the fix alive, and in `band`, `stand`, `hand` and `handlow` never in the lava.
// Run: npm run test:file -- --keep src/body/enderGravel23a.itest.ts
// 23a3: ENDER23A_CASES=hand ENDER23A_ARMS=a2,fix ENDER23A_REPS=8 npm run test:file -- --keep src/body/enderGravel23a.itest.ts
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { setEndRun } from "./bowLock";
import { callsInFlight } from "./calls";
import { fallingFloorKnobs, fallingFloorUnder, narrowFooting } from "./endermanFight";
import { fightFloorKnobs } from "./fightEdge";
import { heldLog, resetEndermanWatch, trapStandKnobs } from "./endermen";
import { floatingFloorAt, floatingFloorKnobs } from "./floatingFloor";
import { atHandStepKnobs } from "./floatingStep";
import { edgeRoomKnobs, inLavaNow } from "./lavaEscape";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { summonArmed } from "./testing/spawnHand";
import { laySite, patchSite, readClientBox, readSite, siteLookup, unloadSite } from "./testing/siteFixture";

const CASES = (process.env.ENDER23A_CASES ?? "band,escape").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.ENDER23A_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((a) => a === "line" || a === "foot" || a === "final" || a === "a2" || a === "fix");
const REPS = Number(process.env.ENDER23A_REPS ?? 6);
const ASSERT = process.env.ENDER23A_ASSERT !== "0";
const BAND_MS = Number(process.env.ENDER23A_BAND_MS ?? 100_000);
const ESCAPE_MS = Number(process.env.ENDER23A_ESCAPE_MS ?? 25_000);
const STAND_MS = Number(process.env.ENDER23A_STAND_MS ?? 40_000);
/** `band`: after the walk arrived, the watch between programs this long for a hunt from where it stands. */
const AFTER_MS = Number(process.env.ENDER23A_AFTER_MS ?? 25_000);
/** 23a2 `hand`: each rep's watch, and `handlow`'s health. */
const HAND_MS = Number(process.env.ENDER23A_HAND_MS ?? 30_000);
const HAND_LOW = Number(process.env.ENDER23A_HAND_LOW ?? 7);
/** 23a2: the zombies at hand on the band, south-east of START (on band cells: (5, 33, 179), (6, 33, 178)), 2.4 off each. */
const HAND_MOBS = [{ x: 5.5, y: 34, z: 179.5 }, { x: 6.5, y: 34, z: 178.5 }];
/** 23a2 `handlow`: the baby zombie on the band cell (6, 33, 179), 2.7 off START. */
const HAND_BABY = { x: 6.3, y: 34, z: 179.3 };
const TAG = "ender23a";

const SITE = readSite("23a-z23c-band");
const K = SITE.kept;
const fixtureAt = siteLookup(SITE);
/** z23c's band before it fell, from the saved world (each column with its gravel at the lava's floor): [z, y, x0, x1]. */
const BAND: Array<[number, number, number, number]> = [
  [171, 33, 4, 6], [172, 33, 3, 6], [173, 33, 3, 5], [174, 33, 3, 5], [175, 33, 2, 5], [176, 33, 2, 5], [177, 33, 1, 1], [177, 32, 2, 2], [177, 33, 3, 5], [178, 33, 2, 6], [179, 33, 3, 6],
  [180, 33, 4, 6], [181, 33, 4, 7], [182, 33, 4, 7], [183, 32, 4, 7], [184, 32, 4, 7], [185, 32, 4, 7], [186, 32, 4, 7], [187, 32, 5, 7], [188, 32, 6, 7],
  [189, 32, 6, 7], [189, 32, 12, 12], [189, 32, 19, 19], [190, 32, 7, 8], [191, 32, 7, 8], [192, 32, 7, 9], [193, 32, 8, 9], [194, 32, 8, 9], [195, 32, 8, 9],
  [196, 32, 8, 9], [197, 32, 8, 9], [198, 32, 8, 9], [199, 32, 9, 9]
];
const BAND_BOX = { x0: -2, x1: 20, y0: 31, y1: 34, z0: 166, z1: 200 };
/** Where z23c's hunt began (9834.16), facing the ridge. */
const START = { x: 4.4, y: 34, z: 177.4, yaw: 170 };
const GOAL = { x: -5, y: 41, z: 151 };
const ENDERMAN = { x: -1, y: 42, z: 152 };
const PARK = { x: 4.5, y: 52, z: 205.5 };
/** z23c's trap (9836.93): the boat's place; the bot within the caught one's blow, its stand then (2, 34, 177). */
const BOAT = { x: 2.79, y: 34, z: 175.06 };
/** ENDER23A_STAND_AT "x,z": where the bot stands in `stand` (within the blow: less than 1.92 off the boat's middle on both axes). */
const STAND_AT = (process.env.ENDER23A_STAND_AT ?? "3.3,176.7").split(",").map(Number);
const STAND_START = { x: STAND_AT[0], y: 34, z: STAND_AT[1] };
/** Where z23c's escape began (9839.0, its first hurt in it: (3.8, 29.7, 178.1)). */
const LAVA_IN = { x: 3.8, y: 29.7, z: 178.1 };
const AROUND = `x=${K.x0 - 48},y=0,z=${K.z0 - 48},dx=${K.x1 - K.x0 + 96},dy=128,dz=${K.z1 - K.z0 + 96}`;
/** z23c's inventory at 163.9 min: the hotbar as it was (slot 2 empty), the rest in the bag; worn: golden helmet, iron, a shield. */
const HOTBAR: Array<[number, string, number]> = [[0, "oak_boat", 1], [1, "stone_pickaxe", 1], [3, "bow", 1], [4, "netherrack", 52], [5, "netherrack", 64], [6, "netherrack", 8], [7, "iron_pickaxe", 1], [8, "cobblestone", 34]];
const BAG: Array<[string, number]> = [
  ["iron_sword", 1], ["water_bucket", 1], ["cooked_beef", 16], ["cooked_porkchop", 12], ["cooked_mutton", 7], ["cooked_chicken", 4], ["cobbled_deepslate", 16], ["oak_log", 9], ["shield", 1], ["shield", 1],
  ["birch_boat", 1], ["iron_helmet", 1], ["coal", 32], ["iron_ingot", 10], ["arrow", 7], ["feather", 17], ["gold_nugget", 8], ["furnace", 1], ["crafting_table", 1], ["flint_and_steel", 1],
  ["string", 1], ["stick", 4], ["raw_iron", 1], ["birch_door", 3]
];

let arena: Arena;
let deaths = 0;
let lastDeath = 0;
let backup: SiteFixture | null = null;
let laid = false;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (v: number): number => Math.round(v * 10) / 10;
const key = (p: { x: number; y: number; z: number }): string => `${p.x},${p.y},${p.z}`;

/** The fixture's floating gravel: gravel with air, fire or lava under it (the run's world kept them; a lay lets them fall). */
const FREE = /^minecraft:(air|cave_air|lava|fire)/;
function fixtureFloating(): Vec3[] {
  const out: Vec3[] = [];
  for (const [y, z, runs] of SITE.rows) {
    for (const [dx, length, i] of runs) {
      if (!SITE.palette[i].startsWith("minecraft:gravel")) continue;
      for (let k = 0; k < length; k++) {
        const p = new Vec3(K.x0 + dx + k, y, z);
        const under = fixtureAt(p.offset(0, -1, 0));
        if (under && FREE.test(`minecraft:${under.name}`)) out.push(p);
      }
    }
  }
  return out;
}
const FLOATING = fixtureFloating();
const BAND_CELLS: Vec3[] = BAND.flatMap(([z, y, x0, x1]) => Array.from({ length: x1 - x0 + 1 }, (_, i) => new Vec3(x0 + i, y, z)));

/** With an active rep: where the instrumentation's lines go. */
let sink: ((kind: string, line: string) => void) | null = null;
const t0 = { v: Date.now() };
const at = (): string => `${r1((Date.now() - t0.v) / 1000)}s`;
function who(): string {
  const stack = new Error().stack ?? "";
  return stack
    .split("\n")
    .slice(2)
    .filter((l) => /src[\\/]body|pathfinder|clutch|physics/.test(l) && !/enderGravel23a/.test(l))
    .slice(0, 4)
    .map((l) => (/([A-Za-z0-9_.]+\.(?:ts|js)):(\d+)/.exec(l) ?? ["", "?", "?"]).slice(1).join(":"))
    .join(" < ");
}

function instrument(): void {
  const bot = arena.bot;
  const client = bot._client as unknown as { write(name: string, data: Record<string, unknown>): void };
  const write = client.write.bind(client);
  client.write = (name: string, data: Record<string, unknown>): void => {
    if (sink && (name === "block_place" || name === "held_item_slot" || name === "use_item")) {
      const what = name === "held_item_slot" ? `slot ${String(data.slotId)}` : name === "block_place" ? `at ${JSON.stringify(data.location)} face ${String(data.direction)} hand ${String(data.hand)} holding ${bot.heldItem?.name ?? "nothing"}` : `hand ${String(data.hand)} holding ${bot.heldItem?.name ?? "nothing"}`;
      sink("packet", `${at()} ${name} ${what} [${who()}]`);
    }
    write(name, data);
  };
  const pf = bot.pathfinder as unknown as { setGoal(goal: unknown, dynamic?: boolean): void };
  const setGoal = pf.setGoal.bind(pf);
  pf.setGoal = (goal: unknown, dynamic?: boolean): void => {
    if (sink && goal) sink("goal", `${at()} ${(goal as { constructor?: { name?: string } }).constructor?.name ?? "goal"} ${JSON.stringify(goal, (k, v) => (k === "entity" || k === "bot" ? undefined : typeof v === "number" ? Math.round(v * 10) / 10 : v)).slice(0, 80)} [${who()}]`);
    setGoal(goal, dynamic);
  };
  bot.on("blockUpdate", (old, now) => {
    if (!sink || !old || !now) return;
    const p = now.position;
    if (p.x < BAND_BOX.x0 || p.x > BAND_BOX.x1 || p.y < BAND_BOX.y0 || p.y > BAND_BOX.y1 || p.z < BAND_BOX.z0 || p.z > BAND_BOX.z1) return;
    if (old.name === now.name) return;
    sink("block", `${at()} ${key(p)} ${old.name}>${now.name}`);
  });
  for (const e of ["lava_guard", "lava_escape", "boat_down", "clutch_drop", "enderman_watch", "fall", "floating_refused", "fight_floor_wait"]) {
    bot.on(e as never, ((d: unknown) => {
      if (sink) sink(e, `${at()} ${typeof d === "string" ? d : JSON.stringify(d)}`.slice(0, 320));
    }) as never);
  }
  bot.on("reaction_start" as never, ((d: { name: string; why: string }) => sink?.("reaction", `${at()} ${d.name}: ${d.why}`.slice(0, 240))) as never);
  bot.on("reaction_end" as never, ((d: { name: string; outcome: string }) => sink?.("reaction", `${at()} end ${d.name}: ${d.outcome}`.slice(0, 300))) as never);
}

before(async () => {
  arena = await openArena("Ender23aBot");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
    lastDeath = Date.now();
  });
  instrument();
});

after(async () => {
  sink = null;
  arena?.body.reflexes.stop();
  fallingFloorKnobs.on = true;
  fallingFloorKnobs.wide = true;
  trapStandKnobs.onFoot = true;
  edgeRoomKnobs.headRoom = true;
  floatingFloorKnobs.noPlace = true;
  floatingFloorKnobs.noDig = true;
  floatingFloorKnobs.stepOff = true;
  atHandStepKnobs.on = true;
  fightFloorKnobs.plan = true;
  fightFloorKnobs.wait = true;
  fightFloorKnobs.drops = true;
  if (arena) {
    setPerception(arena.bot, OPEN);
    setEndRun(arena.bot, false);
    await nether(`kill @e[type=!minecraft:player,${AROUND}]`).catch(() => undefined);
    if (backup) {
      await park();
      await laySite(nether, backup).catch((e: unknown) => console.log(`${TAG}: the lay back failed: ${String(e)}`));
    }
    await unloadSite(nether, SITE).catch(() => undefined);
    await arena.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
    await sleep(1500);
    await arena.reset().catch(() => undefined);
    await arena.close();
  }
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

/** On a barrier over the box, its chunks at the client. */
async function park(): Promise<void> {
  const bot = arena.bot;
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`fill ${PARK.x - 1.5} ${PARK.y} ${PARK.z - 1.5} ${PARK.x + 1.5} ${PARK.y + 2} ${PARK.z + 1.5} minecraft:air`).catch(() => undefined);
  await nether(`setblock ${Math.floor(PARK.x)} ${PARK.y - 1} ${Math.floor(PARK.z)} minecraft:barrier`);
  await nether(`tp ${bot.username} ${PARK.x} ${PARK.y} ${PARK.z} 180 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - PARK.x) < 0.1 && Math.abs(bot.entity.position.z - PARK.z) < 0.1, "parked", 30000);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the box's chunks at the client", 60000);
  await sleep(500);
}

/** Gravel floating as the run's world had it: each on a barrier, the barrier then taken out with no update (strict). */
async function layFloating(cells: Vec3[]): Promise<number> {
  const set = new Set(cells.map(key));
  const footed = cells.filter((c) => !set.has(key(c.offset(0, -1, 0))));
  for (const c of footed) await nether(`setblock ${c.x} ${c.y - 1} ${c.z} minecraft:barrier`);
  for (const c of [...cells].sort((a, b) => a.y - b.y)) await nether(`setblock ${c.x} ${c.y} ${c.z} minecraft:gravel`);
  await sleep(700);
  for (const c of footed) {
    const under = fixtureAt(c.offset(0, -1, 0))?.name ?? "air";
    await nether(`setblock ${c.x} ${c.y - 1} ${c.z} minecraft:${under === "lava" ? "lava" : under === "cave_air" ? "cave_air" : "air"} strict`);
  }
  await sleep(1500);
  return cells.filter((c) => arena.bot.blockAt(c)?.name !== "gravel").length;
}

/** The place as the case wants it: the fixture (its floating gravel left to layFloating), then the floating gravel. */
async function putBack(name: "band" | "escape"): Promise<string> {
  const bot = arena.bot;
  await park();
  if (!backup) backup = readClientBox(bot, K, "23a-testworld-back");
  if (!laid) {
    await laySite(nether, SITE);
    laid = true;
    await sleep(2000);
  }
  await nether(`kill @e[type=!minecraft:player,${AROUND}]`).catch(() => undefined);
  const floating = name === "band" ? [...FLOATING, ...BAND_CELLS] : FLOATING;
  const keep = new Set(floating.map(key));
  // The band's cells in the escape case as the fixture has them (air, the cobblestone); in the band case laid by layFloating.
  const seen = (p: Vec3): { name: string } | null => (keep.has(key(p)) ? { name: "gravel" } : bot.blockAt(p));
  const patched = await patchSite(nether, SITE, seen, 3, 1200);
  const missing = await layFloating(floating);
  await nether(`kill @e[type=!minecraft:player,${AROUND}]`).catch(() => undefined);
  return `patched ${patched.join("+")}, floating ${floating.length} (${missing} not standing)`;
}

async function giveKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000).catch(() => undefined);
  const said: string[] = [];
  const give = async (c: string): Promise<void> => {
    const reply = await arena.cmd(c);
    if (!/^Replaced/.test(reply)) said.push(`${c}: ${reply}`);
  };
  for (const [slot, item, n] of HOTBAR) await give(`item replace entity {bot} hotbar.${slot} with minecraft:${item} ${n}`);
  for (let i = 0; i < BAG.length; i++) await give(`item replace entity {bot} inventory.${i} with minecraft:${BAG[i][0]} ${BAG[i][1]}`);
  if (said.length) console.log(`${TAG}: the kit: ${said.join(" | ")}`);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[44]?.name === "cobblestone" && bot.inventory.items().length >= HOTBAR.length + BAG.length, "the kit", 10000).catch((e: unknown) => {
    throw new Error(`${String(e)}: ${bot.inventory.slots.map((it, i) => (it ? `${i}:${it.name}x${it.count}` : "")).filter(Boolean).join(" ")}`);
  });
  bot.setQuickBarSlot(7);
  await readyShield(bot).catch(() => false);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 18, "health and food", 8000).catch(() => undefined);
}

function setArm(arm: string): void {
  const on = arm === "fix" || arm === "final" || arm === "a2";
  fallingFloorKnobs.on = on;
  fallingFloorKnobs.wide = on;
  trapStandKnobs.onFoot = on || arm === "foot";
  edgeRoomKnobs.headRoom = on;
  floatingFloorKnobs.noPlace = on;
  floatingFloorKnobs.noDig = on;
  floatingFloorKnobs.stepOff = on;
  atHandStepKnobs.on = arm === "fix" || arm === "a2";
  // 23a3 (fightEdge.ts): the fight's floor rules, the fix's alone.
  fightFloorKnobs.plan = arm === "fix";
  fightFloorKnobs.wait = arm === "fix";
  fightFloorKnobs.drops = arm === "fix";
}

/** After a death in the rep before: the watch's quiet time (not hurt for 10 s) over, and the client's fire flag gone. */
async function settle(): Promise<void> {
  const bot = arena.bot;
  const since = Date.now() - lastDeath;
  if (lastDeath && since < 15_000) await sleep(15_000 - since);
  await eventually(() => !!bot.entity && !onFire(bot.entity), "not burning", 12_000).catch(() => {
    // The server sends no flag of a respawned player that is not burning: the client's last one (in the lava) stays.
    const m = bot.entity.metadata as unknown as unknown[];
    if (typeof m[0] === "number") m[0] = (m[0] as number) & ~1;
    console.log(`${TAG}: the client's fire flag cleared after the respawn`);
  });
}

const endermen = (): Entity[] => Object.values(arena.bot.entities).filter((e) => e.name === "enderman");

interface Row {
  case: string;
  arm: string;
  rep: number;
  setup: string;
  seconds: number;
  died: boolean;
  lowest: number;
  intoLava: number | null;
  lavaHurts: number;
  out: boolean;
  calls: number;
  cut: { s: number; at: string; floor: string; falling: string | null } | null;
  /** Every hunt's start: when, where, the floor, the falling floor's and the narrow place's reading (the arm's). */
  hunts: string[];
  held: string[];
  reactions: string[];
  fell: number;
  firstFell: string | null;
  lines: Record<string, string[]>;
  end: string;
  /** 23a2 `hand`: the first stand off the band (s), the time on it (s), the time on it with a zombie within 3 (s), the zombies killed. */
  band?: { offS: number | null; onS: number; onAtHandS: number; longestS: number; killed: number; first: string | null; centreS?: number };
  /**
   * 23a3 `hand`: the zombies' blows (all; within 2 of an edge over lava; on a floating floor; the first 12: when, where, the
   * edge's distance, "band"), the fight's length (s to the last zombie's death, null: not all died). And band.centreS: the time
   * with the feet's own cell over a floating floor (band.onS counts the box's columns: on the ridge's rim beside the band too).
   */
  blows?: { all: number; nearLava: number; onBand: number; at: string[]; fightS: number | null };
}

function newRow(name: string, arm: string, rep: number, setup: string): Row {
  return { case: name, arm, rep, setup, seconds: 0, died: false, lowest: arena.bot.health, intoLava: null, lavaHurts: 0, out: false, calls: 0, cut: null, hunts: [], held: [], reactions: [], fell: 0, firstFell: null, lines: {}, end: "" };
}

const t0Dead = (): boolean => !arena.bot.entity || arena.bot.health <= 0;

/**
 * 23a3: the distance across from `p` to the nearest edge over lava within 3: a column open from the floor's level (no block at
 * the feet's level, none down to the lava within 10, no water) down to lava or fire; null with none.
 */
function lavaEdgeNear(lookup: (c: Vec3) => { name: string; boundingBox: string } | null, p: Vec3): number | null {
  const top = Math.floor(p.y + 0.2) - 1;
  let best: number | null = null;
  for (let x = Math.floor(p.x) - 3; x <= Math.floor(p.x) + 3; x++) {
    for (let z = Math.floor(p.z) - 3; z <= Math.floor(p.z) + 3; z++) {
      if (lookup(new Vec3(x, top + 1, z))?.boundingBox === "block") continue;
      let open = false;
      for (let dy = 0; dy <= 10; dy++) {
        const b = lookup(new Vec3(x, top - dy, z));
        if (!b || b.name === "water") break;
        if (/^(lava|fire|soul_fire)$/.test(b.name)) {
          open = true;
          break;
        }
        if (b.boundingBox === "block") break;
      }
      if (!open) continue;
      const dx = Math.max(x - p.x, 0, p.x - (x + 1));
      const dz = Math.max(z - p.z, 0, p.z - (z + 1));
      const d = Math.hypot(dx, dz);
      if (best === null || d < best) best = d;
    }
  }
  return best === null ? null : r1(best);
}

/** The rep's listeners: the instrumentation's lines kept, the lava and the health watched. */
function watch(row: Row): () => void {
  const bot = arena.bot;
  t0.v = Date.now();
  sink = (kind, line) => {
    const list = (row.lines[kind] ??= []);
    if (kind === "block" && /gravel>(air|cave_air|lava)/.test(line)) {
      row.fell += 1;
      row.firstFell ??= line;
    }
    if (list.length < 40) list.push(line);
    if (kind === "reaction") row.reactions.push(line);
    if (kind === "reaction" && /^\S+ endermen: /.test(line)) {
      const p = bot.entity.position;
      const cell = new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z));
      const falling = fallingFloorUnder((c) => bot.blockAt(c), cell, bot.health);
      row.hunts.push(`${at()} at ${r1(p.x)},${r1(p.y)},${r1(p.z)} on ${bot.blockAt(cell.offset(0, -1, 0))?.name ?? "?"}; falling: ${falling ?? "no"}; narrow: ${narrowFooting(bot) ?? "no"}`);
    }
    if (kind === "reaction" && / endermen: /.test(line) && !row.cut) {
      const p = bot.entity.position;
      const cell = new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z));
      row.cut = { s: r1((Date.now() - t0.v) / 1000), at: `${r1(p.x)},${r1(p.y)},${r1(p.z)}`, floor: bot.blockAt(cell.offset(0, -1, 0))?.name ?? "?", falling: fallingFloorUnder((c) => bot.blockAt(c), cell, bot.health) };
    }
  };
  let last = bot.health;
  const onHealth = (): void => {
    row.lowest = Math.min(row.lowest, bot.health);
    if (bot.health < last - 0.01 && bot.entity && inLavaNow(bot)) row.lavaHurts += 1;
    last = bot.health;
  };
  // The last 40 ticks before the body first came into the lava: where, on the ground or not, the keys.
  const ring: string[] = [];
  const onTick = (): void => {
    if (!bot.entity) return;
    const e = bot.entity;
    const keys = (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((k) => bot.controlState[k]).map((k) => k[0]).join("");
    ring.push(`${at()} ${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)}${e.onGround ? " g" : ""} ${keys} v${e.velocity.y.toFixed(2)}`);
    if (ring.length > 40) ring.shift();
    if (row.intoLava === null && inLavaNow(bot)) {
      row.intoLava = r1((Date.now() - t0.v) / 1000);
      row.lines.before = [...ring];
    }
  };
  bot.on("physicsTick", onTick);
  bot.on("health", onHealth);
  return () => {
    sink = null;
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("health", onHealth);
  };
}

async function band(arm: string, rep: number): Promise<Row> {
  const bot = arena.bot;
  await quiet();
  await settle();
  setArm(arm);
  const setup = await putBack("band");
  await giveKit();
  setPerception(bot, OPEN);
  resetEndermanWatch(bot);
  setEndRun(bot, true);
  await nether(`tp ${bot.username} ${START.x} ${START.y} ${START.z} ${START.yaw} -10`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.z - START.z) < 0.2, "on the band", 15000);
  await nether(`kill @e[type=!minecraft:player,${AROUND}]`).catch(() => undefined);
  setPerception(bot, VANILLA);
  const row = newRow("band", arm, rep, setup);
  const deathsBefore = deaths;
  const stop = watch(row);
  const sweep = setInterval(() => {
    void nether(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:falling_block,type=!#minecraft:boat,tag=!${TAG},${AROUND}]`).catch(() => undefined);
  }, 2500);
  let target: Entity | null = null;
  try {
    const known = new Set(endermen().map((e) => e.id));
    await nether(`summon minecraft:enderman ${ENDERMAN.x + 0.5} ${ENDERMAN.y} ${ENDERMAN.z + 0.5} {PersistenceRequired:1b,Tags:["${TAG}"]}`);
    await eventually(() => (target = endermen().find((e) => !known.has(e.id)) ?? null) !== null, "the enderman", 8000).catch(() => undefined);
    arena.body.reflexes.start();
    // The watch between programs first: the hunt where z23c's began, or held there.
    await eventually(() => row.cut !== null || heldLog(bot).some((h) => /narrow/.test(h)), "the hunt or the hold", 6000).catch(() => undefined);
    const started = Date.now();
    while (Date.now() - started < BAND_MS && deaths === deathsBefore && row.calls < 8) {
      row.calls += 1;
      const running = arena.body.runProgram(`return await mc.goTo({ x: ${GOAL.x}, y: ${GOAL.y}, z: ${GOAL.z} }, { timeoutMs: 60000 });`, { timeoutMs: Math.max(5000, BAND_MS - (Date.now() - started)) });
      const r = await running;
      sink?.("program", `${at()} ${r.status}: ${r.error ? `${r.error.code}: ${r.error.message.slice(0, 160)}` : JSON.stringify(r.value).slice(0, 120)}`);
      if (r.status === "ok") {
        row.end = "arrived";
        break;
      }
      await sleep(500);
    }
    // Arrived: the watch between programs a while, for a hunt from where the walk took the bot (off the band).
    if (row.end === "arrived" && deaths === deathsBefore && !t0Dead()) {
      const hunts = row.hunts.length;
      await eventually(() => row.hunts.length > hunts || deaths !== deathsBefore, "a hunt from where it arrived", AFTER_MS).catch(() => undefined);
    }
    await eventually(() => arena.body.reflexes.reacting === null, "the reactions over", 60000).catch(() => undefined);
  } finally {
    clearInterval(sweep);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    stop();
    setPerception(bot, OPEN);
  }
  row.died = deaths !== deathsBefore;
  row.seconds = r1((Date.now() - t0.v) / 1000);
  row.lowest = r1(row.lowest);
  row.held = heldLog(bot).slice(-8);
  const t = target as Entity | null;
  const alive = t !== null && !!bot.entities[t.id];
  row.end ||= `${row.died ? "dead" : "alive"} at ${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)}; the enderman ${alive ? "alive" : "gone"}`;
  console.log(`ROW23A ${JSON.stringify(row)}`);
  return row;
}

async function stand(arm: string, rep: number): Promise<Row> {
  const bot = arena.bot;
  await quiet();
  await settle();
  setArm(arm);
  const setup = await putBack("band");
  await giveKit();
  setPerception(bot, OPEN);
  resetEndermanWatch(bot);
  // The watch's new book (its passengers' listener) before the summon: the server says the boat's rider once, as it spawns.
  heldLog(bot);
  setEndRun(bot, true);
  await nether(`tp ${bot.username} ${STAND_START.x} ${STAND_START.y} ${STAND_START.z} facing ${BOAT.x} ${BOAT.y + 1.5} ${BOAT.z}`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.z - STAND_START.z) < 0.2, "on the band", 15000);
  await nether(`kill @e[type=!minecraft:player,${AROUND}]`).catch(() => undefined);
  setPerception(bot, VANILLA);
  const row = newRow("stand", arm, rep, setup);
  const deathsBefore = deaths;
  const stop = watch(row);
  const sweep = setInterval(() => {
    void nether(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:falling_block,type=!#minecraft:boat,tag=!${TAG},${AROUND}]`).catch(() => undefined);
  }, 2500);
  let target: Entity | null = null;
  try {
    const known = new Set(endermen().map((e) => e.id));
    await nether(`summon minecraft:oak_boat ${BOAT.x} ${BOAT.y} ${BOAT.z} {Tags:["${TAG}"],Passengers:[{id:"minecraft:enderman",PersistenceRequired:1b,Tags:["${TAG}"]}]}`);
    await eventually(() => (target = endermen().find((e) => !known.has(e.id)) ?? null) !== null, "the enderman in the boat", 8000).catch(() => undefined);
    arena.body.reflexes.start();
    const started = Date.now();
    while (Date.now() - started < STAND_MS && deaths === deathsBefore) {
      if (row.cut && arena.body.reflexes.reacting === null && Date.now() - started > 3000) break;
      await sleep(200);
    }
    await eventually(() => arena.body.reflexes.reacting === null, "the reactions over", 20000).catch(() => undefined);
  } finally {
    clearInterval(sweep);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    stop();
    setPerception(bot, OPEN);
  }
  row.died = deaths !== deathsBefore;
  row.seconds = r1((Date.now() - t0.v) / 1000);
  row.lowest = r1(row.lowest);
  row.held = heldLog(bot).slice(-8);
  const t = target as Entity | null;
  const alive = t !== null && !!bot.entities[t.id];
  row.end = `${row.died ? "dead" : "alive"} at ${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)}; the enderman ${t === null ? "never seen" : alive ? "alive" : "gone"}`;
  console.log(`ROW23A ${JSON.stringify(row)}`);
  return row;
}

const zombies = (): Entity[] => Object.values(arena.bot.entities).filter((e) => e.name === "zombie" && e.isValid !== false);

/** 23a2: two zombies at hand on the band over the lava, the bot on it in the run's kit (`handlow`: one baby zombie, HAND_LOW health). */
async function hand(arm: string, rep: number, low: boolean): Promise<Row> {
  const bot = arena.bot;
  await quiet();
  await settle();
  setArm(arm);
  const setup = await putBack("band");
  await giveKit();
  setPerception(bot, OPEN);
  resetEndermanWatch(bot);
  setEndRun(bot, true);
  await nether(`tp ${bot.username} ${START.x} ${START.y} ${START.z} -45 10`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.z - START.z) < 0.2, "on the band", 15000);
  await nether(`kill @e[type=!minecraft:player,${AROUND}]`).catch(() => undefined);
  setPerception(bot, VANILLA);
  const row = newRow(low ? "handlow" : "hand", arm, rep, setup);
  const band = { offS: null as number | null, onS: 0, onAtHandS: 0, longestS: 0, killed: 0, first: null as string | null, centreS: 0 };
  row.band = band;
  const blows = { all: 0, nearLava: 0, onBand: 0, at: [] as string[], fightS: null as number | null };
  row.blows = blows;
  const deathsBefore = deaths;
  const stop = watch(row);
  const sweep = setInterval(() => {
    void nether(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:falling_block,type=!#minecraft:boat,tag=!${TAG},${AROUND}]`).catch(() => undefined);
  }, 2500);
  const ours = new Set<number>();
  // 23a3: every blow of one of the rep's zombies, where the bot stood.
  const lookAt = (c: Vec3): ReturnType<typeof bot.blockAt> => bot.blockAt(c);
  const onHurt = (e: Entity, source?: Entity): void => {
    if (e !== bot.entity || !source || !ours.has(source.id)) return;
    const p = bot.entity.position;
    const edge = lavaEdgeNear(lookAt, p);
    const onBand = !!floatingFloorAt(lookAt, p);
    blows.all += 1;
    if (edge !== null && edge <= 2) blows.nearLava += 1;
    if (onBand) blows.onBand += 1;
    if (blows.at.length < 12) blows.at.push(`${at()} ${r1(p.x)},${r1(p.y)},${r1(p.z)} edge ${edge ?? "-"}${onBand ? " band" : ""}`);
  };
  bot.on("entityHurt" as never, onHurt as never);
  try {
    const known = new Set(zombies().map((e) => e.id));
    const mobs = low ? [HAND_BABY] : HAND_MOBS;
    for (const m of mobs) await summonArmed((c) => nether(c), `summon minecraft:zombie ${m.x} ${m.y} ${m.z} {PersistenceRequired:1b,CanPickUpLoot:0b,${low ? "IsBaby:1b,NoAI:1b," : ""}Tags:["${TAG}"]}`);
    await eventually(() => zombies().filter((e) => !known.has(e.id)).length >= mobs.length, "the zombies", 8000).catch(() => undefined);
    for (const e of zombies()) if (!known.has(e.id)) ours.add(e.id);
    if (low) {
      await arena.cmd(`damage {bot} ${20 - HAND_LOW} minecraft:magic`);
      await eventually(() => bot.health <= HAND_LOW + 0.5, `health ${HAND_LOW}`, 5000).catch(() => undefined);
    }
    arena.body.reflexes.start();
    if (low) {
      await eventually(() => row.reactions.length > 0, "the first reaction", 2000).catch(() => undefined);
      await nether(`data merge entity @e[type=minecraft:zombie,tag=${TAG},${AROUND},limit=1] {NoAI:0b}`);
    }
    const lookup = (p: Vec3): ReturnType<typeof bot.blockAt> => bot.blockAt(p);
    const started = Date.now();
    let since: number | null = null;
    let quietSince = 0;
    while (Date.now() - started < HAND_MS && deaths === deathsBefore && !t0Dead()) {
      const p = bot.entity.position;
      const onBand = bot.entity.onGround && !!floatingFloorAt(lookup, p);
      if (bot.entity.onGround && floatingFloorAt(lookup, { x: Math.floor(p.x) + 0.5, y: p.y, z: Math.floor(p.z) + 0.5 })) band.centreS += 0.1;
      if (onBand) {
        since ??= Date.now();
        band.onS += 0.1;
        band.longestS = Math.max(band.longestS, (Date.now() - since) / 1000);
        if (zombies().some((e) => ours.has(e.id) && e.position.distanceTo(p) <= 3)) band.onAtHandS += 0.1;
      } else since = null;
      if (band.offS === null && bot.entity.onGround && !onBand) band.offS = r1((Date.now() - t0.v) / 1000);
      band.first ??= row.reactions[0] ?? null;
      const left = zombies().filter((e) => ours.has(e.id)).length;
      if (left === 0 && ours.size > 0) blows.fightS ??= r1((Date.now() - t0.v) / 1000);
      if (left === 0 && arena.body.reflexes.reacting === null) {
        quietSince ||= Date.now();
        if (Date.now() - quietSince > 2000) break;
      } else quietSince = 0;
      await sleep(100);
    }
    await eventually(() => arena.body.reflexes.reacting === null || deaths !== deathsBefore, "the reactions over", 20000).catch(() => undefined);
  } finally {
    clearInterval(sweep);
    bot.removeListener("entityHurt" as never, onHurt as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    stop();
    setPerception(bot, OPEN);
  }
  row.died = deaths !== deathsBefore;
  row.seconds = r1((Date.now() - t0.v) / 1000);
  row.lowest = r1(row.lowest);
  band.onS = r1(band.onS);
  band.onAtHandS = r1(band.onAtHandS);
  band.centreS = r1(band.centreS);
  band.longestS = r1(band.longestS);
  band.killed = [...ours].filter((id) => !bot.entities[id]).length;
  row.end = `${row.died ? "dead" : "alive"} at ${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)}; zombies left ${[...ours].filter((id) => !!bot.entities[id]).length}`;
  console.log(`ROW23A ${JSON.stringify(row)}`);
  await nether(`kill @e[type=minecraft:zombie,${AROUND}]`).catch(() => undefined);
  return row;
}

async function escape(arm: string, rep: number): Promise<Row> {
  const bot = arena.bot;
  await quiet();
  await settle();
  setArm(arm);
  const setup = await putBack("escape");
  await giveKit();
  resetEndermanWatch(bot);
  setEndRun(bot, true);
  setPerception(bot, VANILLA);
  const row = newRow("escape", arm, rep, setup);
  const deathsBefore = deaths;
  const stop = watch(row);
  const sweep = setInterval(() => {
    void nether(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:falling_block,${AROUND}]`).catch(() => undefined);
  }, 2500);
  try {
    await nether(`tp ${bot.username} ${LAVA_IN.x} ${LAVA_IN.y} ${LAVA_IN.z} 90 0`);
    arena.body.reflexes.start();
    const started = Date.now();
    let outSince = 0;
    while (Date.now() - started < ESCAPE_MS && deaths === deathsBefore) {
      const out = !!bot.entity && !inLavaNow(bot) && bot.entity.onGround && arena.body.reflexes.reacting === null;
      if (out) {
        outSince ||= Date.now();
        if (Date.now() - outSince > 2000) break;
      } else outSince = 0;
      await sleep(100);
    }
  } finally {
    clearInterval(sweep);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    stop();
    setPerception(bot, OPEN);
  }
  row.died = deaths !== deathsBefore;
  row.out = !row.died && !!bot.entity && !inLavaNow(bot);
  row.seconds = r1((Date.now() - t0.v) / 1000);
  row.lowest = r1(row.lowest);
  row.end = `${row.died ? "dead" : row.out ? "out" : "in the lava"} at ${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)}`;
  console.log(`ROW23A ${JSON.stringify(row)}`);
  return row;
}

describe("23a: z23c's gravel band over the lava sea, and the way out of its pit", () => {
  for (let rep = 1; rep <= REPS; rep++) {
    for (const arm of ARMS) {
      test(`band ${arm} ${rep}: mc.goTo north along the band, a calm enderman 26 off on the ridge`, { skip: !CASES.includes("band"), timeout: BAND_MS + 240_000 }, async () => {
        const row = await band(arm, rep);
        if (ASSERT && arm === "fix") assert.ok(!row.died && row.intoLava === null, `the fix: alive, never in the lava: ${row.end}`);
      });
      test(`stand ${arm} ${rep}: z23c's catch on the band, the bot in the rider's blow, its stand (2, 34, 177) with no floor`, { skip: !CASES.includes("stand"), timeout: STAND_MS + 240_000 }, async () => {
        const row = await stand(arm, rep);
        if (ASSERT && arm === "fix") assert.ok(!row.died && row.intoLava === null, `the fix: alive, never in the lava: ${row.end}`);
      });
      for (const low of [false, true]) {
        test(`${low ? "handlow" : "hand"} ${arm} ${rep}: two zombies at hand on the band over the lava (23a2)`, { skip: !CASES.includes(low ? "handlow" : "hand"), timeout: HAND_MS + 240_000 }, async () => {
          const row = await hand(arm, rep, low);
          if (ASSERT && arm === "fix") assert.ok(!row.died && row.intoLava === null, `the fix: alive, never in the lava: ${row.end}`);
        });
      }
      test(`escape ${arm} ${rep}: in the pit's lava at (3.8, 29.7, 178.1)`, { skip: !CASES.includes("escape"), timeout: ESCAPE_MS + 240_000 }, async () => {
        const row = await escape(arm, rep);
        if (ASSERT && arm === "fix") assert.ok(!row.died, `the fix: out alive: ${row.end}`);
      });
    }
  }
});
