// Round 7s on the server: the low-health flight that stood still with a zombie at its back.
// The death of z1w-s1 (2026-11-22, 52.4 min, the line d6432ed): at night at the surface in full gear (a golden helmet,
// iron, a shield, a stone sword), gatherFood had climbed a shaft up through a hill from y 92 to 105 and came back down
// it; the defend against two zombies at its foot (the shield down on every hit, a stone pickaxe in hand while the chase
// dug down the shaft) stopped at 11, and the low-health flight (`flee`, under the rock of the hill's foot: the trail's
// retreat) rose 2 with 4 blocks placed and then stood at one spot for 6 s while one zombie hit it 8 times from 0.5 to
// 0.7 off at its own height. Dead at 52.43, "stopped: the bot died".
//
// The site (S, in a barrier box x -24..24, y 0..21, z -24..30, at night, lit so that nothing spawns): a stone floor at
// 0, a hill x -24..24, z 0..30 with its top at 13 (feet 14), a porch under its north face (x -24..24, z 0..2, y 1..3:
// rock over the head, the open field north of it), a shaft (0, 4..13, 1) up through the hill from the porch's roof to
// the top, its tower blocks dug again as the bot came down. Cases:
//  1. "z1w": the bot in the porch at the shaft's foot in z1w-s1's kit at health 11, food 16, its trail the walk on the
//     hilltop from 27 south and down the shaft, two zombies beside it (west and north): the reflexes on for 30 s.
//     The line's retreat goes for the trail's far end on the hilltop (only a tower up the shaft leads there) and stands.
//  2. "shield": the shield drill on the floor of the field (the reflexes on, health 20, z1w-s1's kit): one zombie, then
//     two; the hits that land with the shield up and down.
//  3. "worn": z1o-open-s7's worn armour (the helmet 14 %, the boots 5 %, chest 23 %, legs 18 %) at night on the
//     field: the care's read of it.
// STUCKFLEE7S names the cases (a comma list; all by default), STUCKFLEE7S_REPS the reps (default 3); STUCKFLEE7S_LOG a
// file for the tick log (keys, goal, the plugin's state, events).
// Run with: npx tsx tools/coordinator/lockrun.ts 1 7s -- npx tsx --test --test-concurrency=1 src/body/stuckFlee7s.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";
import { walledCells, watchHealthLoss } from "./breakOff";
import { cautionOf, forgetCaution } from "./caution";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.STUCKFLEE7S ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.STUCKFLEE7S_REPS ?? 3);
const LOG = process.env.STUCKFLEE7S_LOG ?? "";

let arena: Arena;
const h = arenaHelpers(() => arena);

/** The site's origin: x east, z south; the floor's top at S.y - 1 (feet at S.y + 1 over the stone at S.y). */
const S = { x: 7200, y: 120, z: 7700 };
const at = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: S.x + x, y: S.y + y, z: S.z + z });
const BOX = { x0: -25, x1: 25, y0: -1, y1: 22, z0: -25, z1: 31 };

before(async () => {
  arena = await openArena("StuckFleeBot");
  watchHealthLoss(arena.bot);
});

after(async () => {
  arena?.body.reflexes.stop();
  await clearSite().catch(() => undefined);
  await arena?.cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await nextRep();
});

/** The reflexes off, the respawn waited for, the arena as at a test's start, the client's entities forgotten. */
async function nextRep(): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await arena.reset();
  walledCells(arena.bot).length = 0;
  placedBlocks(arena.bot).length = 0;
  for (const e of Object.values(arena.bot.entities)) if (e !== arena.bot.entity) delete arena.bot.entities[e.id];
  forgetCaution(arena.bot);
}

async function fillSite(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}
const fillRel = (lo: [number, number, number], hi: [number, number, number], block: string): Promise<void> => fillSite(at(...lo), at(...hi), `minecraft:${block}`);

async function killInSite(): Promise<void> {
  const a = at(BOX.x0, BOX.y0, BOX.z0);
  const b = at(BOX.x1, BOX.y1, BOX.z1);
  await h.run(`kill @e[type=!minecraft:player,x=${a.x},y=${a.y},z=${a.z},dx=${b.x - a.x},dy=${b.y - a.y},dz=${b.z - a.z}]`).catch(() => undefined);
}

async function clearSite(): Promise<void> {
  await killInSite();
  for (const [y0, y1] of [[BOX.y0, 8], [9, BOX.y1]]) await fillRel([BOX.x0, y0, BOX.z0], [BOX.x1, y1, BOX.z1], "air").catch(() => undefined);
  const a = at(BOX.x0, 0, BOX.z0);
  const b = at(BOX.x1, 0, BOX.z1);
  await h.run(`forceload remove ${a.x} ${a.z} ${b.x} ${b.z}`).catch(() => undefined);
}

/** The light blocks that keep the night's mobs from spawning: over the field, in the porch, over the hilltop. */
const LIGHTS: Array<[number, number, number]> = [
  [-18, 4, -18], [-6, 4, -18], [6, 4, -18], [18, 4, -18], [-18, 4, -8], [-6, 4, -8], [6, 4, -8], [18, 4, -8],
  [-18, 3, 2], [-8, 3, 2], [8, 3, 2], [18, 3, 2],
  [-18, 16, 8], [-6, 16, 8], [6, 16, 8], [18, 16, 8], [-18, 16, 22], [-6, 16, 22], [6, 16, 22], [18, 16, 22]
];

/** The site: barriers on its six faces, air inside, the stone floor, the hill, its porch and the shaft; lit. */
async function site(): Promise<void> {
  const a = at(BOX.x0, 0, BOX.z0);
  const b = at(BOX.x1, 0, BOX.z1);
  await h.run(`forceload add ${a.x} ${a.z} ${b.x} ${b.z}`);
  const { x0, x1, y0, y1, z0, z1 } = BOX;
  for (const [lo, hi] of [
    [[x0, y0, z0], [x1, y0, z1]],
    [[x0, y1, z0], [x1, y1, z1]],
    [[x0, y0, z0], [x0, y1, z1]],
    [[x1, y0, z0], [x1, y1, z1]],
    [[x0, y0, z0], [x1, y1, z0]],
    [[x0, y0, z1], [x1, y1, z1]]
  ] as Array<[[number, number, number], [number, number, number]]>) await fillRel(lo, hi, "barrier");
  for (const [ya, yb] of [[1, 8], [9, 15], [16, y1 - 1]]) await fillRel([x0 + 1, ya, z0 + 1], [x1 - 1, yb, z1 - 1], "air");
  await killInSite();
  await fillRel([x0 + 1, 0, z0 + 1], [x1 - 1, 0, z1 - 1], "stone");
  // The hill, its porch (rock over the head, open to the field) and the shaft up through it.
  await fillRel([x0 + 1, 1, 0], [x1 - 1, 13, z1 - 1], "stone");
  await fillRel([x0 + 1, 1, 0], [x1 - 1, 3, 2], "air");
  await fillRel([0, 4, 1], [0, 13, 1], "air");
  for (const c of LIGHTS) {
    const p = at(...c);
    await h.run(`setblock ${p.x} ${p.y} ${p.z} minecraft:light[level=15]`);
  }
}

/** The site as the client sees it, once the bot is in it. */
async function siteSeen(): Promise<void> {
  await eventually(() => h.nameAt(at(0, 10, 1)) === "air" && h.nameAt(at(0, 10, 2)) === "stone" && h.nameAt(at(3, 2, 1)) === "air" && h.nameAt(at(3, 4, 1)) === "stone", "the site at the client", 10000);
}

/**
 * z1w-s1's kit: a golden helmet and iron chestplate, leggings and boots (78 to 92 % at the death: the trace's), a shield
 * in the off hand (93 %) and two more carried, a stone sword (85 %), a stone and an iron pickaxe, 128 cobblestone, 2
 * dirt, 36 diorite, one cooked chicken.
 */
async function kit(worn: { head?: number; chest?: number; legs?: number; feet?: number } = {}): Promise<void> {
  const damage = (item: string, left: number | undefined): string => {
    if (left === undefined) return `minecraft:${item}`;
    const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
    return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
  };
  for (const [slot, item, left] of [
    ["head", "golden_helmet", worn.head ?? 0.92],
    ["chest", "iron_chestplate", worn.chest ?? 0.95],
    ["legs", "iron_leggings", worn.legs ?? 0.95],
    ["feet", "iron_boots", worn.feet ?? 0.94]
  ] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${damage(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${damage("shield", 0.93)}`);
  // The off-hand shield at the client before the two given ones are counted (h.give counts from what is carried when it
  // is called: a late off-hand slot made the count one too high and the kit timed out; 7w's review, on the line too).
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the off-hand shield", 5000);
  await arena.cmd(`give {bot} ${damage("stone_sword", 0.85)}`);
  await h.give("shield", 2);
  await h.give("stone_pickaxe");
  await h.give("iron_pickaxe");
  await h.give("cobblestone", 64);
  await h.give("cobblestone", 64);
  await h.give("dirt", 2);
  await h.give("diorite", 36);
  await h.give("cooked_chicken", 1);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield" && arena.bot.inventory.slots[5]?.name === "golden_helmet" && arena.bot.inventory.items().some((i) => i.name === "stone_sword"), "the kit on");
  forgetCaution(arena.bot);
}

/** The hunger bar to 16 (no regeneration), then the health to `to` (magic, from full). */
async function hurtTo(to: number): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => arena.bot.food <= 16, "food down", 15000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  if (to >= 20) return;
  await eventually(() => arena.bot.health >= 20, "full health", 8000);
  await arena.cmd(`damage {bot} ${20 - to} minecraft:magic`);
  await eventually(() => arena.bot.health <= to + 0.5, `health ${to}`, 5000);
}

async function tpTo(x: number, y: number, z: number, yaw = 0): Promise<void> {
  const p = at(x, y, z);
  await h.run(`tp ${arena.bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - p.x) < 0.3 && Math.abs(arena.bot.entity.position.z - p.z) < 0.3 && Math.abs(arena.bot.entity.position.y - p.y) < 0.6 && arena.bot.entity.onGround, "the bot in its place", 8000);
  await siteSeen();
}

async function summon(type: string, x: number, y: number, z: number, data = ""): Promise<void> {
  const p = at(x, y, z);
  const out = await summonArmed(h.run, `summon minecraft:${type} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,CanPickUpLoot:0b${data}}`);
  assert.match(out, /Summoned/, out);
}

const r1 = (v: number): number => Math.round(v * 10) / 10;
const rel = (p: { x: number; y: number; z: number }): string => `(${r1(p.x - S.x)},${r1(p.y - S.y)},${r1(p.z - S.z)})`;
/** The zombies in the site (the world's own far off left out). */
const zombies = () => Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && e.name === "zombie" && e.position && e.position.distanceTo(arena.bot.entity.position) <= 24);

// ---- the watch: the reflexes on, every tick and event noted ----------------------------------------------------

interface Watch {
  alive: boolean;
  lowest: number;
  started: string[];
  lines: string[];
  track: string[];
  hurts: Array<{ t: number; shield: boolean; still: boolean; reacting: string | null; text: string }>;
  ticks: string[];
  end: { x: number; y: number; z: number };
  /** The longest the bot stood (moved under 0.3 in 1 s windows, summed) while a zombie was within 2 and a flight had it. */
  stoodInFlight: number;
  /** Hits taken in a flight while the bot had moved under 0.5 in the second before. */
  stillHitsInFlight: number;
  /** The zombies' swings near that came with the shield raised (0.25 s or more): the blows on it (1.21.11 sends no shield-block status). */
  blocked: number;
  /** The zombies' swings seen (each a blow struck at someone). */
  swings: number;
}

const FLIGHTS = new Set(["flee", "flee_group"]);

async function watch(ms: number, label: string): Promise<Watch> {
  const bot = arena.bot;
  let lowest = bot.health;
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  const t0 = Date.now();
  const secs = (): string => ((Date.now() - t0) / 1000).toFixed(2);
  const started: string[] = [];
  const ticks: string[] = [];
  const note = (line: string): void => {
    if (ticks.length < 4000) ticks.push(`${secs()} ${line}`);
  };
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${secs()} ${data.name}: ${data.why.slice(0, 220)}`);
    note(`REACTION ${data.name}: ${data.why.slice(0, 300)}`);
  };
  const hurts: Watch["hurts"] = [];
  const positions: Array<{ t: number; x: number; y: number; z: number }> = [];
  let lastHealth = bot.health;
  // The shield as the server has it: raised by an activateItem with the off hand, down by a deactivateItem (mineflayer's
  // own usingHeldItem goes false on any entity's status packet), blocking from 0.25 s after the raise (blocks_attacks).
  let raisedAt: number | null = null;
  const activate = bot.activateItem.bind(bot);
  const deactivate = bot.deactivateItem.bind(bot);
  bot.activateItem = ((offHand?: boolean) => {
    if (offHand && raisedAt === null) raisedAt = Date.now();
    return activate(offHand);
  }) as typeof bot.activateItem;
  bot.deactivateItem = (() => {
    raisedAt = null;
    return deactivate();
  }) as typeof bot.deactivateItem;
  const shieldUp = (): boolean => raisedAt !== null && Date.now() - raisedAt >= 250;
  const onHealth = (): void => {
    if (bot.health < lastHealth - 0.01) {
      const now = Date.now();
      const back = positions.filter((p) => now - p.t <= 1000);
      const p = bot.entity.position;
      const moved = back.length ? Math.max(...back.map((q) => Math.hypot(q.x - p.x, q.z - p.z, q.y - p.y))) : 0;
      const reacting = arena.body.reflexes.reacting;
      const text = `${secs()}s ${lastHealth.toFixed(1)}->${bot.health.toFixed(1)} at ${rel(p)} shield ${shieldUp() ? "up" : raisedAt !== null ? "rising" : "down"} held ${bot.heldItem?.name ?? "-"} moved1s ${moved.toFixed(2)} ${reacting ?? "-"}; zombies ${zombies().map((e) => `${rel(e.position)} ${r1(e.position.distanceTo(p))}`).join(" ")}`;
      hurts.push({ t: now - t0, shield: shieldUp(), still: moved < 0.5, reacting, text });
      note(`HURT ${text}`);
    }
    lastHealth = bot.health;
  };
  // Every tick: keys, the plugin's state, the goal; one line when it changes, else every 10 ticks.
  let last = "";
  let n = 0;
  let standing = 0;
  let stoodInFlight = 0;
  let windowFrom: { t: number; x: number; y: number; z: number } | null = null;
  const onTick = (): void => {
    const p = bot.entity.position;
    const now = Date.now();
    positions.push({ t: now, x: p.x, y: p.y, z: p.z });
    while (positions.length > 0 && now - positions[0].t > 1500) positions.shift();
    const c = bot.controlState;
    const keys = (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((k) => c[k]).map((k) => k[0]).join("") || "-";
    const pf = bot.pathfinder;
    const goal = pf.goal as unknown as { x?: number; y?: number; z?: number } | null;
    const g = goal ? `goal ${typeof goal.x === "number" ? rel({ x: goal.x, y: goal.y ?? S.y, z: goal.z ?? S.z }) : "?"}` : "no goal";
    const state = `${pf.isMoving() ? "M" : ""}${pf.isBuilding() ? "B" : ""}${pf.isMining() ? "D" : ""}${bot.usingHeldItem ? "U" : ""}` || "-";
    const reacting = arena.body.reflexes.reacting ?? "-";
    const line = `keys ${keys} ${state} ${g} held ${bot.heldItem?.name ?? "-"} ${reacting}`;
    if (line !== last || n % 10 === 0) note(`${rel(p)} v${r1(Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z) * 20)} ${bot.entity.onGround ? "g" : "a"} ${line}`);
    last = line;
    n += 1;
    // Standing in a flight with a zombie at hand: 1 s windows of under 0.3 moved.
    if (FLIGHTS.has(reacting) && zombies().some((e) => e.position.distanceTo(p) <= 2)) {
      if (!windowFrom) windowFrom = { t: now, x: p.x, y: p.y, z: p.z };
      else if (now - windowFrom.t >= 1000) {
        if (Math.hypot(p.x - windowFrom.x, p.y - windowFrom.y, p.z - windowFrom.z) < 0.3) {
          standing += 1;
          stoodInFlight = Math.max(stoodInFlight, standing);
        } else standing = 0;
        windowFrom = { t: now, x: p.x, y: p.y, z: p.z };
      }
    } else {
      windowFrom = null;
      standing = 0;
    }
  };
  const events = ["staged_walk", "flight_plan", "onto_its_block", "recentre_kept", "step_held", "edge_hold", "idle_replan", "wedged_replan", "tower_replan", "mode_replan", "partial_walked", "place_cost_replan", "pillar", "flight_stall", "path_reset", "goal_reached"];
  const listeners = events.map((name) => {
    const fn = (...a: unknown[]): void => note(`EVENT ${name} ${JSON.stringify(a[0] ?? null)?.slice(0, 300)}`);
    bot.on(name as never, fn as never);
    return [name, fn] as const;
  });
  const onPath = (r: { status?: string; path?: unknown[]; time?: number; visitedNodes?: number }): void => note(`EVENT path_update ${r.status} ${r.path?.length ?? 0} moves ${r.time ?? ""}ms ${r.visitedNodes ?? ""} nodes`);
  bot.on("path_update" as never, onPath as never);
  let blocked = 0;
  let swings = 0;
  const onSwing = (entity: { name?: string; position?: { x: number; y: number; z: number } }): void => {
    if (entity.name !== "zombie" || !entity.position || Math.hypot(entity.position.x - bot.entity.position.x, entity.position.z - bot.entity.position.z) > 4) return;
    swings += 1;
    if (shieldUp()) blocked += 1;
    note(`SWING zombie at ${rel(entity.position)} shield ${shieldUp() ? "up" : raisedAt !== null ? "rising" : "down"}`);
  };
  bot.on("entitySwingArm", onSwing as never);
  bot.once("death", onDeath);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("health", onHealth);
  bot.on("physicsTick", onTick);
  const cursor = arena.body.events.cursor();
  const track: string[] = [];
  try {
    let lastTrack = 0;
    while (Date.now() - t0 < ms && !died) {
      lowest = Math.min(lowest, bot.health);
      if (Date.now() - lastTrack >= 1000 && track.length < 70) {
        lastTrack = Date.now();
        track.push(`${((Date.now() - t0) / 1000).toFixed(0)}s ${rel(bot.entity.position)} h${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"}`);
      }
      await sleep(100);
    }
  } finally {
    bot.removeListener("death", onDeath);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("physicsTick", onTick);
    bot.activateItem = activate;
    bot.deactivateItem = deactivate;
    bot.removeListener("path_update" as never, onPath as never);
    bot.removeListener("entitySwingArm", onSwing as never);
    for (const [name, fn] of listeners) bot.removeListener(name as never, fn as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  if (LOG) fs.appendFileSync(LOG, `\n==== ${label} ====\n${started.join("\n")}\n-- lines\n${lines.join("\n")}\n-- ticks\n${ticks.join("\n")}\n`);
  const stillHitsInFlight = hurts.filter((x) => x.still && x.reacting !== null && FLIGHTS.has(x.reacting)).length;
  return { alive: !died, lowest: died ? 0 : r1(lowest), started, lines, track, hurts, ticks, end: bot.entity.position.clone(), stoodInFlight, stillHitsInFlight, blocked, swings };
}

function report(t: { diagnostic(s: string): void }, label: string, o: Watch): void {
  t.diagnostic(`${label}: ${o.alive ? `alive, lowest ${o.lowest}` : "DEAD"}; stood in a flight up to ${o.stoodInFlight} s with a zombie within 2; ${o.stillHitsInFlight} hits standing in a flight; ${o.hurts.length} hits (${o.hurts.filter((x) => x.shield).length} with the shield up); end ${rel(o.end)}`);
  t.diagnostic(`${label} started: ${o.started.join(" | ")}`);
  t.diagnostic(`${label} lines: ${o.lines.map((l) => l.slice(0, 500)).join(" | ") || "none"}`);
  t.diagnostic(`${label} track: ${o.track.join("; ")}`);
  t.diagnostic(`${label} hurts: ${o.hurts.map((x) => x.text).join("; ") || "none"}`);
}

// ---- 1. z1w-s1's spot ---------------------------------------------------------------------------------------

/** The bot's feet in the porch, one west of the shaft's foot. */
const FOOT = { x: -0.5, y: 1, z: 1.5 };

/**
 * z1w-s1's trail as the reflexes note it (a point each block walked): along the hilltop from 27 south to the shaft's
 * top, down the shaft (its tower dug again) to its foot, a step west; a point every 0.3 s, the last where the bot stands.
 */
function z1wTrail(): Array<{ x: number; y: number; z: number; t: number; air: boolean }> {
  const points: Array<[number, number, number]> = [];
  for (let z = 28; z >= 2; z--) points.push([0.5, 14, z + 0.5]);
  for (let y = 14; y >= 1; y--) points.push([0.5, y, 1.5]);
  points.push([FOOT.x, FOOT.y, FOOT.z]);
  const now = Date.now();
  return points.map(([x, y, z], i) => ({ ...at(x, y, z), t: now - (points.length - 1 - i) * 300, air: true }));
}

async function z1wSpot(): Promise<void> {
  await site();
  await arena.cmd("time set 18000");
  await tpTo(FOOT.x, FOOT.y, FOOT.z, 90);
  await kit();
  await hurtTo(11);
  await summon("zombie", FOOT.x - 1.2, 1, FOOT.z - 0.3);
  await summon("zombie", FOOT.x + 0.2, 1, FOOT.z - 2.2);
  await eventually(() => zombies().length >= 2, "the zombies at the client", 8000);
}

/** The reflexes on with z1w-s1's trail laid (the start empties it; the first tick is 250 ms on). */
function startWithTrail(): void {
  arena.body.reflexes.start();
  const r = arena.body.reflexes as unknown as { trail: unknown[] };
  r.trail = z1wTrail();
}

describe("the flight that stands still with a zombie at its back (7s)", () => {
  test("z1w-s1's spot: under the hill's rock at the foot of its own dug shaft, its trail up it and along the top, two zombies at hand, health 11, full gear: no standing in the flight, alive", { skip: !want("z1w") }, async (t) => {
    const outcomes: Watch[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      if (rep > 0) await nextRep();
      await z1wSpot();
      startWithTrail();
      const o = await watch(30000, `z1w rep ${rep + 1}`);
      report(t, `z1w rep ${rep + 1}`, o);
      outcomes.push(o);
    }
    t.diagnostic(`SUMMARY z1w alive ${outcomes.filter((o) => o.alive).length}/${outcomes.length}, lowest ${outcomes.map((o) => o.lowest).join(", ")}, stood ${outcomes.map((o) => o.stoodInFlight).join(", ")} s, still hits ${outcomes.map((o) => o.stillHitsInFlight).join(", ")}`);
    for (const o of outcomes) {
      assert.ok(o.alive, `alive: ${o.lines.join(" | ")}`);
      assert.ok(o.stoodInFlight < 2, `no 2 s standing in a flight with a zombie within 2 (${o.stoodInFlight} s): ${o.lines.join(" | ")}`);
    }
  });
});

// ---- 2. the shield drill ------------------------------------------------------------------------------------

describe("the shield against zombies (7s)", () => {
  test("one zombie, then two, at health 20 in z1w-s1's kit on open ground: the hits that land with the shield up and down", { skip: !want("shield") }, async (t) => {
    const rows: string[] = [];
    let deaths = 0;
    const tally = new Map<number, { hits: number; up: number; blocked: number; swings: number; left: number; lost: number }>();
    for (const count of [1, 2]) {
      for (let rep = 0; rep < REPS; rep++) {
        await nextRep();
        await site();
        await arena.cmd("time set 18000");
        await tpTo(0.5, 1, -12.5, 180);
        await kit();
        await hurtTo(20);
        await summon("zombie", 0.5, 1, -8.5);
        if (count === 2) await summon("zombie", 3.5, 1, -10.5);
        await eventually(() => zombies().length >= count, "the zombies at the client", 8000);
        arena.body.reflexes.start();
        const o = await watch(25000, `shield ${count} rep ${rep + 1}`);
        const left = zombies().filter((e) => (e as { health?: number }).health !== 0).length;
        const u = o.hurts.filter((x) => x.shield).length;
        const d = o.hurts.length - u;
        const k = tally.get(count) ?? { hits: 0, up: 0, blocked: 0, swings: 0, left: 0, lost: 0 };
        tally.set(count, { hits: k.hits + o.hurts.length, up: k.up + u, blocked: k.blocked + o.blocked, swings: k.swings + o.swings, left: k.left + left, lost: k.lost + (o.alive ? 20 - o.lowest : 20) });
        if (!o.alive) deaths += 1;
        rows.push(`${count} zombie${count === 1 ? "" : "s"} rep ${rep + 1}: ${o.alive ? `alive, lowest ${o.lowest}` : "DEAD"}; hits ${o.hurts.length} (${u} shield up, ${d} down), ${o.swings} zombie swings near, ${o.blocked} of them on the raised shield; ${left} left; started ${o.started.map((s) => s.slice(0, 90)).join(" | ")}`);
        t.diagnostic(rows[rows.length - 1]);
        t.diagnostic(`  lines: ${o.lines.map((l) => l.slice(0, 300)).join(" | ")}`);
        t.diagnostic(`  hurts: ${o.hurts.map((x) => x.text).join("; ")}`);
      }
    }
    for (const [count, k] of tally) t.diagnostic(`SUMMARY shield ${count} zombie${count === 1 ? "" : "s"}, ${REPS} reps: ${k.hits} hits landed (${k.up} with the shield up, ${k.hits - k.up} down), ${k.swings} zombie swings near, ${k.blocked} of them on the raised shield; health lost ${r1(k.lost)} in all; ${k.left} zombies left alive after 25 s`);
    t.diagnostic(`SUMMARY shield: ${deaths} deaths in all`);
    assert.equal(deaths, 0, rows.join("\n"));
  });
});

// ---- 3. worn armour -----------------------------------------------------------------------------------------

describe("worn armour in the care's read (7s)", () => {
  test("z1o-open-s7's worn armour at night on open ground (the helmet 14 %, the boots 5 %, chest 23 %, legs 18 %): read below full; whole armour full", { skip: !want("worn") }, async (t) => {
    await site();
    await arena.cmd("time set 18000");
    await tpTo(0.5, 1, -12.5, 180);
    await kit({ head: 0.14, chest: 0.23, legs: 0.18, feet: 0.05 });
    await eventually(() => (arena.bot.time?.timeOfDay ?? 0) >= 13000, "the night at the client", 8000);
    forgetCaution(arena.bot);
    const worn = cautionOf(arena.bot);
    t.diagnostic(`worn: ${worn.armour}: ${worn.words}`);
    await nextRep();
    await site();
    await arena.cmd("time set 18000");
    await tpTo(0.5, 1, -12.5, 180);
    await kit();
    await eventually(() => (arena.bot.time?.timeOfDay ?? 0) >= 13000, "the night at the client", 8000);
    forgetCaution(arena.bot);
    const whole = cautionOf(arena.bot);
    t.diagnostic(`whole: ${whole.armour}: ${whole.words}`);
    assert.equal(whole.armour, "full");
    assert.notEqual(worn.armour, "full", worn.words);
  });
});
