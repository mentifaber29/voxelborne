// Round float1 on the server (docs/phases/float1.md): tobycm1 run 10-r2's give-up (129.9 min) laid again at its own place from
// the fixture float1-10r2 (the run's last ServerReplay piece at 360 s: the box x -110..-62, y 26..60, z -182..-124 of the
// Nether, before the walk dug its shaft down). The bot stood on one gravel block at (-82, 31, -159), lava under it and round
// it, the fortress's pillar three blocks west; 23a refused every block, the step off on foot found none ("no floor that
// holds within 6 on foot", about ten times), the model's programs said "had no effect" and it gave up with 14 pearls.
//   trapped  the place as the run left it (the shaft the walk dug, recording 379 to 386 s, made air again), every floating
//            gravel of the fixture laid on a barrier taken out with `setblock ... strict`; the bot on the gravel where it
//            stood, (-81.52, 32, -158.42), the run's kit (14 ender pearls, 236 netherrack, a golden helmet and iron), an End
//            run, vanilla perception, the reflexes on, no program. Up to TRAP_MS. Measured: off it or not (the first stand on
//            a floor that holds), how (the reaction's words), the pearls thrown, health, lava, deaths.
//   place    the same, and the model's program of 10-r2 (`mc.place("netherrack", {x: -82, y: 32, z: -161})`) run at once and
//            again every PLACE_GAP_MS while the bot is on the gravel, PLACE_CALLS times at most: each program's outcome and
//            error, how long after the first the body began its way off.
//   jump     as `trapped`, with one netherrack block set into the lava at (-80, 31, -159), two cells east of the gravel's
//            (south, at (-82, 31, -157), the walk's hanging netherrack at (-82, 34, -158) is over the gap: no jump there):
//            a simple jump over one cell of lava (10c: allowed there), which 23a's way on foot does not take (no lava on its
//            way) and the walk's planner does. Measured as `trapped`.
//   walk     the fixture as it is (the place before the walk), the bot where 10-r2's walk began, (-102.5, 46, -131.5), the
//            run's `mc.goTo({x: -87, y: 32, z: -179}, {range: 12, timeoutMs: 90000})`, the reflexes on: whether the walk
//            comes onto the gravel as 10-r2's did, the staged walk's rounds. Not reproduced (docs/phases/float1.md 4.3): the
//            arms do not differ here, the case says how the walk goes in the fixture.
//   walk2    as `walk` from where 10-r2's descent began, (-81.5, 48, -155.5) (its state at 7581 s; the corner lines of the
//            drops at (-82, 37..35, -158) and (-82, 32, -159) from then on). Not reproduced either.
// Arms (FLOAT1_ARMS, "line,fix"): line: float1Knobs (ways, cut) false, 23a's rules on (10-r2's code); fix: both on.
// FLOAT1_CASES ("trapped,place,jump"; "walk", "walk2" too), FLOAT1_REPS (3). One ROWF1 line a rep. Asserted (FLOAT1_ASSERT, default on): the fix
// off the gravel alive in `trapped`, `place` and `jump`, and every place program's error in the fix names the cut.
// Run: npm run test:file -- --keep src/body/float1.itest.ts
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { setEndRun } from "./bowLock";
import { float1Knobs, floatingFloorAt, noteWayOff } from "./floatingFloor";
import { inLavaNow } from "./lavaEscape";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { laySite, patchSite, readClientBox, readSite, siteLookup, unloadSite } from "./testing/siteFixture";

const CASES = (process.env.FLOAT1_CASES ?? "trapped,place,jump").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.FLOAT1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((a) => a === "line" || a === "fix");
const REPS = Number(process.env.FLOAT1_REPS ?? 3);
const ASSERT = process.env.FLOAT1_ASSERT !== "0";
const TRAP_MS = Number(process.env.FLOAT1_TRAP_MS ?? 40_000);
const PLACE_GAP_MS = Number(process.env.FLOAT1_PLACE_GAP_MS ?? 3_000);
const PLACE_CALLS = Number(process.env.FLOAT1_PLACE_CALLS ?? 6);
const WALK_MS = Number(process.env.FLOAT1_WALK_MS ?? 100_000);
const TAG = "float1";

const SITE = readSite("float1-10r2");
const K = SITE.kept;
const fixtureAt = siteLookup(SITE);
/** Where 10-r2 stood (its state lines from 387 s on), on the gravel at (-82, 31, -159). */
const ON_GRAVEL = { x: -81.52, y: 32, z: -158.42 };
const GRAVEL = new Vec3(-82, 31, -159);
/** `jump`: a floor that holds two cells east of the gravel, one cell of lava between, no block over the gap. */
const JUMP_TO = new Vec3(-80, 31, -159);
/** The cells the walk dug before it dropped onto the gravel (recording 379 to 386 s): air from then on. */
const DUG = [
  [-82, 35, -158], [-82, 36, -158], [-82, 37, -158], [-82, 38, -158], [-82, 39, -158], [-82, 40, -158], [-82, 41, -158], [-81, 41, -158],
  [-82, 42, -158], [-81, 42, -158], [-81, 43, -158]
].map(([x, y, z]) => new Vec3(x, y, z));
/** 10-r2's program (its first at 387 s): a block at (-82, 32, -161). */
const PLACE = `return await mc.place("netherrack", { x: -82, y: 32, z: -161 });`;
const WALK_FROM = { x: -102.5, y: 46, z: -131.5 };
const WALK_FROM2 = { x: -81.5, y: 48, z: -155.5 };
const WALK = `return await mc.goTo({ x: -87, y: 32, z: -179 }, { range: 12, timeoutMs: 90000 });`;
const PARK = { x: -66.5, y: 64, z: -128.5 };
const AROUND = `x=${K.x0 - 48},y=0,z=${K.z0 - 48},dx=${K.x1 - K.x0 + 96},dy=128,dz=${K.z1 - K.z0 + 96}`;
/** 10-r2's inventory at 129.9 min, short of what does not matter here; worn: golden helmet, iron, a shield. */
const HOTBAR: Array<[number, string, number]> = [[0, "iron_sword", 1], [1, "iron_pickaxe", 1], [2, "netherrack", 64], [3, "cooked_beef", 20], [4, "water_bucket", 1], [5, "ender_pearl", 14], [6, "birch_boat", 1], [7, "stone_pickaxe", 1], [8, "cobblestone", 9]];
const BAG: Array<[string, number]> = [
  ["netherrack", 64], ["netherrack", 64], ["netherrack", 44], ["stick", 29], ["coal", 19], ["birch_log", 17], ["gravel", 9], ["warped_wart_block", 9], ["iron_ingot", 5], ["arrow", 4],
  ["cooked_porkchop", 4], ["birch_door", 3], ["feather", 3], ["shield", 1], ["shield", 1], ["birch_boat", 1], ["birch_planks", 2], ["warped_stem", 2], ["bow", 1], ["crafting_table", 1],
  ["flint_and_steel", 1], ["furnace", 1], ["iron_helmet", 1], ["stone_sword", 1], ["warped_fungus", 1], ["white_wool", 1]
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

/** With an active rep: where the lines go. */
let sink: ((kind: string, line: string) => void) | null = null;
const t0 = { v: Date.now() };
const at = (): string => `${r1((Date.now() - t0.v) / 1000)}s`;

before(async () => {
  arena = await openArena("Float1Bot");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
    lastDeath = Date.now();
  });
  const bot = arena.bot;
  for (const e of ["floating_refused", "floating_way", "staged_walk", "partial_walked", "lava_guard", "lava_escape", "fall"]) {
    bot.on(e as never, ((...d: unknown[]) => sink?.(e, `${at()} ${d.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ")}`.slice(0, 360))) as never);
  }
  bot.on("reaction_start" as never, ((d: { name: string; why: string }) => sink?.("reaction", `${at()} ${d.name}: ${d.why}`.slice(0, 300))) as never);
  bot.on("reaction_end" as never, ((d: { name: string; outcome: string }) => sink?.("reaction", `${at()} end ${d.name}: ${d.outcome}`.slice(0, 500))) as never);
});

after(async () => {
  sink = null;
  arena?.body.reflexes.stop();
  float1Knobs.ways = true;
  float1Knobs.cut = true;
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

async function settle(): Promise<void> {
  const bot = arena.bot;
  const since = Date.now() - lastDeath;
  if (lastDeath && since < 15_000) await sleep(15_000 - since);
  await eventually(() => !!bot.entity && !onFire(bot.entity), "not burning", 12_000).catch(() => {
    const m = bot.entity.metadata as unknown as unknown[];
    if (typeof m[0] === "number") m[0] = (m[0] as number) & ~1;
  });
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

/** The place: the fixture (its floating gravel laid by layFloating), the walk's shaft dug or not. */
async function putBack(dug: boolean): Promise<string> {
  const bot = arena.bot;
  await park();
  if (!backup) backup = readClientBox(bot, K, "float1-testworld-back");
  if (!laid) {
    await laySite(nether, SITE);
    laid = true;
    await sleep(2000);
  }
  await nether(`kill @e[type=!minecraft:player,${AROUND}]`).catch(() => undefined);
  const keep = new Set(FLOATING.map(key));
  const shaft = new Set(DUG.map(key));
  // The floating gravel left to layFloating; the shaft's cells as the case has them (patched back to the fixture, then dug).
  const seen = (p: Vec3): { name: string } | null => (keep.has(key(p)) ? { name: "gravel" } : bot.blockAt(p));
  const patched = await patchSite(nether, SITE, seen, 3, 1200);
  const missing = await layFloating(FLOATING);
  if (dug) for (const c of DUG) await nether(`setblock ${c.x} ${c.y} ${c.z} minecraft:air strict`);
  await sleep(500);
  await nether(`kill @e[type=!minecraft:player,${AROUND}]`).catch(() => undefined);
  const gravel = bot.blockAt(GRAVEL)?.name ?? "?";
  return `patched ${patched.join("+")}, floating ${FLOATING.length} (${missing} not standing), shaft ${dug ? "dug" : "whole"} (${[...shaft].filter((k) => bot.blockAt(new Vec3(...(k.split(",").map(Number) as [number, number, number])))?.name === "air").length} air), the run's gravel: ${gravel}`;
}

async function giveKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000).catch(() => undefined);
  for (const [slot, item, n] of HOTBAR) await arena.cmd(`item replace entity {bot} hotbar.${slot} with minecraft:${item} ${n}`);
  for (let i = 0; i < BAG.length; i++) await arena.cmd(`item replace entity {bot} inventory.${i} with minecraft:${BAG[i][0]} ${BAG[i][1]}`);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().length >= HOTBAR.length + BAG.length, "the kit", 10000);
  bot.setQuickBarSlot(1);
  await readyShield(bot).catch(() => false);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 18, "health and food", 8000).catch(() => undefined);
}

function setArm(arm: string): void {
  const on = arm === "fix";
  float1Knobs.ways = on;
  float1Knobs.cut = on;
}

const pearls = (): number => arena.bot.inventory.items().filter((i) => i.name === "ender_pearl").reduce((n, i) => n + i.count, 0);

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
  /** When the body first stood on a floating floor (s), and on which cell. */
  onFloat: { s: number; cell: string } | null;
  /** After it: the first stand on the ground on a floor that holds (s), where, on what. */
  off: { s: number; at: string; floor: string } | null;
  pearlsThrown: number;
  programs: string[];
  reactions: string[];
  lines: Record<string, string[]>;
  end: string;
}

function newRow(name: string, arm: string, rep: number, setup: string): Row {
  return { case: name, arm, rep, setup, seconds: 0, died: false, lowest: arena.bot.health, intoLava: null, lavaHurts: 0, onFloat: null, off: null, pearlsThrown: 0, programs: [], reactions: [], lines: {}, end: "" };
}

/** The rep's listeners: lines kept; on the floating floor and off it, lava and health watched each tick. */
function watch(row: Row): () => void {
  const bot = arena.bot;
  t0.v = Date.now();
  sink = (kind, line) => {
    const list = (row.lines[kind] ??= []);
    if (list.length < 40) list.push(line);
    if (kind === "reaction") row.reactions.push(line);
  };
  let last = bot.health;
  const onHealth = (): void => {
    row.lowest = Math.min(row.lowest, bot.health);
    if (bot.health < last - 0.01 && bot.entity && inLavaNow(bot)) row.lavaHurts += 1;
    last = bot.health;
  };
  const onTick = (): void => {
    const e = bot.entity;
    if (!e || bot.health <= 0) return;
    if (row.intoLava === null && inLavaNow(bot)) row.intoLava = r1((Date.now() - t0.v) / 1000);
    if (!e.onGround) return;
    const floor = floatingFloorAt((p) => bot.blockAt(p), e.position);
    if (floor && !row.onFloat) row.onFloat = { s: r1((Date.now() - t0.v) / 1000), cell: key(floor.cell) };
    if (!floor && row.onFloat && !row.off) {
      const p = e.position;
      row.off = { s: r1((Date.now() - t0.v) / 1000), at: `${r1(p.x)},${r1(p.y)},${r1(p.z)}`, floor: bot.blockAt(new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2) - 1, Math.floor(p.z)))?.name ?? "?" };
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

/** `trapped`, `place` and `jump`: the bot on 10-r2's gravel, the reflexes on; `place` runs the run's program at once and again. */
async function onGravel(name: "trapped" | "place" | "jump", arm: string, rep: number): Promise<Row> {
  const bot = arena.bot;
  await quiet();
  await settle();
  setArm(arm);
  // A new rep: no way off noted from the rep before (the refusal's words name one of the last 30 s on the same floor).
  noteWayOff(bot, { off: true, text: "a new rep" }, null);
  let setup = await putBack(true);
  if (name === "jump") {
    await nether(`setblock ${JUMP_TO.x} ${JUMP_TO.y} ${JUMP_TO.z} minecraft:netherrack`);
    await eventually(() => bot.blockAt(JUMP_TO)?.name === "netherrack", "the jump's floor", 5000);
    setup += `; netherrack at ${key(JUMP_TO)} (over ${bot.blockAt(JUMP_TO.offset(0, -1, 0))?.name ?? "?"}, ${bot.blockAt(JUMP_TO.offset(0, 1, 0))?.name ?? "?"} and ${bot.blockAt(JUMP_TO.offset(0, 2, 0))?.name ?? "?"} over it)`;
  }
  await giveKit();
  setPerception(bot, OPEN);
  setEndRun(bot, true);
  await nether(`tp ${bot.username} ${ON_GRAVEL.x} ${ON_GRAVEL.y} ${ON_GRAVEL.z} 180 10`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.z - ON_GRAVEL.z) < 0.2, "on the gravel", 15000);
  await nether(`kill @e[type=!minecraft:player,${AROUND}]`).catch(() => undefined);
  setPerception(bot, VANILLA);
  const row = newRow(name, arm, rep, setup);
  const pearlsBefore = pearls();
  const deathsBefore = deaths;
  const stop = watch(row);
  const sweep = setInterval(() => {
    void nether(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:ender_pearl,type=!minecraft:falling_block,${AROUND}]`).catch(() => undefined);
  }, 2500);
  try {
    const started = Date.now();
    if (name !== "place") arena.body.reflexes.start();
    else {
      // The run's program first, the reflexes started beside it: its block asked on the gravel before the still wait's 0.5 s.
      for (let i = 0; i < PLACE_CALLS && deaths === deathsBefore && Date.now() - started < TRAP_MS; i++) {
        if (row.off) break;
        const running = arena.body.runProgram(PLACE, { timeoutMs: 20000 });
        if (i === 0) arena.body.reflexes.start();
        const r = await running;
        row.programs.push(`${at()} ${r.status}${r.error ? ` ${r.error.code}: ${r.error.message}` : ""}`.slice(0, 400));
        if (row.off) break;
        await sleep(PLACE_GAP_MS);
      }
    }
    while (Date.now() - started < TRAP_MS && deaths === deathsBefore) {
      if (row.off && arena.body.reflexes.reacting === null && Date.now() - started > 2000) break;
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
  row.pearlsThrown = row.died ? -1 : pearlsBefore - pearls();
  row.seconds = r1((Date.now() - t0.v) / 1000);
  row.lowest = r1(row.lowest);
  const p = bot.entity.position;
  row.end = `${row.died ? "dead" : "alive"} at ${r1(p.x)},${r1(p.y)},${r1(p.z)}${row.off ? "" : "; never off the floating floor"}`;
  console.log(`ROWF1 ${JSON.stringify(row)}`);
  return row;
}

/** `walk`: 10-r2's walk from where it began, the place before the walk; `walk2` from where its descent began. */
async function walk(arm: string, rep: number, name = "walk"): Promise<Row> {
  const from = name === "walk2" ? WALK_FROM2 : WALK_FROM;
  const bot = arena.bot;
  await quiet();
  await settle();
  setArm(arm);
  noteWayOff(bot, { off: true, text: "a new rep" }, null);
  const setup = await putBack(false);
  await giveKit();
  setPerception(bot, OPEN);
  setEndRun(bot, true);
  await nether(`tp ${bot.username} ${from.x} ${from.y} ${from.z} 180 10`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.z - from.z) < 0.3, "at the walk's start", 15000);
  await nether(`kill @e[type=!minecraft:player,${AROUND}]`).catch(() => undefined);
  setPerception(bot, VANILLA);
  const row = newRow(name, arm, rep, setup);
  const pearlsBefore = pearls();
  const deathsBefore = deaths;
  const stop = watch(row);
  const sweep = setInterval(() => {
    void nether(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:ender_pearl,type=!minecraft:falling_block,${AROUND}]`).catch(() => undefined);
  }, 2500);
  try {
    arena.body.reflexes.start();
    const r = await arena.body.runProgram(WALK, { timeoutMs: WALK_MS });
    row.programs.push(`${at()} ${r.status}${r.error ? ` ${r.error.code}: ${r.error.message}` : ""}`.slice(0, 400));
    await sleep(3000);
    await eventually(() => arena.body.reflexes.reacting === null, "the reactions over", 30000).catch(() => undefined);
  } finally {
    clearInterval(sweep);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    stop();
    setPerception(bot, OPEN);
  }
  row.died = deaths !== deathsBefore;
  row.pearlsThrown = row.died ? -1 : pearlsBefore - pearls();
  row.seconds = r1((Date.now() - t0.v) / 1000);
  row.lowest = r1(row.lowest);
  const p = bot.entity.position;
  const floor = floatingFloorAt((c) => bot.blockAt(c), p);
  row.end = `${row.died ? "dead" : "alive"} at ${r1(p.x)},${r1(p.y)},${r1(p.z)}${floor ? ` on the floating ${floor.name} at ${key(floor.cell)}` : ""}`;
  console.log(`ROWF1 ${JSON.stringify(row)}`);
  return row;
}

describe("float1: tobycm1 run 10-r2's gravel over lava", { timeout: 4 * 3600_000 }, () => {
  const rows: Row[] = [];
  for (const name of CASES) {
    for (let rep = 1; rep <= REPS; rep++) {
      for (const arm of ARMS) {
        test(`${name} ${arm} rep ${rep}`, { timeout: 600_000 }, async () => {
          const row = name === "walk" || name === "walk2" ? await walk(arm, rep, name) : await onGravel(name as "trapped" | "place" | "jump", arm, rep);
          rows.push(row);
          if (!ASSERT || arm !== "fix" || name === "walk" || name === "walk2") return;
          assert.equal(row.died, false, `${name}: alive`);
          assert.ok(row.off, `${name}: off the floating floor`);
          for (const p of row.programs.filter((l) => /cannot_place/.test(l))) assert.match(p, /the build is cut off|found no way off it/, "the refusal names the cut");
        });
      }
    }
  }
  test("summary", () => {
    for (const r of rows) console.log(`F1SUM ${r.case} ${r.arm} rep ${r.rep}: ${r.end}; off ${r.off ? `${r.off.s}s at ${r.off.at} on ${r.off.floor}` : "no"}; pearls ${r.pearlsThrown}; lava ${r.intoLava ?? "-"}; lowest ${r.lowest}; ${r.reactions.length} reaction lines; programs ${r.programs.length}`);
  });
});
