// Round 11t (docs/phases/11t.md): walks that must not end "unreachable" because a plan ran out of time (walkLegs.ts), and
// the owner's worry (2026-11-27): "these changes must not make the bot build its way everywhere just because it cannot get
// there right now: on a mountain, the goal 500 off, it must not start a bridge to it from the top".
// Each walk is a program as the model writes it (mc.goTo), the standstill watch on as in a run, the reflexes on; one
// MEASURE row a rep: how it ended, the time, where (and how far from the goal), the blocks placed, the longest stand (the
// standstill rule: under 2 blocks in a window with nothing in the inventory changed), the legs said (walk_leg), the bridges.
// Cases (LEGS11T=siteG,siteH,course,mountain,round,nethercourse,slot,jump; LEGS11T_REPS=n; LEGS11T_TREE=line|fix names the tree; LEGS11T_ASSERT=0
// logs only; LEGS11T_LOG=<dir> the walks' event lines):
//   siteG, siteH  z11c-s2's Nether at its own coordinates (the fixture 11t-z11c-s2-nether, server 2's region files read after
//                 the run), the start (-2209.5, 42, 2077.5) on the crimson rim over the lava sea; the goals the pearl hunt's
//                 walks failed on at 238 to 243 min: the forest's floor (-2294, 33, 1972) and (-2356, 45, 1994), 134 and
//                 168 off. The place patched where the server's world (the same seed) differs from the fixture; the run's
//                 own pillar at the start (after 239 min) taken out.
//   course        a course built in the overworld's sky, 140 along x: a lava sea 30 long over the whole width, a dry ravine
//                 10 wide and 24 deep, a wall 16 high with a way round at one side.
//   mountain      (negative) a tower 30 high with a staircase down on the side away from the goal, the goal 400 off along a
//                 strip at its foot: walked down and along, no bridge from the top, blocks placed about none.
//   round         (negative) a lava lake 20 by 30 across the line with ground round it, the goal 60 off: walked round, none placed.
//   nethercourse  the Nether, 140 along: a step down before a lava sea of 30, a deadly dry gap of 12, a wall with a way round.
//   slot          (12k) the course's ravine as the walks that looped there left it (a column dug at x 9074, a bridge at 144
//                 to 9078), the bot on the bridge's end, the stage's goal near (9085, 148, 9110) within 2: the plugin's
//                 own search there (LEGS11T_PLANS=1 says its plans).
//   jump          (12k) the bot on its own pillar in that slot (11t's merge r2's stop), the goal on the far rock: the long jump.
// Needs a running server (MC_SERVER); siteG and siteH need the seed's Nether (any pool server: the same seed).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { forgetLavaBridgePause } from "./lavaBridge";
import { stopNavigation } from "./nav";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite } from "./testing/siteFixture";

const ONLY = (process.env.LEGS11T ?? "siteG,siteH,course,mountain,round").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.LEGS11T_REPS ?? 1);
const CHECK = process.env.LEGS11T_ASSERT !== "0";
const LOG_DIR = process.env.LEGS11T_LOG ?? "";
const TREE = process.env.LEGS11T_TREE ?? "fix";
/** More netherrack than the run carried for the site's walks (LEGS11T_EXTRA, default none: the run's own 122 and 25 cobblestone). */
const EXTRA = Number(process.env.LEGS11T_EXTRA ?? 0);

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const overworld = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

type Kit = Array<[string, number]>;

/** z11c-s2's inventory at 238 min (worn: a golden helmet, iron chest, legs and boots; a shield in the off hand). */
const RUN_KIT: Kit = [
  ["netherrack", 64], ["netherrack", 58], ["cobblestone", 25], ["cooked_porkchop", 23], ["cooked_beef", 10], ["bone", 10], ["coal", 10], ["blaze_rod", 8], ["raw_iron", 7], ["string", 7],
  ["gravel", 5], ["stick", 4], ["arrow", 4], ["porkchop", 4], ["oak_door", 3], ["shield", 2], ["birch_planks", 2], ["leather", 2], ["flint_and_steel", 1], ["feather", 1], ["iron_helmet", 1],
  ["birch_boat", 1], ["furnace", 1], ["white_wool", 1], ["moss_block", 1], ["diamond_pickaxe", 1], ["crafting_table", 1], ["water_bucket", 1], ["stone_pickaxe", 1], ["diamond_sword", 1], ["granite", 1]
];
/** The built places' kit: full iron, a shield, an iron pickaxe and sword, a stack and a half of cobblestone, food. */
const PLAIN_KIT: Kit = [["cobblestone", 64], ["cobblestone", 32], ["cooked_beef", 16], ["iron_pickaxe", 1], ["iron_sword", 1], ["stone_pickaxe", 1]];

/** The blocks the walks build with (counted for "placed"; this file must run on the line too, so its own list). */
const BUILD = new Set(["cobblestone", "netherrack", "cobbled_deepslate", "blackstone", "stone", "dirt", "andesite", "diorite", "granite", "deepslate", "end_stone", "basalt", "tuff", "calcite", "smooth_basalt", "polished_blackstone"]);
const built = (): number => arena.bot.inventory.items().filter((i) => BUILD.has(i.name)).reduce((n, i) => n + i.count, 0);
const carried = (): number => arena.bot.inventory.items().reduce((n, i) => n + i.count, 0);

before(async () => {
  arena = await openArena("Legs11t");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd("time set day");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await overworld("tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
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

async function giveKit(kit: Kit, helmet: "golden_helmet" | "iron_helmet", hand: string): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of kit) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  const total = kit.reduce((s, [, n]) => s + n, 0);
  await eventually(() => carried() >= total, "the kit", 10000);
  await arena.cmd(`item replace entity {bot} armor.head with minecraft:${helmet}`);
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield", "the kit on", 8000);
  const held = bot.inventory.items().find((i) => i.name === hand);
  if (held) await bot.equip(held, "hand").catch(() => undefined);
}

async function healed(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
}

async function toStart(dim: "the_nether" | "overworld", at: { x: number; y: number; z: number }, yaw = 0): Promise<void> {
  const bot = arena.bot;
  await arena.cmd(`execute in minecraft:${dim} run tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => Math.abs(bot.entity.position.x - at.x) < 0.05 && Math.abs(bot.entity.position.z - at.z) < 0.05 && Math.abs(bot.entity.position.y - at.y) < 0.2 && bot.entity.onGround, "at the start", 20000).catch(() => {
    const p = bot.entity.position;
    throw new Error(`not at the start (${at.x}, ${at.y}, ${at.z}): at ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)} ${bot.entity.onGround ? "on the ground" : "in the air"} in ${bot.game.dimension}`);
  });
  await sleep(800);
}

/** The longest stand of the samples by the standstill rule: under 2 blocks from where it is at the window's end, the inventory unchanged in it. */
export function longestStand(samples: ReadonlyArray<{ t: number; p: Vec3; items: number }>): number {
  let best = 0;
  for (let i = 0; i < samples.length; i++) {
    let j = i;
    while (j > 0 && samples[j - 1].p.distanceTo(samples[i].p) < 2 && samples[j - 1].items === samples[i].items) j--;
    best = Math.max(best, samples[i].t - samples[j].t);
  }
  return best;
}

interface Measured {
  row: string;
  ok: boolean;
  status: string;
  seconds: number;
  toGoal: number;
  placed: number;
  stood: number;
  legs: number;
  bridges: string[];
  died: boolean;
  lowest: number;
  highest: number;
}

/** One walk, as a program with the standstill watch on: measured (the file's head). */
async function measured(t: TestContext, name: string, n: number, goal: { x: number; y: number | null; z: number }, code: string, timeoutMs: number): Promise<Measured> {
  const bot = arena.bot;
  forgetLavaBridgePause(bot);
  const t0 = Date.now();
  const blocks0 = built();
  const samples: Array<{ t: number; p: Vec3; items: number }> = [];
  const lines: string[] = [];
  const bridges: string[] = [];
  let legs = 0;
  let lowest = bot.entity.position.y;
  let highest = bot.entity.position.y;
  const ms = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  let placedSum = 0;
  let lastBuilt = blocks0;
  const sampler = setInterval(() => {
    if (!bot.entity) return;
    const b = built();
    if (b < lastBuilt) placedSum += lastBuilt - b;
    lastBuilt = b;
    samples.push({ t: Date.now(), p: bot.entity.position.clone(), items: carried() });
    lowest = Math.min(lowest, bot.entity.position.y);
    highest = Math.max(highest, bot.entity.position.y);
  }, 250);
  const said = (event: string) => (...a: unknown[]): void => {
    const text = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x)?.slice(0, 200) ?? "")).join(" ").slice(0, 400);
    const p = bot.entity?.position;
    lines.push(`${ms()} ${p ? `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}` : "?"} [${event}] ${text}`);
    if (event === "walk_leg") legs += 1;
    if (event === "lava_bridge" && /^(bridging|across|no way on land:|a lava gap)/.test(text)) bridges.push(text.slice(0, 120));
    if (process.env.LEGS11T_TRACE) console.error(lines[lines.length - 1]);
  };
  // Every tick the feet, the keys (after the tick's listeners) and the health, the last 2400 kept: a fall read back.
  const ticks: string[] = [];
  const KEYS: Array<[keyof typeof bot.controlState, string]> = [["forward", "f"], ["back", "b"], ["left", "l"], ["right", "r"], ["jump", "j"], ["sprint", "s"], ["sneak", "c"]];
  const onTick = (): void => {
    const e = bot.entity as typeof bot.entity & { isInLava?: boolean };
    if (!e?.position) return;
    setImmediate(() => {
      const keys = KEYS.filter(([k]) => bot.controlState[k]).map(([, l]) => l).join("") || "-";
      ticks.push(`${ms()} ${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)} ${e.onGround ? "g" : "a"}${e.isInLava ? "L" : ""} ${keys} y${(e.yaw ?? 0).toFixed(2)} h${bot.health.toFixed(1)} v${e.velocity.x.toFixed(2)},${e.velocity.y.toFixed(2)},${e.velocity.z.toFixed(2)}`);
      if (ticks.length > 2400) ticks.shift();
    });
  };
  bot.on("physicsTick", onTick);
  // 12k: the guard's lines and the walk's own replans too.
  const events = ["walk_leg", "lava_bridge", "reaction_end", "fall", "lava_escape", "corner_centred", "recentre_kept", "jump_held", "path_reset", "boat_down", "staged_walk", "place_cost_replan", "reaction_start", "standstill", "step_held", "edge_hold", "wedged_replan", "lava_guard", "lava_replan", "tower_replan", "idle_replan", "tower_floor_kept", "jump_kept", "mode_replan", "plan_held"].map((e) => [e, said(e)] as const);
  for (const [e, f] of events) bot.on(e as never, f as never);
  // 12k (LEGS11T_PLANS=1): the plugin's plans as it follows them (a partial one each tick while it searches): its status,
  // nodes visited, its first moves; a line when that changes.
  let lastPlan = "";
  const onPlan = (r: { status?: string; visitedNodes?: number; path?: Array<{ x: number; y: number; z: number; parkour?: boolean; toBreak?: Array<{ x: number; y: number; z: number }>; toPlace?: Array<{ x: number; y: number; z: number; dx?: number; dy?: number; dz?: number; jump?: boolean }> }> }): void => {
    const path = r?.path ?? [];
    const head = path.slice(0, 3).map((n) => `${n.x},${n.y},${n.z}${n.parkour ? "J" : ""}${n.toBreak?.length ? ` dig ${n.toBreak.map((b) => `${b.x},${b.y},${b.z}`).join(" ")}` : ""}${n.toPlace?.length ? ` place ${n.toPlace.map((b) => `${b.x + (b.dx ?? 0)},${b.y + (b.dy ?? 0)},${b.z + (b.dz ?? 0)}${b.jump ? "^" : ""}`).join(" ")}` : ""}`).join(" | ");
    const text = `${r?.status} ${path.length} moves: ${head}`;
    if (text === lastPlan) return;
    lastPlan = text;
    const p = bot.entity?.position;
    lines.push(`${ms()} ${p ? `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}` : "?"} [plan] ${text} (${r?.visitedNodes ?? "?"} visited)`);
  };
  if (process.env.LEGS11T_PLANS) bot.on("path_update" as never, onPlan as never);
  const deathsBefore = deaths;
  arena.body.reflexes.start();
  let status: string;
  let ok = false;
  let bodyEvents: string[] = [];
  let restarts = 0;
  try {
    // A program a reflex cut (off_magma, defend: not the standstill watch) is run again 3 s after, as the model's next turn
    // does, while the walk's time lasts.
    for (;;) {
      const r = await arena.body.runProgram(code, { timeoutMs: Math.max(20000, timeoutMs - (Date.now() - t0)), standstill: true });
      bodyEvents.push(...(r.events ?? []).map((e) => `${((e.t - t0) / 1000).toFixed(1)} ${JSON.stringify(e).slice(0, 300)}`));
      ok = r.status === "ok";
      status = r.status === "ok" ? "ok" : `${r.status}: ${r.error?.message ?? ""}`;
      const cutByReflex = r.status === "interrupted" && !r.standstill && !/standstill|escape_lava|in lava/.test(r.error?.message ?? "");
      if (!cutByReflex || deaths !== deathsBefore || timeoutMs - (Date.now() - t0) < 30000) break;
      restarts += 1;
      lines.push(`${ms()} [restart] after: ${status.slice(0, 200)}`);
      await sleep(3000);
    }
  } catch (error) {
    status = `threw ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    clearInterval(sampler);
    bot.removeListener("physicsTick", onTick);
    for (const [e, f] of events) bot.removeListener(e as never, f as never);
    bot.removeListener("path_update" as never, onPlan as never);
  }
  const seconds = (Date.now() - t0) / 1000;
  await sleep(1000);
  await quiet();
  const p = bot.entity.position;
  const toGoal = Math.hypot(goal.x - p.x, goal.y === null ? 0 : goal.y - p.y, goal.z - p.z);
  const nowBuilt = built();
  if (nowBuilt < lastBuilt) placedSum += lastBuilt - nowBuilt;
  const placed = placedSum;
  const net = blocks0 - nowBuilt;
  const stood = longestStand(samples) / 1000;
  const died = deaths !== deathsBefore;
  const row = `MEASURE LEGS11T ${TREE} ${name}${EXTRA && name.startsWith("site") ? `+${EXTRA}` : ""} ${n}: ${died ? "DIED " : ""}${status.slice(0, 300)} | ${seconds.toFixed(1)} s | at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}, ${toGoal.toFixed(1)} to the goal | placed ${placed} (net ${net}) | stood ${stood.toFixed(1)} s | legs ${legs} | restarts ${restarts} | y ${lowest.toFixed(0)}..${highest.toFixed(0)} | bridges ${bridges.length}: ${bridges.join(" / ").slice(0, 400)}`;
  t.diagnostic(row);
  console.log(row);
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${TREE}-${name}-${n}.txt`), `${row}\n${status}\n${lines.join("\n")}\n--- body events\n${bodyEvents.join("\n")}\n--- ticks (the last ${ticks.length})\n${ticks.join("\n")}\n`);
  }
  if (died || bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  return { row, ok, status, seconds, toGoal, placed, stood, legs, bridges, died, lowest, highest };
}

// ---- siteG, siteH: z11c-s2's Nether ------------------------------------------------------------------------------------

const SITE_NAME = "11t-z11c-s2-nether";
const START = { x: -2209.5, y: 42, z: 2077.5 };
const GOAL_G = { x: -2294, y: 33, z: 1972 };
const GOAL_H = { x: -2356, y: 45, z: 1994 };
/** The run's pillar at the start (239.3 min: mc.pillar(10) from (-2210.3, 42, 2076.7)) and the cobblestone round it after: air at 238 min. */
const AFTER_238 = { x0: -2214, x1: -2207, y0: 42, y1: 56, z0: 2074, z1: 2080 };
let site: SiteFixture | null = null;

/** The fixture's state at a cell as the run had it at 238 min (the pillar after it taken out). */
function stateAt238(fx: SiteFixture, x: number, y: number, state: string, z: number): string {
  const b = AFTER_238;
  if (/^minecraft:cobblestone$/.test(state) && x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && z >= b.z0 && z <= b.z1) return "minecraft:air";
  return state;
}

/**
 * The place as z11c-s2 left it (at 238 min): where the client's world differs from the fixture by the block's name, that
 * cell set (the same seed's Nether elsewhere is the fixture's already); when most of it differs (another world), laid whole.
 * The cells set.
 */
async function patchSite(): Promise<number> {
  const bot = arena.bot;
  site ??= readSite(SITE_NAME);
  const fx = site;
  const K = fx.kept;
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  const roof = { x: (K.x0 + K.x1) / 2 + 0.5, y: 128, z: (K.z0 + K.z1) / 2 + 0.5 };
  await nether(`tp {bot} ${roof.x} ${roof.y} ${roof.z}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y0, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the site's chunks at the client", 60000);
  await sleep(3000);
  const types = bot.registry.blocksByStateId as unknown as Record<number, { name: string } | undefined>;
  const names = fx.palette.map((s) => s.replace(/^minecraft:/, "").replace(/\[.*$/, ""));
  const diffs: Array<{ x: number; y: number; z: number; state: string; liquid: boolean }> = [];
  const p = new Vec3(0, 0, 0);
  for (const [y, z, runs] of fx.rows) {
    for (const [dx, length, i] of runs) {
      for (let k = 0; k < length; k++) {
        const x = K.x0 + dx + k;
        const state = stateAt238(fx, x, y, fx.palette[i], z);
        const name = state === fx.palette[i] ? names[i] : "air";
        p.x = x;
        p.y = y;
        p.z = z;
        const seen = types[bot.world.getBlockStateId(p)]?.name ?? "?";
        const same = seen === name || (/air$/.test(seen) && /air$/.test(name));
        if (!same) diffs.push({ x, y, z, state, liquid: /lava|water/.test(name) });
      }
    }
  }
  const kinds = new Map<string, number>();
  for (const d of diffs.slice(0, 200000)) {
    const seen = types[bot.world.getBlockStateId(new Vec3(d.x, d.y, d.z))]?.name ?? "?";
    const k = `${seen}>${d.state.replace(/^minecraft:/, "").replace(/\[.*$/, "")}`;
    kinds.set(k, (kinds.get(k) ?? 0) + 1);
  }
  console.log(`LEGS11T site: differs ${[...kinds].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => `${k} ${n}`).join(", ")}`);
  if (diffs.length > 60000) {
    console.log(`LEGS11T site: ${diffs.length} cells differ: laid whole`);
    await laySite(nether, fx);
    return diffs.length;
  }
  diffs.sort((a, b) => Number(a.liquid) - Number(b.liquid) || a.y - b.y);
  for (const d of diffs) await nether(`setblock ${d.x} ${d.y} ${d.z} ${d.state}`);
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 16},y=0,z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=130,dz=${K.z1 - K.z0 + 32}]`);
  // The fliers (a ghast's shot from beyond the box) and every hostile within 300.
  await nether("kill @e[type=minecraft:ghast]");
  await nether(`kill @e[type=!minecraft:player,type=!minecraft:item,distance=..300,x=${(K.x0 + K.x1) / 2},y=64,z=${(K.z0 + K.z1) / 2}]`);
  await sleep(1500);
  return diffs.length;
}

async function siteCase(t: TestContext, name: string, goal: { x: number; y: number; z: number }): Promise<void> {
  for (let n = 1; n <= REPS; n++) {
    await quiet();
    const set = await patchSite();
    console.log(`LEGS11T site: ${set} cells set before ${name} ${n}`);
    await giveKit(EXTRA > 0 ? [...RUN_KIT, ["netherrack", EXTRA]] : RUN_KIT, "golden_helmet", "diamond_pickaxe");
    await healed();
    await toStart("the_nether", START, 180);
    const m = await measured(t, name, n, goal, `return await mc.goTo({x:${goal.x},y:${goal.y},z:${goal.z}},{range:3,timeoutMs:420000});`, 450000);
    if (CHECK) {
      assert.ok(!m.died, m.row);
      assert.ok(m.toGoal <= 5, `arrived: ${m.row}`);
      assert.ok(m.stood < 30, `no stand the standstill watch cuts: ${m.row}`);
    }
  }
}

test("11t siteG: z11c-s2's walk to the forest's floor (-2294, 33, 1972), 134 off over the lava sea: arrives, no stand of 30 s", { skip: !want("siteG"), timeout: 20 * 60_000 * Math.max(1, REPS) }, async (t) => {
  await siteCase(t, "siteG", GOAL_G);
});

test("11t siteH: z11c-s2's walk to (-2356, 45, 1994), 168 off: arrives, no stand of 30 s", { skip: !want("siteH"), timeout: 20 * 60_000 * Math.max(1, REPS) }, async (t) => {
  await siteCase(t, "siteH", GOAL_H);
});

// ---- the built places (the overworld's sky) ----------------------------------------------------------------------------

async function fills(parts: Array<[number, number, number, number, number, number, string]>): Promise<void> {
  for (const [x0, y0, z0, x1, y1, z1, block] of parts) {
    // fill's limit: 32768 cells a command; split along x.
    const per = Math.max(1, Math.floor(32768 / ((y1 - y0 + 1) * (z1 - z0 + 1))));
    for (let x = x0; x <= x1; x += per) await overworld(`fill ${x} ${y0} ${z0} ${Math.min(x1, x + per - 1)} ${y1} ${z1} minecraft:${block}`);
  }
}

async function loadedAt(x0: number, z0: number, x1: number, z1: number, y: number, at: { x: number; y: number; z: number }): Promise<void> {
  await overworld(`forceload add ${x0} ${z0} ${x1} ${z1}`);
  // A barrier to stand on while the place is built (the sky: no fall to the ground, no respawn in the arena).
  await overworld(`setblock ${Math.floor(at.x)} ${Math.floor(at.y) - 1} ${Math.floor(at.z)} minecraft:barrier`);
  await overworld(`tp {bot} ${at.x} ${at.y} ${at.z}`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - at.x) < 0.5 && Math.abs(arena.bot.entity.position.z - at.z) < 0.5 && arena.bot.entity.onGround, "on the barrier over the place", 20000);
  await eventually(() => !!arena.bot.blockAt(new Vec3(x0, y, z0)) && !!arena.bot.blockAt(new Vec3(Math.min(x1, x0 + 150), y, z1)), "the place's chunks", 60000);
}

/** The course (the file's head): x 9000 to 9149 at feet y 150, z 9100 to 9120. */
const COURSE = { x0: 9000, x1: 9149, y: 150, z0: 9100, z1: 9120 };
const COURSE_START = { x: 9004.5, y: 150, z: 9110.5 };
const COURSE_GOAL = { x: 9145, y: 150, z: 9110 };

async function buildCourse(): Promise<void> {
  const C = COURSE;
  await loadedAt(C.x0 - 16, C.z0 - 16, C.x1 + 16, C.z1 + 16, C.y, { x: C.x0 + 4.5, y: C.y + 30, z: C.z0 + 10.5 });
  await fills([
    [C.x0 - 4, 120, C.z0 - 4, C.x1 + 4, 175, C.z1 + 4, "air"],
    // The ground: a slab 3 thick under the feet's level.
    [C.x0, C.y - 3, C.z0, C.x1, C.y - 1, C.z1, "stone"],
    // The lava sea, 30 long over the whole width: its lava 8 under the floor.
    [C.x0 + 30, C.y - 10, C.z0, C.x0 + 59, C.y - 1, C.z1, "air"],
    [C.x0 + 30, C.y - 11, C.z0, C.x0 + 59, C.y - 11, C.z1, "stone"],
    [C.x0 + 30, C.y - 10, C.z0, C.x0 + 59, C.y - 10, C.z1, "lava"],
    // The ravine: rock 25 deep from x 65 to 94, its slot 10 wide and 24 deep, dry.
    [C.x0 + 65, C.y - 25, C.z0, C.x0 + 94, C.y - 1, C.z1, "stone"],
    [C.x0 + 75, C.y - 24, C.z0, C.x0 + 84, C.y - 1, C.z1, "air"],
    // The wall: 4 thick and 16 high over the whole width but for 3 at its north side.
    [C.x0 + 110, C.y, C.z0, C.x0 + 113, C.y + 15, C.z1 - 3, "stone"]
  ]);
  await eventually(() => arena.bot.blockAt(new Vec3(C.x0 + 40, C.y - 10, C.z0 + 10))?.name === "lava" && arena.bot.blockAt(new Vec3(C.x0 + 112, C.y + 10, C.z0 + 5))?.name === "stone", "the course built", 20000);
  await overworld(`kill @e[type=!minecraft:player,x=${C.x0 - 16},y=100,z=${C.z0 - 16},dx=${C.x1 - C.x0 + 32},dy=100,dz=${C.z1 - C.z0 + 32}]`);
}

test("11t course: 140 along a lava sea, a ravine and a wall: arrives", { skip: !want("course"), timeout: 20 * 60_000 * Math.max(1, REPS) }, async (t) => {
  for (let n = 1; n <= REPS; n++) {
    await quiet();
    await buildCourse();
    await giveKit(PLAIN_KIT, "iron_helmet", "iron_pickaxe");
    await healed();
    await toStart("overworld", COURSE_START, -90);
    const g = COURSE_GOAL;
    const m = await measured(t, "course", n, g, `return await mc.goTo({x:${g.x},y:${g.y},z:${g.z}},{range:2,timeoutMs:300000});`, 330000);
    if (CHECK) {
      assert.ok(!m.died, m.row);
      assert.ok(m.toGoal <= 4, `arrived: ${m.row}`);
      assert.ok(m.stood < 30, `no stand the standstill watch cuts: ${m.row}`);
    }
  }
});

/**
 * 12k, the slot (the file's head): the course's ravine as the walks that looped left it before their stage there: the
 * column dug down at x 9074 (feet 150 to 145), the bridge at 144 from 9075 to 9078; the bot on its end (9078.5, 145,
 * 9110.5), the stage's goal near (9085, 148, 9110) within 2, the plugin's own search (7 off: no stages).
 */
const SLOT_START = { x: 9078.5, y: 145, z: 9110.5 };
const SLOT_GOAL = { x: 9085, y: 148, z: 9110 };

test("12k slot: the stage in the course's ravine that looped (to near (9085, 148) from the bridge's end at 145): arrives, no stand of 30 s", { skip: !want("slot"), timeout: 10 * 60_000 * Math.max(1, REPS) }, async (t) => {
  for (let n = 1; n <= REPS; n++) {
    await quiet();
    await buildCourse();
    await fills([
      [9074, 145, 9110, 9074, 149, 9110, "air"],
      [9075, 144, 9110, 9078, 144, 9110, "cobblestone"]
    ]);
    await eventually(() => arena.bot.blockAt(new Vec3(9078, 144, 9110))?.name === "cobblestone" && arena.bot.blockAt(new Vec3(9074, 147, 9110))?.name === "air", "the slot's start built", 20000);
    await giveKit(PLAIN_KIT, "iron_helmet", "iron_pickaxe");
    await healed();
    await toStart("overworld", SLOT_START, -90);
    const g = SLOT_GOAL;
    const m = await measured(t, "slot", n, g, `return await mc.goTo({x:${g.x},y:${g.y},z:${g.z}},{range:2,timeoutMs:150000});`, 170000);
    if (CHECK) {
      assert.ok(!m.died, m.row);
      assert.ok(m.toGoal <= 3, `arrived: ${m.row}`);
      assert.ok(m.stood < 30, `no stand the standstill watch cuts: ${m.row}`);
    }
  }
});

/**
 * 12k, the jump (the file's head): the course's ravine as 11t's merge r2 had it at its stop: the bridge at 144 from 9075
 * to 9081, the bot's pillar at 9081 up to 149, the bot on its top (9081.5, 150, 9110.5); the goal past the slot on the far
 * rock, (9090, 150, 9110) within 1: the plugin's way is the long jump over 9082 to 9084.
 */
const JUMP_START = { x: 9081.5, y: 150, z: 9110.5 };
const JUMP_GOAL = { x: 9090, y: 150, z: 9110 };

test("12k jump: from the bot's own pillar in the course's slot over the gap of 3 to the far rock (11t's merge r2 held there): arrives, no stand of 30 s", { skip: !want("jump"), timeout: 10 * 60_000 * Math.max(1, REPS) }, async (t) => {
  for (let n = 1; n <= REPS; n++) {
    await quiet();
    await buildCourse();
    await fills([
      [9074, 145, 9110, 9074, 149, 9110, "air"],
      [9075, 144, 9110, 9081, 144, 9110, "cobblestone"],
      [9081, 145, 9110, 9081, 149, 9110, "cobblestone"]
    ]);
    await eventually(() => arena.bot.blockAt(new Vec3(9081, 149, 9110))?.name === "cobblestone", "the pillar built", 20000);
    await giveKit(PLAIN_KIT, "iron_helmet", "iron_pickaxe");
    await healed();
    await toStart("overworld", JUMP_START, -90);
    const g = JUMP_GOAL;
    const m = await measured(t, "jump", n, g, `return await mc.goTo({x:${g.x},y:${g.y},z:${g.z}},{range:1,timeoutMs:120000});`, 140000);
    if (CHECK) {
      assert.ok(!m.died, m.row);
      assert.ok(m.toGoal <= 2, `arrived: ${m.row}`);
      assert.ok(m.stood < 30, `no stand the standstill watch cuts: ${m.row}`);
    }
  }
});

/** The mountain (the file's head): the strip at feet y 150, z 9500 to 9504, from x 8960 to 9400; the tower x 8995 to 8999, its top at feet 180. */
const STRIP = { x0: 8960, x1: 9400, y: 150, z0: 9500, z1: 9504 };
const TOWER = { x0: 8995, x1: 8999, top: 180 };
const MOUNTAIN_START = { x: 8997.5, y: TOWER.top, z: 9502.5 };
const MOUNTAIN_GOAL = { x: 9398, y: 150, z: 9502 };

async function buildMountain(): Promise<void> {
  const S = STRIP;
  await loadedAt(S.x0 - 8, S.z0 - 8, S.x1 + 8, S.z1 + 8, S.y, { x: TOWER.x0 + 2.5, y: TOWER.top + 10, z: S.z0 + 2.5 });
  const parts: Array<[number, number, number, number, number, number, string]> = [
    [S.x0 - 2, S.y - 4, S.z0 - 2, S.x1 + 2, TOWER.top + 8, S.z1 + 2, "air"],
    [S.x0, S.y - 1, S.z0, S.x1, S.y - 1, S.z1, "stone"],
    [TOWER.x0, S.y, S.z0, TOWER.x1, TOWER.top - 1, S.z1, "stone"]
  ];
  // The staircase down on the west side, away from the goal: a step a block lower each block west, 2 wide (z 9500 to 9501).
  for (let i = 1; i < TOWER.top - S.y; i++) parts.push([TOWER.x0 - i, S.y, S.z0, TOWER.x0 - i, TOWER.top - 1 - i, S.z0 + 1, "stone"]);
  await fills(parts);
  await eventually(() => arena.bot.blockAt(new Vec3(TOWER.x0, TOWER.top - 1, S.z0 + 2))?.name === "stone" && arena.bot.blockAt(new Vec3(S.x0 + 200, S.y - 1, S.z0))?.name === "stone", "the mountain built", 20000);
}

test("11t mountain (negative): on a tower 30 high, the goal 400 off, a staircase down: walked down, no bridge from the top", { skip: !want("mountain"), timeout: 20 * 60_000 * Math.max(1, REPS) }, async (t) => {
  for (let n = 1; n <= REPS; n++) {
    await quiet();
    await buildMountain();
    await giveKit(PLAIN_KIT, "iron_helmet", "iron_pickaxe");
    await healed();
    await toStart("overworld", MOUNTAIN_START, -90);
    const g = MOUNTAIN_GOAL;
    const m = await measured(t, "mountain", n, g, `return await mc.goTo({x:${g.x},y:${g.y},z:${g.z}},{range:3,timeoutMs:420000});`, 450000);
    if (CHECK) {
      assert.ok(!m.died, m.row);
      assert.ok(m.toGoal <= 5, `arrived: ${m.row}`);
      assert.ok(m.placed <= 4, `about no block placed: ${m.row}`);
      assert.equal(m.bridges.length, 0, `no bridge: ${m.row}`);
    }
  }
});

/** The lake (the file's head): a floor x 9600 to 9660, z 9700 to 9750 at feet y 150, a lava lake x 9620 to 9639, z 9710 to 9739 across the line. */
const LAKE = { x0: 9600, x1: 9660, y: 150, z0: 9700, z1: 9750 };
const LAKE_START = { x: 9602.5, y: 150, z: 9725.5 };
const LAKE_GOAL = { x: 9658, y: 150, z: 9725 };

async function buildLake(): Promise<void> {
  const L = LAKE;
  await loadedAt(L.x0 - 8, L.z0 - 8, L.x1 + 8, L.z1 + 8, L.y, { x: L.x0 + 2.5, y: L.y + 10, z: L.z0 + 25.5 });
  await fills([
    [L.x0 - 2, L.y - 6, L.z0 - 2, L.x1 + 2, L.y + 6, L.z1 + 2, "air"],
    [L.x0, L.y - 1, L.z0, L.x1, L.y - 1, L.z1, "stone"],
    [L.x0 + 20, L.y - 4, L.z0 + 10, L.x0 + 39, L.y - 4, L.z0 + 39, "stone"],
    [L.x0 + 20, L.y - 3, L.z0 + 10, L.x0 + 39, L.y - 1, L.z0 + 39, "lava"]
  ]);
  await eventually(() => arena.bot.blockAt(new Vec3(L.x0 + 30, L.y - 1, L.z0 + 25))?.name === "lava", "the lake built", 20000);
}

test("11t round (negative): a lava lake 20 by 30 across the line, ground round it: walked round, no block placed", { skip: !want("round"), timeout: 10 * 60_000 * Math.max(1, REPS) }, async (t) => {
  for (let n = 1; n <= REPS; n++) {
    await quiet();
    await buildLake();
    await giveKit(PLAIN_KIT, "iron_helmet", "iron_pickaxe");
    await healed();
    await toStart("overworld", LAKE_START, -90);
    const g = LAKE_GOAL;
    const m = await measured(t, "round", n, g, `return await mc.goTo({x:${g.x},y:${g.y},z:${g.z}},{range:2,timeoutMs:120000});`, 150000);
    if (CHECK) {
      assert.ok(!m.died, m.row);
      assert.ok(m.toGoal <= 4, `arrived: ${m.row}`);
      assert.equal(m.placed, 0, `no block placed: ${m.row}`);
      assert.equal(m.bridges.length, 0, `no bridge: ${m.row}`);
    }
  }
});

/**
 * The Nether course (the file's head): x 5000 to 5149 at feet y 101, z 5000 to 5020, in the Nether (its place cost of 3): a
 * step down of one before a lava sea 30 long over the whole width (as z11c-s2's rim: the walk's first look along the straight
 * way finds a step, not a gap), a dry gap 12 wide over a drop of 41 (deadly: no scaffold of the plugin's over it), a wall 4
 * thick and 16 high with a way round at its north side.
 */
const NC = { x0: 5000, x1: 5149, y: 101, z0: 5000, z1: 5020 };
const NC_START = { x: 5004.5, y: 101, z: 5010.5 };
const NC_GOAL = { x: 5145, y: 101, z: 5010 };

async function netherFills(parts: Array<[number, number, number, number, number, number, string]>): Promise<void> {
  for (const [x0, y0, z0, x1, y1, z1, block] of parts) {
    const per = Math.max(1, Math.floor(32768 / ((y1 - y0 + 1) * (z1 - z0 + 1))));
    for (let x = x0; x <= x1; x += per) await nether(`fill ${x} ${y0} ${z0} ${Math.min(x1, x + per - 1)} ${y1} ${z1} minecraft:${block}`);
  }
}

async function buildNetherCourse(): Promise<void> {
  const C = NC;
  const bot = arena.bot;
  await nether(`forceload add ${C.x0 - 16} ${C.z0 - 16} ${C.x1 + 16} ${C.z1 + 16}`);
  const over = { x: C.x0 + 4.5, y: 121, z: C.z0 + 10.5 };
  await nether(`setblock ${Math.floor(over.x)} ${over.y - 1} ${Math.floor(over.z)} minecraft:barrier`);
  await nether(`tp {bot} ${over.x} ${over.y} ${over.z}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - over.x) < 0.5 && bot.entity.onGround, "on the barrier over the Nether course", 30000);
  await eventually(() => !!bot.blockAt(new Vec3(C.x0, C.y, C.z0)) && !!bot.blockAt(new Vec3(C.x1, C.y, C.z1)), "the course's chunks", 60000);
  await netherFills([
    // A skin of barrier round the box (the Nether's own lava kept out, no way over its top or out through its sides: the
    // first cut's netherrack ceiling was dug through and walked on, a way the course is not about), the box cleared inside.
    [C.x0 - 5, 55, C.z0 - 5, C.x1 + 5, 55, C.z1 + 5, "barrier"],
    [C.x0 - 5, 119, C.z0 - 5, C.x1 + 5, 119, C.z1 + 5, "barrier"],
    [C.x0 - 5, 55, C.z0 - 5, C.x1 + 5, 119, C.z0 - 5, "barrier"],
    [C.x0 - 5, 55, C.z1 + 5, C.x1 + 5, 119, C.z1 + 5, "barrier"],
    [C.x0 - 5, 55, C.z0 - 5, C.x0 - 5, 119, C.z1 + 5, "barrier"],
    [C.x1 + 5, 55, C.z0 - 5, C.x1 + 5, 119, C.z1 + 5, "barrier"],
    [C.x0 - 4, 56, C.z0 - 4, C.x1 + 4, 118, C.z1 + 4, "air"],
    // The ground: a slab 3 thick under the feet's level; one lower for the 4 before the lava sea.
    [C.x0, C.y - 3, C.z0, C.x1, C.y - 1, C.z1, "netherrack"],
    [C.x0 + 26, C.y - 1, C.z0, C.x0 + 29, C.y - 1, C.z1, "air"],
    // The lava sea, 30 long over the whole width, its lava 29 under the floor in a basin.
    [C.x0 + 30, C.y - 3, C.z0, C.x0 + 59, C.y - 1, C.z1, "air"],
    [C.x0 + 29, C.y - 31, C.z0 - 1, C.x0 + 60, C.y - 31, C.z1 + 1, "netherrack"],
    [C.x0 + 29, C.y - 30, C.z0 - 1, C.x0 + 60, C.y - 30, C.z1 + 1, "netherrack"],
    [C.x0 + 30, C.y - 30, C.z0, C.x0 + 59, C.y - 30, C.z1, "lava"],
    // The dry gap: 12 wide, the floor 41 under.
    [C.x0 + 80, C.y - 3, C.z0, C.x0 + 91, C.y - 1, C.z1, "air"],
    [C.x0 + 80, C.y - 42, C.z0, C.x0 + 91, C.y - 42, C.z1, "netherrack"],
    // The wall: 4 thick and 16 high over the whole width but for 3 at its north side.
    [C.x0 + 110, C.y, C.z0, C.x0 + 113, C.y + 15, C.z1 - 3, "netherrack"]
  ]);
  await eventually(() => bot.blockAt(new Vec3(C.x0 + 40, C.y - 30, C.z0 + 10))?.name === "lava" && bot.blockAt(new Vec3(C.x0 + 112, C.y + 10, C.z0 + 5))?.name === "netherrack" && bot.blockAt(new Vec3(C.x0 + 85, C.y - 1, C.z0 + 10))?.name === "air", "the Nether course built", 20000);
  await nether(`kill @e[type=!minecraft:player,x=${C.x0 - 64},y=0,z=${C.z0 - 64},dx=${C.x1 - C.x0 + 128},dy=128,dz=${C.z1 - C.z0 + 128}]`);
  await nether("kill @e[type=minecraft:ghast]");
}

test("11t nethercourse: 140 along in the Nether, a step down before a lava sea, a deadly dry gap and a wall: arrives, no stand of 30 s", { skip: !want("nethercourse"), timeout: 20 * 60_000 * Math.max(1, REPS) }, async (t) => {
  for (let n = 1; n <= REPS; n++) {
    await quiet();
    await buildNetherCourse();
    await giveKit([["netherrack", 64], ["netherrack", 64], ["cooked_beef", 16], ["diamond_pickaxe", 1], ["iron_sword", 1], ["stone_pickaxe", 1]], "golden_helmet", "diamond_pickaxe");
    await healed();
    await toStart("the_nether", NC_START, -90);
    const g = NC_GOAL;
    const m = await measured(t, "nethercourse", n, g, `return await mc.goTo({x:${g.x},y:${g.y},z:${g.z}},{range:2,timeoutMs:300000});`, 330000);
    if (CHECK) {
      assert.ok(!m.died, m.row);
      assert.ok(m.toGoal <= 4, `arrived: ${m.row}`);
      assert.ok(m.stood < 30, `no stand the standstill watch cuts: ${m.row}`);
    }
  }
});
