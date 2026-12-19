// Round 12z (docs/phases/12z.md): z11x-s2's strand on the Nether's lava sea, at its own coordinates (the fixture
// 12z-z11x-s2-lava, server 2's region file after the death; testing/strand12z.ts the two moments). The kit the run's (35
// or 8 netherrack), the reflexes on, the standstill watch as in a run, the vanilla perception; the programs the run's:
//   walk     at the walk's start on the first bridge (9440.9 s), the pearl hunt's walk to the forest north, as a program
//            (mc.goTo({x:-1941,y:42,z:-2447},{range:2})); then the way back to the land west of the first bridge.
//   collect  at the bridge's end with 8 (9500.5 s): the model's program of that moment verbatim (collect("netherrack",
//            32, {maxDistance:16})); then the way back.
//   chain    the walk, the model's collect, the way back, one after the other from the walk's start (the death's order).
// One MEASURE row a rep: each program's end, the blocks placed and mined, the bridge's cells left, where the bot ended,
// whether the way back reached the land, deaths. STRAND12Z=walk,collect,chain; STRAND12Z_REPS=n; STRAND12Z_TREE=line|fix
// names the tree; STRAND12Z_LOG=<dir> each rep's lines.
// Needs server 2's world (z11x-s2's death world: the place is patched to the moment where the client's world differs).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { LAVA_BRIDGE_RESERVE, forgetLavaBridgePause } from "./lavaBridge";
import { stopNavigation } from "./nav";
import { VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { BRIDGE27, BRIDGE_END, FOREST_GOAL, LAND, WALK_START, strandSite, type Moment } from "./testing/strand12z";

const ONLY = (process.env.STRAND12Z ?? "walk,collect,chain").split(",").filter(Boolean);
const REPS = Number(process.env.STRAND12Z_REPS ?? 1);
const TREE = process.env.STRAND12Z_TREE ?? "fix";
const LOG_DIR = process.env.STRAND12Z_LOG ?? "";

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

type Kit = Array<[string, number]>;
/** z11x-s2's inventory at 9440.9 s (worn: a golden helmet, iron chest, legs and boots; a shield in the off hand), netherrack apart. */
const KIT: Kit = [
  ["cooked_porkchop", 19], ["gravel", 16], ["coal", 13], ["feather", 12], ["blaze_rod", 7], ["arrow", 4], ["cooked_mutton", 4], ["gold_nugget", 3], ["oak_door", 3], ["shield", 2],
  ["brown_wool", 2], ["chicken", 2], ["oak_boat", 2], ["birch_log", 1], ["bow", 1], ["crafting_table", 1], ["flint", 1], ["furnace", 1], ["iron_helmet", 1], ["nether_wart_block", 1],
  ["oak_planks", 1], ["stick", 1], ["stone_sword", 1], ["water_bucket", 1], ["white_wool", 1], ["wooden_pickaxe", 1]
];
const BUILD = new Set(["cobblestone", "netherrack", "cobbled_deepslate", "blackstone", "stone", "dirt", "andesite", "diorite", "granite", "deepslate", "end_stone", "basalt"]);
const built = (): number => arena.bot.inventory.items().filter((i) => BUILD.has(i.name)).reduce((n, i) => n + i.count, 0);
const carried = (): number => arena.bot.inventory.items().reduce((n, i) => n + i.count, 0);

before(async () => {
  arena = await openArena("Strand12z");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd("time set day");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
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

/** The place at `moment` where the client's world differs from it (the death world elsewhere is the fixture's already). */
async function patch(moment: Moment): Promise<number> {
  const bot = arena.bot;
  const fx = strandSite(moment);
  const K = fx.kept;
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  // Onto the first bridge (in the death world as at both moments): from higher up the fall would kill it.
  await nether(`tp {bot} ${WALK_START.x} ${WALK_START.y} ${WALK_START.z}`);
  // Every chunk of the box at the client (a chunk not there yet reads as air: the whole box would differ).
  const chunks: Vec3[] = [];
  for (let cx = Math.floor(K.x0 / 16); cx <= Math.floor(K.x1 / 16); cx++) for (let cz = Math.floor(K.z0 / 16); cz <= Math.floor(K.z1 / 16); cz++) chunks.push(new Vec3(Math.max(K.x0, cx * 16), K.y0, Math.max(K.z0, cz * 16)));
  await eventually(() => bot.health > 0 && String(bot.game.dimension).includes("nether") && bot.entity.position.distanceTo(new Vec3(WALK_START.x, WALK_START.y, WALK_START.z)) < 1 && chunks.every((c) => !!bot.blockAt(c)), "the place's chunks at the client", 60000);
  await sleep(2000);
  const types = bot.registry.blocksByStateId as unknown as Record<number, { name: string } | undefined>;
  const diffs: Array<{ x: number; y: number; z: number; state: string; liquid: boolean }> = [];
  const p = new Vec3(0, 0, 0);
  for (const [y, z, runs] of fx.rows) {
    for (const [dx, length, i] of runs) {
      const state = fx.palette[i];
      const name = state.replace(/^minecraft:/, "").replace(/\[.*$/, "");
      for (let k = 0; k < length; k++) {
        p.x = K.x0 + dx + k;
        p.y = y;
        p.z = z;
        const seen = types[bot.world.getBlockStateId(p)]?.name ?? "?";
        if (seen === name || (/air$/.test(seen) && /air$/.test(name))) continue;
        diffs.push({ x: p.x, y, z, state, liquid: /lava|water/.test(name) });
      }
    }
  }
  if (diffs.length > 5000) throw new Error(`${diffs.length} cells differ from the fixture: not z11x-s2's world (the first: ${diffs.slice(0, 4).map((x) => `${x.x},${x.y},${x.z} ${types[bot.world.getBlockStateId(new Vec3(x.x, x.y, x.z))]?.name} for ${x.state}`).join("; ")})`);
  diffs.sort((a, b) => Number(a.liquid) - Number(b.liquid) || a.y - b.y);
  for (const d of diffs) await nether(`setblock ${d.x} ${d.y} ${d.z} ${d.state}`);
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 48},y=0,z=${K.z0 - 48},dx=${K.x1 - K.x0 + 96},dy=130,dz=${K.z1 - K.z0 + 96}]`);
  await nether("kill @e[type=minecraft:ghast]");
  await sleep(1500);
  return diffs.length;
}

async function giveKit(netherrack: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  const kit: Kit = [...KIT, ["netherrack", netherrack]];
  for (const [item, n] of kit) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  const total = kit.reduce((s, [, n]) => s + n, 0);
  await eventually(() => carried() >= total, "the kit", 10000);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield", "the kit on", 8000);
  const pick = bot.inventory.items().find((i) => i.name === "wooden_pickaxe");
  if (pick) await bot.equip(pick, "hand").catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
}

async function toStart(at: { x: number; y: number; z: number }): Promise<void> {
  const bot = arena.bot;
  await nether(`tp {bot} ${at.x} ${at.y} ${at.z} 180 20`);
  await eventually(() => Math.abs(bot.entity.position.x - at.x) < 0.05 && Math.abs(bot.entity.position.z - at.z) < 0.05 && Math.abs(bot.entity.position.y - at.y) < 0.2 && bot.entity.onGround, "at the start", 20000);
  await sleep(800);
}

const WALK = `return await mc.goTo({x:${FOREST_GOAL.x},y:${FOREST_GOAL.y},z:${FOREST_GOAL.z}},{range:2,timeoutMs:60000});`;
/** The model's program at 9500.5 s (turn 209), verbatim. */
const COLLECT = 'const bs = mc.findBlocks("netherrack",{maxDistance:16,count:20}); log(bs.slice(0,8)); if(bs.length){const r=await mc.collect("netherrack",32,{maxDistance:16}); log(r.mined);} return mc.inventory();';
const BACK = `return await mc.goTo({x:${LAND.x},z:${LAND.z}},{range:3,timeoutMs:60000});`;

interface Step {
  what: string;
  status: string;
  seconds: number;
  placed: number;
  mined: string;
}

async function step(what: string, code: string, timeoutMs: number, lines: string[]): Promise<Step> {
  const bot = arena.bot;
  forgetLavaBridgePause(bot);
  const t0 = Date.now();
  const before = built();
  let lowest = before;
  const sampler = setInterval(() => {
    lowest = Math.min(lowest, built());
  }, 200);
  const said = (event: string) => (...a: unknown[]): void => {
    const p = bot.entity?.position;
    lines.push(`${what} ${((Date.now() - t0) / 1000).toFixed(1)} ${p ? `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}` : "?"} [${event}] ${a.map((x) => (typeof x === "string" ? x : JSON.stringify(x)?.slice(0, 200) ?? "")).join(" ").slice(0, 400)}`);
  };
  const events = ["walk_leg", "lava_bridge", "reaction_start", "reaction_end", "standstill", "boat_down", "fall", "lava_escape"].map((e) => [e, said(e)] as const);
  for (const [e, f] of events) bot.on(e as never, f as never);
  arena.body.reflexes.start();
  let status = "";
  try {
    const r = await arena.body.runProgram(code, { timeoutMs, standstill: true });
    status = r.status === "ok" ? "ok" : `${r.status}: ${r.error?.message ?? ""}`;
    lines.push(`${what} result ${status.slice(0, 1500)} | logs ${r.logs.join(" / ").slice(0, 600)}`);
  } catch (error) {
    status = `threw ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    clearInterval(sampler);
    for (const [e, f] of events) bot.removeListener(e as never, f as never);
  }
  await sleep(1000);
  await quiet();
  const placed = Math.max(0, before - Math.min(lowest, built()));
  const m = /mined (\d+) of (\d+)/.exec(status);
  return { what, status, seconds: (Date.now() - t0) / 1000, placed, mined: m ? m[1] : status === "ok" && what === "collect" ? "all" : "-" };
}

function bridgeLeft(): number {
  let n = 0;
  for (let z = BRIDGE27.z0; z <= BRIDGE27.z1; z++) if (arena.bot.blockAt(new Vec3(BRIDGE27.x, BRIDGE27.y, z))?.name === "netherrack") n++;
  return n;
}

async function rep(t: TestContext, name: string, n: number): Promise<{ back: boolean; died: boolean; reserveOnly: boolean; row: string }> {
  await quiet();
  const moment: Moment = name === "collect" ? "bridgeEnd" : "walk";
  const set = await patch(moment);
  await giveKit(name === "collect" ? 8 : 35);
  await toStart(name === "collect" ? BRIDGE_END : WALK_START);
  const lines: string[] = [`patched ${set} cells to ${moment}`];
  const deaths0 = deaths;
  const steps: Step[] = [];
  if (name !== "collect") steps.push(await step("walk", WALK, 90000, lines));
  const afterWalk = arena.bot.entity.position.clone();
  const carriedAfterWalk = built();
  if (name !== "walk") steps.push(await step("collect", COLLECT, 60000, lines));
  const cells = bridgeLeft();
  const before = arena.bot.entity.position.clone();
  steps.push(await step("back", BACK, 90000, lines));
  const p = arena.bot.entity.position;
  const toLand = Math.hypot(p.x - LAND.x, p.z - LAND.z);
  const died = deaths !== deaths0;
  const back = !died && toLand <= 4;
  // The walk left the bot with only the lava bridge's reserve (the run: 8 at its bridge's end over the lava sea).
  const reserveOnly = name !== "collect" && carriedAfterWalk <= LAVA_BRIDGE_RESERVE;
  const row = `MEASURE STRAND12Z ${TREE} ${name} ${n}: ${died ? "DIED " : ""}${reserveOnly ? "RESERVE ONLY after the walk, " : ""}back ${back ? "yes" : "NO"} (${toLand.toFixed(1)} off the land at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}) | after the walk at ${afterWalk.x.toFixed(1)},${afterWalk.y.toFixed(1)},${afterWalk.z.toFixed(1)} with ${carriedAfterWalk} blocks | bridge cells ${cells} of 27 before the way back (from ${before.x.toFixed(1)},${before.z.toFixed(1)}) | ${steps.map((s) => `${s.what}: ${s.status.slice(0, 160)} (${s.seconds.toFixed(1)} s, placed ${s.placed}, mined ${s.mined})`).join(" | ")}`;
  t.diagnostic(row);
  console.log(row);
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${TREE}-${name}-${n}.txt`), `${row}\n${lines.join("\n")}\n`);
  }
  if (died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  return { back, died, reserveOnly, row };
}

for (const name of ["walk", "collect", "chain"]) {
  test(`12z ${name}: z11x-s2's place, the run's programs; the way back to the land reached, no death`, { skip: !ONLY.includes(name), timeout: 8 * 60_000 * Math.max(1, REPS) }, async (t) => {
    const rows: Array<{ back: boolean; died: boolean; reserveOnly: boolean; row: string }> = [];
    for (let n = 1; n <= REPS; n++) rows.push(await rep(t, name, n));
    for (const r of rows) {
      assert.ok(!r.died, r.row);
      assert.ok(r.back, r.row);
      assert.ok(!r.reserveOnly, `the walk did not spend the blocks down to the reserve: ${r.row}`);
    }
  });
}
