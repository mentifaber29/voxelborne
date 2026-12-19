// Round 19f4 on the server (docs/phases/19f4.md): the hold on a climb, the way down a column of climb plants, the ladder's care.
// The owner's word (2026-12-04) on 19f3's open points: 78 when a walk stops mid-climb the bot holds on as a player does,
// 79 long vine columns are climbed down too, with the same care, 80 ladders get the same care as the vine plants.
// The arms (VINES19F4_ARM "line" or "fix", default fix): vines.ts vineKnobs 19f3's on and 19f4's (hold, descend, ladders, guard)
// off (the line: 19f3 as merged) or on; or a comma list of 19f4's knobs on (19f3's on).
// The cases (VINES19F4 names them, a comma list; VINES19F4_REPS the reps of each, default 4):
//   trunkstop  z19d-s5's jungle (testing/vinePlace19f2, vines19f3.itest.ts's trunk): the walk from the trunk's foot to the
//              branch's leaves 17 up with the goTo's own time 4 s: it stops mid-climb, every key let go. Where the body is at the
//              stop and 5 s after (the height kept), the hurts; then the walk on to the leaves (90 s): reached, the seconds.
//   trunkcut   the same walk (90 s) cut by the body's interrupt (as a reflex cuts a program) once the feet are 8 up in the
//              column: the same measures.
//   trunkdown  the way down: from the branch's leaves (-6054.5, 85, 10208.5) to the trunk's foot, goTo({ x: -6053, y: 68,
//              z: 10209 }, { range: 1 }).
//   cliffdown  generic, a box in the sky beside the arena (the arena is 8 high): a stone cliff 16 high east of x 2, one vine
//              column on its west face at z 0 (x 1, y 0..15) from the floor; the walk from its top (6.5, 16, 0.5) to the floor
//              west of it, (-8, 0, 0), range 1.
//   ladderend  generic, in the sky arena: a stone wall 7 high east of x 2, a ladder column on its west face (x 1, y 0..5, z 0)
//              and a stone ledge beside its top (1, 5, 1); the walk from (-8, 0, 0) to (1, 6, 0), range 1: the cell over the
//              ladder's top is no stand (the plugin reads the ladder as a block), its top cell in the goal's range.
//   ladderwork generic, in the sky arena: the wall 7 high, a ladder 4 high (x 1, y 0..3, z 0); the walk onto the wall's top
//              (6, 7, 0), range 0, cobblestone in the kit: from the ladder's top the plugin plans a tower.
// The kit: z19d-s5's at 366.2 min (19f2's, vines19f3.itest.ts), vanilla perception, no reflexes, mob spawning off. The program
// is the model's: one goTo with the standstill watch on.
// Measured (one MEASURE line a rep): how the program ended, reached, the seconds, the highest and the lowest feet, the ticks
// climbed, the blocks slid down in a climb cell with no way under way (the plugin's path) and no movement key, the blocks gone
// down in one with the way under way, the deepest fall out of the climb cells, the lowest health and the hurts, the cells the
// walk changed (placed, dug), the server's corrections, the plugin's path resets, the plans that ended at a hold and the moves
// planned from a hold with a dig or a placing (vines.ts hangingNode, the ladder no floor), the holds' words (climb_hold,
// step_held, edge_hold, lava_guard). VINES19F4_TRACE=1: the plans and the ticks.
// Needs a running server (MC_SERVER, under lockrun):
//   VINES19F4_ARM=line npx tsx tools/coordinator/lockrun.ts 11 "19f4 line" --limit 60 --
//     npx tsx --test --test-concurrency=1 --test-force-exit src/body/vines19f4.itest.ts
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, siteCells, unloadSite } from "./testing/siteFixture";
import { vinePlace } from "./testing/vinePlace19f2";
import { CLIMB_PLANTS, hangingNode, vineKnobs } from "./vines";

const ONLY = (process.env.VINES19F4 ?? "trunkstop,trunkcut,trunkdown,cliffdown,ladderend,ladderwork").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.VINES19F4_REPS ?? 4);
const ARM = (process.env.VINES19F4_ARM ?? "fix").trim().toLowerCase();
const TRACE = process.env.VINES19F4_TRACE === "1";
const TAG = "vines19f4";
const KNOBS_19F4: readonly string[] = ["hold", "descend", "ladders", "guard"];

let arena: Arena;

type Planned = { x: number; y: number; z: number; toBreak?: Vec3Like[]; toPlace?: Vec3Like[]; parkour?: boolean };
/** The last plan of the plugin's A* as it computed it (a copy of its nodes), taken before the plugin's postProcessPath. */
const rawPlans: { last: Planned[] | null } = { last: null };
/** Once a process: the A*'s compute wrapped (over endsOffHolds' wrap, which noClimbTraps installs) to copy its path. */
function copyRawPlans(): void {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const AStar = require("mineflayer-pathfinder/lib/astar") as { prototype: { compute(): { path: Planned[] }; rawCopied?: boolean } };
  if (AStar.prototype.rawCopied) return;
  AStar.prototype.rawCopied = true;
  const compute = AStar.prototype.compute;
  AStar.prototype.compute = function (this: unknown): { path: Planned[] } {
    const result = compute.call(this);
    rawPlans.last = result.path.map((n) => ({ x: n.x, y: n.y, z: n.z, toBreak: [...(n.toBreak ?? [])], toPlace: [...(n.toPlace ?? [])], parkour: n.parkour }));
    return result;
  };
}
const r2 = (n: number): number => Math.round(n * 100) / 100;
const CLIMBS: ReadonlySet<string> = new Set([...CLIMB_PLANTS, "ladder"]);
const isClimb = (name: string | undefined): boolean => name !== undefined && CLIMBS.has(name);

/** The arm's knobs: 19f3's always on; 19f4's off for "line", on for "fix", else the ones it names on. */
function applyArm(): void {
  const named = ARM.split(",").map((k) => k.trim());
  for (const k of Object.keys(vineKnobs) as Array<keyof typeof vineKnobs>) vineKnobs[k] = !KNOBS_19F4.includes(k) || ARM === "fix" || named.includes(k);
}

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${ARM} ${name} ${rep} ${JSON.stringify(data)}`);
}

const PLACE: SiteFixture = vinePlace();

/** z19d-s5's inventory at 366.2 min (19f2's kit, vines19f3.itest.ts), worn: iron armour, a shield in the off hand; `more` given in the leaf litter's slot (the kit fills the 36). */
async function kit(more: Array<[string, number]> = []): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "iron_helmet[damage=125]"], ["chest", "iron_chestplate[damage=26]"], ["legs", "iron_leggings[damage=36]"], ["feet", "iron_boots[damage=54]"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  const items: Array<[string, number]> = [
    ["diamond_sword[damage=6]", 1], ["iron_sword[damage=4]", 1], ["iron_pickaxe[damage=6]", 1], ["bamboo", 64], ["bamboo", 3], ["arrow", 23], ["leaf_litter", 22], ["dark_oak_log", 21],
    ["glowstone_dust", 16], ["blaze_rod", 7], ["feather", 7], ["cooked_mutton", 5], ["ender_pearl", 4], ["bow", 1], ["bow", 1], ["bow", 1], ["cooked_chicken", 3], ["cooked_porkchop", 3],
    ["gravel", 3], ["iron_ingot", 3], ["string", 3], ["brown_wool", 2], ["dark_oak_door", 2], ["mutton", 2], ["shield", 1], ["stick", 2], ["chicken", 1], ["coal", 1], ["dark_oak_boat", 1],
    ["dark_oak_button", 1], ["egg", 1], ["golden_helmet", 1], ["magma_cream", 1], ["rotten_flesh", 1], ["water_bucket", 1], ["white_wool", 1]
  ].filter(([item]) => more.length === 0 || item !== "leaf_litter") as Array<[string, number]>;
  items.push(...more);
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  const last = items[items.length - 1][0].replace(/\[.*$/, "");
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === last), "the kit on", 10000);
}

type Box = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number };
type Walk = {
  status: string;
  reached: boolean;
  seconds: number;
  top: number;
  bottom: number;
  climbTicks: number;
  slid: number;
  descended: number;
  fall: number;
  lowest: number;
  hurts: number;
  placed: Record<string, number>;
  dug: Record<string, number>;
  corrections: number;
  resets: Record<string, number>;
  plans: number;
  endsAtHold: number;
  workFromHold: number;
  holds: Record<string, number>;
  cutY: number;
  end: Vec3Like;
  lines: string[];
};

interface WalkOptions {
  timeoutMs: number;
  /** Measured on this long after the program's end (a slide, a hold, a fall). */
  settleMs: number;
  /** The program cut by the body's interrupt (a reflex's cut) the first tick this is true. */
  cutWhen?: () => boolean;
}

/** The model's kind of program: one goTo, the standstill watch on. The measures round it. */
async function walk(goal: { x: number; y?: number; z: number }, range: number, box: Box, o: WalkOptions): Promise<Walk> {
  const bot = arena.bot;
  const resets: Record<string, number> = {};
  const placed: Record<string, number> = {};
  const dug: Record<string, number> = {};
  const holds: Record<string, number> = {};
  const lines: string[] = [];
  let corrections = 0;
  const t0 = Date.now();
  const ms = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const at = (): string => {
    const p = bot.entity?.position;
    return p ? `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}` : "?";
  };
  const inBox = (q: Vec3): boolean => q.x >= box.x0 && q.x <= box.x1 && q.y >= box.y0 && q.y <= box.y1 && q.z >= box.z0 && q.z <= box.z1;
  const open = (name: string): boolean => name === "air" || name === "cave_air" || isClimb(name) || name === "short_grass" || name === "tall_grass" || name === "fern";
  const onUpdate = (old: { name: string; position: Vec3 } | null, now: { name: string } | null): void => {
    if (!old || !now || old.name === now.name || !inBox(old.position)) return;
    if (/^(lava|water|fire|soul_fire)$/.test(old.name) || /^(lava|water|fire|soul_fire)$/.test(now.name)) return;
    if (open(old.name) && !open(now.name)) placed[now.name] = (placed[now.name] ?? 0) + 1;
    else if (!open(old.name) && open(now.name)) dug[old.name] = (dug[old.name] ?? 0) + 1;
    else if (isClimb(old.name) && !isClimb(now.name)) dug[old.name] = (dug[old.name] ?? 0) + 1;
    else return;
    if (TRACE) lines.push(`${ms()} ${at()} [cell] ${old.position} ${old.name} -> ${now.name}`);
  };
  const onReset = (reason: string): void => {
    resets[reason] = (resets[reason] ?? 0) + 1;
    if (TRACE) lines.push(`${ms()} ${at()} [path_reset] ${reason}`);
  };
  const holdWords = ["climb_hold", "step_held", "edge_hold", "lava_guard"] as const;
  const onHold = Object.fromEntries(
    holdWords.map((event) => [
      event,
      (what: string): void => {
        holds[event] = (holds[event] ?? 0) + 1;
        if (TRACE) lines.push(`${ms()} ${at()} [${event}] ${what}`);
      }
    ])
  ) as Record<(typeof holdWords)[number], (what: string) => void>;
  const client = (bot as unknown as { _client: { on(e: string, f: (p: { x: number; y: number; z: number }) => void): void; removeListener(e: string, f: (p: { x: number; y: number; z: number }) => void): void } })._client;
  const onPosition = (p: { x: number; y: number; z: number }): void => {
    corrections++;
    if (TRACE) lines.push(`${ms()} ${at()} [server position] ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`);
  };
  let lowest = bot.health;
  let hurts = 0;
  let lastHealth = bot.health;
  const onHealth = (): void => {
    if (bot.health < lastHealth) {
      hurts++;
      if (TRACE) lines.push(`${ms()} ${at()} [hurt] ${lastHealth} -> ${bot.health}`);
    }
    lastHealth = bot.health;
    lowest = Math.min(lowest, bot.health);
  };
  // A hold by the rule of the care (vines.ts hangingNode): a climb cell at the feet or under them, no floor under the feet (a
  // ladder is none), no liquid at them.
  const cellAt = (p: Vec3): { name?: string; boundingBox?: string } | null => bot.blockAt(p);
  const hold = (n: Vec3Like): boolean =>
    hangingNode(
      (p) => isClimb(cellAt(p)?.name),
      (p) => cellAt(p)?.boundingBox === "block" && !isClimb(cellAt(p)?.name),
      (p) => /^(water|lava|bubble_column)$/.test(cellAt(p)?.name ?? ""),
      { x: Math.floor(n.x), y: Math.floor(n.y), z: Math.floor(n.z) }
    );
  let plans = 0;
  let endsAtHold = 0;
  let workFromHold = 0;
  let lastPlan = "";
  // The plan's nodes as the A* gave them: the plugin's postProcessPath moves the nodes up to the first with work onto their
  // targets in place before its path_update (a node over no block read a cell under), so the A*'s own copy (rawPlans).
  const onPlan = (r: { status?: string; path?: Planned[] }): void => {
    const path = rawPlans.last ?? r?.path ?? [];
    const text = `[plan] ${r?.status} ${path.length} moves: ${path.slice(0, 24).map((m) => `${Math.round(m.x * 10) / 10},${Math.round(m.y * 10) / 10},${Math.round(m.z * 10) / 10}${m.parkour ? " parkour" : ""}${m.toBreak?.length ? ` dig ${m.toBreak.map((b) => `${b.x},${b.y},${b.z}`).join(" ")}` : ""}${m.toPlace?.length ? ` place ${m.toPlace.map((b) => `${b.x},${b.y},${b.z}`).join(" ")}` : ""}`).join(" | ")}`;
    if (text === lastPlan) return;
    lastPlan = text;
    plans++;
    if (r?.status === "success" && path.length > 0 && hold(path[path.length - 1])) endsAtHold++;
    const here = bot.entity.position.floored();
    for (let i = 0; i < path.length; i++) {
      const m = path[i];
      if (!(m.toBreak?.length || m.toPlace?.length)) continue;
      const from = i === 0 ? here : path[i - 1];
      if (hold(from)) workFromHold++;
    }
    if (TRACE) lines.push(`${ms()} ${at()} ${text}`);
  };
  // The body's climb, slide and falls, a tick at a time.
  let top = bot.entity.position.y;
  let bottom = bot.entity.position.y;
  let climbTicks = 0;
  let slid = 0;
  let descended = 0;
  let fall = 0;
  let fallFrom: number | null = null;
  let lastY = bot.entity.position.y;
  let tick = 0;
  let lastKeys = "";
  let cut = false;
  const onTick = (): void => {
    tick++;
    const p = bot.entity.position;
    const c = bot.controlState;
    const feet = bot.blockAt(p.floored())?.name;
    const inClimb = isClimb(feet);
    const moving = c.forward || c.back || c.left || c.right || c.jump;
    const steering = (bot.pathfinder as { isMoving?: () => boolean } | undefined)?.isMoving?.() === true;
    if (inClimb && !bot.entity.onGround && p.y > lastY + 0.01) climbTicks++;
    if (inClimb && !bot.entity.onGround && p.y < lastY - 0.01) {
      if (steering) descended += lastY - p.y;
      else if (!moving) slid += lastY - p.y;
    }
    if (bot.entity.onGround || inClimb) {
      if (fallFrom !== null) fall = Math.max(fall, fallFrom - p.y);
      fallFrom = null;
    } else if (fallFrom === null) fallFrom = lastY;
    top = Math.max(top, p.y);
    bottom = Math.min(bottom, p.y);
    lastY = p.y;
    if (!cut && o.cutWhen?.()) {
      cut = true;
      const did = arena.body.interrupt("19f4's test: a reflex's cut mid-climb");
      lines.push(`${ms()} ${at()} [cut] ${did}`);
    }
    if (!TRACE) return;
    const keys = `${c.forward ? "F" : ""}${c.back ? "B" : ""}${c.jump ? "J" : ""}${c.sprint ? "S" : ""}${c.sneak ? "N" : ""}${c.left ? "L" : ""}${c.right ? "R" : ""}`;
    const now = `${keys}|${feet}|${bot.entity.onGround}`;
    if (now !== lastKeys || tick % 10 === 0) {
      const next = (bot.pathfinder as unknown as { path?: Array<{ x: number; y: number; z: number }> }).path?.[0];
      const e = bot.entity as unknown as { velocity: Vec3 };
      lines.push(`${ms()} t${tick} ${at()} v ${e.velocity.x.toFixed(3)},${e.velocity.y.toFixed(3)},${e.velocity.z.toFixed(3)} keys ${keys || "-"} feet ${feet} ground ${bot.entity.onGround} steering ${steering}${next ? ` next ${next.x.toFixed(2)},${next.y.toFixed(2)},${next.z.toFixed(2)}` : ""}`);
    }
    lastKeys = now;
  };
  bot.on("blockUpdate" as never, onUpdate as never);
  bot.on("path_reset" as never, onReset as never);
  for (const event of holdWords) bot.on(event as never, onHold[event] as never);
  bot.on("health", onHealth);
  bot.on("physicsTick", onTick);
  client.on("position", onPosition);
  bot.on("path_update" as never, onPlan as never);
  let status = "";
  try {
    const target = `{ x: ${goal.x}${goal.y !== undefined ? `, y: ${goal.y}` : ""}, z: ${goal.z} }`;
    const r = await arena.body.runProgram(`const r = await mc.goTo(${target}, { range: ${range}, timeoutMs: ${o.timeoutMs} });\nreturn { position: r.position, distance: r.distance };`, {
      timeoutMs: o.timeoutMs + 15000,
      standstill: true
    });
    status = r.status === "ok" ? "ok" : `${r.status}: ${(r.error?.message ?? "").slice(0, 200)}`;
  } catch (error) {
    status = `threw ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    stopNavigation(bot);
    bot.clearControlStates();
  }
  const seconds = (Date.now() - t0) / 1000;
  const cutY = bot.entity.position.y;
  await sleep(o.settleMs);
  bot.removeListener("blockUpdate" as never, onUpdate as never);
  bot.removeListener("path_reset" as never, onReset as never);
  for (const event of holdWords) bot.removeListener(event as never, onHold[event] as never);
  bot.removeListener("health", onHealth);
  bot.removeListener("physicsTick", onTick);
  client.removeListener("position", onPosition);
  bot.removeListener("path_update" as never, onPlan as never);
  const p = bot.entity.position;
  const reached = Math.hypot(p.x - (goal.x + 0.5), p.z - (goal.z + 0.5)) <= range + 1 && (goal.y === undefined || Math.abs(p.y - goal.y) <= range + 0.5);
  return {
    status,
    reached,
    seconds: Math.round(seconds * 10) / 10,
    top: r2(top),
    bottom: r2(bottom),
    climbTicks,
    slid: r2(slid),
    descended: r2(descended),
    fall: r2(fall),
    lowest,
    hurts,
    placed,
    dug,
    corrections,
    resets,
    plans,
    endsAtHold,
    workFromHold,
    holds,
    cutY: r2(cutY),
    end: { x: r2(p.x), y: r2(p.y), z: r2(p.z) },
    lines
  };
}

before(async () => {
  arena = await openArena("VinesBot19f4");
  copyRawPlans();
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  if (laid) await unloadSite((c) => arena.cmd(c), PLACE).catch(() => undefined);
  if (towerLaid) await clearTower().catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  setReacting(arena.bot, null);
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  await arena.reset();
  applyArm();
});

// ---- z19d-s5's jungle (vines19f3.itest.ts's place) ---------------------------------------------------------------------------

let laid = false;
const PLACE_CELLS = siteCells(PLACE);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const BlockOf = require("prismarine-block")("1.21.11") as { fromString(s: string, biome: number): { stateId: number } };
const stateIds = new Map<string, number>();
const stateIdOf = (state: string): number => {
  let id = stateIds.get(state);
  if (id === undefined) {
    id = BlockOf.fromString(state, 0).stateId;
    stateIds.set(state, id);
  }
  return id;
};
const PARK = { x: -6040.5, y: 92, z: 10185.5 };

/** 19f2's place as the run had it (vines19f3.itest.ts layPlace): laid whole once a process, the cells the walks changed put back, the vines set again top down by their state, mobs killed. */
async function layPlace(check: Vec3Like): Promise<void> {
  const bot = arena.bot;
  const K = PLACE.kept;
  if (!laid) {
    const n = await laySite((c) => arena.cmd(c), PLACE);
    console.log(`${TAG}: ${PLACE.name} laid with ${n} commands`);
    laid = true;
  }
  await arena.cmd(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await arena.cmd(`setblock ${Math.floor(PARK.x)} ${PARK.y - 1} ${Math.floor(PARK.z)} minecraft:barrier`);
  await arena.cmd(`tp {bot} ${PARK.x} ${PARK.y} ${PARK.z}`);
  await eventually(() => Math.abs(bot.entity.position.x - PARK.x) < 0.2 && Math.abs(bot.entity.position.z - PARK.z) < 0.2, "at the park", 30000);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 30000);
  await sleep(1000);
  const set = await patchSite((c) => arena.cmd(c), PLACE, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: ${PLACE.name} patched ${set.join("+")} cells`);
  const vines = PLACE_CELLS.filter((c) => c.state.startsWith("minecraft:vine")).sort((a, b) => b.p.y - a.p.y);
  for (let round = 0; round < 3; round++) {
    let n = 0;
    for (const { p, state } of vines) {
      if (bot.blockAt(p)?.stateId === stateIdOf(state)) continue;
      await arena.cmd(`setblock ${p.x} ${p.y} ${p.z} ${state}`);
      n++;
    }
    if (n === 0) break;
    console.log(`${TAG}: vines set again ${n}`);
    await sleep(1500);
  }
  await arena.cmd(`kill @e[type=!minecraft:player,x=${K.x0 - 8},y=${K.y0 - 8},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 16}]`);
  await eventually(() => bot.blockAt(new Vec3(check.x, check.y, check.z)) !== null, "the place laid", 8000);
}

const TRUNK = {
  foot: { x: -6053.5, y: 68, z: 10209.5 },
  leaves: { x: -6055, y: 85, z: 10208 },
  top: { x: -6054.5, y: 85, z: 10208.5 },
  footGoal: { x: -6053, y: 68, z: 10209 }
} as const;

async function at(s: Vec3Like, yaw: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd(`tp {bot} ${s.x.toFixed(3)} ${s.y.toFixed(3)} ${s.z.toFixed(3)} ${yaw} 0`);
  await eventually(() => Math.abs(bot.entity.position.x - s.x) < 0.1 && Math.abs(bot.entity.position.z - s.z) < 0.1, "at the start", 10000);
  await sleep(1500);
}

for (const name of ["trunkstop", "trunkcut"] as const) {
  test(`${name}: z19d-s5's trunk, a walk up stopped mid-climb (78: the hold on), then on to the leaves`, { timeout: 3_600_000 }, async (t) => {
    if (!ONLY.includes(name)) return t.skip(`VINES19F4 does not name ${name}`);
    const bot = arena.bot;
    for (let rep = 1; rep <= REPS; rep++) {
      await arena.reset();
      await kit();
      await layPlace(TRUNK.foot);
      await at(TRUNK.foot, 0);
      const first = await walk(TRUNK.leaves, 1, PLACE.kept, {
        timeoutMs: name === "trunkstop" ? 4000 : 90000,
        settleMs: 5000,
        ...(name === "trunkcut" ? { cutWhen: () => bot.entity.position.y >= TRUNK.foot.y + 8 && isClimb(bot.blockAt(bot.entity.position.floored())?.name) } : {})
      });
      const { lines, ...data } = first;
      const kept = r2(first.end.y - first.cutY);
      // The walk on, from where the body is (the fix: the hold; the line: the column's foot).
      const on = await walk(TRUNK.leaves, 1, PLACE.kept, { timeoutMs: 90000, settleMs: 1500 });
      const { lines: onLines, ...onData } = on;
      result(name, rep, { ...data, kept, on: { status: onData.status, reached: onData.reached, seconds: onData.seconds, fall: onData.fall, hurts: onData.hurts, slid: onData.slid, end: onData.end } });
      if (TRACE) console.log([...lines, "-- on --", ...onLines].join("\n"));
      await arena.cmd(`tp {bot} ${PARK.x} ${PARK.y} ${PARK.z}`);
      await sleep(500);
    }
  });
}

test("trunkdown: z19d-s5's trunk, the way down from the branch's leaves to the foot (79)", { timeout: 3_600_000 }, async (t) => {
  if (!ONLY.includes("trunkdown")) return t.skip("VINES19F4 does not name trunkdown");
  for (let rep = 1; rep <= REPS; rep++) {
    await arena.reset();
    await kit();
    await layPlace(TRUNK.top);
    await at(TRUNK.top, -90);
    const w = await walk(TRUNK.footGoal, 1, PLACE.kept, { timeoutMs: 90000, settleMs: 1500 });
    const { lines, ...data } = w;
    result("trunkdown", rep, data);
    if (TRACE) console.log(lines.join("\n"));
    await arena.cmd(`tp {bot} ${PARK.x} ${PARK.y} ${PARK.z}`);
    await sleep(500);
  }
});

// ---- a tall box in the sky beside the arena: the long cliff column -------------------------------------------------------------

/** The tall box's origin (the floor's top at y - 1), east of the arena's shell (x 8187..8213), under its floor's height. */
const TOWER = { x: 8252, y: 170, z: 8200 } as const;
const TOWER_HALF = 12;
const TOWER_HEIGHT = 19;
let towerLaid = false;

async function towerFill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, state: string): Promise<void> {
  const T = TOWER;
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await arena.cmd(`execute in minecraft:overworld run fill ${T.x + x0} ${T.y + y0} ${T.z + z0} ${T.x + x1} ${T.y + y1} ${T.z + z1} ${state}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`the tall box: fill answered "${reply}"`);
}

const vineFacing = (face: "north" | "south" | "east" | "west"): string => `minecraft:vine[east=${face === "east"},north=${face === "north"},south=${face === "south"},up=false,west=${face === "west"}]`;

/** The tall box built anew: a barrier shell, air in it, a stone floor, the cliff 16 high east of x 2, the vine column on its west face at z 0. */
async function layTower(): Promise<void> {
  const H = TOWER_HALF;
  const T = TOWER;
  if (!towerLaid) await arena.cmd(`execute in minecraft:overworld run forceload add ${T.x - H - 1} ${T.z - H - 1} ${T.x + H + 1} ${T.z + H + 1}`);
  towerLaid = true;
  await towerFill(-H - 1, -2, -H - 1, H + 1, TOWER_HEIGHT + 1, H + 1, "minecraft:barrier outline");
  await towerFill(-H, 0, -H, H, TOWER_HEIGHT, H, "minecraft:air");
  await towerFill(-H, -1, -H, H, -1, H, "minecraft:stone");
  await towerFill(2, 0, -H, H, 15, H, "minecraft:stone");
  await towerFill(1, 0, 0, 1, 15, 0, vineFacing("east"));
}

async function clearTower(): Promise<void> {
  const H = TOWER_HALF;
  const T = TOWER;
  await towerFill(-H - 1, -2, -H - 1, H + 1, TOWER_HEIGHT + 1, H + 1, "minecraft:air");
  await arena.cmd(`execute in minecraft:overworld run forceload remove ${T.x - H - 1} ${T.z - H - 1} ${T.x + H + 1} ${T.z + H + 1}`);
}

test("cliffdown: generic, a cliff 16 high with a vine column on its face, the way down from its top (79)", { timeout: 3_600_000 }, async (t) => {
  if (!ONLY.includes("cliffdown")) return t.skip("VINES19F4 does not name cliffdown");
  const bot = arena.bot;
  const T = TOWER;
  const box = { x0: T.x - TOWER_HALF, x1: T.x + TOWER_HALF, y0: T.y - 1, y1: T.y + TOWER_HEIGHT, z0: T.z - TOWER_HALF, z1: T.z + TOWER_HALF };
  for (let rep = 1; rep <= REPS; rep++) {
    await arena.reset();
    await layTower();
    await kit();
    const start = { x: T.x + 6.5, y: T.y + 16, z: T.z + 0.5 };
    await arena.cmd(`execute in minecraft:overworld run tp {bot} ${start.x} ${start.y} ${start.z} 90 0`);
    await eventually(() => Math.abs(bot.entity.position.x - start.x) < 0.1 && Math.abs(bot.entity.position.z - start.z) < 0.1 && bot.entity.onGround, "on the cliff's top", 10000);
    await eventually(() => bot.blockAt(new Vec3(T.x + 1, T.y, T.z))?.name === "vine" && bot.blockAt(new Vec3(T.x + 1, T.y + 15, T.z))?.name === "vine", "the column at the client", 10000);
    await sleep(500);
    const w = await walk({ x: T.x - 8, y: T.y, z: T.z }, 1, box, { timeoutMs: 90000, settleMs: 1500 });
    const { lines, ...data } = w;
    result("cliffdown", rep, data);
    if (TRACE) console.log(lines.join("\n"));
  }
});

// ---- ladders in the sky arena (80) -------------------------------------------------------------------------------------------

type BoxCells = readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, state: string];

/** The ladder places (relative to the arena's centre, its floor y -1): their boxes in order, the walk's start, goal, range, kit. */
const LADDERS = {
  ladderend: {
    boxes: [
      [2, 0, -12, 12, 6, 12, "minecraft:stone"],
      [1, 0, 0, 1, 5, 0, "minecraft:ladder[facing=west]"],
      [1, 5, 1, 1, 5, 1, "minecraft:stone"]
    ] as BoxCells[],
    goal: [1, 6, 0] as const,
    range: 1,
    more: [] as Array<[string, number]>
  },
  ladderwork: {
    boxes: [
      [2, 0, -12, 12, 6, 12, "minecraft:stone"],
      [1, 0, 0, 1, 3, 0, "minecraft:ladder[facing=west]"]
    ] as BoxCells[],
    goal: [6, 7, 0] as const,
    range: 0,
    more: [["cobblestone", 16]] as Array<[string, number]>
  }
};

for (const name of Object.keys(LADDERS) as Array<keyof typeof LADDERS>) {
  test(`${name}: generic, a ladder column on a wall in the sky arena (80)`, { timeout: 3_600_000 }, async (t) => {
    if (!ONLY.includes(name)) return t.skip(`VINES19F4 does not name ${name}`);
    const bot = arena.bot;
    const g = LADDERS[name];
    const o = arena.origin;
    const box = { x0: o.x - 12, x1: o.x + 12, y0: o.y - 1, y1: o.y + 8, z0: o.z - 12, z1: o.z + 12 };
    for (let rep = 1; rep <= REPS; rep++) {
      await arena.reset();
      for (const [x0, y0, z0, x1, y1, z1, state] of g.boxes) {
        const reply = await arena.cmd(`fill ${o.x + x0} ${o.y + y0} ${o.z + z0} ${o.x + x1} ${o.y + y1} ${o.z + z1} ${state}`);
        if (!/^Successfully filled|^No blocks were filled/.test(reply)) throw new Error(`the ${name}: fill answered "${reply}"`);
      }
      await kit(g.more);
      await arena.cmd(`tp {bot} ${o.x - 7.5} ${o.y} ${o.z + 0.5} -90 0`);
      await eventually(() => Math.abs(bot.entity.position.x - (o.x - 7.5)) < 0.1 && bot.entity.onGround, "at the start", 8000);
      await eventually(() => bot.blockAt(new Vec3(o.x + 1, o.y, o.z))?.name === "ladder", "the ladder at the client", 8000);
      await sleep(500);
      const w = await walk({ x: o.x + g.goal[0], y: o.y + g.goal[1], z: o.z + g.goal[2] }, g.range, box, { timeoutMs: 90000, settleMs: 5000 });
      const { lines, ...data } = w;
      result(name, rep, data);
      if (TRACE) console.log(lines.join("\n"));
    }
  });
}
