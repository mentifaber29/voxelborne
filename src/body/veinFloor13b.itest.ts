// Round 13b (docs/phases/13b.md): z12b-s8's fall in its own strip mine. At y 16 the east shaft of the pair at z 17946 showed
// an iron vein (2 by 2 by 2, over the shaft's roof and beside it); after the vein the bot stood in the shaft, on its floor
// (4857, 16, 17946), with a cave from y 15 to y 0 under it, and fell 17 straight down (20 to 6), into a creeper.
// The drill: the place in place (fixture 13b-z12b-s8-vein put back to before the shaft pair, testing/vein13b.ts), cell by
// cell before each rep (patchSite); the bot on the strip mine's stand (4855, 16, 17946) facing north, the run's kit (no
// armour, a stone sword, stone and wooden pickaxes, 10 raw iron); the run's program mc.stripMine({ want: { iron: 20 } })
// (90 s here), the reflexes on. A fresh call digs its shafts at its first cell: the pair at z 17946, as in the run.
// Case "walk" (VEIN13B_CASE=call,walk; default call): the place at the vein's line (afterTheVein: the vein dug, the four
// cells dug after it there again), the bot where the fall began, (4857.5, 17, 17946.5) in the east shaft; the walk the fall
// record names, lookFromUnder's to its stand for the hole over the shaft's third cell (4858, 17, 17946), as standAt makes
// it (runGoal, GoalBlock, 6 s, under the cave guard): the line's stand the shaft's foot (4858, 16, 17946), the fix's
// stripPlan.ts holeLookStand.
// One VEIN13B line a rep: fell (the feet under y 15), the lowest feet y and health, the floor cells at y 16 under the
// shafts that went with the cave under them, the vein's ores left, the strip lines, the cells changed near the vein (with
// where the bot stood then).
// VEIN13B_REPS=n (default 1), VEIN13B_TREE names the tree in the log, VEIN13B_LOG appends the lines to a file,
// VEIN13B_ASSERT=0 logs only. Mobs off (spawn_mobs false, set back after). Needs a running server (MC_SERVER, under lockrun).
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { caveWalkGuard } from "./bareCave";
import { holdIdle } from "./holds";
import { runGoal } from "./nav";
import { forgetStripMine, type StripMineResult } from "./stripMine";
import * as stripPlan from "./stripPlan";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { patchSite, readSite } from "./testing/siteFixture";
import { AFTER_THE_VEIN, FLOOR, ORES, STAND, afterTheVein, beforeTheShafts } from "./testing/vein13b";

const REPS = Number(process.env.VEIN13B_REPS ?? 1);
const CHECK = process.env.VEIN13B_ASSERT !== "0";
const TREE = process.env.VEIN13B_TREE ?? "fix";
const LOG = process.env.VEIN13B_LOG ?? "";
const CASES = (process.env.VEIN13B_CASE ?? "call").split(",").map((c) => c.trim()).filter(Boolean) as Array<"call" | "walk">;
/** The walk case's shaft cell (the hole over it dug by the vein's walk) and where the bot stood when the fall began. */
const SHAFT3 = { x: 4858, y: 17, z: 17946 };
const FALL_START = { x: 4857.5, y: 17, z: 17946.5 };

let arena: Arena;
const h = arenaHelpers(() => arena);
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const site = readSite("13b-z12b-s8-vein");
const before13b = beforeTheShafts(site);
const vein13b = afterTheVein(site);
const K = site.kept;
const BOX = `x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 10},dz=${K.z1 - K.z0}`;

before(async () => {
  arena = await openArena("VeinFloorBot");
  await arena.cmd("gamerule spawn_mobs false");
  await run(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await run(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** z12b-s8's kit in the strip mine (its state at 1766 s): no armour; 10 raw iron of the 20 wanted. */
async function kit(): Promise<void> {
  await h.give("stone_pickaxe");
  await h.give("wooden_pickaxe");
  await h.give("stone_sword");
  await h.give("cobblestone", 64);
  await h.give("cobblestone", 64);
  await h.give("cobblestone", 64);
  await h.give("dirt", 27);
  await h.give("raw_iron", 10);
  await h.give("cooked_chicken", 7);
  await h.give("crafting_table");
  await h.give("furnace");
  await h.give("gravel", 17);
  await h.give("andesite", 16);
  await h.give("acacia_planks", 18);
  await h.give("stick", 3);
}

interface Rep {
  fell: boolean;
  lowestY: number;
  lowestHealth: number;
  end: string;
  status: string;
  stopped: string;
  floorsGone: string[];
  oresLeft: number;
  lines: string[];
  changes: string[];
  held: string[];
  /** After the vein's line: the walks' goals, plans (first nodes, digs d, blocks p), resets, refusals, and the bot 5 times a second. */
  walk: string[];
  /** Every loss of health: when, how much, where, and the damage's kind (the server's damage_event). */
  hurts: string[];
}

/** The stand lookFromUnder walks to for a hole over `shaft`, by this tree's rule: holeLookStand (13b), else the shaft's foot. */
function standFor(shaft: Vec3Like): Vec3Like | null {
  const rule = (stripPlan as unknown as { holeLookStand?: (s: Vec3Like, read: (p: Vec3Like) => { name: string; full: boolean } | null) => { at: Vec3Like } | null }).holeLookStand;
  // 13j: VEIN13B_STAND=foot walks to the shaft's foot as the line before 13b did (the walk whose plan digs the floor over the
  // cave), for the dig rule's measure on a tree with 13b's stand in it.
  if (!rule || process.env.VEIN13B_STAND === "foot") return { x: shaft.x, y: shaft.y - 1, z: shaft.z };
  return (
    rule(shaft, (p) => {
      const b = arena.bot.blockAt(new Vec3(p.x, p.y, p.z));
      return b ? { name: b.name, full: b.boundingBox === "block" } : null;
    })?.at ?? null
  );
}

async function oneRep(rep: number, kind: "call" | "walk"): Promise<Rep> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await arena.reset();
  forgetStripMine(bot);
  const at = kind === "call" ? { x: STAND.x + 0.5, y: STAND.y, z: STAND.z + 0.5 } : FALL_START;
  // First onto the strip mine's stand (its floor is never dug): the cell the walk starts in may have lost its floor in the
  // rep before, and the place is put back with the bot standing there.
  await run(`tp {bot} ${STAND.x + 0.5} ${STAND.y} ${STAND.z + 0.5} 180 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (STAND.x + 0.5)) < 1 && bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 60000);
  await sleep(1500);
  const set = await patchSite(run, kind === "call" ? before13b : vein13b, (p) => bot.blockAt(p), 5, 2000);
  await run(`kill @e[type=!minecraft:player,${BOX}]`);
  await run(`kill @e[type=!minecraft:player,${BOX}]`);
  await run(`tp {bot} ${at.x} ${at.y} ${at.z} 180 0`);
  await kit();
  await run("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20, "the bot healed", 10000);
  if (kind === "call") await eventually(() => ORES.every((p) => bot.blockAt(p)?.name === "iron_ore") && bot.blockAt(FLOOR)?.name === "stone", "the vein and the floor at the client", 20000);
  else await eventually(() => ORES.every((p) => bot.blockAt(p)?.name === "air") && AFTER_THE_VEIN.every((p) => bot.blockAt(p)?.name === "stone"), "the place at the vein's line at the client", 20000);
  await sleep(1000);
  console.log(`rep ${rep}: the place put back (${set.join("+")} cells), the bot at (${r1(bot.entity.position.x)}, ${r1(bot.entity.position.y)}, ${r1(bot.entity.position.z)})`);

  const o: Rep = { fell: false, lowestY: 99, lowestHealth: 20, end: "", status: "", stopped: "", floorsGone: [], oresLeft: 0, lines: [], changes: [], held: [], walk: [], hurts: [] };
  const t0 = Date.now();
  const secs = (): number => r1((Date.now() - t0) / 1000);
  let veinAt = kind === "walk" ? Date.now() : 0;
  const onLine = (l: unknown): void => {
    o.lines.push(`${secs()} ${String(l).slice(0, 220)}`);
    if (!veinAt && /^mined iron_ore at \(4856, 17, 17945\)/.test(String(l))) veinAt = Date.now();
  };
  const afterVein = (): boolean => veinAt > 0 && Date.now() - veinAt < 15_000;
  const node = (n: { x: number; y: number; z: number; toBreak?: Array<{ x: number; y: number; z: number }>; toPlace?: Array<{ x: number; y: number; z: number; dx?: number; dy?: number; dz?: number }> }): string =>
    `${r1(n.x)},${r1(n.y)},${r1(n.z)}${n.toBreak?.length ? ` d[${n.toBreak.map((b) => `${b.x},${b.y},${b.z}`).join(" ")}]` : ""}${n.toPlace?.length ? ` p[${n.toPlace.map((b) => `${b.x + (b.dx ?? 0)},${b.y + (b.dy ?? 0)},${b.z + (b.dz ?? 0)}`).join(" ")}]` : ""}`;
  const onPlan = (r: { status: string; path: Array<Parameters<typeof node>[0]> }): void => {
    if (afterVein()) o.walk.push(`${secs()} plan ${r.status} ${r.path.slice(0, 5).map(node).join(" > ")}`);
  };
  const onGoal = (g: { x?: number; y?: number; z?: number } | null): void => {
    if (afterVein()) o.walk.push(`${secs()} goal ${g ? `${g.constructor?.name} ${g.x},${g.y},${g.z}` : "none"}`);
  };
  const onReset = (why: unknown): void => {
    if (afterVein()) o.walk.push(`${secs()} reset ${String(why)}`);
  };
  const onCave = (what: unknown): void => {
    if (afterVein()) o.walk.push(`${secs()} cave ${String(what).slice(0, 160)}`);
  };
  const onHeld = (what: unknown): void => {
    o.held.push(`${secs()} ${String(what).slice(0, 160)}`);
  };
  // Every change of a cell round the vein and the east shaft, with where the bot stood (the trace has no digs: the plugin's
  // reset takes every diggingCompleted listener away).
  const near = (p: Vec3): boolean => p.x >= 4850 && p.x <= 4861 && p.y >= 14 && p.y <= 19 && p.z >= 17942 && p.z <= 17949;
  const onBlock = (old: { name: string; position: Vec3 } | null, now: { name: string; position: Vec3 } | null): void => {
    const p = now?.position ?? old?.position;
    if (!p || !near(p) || old?.name === now?.name) return;
    const e = bot.entity.position;
    o.changes.push(`${secs()} ${p.x},${p.y},${p.z} ${old?.name}>${now?.name} bot(${r1(e.x)},${r1(e.y)},${r1(e.z)})${bot.entity.onGround ? "g" : "a"}`);
  };
  bot.on("strip_mine" as never, onLine as never);
  bot.on("work_slice_held" as never, onHeld as never);
  bot.on("plan_held" as never, onHeld as never);
  bot.on("blockUpdate", onBlock as never);
  let health = bot.health;
  const onHealth = (): void => {
    if (bot.health < health - 0.01) {
      const p = bot.entity.position;
      o.hurts.push(`${secs()} ${r1(health)}>${r1(bot.health)} at ${r1(p.x)},${r1(p.y)},${r1(p.z)}`);
    }
    health = bot.health;
  };
  const onDamage = (packet: { entityId: number; sourceTypeId: number }): void => {
    if (packet.entityId === bot.entity.id) o.hurts.push(`${secs()} damage type ${packet.sourceTypeId}`);
  };
  bot.on("health", onHealth);
  bot._client.on("damage_event", onDamage as never);
  bot.on("path_update" as never, onPlan as never);
  bot.on("goal_updated" as never, onGoal as never);
  bot.on("path_reset" as never, onReset as never);
  bot.on("cave_explore" as never, onCave as never);
  let sampling = true;
  let lastTrack = 0;
  const sampler = (async () => {
    while (sampling) {
      const y = bot.entity.position.y;
      o.lowestY = Math.min(o.lowestY, y);
      o.lowestHealth = Math.min(o.lowestHealth, bot.health);
      if (afterVein() && Date.now() - lastTrack >= 200) {
        lastTrack = Date.now();
        const p = bot.entity.position;
        o.walk.push(`${secs()} at ${r1(p.x)},${r1(p.y)},${r1(p.z)}${bot.entity.onGround ? "g" : "a"}${bot.targetDigBlock ? ` digging ${bot.targetDigBlock.position.x},${bot.targetDigBlock.position.y},${bot.targetDigBlock.position.z}` : ""}`);
      }
      if (y < 15 && !o.fell) {
        o.fell = true;
        // Fallen into the cave: the call is cut (the run's way on from there is not this round's).
        setTimeout(() => arena.body.interrupt("the drill: fell into the cave"), 1500);
      }
      await sleep(50);
    }
  })();
  try {
    arena.body.reflexes.start();
    if (kind === "call") {
      const r = await arena.body.runProgram("return await mc.stripMine({want:{iron:20},maxSeconds:90});", { timeoutMs: 130_000 });
      o.status = r.status;
      const v = r.status === "ok" ? (r.value as StripMineResult) : undefined;
      o.stopped = v ? `${v.stoppedBecause} (mined ${JSON.stringify(v.mined)})` : (r.error?.message ?? "").slice(0, 200);
    } else {
      const stand = standFor(SHAFT3);
      o.stopped = `the stand ${stand ? `${stand.x},${stand.y},${stand.z}` : "none"}`;
      // The walk as inside the strip mine's program: the body's chores between programs held off (early_gear set a
      // crafting table in the shaft and took the walk over in the first tries).
      holdIdle(bot, "13b drill walk", true);
      if (stand) {
        await runGoal(caveWalkGuard(arena.body.context()), new goals.GoalBlock(stand.x, stand.y, stand.z), 6000, "under a hole an ore left over a shaft").then(
          () => (o.status = "reached"),
          (error: unknown) => (o.status = `failed: ${String((error as Error)?.message ?? error).slice(0, 120)}`)
        );
      } else o.status = "no walk";
      await sleep(2500);
      holdIdle(bot, "13b drill walk", false);
    }
  } finally {
    sampling = false;
    await sampler;
    arena.body.reflexes.stop();
    bot.removeListener("strip_mine" as never, onLine as never);
    bot.removeListener("work_slice_held" as never, onHeld as never);
    bot.removeListener("plan_held" as never, onHeld as never);
    bot.removeListener("blockUpdate", onBlock as never);
    bot.removeListener("health", onHealth);
    bot._client.removeListener("damage_event", onDamage as never);
    bot.removeListener("path_update" as never, onPlan as never);
    bot.removeListener("goal_updated" as never, onGoal as never);
    bot.removeListener("path_reset" as never, onReset as never);
    bot.removeListener("cave_explore" as never, onCave as never);
  }
  const e = bot.entity.position;
  o.end = `(${r1(e.x)}, ${r1(e.y)}, ${r1(e.z)})`;
  o.oresLeft = ORES.filter((p) => bot.blockAt(p)?.name === "iron_ore").length;
  // The cells at y 16 under the shafts (x 4851..4859 but the tunnel's) with open space under them, gone.
  for (let x = 4851; x <= 4859; x++) {
    if (x === STAND.x) continue;
    for (const z of [17944, 17945, 17946, 17947]) {
      const c = new Vec3(x, 16, z);
      const under = bot.blockAt(c.offset(0, -1, 0));
      if (bot.blockAt(c)?.name !== "stone" && under && /air/.test(under.name)) o.floorsGone.push(`${x},16,${z}`);
    }
  }
  await sleep(500);
  return o;
}

test(`z12b-s8's strip mine: the vein over the east shaft, no fall into the cave under it (${CASES.join(", ")}; ${REPS} reps)`, { timeout: CASES.length * REPS * 260_000 + 60_000 }, async () => {
  const reps: Array<Rep & { kind: string }> = [];
  for (const kind of CASES) for (let rep = 1; rep <= REPS; rep++) {
    const o = { ...(await oneRep(rep, kind)), kind };
    reps.push(o);
    const line = `VEIN13B tree=${TREE} case=${kind} rep=${rep} fell=${o.fell} lowestY=${r1(o.lowestY)} lowestHealth=${r1(o.lowestHealth)} end=${o.end} status=${o.status} oresLeft=${o.oresLeft} floorsGone=[${o.floorsGone.join(" ")}] hurts=${JSON.stringify(o.hurts)} stopped="${o.stopped}" held=${JSON.stringify(o.held)} lines=${JSON.stringify(o.lines)} changes=${JSON.stringify(o.changes)} walk=${JSON.stringify(o.walk)}`;
    console.log(line);
    if (LOG) fs.appendFileSync(LOG, line + "\n");
  }
  if (!CHECK) return;
  for (const [i, o] of reps.entries()) {
    assert.equal(o.fell, false, `rep ${i + 1}: fell into the cave (lowest y ${r1(o.lowestY)}, health ${r1(o.lowestHealth)})`);
    assert.ok(o.lowestHealth >= 18, `rep ${i + 1}: health down to ${r1(o.lowestHealth)}`);
    if (o.kind === "call") assert.ok(o.oresLeft <= 1, `rep ${i + 1}: ${o.oresLeft} of the vein's 8 ores left`);
  }
});
